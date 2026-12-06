import { useState, useEffect } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Menu, X, ChevronLeft, ChevronRight, ShieldAlert, ArrowRight, AlertCircle, TrendingDown } from "lucide-react";
import { API_URL, getAuthMode, getSessionUser, loginRedirectUrl, logout, requestWithBasicAuth, type SessionUser } from "../lib/auth";
import { AccountFooter, LegacyBanner, OnboardingWizard } from "./AccountOnboarding";

type AlertPreview = {
  id: string;
  vehicle_plate: string;
  alert_type: "PRICE_HIGH" | "FREQUENCY_HIGH";
  message: string;
  created_at: string;
  expense_audit_rules?: { item_name?: string } | null;
};

const SIDEBAR_STORAGE_KEY = "admin_sidebar_collapsed";

function getInitialCollapsed(): boolean {
  try {
    const stored = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (stored !== null) return stored === "true";
  } catch { /* ignorar */ }
  // Default: colapsado si el viewport es menor a 1440px (laptops/tablets)
  return typeof window !== "undefined" && window.innerWidth < 1440;
}

export default function AdminLayout() {
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(getInitialCollapsed);
  const location = useLocation();
  const navigate = useNavigate();

  // Alertas de monitoreo de gastos (badge en sidebar + aviso accionable al iniciar sesión)
  const [activeAlertsCount, setActiveAlertsCount] = useState<number>(0);
  const [loginAlertsModal, setLoginAlertsModal] = useState<{ count: number; latest: AlertPreview[] } | null>(null);

  // Usuarios personales (Issue #49): modo de acceso actual y asistente guiado
  const [authMode, setAuthMode] = useState(getAuthMode);
  const [user, setUser] = useState<SessionUser | null>(getSessionUser);
  const [wizard, setWizard] = useState<null | "self" | "invite">(() => {
    if (getAuthMode() === "legacy" && sessionStorage.getItem("aay_onboarding_autoopen")) {
      sessionStorage.removeItem("aay_onboarding_autoopen");
      return "self";
    }
    return null;
  });

  // Consultar resumen de alertas de gastos al cargar/iniciar sesión y al recibir actualizaciones
  useEffect(() => {
    if (!authMode) return;
    let cancelled = false;

    const loadAlertsSummary = async () => {
      try {
        const res = await requestWithBasicAuth(`${API_URL}/audits/alerts/summary`);
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const count = Number(data?.active_alerts_count || 0);
        setActiveAlertsCount(count);

        let shouldPrompt = false;
        try {
          shouldPrompt = sessionStorage.getItem("aay_alerts_prompt_pending") === "1";
          if (shouldPrompt) sessionStorage.removeItem("aay_alerts_prompt_pending");
        } catch {}

        if (shouldPrompt && count > 0 && location.pathname !== "/audits") {
          setLoginAlertsModal({
            count,
            latest: Array.isArray(data?.latest_alerts) ? data.latest_alerts : []
          });
        }
      } catch {
        // Silencioso: no bloquear el layout si falla el resumen
      }
    };

    loadAlertsSummary();
    const onUpdated = () => { loadAlertsSummary(); };
    window.addEventListener("aay:alerts-updated", onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("aay:alerts-updated", onUpdated);
    };
  }, [authMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cerrar el menú automáticamente cuando cambiamos de página (UX móvil)
  useEffect(() => {
    setSidebarOpen(false);
  }, [location]);

  // Persistir preferencia de colapso en localStorage
  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(isCollapsed));
    } catch { /* ignorar */ }
  }, [isCollapsed]);

  // Atajo Ctrl+B / Cmd+B (desktop) y Escape para cerrar el drawer móvil
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isSidebarOpen) {
        setSidebarOpen(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        const target = e.target as HTMLElement;
        if (
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target instanceof HTMLSelectElement ||
          target.isContentEditable
        ) return;
        e.preventDefault();
        setIsCollapsed((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSidebarOpen]);

  const handleLogout = async () => {
    if (confirm("¿Cerrar sesión del panel administrativo?")) {
      await logout();
      window.location.href = "/login";
    }
  };

  // Estilos para los items del menú (en móvil siempre expandido; el colapso aplica solo en md+)
  const navItemClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 py-2.5 px-4 text-sm font-medium transition-colors rounded-xl
    ${isCollapsed ? "md:justify-center md:px-2" : ""}
    ${isActive
      ? "bg-emerald-600 text-white shadow-lg shadow-emerald-900/20"
      : "text-slate-400 hover:bg-slate-800 hover:text-white"
    }`;

  // Componente NavItem con aria-label y tooltip en modo colapsado
  const NavItem = ({
    to, icon, label, end, badge,
  }: { to: string; icon: string; label: string; end?: boolean; badge?: number }) => (
    <NavLink
      to={to}
      end={end}
      aria-label={label}
      title={label}
      className={navItemClass}
    >
      <span className="text-base shrink-0 relative" aria-hidden="true">
        {icon}
        {badge && badge > 0 && isCollapsed ? (
          <span className="hidden md:block absolute -top-1 -right-1 w-2 h-2 bg-red-500 rounded-full" />
        ) : null}
      </span>
      <span className={`truncate leading-tight flex-1 ${isCollapsed ? "md:hidden" : ""}`}>{label}</span>
      {badge && badge > 0 ? (
        <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-full bg-red-500 text-white shrink-0 ${isCollapsed ? "md:hidden" : ""}`}>
          {badge > 99 ? "99+" : badge}
        </span>
      ) : null}
    </NavLink>
  );

  const SectionLabel = ({ text, colorClass = "text-slate-500" }: { text: string; colorClass?: string }) => (
    <>
      {isCollapsed && <div className="hidden md:block mx-2 my-2 border-t border-slate-700/40" />}
      <p className={`px-4 text-[10px] font-bold ${colorClass} uppercase tracking-wider mb-1.5 ${isCollapsed ? "md:hidden" : ""}`}>
        {text}
      </p>
    </>
  );

  if (!authMode) return <Navigate to={loginRedirectUrl()} replace />;

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      {wizard && (
        <OnboardingWizard
          kind={wizard}
          onClose={() => setWizard(null)}
          onSession={(u) => { setUser(u); setAuthMode("session"); }}
        />
      )}

      {/* Modal accionable al iniciar sesión cuando hay alertas pendientes en Monitoreo de Gastos */}
      {loginAlertsModal && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 animate-in zoom-in-95">
            <div className="bg-slate-900 p-6 text-white flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-red-500/20 text-red-400 rounded-2xl shrink-0">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-extrabold tracking-tight">Alertas de Gastos Pendientes</h2>
                    <span className="bg-red-500 text-white text-xs font-black px-2.5 py-0.5 rounded-full">
                      {loginAlertsModal.count} {loginAlertsModal.count === 1 ? "alerta" : "alertas"}
                    </span>
                  </div>
                  <p className="text-slate-300 text-sm mt-1">
                    Se detectaron variaciones de precio o frecuencia inusual que requieren tu revisión.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setLoginAlertsModal(null)}
                className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
                aria-label="Cerrar aviso"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {loginAlertsModal.latest.length > 0 && (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {loginAlertsModal.latest.slice(0, 4).map((a) => (
                    <div key={a.id} className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start gap-3">
                      <div className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${a.alert_type === "PRICE_HIGH" ? "bg-red-100 text-red-600" : "bg-amber-100 text-amber-700"}`}>
                        {a.alert_type === "PRICE_HIGH" ? <TrendingDown className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-800 text-sm font-mono">{a.vehicle_plate}</span>
                          <span className="text-[11px] text-slate-400">{new Date(a.created_at).toLocaleDateString()}</span>
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">{a.message}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  onClick={() => {
                    setLoginAlertsModal(null);
                    navigate("/audits");
                  }}
                  className="flex-1 flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 px-4 rounded-xl transition-colors shadow-sm text-sm"
                >
                  <span>Ir a Monitoreo de Gastos</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setLoginAlertsModal(null)}
                  className="sm:w-auto px-4 py-3 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold text-sm transition-colors"
                >
                  Revisar después
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 1. BACKDROP - Solo visible en móvil cuando el menú está abierto */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* 2. SIDEBAR */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 text-white flex flex-col shrink-0
          transition-all duration-300 ease-in-out shadow-2xl
          md:relative md:shadow-none md:translate-x-0
          ${isSidebarOpen ? "translate-x-0" : "-translate-x-full"}
          ${isCollapsed ? "md:w-[72px]" : "md:w-64"}
        `}
      >
        {/* Cabecera */}
        <div className={`border-b border-slate-800 flex items-center shrink-0 p-4 justify-between
          ${isCollapsed ? "md:p-3 md:justify-center" : ""}`}>
          <div className={`overflow-hidden ${isCollapsed ? "md:hidden" : ""}`}>
            <h2 className="text-xl font-bold tracking-tight text-white leading-tight">
              AllAtYou <span className="text-emerald-500">Admin</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">Panel de Control</p>
          </div>
          <div className="flex items-center gap-1">
            {/* Cerrar — solo móvil */}
            <button
              onClick={() => setSidebarOpen(false)}
              className="md:hidden p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
              aria-label="Cerrar menú de navegación"
            >
              <X className="w-5 h-5" />
            </button>
            {/* Toggle colapsar/expandir — solo desktop */}
            <button
              onClick={() => setIsCollapsed((prev) => !prev)}
              className="hidden md:flex p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
              aria-label={isCollapsed ? "Expandir menú lateral" : "Colapsar menú lateral"}
              title={isCollapsed ? "Expandir (Ctrl+B)" : "Colapsar (Ctrl+B)"}
            >
              {isCollapsed
                ? <ChevronRight className="w-4 h-4" />
                : <ChevronLeft className="w-4 h-4" />
              }
            </button>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto overflow-x-hidden scrollbar-hide">

          {/* OPERACIÓN */}
          <div className="mb-3">
            <SectionLabel text="Operación" />
            <NavItem to="/vehicles" icon="🚗" label="Flota" />
            <NavItem to="/drivers" icon="🧢" label="Conductores" />
            <NavItem to="/recruitment" icon="👥" label="Reclutamiento" />
            <NavItem to="/advances" icon="💸" label="Anticipos" />
            <NavItem to="/collections" icon="📲" label="Gestión Cobros" />
            <NavItem to="/assistance-orders" icon="🛟" label="Pagos Asistencias" />
            <NavItem to="/recruitment?tab=vehicles" icon="🏪" label="Vehículos postulados" />
            <NavItem to="/trips" icon="🚕" label="Rutas" />

            {/* AUDITORÍA */}
            <div className="mt-2 pt-2 border-t border-slate-800/50">
              <SectionLabel text="Auditoría & Control" colorClass="text-emerald-600" />
              <NavItem to="/audits" icon="🛡️" label="Monitoreo Gastos" badge={activeAlertsCount} />
              <NavItem to="/oracle" icon="🔮" label="Oráculo DaaS" />
              <NavItem to="/inspections/new" icon="📷" label="Nueva Inspección" />
              <NavItem to="/inspections" icon="📋" label="Historial Insp." end />
            </div>
          </div>

          {/* FINANCIERO */}
          <div className="mb-3">
            <SectionLabel text="Financiero" />
            <NavItem to="/expenses" icon="🧾" label="Gastos Operativos" />
            <NavItem to="/deposits" icon="💰" label="Depósitos" />
            <NavItem to="/profit" icon="📈" label="Utilidad Mensual" />
            <NavItem to="/amortization" icon="🔢" label="Simulador Amort." />
            <NavItem to="/reports" icon="📑" label="Reportes" />
          </div>

          {/* SISTEMA */}
          <div>
            <SectionLabel text="Sistema" />
            <NavItem to="/reminders-log" icon="🔔" label="Logs Recordatorios" />
          </div>
        </nav>

        {/* Footer */}
        <div className="p-2 border-t border-slate-800 shrink-0">
          <AccountFooter
            user={authMode === "session" ? user : null}
            collapsed={isCollapsed}
            onInvite={() => setWizard("invite")}
            onCreate={() => setWizard("self")}
          />
          <button
            onClick={handleLogout}
            aria-label="Cerrar Sesión"
            title="Cerrar Sesión"
            className={`flex w-full items-center gap-3 py-2.5 px-4 text-sm font-medium text-red-400 hover:bg-red-950/30 hover:text-red-300 rounded-xl transition-colors
              ${isCollapsed ? "md:justify-center md:px-2" : ""}`}
          >
            <span aria-hidden="true">🚪</span>
            <span className={isCollapsed ? "md:hidden" : ""}>Cerrar Sesión</span>
          </button>
        </div>
      </aside>

      {/* 3. CONTENEDOR PRINCIPAL */}
      <div className="flex-1 flex flex-col h-full overflow-hidden w-full min-w-0">
        {authMode === "legacy" && <LegacyBanner onStart={() => setWizard("self")} />}

        {/* HEADER MÓVIL */}
        <header className="md:hidden bg-slate-900 text-white p-4 flex items-center justify-between shadow-md shrink-0">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="p-1 hover:bg-slate-800 rounded-lg"
              aria-label="Abrir menú de navegación"
            >
              <Menu className="w-6 h-6" />
            </button>
            <span className="font-bold text-sm tracking-wide">AllAtYou Admin</span>
          </div>
        </header>

        {/* CONTENIDO DE LA PÁGINA */}
        <main className="flex-1 h-full overflow-y-auto bg-slate-50 scroll-smooth p-0 w-full relative">
          <Outlet />
        </main>
      </div>

    </div>
  );
}