import { useEffect, useState } from "react";
import { ensureBasicAuth, clearBasicAuth } from "../lib/auth";
import { Eye, X, User, FileText, Truck, Edit, Save, History, Trash2, Gauge, Fuel, Share2, Timer, Car, AlertTriangle, PlayCircle, Rotate3d, Zap, Droplets, Wrench, Activity, Cpu } from "lucide-react";
import { ImageViewer } from "../components/ImageViewer";
import VehicleDamage3DMapper, { type VehicleDamagePoint } from "../components/VehicleDamage3DMapper";
import { formatDuration } from "../utils/formatDuration";
import {
    OIL_LEVEL_OPTIONS,
    COOLANT_RESERVOIR_OPTIONS,
    DASHBOARD_IDLE_OPTIONS,
    OBD_SCAN_OPTIONS,
    OIL_LEVEL_LABELS,
    COOLANT_RESERVOIR_LABELS,
    DASHBOARD_IDLE_LABELS,
    formatObdLabel,
    needsWorkshopReview,
    getCheckBadgeClass,
} from "../utils/inspectionHelpers";

const API = (import.meta.env.VITE_API_URL as string).replace(/\/+$/, "");

const PHOTO_LABELS: Record<string, string> = {
    front: "Frente",
    back: "Atrás",
    left: "Lado Izquierdo",
    right: "Lado Derecho",
    engine: "Motor",
    dashboard_running: "Tablero encendido (testigos y km)",
    obd_scan: "Pantalla del escáner",
    interior_dash: "Tablero",
    interior_front: "Sillas Delanteras",
    interior_back: "Sillas Traseras",
    tires_front_left: "Llanta Del. Izq.",
    tires_front_right: "Llanta Del. Der.",
    tires_back_left: "Llanta Tras. Izq.",
    tires_back_right: "Llanta Tras. Der."
};

const FUEL_OPTIONS = [
    { value: "empty", label: "Vacío", short: "E", color: "text-rose-600 bg-rose-50 border-rose-200" },
    { value: "1/4", label: "1/4", short: "1/4", color: "text-amber-600 bg-amber-50 border-amber-200" },
    { value: "1/2", label: "1/2", short: "1/2", color: "text-yellow-700 bg-yellow-50 border-yellow-200" },
    { value: "3/4", label: "3/4", short: "3/4", color: "text-emerald-600 bg-emerald-50 border-emerald-200" },
    { value: "full", label: "Lleno", short: "F", color: "text-emerald-700 bg-emerald-100 border-emerald-300" },
];

type InspectionLog = {
    id: number;
    actor_name: string;
    change_summary: string;
    created_at: string;
};

type Inspection = {
    id: number;
    vehicle_plate: string;
    driver_id: number;
    driver?: { id?: number; full_name?: string; phone?: string };
    created_at: string;
    type: string;
    mileage?: number | null;
    fuel_level?: string | null;
    photos: Record<string, string>;
    damages?: VehicleDamagePoint[];
    comments: string;
    inspector_name: string;
    status?: "draft" | "completed";
    continue_token?: string | null;
    started_at?: string | null;
    completed_at?: string | null;
    duration_seconds?: number | null;
    road_test?: boolean | null;
    electrical_harness_status?: "good" | "damaged" | null;
    coolant_leaks_status?: "no_leaks" | "leak_detected" | null;
    oil_level_status?: "ok" | "low" | "dirty" | null;
    coolant_reservoir_status?: "ok" | "low" | "water_rust" | null;
    dashboard_idle_status?: "normal" | "check_engine" | "rough_idle" | "overheating" | null;
    obd_scan_status?: "no_codes" | "pending_codes" | "active_codes" | null;
    obd_codes?: string | null;
};

const continueUrlOf = (insp: Inspection) =>
    insp.continue_token ? `${window.location.origin}/inspection/continue/${insp.continue_token}` : "";

// Tiempo transcurrido de un borrador abierto: usa tiempo efectivo (duration_seconds) si ya fue guardado, o tiempo desde started_at
const openSecs = (insp: Inspection) =>
    insp.duration_seconds != null && insp.duration_seconds > 0
        ? insp.duration_seconds
        : insp.started_at ? (Date.now() - new Date(insp.started_at).getTime()) / 1000 : 0;

export default function AdminInspections() {
    const [inspections, setInspections] = useState<Inspection[]>([]);
    const [loading, setLoading] = useState(false);
    const [selected, setSelected] = useState<Inspection | null>(null);

    // Estados de Edición y Logs
    const [isEditing, setIsEditing] = useState(false);
    const [editForm, setEditForm] = useState<Partial<Inspection>>({});
    const [logs, setLogs] = useState<InspectionLog[]>([]);
    const [showLogs, setShowLogs] = useState(false);
    const [saving, setSaving] = useState(false);
    const [viewingImages, setViewingImages] = useState<{ urls: { url: string; title?: string }[]; startingIndex: number } | null>(null);
    const [onlyDrafts, setOnlyDrafts] = useState(false);

    useEffect(() => {
        loadData();
    }, []);

    const drafts = inspections.filter(i => i.status === "draft");
    const visibleInspections = onlyDrafts ? drafts : inspections;

    // Cargar logs cuando se selecciona una inspección
    useEffect(() => {
        if (selected?.id) {
            fetch(`${API}/inspections/${selected.id}/logs`, { headers: { Authorization: ensureBasicAuth() } })
                .then(res => res.json())
                .then(data => setLogs(Array.isArray(data) ? data : []))
                .catch(console.error);
        }
    }, [selected]);

    const loadData = async () => {
        setLoading(true);
        try {
            const auth = ensureBasicAuth();
            const res = await fetch(`${API}/inspections`, { headers: { Authorization: auth } });

            if (res.status === 401) {
                clearBasicAuth();
                window.location.reload();
                return;
            }

            const data = await res.json();
            setInspections(Array.isArray(data) ? data : []);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    const formatDate = (dateStr: string) => {
        return new Date(dateStr).toLocaleString("es-CO", {
            day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit"
        });
    };

    // --- HANDLERS DE EDICIÓN ---

    const handleEditClick = () => {
        setEditForm({ ...selected, damages: [...(selected?.damages || [])] }); // Copiar datos al form temporal
        setIsEditing(true);
    };

    const handleCancelEdit = () => {
        setIsEditing(false);
        setEditForm({});
    };

    const removePhoto = (photoKey: string) => {
        if (!editForm.photos) return;
        const newPhotos = { ...editForm.photos };
        delete newPhotos[photoKey];
        setEditForm({ ...editForm, photos: newPhotos });
    };

    const handleSaveChanges = async () => {
        if (!selected) return;

        const reason = prompt("Por favor ingresa el motivo del cambio (Obligatorio para auditoría):");
        if (!reason) return; // Obligar a poner motivo

        setSaving(true);
        try {
            const auth = ensureBasicAuth();
            const res = await fetch(`${API}/inspections/${selected.id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json", Authorization: auth },
                body: JSON.stringify({
                    ...editForm,
                    editor_name: "Admin",
                    change_summary: reason
                })
            });

            if (!res.ok) throw new Error("Error actualizando");

            alert("✅ Cambios guardados correctamente");
            setIsEditing(false);
            loadData(); // Recargar tabla principal

            // Actualizar el seleccionado en caliente
            const updated = await res.json();
            setSelected(updated.inspection);

        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : "Error al actualizar";
            alert(msg);
        } finally {
            setSaving(false);
        }
    };

    const handleShareContinue = (insp: Inspection) => {
        const url = continueUrlOf(insp);
        if (!url) return;
        const dmgCount = insp.damages?.length || 0;
        const text = `🛠️ *INSPECCIÓN EN PROGRESO — CONTINÚALA*\n🚗 *Vehículo:* ${insp.vehicle_plate}\n👤 *Último avance:* ${insp.inspector_name || "N/A"}\n⏱️ *Abierta hace:* ${formatDuration(openSecs(insp))}\n📸 *Fotos tomadas:* ${Object.keys(insp.photos || {}).length}\n${dmgCount > 0 ? `⚠️ *Daños marcados en 3D:* ${dmgCount}\n` : ""}\n👉 *Continúa y finaliza aquí:* ${url}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
    };

    const handleShareWhatsApp = (insp: Inspection) => {
        if (insp.status === "draft") return handleShareContinue(insp);
        const viewUrl = `${window.location.origin}/inspection/${insp.id}`;
        const kmText = insp.mileage ? `${Number(insp.mileage).toLocaleString("es-CO")} km` : "No registrado";
        const fuelText = insp.fuel_level ? insp.fuel_level : "No registrado";
        const typeLabel = insp.type === "entrega" ? "Entrega" : insp.type === "recepcion" ? "Recepción" : "Control General";
        const dmgCount = insp.damages?.length || 0;
        const harnessText = insp.electrical_harness_status === 'good' ? '✔ Buen estado' : insp.electrical_harness_status === 'damaged' ? '✖ Tostada / Dañada' : null;
        const coolantText = insp.coolant_leaks_status === 'no_leaks' ? '✔ Sin fugas' : insp.coolant_leaks_status === 'leak_detected' ? '✖ Fuga detectada' : null;
        const oilText = insp.oil_level_status ? (OIL_LEVEL_LABELS[insp.oil_level_status] || insp.oil_level_status) : null;
        const reservoirText = insp.coolant_reservoir_status ? (COOLANT_RESERVOIR_LABELS[insp.coolant_reservoir_status] || insp.coolant_reservoir_status) : null;
        const idleText = insp.dashboard_idle_status ? (DASHBOARD_IDLE_LABELS[insp.dashboard_idle_status] || insp.dashboard_idle_status) : null;
        const obdText = insp.obd_scan_status ? formatObdLabel(insp.obd_scan_status, insp.obd_codes) : null;
        const workshopAlert = needsWorkshopReview(insp);

        const text = `📋 *ACTA DE INSPECCIÓN VEHICULAR*\n${workshopAlert ? `🚨 *AVISO: REVISAR EN TALLER*\n` : ""}🚗 *Vehículo:* ${insp.vehicle_plate}\n📅 *Fecha:* ${formatDate(insp.created_at)}\n🔍 *Tipo:* ${typeLabel}\n👤 *Inspector:* ${insp.inspector_name || "N/A"}\n🛣️ *Kilometraje:* ${kmText}\n⛽ *Combustible:* ${fuelText}\n🚦 *Prueba de ruta:* ${insp.road_test ? "Sí" : insp.road_test === false ? "No" : "No registrado"}\n${harnessText ? `⚡ *Ramal eléctrico:* ${harnessText}\n` : ""}${coolantText ? `💧 *Fugas de refrigerante:* ${coolantText}\n` : ""}${oilText ? `🛢️ *Aceite:* ${oilText}\n` : ""}${reservoirText ? `🧪 *Tarro refrigerante:* ${reservoirText}\n` : ""}${idleText ? `📟 *Tablero / Ralentí:* ${idleText}\n` : ""}${obdText ? `💻 *Escáner OBD:* ${obdText}\n` : ""}${dmgCount > 0 ? `⚠️ *Daños marcados en 3D:* ${dmgCount}\n` : ""}${insp.duration_seconds ? `⏱️ *Duración de la revisión:* ${formatDuration(insp.duration_seconds)}\n` : ""}\n📸 *Ver reporte y fotos:* ${viewUrl}`;

        const cleanPhone = (insp.driver?.phone || "").replace(/\D/g, "");
        const waUrl = cleanPhone
            ? `https://wa.me/57${cleanPhone.startsWith("57") ? cleanPhone.slice(2) : cleanPhone}?text=${encodeURIComponent(text)}`
            : `https://wa.me/?text=${encodeURIComponent(text)}`;

        window.open(waUrl, "_blank");
    };

    const TypeBadge = ({ type }: { type: string }) => {
        const styles = {
            entrega: "bg-emerald-100 text-emerald-700",
            recepcion: "bg-blue-100 text-blue-700",
            general: "bg-slate-100 text-slate-600"
        };
        const color = styles[type as keyof typeof styles] || styles.general;
        return <span className={`px-2 py-1 rounded-full text-[10px] uppercase font-bold ${color}`}>{type}</span>;
    };

    const FuelBadge = ({ level }: { level?: string | null }) => {
        if (!level) return <span className="text-slate-400 text-xs">-</span>;
        const opt = FUEL_OPTIONS.find(f => f.value === level);
        return (
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${opt?.color || "text-slate-600 bg-slate-100 border-slate-200"}`}>
                <Fuel className="w-3 h-3" /> {opt?.label || level}
            </span>
        );
    };

    return (
        <div className="min-h-screen bg-slate-50 p-6">
            <div className="max-w-7xl mx-auto space-y-6">

                {/* HEADER */}
                <div className="flex justify-between items-center">
                    <div>
                        <h1 className="text-2xl font-bold text-slate-900">Auditoría de Inspecciones</h1>
                        <p className="text-slate-500 text-sm">Registro histórico de revisiones de flota, croquis 3D de daños, odómetro y estado de combustible</p>
                    </div>
                    <div className="flex items-center gap-4">
                        <label className="flex items-center gap-1.5 text-sm text-slate-600 font-semibold cursor-pointer">
                            <input type="checkbox" checked={onlyDrafts} onChange={e => setOnlyDrafts(e.target.checked)} />
                            Solo abiertas
                        </label>
                        <button onClick={loadData} className="text-sm text-emerald-600 font-bold hover:underline">
                            Refrescar Lista
                        </button>
                    </div>
                </div>

                {/* AVISO DE INSPECCIONES ABIERTAS */}
                {drafts.length > 0 && (
                    <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 shadow-sm">
                        <div className="flex items-center gap-2 text-amber-800 font-black text-sm mb-3">
                            <AlertTriangle className="w-5 h-5" />
                            {drafts.length === 1
                                ? "Hay 1 inspección abierta pendiente de completar y cerrar"
                                : `Hay ${drafts.length} inspecciones abiertas pendientes de completar y cerrar`}
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {drafts.map(d => (
                                <div key={d.id} className="bg-white border border-amber-200 rounded-lg px-3 py-2 flex items-center gap-3 text-xs">
                                    <span className="font-black text-slate-800">{d.vehicle_plate}</span>
                                    <span className="text-slate-500">{d.inspector_name || "Sin nombre"}</span>
                                    <span className="font-mono text-amber-700 flex items-center gap-1">
                                        <Timer className="w-3 h-3" /> {formatDuration(openSecs(d))}
                                    </span>
                                    <a href={continueUrlOf(d)} target="_blank" rel="noreferrer" className="text-emerald-700 font-bold hover:underline flex items-center gap-1">
                                        <PlayCircle className="w-3.5 h-3.5" /> Continuar
                                    </a>
                                    <button onClick={() => handleShareContinue(d)} className="text-emerald-700 font-bold hover:underline flex items-center gap-1">
                                        <Share2 className="w-3.5 h-3.5" /> Pasar
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* TABLA PRINCIPAL */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="min-w-full text-sm text-left">
                            <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                                <tr>
                                    <th className="px-6 py-4">Fecha</th>
                                    <th className="px-6 py-4">Estado</th>
                                    <th className="px-6 py-4">Vehículo</th>
                                    <th className="px-6 py-4">Conductor</th>
                                    <th className="px-6 py-4">Tipo</th>
                                    <th className="px-6 py-4">Kilometraje</th>
                                    <th className="px-6 py-4">Combustible</th>
                                    <th className="px-6 py-4">Daños 3D</th>
                                    <th className="px-6 py-4">Prueba ruta</th>
                                    <th className="px-6 py-4">Duración</th>
                                    <th className="px-6 py-4">Inspector</th>
                                    <th className="px-6 py-4 text-right">Acción</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {loading ? (
                                    <tr><td colSpan={12} className="p-8 text-center text-slate-400">Cargando...</td></tr>
                                ) : visibleInspections.length === 0 ? (
                                    <tr><td colSpan={12} className="p-8 text-center text-slate-400">No hay registros aún.</td></tr>
                                ) : (
                                    visibleInspections.map(i => {
                                        const dmgCount = i.damages?.length || 0;
                                        return (
                                            <tr key={i.id} className={`transition-colors ${i.status === "draft" ? "bg-amber-50/60 hover:bg-amber-50" : "hover:bg-slate-50"}`}>
                                                <td className="px-6 py-4 font-mono text-slate-600 whitespace-nowrap">{formatDate(i.created_at)}</td>
                                                <td className="px-6 py-4">
                                                    {i.status === "draft" ? (
                                                        <span className="px-2 py-1 rounded-full text-[10px] uppercase font-black bg-amber-100 text-amber-800 border border-amber-300 whitespace-nowrap">Abierta</span>
                                                    ) : (
                                                        <span className="px-2 py-1 rounded-full text-[10px] uppercase font-bold bg-emerald-50 text-emerald-700 whitespace-nowrap">Cerrada</span>
                                                    )}
                                                </td>
                                                <td className="px-6 py-4 font-black">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span>{i.vehicle_plate}</span>
                                                        {needsWorkshopReview(i) && (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] uppercase font-black bg-rose-600 text-white whitespace-nowrap shadow-sm">
                                                                <AlertTriangle className="w-3 h-3" /> Revisar en taller
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4 text-slate-600">{i.driver?.full_name || "N/A"}</td>
                                                <td className="px-6 py-4"><TypeBadge type={i.type} /></td>
                                                <td className="px-6 py-4 font-mono font-bold text-slate-700">
                                                    {i.mileage ? `${Number(i.mileage).toLocaleString("es-CO")} km` : "-"}
                                                </td>
                                                <td className="px-6 py-4"><FuelBadge level={i.fuel_level} /></td>
                                                <td className="px-6 py-4">
                                                    {dmgCount > 0 ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                                                            <Rotate3d className="w-3 h-3" /> {dmgCount}
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-400 text-xs">0</span>
                                                    )}
                                                </td>
                                                <td className="px-6 py-4 text-xs font-bold text-slate-600">
                                                    {i.road_test === true ? "Sí" : i.road_test === false ? "No" : "-"}
                                                </td>
                                                <td className="px-6 py-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                                                    {i.status === "draft"
                                                        ? <span className="text-amber-700">{formatDuration(openSecs(i))} (abierta)</span>
                                                        : i.duration_seconds != null ? formatDuration(i.duration_seconds) : "-"}
                                                </td>
                                                <td className="px-6 py-4 text-slate-500 text-xs uppercase">{i.inspector_name || "-"}</td>
                                                <td className="px-6 py-4 text-right">
                                                    <div className="flex items-center justify-end gap-1">
                                                        {i.status === "draft" && (
                                                            <a
                                                                href={continueUrlOf(i)}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="text-amber-700 hover:bg-amber-100 p-2 rounded-full transition-colors"
                                                                title="Continuar inspección"
                                                            >
                                                                <PlayCircle className="w-4 h-4" />
                                                            </a>
                                                        )}
                                                        <button
                                                            onClick={() => handleShareWhatsApp(i)}
                                                            className="text-emerald-600 hover:bg-emerald-50 p-2 rounded-full transition-colors"
                                                            title="Compartir por WhatsApp"
                                                        >
                                                            <Share2 className="w-4 h-4" />
                                                        </button>
                                                        <button
                                                            onClick={() => { setSelected(i); setIsEditing(false); setShowLogs(false); }}
                                                            className="text-slate-600 hover:bg-slate-100 p-2 rounded-full transition-colors"
                                                            title="Ver Detalle"
                                                        >
                                                            <Eye className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* MODAL / VISOR DE DETALLE */}
            {selected && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white w-full max-w-5xl h-[90vh] rounded-2xl flex flex-col shadow-2xl overflow-hidden relative">

                        {/* HEADER DEL MODAL */}
                        <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                            <div className="flex items-center gap-4">
                                <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-sm">
                                    <span className="block text-xs text-slate-400 font-bold uppercase">Placa</span>
                                    <span className="text-xl font-black text-slate-800">{selected.vehicle_plate}</span>
                                </div>
                                <div>
                                    <div className="flex items-center gap-2 mb-1">
                                        {isEditing ? (
                                            <select
                                                className="p-1 border border-slate-300 rounded text-xs bg-white"
                                                value={editForm.type}
                                                onChange={e => setEditForm({ ...editForm, type: e.target.value })}
                                            >
                                                <option value="general">General</option>
                                                <option value="entrega">Entrega</option>
                                                <option value="recepcion">Recepción</option>
                                            </select>
                                        ) : (
                                            <TypeBadge type={selected.type} />
                                        )}
                                        <span className="text-xs text-slate-400 font-mono">{formatDate(selected.created_at)}</span>
                                    </div>
                                    <div className="flex items-center gap-2 text-sm text-slate-600">
                                        <User className="w-4 h-4" />
                                        <span className="font-bold">{selected.driver?.full_name || "Sin conductor"}</span>
                                        {selected.driver?.phone && (
                                            <span className="text-xs text-slate-400 font-mono">({selected.driver.phone})</span>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                {/* BOTONES DE ACCIÓN */}
                                {!isEditing && (
                                    <>
                                        <button
                                            onClick={() => handleShareWhatsApp(selected)}
                                            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold transition-colors"
                                            title="Compartir por WhatsApp"
                                        >
                                            <Share2 className="w-3.5 h-3.5" /> WhatsApp
                                        </button>
                                        <button
                                            onClick={() => setShowLogs(!showLogs)}
                                            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-colors ${showLogs ? 'bg-slate-200 text-slate-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                                        >
                                            <History className="w-3.5 h-3.5" /> Logs
                                        </button>
                                        <button
                                            onClick={handleEditClick}
                                            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-xs font-bold transition-colors"
                                        >
                                            <Edit className="w-3.5 h-3.5" /> Editar
                                        </button>
                                    </>
                                )}

                                {isEditing && (
                                    <>
                                        <button
                                            onClick={handleCancelEdit}
                                            disabled={saving}
                                            className="px-3 py-2 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 text-xs font-bold"
                                        >
                                            Cancelar
                                        </button>
                                        <button
                                            onClick={handleSaveChanges}
                                            disabled={saving}
                                            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 text-xs font-bold shadow-lg"
                                        >
                                            <Save className="w-3.5 h-3.5" /> {saving ? "Guardando..." : "Guardar"}
                                        </button>
                                    </>
                                )}

                                <div className="w-px h-6 bg-slate-200 mx-2"></div>
                                <button onClick={() => setSelected(null)} className="p-2 hover:bg-slate-200 rounded-full transition-colors">
                                    <X className="w-6 h-6 text-slate-500" />
                                </button>
                            </div>
                        </div>

                        {/* CONTENIDO SCROLLABLE */}
                        <div className="flex-1 overflow-y-auto p-6 bg-slate-100 relative space-y-6">

                            {/* OVERLAY DE LOGS */}
                            {showLogs && (
                                <div className="absolute top-0 right-0 w-80 h-full bg-white border-l border-slate-200 shadow-xl z-20 overflow-y-auto p-4 animate-in slide-in-from-right duration-200">
                                    <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2 border-b pb-2">
                                        <History className="w-4 h-4" /> Historial de Cambios
                                    </h3>
                                    <div className="space-y-4">
                                        {logs.length === 0 ? <p className="text-xs text-slate-400">Sin cambios registrados.</p> : logs.map(log => (
                                            <div key={log.id} className="border-b border-slate-100 pb-2">
                                                <p className="text-xs font-bold text-slate-700">{log.actor_name}</p>
                                                <p className="text-[10px] text-slate-500 mb-1">{formatDate(log.created_at)}</p>
                                                <p className="text-xs text-slate-600 bg-slate-50 p-2 rounded italic">"{log.change_summary}"</p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* ESTADO, PRUEBA DE RUTA Y DURACIÓN */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                                        <Car className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Prueba de ruta</span>
                                        {isEditing ? (
                                            <select
                                                value={editForm.road_test == null ? "" : String(editForm.road_test)}
                                                onChange={e => setEditForm({ ...editForm, road_test: e.target.value === "" ? null : e.target.value === "true" })}
                                                className="block p-1 text-xs border border-slate-300 rounded font-bold bg-white"
                                            >
                                                <option value="">-- Sin registrar --</option>
                                                <option value="true">Sí</option>
                                                <option value="false">No</option>
                                            </select>
                                        ) : (
                                            <p className="text-lg font-black text-slate-800">
                                                {selected.road_test === true ? "Sí, se probó andando" : selected.road_test === false ? "No" : "No registrado"}
                                            </p>
                                        )}
                                    </div>
                                </div>
                                <div className={`p-4 rounded-xl border shadow-sm flex items-center gap-3 ${selected.status === "draft" ? "bg-amber-50 border-amber-300" : "bg-white border-slate-200"}`}>
                                    <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                                        <Timer className="w-5 h-5" />
                                    </div>
                                    <div className="flex-1">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                            {selected.status === "draft" ? "Abierta hace (pendiente de cerrar)" : "Duración de la revisión"}
                                        </span>
                                        <p className="text-lg font-black text-slate-800 font-mono">
                                            {selected.status === "draft"
                                                ? formatDuration(openSecs(selected))
                                                : selected.duration_seconds != null ? formatDuration(selected.duration_seconds) : "No registrado"}
                                        </p>
                                        {selected.status === "draft" && (
                                            <a href={continueUrlOf(selected)} target="_blank" rel="noreferrer" className="text-xs font-bold text-emerald-700 hover:underline">
                                                Continuar inspección →
                                            </a>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* CHEQUEO DE VANO MOTOR / MECÁNICA */}
                            {(selected.electrical_harness_status ||
                                selected.coolant_leaks_status ||
                                selected.oil_level_status ||
                                selected.coolant_reservoir_status ||
                                selected.dashboard_idle_status ||
                                selected.obd_scan_status ||
                                isEditing) && (
                                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <div className="flex items-center gap-2">
                                            <Wrench className="w-4 h-4 text-emerald-600" />
                                            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Chequeo Mecánico Crítico</span>
                                        </div>
                                        {needsWorkshopReview(isEditing ? editForm : selected) && (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] uppercase font-black bg-rose-600 text-white shadow-sm">
                                                <AlertTriangle className="w-3 h-3" /> Revisar en taller
                                            </span>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                                        <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                                            <span className="text-slate-600 font-medium flex items-center gap-1.5 text-xs">
                                                <Zap className="w-4 h-4 text-amber-500" /> Ramal eléctrico:
                                            </span>
                                            {isEditing ? (
                                                <select
                                                    value={editForm.electrical_harness_status || ""}
                                                    onChange={e => setEditForm({ ...editForm, electrical_harness_status: (e.target.value as "good" | "damaged") || null })}
                                                    className="p-1 text-xs border border-slate-300 rounded font-bold bg-white"
                                                >
                                                    <option value="">-- Sin registrar --</option>
                                                    <option value="good">✔ Buen estado</option>
                                                    <option value="damaged">✖ Tostada / Dañada</option>
                                                </select>
                                            ) : (
                                                <span className={`font-black text-xs px-2.5 py-1 rounded-lg ${getCheckBadgeClass(selected.electrical_harness_status)}`}>
                                                    {selected.electrical_harness_status === 'good' ? '✔ Buen estado' : selected.electrical_harness_status === 'damaged' ? '✖ Tostada / Dañada' : 'No registrado'}
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                                            <span className="text-slate-600 font-medium flex items-center gap-1.5 text-xs">
                                                <Droplets className="w-4 h-4 text-blue-500" /> Fugas de refrigerante:
                                            </span>
                                            {isEditing ? (
                                                <select
                                                    value={editForm.coolant_leaks_status || ""}
                                                    onChange={e => setEditForm({ ...editForm, coolant_leaks_status: (e.target.value as "no_leaks" | "leak_detected") || null })}
                                                    className="p-1 text-xs border border-slate-300 rounded font-bold bg-white"
                                                >
                                                    <option value="">-- Sin registrar --</option>
                                                    <option value="no_leaks">✔ Sin fugas</option>
                                                    <option value="leak_detected">✖ Fuga detectada</option>
                                                </select>
                                            ) : (
                                                <span className={`font-black text-xs px-2.5 py-1 rounded-lg ${getCheckBadgeClass(selected.coolant_leaks_status)}`}>
                                                    {selected.coolant_leaks_status === 'no_leaks' ? '✔ Sin fugas' : selected.coolant_leaks_status === 'leak_detected' ? '✖ Fuga detectada' : 'No registrado'}
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                                            <span className="text-slate-600 font-medium flex items-center gap-1.5 text-xs">
                                                <Droplets className="w-4 h-4 text-amber-600" /> Aceite:
                                            </span>
                                            {isEditing ? (
                                                <select
                                                    value={editForm.oil_level_status || ""}
                                                    onChange={e => setEditForm({ ...editForm, oil_level_status: (e.target.value as "ok" | "low" | "dirty") || null })}
                                                    className="p-1 text-xs border border-slate-300 rounded font-bold bg-white"
                                                >
                                                    <option value="">-- Sin registrar --</option>
                                                    {OIL_LEVEL_OPTIONS.map(o => (
                                                        <option key={o.value} value={o.value}>{o.badge}</option>
                                                    ))}
                                                </select>
                                            ) : (
                                                <span className={`font-black text-xs px-2.5 py-1 rounded-lg ${getCheckBadgeClass(selected.oil_level_status)}`}>
                                                    {selected.oil_level_status ? (OIL_LEVEL_LABELS[selected.oil_level_status] || selected.oil_level_status) : 'No registrado'}
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                                            <span className="text-slate-600 font-medium flex items-center gap-1.5 text-xs">
                                                <Droplets className="w-4 h-4 text-cyan-600" /> Tarro refrigerante:
                                            </span>
                                            {isEditing ? (
                                                <select
                                                    value={editForm.coolant_reservoir_status || ""}
                                                    onChange={e => setEditForm({ ...editForm, coolant_reservoir_status: (e.target.value as "ok" | "low" | "water_rust") || null })}
                                                    className="p-1 text-xs border border-slate-300 rounded font-bold bg-white"
                                                >
                                                    <option value="">-- Sin registrar --</option>
                                                    {COOLANT_RESERVOIR_OPTIONS.map(o => (
                                                        <option key={o.value} value={o.value}>{o.badge}</option>
                                                    ))}
                                                </select>
                                            ) : (
                                                <span className={`font-black text-xs px-2.5 py-1 rounded-lg ${getCheckBadgeClass(selected.coolant_reservoir_status)}`}>
                                                    {selected.coolant_reservoir_status ? (COOLANT_RESERVOIR_LABELS[selected.coolant_reservoir_status] || selected.coolant_reservoir_status) : 'No registrado'}
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100 sm:col-span-2">
                                            <span className="text-slate-600 font-medium flex items-center gap-1.5 text-xs">
                                                <Activity className="w-4 h-4 text-indigo-600" /> Tablero / motor en ralentí:
                                            </span>
                                            {isEditing ? (
                                                <select
                                                    value={editForm.dashboard_idle_status || ""}
                                                    onChange={e => setEditForm({ ...editForm, dashboard_idle_status: (e.target.value as "normal" | "check_engine" | "rough_idle" | "overheating") || null })}
                                                    className="p-1 text-xs border border-slate-300 rounded font-bold bg-white"
                                                >
                                                    <option value="">-- Sin registrar --</option>
                                                    {DASHBOARD_IDLE_OPTIONS.map(o => (
                                                        <option key={o.value} value={o.value}>{o.badge}</option>
                                                    ))}
                                                </select>
                                            ) : (
                                                <span className={`font-black text-xs px-2.5 py-1 rounded-lg ${getCheckBadgeClass(selected.dashboard_idle_status)}`}>
                                                    {selected.dashboard_idle_status ? (DASHBOARD_IDLE_LABELS[selected.dashboard_idle_status] || selected.dashboard_idle_status) : 'No registrado'}
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex flex-col gap-2 p-3 rounded-lg bg-slate-50 border border-slate-100 sm:col-span-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-slate-600 font-medium flex items-center gap-1.5 text-xs">
                                                    <Cpu className="w-4 h-4 text-violet-600" /> Escáner OBD (computadora):
                                                </span>
                                                {isEditing ? (
                                                    <select
                                                        value={editForm.obd_scan_status || ""}
                                                        onChange={e => {
                                                            const next = (e.target.value as "no_codes" | "pending_codes" | "active_codes") || null;
                                                            setEditForm({
                                                                ...editForm,
                                                                obd_scan_status: next,
                                                                obd_codes: next === "no_codes" || !next ? null : editForm.obd_codes,
                                                            });
                                                        }}
                                                        className="p-1 text-xs border border-slate-300 rounded font-bold bg-white"
                                                    >
                                                        <option value="">-- Sin registrar --</option>
                                                        {OBD_SCAN_OPTIONS.map(o => (
                                                            <option key={o.value} value={o.value}>{o.badge}</option>
                                                        ))}
                                                    </select>
                                                ) : (
                                                    <span className={`font-black text-xs px-2.5 py-1 rounded-lg ${getCheckBadgeClass(selected.obd_scan_status)}`}>
                                                        {formatObdLabel(selected.obd_scan_status, selected.obd_codes)}
                                                    </span>
                                                )}
                                            </div>
                                            {isEditing && editForm.obd_scan_status && editForm.obd_scan_status !== "no_codes" && (
                                                <input
                                                    type="text"
                                                    placeholder='Códigos OBD (ej. "P0301, P0171")'
                                                    value={editForm.obd_codes || ""}
                                                    onChange={e => setEditForm({ ...editForm, obd_codes: e.target.value })}
                                                    className="w-full p-1.5 text-xs border border-slate-300 rounded font-bold bg-white"
                                                />
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* TARJETAS DE ODÓMETRO Y COMBUSTIBLE */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {/* Odómetro */}
                                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                                            <Gauge className="w-5 h-5" />
                                        </div>
                                        <div>
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Odómetro</span>
                                            {isEditing ? (
                                                <input
                                                    type="number"
                                                    value={editForm.mileage ?? ""}
                                                    onChange={e => setEditForm({ ...editForm, mileage: e.target.value ? Number(e.target.value) : null })}
                                                    placeholder="Kilometraje"
                                                    className="w-32 p-1 text-sm border border-slate-300 rounded font-bold"
                                                />
                                            ) : (
                                                <p className="text-lg font-black text-slate-800">
                                                    {selected.mileage ? `${Number(selected.mileage).toLocaleString("es-CO")} km` : "No registrado"}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Combustible */}
                                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                                            <Fuel className="w-5 h-5" />
                                        </div>
                                        <div>
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Combustible</span>
                                            {isEditing ? (
                                                <select
                                                    value={editForm.fuel_level || ""}
                                                    onChange={e => setEditForm({ ...editForm, fuel_level: e.target.value || null })}
                                                    className="p-1 text-xs border border-slate-300 rounded font-bold bg-white"
                                                >
                                                    <option value="">-- Sin registrar --</option>
                                                    {FUEL_OPTIONS.map(f => (
                                                        <option key={f.value} value={f.value}>{f.label}</option>
                                                    ))}
                                                </select>
                                            ) : (
                                                <p className="text-lg font-black text-slate-800">
                                                    {FUEL_OPTIONS.find(f => f.value === selected.fuel_level)?.label || selected.fuel_level || "No registrado"}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* CROQUIS 3D 360° DE DAÑOS */}
                            <VehicleDamage3DMapper
                                value={isEditing ? (editForm.damages || []) : (selected.damages || [])}
                                onChange={isEditing ? (next) => setEditForm({ ...editForm, damages: next }) : undefined}
                                readOnly={!isEditing}
                                vehiclePlate={selected.vehicle_plate}
                                inspectorName="Admin"
                                onViewPhoto={(url, title) =>
                                    setViewingImages({ urls: [{ url, title }], startingIndex: 0 })
                                }
                            />

                            {/* REPORTE ESCRITO */}
                            <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
                                <div className="flex items-center gap-2 mb-3 text-emerald-700">
                                    <FileText className="w-5 h-5" />
                                    <h3 className="font-bold uppercase tracking-wider text-sm">Reporte / Observaciones</h3>
                                </div>
                                {isEditing ? (
                                    <textarea
                                        className="w-full border border-slate-300 rounded-lg p-3 text-sm focus:ring-2 focus:ring-emerald-500 outline-none h-32"
                                        value={editForm.comments || ""}
                                        onChange={e => setEditForm({ ...editForm, comments: e.target.value })}
                                    />
                                ) : (
                                    <p className="text-slate-700 text-sm leading-relaxed whitespace-pre-wrap">
                                        {selected.comments || "Sin observaciones registradas."}
                                    </p>
                                )}
                            </div>

                            {/* GALERÍA DE FOTOS */}
                            <div>
                                <div className="flex items-center justify-between mb-4">
                                    <h3 className="font-bold text-slate-700 uppercase text-xs tracking-wider">Evidencia Fotográfica</h3>
                                    {isEditing && (
                                        <span className="text-xs text-orange-600 bg-orange-50 px-2 py-1 rounded border border-orange-200">
                                            ⚠️ Nota: Para agregar fotos nuevas de las 12 vistas, usa la App móvil. Aquí puedes eliminar erróneas o editar el croquis 3D.
                                        </span>
                                    )}
                                </div>

                                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                                    {Object.entries(isEditing ? (editForm.photos || {}) : selected.photos)
                                        .filter(([key, url]) => key !== "_damages" && typeof url === "string")
                                        .map(([key, url], idx, arr) => {
                                            const allPhotos = arr.map(([k, u]) => ({ url: u as string, title: PHOTO_LABELS[k] || k }));
                                            return (
                                                <div key={key} className="group relative bg-white p-2 rounded-xl shadow-sm border border-slate-200 break-inside-avoid">
                                                    <div className="mb-2 px-1 flex justify-between items-center">
                                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate max-w-[80%]">
                                                            {PHOTO_LABELS[key] || key}
                                                        </span>
                                                        {isEditing && (
                                                            <button onClick={() => removePhoto(key)} className="text-red-400 hover:text-red-600" title="Eliminar Foto">
                                                                <Trash2 className="w-3 h-3" />
                                                            </button>
                                                        )}
                                                    </div>

                                                    <div className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-slate-100 cursor-zoom-in relative">
                                                        <img
                                                            src={url as string}
                                                            alt={key}
                                                            className={`h-full w-full object-cover ${!isEditing && 'transition-transform duration-500 group-hover:scale-110'}`}
                                                            onClick={() => !isEditing && setViewingImages({ urls: allPhotos, startingIndex: idx })}
                                                        />
                                                        {!isEditing && <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors pointer-events-none" onClick={() => !isEditing && setViewingImages({ urls: allPhotos, startingIndex: idx })} />}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                </div>

                                {Object.keys(selected.photos).filter(k => k !== "_damages").length === 0 && (
                                    <div className="text-center py-10 text-slate-400">
                                        <Truck className="w-12 h-12 mx-auto mb-2 opacity-20" />
                                        <p>No se adjuntaron fotografías en esta inspección.</p>
                                    </div>
                                )}
                            </div>

                        </div>
                    </div>
                </div>
            )}

            {/* VISOR GLOBAL DE IMÁGENES */}
            {viewingImages && (
                <ImageViewer
                    images={viewingImages.urls}
                    initialIndex={viewingImages.startingIndex}
                    onClose={() => setViewingImages(null)}
                />
            )}

        </div>
    );
}
