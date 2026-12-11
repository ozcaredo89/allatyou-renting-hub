import { useEffect, useState, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ensureBasicAuth, clearBasicAuth } from "../lib/auth";
import { requestCancelActiveLeasing } from "../lib/leasingCancel";
import { Camera, Image as ImageIcon, X, UploadCloud, Wrench, Droplets, ArrowUp, ArrowDown, ChevronsUpDown, MapPin, List, Map, BarChart3, Activity, Search, FileText, ExternalLink, Settings2, Satellite, Rocket, MessageCircle } from "lucide-react";
import { ImageViewer } from "../components/ImageViewer";
import { useSortableData } from "../hooks/useSortableData";
import { TopDwellLocations } from "../components/TopDwellLocations";
import FleetMap from "../components/FleetMap";
import { GlobalOilReport } from "../components/GlobalOilReport";
import GlobalMileageReport from "../components/GlobalMileageReport";
import { generateDebitNotePDF } from "../utils/debitNotePdf";
import { DriverModal } from "../components/DriverModal";
import { OilChangeKmModal } from "../components/OilChangeKmModal";
import type { Driver } from "../types/driver";

const API = (import.meta.env.VITE_API_URL as string).replace(/\/+$/, "");

type DriverSimple = { id: number; full_name: string; phone?: string };

type Vehicle = {
  plate: string;
  brand: string | null;
  line: string | null;
  model_year: number | null;
  current_driver_id: number | null;
  driver?: DriverSimple;
  soat_expires_at: string | null;
  soat_url?: string | null;
  tecno_expires_at: string | null;
  alarm_code: string | null;
  gps_renewal_date: string | null;
  timing_belt_last_date: string | null;
  extinguisher_expiry: string | null;
  battery_install_date: string | null;
  tires_notes: string | null;
  gps_imei: string | null;

  // CAMPOS DE DOCUMENTOS
  ownership_card_front: string | null;
  ownership_card_back: string | null;

  // CAMPOS DE INVERSIÓN
  purchase_price?: string;
  purchase_date?: string;
  vehicle_investments?: any[];

  // MÉTRICAS GLOBALES
  current_mileage?: number;
  last_oil_change_date?: string;
  oil_status?: OilStatus | null; // cambio de aceite por km + días (Issue #83)
  last_inspection_at?: string | null; // última inspección finalizada (Issue #47)

  // NOTA: 'active' en vehicles.status significa "Disponible / Operativo", NO tiene
  // relación con leasing_contracts.status = 'active'. Nomenclatura histórica,
  // pendiente de unificación en un refactor futuro (TODO).
  status?: 'active' | 'maintenance' | 'sold' | 'inactive' | 'leasing' | 'reserved';
  precio_venta?: number | null;
  leasing_contracts?: any[];
};

const EMPTY_VEHICLE: Vehicle = {
  plate: "",
  brand: "",
  line: "",
  model_year: new Date().getFullYear(),
  current_driver_id: null,
  soat_expires_at: null,
  soat_url: null,
  tecno_expires_at: null,
  gps_renewal_date: null,
  alarm_code: "",
  timing_belt_last_date: null,
  extinguisher_expiry: null,
  battery_install_date: null,
  tires_notes: "",
  gps_imei: null,
  ownership_card_front: null,
  ownership_card_back: null,
  purchase_price: "",
  purchase_date: new Date().toISOString().slice(0, 10),
  status: 'active'
};

const formatMoneyInput = (value: string | undefined) => {
  if (!value) return "";
  const clean = value.replace(/\D/g, "");
  if (!clean) return "";
  return new Intl.NumberFormat("es-CO").format(Number(clean));
};

// Cambio de aceite (Issue #83): cada 10.000 km o 90/120 días, manda lo que se cumpla primero.
// El backend (lib/oilChange.ts) calcula el estado; aquí solo se pinta.
type OilStatus = {
  last_oil_change_date: string | null;
  last_oil_km: number | null;
  next_oil_km: number | null;
  current_km: number | null;
  km_remaining: number | null;
  days_since: number | null;
  level: 'green' | 'yellow' | 'red' | 'none';
  // Lectura de km semanal (Issue #87)
  last_km_reading_at?: string | null;
  last_km_reading_km?: number | null;
  km_reading_days?: number | null;
  km_reading_level?: 'green' | 'yellow' | 'red';
};

const OIL_INTERVAL_KM = 10000;
const fmtKm = (n: number) => new Intl.NumberFormat("es-CO").format(n);

function getOilChangeStatus(oil?: OilStatus | null) {
  const color =
    oil?.level === 'red' ? "text-red-700 bg-red-100 font-bold"
    : oil?.level === 'yellow' ? "text-amber-700 bg-amber-100 font-bold"
    : oil?.level === 'green' ? "text-emerald-700 bg-emerald-100 font-medium"
    : "text-slate-400 bg-slate-100";
  if (!oil?.last_oil_change_date) return { color, label: "—", sub: null as string | null, pct: null as number | null, tooltip: "Sin cambio de aceite registrado" };

  let sub: string | null = null;
  let pct: number | null = null;
  if (oil.km_remaining != null && oil.next_oil_km != null) {
    sub = oil.km_remaining <= 0 ? `Pasado ${fmtKm(-oil.km_remaining)} km` : `Faltan ${fmtKm(oil.km_remaining)} km`;
    pct = Math.max(0, Math.min(100, ((OIL_INTERVAL_KM - oil.km_remaining) / OIL_INTERVAL_KM) * 100));
  } else {
    sub = "⚠ km desconocido";
  }
  const tooltip = [
    `Último: ${oil.last_oil_change_date}${oil.last_oil_km != null ? ` · ${fmtKm(oil.last_oil_km)} km` : ""} (hace ${oil.days_since} días)`,
    oil.next_oil_km != null ? `Próximo: ${fmtKm(oil.next_oil_km)} km` : "Próximo por km: sin lectura de km al momento del cambio",
    oil.current_km != null ? `Actual: ${fmtKm(oil.current_km)} km` : null,
    "Regla: cada 10.000 km o 90/120 días, lo que pase primero",
  ].filter(Boolean).join(" · ");
  return { color, label: oil.last_oil_change_date, sub, pct, tooltip };
}

// Semáforo de inspecciones (Issue #47): amarillo desde 10 días sin revisión, rojo desde 15 (o nunca revisado)
const INSPECTION_WARN_DAYS = 10;
const INSPECTION_ALERT_DAYS = 15;

function daysSinceInspection(iso?: string | null): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((today.getTime() - start.getTime()) / 86400000);
}

function getInspectionStatus(iso?: string | null): { level: 'red' | 'yellow' | 'green'; color: string; label: string; tooltip: string } {
  const days = daysSinceInspection(iso);
  if (days === null) return {
    level: 'red',
    color: "text-red-700 bg-red-100 font-bold",
    label: "Nunca",
    tooltip: "🔴 Sin inspecciones finalizadas registradas",
  };
  const dateLabel = new Date(iso!).toLocaleDateString("es-CO", { day: "2-digit", month: "short" });
  const label = `${dateLabel} · ${days}d`;
  if (days >= INSPECTION_ALERT_DAYS) return {
    level: 'red',
    color: "text-red-700 bg-red-100 font-bold",
    label,
    tooltip: `🔴 ${days} días sin revisión (se incluye en el correo diario de alertas)`,
  };
  if (days >= INSPECTION_WARN_DAYS) return {
    level: 'yellow',
    color: "text-amber-700 bg-amber-100 font-bold",
    label,
    tooltip: `🟡 ${days} días sin revisión: programar inspección`,
  };
  return {
    level: 'green',
    color: "text-emerald-700 bg-emerald-100 font-medium",
    label,
    tooltip: `✅ Revisado hace ${days} día(s)`,
  };
}

const StatusBadge = ({ status, onClick }: { status?: string; onClick?: () => void }) => {
  if (status === 'maintenance') return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-700 border border-amber-200">Mantenimiento</span>;
  if (status === 'sold') return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700 border border-slate-300">Vendido</span>;
  if (status === 'inactive') return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700 border border-red-200">Inactivo</span>;
  if (status === 'leasing') return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-300 hover:bg-emerald-200 transition-colors cursor-pointer"
      title="Ver detalle del leasing"
    >
      🚗 En Leasing
    </button>
  );
  if (status === 'reserved') return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700 border border-blue-200">Reservado</span>;
  return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">Activo</span>;
};

function getVehicleCategory(status?: string): 'active' | 'leasing' | 'inactive' {
  if (status === 'leasing' || status === 'reserved') return 'leasing';
  if (status === 'sold' || status === 'inactive') return 'inactive';
  return 'active';
}

function matchesVehicleQuery(v: Vehicle, query: string): boolean {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return Boolean(
    v.plate?.toLowerCase().includes(q) ||
    v.driver?.full_name?.toLowerCase().includes(q) ||
    v.brand?.toLowerCase().includes(q) ||
    v.line?.toLowerCase().includes(q)
  );
}

// Semáforo de GPS — diferenciado por impacto operativo (no igual a SOAT/Tecno)
function getGpsStatus(dateStr?: string | null): { color: string; label: string; tooltip: string } {
  if (!dateStr) return {
    color: "text-slate-400 bg-slate-100",
    label: "—",
    tooltip: "Sin fecha de renovación GPS registrada",
  };
  // Parsear como fecha local (YYYY-MM-DD) para evitar desfase de zona horaria
  const [year, month, day] = dateStr.split("-").map(Number);
  const expiryDate = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return {
    color: "text-red-700 bg-red-100 font-bold",
    label: dateStr,
    tooltip: "⚠️ Vencido: Riesgo de corte de transmisión satelital y pérdida de telemetría en Oráculo",
  };
  if (diffDays <= 30) return {
    color: "text-amber-700 bg-amber-100 font-bold",
    label: dateStr,
    tooltip: `⚡ Vence en ${diffDays} día${diffDays === 1 ? '' : 's'}: Renovar plataforma GPS para mantener monitoreo activo en Oráculo`,
  };
  return {
    color: "text-emerald-700 bg-emerald-100 font-medium",
    label: dateStr,
    tooltip: "✅ GPS activo — Telemetría y Oráculo funcionando correctamente",
  };
}


// Columnas opcionales de la tabla — persistidas en localStorage
const COLUMNS_STORAGE_KEY = "admin_vehicles_columns";
type ColumnKey = 'soat' | 'tecno' | 'gps' | 'odometro' | 'aceite' | 'revision' | 'docs' | 'historial';
const ALL_COLUMNS: { key: ColumnKey; label: string }[] = [
  { key: 'soat', label: 'SOAT' },
  { key: 'tecno', label: 'Tecno' },
  { key: 'gps', label: 'Renov. GPS' },
  { key: 'odometro', label: 'Odómetro' },
  { key: 'aceite', label: 'Últ. Aceite' },
  { key: 'revision', label: 'Últ. Revisión' },
  { key: 'docs', label: 'Docs' },
  { key: 'historial', label: 'Historial' },
];
const DEFAULT_COLUMNS: Record<ColumnKey, boolean> = {
  soat: true, tecno: true, gps: true, odometro: true, aceite: true, revision: true, docs: true, historial: true,
};

function getInitialColumns(): Record<ColumnKey, boolean> {
  try {
    const stored = localStorage.getItem(COLUMNS_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      // Merge with defaults to handle new columns added in future
      return { ...DEFAULT_COLUMNS, ...parsed };
    }
  } catch { /* ignorar */ }
  return { ...DEFAULT_COLUMNS };
}

export default function AdminVehicles() {
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState<Vehicle[]>([]);
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'leasing'>('active');
  const [plateFilter, setPlateFilter] = useState(() => (searchParams.get("plate") || "").trim());
  const autoOpenedPlateRef = useRef<string | null>(null);
  // Cancelación de leasing en curso (confirmación visual, sin montos)
  const [cancelLeasingTarget, setCancelLeasingTarget] = useState<{ contractId: number; plate: string } | null>(null);
  const [cancellingLeasing, setCancellingLeasing] = useState(false);
  const [cancelLeasingError, setCancelLeasingError] = useState<{ message: string; final: boolean } | null>(null);

  // Auto-switch tab if the current tab has 0 matches for the search query, but another tab does
  useEffect(() => {
    if (!plateFilter.trim() || items.length === 0) return;

    const currentTabHasMatch = items.some(
      v => getVehicleCategory(v.status) === statusFilter && matchesVehicleQuery(v, plateFilter)
    );

    if (!currentTabHasMatch) {
      if (items.some(v => getVehicleCategory(v.status) === 'active' && matchesVehicleQuery(v, plateFilter))) {
        setStatusFilter('active');
      } else if (items.some(v => getVehicleCategory(v.status) === 'leasing' && matchesVehicleQuery(v, plateFilter))) {
        setStatusFilter('leasing');
      } else if (items.some(v => getVehicleCategory(v.status) === 'inactive' && matchesVehicleQuery(v, plateFilter))) {
        setStatusFilter('inactive');
      }
    }
  }, [plateFilter, items]);

  const activeCount = items.filter(v => getVehicleCategory(v.status) === 'active' && matchesVehicleQuery(v, plateFilter)).length;
  const leasingCount = items.filter(v => getVehicleCategory(v.status) === 'leasing' && matchesVehicleQuery(v, plateFilter)).length;
  const inactiveCount = items.filter(v => getVehicleCategory(v.status) === 'inactive' && matchesVehicleQuery(v, plateFilter)).length;

  // Filtro rápido: solo vehículos con revisión vencida (amarillo/rojo) — Issue #47
  const [onlyOverdueInspection, setOnlyOverdueInspection] = useState(false);
  const tabItems = items.filter(v => getVehicleCategory(v.status) === statusFilter && matchesVehicleQuery(v, plateFilter));
  const inspectionRedCount = tabItems.filter(v => getInspectionStatus(v.last_inspection_at).level === 'red').length;
  const inspectionYellowCount = tabItems.filter(v => getInspectionStatus(v.last_inspection_at).level === 'yellow').length;

  const filteredItems = tabItems.filter(v =>
    !onlyOverdueInspection || getInspectionStatus(v.last_inspection_at).level !== 'green'
  );
  const { items: sortedItems, requestSort, sortConfig } = useSortableData(filteredItems);

  const SortIcon = ({ columnKey }: { columnKey: string }) => {
    if (sortConfig?.key !== columnKey) {
      return <ChevronsUpDown className="w-3 h-3 opacity-30" />;
    }
    return sortConfig.direction === "asc" ? (
      <ArrowUp className="w-3 h-3" />
    ) : (
      <ArrowDown className="w-3 h-3" />
    );
  };
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [selectedDriver, setSelectedDriver] = useState<Driver | null>(null);
  const [loadingDriverId, setLoadingDriverId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<{ field: 'ownership_card_front' | 'ownership_card_back' | 'soat_url'; message: string } | null>(null);

  // Estado del Modal y Edición
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // --- ESTADOS PARA GASTOS E HISTORIAL (NUEVO) ---
  const [vehicleExpenses, setVehicleExpenses] = useState<any[]>([]);
  const [vehicleMileage, setVehicleMileage] = useState<any[]>([]); // Historial Kilometraje
  const [oilKmTarget, setOilKmTarget] = useState<{ plate: string; date: string } | null>(null); // km desconocido del aceite (Issue #123)
  const [loadingExpenses, setLoadingExpenses] = useState(false);
  const [viewingHistory, setViewingHistory] = useState<{ plate: string; category: 'Mantenimiento' | 'Cambio de aceite' | 'Kilometraje' | 'Hotspots' } | null>(null);
  const [viewingExpenseDetail, setViewingExpenseDetail] = useState<any | null>(null);
  const [viewingImages, setViewingImages] = useState<{ urls: { url: string, title?: string }[]; startingIndex: number } | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [showGlobalOilReport, setShowGlobalOilReport] = useState(false);
  const [showGlobalMileageReport, setShowGlobalMileageReport] = useState(false);

  // --- ESTADOS LEASING DRAWER ---
  const [leasingDrawer, setLeasingDrawer] = useState<{ plate: string; contractId?: number } | null>(null);
  const [leasingSchedule, setLeasingSchedule] = useState<any[]>([]);
  const [leasingDebitNotes, setLeasingDebitNotes] = useState<any[]>([]);
  const [leasingTab, setLeasingTab] = useState<'schedule' | 'debitNotes'>('schedule');
  const [leasingSummary, setLeasingSummary] = useState<any>(null);
  const [loadingLeasingSchedule, setLoadingLeasingSchedule] = useState(false);

  // --- SELECTOR DE COLUMNAS ---
  const [visibleColumns, setVisibleColumns] = useState<Record<ColumnKey, boolean>>(getInitialColumns);
  const [showColumnSelector, setShowColumnSelector] = useState(false);

  // Persistir preferencia de columnas visibles
  useEffect(() => {
    try {
      localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(visibleColumns));
    } catch { /* ignorar */ }
  }, [visibleColumns]);

  // Número de columnas visibles para el colSpan dinámico:
  // 1 (Activo/Placa fusionada) + 1 (Conductor) + 1 (Estado) + columnas opcionales + 1 (Acción)
  const visibleOptionalCount = Object.values(visibleColumns).filter(Boolean).length;
  const totalColSpan = 3 + visibleOptionalCount + 1;

  const fmtCOP2 = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });


  async function openLeasingDrawer(plate: string) {
    setLeasingDrawer({ plate });
    setLoadingLeasingSchedule(true);
    setLeasingSchedule([]);
    setLeasingDebitNotes([]);
    setLeasingTab('schedule');
    setLeasingSummary(null);
    try {
      const auth = ensureBasicAuth();
      const headers = { Authorization: auth };

      // Get summary
      const rsSum = await fetch(`${API}/leasing/summary?plate=${plate}`, { headers });
      if (rsSum.ok) {
        const sum = await rsSum.json();
        setLeasingSummary(sum);
        if (sum.contract_id) {
          setLeasingDrawer({ plate, contractId: sum.contract_id });
          // Get schedule
          const rsSch = await fetch(`${API}/leasing/contracts/${sum.contract_id}/schedule`, { headers });
          if (rsSch.ok) {
            const schData = await rsSch.json();
            setLeasingSchedule(schData.items || []);
          }
          // Get debit notes
          const rsDeb = await fetch(`${API}/leasing/contracts/${sum.contract_id}/debit-notes`, { headers });
          if (rsDeb.ok) {
            const debData = await rsDeb.json();
            setLeasingDebitNotes(debData.items || []);
          }
        }
      }
    } catch (e) {
      console.error('Error cargando leasing', e);
    } finally {
      setLoadingLeasingSchedule(false);
    }
  }

  // Estado para Reporte Manual Odómetro
  const [newMileage, setNewMileage] = useState<{ mileage_km: string; date: string }>({ mileage_km: "", date: new Date().toISOString().slice(0, 10) });
  const [savingMileage, setSavingMileage] = useState(false);
  // Evidencia de km/gasolina pedida al conductor por link de WhatsApp (Issue #75)
  const [evidenceRequests, setEvidenceRequests] = useState<any[]>([]);
  const [requestingEvidence, setRequestingEvidence] = useState(false);
  const [evidenceMsg, setEvidenceMsg] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [mileageTab, setMileageTab] = useState<'manual' | 'auto'>('manual'); // NUEVO ESTADO DE TABS
  const [autoFilterTab, setAutoFilterTab] = useState<'7d' | '30d' | 'custom' | 'all'>('7d');
  const [customRange, setCustomRange] = useState<{ start: string; end: string }>({ start: '', end: '' });

  // --- ESTADOS PARA CÁMARA / SUBIDA DE ARCHIVOS ---
  const [activeField, setActiveField] = useState<'ownership_card_front' | 'ownership_card_back' | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const soatInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadData();
  }, []);

  // Si se llega con ?plate=ABC123 (ej. desde Conductores), filtrar y abrir la ficha del vehículo una sola vez
  useEffect(() => {
    const paramPlate = (searchParams.get("plate") || "").trim().toUpperCase();
    if (!paramPlate || items.length === 0 || autoOpenedPlateRef.current === paramPlate) return;
    const match = items.find((v) => v.plate?.toUpperCase() === paramPlate);
    if (match) {
      autoOpenedPlateRef.current = paramPlate;
      setPlateFilter(paramPlate);
      handleEdit(match);
    }
  }, [searchParams, items]);

  async function loadData() {
    setLoading(true);
    try {
      const auth = ensureBasicAuth();
      const headers = { Authorization: auth };

      const rsV = await fetch(`${API}/vehicles?status=all`, { headers });
      if (rsV.status === 401) {
        clearBasicAuth();
        window.location.reload();
        return;
      }
      const rawVehicles = await rsV.json();
      const rsD = await fetch(`${API}/drivers?all=true`, { headers });
      const jsonD = await rsD.json();

      const processedVehicles = Array.isArray(rawVehicles) ? rawVehicles.map((v: any) => {
        let price = "";
        let date = "";
        if (v.vehicle_investments && Array.isArray(v.vehicle_investments)) {
          const initial = v.vehicle_investments.find((inv: any) => inv.concept === 'Inicial');
          if (initial) {
            price = String(initial.amount);
            date = initial.date;
          }
        }
        return {
          ...v,
          purchase_price: price,
          purchase_date: date || new Date().toISOString().slice(0, 10)
        };
      }) : [];

      setItems(processedVehicles);
      setDrivers(Array.isArray(jsonD) ? jsonD : []);
    } catch (e) {
      console.error(e);
      alert("Error cargando datos.");
    } finally {
      setLoading(false);
    }
  }

  function handleCreate() {
    setEditing({ ...EMPTY_VEHICLE });
    setIsCreating(true);
    setVehicleExpenses([]);
  }

  async function loadVehicleExpenses(plate: string) {
    setLoadingExpenses(true);
    try {
      const auth = ensureBasicAuth();
      const headers = { Authorization: auth };
      const res = await fetch(`${API}/expenses?plate=${plate}&limit=100`, { headers });
      if (res.ok) {
        const data = await res.json();
        setVehicleExpenses(data.items || []);
      }
    } catch (e) {
      console.error("Error loading expenses", e);
    } finally {
      setLoadingExpenses(false);
    }
  }

  function handleEdit(v: Vehicle) {
    setEditing({ ...v });
    setIsCreating(false);
  }

  async function openDriverFicha(driverId: number) {
    const existing = drivers.find((d) => d.id === driverId);
    if (existing) {
      setSelectedDriver(existing);
      return;
    }

    setLoadingDriverId(driverId);
    try {
      const auth = ensureBasicAuth();
      const rsD = await fetch(`${API}/drivers?all=true`, { headers: { Authorization: auth } });
      if (!rsD.ok) throw new Error("No se pudo consultar el directorio de conductores.");
      const jsonD = await rsD.json();
      const allDrivers: Driver[] = Array.isArray(jsonD) ? jsonD : [];
      setDrivers(allDrivers);
      const found = allDrivers.find((d) => d.id === driverId);
      if (found) {
        setSelectedDriver(found);
      } else {
        alert("No se encontró el expediente completo del conductor.");
      }
    } catch (err) {
      console.error("Error cargando ficha del conductor", err);
      alert("No se pudo cargar la ficha completa del conductor. Por favor intenta de nuevo.");
    } finally {
      setLoadingDriverId(null);
    }
  }

  function openHistory(plate: string, category: 'Mantenimiento' | 'Cambio de aceite' | 'Kilometraje' | 'Hotspots') {
    setEvidenceMsg(null);
    setEvidenceRequests([]);
    setVehicleExpenses([]);
    setVehicleMileage([]);
    setViewingHistory({ plate, category });
    if (category === 'Kilometraje') {
      loadVehicleMileage(plate);
    } else {
      loadVehicleExpenses(plate);
    }
  }

  async function loadVehicleMileage(plate: string) {
    setLoadingExpenses(true);
    try {
      const auth = ensureBasicAuth();
      const headers = { Authorization: auth };
      const [res, evRes] = await Promise.all([
        fetch(`${API}/vehicles/${plate}/mileage`, { headers }),
        fetch(`${API}/mileage-evidence/${plate}`, { headers }),
      ]);
      if (res.ok) {
        const data = await res.json();
        setVehicleMileage(data || []);
      }
      setEvidenceRequests(evRes.ok ? (await evRes.json()) || [] : []);
    } catch (e) {
      console.error("Error loading mileage", e);
    } finally {
      setLoadingExpenses(false);
    }
  }

  // Genera un link único y abre WhatsApp al conductor para que reporte km + gasolina + foto
  async function handleRequestEvidence() {
    if (!viewingHistory) return;
    // Abrir la ventana antes del await para que el navegador no la bloquee como popup
    const win = window.open("", "_blank");
    setEvidenceMsg(null);
    setRequestingEvidence(true);
    try {
      const auth = ensureBasicAuth();
      const res = await fetch(`${API}/mileage-evidence/${viewingHistory.plate}`, {
        method: "POST",
        headers: { Authorization: auth },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "No se pudo generar el link");

      const link = `${window.location.origin}/km/${data.token}`;
      const prevText = data.previous_mileage_km
        ? `\n🛣️ *Último km registrado:* ${Number(data.previous_mileage_km).toLocaleString("es-CO")} km`
        : "";
      // Primer nombre en formato "Jorge" (los nombres vienen en mayúsculas)
      const rawFirst = String(data.driver_name || "").trim().split(/\s+/)[0] || "";
      const firstName = rawFirst ? rawFirst.charAt(0).toUpperCase() + rawFirst.slice(1).toLowerCase() : "";
      const text = `👋 Hola${firstName ? ` ${firstName}` : ""}, necesitamos el reporte de *kilometraje y gasolina* del vehículo *${data.plate}*.${prevText}\n\n📸 Entra al link, digita el kilometraje, elige el nivel de gasolina y sube una foto del tablero:\n👉 ${link}`;
      const phone = String(data.driver_phone || "").replace(/\D/g, "");
      // api.whatsapp.com directo: wa.me redirige y daña los emojis de 4 bytes (salen como �)
      const waUrl = phone
        ? `https://api.whatsapp.com/send?phone=57${phone.startsWith("57") ? phone.slice(2) : phone}&text=${encodeURIComponent(text)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
      if (win) win.location.href = waUrl; else window.open(waUrl, "_blank");
      await loadVehicleMileage(viewingHistory.plate);
    } catch (err: any) {
      win?.close();
      setEvidenceMsg({ type: "error", text: err.message || "No se pudo generar el link" });
    } finally {
      setRequestingEvidence(false);
    }
  }

  async function handleAddMileage(e: React.FormEvent) {
    e.preventDefault();
    if (!viewingHistory || viewingHistory.category !== 'Kilometraje') return;

    setSavingMileage(true);
    try {
      const auth = ensureBasicAuth();
      const res = await fetch(`${API}/vehicles/${viewingHistory.plate}/mileage`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: auth },
        body: JSON.stringify({
          mileage_km: Number(newMileage.mileage_km),
          recorded_at: newMileage.date + "T12:00:00Z" // Medio día default
        })
      });

      if (!res.ok) throw new Error("Error guardando el odómetro");

      setNewMileage({ mileage_km: "", date: new Date().toISOString().slice(0, 10) });
      await loadVehicleMileage(viewingHistory.plate); // Recargar
    } catch (err) {
      alert("No se pudo guardar el kilometraje.");
      console.error(err);
    } finally {
      setSavingMileage(false);
    }
  }

  function openDocument(url: string, title?: string) {
    if (!url) return;
    const cleanUrl = url.toLowerCase().split('?')[0];
    if (cleanUrl.endsWith('.pdf')) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      setViewingImages({ urls: [{ url, title: title || 'Documento' }], startingIndex: 0 });
    }
  }

  // --- LÓGICA DE SUBIDA UNIFICADA ---
  async function performUpload(file: File, field: 'ownership_card_front' | 'ownership_card_back' | 'soat_url') {
    if (!editing) return;
    setUploading(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "vehicles");
      const res = await fetch(`${API}/uploads`, { method: "POST", body: fd });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Error del servidor (${res.status}) al subir el archivo.`);
      }
      const data = await res.json();

      setEditing(prev => prev ? ({ ...prev, [field]: data.url }) : null);
    } catch (error: any) {
      console.error(error);
      const isNetworkError =
        error instanceof TypeError || /failed to fetch|network|load failed/i.test(String(error?.message || ""));
      const userMessage = isNetworkError
        ? "Se interrumpió la conexión al subir el archivo. Verifica tu internet e intenta nuevamente."
        : (error?.message || "No se pudo subir el archivo. Intenta nuevamente.");
      setUploadError({ field, message: userMessage });
      alert(userMessage);
    } finally {
      setUploading(false);
      setActiveField(null); // Cerrar menú si estaba abierto
    }
  }

  // --- LÓGICA DE CÁMARA ---
  const startCamera = async () => {
    setShowCamera(true);
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" }
      });
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        videoRef.current.play();
      }
    } catch (err) {
      console.error(err);
      alert("No pudimos acceder a la cámara.");
      setShowCamera(false);
    }
  };

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      setStream(null);
    }
    setShowCamera(false);
  };

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current || !activeField) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');

    if (context) {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (blob) {
          const file = new File([blob], `tp_${activeField}_${Date.now()}.jpg`, { type: "image/jpeg" });
          stopCamera();
          performUpload(file, activeField);
        }
      }, 'image/jpeg', 0.8);
    }
  };

  // Manejador del input de archivo para Tarjetas de Propiedad
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (file && activeField) {
      await performUpload(file, activeField);
      input.value = '';
    }
  };

  // Manejador directo de 1-clic para PDF de SOAT
  const handleSoatFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (file) {
      await performUpload(file, 'soat_url');
      input.value = '';
    }
  };

  async function saveChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || isSubmitting) return;

    // Un conductor solo tiene un carro: avisar antes de quitárselo al otro (flota-referencia.md §3)
    if (!isCreating && editing.current_driver_id) {
      const otherCars = items.filter(
        (v) => v.current_driver_id === editing.current_driver_id && v.plate !== editing.plate
      );
      const original = items.find((v) => v.plate === editing.plate);
      if (otherCars.length > 0 && original?.current_driver_id !== editing.current_driver_id) {
        const name = drivers.find((d) => d.id === editing.current_driver_id)?.full_name || "Este conductor";
        const plates = otherCars.map((v) => v.plate).join(", ");
        const ok = window.confirm(
          `${name} ya tiene asignado el carro ${plates}.\n\n` +
          `Al guardar se le quitará y ${plates} quedará SIN CONDUCTOR ASIGNADO. ` +
          `Su anticipo activo pasará a ${editing.plate}.\n\n¿Continuar?`
        );
        if (!ok) return;
      }
    }

    setIsSubmitting(true);
    try {
      const auth = ensureBasicAuth();
      const headers = { "Content-Type": "application/json", Authorization: auth };
      const { vehicle_investments, ...bodyToSend } = editing;

      let res;
      if (isCreating) {
        res = await fetch(`${API}/vehicles`, {
          method: "POST",
          headers,
          body: JSON.stringify(bodyToSend),
        });
      } else {
        res = await fetch(`${API}/vehicles/${editing.plate}`, {
          method: "PUT",
          headers,
          body: JSON.stringify(bodyToSend),
        });
      }

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Error guardando cambios");
      }

      const saved = await res.json().catch(() => null);
      if (saved?.unassigned_from?.length) {
        alert(`Listo. ${saved.unassigned_from.join(", ")} quedó SIN CONDUCTOR ASIGNADO.`);
      }

      await loadData();
      setEditing(null);
      setIsCreating(false);
    } catch (error: any) {
      alert(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const dateCellClass = (dateStr: string | null) => {
    if (!dateStr) return "text-gray-300";
    // Comparar solo fechas de calendario (sin componente de hora) para evitar
    // el desfase de zona horaria cuando las fechas vienen como YYYY-MM-DD desde la BD.
    const [year, month, day] = dateStr.split("-").map(Number);
    const expiryDate = new Date(year, month - 1, day); // medianoche local
    const today = new Date();
    today.setHours(0, 0, 0, 0); // normalizar a medianoche local
    const diffDays = Math.ceil((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 0) return "bg-red-100 text-red-700 font-bold"; // vencido o vence hoy
    if (diffDays <= 30) return "bg-amber-100 text-amber-700 font-medium"; // próximo a vencer
    return "text-gray-700";
  };


  const getFilteredAutoMileage = () => {
    let list = vehicleMileage.filter((log: any) => log.source === 'protrack_api');
    const now = new Date();

    if (autoFilterTab === '7d') {
      const past = new Date(now); past.setDate(past.getDate() - 7);
      list = list.filter((log: any) => new Date(log.recorded_at) >= past);
    } else if (autoFilterTab === '30d') {
      const past = new Date(now); past.setDate(past.getDate() - 30);
      list = list.filter((log: any) => new Date(log.recorded_at) >= past);
    } else if (autoFilterTab === 'custom' && customRange.start && customRange.end) {
      const start = new Date(customRange.start + 'T00:00:00');
      const end = new Date(customRange.end + 'T23:59:59');
      list = list.filter((log: any) => {
        const d = new Date(log.recorded_at);
        return d >= start && d <= end;
      });
    }

    const totalKm = list.reduce((sum: number, log: any) => sum + Number(log.mileage_km), 0);
    return { list, totalKm };
  };

  const autoMileageData = getFilteredAutoMileage();

  function closeCancelLeasing() {
    setCancelLeasingTarget(null);
    setCancelLeasingError(null);
  }

  async function confirmCancelActiveLeasing() {
    if (!cancelLeasingTarget) return;
    setCancellingLeasing(true);
    setCancelLeasingError(null);
    try {
      const outcome = await requestCancelActiveLeasing(
        `${API}/leasing/contracts/${cancelLeasingTarget.contractId}/cancel-active`,
        ensureBasicAuth()
      );
      if (outcome.ok) closeCancelLeasing();
      else setCancelLeasingError({ message: outcome.message, final: outcome.final });

      // El refresco va aparte: si falla, no debe pisar el resultado de la cancelación.
      if (outcome.ok || outcome.final) {
        try {
          await loadData();
        } catch {
          if (outcome.ok) alert("El leasing fue cancelado, pero no se pudo actualizar la lista. Recarga la página.");
        }
      }
    } finally {
      setCancellingLeasing(false);
    }
  }

  return (
    <div className="h-full flex flex-col p-6 bg-slate-50">
      {oilKmTarget && (
        <OilChangeKmModal
          plate={oilKmTarget.plate}
          date={oilKmTarget.date}
          onClose={() => setOilKmTarget(null)}
          onSaved={() => { setOilKmTarget(null); loadData(); }}
        />
      )}
      {cancelLeasingTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Cancelar leasing {cancelLeasingTarget.plate}</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 list-disc pl-5">
              <li>La información del contrato quedará <b>archivada</b>.</li>
              <li>El conductor cambiará a estado <b>inactivo</b>.</li>
              <li>El vehículo quedará <b>disponible</b> nuevamente.</li>
            </ul>
            {cancelLeasingError && (
              <div role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {cancelLeasingError.message}
              </div>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeCancelLeasing}
                disabled={cancellingLeasing}
                className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100"
              >
                {cancelLeasingError?.final ? 'Cerrar' : 'Volver'}
              </button>
              {!cancelLeasingError?.final && (
                <button
                  type="button"
                  onClick={confirmCancelActiveLeasing}
                  disabled={cancellingLeasing}
                  className="px-4 py-2 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-50"
                >
                  {cancellingLeasing ? 'Cancelando...' : 'Confirmar cancelación'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      <div className="mx-auto max-w-[1400px] w-full flex-1 flex flex-col min-h-0">
        {/* HEADER */}
        <div className="mb-4 flex items-end justify-between shrink-0">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">Gestión de Flota</h1>
            <p className="text-sm text-slate-500">Hoja de vida, mantenimientos y asignación.</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex bg-slate-200 p-1 rounded-xl">
              <button
                onClick={() => setViewMode('list')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${viewMode === 'list' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                <List className="w-4 h-4" /> Lista
              </button>
              <button
                onClick={() => setViewMode('map')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${viewMode === 'map' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                <Map className="w-4 h-4" /> Mapa
              </button>
            </div>
            <button onClick={loadData} className="text-sm text-emerald-600 hover:underline font-medium px-3">Refrescar</button>
            {/* Global oil report trigger — lives in the header so context is clearly fleet-wide */}
            <button
              onClick={() => setShowGlobalMileageReport(true)}
              className="flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-sm font-bold text-white shadow-lg transition-all"
            >
              <Activity className="w-4 h-4" /> Monitoreo Km
            </button>
            <button
              onClick={() => setShowGlobalOilReport(true)}
              className="flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 px-4 py-2 text-sm font-bold text-white shadow-lg transition-all"
            >
              <BarChart3 className="w-4 h-4" /> Reporte Global
            </button>
            <button onClick={handleCreate} className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white shadow-lg hover:bg-black transition-all">
              <span>+</span> Registrar Vehículo
            </button>
          </div>
        </div>

        {/* TABS Y BUSCADOR */}
        <div className="mb-3 flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setStatusFilter('active')} className={`px-4 py-2 text-sm font-bold rounded-xl transition-all ${statusFilter === 'active' ? 'bg-emerald-600 text-white shadow-md' : 'bg-white text-slate-500 border border-slate-200 hover:bg-slate-50'}`}>
              Operativos{" "}
              <span className={`ml-1.5 rounded-full text-[10px] px-2 py-0.5 ${statusFilter === 'active' ? 'bg-white/20 text-white font-bold' : 'bg-emerald-100 text-emerald-800 font-bold'}`}>
                {activeCount}
              </span>
            </button>
            <button onClick={() => setStatusFilter('leasing')} className={`px-4 py-2 text-sm font-bold rounded-xl transition-all ${statusFilter === 'leasing' ? 'bg-emerald-700 text-white shadow-md' : 'bg-white text-slate-500 border border-slate-200 hover:bg-slate-50'}`}>
              🚗 Leasing / Reservados{" "}
              <span className={`ml-1.5 rounded-full text-[10px] px-2 py-0.5 ${statusFilter === 'leasing' ? 'bg-white/20 text-white font-bold' : 'bg-emerald-100 text-emerald-700 font-bold'}`}>
                {leasingCount}
              </span>
            </button>
            <button onClick={() => setStatusFilter('inactive')} className={`px-4 py-2 text-sm font-bold rounded-xl transition-all ${statusFilter === 'inactive' ? 'bg-slate-700 text-white shadow-md' : 'bg-white text-slate-500 border border-slate-200 hover:bg-slate-50'}`}>
              Vendidos / Inactivos{" "}
              <span className={`ml-1.5 rounded-full text-[10px] px-2 py-0.5 ${statusFilter === 'inactive' ? 'bg-white/20 text-white font-bold' : 'bg-slate-200 text-slate-700 font-bold'}`}>
                {inactiveCount}
              </span>
            </button>
            {statusFilter !== 'inactive' && (inspectionRedCount + inspectionYellowCount > 0 || onlyOverdueInspection) && (
              <button
                onClick={() => setOnlyOverdueInspection(prev => !prev)}
                className={`px-3 py-2 text-xs font-bold rounded-xl border transition-all flex items-center gap-2 ${onlyOverdueInspection ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                title="Mostrar solo vehículos con 10 o más días sin inspección"
              >
                Revisiones pendientes:
                <span className="rounded-full px-2 py-0.5 bg-red-100 text-red-700">🔴 {inspectionRedCount}</span>
                <span className="rounded-full px-2 py-0.5 bg-amber-100 text-amber-700">🟡 {inspectionYellowCount}</span>
                {onlyOverdueInspection && <span className="text-[10px] underline">ver todos</span>}
              </button>
            )}
          </div>

          <div className="relative flex items-center gap-2">
            {/* Buscador */}
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                placeholder="Filtrar por placa o conductor..."
                value={plateFilter}
                onChange={(e) => setPlateFilter(e.target.value)}
                className="h-10 pl-9 pr-8 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 shadow-sm w-full md:w-56"
              />
              {plateFilter && (
                <button
                  type="button"
                  onClick={() => setPlateFilter('')}
                  className="absolute right-2.5 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-100"
                  title="Limpiar filtro"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Selector de Columnas */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowColumnSelector((v) => !v)}
                className={`h-10 flex items-center gap-1.5 px-3 rounded-xl border text-sm font-medium shadow-sm transition-all
                  ${showColumnSelector
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                title="Mostrar/ocultar columnas"
                aria-label="Selector de columnas"
              >
                <Settings2 className="w-4 h-4" />
                <span className="hidden sm:inline">Columnas</span>
              </button>

              {showColumnSelector && (
                <>
                  {/* Backdrop para cerrar */}
                  <div className="fixed inset-0 z-30" onClick={() => setShowColumnSelector(false)} />
                  <div className="absolute right-0 top-12 z-40 bg-white border border-slate-200 rounded-xl shadow-xl p-3 min-w-[180px]">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2 px-1">Mostrar columnas</p>
                    {ALL_COLUMNS.map(({ key, label }) => (
                      <label key={key} className="flex items-center gap-2.5 px-1 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={visibleColumns[key]}
                          onChange={(e) => setVisibleColumns((prev) => ({ ...prev, [key]: e.target.checked }))}
                          className="w-3.5 h-3.5 rounded accent-emerald-600"
                        />
                        <span className="text-xs font-medium text-slate-700">{label}</span>
                      </label>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>


        {/* TABLA O MAPA — flex-1 + min-h-0 para ocupar todo el espacio restante */}
        <div className={`flex-1 min-h-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col`}>
          {viewMode === 'map' ? (
            <div className="flex-1 min-h-0">
              <FleetMap />
            </div>
          ) : (
            /* Scrollbar siempre accesible en el viewport */
            <div className="flex-1 min-h-0 overflow-x-auto overflow-y-auto">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-50 text-left uppercase tracking-wider text-slate-500 font-semibold border-b border-slate-200 sticky top-0 z-20">
                <tr>
                  {/* Columna sticky fusionada: Activo (Placa + marca/modelo) */}
                  <th className="sticky left-0 z-20 bg-slate-50 px-4 py-3 border-r border-slate-200 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)] min-w-[170px]">
                    <div onClick={() => requestSort('plate')} className="flex items-center gap-1 cursor-pointer hover:bg-slate-100 p-1 rounded transition-colors w-max">
                      Activo <SortIcon columnKey="plate" />
                    </div>
                  </th>
                  <th className="px-4 py-3 min-w-[160px]">
                    <div onClick={() => requestSort('driver.full_name')} className="flex items-center gap-1 cursor-pointer hover:bg-slate-100 p-1 rounded transition-colors w-max">
                      Conductor <SortIcon columnKey="driver.full_name" />
                    </div>
                  </th>
                  <th className="px-4 py-3 text-center min-w-[110px]">Estado</th>
                  {visibleColumns.soat && (
                    <th className="px-4 py-3 text-center min-w-[100px]">
                      <div onClick={() => requestSort('soat_expires_at')} className="flex items-center justify-center gap-1 cursor-pointer hover:bg-slate-100 p-1 rounded transition-colors mx-auto w-max">
                        SOAT <SortIcon columnKey="soat_expires_at" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.tecno && (
                    <th className="px-4 py-3 text-center min-w-[100px]">
                      <div onClick={() => requestSort('tecno_expires_at')} className="flex items-center justify-center gap-1 cursor-pointer hover:bg-slate-100 p-1 rounded transition-colors mx-auto w-max">
                        Tecno <SortIcon columnKey="tecno_expires_at" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.gps && (
                    <th className="px-4 py-3 text-center min-w-[110px]">
                      <div onClick={() => requestSort('gps_renewal_date')} className="flex items-center justify-center gap-1 cursor-pointer hover:bg-slate-100 p-1 rounded transition-colors mx-auto w-max" title="Fecha renovación GPS (Oráculo)">
                        <Satellite className="w-3 h-3 shrink-0" /> GPS <SortIcon columnKey="gps_renewal_date" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.odometro && (
                    <th className="px-4 py-3 text-center min-w-[100px]">
                      <div onClick={() => requestSort('current_mileage')} className="flex items-center justify-center gap-1 cursor-pointer hover:bg-slate-100 p-1 rounded transition-colors mx-auto w-max">
                        Odómetro <SortIcon columnKey="current_mileage" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.aceite && (
                    <th className="px-4 py-3 text-center min-w-[100px]">
                      <div onClick={() => requestSort('last_oil_change_date')} className="flex items-center justify-center gap-1 cursor-pointer hover:bg-slate-100 p-1 rounded transition-colors mx-auto w-max">
                        Últ. Aceite <SortIcon columnKey="last_oil_change_date" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.revision && (
                    <th className="px-4 py-3 text-center min-w-[110px]">
                      <div onClick={() => requestSort('last_inspection_at')} className="flex items-center justify-center gap-1 cursor-pointer hover:bg-slate-100 p-1 rounded transition-colors mx-auto w-max" title="Última inspección finalizada · amarillo ≥10 días, rojo ≥15 días">
                        Últ. Revisión <SortIcon columnKey="last_inspection_at" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.docs && (
                    <th className="px-4 py-3 min-w-[90px]">
                      <div onClick={() => requestSort('ownership_card_front')} className="flex items-center gap-1 cursor-pointer hover:bg-slate-100 p-1 rounded transition-colors w-max">
                        Docs <SortIcon columnKey="ownership_card_front" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.historial && (
                    <th className="px-4 py-3 text-center min-w-[110px]">Historial</th>
                  )}
                  <th className="px-4 py-3 text-right min-w-[90px]">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={totalColSpan} className="p-10 text-center text-slate-400">Cargando flota...</td></tr>
                ) : sortedItems.length === 0 ? (
                  <tr>
                    <td colSpan={totalColSpan} className="p-10 text-center text-slate-400">
                      {plateFilter ? (
                        <span>
                          No se encontraron vehículos para "<strong>{plateFilter}</strong>".{" "}
                          <button onClick={() => setPlateFilter("")} className="text-emerald-600 font-semibold hover:underline ml-1">
                            Limpiar filtro
                          </button>
                        </span>
                      ) : (
                        "No hay vehículos registrados."
                      )}
                    </td>
                  </tr>
                ) : (
                  sortedItems.map((v) => (
                    <tr key={v.plate} className="group transition-colors hover:bg-slate-50">
                      {/* STICKY: Activo (Placa + marca/modelo/año) */}
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 transition-colors border-r border-slate-100 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.04)] px-4 py-3">
                        <div>
                          <span className="font-mono font-bold text-slate-800 text-[12px] tracking-wide">{v.plate}</span>
                          <div className="text-[10px] text-slate-500 mt-0.5 leading-tight">
                            {v.brand || "Genérico"} {v.line || ""}
                            {v.model_year && <span className="text-slate-400 ml-1">({v.model_year})</span>}
                          </div>
                        </div>
                      </td>
                      {/* CONDUCTOR */}
                      <td className="px-4 py-3">
                        {v.driver ? (
                          <div className="flex items-center gap-1.5">
                            <div className="h-6 w-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-[10px] font-bold shrink-0">
                              {v.driver.full_name.charAt(0)}
                            </div>
                            <button
                              type="button"
                              disabled={loadingDriverId === v.driver.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                openDriverFicha(v.driver!.id);
                              }}
                              className="text-emerald-600 hover:text-emerald-800 hover:underline truncate max-w-[130px] font-medium text-left cursor-pointer disabled:opacity-50"
                              title={`Ver ficha de ${v.driver.full_name}`}
                            >
                              {loadingDriverId === v.driver.id ? "Cargando..." : v.driver.full_name}
                            </button>
                            {v.driver.phone && (
                              <a
                                href={`https://wa.me/${v.driver.phone.replace(/\D/g, '').startsWith('57') ? v.driver.phone.replace(/\D/g, '') : '57' + v.driver.phone.replace(/\D/g, '')}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1 rounded-md text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 transition-colors shrink-0"
                                title={`Contactar a ${v.driver.full_name} por WhatsApp`}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        ) : <span className="text-slate-400 italic text-[11px]">Sin asignar</span>}
                      </td>
                      {/* ESTADO */}
                      <td className="px-4 py-3 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <StatusBadge
                            status={v.status}
                            onClick={v.status === 'leasing' ? () => openLeasingDrawer(v.plate) : undefined}
                          />
                          {v.status === 'leasing' && (() => {
                            const runningContract = v.leasing_contracts?.find((c: any) => c.status === 'active');
                            if (!runningContract) return null;
                            return (
                              <button
                                type="button"
                                onClick={() => setCancelLeasingTarget({ contractId: runningContract.id, plate: v.plate })}
                                className="mt-1 text-[9px] text-red-600 underline hover:text-red-800"
                                title="Cancelar leasing en curso"
                              >
                                Cancelar Leasing
                              </button>
                            );
                          })()}
                          {v.status === 'reserved' && (() => {
                            const pendingContract = v.leasing_contracts?.find((c: any) => c.status === 'pending');
                            if (pendingContract) {
                              return (
                                <div className="mt-1 flex flex-col items-center gap-1">
                                  <Link
                                    to={`/amortization?tab=pending&plate=${v.plate}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20 transition-all hover:scale-105 active:scale-95"
                                    title="Activar contrato de leasing pendiente"
                                  >
                                    <Rocket className="w-3 h-3 shrink-0" />
                                    <span>Activar Leasing</span>
                                  </Link>
                                  <button
                                    onClick={async () => {
                                      if (!window.confirm("¿Seguro que deseas cancelar este contrato pendiente y liberar el vehículo?")) return;
                                      try {
                                        const auth = ensureBasicAuth();
                                        const rs = await fetch(`${API}/leasing/contracts/${pendingContract.id}/cancel-pending`, {
                                          method: 'POST',
                                          headers: { Authorization: auth }
                                        });
                                        if (!rs.ok) throw new Error(await rs.text());
                                        alert("Contrato cancelado y vehículo liberado.");
                                        loadData();
                                      } catch (e: any) {
                                        alert("Error: " + e.message);
                                      }
                                    }}
                                    className="text-[9px] text-red-600 underline hover:text-red-800"
                                  >
                                    Cancelar Contrato
                                  </button>
                                </div>
                              );
                            }
                            return (
                              <span className="mt-1 text-[9px] text-amber-700 font-semibold bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded text-center leading-tight" title="Vehículo reservado sin contrato pendiente">
                                Sin Contrato Pendiente
                              </span>
                            );
                          })()}
                        </div>
                      </td>
                      {/* SOAT */}
                      {visibleColumns.soat && (
                        <td className={`px-4 py-3 text-center font-mono ${dateCellClass(v.soat_expires_at)}`}>
                          {v.soat_url ? (
                            <button
                              type="button"
                              onClick={() => openDocument(v.soat_url!, `SOAT - ${v.plate}`)}
                              className="inline-flex items-center gap-1 hover:underline text-inherit cursor-pointer font-bold transition-all group mx-auto"
                              title="Ver documento SOAT adjunto"
                            >
                              <span>{v.soat_expires_at || "Ver SOAT"}</span>
                              <FileText className="w-3.5 h-3.5 text-blue-600 group-hover:scale-110 transition-transform shrink-0" />
                            </button>
                          ) : (
                            v.soat_expires_at || "—"
                          )}
                        </td>
                      )}
                      {/* TECNO */}
                      {visibleColumns.tecno && (
                        <td className={`px-4 py-3 text-center font-mono ${dateCellClass(v.tecno_expires_at)}`}>{v.tecno_expires_at || "—"}</td>
                      )}
                      {/* GPS — semáforo con impacto operativo diferenciado */}
                      {visibleColumns.gps && (() => {
                        const gps = getGpsStatus(v.gps_renewal_date);
                        return (
                          <td className="px-4 py-3 text-center">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono ${gps.color}`}
                              title={gps.tooltip}
                            >
                              {gps.label}
                            </span>
                            {v.gps_imei && (
                              <div className="text-[9px] text-slate-400 mt-0.5" title={`IMEI: ${v.gps_imei}`}>
                                <Satellite className="w-2.5 h-2.5 inline mr-0.5 text-emerald-500" />
                                ···{v.gps_imei.slice(-4)}
                              </div>
                            )}
                          </td>
                        );
                      })()}
                      {/* ODÓMETRO */}
                      {visibleColumns.odometro && (
                        <td className="px-4 py-3 text-center font-mono text-[11px] font-bold text-slate-700">
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span>{v.current_mileage != null ? `${new Intl.NumberFormat("es-CO").format(v.current_mileage)} km` : "—"}</span>
                            {/* Lectura de km semanal (Issue #87): amarillo > 7 días, rojo > 14 días o nunca */}
                            {v.oil_status && v.oil_status.km_reading_level && (
                              <button
                                type="button"
                                onClick={() => openHistory(v.plate, 'Kilometraje')}
                                title={v.oil_status.last_km_reading_at
                                  ? `Última lectura de km: ${new Date(v.oil_status.last_km_reading_at).toLocaleDateString()} (${fmtKm(v.oil_status.last_km_reading_km || 0)} km). Se pide al menos una por semana.`
                                  : "Sin lecturas de km. Se pide al menos una por semana."}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-bold whitespace-nowrap ${
                                  v.oil_status.km_reading_level === 'red' ? 'bg-red-100 text-red-700'
                                  : v.oil_status.km_reading_level === 'yellow' ? 'bg-amber-100 text-amber-700'
                                  : 'bg-emerald-50 text-emerald-700'}`}
                              >
                                {v.oil_status.km_reading_days == null
                                  ? 'Pedir km'
                                  : v.oil_status.km_reading_days === 0 ? 'Leído hoy' : `Leído hace ${v.oil_status.km_reading_days} d`}
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                      {/* ACEITE */}
                      {visibleColumns.aceite && (
                        <td className="px-4 py-3 text-center">
                          {(() => {
                            const oil = getOilChangeStatus(v.oil_status);
                            return (
                              <div className="inline-flex flex-col items-center gap-0.5" title={oil.tooltip}>
                                <span className={`inline-block px-2 py-0.5 rounded text-[11px] ${oil.color}`}>{oil.label}</span>
                                {oil.sub && v.oil_status?.last_oil_km == null && v.oil_status?.last_oil_change_date ? (
                                  <button
                                    type="button"
                                    onClick={() => setOilKmTarget({ plate: v.plate, date: v.oil_status!.last_oil_change_date! })}
                                    title="Registrar el km de ese cambio de aceite"
                                    className="text-[10px] font-semibold whitespace-nowrap px-1.5 rounded bg-amber-100 text-amber-700 hover:bg-amber-200 underline decoration-dotted"
                                  >
                                    {oil.sub} · registrar
                                  </button>
                                ) : oil.sub && (
                                  <span className="text-[10px] font-semibold whitespace-nowrap text-slate-500">{oil.sub}</span>
                                )}
                                {oil.pct != null && (
                                  <span className="block w-16 h-1 rounded-full bg-slate-200 overflow-hidden">
                                    <span
                                      className={`block h-full ${v.oil_status?.level === 'red' ? 'bg-red-500' : v.oil_status?.level === 'yellow' ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                      style={{ width: `${oil.pct}%` }}
                                    />
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                      )}
                      {/* ÚLTIMA REVISIÓN (semáforo de inspecciones) */}
                      {visibleColumns.revision && (() => {
                        const insp = getInspectionStatus(v.last_inspection_at);
                        return (
                          <td className="px-4 py-3 text-center">
                            <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono whitespace-nowrap ${insp.color}`} title={insp.tooltip}>
                              {insp.label}
                            </span>
                          </td>
                        );
                      })()}
                      {/* DOCS */}
                      {visibleColumns.docs && (
                        <td className="px-4 py-3 text-slate-500 space-y-1">
                          <div className="flex flex-wrap gap-1">
                            {v.ownership_card_front ? (
                              <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-600 text-[10px] border border-emerald-100 font-medium">TP OK</span>
                            ) : (
                              <span className="text-[10px] text-slate-300">Sin TP</span>
                            )}
                            {v.soat_url ? (
                              <button
                                type="button"
                                onClick={() => openDocument(v.soat_url!, `SOAT - ${v.plate}`)}
                                className="inline-block px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 hover:bg-blue-100 text-[10px] border border-blue-200 font-medium transition-colors cursor-pointer"
                                title="Ver SOAT adjunto"
                              >
                                SOAT OK
                              </button>
                            ) : null}
                          </div>
                          {v.status === 'leasing' && v.leasing_contracts && (() => {
                            const activeContract = v.leasing_contracts.find((c: any) => c.status === 'active' && !c.signed_contract_url);
                            if (!activeContract) return null;
                            const hrs = (new Date().getTime() - new Date(activeContract.created_at).getTime()) / (1000 * 60 * 60);
                            const isExpired = hrs > 72;
                            return (
                              <div className="mt-1">
                                <span className={`inline-block px-2 py-0.5 rounded text-[10px] border font-bold ${isExpired ? 'bg-red-100 text-red-700 border-red-200' : 'bg-amber-100 text-amber-700 border-amber-200'}`} title={isExpired ? "¡Alerta Crítica! Han pasado más de 72h sin contrato firmado. Acciones legales bloqueadas." : "Pendiente adjuntar contrato firmado"}>
                                  {isExpired ? 'FALTA FIRMA (>72h)' : 'Contrato Pnd'}
                                </span>
                              </div>
                            );
                          })()}
                        </td>
                      )}
                      {/* HISTORIAL */}
                      {visibleColumns.historial && (
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-2">
                            <div className="flex items-center justify-center gap-1.5 bg-slate-100 rounded-lg p-1">
                              <button
                                onClick={() => openHistory(v.plate, 'Kilometraje')}
                                title="Odómetro / Kilometraje"
                                className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-white rounded shadow-sm hover:shadow transition-all"
                              >
                                <span className="text-sm font-black">KM</span>
                              </button>
                              <button
                                onClick={() => openHistory(v.plate, 'Mantenimiento')}
                                title="Historial de Mantenimientos"
                                className="p-1.5 text-slate-400 hover:text-blue-500 hover:bg-white rounded shadow-sm hover:shadow transition-all"
                              >
                                <Wrench size={14} />
                              </button>
                              <button
                                onClick={() => openHistory(v.plate, 'Cambio de aceite')}
                                title="Historial Cambios de Aceite"
                                className="p-1.5 text-slate-400 hover:text-amber-500 hover:bg-white rounded shadow-sm hover:shadow transition-all"
                              >
                                <Droplets size={14} />
                              </button>
                              <button
                                onClick={() => openHistory(v.plate, 'Hotspots')}
                                title="Top 3 Parqueaderos GPS"
                                className="p-1.5 text-slate-400 hover:text-violet-500 hover:bg-white rounded shadow-sm hover:shadow transition-all"
                              >
                                <MapPin size={14} />
                              </button>
                            </div>
                          </div>
                        </td>
                      )}
                      {/* ACCIÓN */}
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleEdit(v)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-600 hover:bg-slate-100 font-medium text-[11px] whitespace-nowrap"
                        >
                          Ver ficha
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          )}
        </div>
      </div>


      {/* --- MODAL EDICIÓN --- */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-3xl rounded-2xl bg-white p-0 shadow-2xl max-h-[90vh] flex flex-col">

            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50 rounded-t-2xl">
              <div>
                <h2 className="text-xl font-bold text-slate-800">
                  {isCreating ? "Nuevo Vehículo" : <>Editar Vehículo <span className="font-mono text-emerald-600">{editing.plate}</span></>}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {isCreating ? "Ingresa los datos para registrar un activo." : "Actualiza información técnica y operativa."}
                </p>
              </div>
              <button onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-600 text-2xl leading-none">&times;</button>
            </div>

            <div className="p-6 overflow-y-auto">
              <form id="vehicleForm" onSubmit={saveChanges} className="grid grid-cols-1 md:grid-cols-2 gap-6">

                <div className="md:col-span-2 space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600 border-b border-emerald-100 pb-2">Identificación y Documentos</h3>

                  {isCreating && (
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mb-4">
                      <label className="block text-xs font-bold text-slate-900 mb-1">PLACA (Obligatorio)</label>
                      <input
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-lg font-bold font-mono focus:ring-2 focus:ring-emerald-500 outline-none uppercase placeholder:normal-case"
                        placeholder="Ej: ABC123"
                        value={editing.plate}
                        onChange={e => setEditing({ ...editing, plate: e.target.value.toUpperCase().replace(/\s/g, '') })}
                        required
                      />
                      <p className="text-[10px] text-slate-500 mt-1">Debe ser única.</p>
                    </div>
                  )}

                  {/* --- TARJETAS DE PROPIEDAD CON SELECTOR INTELIGENTE --- */}
                  <div className="grid grid-cols-2 gap-4">

                    {/* FRENTE */}
                    <div className="relative group">
                      <p className="text-xs font-bold text-slate-600 mb-2 uppercase">Tarjeta Propiedad (Frente)</p>
                      <div
                        onClick={() => {
                          if (editing.ownership_card_front) {
                            // Si ya hay imagen, abrimos el visor a pantalla completa
                            setViewingImages({ urls: [{ url: editing.ownership_card_front, title: 'Tarjeta Propiedad (Frente)' }], startingIndex: 0 });
                          } else {
                            // Si no hay imagen, abrimos el selector de cámara/archivos
                            setActiveField('ownership_card_front');
                          }
                        }}
                        className={`rounded-xl border ${uploading && activeField === 'ownership_card_front' ? 'border-emerald-500 bg-emerald-50' : 'border-dashed border-slate-300 bg-slate-50/50 hover:bg-slate-100'} p-1 flex flex-col items-center justify-center transition-colors cursor-pointer h-32 overflow-hidden relative`}
                      >
                        {uploading && activeField === 'ownership_card_front' ? (
                          <div className="flex flex-col items-center justify-center text-emerald-600 animate-in fade-in">
                            <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mb-2" />
                            <span className="text-[10px] font-bold tracking-widest uppercase">Subiendo...</span>
                          </div>
                        ) : editing.ownership_card_front ? (
                          <>
                            <img src={editing.ownership_card_front} alt="TP Frente" className="w-full h-full object-cover rounded-lg" />
                            {/* Overlay oscuro on-hover para indicar que se puede hacer clic para ver */}
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center rounded-xl">
                              <span className="text-white text-xs font-bold flex items-center gap-1">
                                <ImageIcon className="w-4 h-4"/> Ver completa
                              </span>
                            </div>
                          </>
                        ) : (
                          <div className="text-center">
                            <UploadCloud className="w-8 h-8 text-slate-300 mx-auto mb-1 group-hover:text-emerald-500 transition-colors" />
                            <span className="text-[10px] text-slate-500 font-bold">Tocar para subir</span>
                          </div>
                        )}
                      </div>

                      {/* Botones de acción (Editar / Eliminar) - Visibles solo si hay imagen y no está subiendo */}
                      {editing.ownership_card_front && !(uploading && activeField === 'ownership_card_front') && (
                        <div className="absolute top-8 right-2 flex flex-col gap-1.5 z-10 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          <button type="button" onClick={(e) => { e.stopPropagation(); setActiveField('ownership_card_front'); }} className="bg-white text-slate-700 rounded-full p-2 shadow-lg hover:bg-slate-50 border border-slate-200" title="Cambiar Foto">
                            <Wrench className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={(e) => { e.stopPropagation(); setEditing({ ...editing, ownership_card_front: null }); }} className="bg-red-500 text-white rounded-full p-2 shadow-lg hover:bg-red-600" title="Eliminar Foto">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* REVERSO */}
                    <div className="relative group">
                      <p className="text-xs font-bold text-slate-600 mb-2 uppercase">Tarjeta Propiedad (Reverso)</p>
                      <div
                        onClick={() => {
                          if (editing.ownership_card_back) {
                            setViewingImages({ urls: [{ url: editing.ownership_card_back, title: 'Tarjeta Propiedad (Reverso)' }], startingIndex: 0 });
                          } else {
                            setActiveField('ownership_card_back');
                          }
                        }}
                        className={`rounded-xl border ${uploading && activeField === 'ownership_card_back' ? 'border-emerald-500 bg-emerald-50' : 'border-dashed border-slate-300 bg-slate-50/50 hover:bg-slate-100'} p-1 flex flex-col items-center justify-center transition-colors cursor-pointer h-32 overflow-hidden relative`}
                      >
                        {uploading && activeField === 'ownership_card_back' ? (
                          <div className="flex flex-col items-center justify-center text-emerald-600 animate-in fade-in">
                            <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mb-2" />
                            <span className="text-[10px] font-bold tracking-widest uppercase">Subiendo...</span>
                          </div>
                        ) : editing.ownership_card_back ? (
                          <>
                            <img src={editing.ownership_card_back} alt="TP Reverso" className="w-full h-full object-cover rounded-lg" />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center rounded-xl">
                              <span className="text-white text-xs font-bold flex items-center gap-1">
                                <ImageIcon className="w-4 h-4"/> Ver completa
                              </span>
                            </div>
                          </>
                        ) : (
                          <div className="text-center">
                            <UploadCloud className="w-8 h-8 text-slate-300 mx-auto mb-1 group-hover:text-emerald-500 transition-colors" />
                            <span className="text-[10px] text-slate-500 font-bold">Tocar para subir</span>
                          </div>
                        )}
                      </div>

                      {/* Botones de acción (Editar / Eliminar) */}
                      {editing.ownership_card_back && !(uploading && activeField === 'ownership_card_back') && (
                        <div className="absolute top-8 right-2 flex flex-col gap-1.5 z-10 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          <button type="button" onClick={(e) => { e.stopPropagation(); setActiveField('ownership_card_back'); }} className="bg-white text-slate-700 rounded-full p-2 shadow-lg hover:bg-slate-50 border border-slate-200" title="Cambiar Foto">
                            <Wrench className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={(e) => { e.stopPropagation(); setEditing({ ...editing, ownership_card_back: null }); }} className="bg-red-500 text-white rounded-full p-2 shadow-lg hover:bg-red-600" title="Eliminar Foto">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  {uploadError && (uploadError.field === 'ownership_card_front' || uploadError.field === 'ownership_card_back') && (
                    <p className="text-xs text-red-600 mt-1 font-medium">❌ {uploadError.message}</p>
                  )}

                  <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-200 bg-slate-50/50 p-3 rounded-lg">
                    <div className="col-span-2">
                      <p className="text-xs font-bold text-slate-500 uppercase">Datos de Inversión (Inicial)</p>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Precio Compra</label>
                      <div className="relative">
                        <span className="absolute left-3 top-2 text-slate-400">$</span>
                        <input
                          type="text"
                          className="w-full pl-6 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                          placeholder="0"
                          value={formatMoneyInput(editing.purchase_price)}
                          onChange={e => setEditing({ ...editing, purchase_price: e.target.value.replace(/\D/g, "") })}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Fecha Compra</label>
                      <input
                        type="date"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                        value={editing.purchase_date}
                        onChange={e => setEditing({ ...editing, purchase_date: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Marca</label>
                      <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="Ej: Kia" value={editing.brand || ""} onChange={e => setEditing({ ...editing, brand: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Línea</label>
                      <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="Ej: Picanto" value={editing.line || ""} onChange={e => setEditing({ ...editing, line: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Modelo (Año)</label>
                      <input type="number" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="2024" value={editing.model_year || ""} onChange={e => setEditing({ ...editing, model_year: Number(e.target.value) })} />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Clave Alarma</label>
                      <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500 outline-none font-mono" placeholder="****" value={editing.alarm_code || ""} onChange={e => setEditing({ ...editing, alarm_code: e.target.value })} />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-blue-700 mb-1">Protrack GPS IMEI (15 dígitos)</label>
                      <input
                        type="text"
                        maxLength={15}
                        className="w-full rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none font-mono tracking-widest text-blue-900"
                        placeholder="Ej: 351000091413001"
                        value={editing.gps_imei || ""}
                        onChange={e => setEditing({ ...editing, gps_imei: e.target.value.replace(/\D/g, '') })}
                      />
                      <p className="text-[10px] text-blue-600 mt-1">Este número permite al sistema leer el kilometraje diario de forma automática.</p>
                    </div>
                  </div>

                  <div className="bg-emerald-50/50 p-4 rounded-xl border border-emerald-100">
                    <label className="block text-xs font-bold text-emerald-800 mb-2">Conductor Asignado</label>
                    <div className="relative">
                      <select className="w-full appearance-none rounded-lg border border-emerald-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 focus:ring-2 focus:ring-emerald-500 outline-none" value={editing.current_driver_id || ""} onChange={e => setEditing({ ...editing, current_driver_id: Number(e.target.value) || null })}>
                        <option value="">-- Vehículo sin asignar --</option>
                        {drivers.filter(d => d.status === 'active' || d.id === editing.current_driver_id).map(d => (<option key={d.id} value={d.id}>{d.full_name}</option>))}
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-emerald-600">▼</div>
                    </div>
                  </div>

                  <div className="bg-slate-50/50 p-4 rounded-xl border border-slate-200">
                    <label className="block text-xs font-bold text-slate-800 mb-2">Estado Operativo</label>
                    <div className="relative">
                      <select className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 focus:ring-2 focus:ring-emerald-500 outline-none" value={editing.status || "active"} onChange={e => setEditing({ ...editing, status: e.target.value as any })}>
                        <option value="active">Activo</option>
                        <option value="maintenance">Mantenimiento</option>
                        <option value="inactive">Inactivo</option>
                        <option value="sold">Vendido</option>
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-500">▼</div>
                    </div>
                  </div>
                </div>

                {/* SECCIÓN 2 y 3 (Legal y Mantenimiento) */}
                <div className="space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-2">Documentación</h3>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Vencimiento SOAT</label>
                    <input type="date" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editing.soat_expires_at || ""} onChange={e => setEditing({ ...editing, soat_expires_at: e.target.value })} />
                  </div>

                  {/* ADJUNTAR SOAT PDF (DIRECTO 1-CLIC) */}
                  <div className="relative">
                    <div className="flex justify-between items-center mb-1">
                      <label className="block text-xs font-bold text-slate-700">Póliza SOAT (PDF)</label>
                      {editing.soat_url && (
                        <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          Adjunto ✓
                        </span>
                      )}
                    </div>

                    {uploading && !activeField ? (
                      <div className="rounded-xl border border-emerald-500 bg-emerald-50 p-4 flex flex-col items-center justify-center text-emerald-600 min-h-[75px]">
                        <div className="w-5 h-5 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mb-1" />
                        <span className="text-[10px] font-bold tracking-wider uppercase">Subiendo PDF...</span>
                      </div>
                    ) : editing.soat_url ? (
                      <div className="w-full flex items-center justify-between p-3 bg-white rounded-xl border border-slate-200 shadow-sm hover:border-slate-300 transition-colors">
                        <a
                          href={editing.soat_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2.5 min-w-0 flex-1 hover:text-emerald-700 transition-colors group"
                        >
                          <div className="p-2 bg-red-50 text-red-600 rounded-lg border border-red-100 group-hover:scale-105 transition-transform shrink-0">
                            <FileText className="w-5 h-5" />
                          </div>
                          <div className="truncate">
                            <p className="text-xs font-bold text-slate-800 group-hover:text-emerald-700 truncate flex items-center gap-1">
                              SOAT Póliza.pdf <ExternalLink className="w-3 h-3 text-slate-400" />
                            </p>
                            <p className="text-[10px] text-emerald-600 font-medium">Click para abrir PDF</p>
                          </div>
                        </a>

                        <div className="flex items-center gap-1.5 shrink-0 ml-2">
                          <button
                            type="button"
                            onClick={() => soatInputRef.current?.click()}
                            className="p-1.5 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors text-xs font-medium flex items-center gap-1"
                            title="Reemplazar PDF"
                          >
                            <UploadCloud className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline text-[11px]">Cambiar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditing({ ...editing, soat_url: null })}
                            className="p-1.5 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors"
                            title="Eliminar PDF"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => soatInputRef.current?.click()}
                        className="w-full rounded-xl border border-dashed border-slate-300 bg-slate-50/70 hover:bg-emerald-50/40 hover:border-emerald-400 p-3.5 flex items-center justify-center gap-2.5 transition-all text-slate-600 hover:text-emerald-700 group cursor-pointer"
                      >
                        <div className="p-2 bg-white rounded-lg border border-slate-200 shadow-2xs group-hover:border-emerald-200 group-hover:text-emerald-600">
                          <FileText className="w-5 h-5 text-red-500" />
                        </div>
                        <div className="text-left">
                          <span className="text-xs font-bold block text-slate-800 group-hover:text-emerald-800">Seleccionar PDF de SOAT</span>
                          <span className="text-[10px] text-slate-400 block">Clic para buscar archivo .pdf</span>
                        </div>
                      </button>
                    )}

                    <input
                      type="file"
                      accept="application/pdf"
                      ref={soatInputRef}
                      className="hidden"
                      onChange={handleSoatFileSelect}
                    />
                    {uploadError?.field === 'soat_url' && (
                      <p className="text-xs text-red-600 mt-1.5 font-medium">❌ {uploadError.message}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Vencimiento Tecno</label>
                    <input type="date" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editing.tecno_expires_at || ""} onChange={e => setEditing({ ...editing, tecno_expires_at: e.target.value })} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Renovación GPS</label>
                    <input type="date" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editing.gps_renewal_date || ""} onChange={e => setEditing({ ...editing, gps_renewal_date: e.target.value })} />
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-2">Mantenimiento</h3>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Cambio Correa</label>
                    <input type="date" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editing.timing_belt_last_date || ""} onChange={e => setEditing({ ...editing, timing_belt_last_date: e.target.value })} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Vencimiento Extintor</label>
                    <input type="date" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editing.extinguisher_expiry || ""} onChange={e => setEditing({ ...editing, extinguisher_expiry: e.target.value })} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Instalación Batería</label>
                    <input type="date" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editing.battery_install_date || ""} onChange={e => setEditing({ ...editing, battery_install_date: e.target.value })} />
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Notas Llantas / Observaciones</label>
                  <textarea className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm h-20 resize-none" placeholder="Estado de las llantas..." value={editing.tires_notes || ""} onChange={e => setEditing({ ...editing, tires_notes: e.target.value })} />
                </div>
              </form>
            </div>

            <div className="p-6 border-t border-slate-100 flex justify-end gap-3 bg-slate-50 rounded-b-2xl">
              <button type="button" onClick={() => setEditing(null)} disabled={isSubmitting} className="px-5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-white transition-all disabled:opacity-50">Cancelar</button>
              <button form="vehicleForm" type="submit" disabled={uploading || isSubmitting} className="px-5 py-2.5 rounded-xl bg-slate-900 text-sm font-bold text-white shadow-lg hover:bg-black transition-all disabled:opacity-70 flex items-center justify-center gap-2">
                {isSubmitting ? (
                   <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> Guardando...</>
                ) : uploading ? "Subiendo..." : (isCreating ? "Registrar Vehículo" : "Guardar Cambios")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- SLIDE-OVER HISTORIAL DE GASTOS --- */}
      {viewingHistory && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          {/* Hacemos click en el fondo para cerrar */}
          <div className="absolute inset-0" onClick={() => setViewingHistory(null)} />

          <div className="w-full max-w-md h-full bg-slate-50 shadow-2xl flex flex-col relative z-60 animate-in slide-in-from-right duration-300">

            {/* HEADER DEL HISTORIAL */}
            <div className="flex items-center justify-between p-6 bg-white border-b border-slate-200">
              <div>
                <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                  {viewingHistory.category === 'Mantenimiento' ? (
                    <><Wrench className="text-blue-500 w-5 h-5" /> Mantenimientos</>
                  ) : viewingHistory.category === 'Cambio de aceite' ? (
                    <><Droplets className="text-amber-500 w-5 h-5" /> Cambios Aceite</>
                  ) : viewingHistory.category === 'Hotspots' ? (
                    <><MapPin className="text-violet-500 w-5 h-5" /> Top Parqueaderos</>
                  ) : (
                    <><span className="text-emerald-500 font-black">KM</span> Odométro</>
                  )}
                </h2>
                <p className="text-xs text-slate-500 mt-1 uppercase tracking-wider font-bold">Vehículo {viewingHistory.plate}</p>
              </div>
              <button onClick={() => setViewingHistory(null)} className="p-2 rounded-full hover:bg-slate-100 text-slate-400 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* CONTENIDO (LISTA O KILOMETRAJE) */}
            <div className="flex-1 overflow-y-auto bg-slate-50">
              {viewingHistory.category === 'Kilometraje' && (
                <div className="p-4 bg-white border-b border-slate-200 sticky top-0 z-10">
                  {/* TABS DE KILOMETRAJE */}
                  <div className="flex gap-2 mb-4 p-1 bg-slate-100 rounded-lg">
                    <button
                      onClick={() => setMileageTab('manual')}
                      className={`flex-1 py-1.5 text-xs font-bold rounded-md transition-colors ${mileageTab === 'manual' ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      Odómetro Manual
                    </button>
                    <button
                      onClick={() => setMileageTab('auto')}
                      className={`flex-1 py-1.5 text-xs font-bold rounded-md transition-colors ${mileageTab === 'auto' ? 'bg-white shadow-sm text-blue-700' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      Distancia Diaria
                    </button>
                  </div>

                  {mileageTab === 'manual' && (
                    <button
                      type="button"
                      onClick={handleRequestEvidence}
                      disabled={requestingEvidence}
                      className="w-full mb-3 flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white font-bold text-xs py-2.5 rounded-lg shadow-sm"
                    >
                      <MessageCircle className="w-4 h-4" />
                      {requestingEvidence ? "Generando link..." : "Pedir km y gasolina al conductor (WhatsApp)"}
                    </button>
                  )}
                  {mileageTab === 'manual' && evidenceMsg && (
                    <div className={`mb-3 px-3 py-2 rounded-lg border text-xs font-medium ${evidenceMsg.type === 'error' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`}>
                      {evidenceMsg.text}
                    </div>
                  )}

                  {mileageTab === 'manual' && (
                    <form onSubmit={handleAddMileage} className="flex gap-2 items-end">
                      <div className="flex-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase mb-1 block">Kilometraje Absoluto</label>
                        <input type="number" required placeholder="Ej. 125000" className="w-full text-sm border-slate-200 rounded-lg py-2 focus:ring-emerald-500"
                          value={newMileage.mileage_km} onChange={e => setNewMileage({ ...newMileage, mileage_km: e.target.value })}
                        />
                      </div>
                      <div className="w-32">
                        <label className="text-[10px] font-bold text-slate-400 uppercase mb-1 block">Fecha</label>
                        <input type="date" required className="w-full text-sm border-slate-200 rounded-lg py-2 focus:ring-emerald-500"
                          value={newMileage.date} onChange={e => setNewMileage({ ...newMileage, date: e.target.value })}
                        />
                      </div>
                      <button type="submit" disabled={savingMileage} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-2.5 px-3 rounded-lg shadow-sm">
                        {savingMileage ? "..." : "+ Add"}
                      </button>
                    </form>
                  )}

                  {mileageTab === 'auto' && (
                    <div className="mt-1 border-t border-slate-100 pt-3">
                      <div className="flex flex-wrap gap-1 mb-3">
                        <button onClick={() => setAutoFilterTab('7d')} className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors ${autoFilterTab === '7d' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>7 Días</button>
                        <button onClick={() => setAutoFilterTab('30d')} className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors ${autoFilterTab === '30d' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>Mes</button>
                        <button onClick={() => setAutoFilterTab('all')} className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors ${autoFilterTab === 'all' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>Total</button>
                        <button onClick={() => setAutoFilterTab('custom')} className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors ${autoFilterTab === 'custom' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>Rango</button>
                      </div>

                      {autoFilterTab === 'custom' && (
                        <div className="flex gap-2 mb-3">
                          <input type="date" className="text-xs p-1.5 border border-slate-200 rounded text-slate-700 focus:ring-blue-500" value={customRange.start} onChange={e => setCustomRange({ ...customRange, start: e.target.value })} />
                          <input type="date" className="text-xs p-1.5 border border-slate-200 rounded text-slate-700 focus:ring-blue-500" value={customRange.end} onChange={e => setCustomRange({ ...customRange, end: e.target.value })} />
                        </div>
                      )}

                      <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 flex justify-between items-center">
                        <span className="text-xs font-bold text-blue-800 uppercase tracking-wide">Total Recorrido</span>
                        <span className="text-lg font-black text-blue-700">{new Intl.NumberFormat("es-CO").format(autoMileageData.totalKm)} <span className="text-[10px]">km</span></span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="p-6">
                {loadingExpenses ? (
                  <div className="flex flex-col items-center justify-center h-full text-slate-400 space-y-3 opacity-60">
                    <div className="w-6 h-6 border-2 border-slate-300 border-t-slate-600 rounded-full animate-spin"></div>
                    <p className="text-sm">Buscando registros...</p>
                  </div>
                ) : viewingHistory.category === 'Kilometraje' ? (
                  // UI KILOMETRAJE DIVIDIDO EN TABS
                  <div className="space-y-3">
                    {mileageTab === 'manual' && evidenceRequests
                      .filter((er: any) => er.status === 'pending')
                      .map((er: any) => {
                        const expired = new Date(er.expires_at).getTime() < Date.now();
                        return (
                          <div key={er.id} className={`flex items-center justify-between p-3 rounded-xl border text-xs ${expired ? 'bg-slate-50 border-slate-200 text-slate-400' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                            <span>
                              <b>{expired ? 'Link vencido' : 'Esperando al conductor'}</b>
                              {er.driver_name ? ` · ${er.driver_name}` : ''} · enviado {new Date(er.created_at).toLocaleDateString()}
                            </span>
                            {!expired && (
                              <button
                                type="button"
                                className="font-bold underline"
                                onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/km/${er.token}`); setEvidenceMsg({ type: "ok", text: "Link copiado al portapapeles" }); }}
                              >
                                Copiar link
                              </button>
                            )}
                          </div>
                        );
                      })}
                    {mileageTab === 'manual' ? (
                      vehicleMileage.filter((log: any) => log.source === 'manual').length === 0 ? (
                        <div className="text-center py-10">
                          <p className="text-slate-400 text-sm">Sin historial manual de kilometraje.</p>
                        </div>
                      ) : (
                        vehicleMileage
                          .filter((log: any) => log.source === 'manual')
                          .map((log: any) => {
                            const ev = evidenceRequests.find((er: any) => er.mileage_log_id === log.id);
                            return (
                            <div key={log.id} className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-200 shadow-sm hover:border-slate-300 transition-colors">
                              <div>
                                <div className="flex items-center gap-2 mb-1">
                                  {ev ? (
                                    <span className="bg-green-100 text-green-700 px-2 py-0.5 rounded text-[10px] font-bold tracking-widest uppercase">Conductor</span>
                                  ) : (
                                    <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded text-[10px] font-bold tracking-widest uppercase">Manual</span>
                                  )}
                                  <span className="text-xs text-slate-500 font-medium">{new Date(log.recorded_at).toLocaleDateString()}</span>
                                  {ev?.fuel_level && (
                                    <span className="bg-amber-50 text-amber-700 px-2 py-0.5 rounded text-[10px] font-bold">⛽ {ev.fuel_level === 'empty' ? 'Vacío' : ev.fuel_level === 'full' ? 'Lleno' : ev.fuel_level}</span>
                                  )}
                                </div>
                                <p className="font-black text-slate-800 text-xl">
                                  {new Intl.NumberFormat("es-CO").format(Number(log.mileage_km))}
                                  <span className="text-xs text-slate-400 font-bold ml-1">km</span>
                                </p>
                                {ev?.driver_name && <p className="text-[11px] text-slate-400">{ev.driver_name}</p>}
                              </div>
                              {ev?.photo_url && (
                                <button
                                  type="button"
                                  onClick={() => openDocument(ev.photo_url, `Tablero ${log.plate} · ${new Date(log.recorded_at).toLocaleDateString()}`)}
                                  className="shrink-0"
                                  title="Ver foto del tablero"
                                >
                                  <img src={ev.photo_url} alt="Evidencia" className="w-14 h-14 object-cover rounded-lg border border-slate-200" />
                                </button>
                              )}
                            </div>
                            );
                          })
                      )
                    ) : (
                      autoMileageData.list.length === 0 ? (
                        <div className="text-center py-10">
                          <p className="text-slate-400 text-sm">Sin historial automático para este período.</p>
                        </div>
                      ) : (
                        autoMileageData.list.map((log: any) => (
                          <div key={log.id} className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-200 shadow-sm hover:border-slate-300 transition-colors">
                            <div>
                              <div className="flex items-center gap-2 mb-1">
                                <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-[10px] font-bold tracking-widest uppercase">GPS</span>
                                <span className="text-xs text-slate-500 font-medium">{new Date(log.recorded_at).toLocaleDateString()}</span>
                              </div>
                              <p className="font-black text-slate-800 text-xl">
                                +{new Intl.NumberFormat("es-CO").format(Number(log.mileage_km))}
                                <span className="text-xs text-slate-400 font-bold ml-1">km</span>
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-[10px] text-blue-500 font-bold uppercase tracking-wider">{log.notes || 'Distancia Diaria'}</p>
                            </div>
                          </div>
                        ))
                      )
                    )}
                  </div>
                ) : (
                  // UI GASTOS (MANTENIMIENTO O ACEITE)
                  <div className="space-y-4">
                    {vehicleExpenses.filter(e => e.category === viewingHistory.category).length === 0 ? (
                      <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
                        <p className="text-sm font-medium text-slate-500">No hay registros de {viewingHistory.category.toLowerCase()}.</p>
                        <p className="text-xs text-slate-400 mt-1">Cuando le asignes gastos a {viewingHistory.plate}, aparecerán aquí.</p>
                      </div>
                    ) : (
                      vehicleExpenses.filter(e => e.category === viewingHistory.category).map(expense => {
                        const share = expense.expense_vehicles?.find((ev: any) => ev.plate === viewingHistory.plate)?.share_amount || 0;
                        const isMaint = viewingHistory.category === 'Mantenimiento';

                        return (
                          <div key={expense.id} className="group relative rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-300 hover:shadow-md transition-all">
                            <div className="flex justify-between items-start mb-2">
                              <span className="inline-block px-2 py-1 bg-slate-100 text-[10px] font-bold text-slate-500 rounded-md tracking-widest">{expense.date}</span>
                              <span className={`text-sm font-bold ${isMaint ? 'text-blue-700' : 'text-amber-700'}`}>
                                ${new Intl.NumberFormat("es-CO").format(Number(share))}
                              </span>
                            </div>
                            <p className="text-sm text-slate-700 font-medium mb-3">{expense.item}</p>

                            <div className="pt-3 border-t border-slate-50 flex justify-end">
                              <button
                                onClick={() => setViewingExpenseDetail(expense)}
                                className={`text-xs font-bold ${isMaint ? 'text-blue-500 hover:text-blue-600' : 'text-amber-500 hover:text-amber-600'} flex items-center gap-1 bg-transparent border-none cursor-pointer`}
                              >
                                Ver detalle completo &rarr;
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Hotspots panel rendered inline when the Hotspots tab is active */}
            {viewingHistory.category === 'Hotspots' && (
              <div className="flex-1 overflow-y-auto p-5">
                <TopDwellLocations
                  plate={viewingHistory.plate}
                  authHeader={ensureBasicAuth()}
                />
              </div>
            )}

          </div>
        </div>
      )}

      {/* --- MODAL DETALLE DE GASTO (Capa superior z-[80]) --- */}
      {viewingExpenseDetail && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button onClick={() => setViewingExpenseDetail(null)} className="absolute top-5 right-5 text-slate-400 hover:text-slate-800 bg-slate-100 rounded-full p-1"><X className="w-5 h-5" /></button>

            <h2 className="text-xl font-bold mb-6 flex items-center gap-2">
              <span className="bg-slate-100 text-slate-600 p-2 rounded-lg"><ImageIcon className="w-5 h-5" /></span>
              Detalle de Gasto #{viewingExpenseDetail.id}
            </h2>

            <div className="space-y-4">
              {/* Campos Básicos */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase ml-1">Fecha</label>
                  <div className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl font-medium text-slate-700">{viewingExpenseDetail.date}</div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase ml-1">Categoría</label>
                  <div className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl font-medium text-slate-700">{viewingExpenseDetail.category || "Otros"}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase ml-1">Item</label>
                  <div className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl font-medium text-slate-700">{viewingExpenseDetail.item}</div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase ml-1">Monto Total</label>
                  <div className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-slate-900">${new Intl.NumberFormat("es-CO").format(Number(viewingExpenseDetail.total_amount))}</div>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 uppercase ml-1">Descripción</label>
                <div className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm min-h-[4rem] text-slate-600">{viewingExpenseDetail.description || <span className="text-slate-400 italic">Sin descripción adicional.</span>}</div>
              </div>

              {/* Sección de Soportes Existententes en Lectura */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 mt-4">
                <h3 className="font-bold text-sm text-slate-700 mb-3">Soportes y Evidencias</h3>

                {(!viewingExpenseDetail.expense_attachments?.length && !viewingExpenseDetail.attachment_url) ? (
                  <p className="text-xs text-slate-400 italic">No se han subido soportes para este gasto.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {/* Legacy support */}
                    {viewingExpenseDetail.attachment_url && !viewingExpenseDetail.expense_attachments?.length && (
                      <button
                        onClick={() => setViewingImages({ urls: [{ url: viewingExpenseDetail.attachment_url, title: 'Evidencia (Legado)' }], startingIndex: 0 })}
                        className="bg-blue-50 text-blue-700 border border-blue-100 text-xs px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-blue-100 transition-all font-medium cursor-pointer"
                      >
                        📷 Ver Foto
                      </button>
                    )}

                    {/* New attachments system */}
                    {viewingExpenseDetail.expense_attachments?.map((a: any, idx: number) => {
                      const allUrls = viewingExpenseDetail.expense_attachments.map((att: any) => ({
                        url: att.url,
                        title: att.kind === 'invoice' ? 'Factura' : 'Foto / Evidencia'
                      }));

                      return (
                        <button
                          key={idx}
                          onClick={() => setViewingImages({ urls: allUrls, startingIndex: idx })}
                          className={`text-xs px-3 py-1.5 rounded-lg border flex items-center gap-1 hover:brightness-95 transition-all font-medium cursor-pointer ${a.kind === "invoice" ? "bg-purple-50 text-purple-700 border-purple-100 hover:bg-purple-100" : "bg-blue-50 text-blue-700 border-blue-100 hover:bg-blue-100"}`}
                        >
                          {a.kind === "evidence" ? "📷 Foto / Evidencia" : "📄 Factura"}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

            </div>
          </div>
        </div>
      )}

      {/* --- SELECTOR (ACTION SHEET / MODAL) --- */}
      {activeField && !showCamera && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-6 pb-10 sm:pb-6 space-y-4 animate-in slide-in-from-bottom sm:slide-in-from-bottom-10 duration-300 shadow-2xl">
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-lg font-bold text-slate-800">Seleccionar Imagen</h3>
              <button onClick={() => setActiveField(null)} className="p-1 bg-slate-100 rounded-full text-slate-500"><X className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <button onClick={startCamera} className="flex flex-col items-center justify-center gap-3 p-6 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-100 transition-colors group">
                <div className="w-12 h-12 bg-white text-emerald-600 rounded-full flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform">
                  <Camera className="w-6 h-6" />
                </div>
                <span className="text-sm font-bold text-emerald-800">Usar Cámara</span>
              </button>

              <button onClick={() => fileInputRef.current?.click()} className="flex flex-col items-center justify-center gap-3 p-6 rounded-2xl bg-blue-50 hover:bg-blue-100 border border-blue-100 transition-colors group">
                <div className="w-12 h-12 bg-white text-blue-600 rounded-full flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform">
                  <ImageIcon className="w-6 h-6" />
                </div>
                <span className="text-sm font-bold text-blue-800">Galería / Archivo</span>
              </button>
            </div>
          </div>
          <div className="absolute inset-0 -z-10" onClick={() => setActiveField(null)} />
        </div>
      )}

      {/* INPUT OCULTO PARA FOTOS DE TARJETA DE PROPIEDAD */}
      <input type="file" accept="image/*" ref={fileInputRef} className="hidden" onChange={handleFileSelect} />

      {/* --- MODAL DE CÁMARA FULLSCREEN (Z-70 para tapar todo) --- */}
      {showCamera && (
        <div className="fixed inset-0 z-[70] bg-black flex flex-col animate-in fade-in duration-300">
          <div className="p-4 flex justify-between items-center bg-black/50 absolute top-0 w-full z-10 backdrop-blur-sm">
            <span className="text-white font-bold text-sm">Tomar Foto</span>
            <button onClick={stopCamera} className="text-white bg-white/20 p-2 rounded-full"><X className="w-6 h-6" /></button>
          </div>
          <div className="flex-1 relative flex items-center justify-center bg-black">
            <video ref={videoRef} autoPlay playsInline className="w-full h-full object-contain" />
            <canvas ref={canvasRef} className="hidden" />
          </div>
          <div className="p-8 bg-black flex justify-center pb-12">
            <button onClick={capturePhoto} className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center bg-white/20 active:bg-white active:scale-95 transition-all">
              <div className="w-16 h-16 bg-white rounded-full" />
            </button>
          </div>
        </div>
      )}

      {/* --- VISOR GLOBAL DE IMÁGENES --- */}
      {viewingImages && (
        <ImageViewer
          images={viewingImages.urls}
          initialIndex={viewingImages.startingIndex}
          onClose={() => setViewingImages(null)}
        />
      )}

      {/* ── Global Mileage Monitor slide-over ── */}
      <GlobalMileageReport
        isOpen={showGlobalMileageReport}
        onClose={() => setShowGlobalMileageReport(false)}
      />

      {/* ── Global Oil Report slide-over (fleet-wide, z-50 same level as other overlays) ── */}
      <GlobalOilReport
        isOpen={showGlobalOilReport}
        onClose={() => setShowGlobalOilReport(false)}
      />

      {/* ── LEASING SCHEDULE DRAWER ── */}
      {leasingDrawer && (
      <div className="fixed inset-0 z-[150] flex" onClick={() => setLeasingDrawer(null)}>
        {/* Backdrop */}
        <div className="flex-1 bg-slate-950/60 backdrop-blur-sm" />

        {/* Panel */}
        <div
          className="w-full max-w-2xl bg-white shadow-2xl flex flex-col h-full overflow-hidden animate-in slide-in-from-right duration-300"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-emerald-700 to-teal-600 px-6 py-5 shrink-0">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-emerald-100 text-xs font-medium uppercase tracking-wider mb-1">Detalle Leasing</p>
                <h2 className="text-white font-black text-2xl">{leasingDrawer.plate}</h2>
              </div>
              <button onClick={() => setLeasingDrawer(null)} className="text-white/70 hover:text-white bg-white/10 rounded-full p-2 transition-colors text-xl leading-none px-3 py-2">✕</button>
            </div>
          </div>

          {/* Summary cards */}
          {leasingSummary && (
            <div className="px-6 py-4 grid grid-cols-2 gap-3 border-b border-slate-100 shrink-0">
              <div className="bg-red-50 rounded-xl p-3 text-center">
                <p className="text-[10px] font-bold text-red-500 uppercase tracking-wider">Saldo Pendiente</p>
                <p className="text-lg font-black text-red-700">{fmtCOP2.format(leasingSummary.pending_balance ?? 0)}</p>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 text-center">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Cuotas</p>
                <p className="text-lg font-black text-slate-900">{leasingSummary.paid_installments}/{leasingSummary.total_installments}</p>
                <p className="text-[9px] text-slate-400">{leasingSummary.pending_installments} pendientes</p>
              </div>
              <div className="bg-emerald-50 rounded-xl p-3 text-center">
                <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Recaudado</p>
                <p className="text-lg font-black text-emerald-700">{fmtCOP2.format(leasingSummary.total_collected ?? 0)}</p>
              </div>
              <div className="bg-amber-50 rounded-xl p-3 text-center">
                <p className="text-[10px] font-bold text-amber-600 uppercase tracking-wider">Fondo Mtto (Disponible)</p>
                <p className="text-lg font-black text-amber-700">
                  {fmtCOP2.format(leasingSummary.maintenance_fund_available ?? leasingSummary.maintenance_fund_accumulated ?? 0)}
                </p>
                <p className="text-[9px] text-amber-600">
                  {fmtCOP2.format(leasingSummary.maintenance_fund_accumulated ?? 0)} rec.
                  {Number(leasingSummary.maintenance_fund_spent) > 0 ? ` · ${fmtCOP2.format(leasingSummary.maintenance_fund_spent)} gast.` : ''}
                </p>
              </div>
              {leasingSummary.estimated_end_date && (
                <div className="col-span-2 bg-blue-50 rounded-xl p-3 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold text-blue-500 uppercase tracking-wider">Fecha Estimada Finalización</p>
                    <p className="text-base font-black text-blue-800">{leasingSummary.estimated_end_date}</p>
                  </div>
                  <span className="text-2xl">🏁</span>
                </div>
              )}
            </div>
          )}

          {/* Pestañas de Navegación del Drawer */}
          <div className="flex border-b border-slate-200 bg-slate-50 px-6 pt-2 shrink-0 gap-2">
            <button
              type="button"
              onClick={() => setLeasingTab('schedule')}
              className={`px-4 py-2 text-xs font-bold border-b-2 transition-all cursor-pointer ${
                leasingTab === 'schedule'
                  ? 'border-emerald-600 text-emerald-800 bg-white rounded-t-lg'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Cronograma de Cuotas ({leasingSchedule.length})
            </button>

            <button
              type="button"
              onClick={() => setLeasingTab('debitNotes')}
              className={`px-4 py-2 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                leasingTab === 'debitNotes'
                  ? 'border-amber-600 text-amber-900 bg-white rounded-t-lg'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>Notas Débito de Mtto</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-black ${
                leasingDebitNotes.length > 0 ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-600'
              }`}>
                {leasingDebitNotes.length}
              </span>
            </button>
          </div>

          {/* Contenido según Pestaña */}
          <div className="flex-1 overflow-y-auto">
            {leasingTab === 'debitNotes' ? (
              <div>
                {leasingDebitNotes.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 text-slate-400 text-sm">
                    <span className="text-3xl mb-2">📑</span>
                    <p className="font-semibold text-slate-600">No hay notas débito registradas</p>
                    <p className="text-xs text-slate-400 mt-1">Cuando se descuente un gasto del fondo, aparecerá aquí.</p>
                  </div>
                ) : (
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                      <tr>
                        <th className="px-4 py-3 text-left font-bold text-slate-600"># Nota</th>
                        <th className="px-4 py-3 text-left font-bold text-slate-600">Fecha</th>
                        <th className="px-4 py-3 text-left font-bold text-slate-600">Gasto / Concepto</th>
                        <th className="px-4 py-3 text-right font-bold text-slate-600">Deducido Fondo</th>
                        <th className="px-4 py-3 text-right font-bold text-slate-600">Excedente</th>
                        <th className="px-4 py-3 text-center font-bold text-slate-600">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {leasingDebitNotes.map((d: any) => (
                        <tr key={d.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3 font-mono font-bold text-slate-800">
                            ND-{String(d.id).padStart(5, '0')}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {d.created_at ? d.created_at.slice(0, 10) : '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-800 font-medium">
                            {d.expenses?.item || d.notes || 'Mantenimiento'}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-emerald-700">
                            {fmtCOP2.format(Number(d.amount_deducted))}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-slate-700">
                            {Number(d.excess_amount) > 0 ? (
                              <span className="text-red-600 font-bold">
                                {fmtCOP2.format(Number(d.excess_amount))} ({d.excess_payment_method === 'advance' ? 'Anticipo' : 'Efectivo'})
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                generateDebitNotePDF({
                                  id: d.id,
                                  contract_id: d.contract_id,
                                  plate: d.plate,
                                  driver_name: leasingSummary?.driver_name,
                                  driver_document: leasingSummary?.driver_document,
                                  driver_phone: leasingSummary?.driver_phone,
                                  date: d.created_at?.slice(0, 10),
                                  created_at: d.created_at,
                                  expense_item: d.expenses?.item,
                                  expense_category: d.expenses?.category,
                                  total_expense_amount: Number(d.total_expense_amount),
                                  amount_deducted: Number(d.amount_deducted),
                                  balance_before: Number(d.balance_before),
                                  balance_after: Number(d.balance_after),
                                  excess_amount: Number(d.excess_amount || 0),
                                  excess_payment_method: d.excess_payment_method,
                                  advance_id: d.advance_id,
                                  notes: d.notes,
                                });
                              }}
                              className="inline-flex items-center gap-1 bg-slate-900 hover:bg-black text-white px-2.5 py-1 rounded-lg text-[10px] font-bold shadow-xs cursor-pointer transition-colors"
                            >
                              <span>PDF</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ) : (
              /* Cronograma de Cuotas */
              <>
                {loadingLeasingSchedule ? (
                  <div className="flex items-center justify-center h-40 text-slate-400">
                    <div className="text-center">
                      <div className="h-8 w-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                      Cargando cronograma...
                    </div>
                  </div>
                ) : leasingSchedule.length === 0 ? (
                  <div className="flex items-center justify-center h-40 text-slate-400 text-sm">
                    No hay cuotas en el cronograma.
                  </div>
                ) : (
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                      <tr>
                        <th className="px-4 py-3 text-left font-bold text-slate-600">#</th>
                        <th className="px-4 py-3 text-left font-bold text-slate-600">Fecha</th>
                        <th className="px-4 py-3 text-right font-bold text-slate-600">Mantenimiento</th>
                        <th className="px-4 py-3 text-right font-bold text-slate-600">Admin</th>
                        <th className="px-4 py-3 text-right font-bold text-slate-600">Interés</th>
                        <th className="px-4 py-3 text-right font-bold text-slate-600">Capital</th>
                        <th className="px-4 py-3 text-center font-bold text-slate-600">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {leasingSchedule.map((row: any) => {
                        const isPaid = row.status === 'paid';
                        const isPartial = row.status === 'partially_paid';
                        return (
                          <tr key={row.id} className={`hover:bg-slate-50 transition-colors ${isPaid ? 'opacity-60' : ''}`}>
                            <td className="px-4 py-2.5 font-mono text-slate-500">{row.installment_no}</td>
                            <td className="px-4 py-2.5 font-medium text-slate-800">{row.due_date}</td>
                            <td className="px-4 py-2.5 text-right">
                              <span className={isPaid ? 'text-emerald-600' : 'text-slate-700'}>
                                {fmtCOP2.format(Number(isPaid || isPartial ? row.maintenance_paid : row.maintenance_expected))}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <span className={isPaid ? 'text-emerald-600' : 'text-slate-700'}>
                                {fmtCOP2.format(Number(isPaid || isPartial ? row.admin_paid : row.admin_expected))}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right text-red-500">
                              {fmtCOP2.format(Number(isPaid || isPartial ? row.interest_paid : row.interest_expected))}
                            </td>
                            <td className="px-4 py-2.5 text-right text-blue-600 font-medium">
                              {fmtCOP2.format(Number(isPaid || isPartial ? row.principal_paid : row.principal_expected))}
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              {isPaid
                                ? <span className="bg-emerald-100 text-emerald-700 text-[10px] font-bold px-2 py-0.5 rounded-full">Pagada ✓</span>
                                : isPartial
                                ? <span className="bg-amber-100 text-amber-700 text-[10px] font-bold px-2 py-0.5 rounded-full">Parcial</span>
                                : <span className="bg-slate-100 text-slate-500 text-[10px] font-bold px-2 py-0.5 rounded-full">Pendiente</span>
                              }
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      )}

      {selectedDriver && (
        <DriverModal
          driver={selectedDriver}
          onClose={() => setSelectedDriver(null)}
          onSaved={(savedDriver) => {
            setDrivers((prev) => prev.map((d) => (d.id === savedDriver.id ? savedDriver : d)));
            setItems((prev) =>
              prev.map((v) =>
                v.current_driver_id === savedDriver.id
                  ? {
                      ...v,
                      driver: {
                        id: savedDriver.id,
                        full_name: savedDriver.full_name,
                        phone: savedDriver.phone,
                      },
                    }
                  : v
              )
            );
          }}
        />
      )}
    </div>
  );
}