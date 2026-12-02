export interface MechanicalCheckFields {
  electrical_harness_status?: string | null;
  coolant_leaks_status?: string | null;
  oil_level_status?: string | null;
  coolant_reservoir_status?: string | null;
  dashboard_idle_status?: string | null;
  obd_scan_status?: string | null;
}

export const OIL_LEVEL_OPTIONS = [
  { value: "ok", label: "Bien", badge: "✔ Bien", tone: "good" as const },
  { value: "low", label: "Bajo", badge: "⚠ Bajo", tone: "warn" as const },
  { value: "dirty", label: "Sucio o quemado", badge: "✖ Sucio o quemado", tone: "bad" as const },
];

export const COOLANT_RESERVOIR_OPTIONS = [
  { value: "ok", label: "Bien", badge: "✔ Bien", tone: "good" as const },
  { value: "low", label: "Bajo", badge: "⚠ Bajo", tone: "warn" as const },
  { value: "water_rust", label: "Con agua u oxidado", badge: "✖ Con agua u oxidado", tone: "bad" as const },
];

export const DASHBOARD_IDLE_OPTIONS = [
  { value: "normal", label: "Normal", badge: "✔ Normal", tone: "good" as const },
  { value: "check_engine", label: "Check Engine", badge: "✖ Check Engine", tone: "bad" as const },
  { value: "rough_idle", label: "Tiembla en ralentí", badge: "✖ Tiembla en ralentí", tone: "bad" as const },
  { value: "overheating", label: "Temperatura alta", badge: "✖ Temperatura alta", tone: "bad" as const },
];

export const OBD_SCAN_OPTIONS = [
  { value: "no_codes", label: "Sin códigos", badge: "✔ Sin códigos", tone: "good" as const },
  { value: "pending_codes", label: "Códigos pendientes", badge: "⚠ Códigos pendientes", tone: "bad" as const },
  { value: "active_codes", label: "Códigos activos", badge: "✖ Códigos activos", tone: "bad" as const },
];

export const HARNESS_LABELS: Record<string, string> = {
  good: "✔ Buen estado",
  damaged: "✖ Tostada / Dañada",
};

export const COOLANT_LEAKS_LABELS: Record<string, string> = {
  no_leaks: "✔ Sin fugas",
  leak_detected: "✖ Fuga detectada",
};

export const OIL_LEVEL_LABELS: Record<string, string> = Object.fromEntries(
  OIL_LEVEL_OPTIONS.map((o) => [o.value, o.badge])
);

export const COOLANT_RESERVOIR_LABELS: Record<string, string> = Object.fromEntries(
  COOLANT_RESERVOIR_OPTIONS.map((o) => [o.value, o.badge])
);

export const DASHBOARD_IDLE_LABELS: Record<string, string> = Object.fromEntries(
  DASHBOARD_IDLE_OPTIONS.map((o) => [o.value, o.badge])
);

export const OBD_SCAN_LABELS: Record<string, string> = Object.fromEntries(
  OBD_SCAN_OPTIONS.map((o) => [o.value, o.badge])
);

export function formatObdLabel(status: string | null | undefined, codes?: string | null): string {
  if (!status) return "No registrado";
  const base = OBD_SCAN_LABELS[status] || status;
  const trimmed = codes?.trim();
  return status !== "no_codes" && trimmed ? `${base} (${trimmed})` : base;
}

/**
 * Aviso visual "Revisar en taller" (sin cambiar el estado del vehículo).
 * Se activa si cualquiera de los chequeos críticos presenta condición de riesgo.
 */
export function needsWorkshopReview(insp: MechanicalCheckFields | null | undefined): boolean {
  if (!insp) return false;
  return (
    insp.oil_level_status === "dirty" ||
    insp.coolant_reservoir_status === "water_rust" ||
    Boolean(insp.dashboard_idle_status && insp.dashboard_idle_status !== "normal") ||
    Boolean(insp.obd_scan_status && insp.obd_scan_status !== "no_codes") ||
    insp.electrical_harness_status === "damaged" ||
    insp.coolant_leaks_status === "leak_detected"
  );
}

export function getCheckBadgeClass(value: string | null | undefined): string {
  if (!value) return "bg-slate-100 text-slate-500";
  if (value === "good" || value === "no_leaks" || value === "ok" || value === "normal" || value === "no_codes") {
    return "bg-emerald-100 text-emerald-800";
  }
  if (value === "low") {
    return "bg-amber-100 text-amber-800";
  }
  return "bg-rose-100 text-rose-800";
}

export function getCheckTextClass(value: string | null | undefined): string {
  if (!value) return "text-slate-500";
  if (value === "good" || value === "no_leaks" || value === "ok" || value === "normal" || value === "no_codes") {
    return "text-emerald-700";
  }
  if (value === "low") {
    return "text-amber-700";
  }
  return "text-rose-700";
}
