import { normalizeOcrDate, normalizeOcrTime, type OCRResult } from "./ocr";
import { supabase } from "./supabase";

const MAX_IN_FLIGHT = 2;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
let inFlight = 0;

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function onlyValue<T>(values: T[]): T | null {
  const unique = [...new Set(values)];
  return unique.length === 1 ? unique[0]! : null;
}

export function extractReceiptFields(transcription: string) {
  const text = transcription.normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/<[^>]+>/g, "\n").replace(/[*_|]/g, " ").replace(/\r/g, "");
  const references = [...text.matchAll(/(?:^|\n)[ \t]*(?:referencia(?: de la transaccion)?|(?:numero|no\.?) de (?:aprobacion|operacion)|comprobante (?:no\.?|n[°º]))[ \t]*[:#]?[ \t]*\n?[ \t]*([a-z0-9-]+)[ \t]*(?=\n|$)/gi)]
    .map((match) => match[1]!.toUpperCase()).filter((reference) => /\d/.test(reference));
  const amounts = [...text.matchAll(/(?:^|\n)[ \t]*(?:monto(?: transferido| pagado)?|valor(?: de la transferencia| transferido| pagado)?|total(?: pagado)?)[ \t]*:?[ \t]*\n?[ \t]*(?:COP[ \t]*)?\$?[ \t]*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?[ \t]*(?:COP)?[ \t]*(?=\n|$)/gi)]
    .map((match) => Math.round(Number(match[1]!.replace(/\./g, "") + "." + (match[2] ?? "00"))))
    .filter((amount) => Number.isSafeInteger(amount) && amount > 0);
  const dates = [...text.matchAll(/\b(?:(\d{4})[-/](\d{1,2})[-/](\d{1,2})|(\d{1,2})[-/](\d{1,2})[-/](\d{4})|(\d{1,2}) de ([a-z]+) (?:de|del) (\d{4}))\b/gi)]
    .flatMap(([, isoYear, isoMonth, isoDay, day, month, year, namedDay, namedMonth, namedYear]) => {
      const monthNumber = namedMonth ? MONTHS.indexOf(namedMonth.toLowerCase()) + 1 : Number(isoMonth ?? month);
      const formatted = normalizeOcrDate(`${isoYear ?? year ?? namedYear}/${monthNumber}/${isoDay ?? day ?? namedDay}`);
      return formatted && new Date(formatted + "T00:00:00Z").toISOString().startsWith(formatted) ? [formatted] : [];
    });
  const times = [...text.matchAll(/\b\d{1,2}:\d{2}(?::\d{2})?(?:[ \t]*[ap]\.?[ \t]*m\.?)?(?!\d)/gi)]
    .flatMap(([time]) => normalizeOcrTime(time) ?? []);
  return {
    reference_number: onlyValue(references),
    amount: onlyValue(amounts),
    receipt_date: onlyValue(dates),
    receipt_time: onlyValue(times),
  };
}

function compare(current: string | number | null | undefined, candidate: string | number | null) {
  if (current == null) return candidate == null ? "both_missing" : "baseline_missing";
  if (candidate == null) return "candidate_missing";
  return current === candidate ? "match" : "different";
}

type PilotSample = {
  buffer: Buffer;
  mimeType: string;
  baseline: Promise<OCRResult | null>;
  uploadId: Promise<number | null>;
  baselineMs: () => number;
};

export async function compareReceiptOcr(sample: PilotSample): Promise<void> {
  const endpoint = process.env.RECEIPT_OCR_PILOT_URL?.trim();
  if (!endpoint) return;
  const model = process.env.RECEIPT_OCR_PILOT_MODEL?.trim() || "Unlimited-OCR-2";
  const token = process.env.RECEIPT_OCR_PILOT_TOKEN?.trim();
  let status = "skipped_busy";
  let candidate: ReturnType<typeof extractReceiptFields> | null = null;
  let candidateMs: number | null = null;
  let completionTokens: number | null = null;
  if (sample.buffer.length > MAX_IMAGE_BYTES || !/^image\/(png|jpeg|webp)$/i.test(sample.mimeType)) {
    status = "skipped_input";
  } else if (inFlight < MAX_IN_FLIGHT) {
    inFlight++;
    const started = performance.now();
    const signal = AbortSignal.timeout(15_000);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
        signal,
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 1024,
          messages: [{ role: "user", content: [
            { type: "image_url", image_url: { url: `data:${sample.mimeType};base64,${sample.buffer.toString("base64")}` } },
            { type: "text", text: "<PAGE><image>Multi page parsing." },
          ] }],
        }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error("OCR HTTP");
      }
      const data = await response.json();
      const choice = data.choices?.[0];
      const transcription = choice?.message?.content;
      if (choice?.finish_reason === "length") {
        status = "truncated";
      } else if (typeof transcription !== "string" || !transcription.trim()) {
        status = "empty";
      } else {
        candidate = extractReceiptFields(transcription);
        status = "read";
      }
      if (Number.isSafeInteger(data.usage?.completion_tokens) && data.usage.completion_tokens >= 0) {
        completionTokens = data.usage.completion_tokens;
      }
    } catch {
      status = signal.aborted ? "timeout" : "error";
    } finally {
      candidateMs = Math.round(performance.now() - started);
      inFlight--;
    }
  }
  const [baseline, uploadId] = await Promise.all([sample.baseline, sample.uploadId]);
  const { error } = await supabase.from("receipt_ocr_pilot_metrics").insert({
    receipt_upload_id: uploadId,
    baseline_provider: baseline?.ocr_provider ?? null,
    baseline_status: baseline?.status ?? "error",
    baseline_ms: sample.baselineMs(),
    candidate_model: model,
    candidate_status: status,
    candidate_ms: candidateMs,
    candidate_completion_tokens: completionTokens,
    reference_comparison: candidate && compare(baseline?.reference_number, candidate.reference_number),
    amount_comparison: candidate && compare(baseline?.amount, candidate.amount),
    date_comparison: candidate && compare(baseline?.receipt_date, candidate.receipt_date),
    time_comparison: candidate && compare(baseline?.receipt_time, candidate.receipt_time),
  }).abortSignal(AbortSignal.timeout(5_000));
  if (error) console.warn("[receipt-ocr-pilot] No se pudo guardar la métrica", error.code);
}
