import { useEffect, useState, useRef } from "react";
import { ensureBasicAuth, requestWithBasicAuth } from "../lib/auth";
import {
    ShieldAlert, TrendingDown, BellIcon, Settings, AlertTriangle, AlertCircle,
    CheckCircle, X, Save, Edit2, Search, Eye, Calendar, DollarSign, Sparkles
} from "lucide-react";
import ExpenseHeatmap, { type DailyExpense } from "../components/ExpenseHeatmap";

const API = (import.meta.env.VITE_API_URL as string).replace(/\/+$/, "");

type AuditRule = {
    id: string;
    item_name: string;
    category?: string;
    avg_price: number;
    max_allowed_price: number | null;
    expected_frequency_days: number | null;
    price_tolerance_pct?: number;
    frequency_tolerance_days?: number;
    is_active: boolean;
};

type TopItem = { name: string; amount: number; percentage: number };
type WorstVehicle = {
    plate: string;
    total_expenses: number;
    days_count?: number;
    records_count?: number;
};
type AuditAlert = {
    id: string;
    expense_id: number;
    vehicle_plate: string;
    alert_type: "PRICE_HIGH" | "FREQUENCY_HIGH";
    message: string;
    actual_value: number;
    expected_value: number;
    expense_audit_rules: { item_name: string } | null;
    expenses: { date: string; total_amount: number } | null;
    created_at: string;
    is_resolved?: boolean;
    resolved_at?: string | null;
    resolution_note?: string | null;
};

type AuditsDashboard = {
    summary: { total_expenses_year: number; active_alerts_count: number };
    top_expense_items: TopItem[];
    worst_roi_vehicles: WorstVehicle[];
    most_frequent_vehicles?: WorstVehicle[];
    active_alerts: AuditAlert[];
    expenses_history: { month: string; total: number }[];
    daily_expenses?: DailyExpense[];
    available_plates?: string[];
};

function formatCurrencyStr(val: number) {
    return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(val);
}

function formatCompactCurrency(val: number): string {
    if (!val || val === 0) return "$0";
    if (val >= 1_000_000) {
        const m = val / 1_000_000;
        return `$${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}M`;
    }
    if (val >= 1_000) {
        return `$${Math.round(val / 1_000)}k`;
    }
    return `$${val}`;
}

// ==========================================
// COMPONENTE MODAL DE REGLAS (CON TOLERANCIAS Y SCROLL HORIZONTAL)
// ==========================================
function RulesModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
    const [rules, setRules] = useState<AuditRule[]>([]);
    const [loading, setLoading] = useState(true);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editForm, setEditForm] = useState<Partial<AuditRule>>({});
    const [saving, setSaving] = useState(false);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen) {
            fetchRules();
            setEditingId(null);
            setErrorMsg(null);
        }
    }, [isOpen]);

    const fetchRules = async () => {
        setLoading(true);
        try {
            const res = await requestWithBasicAuth(`${API}/audits/rules`);
            if (res.ok) {
                const data = await res.json();
                setRules(data);
            }
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    const handleEdit = (r: AuditRule) => {
        setEditingId(r.id);
        setErrorMsg(null);
        setEditForm({
            max_allowed_price: r.max_allowed_price,
            price_tolerance_pct: r.price_tolerance_pct ?? 0,
            expected_frequency_days: r.expected_frequency_days,
            frequency_tolerance_days: r.frequency_tolerance_days ?? 0,
            is_active: r.is_active
        });
    };

    const handleCancelEdit = () => {
        setEditingId(null);
        setEditForm({});
        setErrorMsg(null);
    };

    const handleSave = async (id: string) => {
        setSaving(true);
        setErrorMsg(null);
        try {
            const payload = {
                max_allowed_price: editForm.max_allowed_price ?? null,
                price_tolerance_pct: Math.max(0, Number(editForm.price_tolerance_pct || 0)),
                expected_frequency_days: editForm.expected_frequency_days ?? null,
                frequency_tolerance_days: Math.max(0, Math.round(Number(editForm.frequency_tolerance_days || 0))),
                is_active: Boolean(editForm.is_active)
            };
            const res = await requestWithBasicAuth(`${API}/audits/rules/${id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            if (res.ok) {
                const updated = await res.json();
                setRules(rules.map(r => r.id === id ? { ...r, ...updated } : r));
                setEditingId(null);
            } else {
                setErrorMsg("Error al guardar la regla. Verifica los valores.");
            }
        } catch (e) {
            console.error(e);
            setErrorMsg("Error de conexión al guardar.");
        } finally {
            setSaving(false);
        }
    };

    if (!isOpen) return null;

    const filteredRules = rules.filter(r => {
        if (statusFilter === "active" && !r.is_active) return false;
        if (statusFilter === "inactive" && r.is_active) return false;
        if (search.trim()) {
            const q = search.trim().toLowerCase();
            const matchName = r.item_name.toLowerCase().includes(q);
            const matchCat = (r.category || "").toLowerCase().includes(q);
            if (!matchName && !matchCat) return false;
        }
        return true;
    });

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 md:p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-3xl shadow-xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95">
                <div className="p-4 md:p-6 border-b border-slate-100 flex justify-between items-start md:items-center bg-slate-50 gap-4 shrink-0">
                    <div>
                        <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                            <Settings className="w-5 h-5 text-emerald-600" />
                            Reglas y Tolerancias de Auditoría
                        </h2>
                        <p className="text-sm text-slate-500 mt-1">
                            Configura el tope de precio, frecuencia esperada en días y sus márgenes de tolerancia por insumo. Desliza horizontalmente para ver todas las columnas.
                        </p>
                    </div>
                    <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-700 bg-white rounded-full shadow-sm shrink-0">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Barra de búsqueda y filtro */}
                <div className="px-4 md:px-6 py-3 bg-white border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                    <div className="relative flex-1 max-w-md">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder="Buscar insumo o categoría..."
                            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                        />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/60">
                            {(["all", "active", "inactive"] as const).map((st) => (
                                <button
                                    key={st}
                                    type="button"
                                    onClick={() => setStatusFilter(st)}
                                    className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all ${
                                        statusFilter === st ? "bg-white text-slate-800 shadow-xs" : "text-slate-500 hover:text-slate-800"
                                    }`}
                                >
                                    {st === "all" ? "Todas" : st === "active" ? "Activas" : "Inactivas"}
                                </button>
                            ))}
                        </div>
                        <span className="text-xs font-semibold text-slate-400">
                            {filteredRules.length} de {rules.length}
                        </span>
                    </div>
                </div>

                {errorMsg && (
                    <div className="mx-4 md:mx-6 mt-3 px-4 py-2 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-xl shrink-0">
                        {errorMsg}
                    </div>
                )}

                <div className="p-4 md:p-6 overflow-y-auto bg-slate-50/50 flex-1 min-h-0">
                    {loading ? (
                        <div className="flex justify-center py-10">
                            <div className="w-8 h-8 rounded-full border-4 border-emerald-500 border-t-transparent animate-spin" />
                        </div>
                    ) : filteredRules.length === 0 ? (
                        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
                            No se encontraron reglas con ese filtro.
                        </div>
                    ) : (
                        <div className="bg-white rounded-2xl border border-slate-200 w-full shadow-xs">
                            <div className="overflow-x-auto w-full rounded-2xl">
                                <table className="w-full text-left border-collapse min-w-[980px]">
                                    <thead>
                                        <tr className="bg-slate-100 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
                                            <th className="p-3 font-bold whitespace-nowrap sticky left-0 bg-slate-100 z-10 border-r border-slate-200/70 min-w-[200px]">Insumo</th>
                                            <th className="p-3 font-bold whitespace-nowrap">Precio Prom.</th>
                                            <th className="p-3 font-bold whitespace-nowrap">Tope Máx ($)</th>
                                            <th className="p-3 font-bold whitespace-nowrap">Tol. Precio (%)</th>
                                            <th className="p-3 font-bold whitespace-nowrap">Frecuencia (Días)</th>
                                            <th className="p-3 font-bold whitespace-nowrap">Tol. Frecuencia (Días)</th>
                                            <th className="p-3 font-bold text-center whitespace-nowrap">Activa</th>
                                            <th className="p-3 font-bold text-center whitespace-nowrap">Acciones</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredRules.map(r => {
                                            const isEditing = editingId === r.id;
                                            const baseMax = isEditing ? Number(editForm.max_allowed_price || 0) : Number(r.max_allowed_price || 0);
                                            const pctTol = isEditing ? Math.max(0, Number(editForm.price_tolerance_pct || 0)) : Math.max(0, Number(r.price_tolerance_pct || 0));
                                            const effectiveMax = baseMax > 0 ? Math.round(baseMax * (1 + pctTol / 100)) : 0;

                                            const baseFreq = isEditing ? Number(editForm.expected_frequency_days || 0) : Number(r.expected_frequency_days || 0);
                                            const daysTol = isEditing ? Math.max(0, Math.round(Number(editForm.frequency_tolerance_days || 0))) : Math.max(0, Number(r.frequency_tolerance_days || 0));
                                            const effectiveMinDays = baseFreq > 0 ? Math.max(1, baseFreq - daysTol) : 0;

                                            return (
                                                <tr
                                                    key={r.id}
                                                    className={`border-b border-slate-100 transition-colors ${isEditing ? "bg-emerald-50/40" : "hover:bg-slate-50/60"}`}
                                                    onKeyDown={e => {
                                                        if (!isEditing) return;
                                                        if (e.key === "Escape") handleCancelEdit();
                                                        if (e.key === "Enter") handleSave(r.id);
                                                    }}
                                                >
                                                    <td className={`p-3 font-semibold text-slate-700 sticky left-0 z-10 border-r border-slate-100 ${isEditing ? "bg-emerald-50/95" : "bg-white"}`}>
                                                        <div className="truncate max-w-[220px]" title={r.item_name}>{r.item_name}</div>
                                                        {r.category && <div className="text-[11px] font-normal text-slate-400">{r.category}</div>}
                                                    </td>
                                                    <td className="p-3 text-slate-500 font-medium whitespace-nowrap">{formatCurrencyStr(r.avg_price)}</td>

                                                    <td className="p-3 whitespace-nowrap">
                                                        {isEditing ? (
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                value={editForm.max_allowed_price ?? ""}
                                                                onChange={e => setEditForm({ ...editForm, max_allowed_price: e.target.value === "" ? null : Number(e.target.value) })}
                                                                className="w-32 p-2 border border-emerald-300 rounded-lg font-medium text-slate-700 bg-white outline-none focus:ring-2 focus:ring-emerald-500/20 text-sm"
                                                                placeholder="Ej: 150000"
                                                            />
                                                        ) : (
                                                            <span className="font-semibold text-emerald-700">
                                                                {r.max_allowed_price ? formatCurrencyStr(r.max_allowed_price) : <span className="text-slate-300 italic">No definido</span>}
                                                            </span>
                                                        )}
                                                    </td>

                                                    <td className="p-3 whitespace-nowrap">
                                                        {isEditing ? (
                                                            <div>
                                                                <input
                                                                    type="number"
                                                                    min={0}
                                                                    max={500}
                                                                    step={1}
                                                                    value={editForm.price_tolerance_pct ?? 0}
                                                                    onChange={e => setEditForm({ ...editForm, price_tolerance_pct: Number(e.target.value) })}
                                                                    className="w-24 p-2 border border-emerald-300 rounded-lg font-medium text-slate-700 bg-white outline-none focus:ring-2 focus:ring-emerald-500/20 text-sm"
                                                                    placeholder="0%"
                                                                />
                                                                {effectiveMax > 0 && pctTol > 0 && (
                                                                    <div className="text-[10px] text-emerald-700 font-semibold mt-1">
                                                                        Tope: {formatCurrencyStr(effectiveMax)}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <div>
                                                                <span className={`font-semibold ${pctTol > 0 ? "text-slate-700" : "text-slate-400"}`}>
                                                                    +{pctTol}%
                                                                </span>
                                                                {effectiveMax > 0 && pctTol > 0 && (
                                                                    <div className="text-[11px] text-slate-400">
                                                                        Máx: {formatCurrencyStr(effectiveMax)}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </td>

                                                    <td className="p-3 whitespace-nowrap">
                                                        {isEditing ? (
                                                            <input
                                                                type="number"
                                                                min={1}
                                                                value={editForm.expected_frequency_days ?? ""}
                                                                onChange={e => setEditForm({ ...editForm, expected_frequency_days: e.target.value === "" ? null : Number(e.target.value) })}
                                                                className="w-24 p-2 border border-emerald-300 rounded-lg font-medium text-slate-700 bg-white outline-none focus:ring-2 focus:ring-emerald-500/20 text-sm"
                                                                placeholder="Días"
                                                            />
                                                        ) : (
                                                            <span className="text-slate-600 font-medium">
                                                                {r.expected_frequency_days ? `${r.expected_frequency_days} días` : <span className="text-slate-300 italic">N/A</span>}
                                                            </span>
                                                        )}
                                                    </td>

                                                    <td className="p-3 whitespace-nowrap">
                                                        {isEditing ? (
                                                            <div>
                                                                <input
                                                                    type="number"
                                                                    min={0}
                                                                    value={editForm.frequency_tolerance_days ?? 0}
                                                                    onChange={e => setEditForm({ ...editForm, frequency_tolerance_days: Number(e.target.value) })}
                                                                    className="w-24 p-2 border border-emerald-300 rounded-lg font-medium text-slate-700 bg-white outline-none focus:ring-2 focus:ring-emerald-500/20 text-sm"
                                                                    placeholder="Días"
                                                                />
                                                                {effectiveMinDays > 0 && daysTol > 0 && (
                                                                    <div className="text-[10px] text-emerald-700 font-semibold mt-1">
                                                                        Mín: {effectiveMinDays} días
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <div>
                                                                <span className={`font-semibold ${daysTol > 0 ? "text-slate-700" : "text-slate-400"}`}>
                                                                    -{daysTol} días
                                                                </span>
                                                                {effectiveMinDays > 0 && daysTol > 0 && (
                                                                    <div className="text-[11px] text-slate-400">
                                                                        Mín: {effectiveMinDays}d
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </td>

                                                    <td className="p-3 text-center whitespace-nowrap">
                                                        {isEditing ? (
                                                            <input
                                                                type="checkbox"
                                                                checked={Boolean(editForm.is_active)}
                                                                onChange={e => setEditForm({ ...editForm, is_active: e.target.checked })}
                                                                className="w-5 h-5 accent-emerald-500 rounded cursor-pointer"
                                                            />
                                                        ) : (
                                                            <span className={`px-2 py-1 text-xs font-bold rounded-full ${r.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}`}>
                                                                {r.is_active ? "SÍ" : "NO"}
                                                            </span>
                                                        )}
                                                    </td>

                                                    <td className="p-3 text-center whitespace-nowrap">
                                                        {isEditing ? (
                                                            <div className="flex items-center justify-center gap-1.5">
                                                                <button
                                                                    onClick={() => handleSave(r.id)}
                                                                    disabled={saving}
                                                                    className="flex items-center gap-1 bg-emerald-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-emerald-700 transition-colors disabled:opacity-50"
                                                                >
                                                                    <Save className="w-3.5 h-3.5" /> Guardar
                                                                </button>
                                                                <button
                                                                    onClick={handleCancelEdit}
                                                                    disabled={saving}
                                                                    className="p-1.5 text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                                                                    title="Cancelar (Esc)"
                                                                >
                                                                    <X className="w-4 h-4" />
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <button
                                                                onClick={() => handleEdit(r)}
                                                                className="p-2 text-slate-400 hover:text-emerald-600 bg-white hover:bg-emerald-50 border border-transparent hover:border-emerald-100 rounded-lg transition-all mx-auto"
                                                                title="Editar regla"
                                                            >
                                                                <Edit2 className="w-4 h-4" />
                                                            </button>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// ==========================================
// MODAL PARA RESOLVER ALERTA (REEMPLAZA PROMPT)
// ==========================================
function ResolveAlertModal({
    alertItem,
    onClose,
    onResolved
}: {
    alertItem: AuditAlert | null;
    onClose: () => void;
    onResolved: () => void;
}) {
    const [note, setNote] = useState("");
    const [saving, setSaving] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    useEffect(() => {
        if (alertItem) {
            setNote("");
            setErrorMsg(null);
        }
    }, [alertItem]);

    if (!alertItem) return null;

    const handleConfirm = async () => {
        setSaving(true);
        setErrorMsg(null);
        try {
            const res = await requestWithBasicAuth(`${API}/audits/alerts/${alertItem.id}/resolve`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ resolution_note: note.trim() || null })
            });
            if (!res.ok) throw new Error("No se pudo resolver la alerta");
            window.dispatchEvent(new Event("aay:alerts-updated"));
            onResolved();
            onClose();
        } catch (err: any) {
            setErrorMsg(err?.message || "No se pudo resolver la alerta");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200 animate-in zoom-in-95">
                <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                    <div>
                        <h3 className="text-lg font-bold text-slate-800">Marcar Alerta como Revisada</h3>
                        <p className="text-xs text-slate-500 mt-0.5">Placa {alertItem.vehicle_plate}</p>
                    </div>
                    <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full hover:bg-white">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-5 space-y-4">
                    <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 text-xs text-slate-600 space-y-1">
                        <div className="font-bold text-slate-800">
                            {alertItem.alert_type === "PRICE_HIGH" ? "Precio Elevado" : "Frecuencia Anormal"}
                            {alertItem.expense_audit_rules?.item_name ? ` · ${alertItem.expense_audit_rules.item_name}` : ""}
                        </div>
                        <p>{alertItem.message}</p>
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                            Nota o justificación (opcional)
                        </label>
                        <textarea
                            rows={3}
                            maxLength={500}
                            value={note}
                            onChange={e => setNote(e.target.value)}
                            placeholder="Ej: Autorizado por daño mayor en taller, factura verificada..."
                            className="w-full p-3 text-sm border border-slate-200 rounded-xl outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 resize-none"
                        />
                        <div className="text-[11px] text-slate-400 text-right mt-1">{note.length}/500</div>
                    </div>

                    {errorMsg && (
                        <div className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                            {errorMsg}
                        </div>
                    )}

                    <div className="flex gap-2 pt-1">
                        <button
                            onClick={handleConfirm}
                            disabled={saving}
                            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 rounded-xl text-sm transition-colors disabled:opacity-50"
                        >
                            {saving ? "Guardando..." : "Confirmar y resolver"}
                        </button>
                        <button
                            onClick={onClose}
                            disabled={saving}
                            className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold text-sm transition-colors"
                        >
                            Cancelar
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ==========================================
// MODAL PARA VER TODAS LAS ALERTAS
// ==========================================
function AllAlertsModal({
    isOpen,
    onClose,
    onRequestResolve,
    refreshSignal,
    onCleanedUp
}: {
    isOpen: boolean;
    onClose: () => void;
    onRequestResolve: (alert: AuditAlert) => void;
    refreshSignal: number;
    onCleanedUp: () => void;
}) {
    const [alerts, setAlerts] = useState<AuditAlert[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [status, setStatus] = useState<"active" | "resolved" | "all">("active");
    const [typeFilter, setTypeFilter] = useState<"all" | "PRICE_HIGH" | "FREQUENCY_HIGH">("all");
    const [search, setSearch] = useState("");
    const [confirmCleanup, setConfirmCleanup] = useState(false);
    const [cleaning, setCleaning] = useState(false);
    const [cleanupFeedback, setCleanupFeedback] = useState<string | null>(null);

    const PAGE_SIZE = 50;

    const loadAlerts = async (offsetVal = 0, append = false) => {
        if (append) setLoadingMore(true);
        else setLoading(true);
        try {
            const params = new URLSearchParams({
                status,
                type: typeFilter,
                limit: String(PAGE_SIZE),
                offset: String(offsetVal)
            });
            if (search.trim()) params.set("search", search.trim());
            const res = await requestWithBasicAuth(`${API}/audits/alerts?${params.toString()}`);
            if (!res.ok) throw new Error("Error cargando alertas");
            const data = await res.json();
            setAlerts(prev => append ? [...prev, ...(data.alerts || [])] : (data.alerts || []));
            setTotal(Number(data.total || 0));
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
            setLoadingMore(false);
        }
    };

    useEffect(() => {
        if (!isOpen) return;
        const timer = setTimeout(() => {
            loadAlerts(0, false);
        }, 180);
        return () => clearTimeout(timer);
    }, [isOpen, status, typeFilter, search, refreshSignal]); // eslint-disable-line react-hooks/exhaustive-deps

    const handleCleanupOld = async () => {
        setCleaning(true);
        setCleanupFeedback(null);
        try {
            const res = await requestWithBasicAuth(`${API}/audits/alerts/cleanup`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ days: 30 })
            });
            if (!res.ok) throw new Error("Error limpiando alertas");
            const data = await res.json();
            setConfirmCleanup(false);
            setCleanupFeedback(`Se archivaron ${data.resolved_count ?? 0} alertas anteriores a los últimos 30 días.`);
            window.dispatchEvent(new Event("aay:alerts-updated"));
            onCleanedUp();
            loadAlerts(0, false);
        } catch (err) {
            console.error(err);
            setCleanupFeedback("No se pudo ejecutar la limpieza.");
        } finally {
            setCleaning(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 md:p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95">
                <div className="p-4 md:p-6 border-b border-slate-100 flex justify-between items-start md:items-center bg-slate-900 text-white gap-4 shrink-0">
                    <div>
                        <h2 className="text-xl font-bold flex items-center gap-2">
                            <BellIcon className="w-5 h-5 text-amber-400" />
                            Todas las Alertas de Gastos
                            <span className="bg-red-500 text-white text-xs font-black px-2.5 py-0.5 rounded-full">
                                {total}
                            </span>
                        </h2>
                        <p className="text-xs md:text-sm text-slate-300 mt-1">
                            Explora, filtra y resuelve todas las alertas registradas sin límite de 50.
                        </p>
                    </div>
                    <button onClick={onClose} className="p-2 text-slate-400 hover:text-white bg-slate-800 rounded-full shrink-0">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Controles de filtro */}
                <div className="p-4 border-b border-slate-100 bg-slate-50 space-y-3 shrink-0">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center bg-white p-1 rounded-xl border border-slate-200">
                                {([
                                    { id: "active", label: "Activas" },
                                    { id: "resolved", label: "Resueltas" },
                                    { id: "all", label: "Todas" }
                                ] as const).map(tab => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setStatus(tab.id)}
                                        className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                                            status === tab.id ? "bg-slate-900 text-white" : "text-slate-500 hover:text-slate-800"
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            <div className="flex items-center bg-white p-1 rounded-xl border border-slate-200">
                                {([
                                    { id: "all", label: "Todos tipos" },
                                    { id: "PRICE_HIGH", label: "Precio" },
                                    { id: "FREQUENCY_HIGH", label: "Frecuencia" }
                                ] as const).map(t => (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => setTypeFilter(t.id)}
                                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                                            typeFilter === t.id ? "bg-emerald-600 text-white" : "text-slate-500 hover:text-slate-800"
                                        }`}
                                    >
                                        {t.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            <div className="relative flex-1 md:w-56">
                                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                    placeholder="Buscar placa o detalle..."
                                    className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                                />
                            </div>

                            {!confirmCleanup ? (
                                <button
                                    type="button"
                                    onClick={() => setConfirmCleanup(true)}
                                    className="px-3 py-1.5 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl whitespace-nowrap transition-colors"
                                    title="Marcar como resueltas las alertas activas con más de 30 días"
                                >
                                    Limpiar &gt; 30 días
                                </button>
                            ) : (
                                <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-300 px-2.5 py-1 rounded-xl">
                                    <span className="text-[11px] font-bold text-amber-900">¿Archivar &gt;30d?</span>
                                    <button
                                        type="button"
                                        onClick={handleCleanupOld}
                                        disabled={cleaning}
                                        className="px-2 py-0.5 bg-amber-600 text-white text-[11px] font-bold rounded-lg hover:bg-amber-700 disabled:opacity-50"
                                    >
                                        {cleaning ? "..." : "Sí"}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setConfirmCleanup(false)}
                                        className="px-2 py-0.5 bg-white text-slate-600 text-[11px] font-bold rounded-lg border border-slate-200"
                                    >
                                        No
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>

                    {cleanupFeedback && (
                        <div className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <span>{cleanupFeedback}</span>
                            <button onClick={() => setCleanupFeedback(null)} className="text-emerald-600 hover:text-emerald-900">
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    )}
                </div>

                {/* Lista de alertas */}
                <div className="p-4 md:p-6 overflow-y-auto flex-1 min-h-0 bg-slate-50/50 space-y-3">
                    {loading ? (
                        <div className="flex justify-center py-12">
                            <div className="w-8 h-8 rounded-full border-4 border-emerald-500 border-t-transparent animate-spin" />
                        </div>
                    ) : alerts.length === 0 ? (
                        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
                            <CheckCircle className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                            <p className="font-bold text-slate-700">No hay alertas para este filtro</p>
                            <p className="text-xs text-slate-400 mt-1">Prueba cambiando el estado o el término de búsqueda.</p>
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {alerts.map(alert => (
                                    <div key={alert.id} className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col justify-between gap-3">
                                        <div>
                                            <div className="flex items-center justify-between gap-2 mb-2">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    {alert.alert_type === "PRICE_HIGH" ? (
                                                        <span className="bg-red-100 text-red-600 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wide flex items-center gap-1">
                                                            <TrendingDown className="w-3 h-3" /> Precio Elevado
                                                        </span>
                                                    ) : (
                                                        <span className="bg-amber-100 text-amber-700 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wide flex items-center gap-1">
                                                            <AlertCircle className="w-3 h-3" /> Frecuencia Anormal
                                                        </span>
                                                    )}
                                                    {alert.is_resolved && (
                                                        <span className="bg-emerald-100 text-emerald-700 text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                                                            Resuelta
                                                        </span>
                                                    )}
                                                </div>
                                                <span className="text-[11px] text-slate-400 font-medium">
                                                    {new Date(alert.created_at).toLocaleDateString()}
                                                </span>
                                            </div>

                                            <div className="flex items-baseline justify-between gap-2">
                                                <p className="font-bold text-slate-800 text-base font-mono">{alert.vehicle_plate}</p>
                                                {alert.expenses?.date && (
                                                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                                                        <Calendar className="w-3 h-3" /> Gasto: {alert.expenses.date}
                                                    </span>
                                                )}
                                            </div>
                                            {alert.expense_audit_rules?.item_name && (
                                                <p className="text-xs font-semibold text-emerald-700 mt-0.5">
                                                    {alert.expense_audit_rules.item_name}
                                                </p>
                                            )}
                                            <p className="text-xs text-slate-600 leading-snug mt-1.5">
                                                {alert.message}
                                            </p>
                                        </div>

                                        <div className="space-y-2.5">
                                            <div className="p-2.5 bg-slate-50 rounded-xl flex justify-between items-center border border-slate-100 text-xs">
                                                <div>
                                                    <span className="text-[10px] text-slate-400 uppercase font-bold block">Registrado</span>
                                                    <span className="font-bold text-slate-700">
                                                        {alert.alert_type === "PRICE_HIGH" ? formatCurrencyStr(alert.actual_value) : `${alert.actual_value} días`}
                                                    </span>
                                                </div>
                                                <div className="h-6 w-px bg-slate-200" />
                                                <div className="text-right">
                                                    <span className="text-[10px] text-slate-400 uppercase font-bold block">Esperado</span>
                                                    <span className="font-bold text-emerald-600">
                                                        {alert.alert_type === "PRICE_HIGH" ? formatCurrencyStr(alert.expected_value) : `${alert.expected_value} días mín.`}
                                                    </span>
                                                </div>
                                            </div>

                                            {alert.is_resolved ? (
                                                <div className="text-[11px] text-slate-500 bg-slate-50 px-3 py-2 rounded-xl border border-slate-100">
                                                    <span className="font-semibold text-slate-700">Nota:</span> {alert.resolution_note || "Sin nota"}
                                                </div>
                                            ) : (
                                                <button
                                                    onClick={() => onRequestResolve(alert)}
                                                    className="w-full py-2 bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-colors"
                                                >
                                                    Marcar Revisado
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {alerts.length < total && (
                                <div className="pt-3 flex justify-center">
                                    <button
                                        onClick={() => loadAlerts(alerts.length, true)}
                                        disabled={loadingMore}
                                        className="px-5 py-2.5 bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-bold text-slate-700 shadow-xs disabled:opacity-50"
                                    >
                                        {loadingMore ? "Cargando..." : `Cargar más (${alerts.length} de ${total})`}
                                    </button>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function AdminAudits() {
    const [dashboard, setDashboard] = useState<AuditsDashboard | null>(null);
    const [loading, setLoading] = useState(true);
    const [isChangingYear, setIsChangingYear] = useState(false);
    const [isRulesModalOpen, setRulesModalOpen] = useState(false);
    const [isAllAlertsModalOpen, setAllAlertsModalOpen] = useState(false);
    const [alertToResolve, setAlertToResolve] = useState<AuditAlert | null>(null);
    const [alertsRefreshSignal, setAlertsRefreshSignal] = useState(0);
    const [inboxTypeFilter, setInboxTypeFilter] = useState<"all" | "PRICE_HIGH" | "FREQUENCY_HIGH">("all");
    const [selectedYear, setSelectedYear] = useState<string>("last12");
    const [rankingMode, setRankingMode] = useState<"cost" | "frequency">("cost");
    const [selectedPlates, setSelectedPlates] = useState<string[]>([]);
    const [filteredDailyExpenses, setFilteredDailyExpenses] = useState<DailyExpense[] | null>(null);
    const [filteredExpensesHistory, setFilteredExpensesHistory] = useState<{ month: string; total: number }[] | null>(null);
    const [isLoadingHeatmap, setIsLoadingHeatmap] = useState(false);
    const [heatmapError, setHeatmapError] = useState<string | null>(null);
    const [showAlerts, setShowAlerts] = useState<boolean>(() => {
        try {
            const s = localStorage.getItem("audits_show_alerts");
            return s !== null ? s === "true" : true;
        } catch {
            return true;
        }
    });

    // Evitar race conditions cuando el usuario cambia rápidamente de año o placas
    const activeRequestId = useRef(0);
    const activeHeatmapRequestId = useRef(0);

    useEffect(() => {
        ensureBasicAuth();
        fetchDashboard(selectedYear);
    }, [selectedYear]);

    useEffect(() => {
        if (selectedPlates.length === 0) {
            activeHeatmapRequestId.current++;
            setFilteredDailyExpenses(null);
            setFilteredExpensesHistory(null);
            setHeatmapError(null);
            setIsLoadingHeatmap(false);
            return;
        }
        const reqId = ++activeHeatmapRequestId.current;
        setIsLoadingHeatmap(true);
        setHeatmapError(null);
        setFilteredDailyExpenses(null);
        setFilteredExpensesHistory(null);
        const params = new URLSearchParams({
            year: selectedYear,
            plates: selectedPlates.join(",")
        });
        requestWithBasicAuth(`${API}/audits/heatmap?${params.toString()}`)
            .then(async (res) => {
                if (!res.ok) throw new Error("Error cargando heatmap filtrado");
                return res.json();
            })
            .then((data) => {
                if (reqId !== activeHeatmapRequestId.current) return;
                setFilteredDailyExpenses(data.daily_expenses || []);
                setFilteredExpensesHistory(data.expenses_history || []);
            })
            .catch((err) => {
                if (reqId !== activeHeatmapRequestId.current) return;
                console.error(err);
                setFilteredDailyExpenses(null);
                setFilteredExpensesHistory(null);
                setHeatmapError("No se pudo cargar el histórico para las placas seleccionadas.");
            })
            .finally(() => {
                if (reqId === activeHeatmapRequestId.current) {
                    setIsLoadingHeatmap(false);
                }
            });
    }, [selectedPlates, selectedYear]);

    const fetchDashboard = async (year = selectedYear) => {
        const reqId = ++activeRequestId.current;
        if (dashboard) {
            setIsChangingYear(true);
        } else {
            setLoading(true);
        }
        try {
            const url = year === "last12"
                ? `${API}/audits/dashboard`
                : `${API}/audits/dashboard?year=${year}`;
            const res = await requestWithBasicAuth(url);
            if (!res.ok) throw new Error("Error cargando dashboard de auditorías");
            const data = await res.json();
            // Descartar respuestas si el usuario ya cambió a otro año antes de que esta terminara
            if (reqId !== activeRequestId.current) return;
            setDashboard(data);
        } catch (err: any) {
            console.error(err);
        } finally {
            if (reqId === activeRequestId.current) {
                setLoading(false);
                setIsChangingYear(false);
            }
        }
    };

    const formatCurrency = (amount: number) => {
        return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(amount);
    };

    const handleAlertResolvedOrCleaned = () => {
        setAlertsRefreshSignal(s => s + 1);
        fetchDashboard();
    };

    if (loading) {
        return (
            <div className="flex h-full items-center justify-center p-8 bg-slate-50">
                <div className="flex flex-col items-center gap-3">
                    <div className="w-8 h-8 rounded-full border-4 border-emerald-500 border-t-transparent animate-spin" />
                    <p className="text-slate-500 font-medium">Analizando gastos de la flota...</p>
                </div>
            </div>
        );
    }

    if (!dashboard) return null;

    const activeAlertsCount = dashboard.summary.active_alerts_count ?? dashboard.active_alerts.length;
    const periodLabel = selectedYear === "last12" ? "Últimos 12 meses" : `Año ${selectedYear}`;
    const historyPeriodLabel = selectedYear === "last12" ? "Últimos 12 meses" : `Meses de ${selectedYear}`;

    return (
        <div className="min-h-full bg-slate-50 p-4 md:p-8 space-y-8 animate-in fade-in zoom-in-95 duration-500 relative">
            {/* ENCABEZADO */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-black text-slate-800 tracking-tight flex items-center gap-3">
                        <ShieldAlert className="w-8 h-8 text-emerald-600" />
                        Monitoreo de Gastos
                    </h1>
                    <p className="text-slate-500 mt-2 font-medium max-w-2xl">
                        Tablero gerencial inteligente. Monitorea la distribución de tu presupuesto, detecta variaciones de precios y analiza el ROI de tus vehículos.
                    </p>
                </div>

                {/* Acciones principales: Ver Todas, Buzón de Alertas y Reglas */}
                <div className="flex flex-wrap items-center gap-2.5">
                    {/* Botón para abrir el modal completo de todas las alertas (siempre disponible) */}
                    <button
                        onClick={() => setAllAlertsModalOpen(true)}
                        className="flex items-center gap-2 bg-white border border-slate-200 px-4 py-2 rounded-xl text-slate-700 hover:text-slate-900 hover:border-slate-300 hover:bg-slate-50 transition-colors shadow-sm font-semibold text-sm"
                    >
                        <Eye className="w-4 h-4 text-indigo-500" />
                        <span>Ver todas</span>
                        <span className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                            activeAlertsCount > 0 ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"
                        }`}>
                            {activeAlertsCount}
                        </span>
                    </button>

                    {/* Botón para alternar visibilidad del Buzón de Alertas */}
                    <button
                        onClick={() => {
                            const next = !showAlerts;
                            setShowAlerts(next);
                            try { localStorage.setItem("audits_show_alerts", String(next)); } catch {}
                        }}
                        className={`flex items-center gap-2 border px-4 py-2 rounded-xl transition-all shadow-sm font-semibold text-sm ${
                            showAlerts
                                ? "bg-slate-900 text-white border-slate-800 hover:bg-slate-800"
                                : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                        }`}
                        title={showAlerts ? "Ocultar panel lateral de alertas" : "Mostrar panel lateral de alertas"}
                    >
                        <BellIcon className={`w-4 h-4 ${activeAlertsCount > 0 ? "text-amber-400" : "text-slate-400"}`} />
                        <span>{showAlerts ? "Ocultar Buzón" : "Buzón de Alertas"}</span>
                        <span className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                            activeAlertsCount > 0
                                ? "bg-red-500 text-white shadow-sm"
                                : "bg-emerald-100 text-emerald-700"
                        }`}>
                            {activeAlertsCount}
                        </span>
                    </button>

                    {/* Botón hacia las configuraciones de auditoría (Reglas) */}
                    <button
                        onClick={() => setRulesModalOpen(true)}
                        className="flex items-center gap-2 bg-white border border-slate-200 px-4 py-2 rounded-xl text-slate-600 hover:text-emerald-700 hover:border-emerald-300 transition-colors shadow-sm font-semibold text-sm"
                    >
                        <Settings className="w-4 h-4" />
                        Reglas y Precios
                    </button>
                </div>
            </div>

            <RulesModal isOpen={isRulesModalOpen} onClose={() => setRulesModalOpen(false)} />
            <AllAlertsModal
                isOpen={isAllAlertsModalOpen}
                onClose={() => setAllAlertsModalOpen(false)}
                onRequestResolve={(a) => setAlertToResolve(a)}
                refreshSignal={alertsRefreshSignal}
                onCleanedUp={handleAlertResolvedOrCleaned}
            />
            <ResolveAlertModal
                alertItem={alertToResolve}
                onClose={() => setAlertToResolve(null)}
                onResolved={handleAlertResolvedOrCleaned}
            />

            {/* TARJETAS KPI DE RESUMEN */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-xs flex items-center gap-3.5">
                    <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl shrink-0">
                        <DollarSign className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Gastos ({periodLabel})</p>
                        <p className="text-lg font-black text-slate-800 truncate">{formatCurrency(dashboard.summary.total_expenses_year || 0)}</p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() => setAllAlertsModalOpen(true)}
                    className="bg-white rounded-2xl p-4 border border-slate-100 shadow-xs flex items-center gap-3.5 text-left hover:border-red-200 hover:bg-red-50/20 transition-colors group"
                >
                    <div className={`p-2.5 rounded-xl shrink-0 ${activeAlertsCount > 0 ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-600"}`}>
                        <BellIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Alertas Pendientes</p>
                        <p className="text-lg font-black text-slate-800 flex items-center gap-2">
                            <span>{activeAlertsCount}</span>
                            <span className="text-xs font-semibold text-indigo-600 group-hover:underline">Ver todas →</span>
                        </p>
                    </div>
                </button>

                <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-xs flex items-center gap-3.5">
                    <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl shrink-0">
                        <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Vehículo Más Costoso</p>
                        <p className="text-lg font-black text-slate-800 font-mono truncate">
                            {dashboard.worst_roi_vehicles[0]?.plate || "—"}
                        </p>
                    </div>
                </div>

                <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-xs flex items-center gap-3.5">
                    <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl shrink-0">
                        <Sparkles className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Insumo Principal</p>
                        <p className="text-sm font-bold text-slate-800 truncate" title={dashboard.top_expense_items[0]?.name || ""}>
                            {dashboard.top_expense_items[0]?.name || "—"}
                        </p>
                    </div>
                </div>
            </div>

            {/* MATRIZ DE GASTOS DIARIOS (GITHUB HEATMAP) */}
            <ExpenseHeatmap
                dailyExpenses={
                    selectedPlates.length > 0 && filteredDailyExpenses !== null
                        ? filteredDailyExpenses
                        : (dashboard.daily_expenses || [])
                }
                selectedYear={selectedYear}
                onSelectYear={(yr) => setSelectedYear(yr)}
                availablePlates={dashboard.available_plates || []}
                selectedPlates={selectedPlates}
                onSelectPlates={setSelectedPlates}
                isLoading={isChangingYear || isLoadingHeatmap}
            />

            {/* SECCIÓN 1: KPI GLOBAL Y ALERTAS */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                {/* COLUMNA IZQUIERDA: Distribución del Gasto, Histórico y Vehículos Críticos */}
                <div className={`${showAlerts ? "lg:col-span-2" : "lg:col-span-3"} space-y-6 transition-all duration-300`}>

                    {/* TOP INSUMOS */}
                    <div className="bg-white rounded-3xl p-6 md:p-8 shadow-sm border border-slate-100 relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-100 rounded-full blur-3xl opacity-50 -translate-y-1/2 translate-x-1/2" />
                        <h2 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2">
                            <TrendingDown className="w-6 h-6 text-slate-400" />
                            Distribución del Gasto
                            <span className="text-xs font-normal bg-slate-100 text-slate-500 px-2 py-1 rounded-full ml-auto">{periodLabel}</span>
                        </h2>

                        <div className="space-y-4">
                            {dashboard.top_expense_items.length === 0 ? (
                                <p className="text-slate-500 text-center py-6">No hay datos suficientes para graficar</p>
                            ) : (
                                dashboard.top_expense_items.map((item, idx) => (
                                    <div key={item.name} className="flex items-end gap-4 group">
                                        <div className="w-6 text-right text-xs font-bold text-slate-300 group-hover:text-emerald-400 transition-colors">
                                            #{idx + 1}
                                        </div>
                                        <div className="flex-1 space-y-1">
                                            <div className="flex justify-between text-sm">
                                                <span className="font-semibold text-slate-700">{item.name}</span>
                                                <span className="text-slate-500 font-medium">{formatCurrency(item.amount)}</span>
                                            </div>
                                            {/* Barra de progreso */}
                                            <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                                                <div
                                                    className="bg-emerald-500 h-2.5 rounded-full"
                                                    style={{ width: `${item.percentage}%` }}
                                                />
                                            </div>
                                        </div>
                                        <div className="w-12 text-xs font-bold text-slate-400 text-right">
                                            {item.percentage}%
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>

                    {/* HISTÓRICO DE GASTOS CON SCROLL Y VALORES VISIBLES */}
                    <div className="bg-white rounded-3xl p-6 md:p-8 shadow-sm border border-slate-100 relative">
                        <div className="absolute top-0 left-0 w-32 h-32 bg-indigo-100 rounded-full blur-3xl opacity-50 -translate-y-1/2 -translate-x-1/2 pointer-events-none" />
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                            <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                                <TrendingDown className="w-6 h-6 text-indigo-400" />
                                Histórico de Gastos
                            </h2>
                            <div className="flex flex-wrap items-center gap-2">
                                {selectedPlates.length > 0 && (
                                    <span className="text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 px-3 py-1 rounded-full font-mono">
                                        {selectedPlates.length === 1
                                            ? `Placa: ${selectedPlates[0]}`
                                            : `${selectedPlates.length} placas: ${selectedPlates.slice(0, 2).join(", ")}${selectedPlates.length > 2 ? ` +${selectedPlates.length - 2}` : ""}`}
                                    </span>
                                )}
                                <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-3 py-1 rounded-full">{historyPeriodLabel}</span>
                            </div>
                        </div>
                        <p className="text-xs text-slate-400 mb-6">
                            {selectedPlates.length > 0
                                ? "Evolución mensual de egresos prorrateados para las placas seleccionadas. Desplaza horizontalmente o posa el cursor para ver el monto exacto."
                                : "Evolución mensual de egresos. Desplaza horizontalmente para comparar todos los meses o posa el cursor para ver el monto exacto."}
                        </p>

                        <div className="overflow-x-auto pb-4 scrollbar-thin scrollbar-thumb-slate-200 hover:scrollbar-thumb-slate-300">
                            <div className="min-w-[650px] sm:min-w-[740px] h-72 flex items-end gap-2.5 sm:gap-3.5 pt-12 pb-4 border-b border-slate-100">
                                {(() => {
                                    if (selectedPlates.length > 0 && heatmapError) {
                                        return <p className="text-rose-600 text-sm font-medium text-center w-full pb-10">{heatmapError}</p>;
                                    }
                                    if (selectedPlates.length > 0 && (isLoadingHeatmap || filteredExpensesHistory === null)) {
                                        return <p className="text-slate-400 text-sm text-center w-full pb-10 animate-pulse">Cargando histórico de gastos...</p>;
                                    }

                                    const history =
                                        selectedPlates.length > 0
                                            ? (filteredExpensesHistory || [])
                                            : (dashboard.expenses_history || []);
                                    if (history.length === 0) return <p className="text-slate-500 text-center w-full pb-10">No hay datos suficientes para graficar</p>;
                                    
                                    const maxTotal = Math.max(...history.map(h => h.total));
                                    
                                    return history.map(item => {
                                        const pct = maxTotal > 0 ? Math.max((item.total / maxTotal) * 100, 3) : 0;
                                        return (
                                            <div key={item.month} className="flex-1 flex flex-col items-center justify-end h-full group relative">
                                                {/* Tooltip / Valor completo en Hover */}
                                                <div className="absolute -top-10 bg-slate-900 text-white text-[11px] font-bold py-1.5 px-3 rounded-xl opacity-0 group-hover:opacity-100 transition-all whitespace-nowrap pointer-events-none z-30 shadow-xl border border-slate-700">
                                                    <div className="text-slate-300 font-medium">{item.month}</div>
                                                    <div className="text-emerald-400 font-black">{formatCurrency(item.total)}</div>
                                                </div>

                                                {/* Valor compacto SIEMPRE visible arriba de la barra */}
                                                <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 mb-1.5 text-center truncate w-full group-hover:text-indigo-600 transition-colors">
                                                    {formatCompactCurrency(item.total)}
                                                </div>
                                                
                                                {/* Barra contenedor (fondo claro) */}
                                                <div className="w-full max-w-[48px] bg-slate-50 rounded-t-xl h-full relative flex items-end justify-center transition-all group-hover:bg-slate-100">
                                                    <div 
                                                        className="w-full bg-slate-800 rounded-t-xl transition-all duration-500 ease-out group-hover:bg-indigo-600 shadow-sm"
                                                        style={{ height: `${pct}%` }}
                                                    />
                                                </div>
                                                
                                                {/* Etiqueta del Mes */}
                                                <div className="mt-3 text-xs font-semibold text-slate-500 text-center whitespace-nowrap group-hover:text-indigo-600 transition-colors">
                                                    {item.month}
                                                </div>
                                            </div>
                                        );
                                    });
                                })()}
                            </div>
                        </div>
                    </div>

                    {/* RANKING DE VEHÍCULOS: COSTO VS FRECUENCIA */}
                    <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-100">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                            <div className="flex items-center gap-2">
                                <AlertTriangle className="w-6 h-6 text-amber-500 shrink-0" />
                                <h2 className="text-xl font-bold text-slate-800">
                                    {rankingMode === "cost"
                                        ? "Top Vehículos Más Costosos"
                                        : "Top Vehículos con Más Días de Gasto / Taller"}
                                </h2>
                                <span className="text-xs font-normal bg-slate-100 text-slate-500 px-2 py-1 rounded-full">
                                    {periodLabel}
                                </span>
                            </div>

                            <div className="flex items-center bg-slate-100 p-1 rounded-xl self-start sm:self-auto border border-slate-200/60">
                                <button
                                    type="button"
                                    onClick={() => setRankingMode("cost")}
                                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                                        rankingMode === "cost"
                                            ? "bg-white text-slate-800 shadow-xs"
                                            : "text-slate-500 hover:text-slate-800"
                                    }`}
                                >
                                    Más costosos ($)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setRankingMode("frequency")}
                                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                                        rankingMode === "frequency"
                                            ? "bg-white text-slate-800 shadow-xs"
                                            : "text-slate-500 hover:text-slate-800"
                                    }`}
                                >
                                    Más frecuentes (días)
                                </button>
                            </div>
                        </div>

                        {(() => {
                            const rankingList =
                                rankingMode === "frequency"
                                    ? (dashboard.most_frequent_vehicles ?? dashboard.worst_roi_vehicles)
                                    : dashboard.worst_roi_vehicles;

                            return (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="border-b-2 border-slate-100 text-slate-400 text-xs uppercase tracking-wider">
                                                <th className="py-3 px-2 font-bold w-12">Rank</th>
                                                <th className="py-3 px-2 font-bold">Placa</th>
                                                <th className="py-3 px-2 font-bold text-right">Días / Registros</th>
                                                <th className="py-3 px-2 font-bold text-right">Gastos Acumulados</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rankingList.length === 0 ? (
                                                <tr>
                                                    <td colSpan={4} className="text-center py-8 text-slate-500">
                                                        Ningún vehículo registrado en este período
                                                    </td>
                                                </tr>
                                            ) : (
                                                rankingList.map((v, i) => (
                                                    <tr key={v.plate} className="border-b border-slate-50 last:border-0 hover:bg-slate-50 transition-colors">
                                                        <td className="py-3 px-2">
                                                            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${i === 0 ? 'bg-red-100 text-red-600' : i === 1 ? 'bg-orange-100 text-orange-600' : i === 2 ? 'bg-amber-100 text-amber-600' : 'bg-slate-100 text-slate-500'}`}>
                                                                {i + 1}
                                                            </div>
                                                        </td>
                                                        <td className="py-3 px-2 font-bold text-slate-700 text-lg font-mono">{v.plate}</td>
                                                        <td className="py-3 px-2 text-right">
                                                            <span className={rankingMode === "frequency" ? "font-bold text-slate-800" : "font-medium text-slate-500"}>
                                                                {v.days_count ?? 0} {v.days_count === 1 ? "día" : "días"}
                                                            </span>
                                                            {typeof v.records_count === "number" && (
                                                                <span className="block text-[11px] text-slate-400">
                                                                    {v.records_count} {v.records_count === 1 ? "registro" : "registros"}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className={`py-3 px-2 text-right ${rankingMode === "cost" ? "font-bold text-slate-800" : "font-medium text-slate-600"}`}>
                                                            {formatCurrency(v.total_expenses)}
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            );
                        })()}
                    </div>

                </div>

                {/* COLUMNA DERECHA: BUZÓN DE ALERTAS (COLAPSABLE) */}
                {showAlerts && (
                    <div className="lg:col-span-1 animate-in fade-in zoom-in-95 duration-200">
                        <div className="bg-slate-900 rounded-3xl p-6 md:p-8 shadow-xl shadow-slate-900/10 sticky top-6">
                            <div className="flex items-center justify-between gap-2 mb-2">
                                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                                    <BellIcon className="w-6 h-6 text-red-400" />
                                    Buzón de Alertas
                                    <span className="bg-red-500 text-white text-xs font-black px-2 py-0.5 rounded-full ml-1 shadow-sm">
                                        {activeAlertsCount}
                                    </span>
                                </h2>
                                <button
                                    onClick={() => {
                                        setShowAlerts(false);
                                        try { localStorage.setItem("audits_show_alerts", "false"); } catch {}
                                    }}
                                    className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors text-xs flex items-center gap-1 font-semibold"
                                    title="Ocultar buzón"
                                >
                                    <X className="w-4 h-4" />
                                    <span>Ocultar</span>
                                </button>
                            </div>
                            <p className="text-slate-400 text-sm mb-4">
                                Notificaciones automáticas sobre variaciones de precios o frecuencias inusuales detectadas en los repuestos.
                            </p>

                            {/* Filtros rápidos del buzón */}
                            <div className="flex items-center gap-1.5 mb-4 bg-slate-800/80 p-1 rounded-xl">
                                {([
                                    { id: "all", label: "Todas" },
                                    { id: "PRICE_HIGH", label: "Precio" },
                                    { id: "FREQUENCY_HIGH", label: "Frecuencia" }
                                ] as const).map(f => (
                                    <button
                                        key={f.id}
                                        type="button"
                                        onClick={() => setInboxTypeFilter(f.id)}
                                        className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                                            inboxTypeFilter === f.id ? "bg-white text-slate-900" : "text-slate-400 hover:text-white"
                                        }`}
                                    >
                                        {f.label}
                                    </button>
                                ))}
                            </div>

                            <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-slate-700">
                                {(() => {
                                    const filteredInbox = dashboard.active_alerts.filter(a =>
                                        inboxTypeFilter === "all" ? true : a.alert_type === inboxTypeFilter
                                    );

                                    if (filteredInbox.length === 0) {
                                        return (
                                            <div className="bg-slate-800/50 rounded-2xl p-6 text-center border border-slate-700/50">
                                                <div className="w-12 h-12 bg-emerald-500/10 text-emerald-400 rounded-full flex items-center justify-center mx-auto mb-3">
                                                    <CheckCircle className="w-6 h-6" />
                                                </div>
                                                <p className="text-slate-300 font-medium">
                                                    {dashboard.active_alerts.length === 0 ? "Buzón vacío" : "Sin alertas en este filtro"}
                                                </p>
                                                <p className="text-slate-500 text-xs mt-1">
                                                    {dashboard.active_alerts.length === 0
                                                        ? "Todo parece estar en orden esta semana."
                                                        : "Prueba seleccionando 'Todas' o abre el historial completo."}
                                                </p>
                                            </div>
                                        );
                                    }

                                    return (
                                        <>
                                            {filteredInbox.map(alert => (
                                                <div key={alert.id} className="bg-white rounded-2xl p-4 shadow-sm relative group">

                                                    {/* Cabecera de Alerta */}
                                                    <div className="flex justify-between items-start mb-2">
                                                        <div className="flex items-center gap-2">
                                                            {alert.alert_type === 'PRICE_HIGH' ? (
                                                                <span className="bg-red-100 text-red-600 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wide flex items-center gap-1">
                                                                    <TrendingDown className="w-3 h-3" /> Precio Elevado
                                                                </span>
                                                            ) : (
                                                                <span className="bg-amber-100 text-amber-700 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wide flex items-center gap-1">
                                                                    <AlertCircle className="w-3 h-3" /> Frecuencia Anormal
                                                                </span>
                                                            )}
                                                        </div>
                                                        <span className="text-xs text-slate-400 font-medium">
                                                            {new Date(alert.created_at).toLocaleDateString()}
                                                        </span>
                                                    </div>

                                                    {/* Info de la alerta */}
                                                    <div className="flex items-baseline justify-between gap-2 mb-0.5">
                                                        <p className="font-bold text-slate-800 text-lg font-mono">{alert.vehicle_plate}</p>
                                                        {alert.expenses?.date && (
                                                            <span className="text-[11px] text-slate-400">Gasto: {alert.expenses.date}</span>
                                                        )}
                                                    </div>
                                                    {alert.expense_audit_rules?.item_name && (
                                                        <p className="text-xs font-semibold text-emerald-700 mb-1">
                                                            {alert.expense_audit_rules.item_name}
                                                        </p>
                                                    )}
                                                    <p className="text-sm text-slate-600 leading-snug">
                                                        {alert.message}
                                                    </p>

                                                    {/* Valores de comparación */}
                                                    <div className="mt-3 p-3 bg-slate-50 rounded-xl flex justify-between items-center border border-slate-100">
                                                        <div className="text-center">
                                                            <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Registrado</p>
                                                            <p className="font-semibold text-slate-700">
                                                                {alert.alert_type === 'PRICE_HIGH' ? formatCurrency(alert.actual_value) : `${alert.actual_value} días`}
                                                            </p>
                                                        </div>
                                                        <div className="h-6 w-px bg-slate-200" />
                                                        <div className="text-center">
                                                            <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Esperado</p>
                                                            <p className="font-semibold text-emerald-600">
                                                                {alert.alert_type === 'PRICE_HIGH' ? formatCurrency(alert.expected_value) : `${alert.expected_value} días mín.`}
                                                            </p>
                                                        </div>
                                                    </div>

                                                    {/* Acción */}
                                                    <button
                                                        onClick={() => setAlertToResolve(alert)}
                                                        className="mt-3 w-full py-2 bg-slate-100 hover:bg-emerald-600 hover:text-white text-slate-600 text-xs font-bold uppercase tracking-wider rounded-xl transition-colors"
                                                    >
                                                        Marcar Revisado
                                                    </button>
                                                </div>
                                            ))}

                                            {activeAlertsCount > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setAllAlertsModalOpen(true)}
                                                    className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl transition-colors border border-slate-700"
                                                >
                                                    {dashboard.active_alerts.length < activeAlertsCount
                                                        ? `Ver todas las ${activeAlertsCount} alertas (mostrando ${dashboard.active_alerts.length}) →`
                                                        : `Ver historial completo de alertas →`}
                                                </button>
                                            )}
                                        </>
                                    );
                                })()}
                            </div>
                        </div>
                    </div>
                )}

            </div>

            {/* Botón flotante para reabrir alertas cuando el buzón está colapsado */}
            {!showAlerts && activeAlertsCount > 0 && (
                <div className="fixed bottom-6 right-6 z-40 animate-in fade-in slide-in-from-bottom-4 duration-300">
                    <button
                        onClick={() => {
                            setShowAlerts(true);
                            try { localStorage.setItem("audits_show_alerts", "true"); } catch {}
                        }}
                        className="flex items-center gap-2.5 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 hover:bg-slate-800 hover:scale-105 transition-all group"
                    >
                        <div className="relative">
                            <BellIcon className="w-5 h-5 text-amber-400" />
                            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-red-500 rounded-full animate-ping" />
                        </div>
                        <span className="text-sm font-bold">Ver {activeAlertsCount} {activeAlertsCount === 1 ? "alerta pendiente" : "alertas pendientes"}</span>
                    </button>
                </div>
            )}
        </div>
    );
}
