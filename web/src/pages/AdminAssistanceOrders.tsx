// Revisión de pagos de planes de asistencia (#103).
import { useCallback, useEffect, useState } from "react";
import { API_URL, requestWithBasicAuth } from "../lib/auth";

type Order = {
  id: string; plan_name: string; amount: number; created_at: string;
  buyer_name: string; buyer_email: string; buyer_phone: string; plate: string | null;
  is_gift: boolean; beneficiary_name: string | null; beneficiary_phone: string | null;
  payment_method: "nequi" | "breb"; proof_url: string;
  ocr_status: string | null; ocr_amount: number | null; ocr_reference: string | null;
  ocr_provider_name: string | null; ocr_receipt_date: string | null;
  status: "pending_review" | "approved" | "rejected"; reject_reason: string | null;
  reviewed_at: string | null; reviewed_by: string | null;
};

const TABS = [
  { id: "pending_review", label: "Por revisar" },
  { id: "approved", label: "Aprobados" },
  { id: "rejected", label: "Rechazados" },
] as const;

const fmtCOP = (n: number) => "$" + n.toLocaleString("es-CO");
const fmtDate = (s: string) => new Date(s).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" });

export default function AdminAssistanceOrders() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("pending_review");
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await requestWithBasicAuth(`${API_URL}/assistance-orders?status=${tab}`);
      setOrders(res.ok ? await res.json() : []);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  async function act(o: Order, action: "approve" | "reject") {
    let reason = "";
    if (action === "reject") {
      reason = window.prompt("Motivo del rechazo (se envía al cliente):", "No encontramos el pago en la cuenta.") || "";
      if (!reason) return;
    } else if (!window.confirm(`¿Confirmas que recibiste ${fmtCOP(o.amount)} de ${o.buyer_name}? Se le enviará el correo de activación.`)) {
      return;
    }
    setBusy(o.id);
    setMsg(null);
    try {
      const res = await requestWithBasicAuth(`${API_URL}/assistance-orders/${o.id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Error");
      setMsg(data.email_error ? "Guardado, pero el correo falló: avísale por WhatsApp." : action === "approve" ? "Aprobado y correo enviado ✅" : "Rechazado y cliente notificado");
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 mb-1">Pagos de asistencias</h1>
      <p className="text-sm text-slate-500 mb-6">Verifica en Nequi / Bancolombia que el dinero llegó antes de aprobar.</p>

      <div className="flex gap-2 mb-6">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold ${tab === t.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && <p className="mb-4 text-sm bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-3 py-2">{msg}</p>}

      {loading ? (
        <p className="text-slate-500">Cargando…</p>
      ) : orders.length === 0 ? (
        <p className="text-slate-500">No hay pedidos aquí.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {orders.map((o) => {
            const amountOk = o.ocr_amount != null && o.ocr_amount >= o.amount;
            return (
              <div key={o.id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex gap-4">
                <a href={o.proof_url} target="_blank" rel="noreferrer" className="shrink-0">
                  {o.proof_url.toLowerCase().endsWith(".pdf") ? (
                    <div className="w-24 h-32 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-500">PDF</div>
                  ) : (
                    <img src={o.proof_url} alt="Comprobante" className="w-24 h-32 object-cover rounded-lg border border-slate-200" />
                  )}
                </a>
                <div className="flex-1 min-w-0 text-sm">
                  <p className="text-xs text-slate-400">#{o.id.slice(0, 8).toUpperCase()} · {fmtDate(o.created_at)}</p>
                  <p className="font-bold text-slate-900">{o.plan_name} · {fmtCOP(o.amount)}</p>
                  <p className="text-slate-700">{o.buyer_name}</p>
                  <p className="text-slate-500 truncate">{o.buyer_phone} · {o.buyer_email}</p>
                  {o.plate && <p className="text-slate-500">Placa {o.plate}</p>}
                  {o.is_gift && <p className="text-red-600">🎁 Regalo para {o.beneficiary_name} ({o.beneficiary_phone})</p>}
                  <p className={`mt-2 text-xs rounded px-2 py-1 inline-block ${amountOk ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                    {o.payment_method === "nequi" ? "Nequi" : "Bre-B"} · OCR: {o.ocr_amount != null ? fmtCOP(o.ocr_amount) : "sin lectura"}
                    {o.ocr_reference ? ` · Ref ${o.ocr_reference}` : ""}{o.ocr_receipt_date ? ` · ${o.ocr_receipt_date}` : ""}
                  </p>
                  {o.reject_reason && <p className="mt-1 text-xs text-red-600">Motivo: {o.reject_reason}</p>}
                  {o.reviewed_by && <p className="mt-1 text-xs text-slate-400">Revisó {o.reviewed_by}</p>}
                  {o.status === "pending_review" && (
                    <div className="flex gap-2 mt-3">
                      <button disabled={busy === o.id} onClick={() => act(o, "approve")} className="px-3 py-2 rounded-lg bg-emerald-500 text-white font-semibold hover:bg-emerald-600 disabled:opacity-50">Aprobar</button>
                      <button disabled={busy === o.id} onClick={() => act(o, "reject")} className="px-3 py-2 rounded-lg bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200 disabled:opacity-50">Rechazar</button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
