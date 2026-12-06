// src/routes/assistanceOrders.ts
// Compra de planes de asistencia: pago por Nequi / llave Bre-B + comprobante (#103).
// - publicAssistanceOrdersRoutes: /public/assistance-orders (sin auth)
// - default (admin):             /assistance-orders (basicAuth en index.ts)
import { Router, Request, Response } from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { supabase } from "../lib/supabase";
import { uploadToR2 } from "../lib/r2";
import { parseReceipt, normalizeOcrDate } from "../lib/ocr";
import { sendEmail } from "../lib/email";

// Precios autoritativos (el frontend solo los muestra). Mantener alineado con web/src/pages/Assistance.tsx.
export const ASSISTANCE_PLANS: Record<string, { name: string; amount: number; benefits: string[] }> = {
  sos: {
    name: "Plan SOS / Asistencia en Vía",
    amount: 75000,
    benefits: ["Línea de WhatsApp 24/7 atendida por una persona", "Llegamos en menos de 45 min (Cali y área metropolitana)", "Atención presencial en carretera", "Paso de corriente, cambio de llanta y apertura de puertas", "Apoyo en choque o accidente", "Revisión de multas", "Gestión de grúa (pagas solo la distancia)"],
  },
  basico: {
    name: "Plan Básico / Preventivo",
    amount: 180000,
    benefits: ["Todo lo del Plan SOS", "Revisión semanal de multas", "Recordatorios de SOAT y Tecnomecánica", "Gestión de reparaciones con talleres aliados", "1 lavada sencilla al mes"],
  },
  vip: {
    name: "Asistencia VIP",
    amount: 375000,
    benefits: ["Todo lo del Plan Básico", "Grúa incluida dentro de la ciudad", "4 lavadas al mes (1 detallada)", "Alineación y balanceo cada 4 meses", "Revisión de aceite, amortiguación y ruidos", "Calibración de ruedas"],
  },
};

const WHATSAPP_SUPPORT = "573238035356";

function paymentInfo() {
  return {
    nequi_number: process.env.ASSISTANCE_NEQUI_NUMBER || "3113738912",
    breb_key: process.env.ASSISTANCE_BREB_KEY || null,
    account_holder: process.env.ASSISTANCE_ACCOUNT_HOLDER || "AllAtYou",
  };
}

const fmtCOP = (n: number) => "$" + n.toLocaleString("es-CO");

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const clean = (v: unknown, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function emailShell(title: string, body: string): string {
  return `
    <div style="font-family: Arial, sans-serif; color: #1e293b; max-width: 600px; margin: 0 auto; line-height: 1.5;">
      <div style="background:#0f172a; color:#fff; padding:20px; border-radius:12px 12px 0 0;">
        <p style="margin:0; font-size:12px; letter-spacing:2px; color:#34d399; font-weight:bold;">ALLATYOU ASISTENCIAS</p>
        <h2 style="margin:6px 0 0;">${title}</h2>
      </div>
      <div style="border:1px solid #e2e8f0; border-top:none; border-radius:0 0 12px 12px; padding:20px;">
        ${body}
        <p style="font-size:13px; color:#64748b; margin-top:24px;">¿Dudas? Escríbenos por WhatsApp:
          <a href="https://wa.me/${WHATSAPP_SUPPORT}" style="color:#059669;">+57 323 803 5356</a></p>
      </div>
    </div>`;
}

type OrderRow = {
  id: string; plan_id: string; plan_name: string; amount: number;
  buyer_name: string; buyer_email: string; buyer_phone: string; plate: string | null;
  is_gift: boolean; beneficiary_name: string | null; beneficiary_phone: string | null;
  status: string; reject_reason: string | null;
};

function shortId(id: string) {
  return id.slice(0, 8).toUpperCase();
}

function orderSummaryHtml(o: OrderRow): string {
  const gift = o.is_gift
    ? `<p style="margin:4px 0;"><strong>Regalo para:</strong> ${escapeHtml(o.beneficiary_name || "")} (${escapeHtml(o.beneficiary_phone || "")})</p>`
    : "";
  return `
    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:16px; margin:16px 0;">
      <p style="margin:4px 0;"><strong>Pedido:</strong> #${shortId(o.id)}</p>
      <p style="margin:4px 0;"><strong>Plan:</strong> ${escapeHtml(o.plan_name)}</p>
      <p style="margin:4px 0;"><strong>Valor:</strong> ${fmtCOP(o.amount)} COP (1 mes)</p>
      ${o.plate ? `<p style="margin:4px 0;"><strong>Placa:</strong> ${escapeHtml(o.plate)}</p>` : ""}
      ${gift}
    </div>`;
}

async function sendReceivedEmail(o: OrderRow) {
  const html = emailShell("¡Recibimos tu pago! 🎁", `
    <p>Hola ${escapeHtml(o.buyer_name)}, recibimos tu comprobante. Lo estamos verificando y en breve te llega la confirmación de activación (normalmente en menos de 2 horas hábiles).</p>
    ${orderSummaryHtml(o)}`);
  await sendEmail({
    to: o.buyer_email,
    subject: `Recibimos tu pago – ${o.plan_name} (#${shortId(o.id)})`,
    text: `Hola ${o.buyer_name}, recibimos tu comprobante del ${o.plan_name} por ${fmtCOP(o.amount)}. Lo estamos verificando y te confirmamos la activación en breve. Pedido #${shortId(o.id)}.`,
    html,
  });
}

async function sendApprovedEmail(o: OrderRow) {
  const plan = ASSISTANCE_PLANS[o.plan_id];
  const benefits = (plan?.benefits || []).map((b) => `<li>${escapeHtml(b)}</li>`).join("");
  const who = o.is_gift ? `${escapeHtml(o.beneficiary_name || "")} ya está protegido` : "Ya estás protegido";
  const html = emailShell("¡Tu asistencia está activa! ✅", `
    <p>Hola ${escapeHtml(o.buyer_name)}, confirmamos tu pago. ${who} con AllAtYou desde hoy.</p>
    ${orderSummaryHtml(o)}
    <p><strong>Tu plan incluye:</strong></p>
    <ul style="padding-left:18px; color:#334155;">${benefits}</ul>
    <p style="margin:20px 0;">
      <a href="https://wa.me/${WHATSAPP_SUPPORT}?text=${encodeURIComponent(`Hola, necesito asistencia. Pedido #${shortId(o.id)}`)}"
         style="display:inline-block; background:#10b981; color:#fff; text-decoration:none; font-weight:bold; padding:12px 20px; border-radius:8px;">
        Pedir asistencia por WhatsApp
      </a>
    </p>
    <p style="font-size:13px; color:#64748b;">Guarda este correo: es tu comprobante de afiliación. Vigencia: 1 mes desde hoy. Sin permanencia.</p>`);
  await sendEmail({
    to: o.buyer_email,
    subject: `✅ Asistencia activa – ${o.plan_name} (#${shortId(o.id)})`,
    text: `Hola ${o.buyer_name}, confirmamos tu pago. Tu ${o.plan_name} está activo desde hoy por 1 mes. Para pedir asistencia escribe al WhatsApp +57 323 803 5356 con tu pedido #${shortId(o.id)}.`,
    html,
  });
}

async function sendRejectedEmail(o: OrderRow) {
  const reason = o.reject_reason || "No pudimos validar el comprobante.";
  const html = emailShell("No pudimos confirmar tu pago", `
    <p>Hola ${escapeHtml(o.buyer_name)}, revisamos tu comprobante y no pudimos confirmarlo.</p>
    <p><strong>Motivo:</strong> ${escapeHtml(reason)}</p>
    ${orderSummaryHtml(o)}
    <p>Escríbenos por WhatsApp con tu número de pedido y lo resolvemos de inmediato.</p>`);
  await sendEmail({
    to: o.buyer_email,
    subject: `Revisión de tu pago – ${o.plan_name} (#${shortId(o.id)})`,
    text: `Hola ${o.buyer_name}, no pudimos confirmar tu pago del ${o.plan_name}. Motivo: ${reason}. Escríbenos al WhatsApp +57 323 803 5356 con el pedido #${shortId(o.id)}.`,
    html,
  });
}

async function notifyAdmin(o: OrderRow, ocrNote: string) {
  const to = process.env.ASSISTANCE_ADMIN_EMAIL || process.env.ADMIN_SIGNUP_NOTIFY_EMAIL;
  if (!to) return;
  const adminUrl = `${(process.env.ADMIN_WEB_URL || "https://web.allatyou.com").replace(/\/+$/, "")}/assistance-orders`;
  await sendEmail({
    to,
    subject: `🛎️ Nuevo pago de asistencia por revisar – ${o.plan_name} ${fmtCOP(o.amount)}`,
    text: `Nuevo pedido #${shortId(o.id)} de ${o.buyer_name} (${o.buyer_phone}). ${ocrNote} Revisar: ${adminUrl}`,
    html: emailShell("Nuevo pago por revisar", `
      <p><strong>${escapeHtml(o.buyer_name)}</strong> · ${escapeHtml(o.buyer_phone)} · ${escapeHtml(o.buyer_email)}</p>
      ${orderSummaryHtml(o)}
      <p><strong>Lectura del comprobante:</strong> ${escapeHtml(ocrNote)}</p>
      <p><a href="${adminUrl}" style="color:#059669; font-weight:bold;">Aprobar o rechazar en el admin →</a></p>`),
  });
}

// ─────────────────────────── Rutas públicas ───────────────────────────
export const publicAssistanceOrdersRoutes = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const orderLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => `assist:${clean(req.body?.buyer_phone, 20) || clean(req.body?.buyer_email) || "anon"}`,
  message: { error: "Demasiados intentos. Escríbenos por WhatsApp y te ayudamos." },
  validate: false,
});

publicAssistanceOrdersRoutes.get("/config", (_req: Request, res: Response) => {
  res.json({
    plans: Object.entries(ASSISTANCE_PLANS).map(([id, p]) => ({ id, name: p.name, amount: p.amount })),
    payment: paymentInfo(),
  });
});

publicAssistanceOrdersRoutes.post(
  "/",
  (req, res, next) => {
    upload.single("proof")(req, res, (err: any) => {
      if (err) {
        const msg = err?.code === "LIMIT_FILE_SIZE" ? "El comprobante pesa más de 10MB." : "No pudimos leer el comprobante.";
        return res.status(400).json({ error: msg });
      }
      next();
    });
  },
  orderLimiter,
  async (req: Request, res: Response) => {
    try {
      const b = req.body || {};
      const planId = clean(b.plan_id, 20);
      const plan = ASSISTANCE_PLANS[planId];
      const buyerName = clean(b.buyer_name);
      const buyerEmail = clean(b.buyer_email).toLowerCase();
      const buyerPhone = clean(b.buyer_phone, 20).replace(/[^\d+]/g, "");
      const plate = clean(b.plate, 10).toUpperCase().replace(/[^A-Z0-9]/g, "") || null;
      const isGift = b.is_gift === "true" || b.is_gift === true;
      const beneficiaryName = isGift ? clean(b.beneficiary_name) : "";
      const beneficiaryPhone = isGift ? clean(b.beneficiary_phone, 20).replace(/[^\d+]/g, "") : "";
      const method = b.payment_method === "breb" ? "breb" : "nequi";
      const file = req.file;

      if (!plan) return res.status(400).json({ error: "Plan no válido." });
      if (!buyerName || buyerName.length < 3) return res.status(400).json({ error: "Escribe tu nombre completo." });
      if (!isEmail(buyerEmail)) return res.status(400).json({ error: "El correo no es válido." });
      if (buyerPhone.replace(/\D/g, "").length < 10) return res.status(400).json({ error: "El celular no es válido." });
      if (isGift && (!beneficiaryName || beneficiaryPhone.replace(/\D/g, "").length < 10)) {
        return res.status(400).json({ error: "Completa nombre y celular de la persona a quien le regalas el plan." });
      }
      if (b.accepts_terms !== "true" && b.accepts_terms !== true) {
        return res.status(400).json({ error: "Debes aceptar el tratamiento de datos para continuar." });
      }
      if (!file) return res.status(400).json({ error: "Adjunta el comprobante de pago." });
      if (!file.mimetype.startsWith("image/") && file.mimetype !== "application/pdf") {
        return res.status(400).json({ error: "El comprobante debe ser una imagen o PDF." });
      }

      const [proofUrl, ocr] = await Promise.all([
        uploadToR2(file, "assistance-proofs"),
        file.mimetype.startsWith("image/")
          ? parseReceipt(file.buffer, file.mimetype).catch(() => null)
          : Promise.resolve(null),
      ]);

      // Anti-duplicado: la misma referencia ya usada en otro pedido no rechazado.
      let duplicate = false;
      if (ocr?.reference_number) {
        const { data: dup } = await supabase
          .from("assistance_orders")
          .select("id")
          .eq("ocr_reference", ocr.reference_number)
          .neq("status", "rejected")
          .limit(1);
        duplicate = !!dup?.length;
      }

      const { data: order, error } = await supabase
        .from("assistance_orders")
        .insert({
          plan_id: planId,
          plan_name: plan.name,
          amount: plan.amount,
          buyer_name: buyerName,
          buyer_email: buyerEmail,
          buyer_phone: buyerPhone,
          plate,
          is_gift: isGift,
          beneficiary_name: beneficiaryName || null,
          beneficiary_phone: beneficiaryPhone || null,
          payment_method: method,
          proof_url: proofUrl,
          ocr_status: ocr?.status ?? null,
          ocr_amount: ocr?.amount ?? null,
          ocr_reference: ocr?.reference_number ?? null,
          ocr_provider_name: ocr?.provider_name ?? null,
          ocr_receipt_date: normalizeOcrDate(ocr?.receipt_date) ?? null,
          accepts_terms: true,
        })
        .select("*")
        .single();
      if (error || !order) throw error || new Error("insert failed");

      const ocrNote = !ocr
        ? "No se pudo leer automáticamente (revisar a mano)."
        : duplicate
          ? `⚠️ Referencia ${ocr.reference_number} YA usada en otro pedido.`
          : ocr.amount != null && ocr.amount >= plan.amount
            ? `Monto ${fmtCOP(ocr.amount)} coincide. Ref ${ocr.reference_number ?? "—"}.`
            : `⚠️ Monto leído ${ocr.amount != null ? fmtCOP(ocr.amount) : "—"} vs esperado ${fmtCOP(plan.amount)}.`;

      await Promise.allSettled([sendReceivedEmail(order), notifyAdmin(order, ocrNote)]);

      res.status(201).json({ id: order.id, short_id: shortId(order.id), status: order.status });
    } catch (err: any) {
      console.error("[assistance-orders] create error:", err?.message || err);
      res.status(500).json({ error: "No pudimos registrar tu pago. Escríbenos por WhatsApp y lo resolvemos." });
    }
  }
);

// ─────────────────────────── Rutas admin ───────────────────────────
const r = Router();

r.get("/", async (req: Request, res: Response) => {
  const status = clean(req.query.status, 20);
  let q = supabase.from("assistance_orders").select("*").order("created_at", { ascending: false }).limit(200);
  if (status) q = q.eq("status", status);
  const { data, error } = await q;
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

async function review(req: Request, res: Response, status: "approved" | "rejected") {
  const id = req.params.id;
  const rejectReason = status === "rejected" ? clean(req.body?.reason, 300) || null : null;
  const { data: order, error } = await supabase
    .from("assistance_orders")
    .update({
      status,
      reject_reason: rejectReason,
      reviewed_at: new Date().toISOString(),
      reviewed_by: req.adminUser?.email ?? "legacy",
    })
    .eq("id", id)
    .eq("status", "pending_review")
    .select("*")
    .single();
  if (error || !order) return res.status(409).json({ error: "El pedido no existe o ya fue revisado." });

  try {
    if (status === "approved") await sendApprovedEmail(order);
    else await sendRejectedEmail(order);
  } catch (e: any) {
    console.error("[assistance-orders] email error:", e?.message || e);
    return res.json({ ...order, email_error: true });
  }
  res.json(order);
}

r.post("/:id/approve", (req, res) => review(req, res, "approved"));
r.post("/:id/reject", (req, res) => review(req, res, "rejected"));

export default r;
