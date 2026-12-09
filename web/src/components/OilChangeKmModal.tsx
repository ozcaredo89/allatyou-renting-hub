// Registrar el km del último cambio de aceite cuando quedó "km desconocido" (Issue #123).
// Se guarda como lectura manual del día del cambio; reglas en docs/specs/recordatorios.md.
import { useState } from "react";
import { Droplets, X } from "lucide-react";
import { ensureBasicAuth } from "../lib/auth";

const API = (import.meta.env.VITE_API_URL as string).replace(/\/+$/, "");

type Props = {
  plate: string;
  date: string; // YYYY-MM-DD del último cambio de aceite
  onClose: () => void;
  onSaved: () => void;
};

export function OilChangeKmModal({ plate, date, onClose, onSaved }: Props) {
  const [km, setKm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(km.replace(/\D/g, ""));
    if (!n) return setError("Digita el kilometraje que tenía el carro ese día.");
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API}/vehicles/${plate}/oil-change-km`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: ensureBasicAuth() },
        body: JSON.stringify({ date, mileage_km: n }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "No se pudo guardar el kilometraje.");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el kilometraje.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-5"
      >
        <div className="flex items-start justify-between mb-3">
          <h3 className="flex items-center gap-2 font-bold text-slate-800">
            <Droplets className="w-5 h-5 text-amber-600" /> Km del cambio de aceite
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-sm text-slate-600 mb-3">
          ¿Cuál era el kilometraje de <b>{plate}</b> en el cambio de aceite del <b>{date}</b>?
        </p>
        <input
          type="text"
          inputMode="numeric"
          autoFocus
          value={km ? new Intl.NumberFormat("es-CO").format(Number(km.replace(/\D/g, "")) || 0) : ""}
          onChange={(e) => setKm(e.target.value.replace(/\D/g, ""))}
          placeholder="Ej: 45.230"
          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-lg font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
        <p className="text-[11px] text-slate-400 mt-1">Queda como lectura manual de ese día y el semáforo de aceite pasa a contar por km.</p>
        {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
        <div className="flex gap-2 mt-4">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-300 rounded-xl py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="flex-1 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl py-2 text-sm font-bold">
            {saving ? "Guardando..." : "Guardar"}
          </button>
        </div>
      </form>
    </div>
  );
}
