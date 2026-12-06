import "dotenv/config";
import "./validateEnv"; // Debe ir antes de los demás imports (Issue #18)
import express, { Request, Response } from "express";
import cors, { CorsOptionsDelegate } from "cors";
import { basicAuth } from "./middleware/basicAuth";
import { ensureMigrationsApplied } from "./lib/migrationGuard";

import advancesRoutes from "./routes/advances";
import companiesRoutes from "./routes/companies";
import authRoutes from "./routes/auth";
import drivers from "./routes/drivers";
import emailTestRouter from "./routes/emailTest";
import whatsappTestRouter from "./routes/whatsappTest";
import expenses from "./routes/expenses";
import investmentsRoutes from "./routes/investments";
import ledgerRoutes from "./routes/ledger";
import metricsRouter from "./routes/metrics";
import noPayRoutes from "./routes/noPay";
import payments from "./routes/payments";
import uploads from "./routes/uploads";
import reports from "./routes/reports";
import profitRoutes from "./routes/profit";
import remindersRoutes from "./routes/reminders";
import vehiclesRoutes from "./routes/vehicles";
import collectionsRoutes from "./routes/collections";
import appUsersRoutes from "./routes/app-users";
import depositsRoutes from "./routes/deposits";
import liquidationsRoutes from "./routes/liquidations";

// --- MÓDULO MARKETING ---
import marketingRoutes from "./routes/marketing";

// --- CHAT CONVERSACIONAL (GEMINI) ---
import chatRoutes from "./routes/chat";

// --- MÓDULO INSPECCIONES ---
import inspectionsRoutes, { publicInspectionsRoutes } from "./routes/inspections";
import mileageEvidenceRoutes, { publicMileageEvidenceRoutes } from "./routes/mileageEvidence";

// --- MÓDULO MARKETPLACE (TURO CRIOLLO) ---
import marketplaceRoutes from "./routes/marketplace";

// --- NUEVO: MÓDULO PROVEEDORES (CUENTAS DE COBRO) ---
import providersRoutes from "./routes/providers";

// --- NUEVO: MÓDULO AUDITORÍA DE GASTOS ---
import auditsRoutes from "./routes/audits";

import oracleRoutes from "./routes/oracle";
import fleetMapRoutes from "./routes/fleetMap";

// --- MÓDULO LEASING / RENT-TO-OWN ---
import leasingRoutes from "./routes/leasing";
import assistanceOrdersRoutes, { publicAssistanceOrdersRoutes } from "./routes/assistanceOrders";

// --- MÓDULO DAEMON PROTRACK KILÓMETROS ---
import { syncProtrackMileage } from "./oraculo/mileage-daemon";
import { syncGpsImeis } from "./oraculo/sync-imei";

// --- MÓDULO DAEMON ORÁCULO DE TELEMETRÍA ---
import { startOracleDaemon } from "./oraculo";

const app = express();

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5175",
  "http://localhost:3000",
  "https://web.allatyou.com",
  ...(process.env.WEB_ORIGIN || "").split(",").map(s => s.trim()).filter(Boolean)
];

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    // Permitir si no hay origen (REST tools) o si está en la lista de permitidos
    if (!origin || allowedOrigins.includes(origin) || origin.endsWith(".vercel.app")) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
  credentials: true,
  optionsSuccessStatus: 200
};

app.use(cors(corsOptions));
app.use(express.json());

/** Logger simple */
app.use((req, _res, next) => {
  console.log(`[REQ] ${req.method} ${req.path} origin=${req.headers.origin ?? "-"}`);
  next();
});

app.get("/", (_req: Request, res: Response) => {
  res.send("AllAtYou Renting API ✅");
});

app.get("/health", (_req: Request, res: Response) => res.json({ ok: true }));

/** Rutas públicas */
// Usuarios personales del panel admin (Issue #49)
app.use("/auth", authRoutes);
app.use("/drivers", drivers);
app.use("/uploads", uploads);
app.use("/payments", payments);
app.use("/internal", emailTestRouter);
app.use("/internal", whatsappTestRouter);
app.use("/investments", investmentsRoutes);
app.use("/metrics", metricsRouter);
app.use("/no-pay", noPayRoutes);
app.use("/reminders", remindersRoutes);

// --- RUTA DE MARKETING (PÚBLICA PARA LA LANDING) ---
app.use("/marketing", marketingRoutes);

// --- RUTA CHAT (PÚBLICA) ---
app.use("/chat", chatRoutes);

// --- RUTA MARKETPLACE (PÚBLICA: CATÁLOGO Y UPLOAD) ---
app.use("/marketplace", marketplaceRoutes);

// --- RUTA PLEDGES (VAKI / CROWDFUNDING) ---
import pledgesRoutes from "./routes/pledges";
app.use("/pledges", pledgesRoutes);

// --- RUTAS BAJO DEMANDA (SUBASTA) ---
import tripsRoutes from "./routes/trips";
app.use("/trips", tripsRoutes);

// --- RECLUTAMIENTO (CONDUCTORES Y VEHÍCULOS) ---
import driverApplicationsRoutes from "./routes/driverApplications";
import vehicleApplicationsRoutes from "./routes/vehicleApplications";
app.use("/driver-applications", driverApplicationsRoutes);
app.use("/vehicle-applications", vehicleApplicationsRoutes);
app.use("/public/inspections", publicInspectionsRoutes);
app.use("/public/mileage-evidence", publicMileageEvidenceRoutes);
app.use("/public/assistance-orders", publicAssistanceOrdersRoutes);

/** Rutas protegidas con Basic Auth (monta el middleware en la misma línea) */
app.use("/companies", basicAuth, companiesRoutes);
app.use("/providers", basicAuth, providersRoutes);
app.use("/reports", basicAuth, profitRoutes);
app.use("/reports", basicAuth, reports);
app.use("/ledger", basicAuth, ledgerRoutes);
app.use("/advances", basicAuth, advancesRoutes);
app.use("/leasing", basicAuth, leasingRoutes);
app.use("/vehicles", basicAuth, vehiclesRoutes);
app.use("/mileage-evidence", basicAuth, mileageEvidenceRoutes);
app.use("/collections", basicAuth, collectionsRoutes);
app.use("/app-users", basicAuth, appUsersRoutes);
app.use("/deposits", basicAuth, depositsRoutes);
app.use("/liquidations", basicAuth, liquidationsRoutes);
app.use("/inspections", basicAuth, inspectionsRoutes);
app.use("/audits", basicAuth, auditsRoutes);
app.use("/oracle", basicAuth, oracleRoutes);
app.use("/fleet-map", basicAuth, fleetMapRoutes);
app.use("/expenses", basicAuth, expenses);
app.use("/assistance-orders", basicAuth, assistanceOrdersRoutes);

const PORT = process.env.PORT || 3000;
// Issue #55: no escuchar (y por tanto fallar el healthcheck de Railway) si faltan migraciones.
ensureMigrationsApplied().then(() => {
  app.listen(PORT, () => {
    console.log(`API up on http://localhost:${PORT}`);

    // Encender el Demonio del Oráculo de Telemetría
    console.log("Iniciando daemon de telemetría (Oráculo)...");
    startOracleDaemon().catch(err => console.error("Fallo al iniciar el Oráculo:", err));

    // Arrancar el Daemon de Kilometraje al inicio (con delay para no bloquear)
    setTimeout(() => {
      // 1. Intentar emparejar nuevos IMEIs con nuevos Vehículos
      syncGpsImeis().catch(err => console.error("Error inicial Sync IMEI:", err));

      // 2. Extraer el kilometraje de los IMEIs emparejados
      setTimeout(() => {
        syncProtrackMileage().catch(err => console.error("Error inicial Daemon Kilometraje:", err));
      }, 30000); // 30s después del emparejamiento

      // Y luego repetir el ciclo cada 12 horas (43200000 ms)
      setInterval(() => {
        syncGpsImeis().catch(err => console.error("Error periódico Sync IMEI:", err));

        setTimeout(() => {
          syncProtrackMileage().catch(err => console.error("Error periódico Daemon Kilometraje:", err));
        }, 30000); // 30s después del emparejamiento cíclico

      }, 43200000);
    }, 10000); // 10 segundos después del inicio
  });
});
