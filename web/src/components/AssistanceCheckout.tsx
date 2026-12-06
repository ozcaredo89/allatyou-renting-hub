// Checkout de planes de asistencia: datos → pago Nequi/Bre-B → comprobante (#103).
import { useEffect, useState } from "react";
import { X, Copy, Check, Gift, Upload, CheckCircle2, Loader2, Smartphone, KeyRound } from "lucide-react";
import { API_URL } from "../lib/auth";
import type { CheckoutPlanId } from "../constants/assistanceCheckout";


type Config = {
  plans: { id: string; name: string; amount: number }[];
  payment: { nequi_number: string; breb_key: string | null; account_holder: string };
};

const fmtCOP = (n: number) => "$" + n.toLocaleString("es-CO");

function CopyField({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(value).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="w-full flex items-center gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 transition-colors text-left"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-emerald-600 border border-slate-200">{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-xs text-slate-500">{label}</span>
        <span className="block font-bold text-slate-900 text-lg tracking-wide truncate">{value}</span>
      </span>
      <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1 shrink-0">
        {copied ? <><Check className="w-4 h-4" /> Copiado</> : <><Copy className="w-4 h-4" /> Copiar</>}
      </span>
    </button>
  );
}

export default function AssistanceCheckout({ planId, onClose }: { planId: CheckoutPlanId; onClose: () => void }) {
  const [config, setConfig] = useState<Config | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState({
    buyer_name: "", buyer_email: "", buyer_phone: "", plate: "",
    is_gift: false, beneficiary_name: "", beneficiary_phone: "", accepts_terms: false,
  });
  const [method, setMethod] = useState<"nequi" | "breb">("nequi");
  const [proof, setProof] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/public/assistance-orders/config`)
      .then((r) => r.json())
      .then(setConfig)
      .catch(() => setError("No pudimos cargar los datos de pago. Intenta de nuevo."));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const plan = config?.plans.find((p) => p.id === planId);
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  function validateStep1(): string | null {
    if (form.buyer_name.trim().length < 3) return "Escribe tu nombre completo.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.buyer_email.trim())) return "Revisa tu correo: ahí te llega la confirmación.";
    if (form.buyer_phone.replace(/\D/g, "").length < 10) return "Escribe un celular de 10 dígitos.";
    if (form.is_gift && (form.beneficiary_name.trim().length < 3 || form.beneficiary_phone.replace(/\D/g, "").length < 10)) {
      return "Completa nombre y celular de quien recibe el regalo.";
    }
    if (!form.accepts_terms) return "Acepta el tratamiento de datos para continuar.";
    return null;
  }

  async function submit() {
    if (!proof) return setError("Adjunta la captura del comprobante.");
    setError(null);
    setSending(true);
    try {
      const fd = new FormData();
      fd.append("plan_id", planId);
      Object.entries(form).forEach(([k, v]) => fd.append(k, String(v)));
      fd.append("payment_method", method);
      fd.append("proof", proof);
      const res = await fetch(`${API_URL}/public/assistance-orders`, { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "No pudimos registrar tu pago.");
      setOrderId(data.short_id);
      setStep(3);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos registrar tu pago.");
    } finally {
      setSending(false);
    }
  }

  const input = "w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none text-slate-900";

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-900/70 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-slate-900 text-white px-6 py-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold tracking-widest text-emerald-400 uppercase">
              {step === 3 ? "¡Listo!" : `Paso ${step} de 2`}
            </p>
            <h2 className="text-lg font-bold leading-tight">{plan?.name ?? "Cargando plan…"}</h2>
            {plan && <p className="text-emerald-300 font-extrabold text-xl">{fmtCOP(plan.amount)} <span className="text-xs text-slate-400 font-medium">COP · 1 mes</span></p>}
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="p-2 -m-2 rounded-lg hover:bg-white/10"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-6 space-y-4">
          {step === 1 && (
            <>
              <input className={input} placeholder="Nombre completo" value={form.buyer_name} onChange={(e) => set("buyer_name", e.target.value)} autoComplete="name" />
              <input className={input} placeholder="Correo (aquí llega tu confirmación)" type="email" value={form.buyer_email} onChange={(e) => set("buyer_email", e.target.value)} autoComplete="email" />
              <input className={input} placeholder="Celular / WhatsApp" type="tel" inputMode="numeric" value={form.buyer_phone} onChange={(e) => set("buyer_phone", e.target.value)} autoComplete="tel" />
              <input className={input} placeholder="Placa del vehículo (opcional)" value={form.plate} onChange={(e) => set("plate", e.target.value.toUpperCase())} maxLength={7} />

              <label className={`flex items-center gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${form.is_gift ? "border-red-300 bg-red-50" : "border-slate-200"}`}>
                <input type="checkbox" checked={form.is_gift} onChange={(e) => set("is_gift", e.target.checked)} className="w-5 h-5 accent-red-500" />
                <Gift className="w-5 h-5 text-red-500" />
                <span className="font-semibold text-slate-800">Es un regalo de Navidad 🎄</span>
              </label>
              {form.is_gift && (
                <div className="space-y-3 pl-2 border-l-2 border-red-200">
                  <input className={input} placeholder="Nombre de quien recibe el regalo" value={form.beneficiary_name} onChange={(e) => set("beneficiary_name", e.target.value)} />
                  <input className={input} placeholder="Celular de quien recibe" type="tel" inputMode="numeric" value={form.beneficiary_phone} onChange={(e) => set("beneficiary_phone", e.target.value)} />
                </div>
              )}

              <label className="flex items-start gap-3 text-xs text-slate-500 cursor-pointer">
                <input type="checkbox" checked={form.accepts_terms} onChange={(e) => set("accepts_terms", e.target.checked)} className="mt-0.5 w-4 h-4 accent-emerald-600" />
                <span>Autorizo a AllAtYou a tratar mis datos para gestionar mi plan de asistencia, según la Ley 1581 de 2012 (Habeas Data).</span>
              </label>

              <button
                onClick={() => {
                  const err = validateStep1();
                  setError(err);
                  if (!err) setStep(2);
                }}
                disabled={!plan}
                className="w-full py-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-900 font-bold text-lg transition-colors disabled:opacity-50"
              >
                Continuar al pago
              </button>
            </>
          )}

          {step === 2 && config && plan && (
            <>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                {(["nequi", "breb"] as const).map((m) => (
                  <button
                    key={m}
                    disabled={m === "breb" && !config.payment.breb_key}
                    onClick={() => setMethod(m)}
                    className={`py-2.5 rounded-lg text-sm font-bold transition-colors disabled:opacity-40 ${method === m ? "bg-white shadow text-slate-900" : "text-slate-500"}`}
                  >
                    {m === "nequi" ? "Nequi" : "Llave Bre-B"}
                  </button>
                ))}
              </div>

              <ol className="text-sm text-slate-600 space-y-1 list-decimal pl-5">
                <li>Abre {method === "nequi" ? "Nequi" : "tu app bancaria (Bancolombia, Nequi, Daviplata…)"} y envía <b className="text-slate-900">{fmtCOP(plan.amount)}</b> a:</li>
              </ol>
              {method === "nequi" ? (
                <CopyField label="Número Nequi" value={config.payment.nequi_number} icon={<Smartphone className="w-5 h-5" />} />
              ) : (
                <CopyField label="Llave Bre-B" value={config.payment.breb_key || ""} icon={<KeyRound className="w-5 h-5" />} />
              )}
              <p className="text-xs text-slate-500 -mt-2">A nombre de <b>{config.payment.account_holder}</b></p>

              <ol start={2} className="text-sm text-slate-600 list-decimal pl-5">
                <li>Toma una captura del comprobante y súbela aquí:</li>
              </ol>
              <label className={`flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed cursor-pointer transition-colors ${proof ? "border-emerald-400 bg-emerald-50" : "border-slate-300 hover:border-emerald-400"}`}>
                {proof ? <CheckCircle2 className="w-8 h-8 text-emerald-500" /> : <Upload className="w-8 h-8 text-slate-400" />}
                <span className="text-sm font-semibold text-slate-700 text-center break-all">{proof ? proof.name : "Toca para subir la captura"}</span>
                <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setProof(e.target.files?.[0] ?? null)} />
              </label>

              <button
                onClick={submit}
                disabled={sending}
                className="w-full py-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-900 font-bold text-lg transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {sending ? <><Loader2 className="w-5 h-5 animate-spin" /> Enviando…</> : "Ya pagué, enviar comprobante"}
              </button>
              <button onClick={() => { setError(null); setStep(1); }} className="w-full text-sm text-slate-500 hover:text-slate-700">← Volver a mis datos</button>
            </>
          )}

          {step === 3 && (
            <div className="text-center py-4 space-y-4">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h3 className="text-2xl font-extrabold text-slate-900">¡Recibimos tu pago! 🎁</h3>
              <p className="text-slate-600">
                Pedido <b>#{orderId}</b>. Te enviamos un correo a <b>{form.buyer_email}</b> y en cuanto verifiquemos el comprobante
                te llega la confirmación de activación.
              </p>
              <button onClick={onClose} className="w-full py-3.5 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-700">Cerrar</button>
            </div>
          )}

          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>}
        </div>
      </div>
    </div>
  );
}
