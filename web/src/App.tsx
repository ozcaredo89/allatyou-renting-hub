import { useEffect } from "react";
import { BrowserRouter, Route, Routes, Navigate, useLocation } from "react-router-dom";
import posthog from "posthog-js";

// Layouts
import AdminLayout from "./components/AdminLayout";
import PublicLayout from "./components/PublicLayout";

// Páginas Públicas / Operativas
import Landing from "./pages/Landing";
import Pay from "./pages/Pay";
import Reports from "./pages/Reports";
import Expenses from "./pages/Expenses";
import Assistance from "./pages/Assistance";
import RentYourCar from "./pages/RentYourCar";
import RentCatalog from "./pages/RentCatalog";
import EditDriverApplication from "./pages/EditDriverApplication";

// Páginas Administrativas
import AdminAdvances from "./pages/AdminAdvances";
import AdminDrivers from "./pages/AdminDrivers";
import AdminDeposits from "./pages/AdminDeposits";
import AdminCollections from "./pages/AdminCollections";
import AdminVehicles from "./pages/AdminVehicles";
import AdminProfit from "./pages/AdminProfit";
import AdminAmortization from "./pages/AdminAmortization";
import AdminRecruitment from "./pages/AdminRecruitment";
import RemindersLog from "./pages/RemindersLog";

// Inspecciones
import NewInspection from "./pages/NewInspection";
import AdminInspections from "./pages/AdminInspections";
import PublicInspectionView from "./pages/PublicInspectionView";
import MileageEvidence from "./pages/MileageEvidence";

// Auditorías & Oráculo
import AdminTrips from "./pages/AdminTrips";
import AdminAudits from "./pages/AdminAudits";
import AdminOracle from "./pages/AdminOracle";
import AdminAssistanceOrders from "./pages/AdminAssistanceOrders";

// Rutas Públicas de Cliente / Subasta
import BidTrip from "./pages/BidTrip";

// Ingreso al panel (Issue #49)
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";

function PostHogPageviewTracker() {
  const location = useLocation();
  useEffect(() => {
    posthog.capture("$pageview");
  }, [location]);
  return null;
}

export default function App() {
  const hostname = window.location.hostname;

  // 1. DETECCIÓN DE ENTORNO
  // Si es el subdominio 'web' O estás en tu PC (localhost), mostramos la APP INTERNA.
  const isApp = hostname === "web.allatyou.com" || hostname.includes("localhost");

  return (
    <BrowserRouter>
      <PostHogPageviewTracker />
      <Routes>

        {/* =======================================================
            ESCENARIO 1: APP INTERNA (ERP / Admin)
            Dominio: web.allatyou.com ó localhost:5173
           ======================================================= */}
        {isApp ? (
          <>
            {/* --- A. Rutas Operativas "Sueltas" (Sin Sidebar) --- */}
            <Route element={<PublicLayout />}>
              {/* La home interna redirige a Pagos (Operativo rápido) */}
              <Route path="/" element={<Navigate to="/pay" replace />} />
              <Route path="/pay" element={<Pay />} />
              <Route path="/assistance" element={<Assistance />} />
              
              {/* Catálogo de carros listos (Alquiler & Venta) y subida */}
              <Route path="/rent" element={<RentCatalog />} />
              <Route path="/rent-your-car" element={<RentYourCar />} />
              <Route path="/postulacion/editar/:token" element={<EditDriverApplication />} />

              {/* RUTA DE PRUEBAS LOCALES PARA LA LANDING */}
              <Route path="/landing-test" element={<Landing />} />
              <Route path="/bid/:id" element={<BidTrip />} />
              <Route path="/inspection/:id" element={<PublicInspectionView />} />
              <Route path="/inspection/continue/:token" element={<NewInspection />} />
              <Route path="/inspections/view/:id" element={<PublicInspectionView />} />
            </Route>

            {/* --- Ingreso (sin layout) --- */}
            <Route path="/login" element={<Login />} />
            {/* Evidencia de km/gasolina del conductor (link de WhatsApp, Issue #75) */}
            <Route path="/km/:token" element={<MileageEvidence />} />
            <Route path="/reset-password" element={<ResetPassword />} />

            {/* --- B. Rutas Administrativas (CON Sidebar) --- */}
            {/* Aquí vive toda la gestión. Sin prefijo /admin porque YA estamos en la app admin */}
            <Route element={<AdminLayout />}>

              {/* FINANZAS */}
              <Route path="/expenses" element={<Expenses />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/advances" element={<AdminAdvances />} />
              <Route path="/profit" element={<AdminProfit />} />
              <Route path="/amortization" element={<AdminAmortization />} />
              <Route path="/deposits" element={<AdminDeposits />} />
              <Route path="/collections" element={<AdminCollections />} />

              {/* ACTIVOS */}
              <Route path="/vehicles" element={<AdminVehicles />} />
              <Route path="/drivers" element={<AdminDrivers />} />
              <Route path="/recruitment" element={<AdminRecruitment />} />

              {/* OPERACIONES */}
              <Route path="/reminders-log" element={<RemindersLog />} />
              <Route path="/inspections" element={<AdminInspections />} />
              <Route path="/inspections/new" element={<NewInspection />} />
              <Route path="/marketplace" element={<Navigate to="/recruitment?tab=vehicles" replace />} />
              <Route path="/trips" element={<AdminTrips />} />
              <Route path="/audits" element={<AdminAudits />} />
              <Route path="/assistance-orders" element={<AdminAssistanceOrders />} />

              {/* INTELIGENCIA COMERCIAL (DAAS) */}
              <Route path="/oracle" element={<AdminOracle />} />

              {/* 404 Interno */}
              <Route path="*" element={<div className="p-10 text-center text-slate-500">Página no encontrada en Admin</div>} />
            </Route>
          </>
        ) : (
          /* =======================================================
             ESCENARIO 2: LANDING PAGE (Marketing)
             Dominio: www.allatyou.com
             ======================================================= */
          <Route element={<PublicLayout />}>
            <Route path="/" element={<Landing />} />
            <Route path="/rent-your-car" element={<RentYourCar />} />
            <Route path="/rent" element={<RentCatalog />} />
            <Route path="/postulacion/editar/:token" element={<EditDriverApplication />} />

            {/* Permitimos /pay también en la landing por comodidad de conductores */}
            <Route path="/pay" element={<Pay />} />
            <Route path="/assistance" element={<Assistance />} />
            <Route path="/bid/:id" element={<BidTrip />} />
            <Route path="/inspection/:id" element={<PublicInspectionView />} />
              <Route path="/inspection/continue/:token" element={<NewInspection />} />
            <Route path="/inspections/view/:id" element={<PublicInspectionView />} />
            <Route path="/km/:token" element={<MileageEvidence />} />
            {/* Cualquier otra cosa en la landing va al home */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        )}

      </Routes>
    </BrowserRouter>
  );
}
