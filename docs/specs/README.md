# Specs de negocio — AllAtYou Renting Hub

Fuente de verdad de las **reglas de negocio** de cada módulo. Las leen tanto personas como agentes de IA antes de tocar código.

## Índice

| Dominio | Archivo | Leer antes de tocar |
|---|---|---|
| Onboarding de Vehículos | [vehiculos-onboarding.md](vehiculos-onboarding.md) | `VehicleApplicationForm.tsx`, `RentYourCar.tsx`, `VehicleModelCombobox.tsx`, `VehicleDateField.tsx`, `routes/vehicleApplications.ts`, `routes/marketplace.ts` |
| Leasing / Rent-to-Own | [leasing.md](leasing.md) | `leasingCascade.ts`, `contractGenerator.ts`, `templates/contrato.html`, `routes/leasing.ts`, `AdminAmortization.tsx`, migraciones `*leasing*` |
| Pagos diarios | [pagos.md](pagos.md) | `/pay` (`web/src/pages/Pay.tsx`, `src/routes/payments.ts`), `/reports` (`web/src/pages/Reports.tsx`, `PaymentApprovalModal.tsx`, `ResolveDaysModal.tsx`, `src/routes/reports.ts`) |
| Anticipos operativos | [anticipos.md](anticipos.md) | `routes/advances.ts`, `operational_advance*` |
| Gastos y fondo de mantenimiento | [gastos-fondo-mantenimiento.md](gastos-fondo-mantenimiento.md) | `routes/expenses.ts`, `Expenses.tsx`, notas débito |
| Flota y Directorio Rápido | [flota-referencia.md](flota-referencia.md) | Mapeo rápido de placas por terminación (ej: "132" = JKR132), modalidad y estado |
| Recordatorios (SOAT, Tecno, Pico y Placa) | [recordatorios.md](recordatorios.md) | `routes/reminders.ts`, `lib/fleetReminders.ts`, `reminders.yml` |
| Utilidades y rentabilidad | [utilidades.md](utilidades.md) | `routes/profit.ts`, `AdminProfit.tsx`, vistas `vehicle_month_*` |
| Conductores | [conductores.md](conductores.md) | `routes/drivers.ts`, directorio de conductores |
| Cobranza (CRM) | [cobranza-collections.md](cobranza-collections.md) | módulo de cobranza |
| Inspecciones | [inspecciones.md](inspecciones.md), [inspecciones-dashboard.md](inspecciones-dashboard.md) | `routes/inspections.ts` |
| Marketplace / captación única de vehículos | [marketplace.md](marketplace.md) | `routes/marketplace.ts`, `routes/vehicleApplications.ts`, `RentCatalog.tsx`, `AdminRecruitment.tsx` |
| Asistencia vehicular (planes B2C) | [asistencias.md](asistencias.md) | `Assistance.tsx`, `AssistanceCheckout.tsx`, `routes/assistanceOrders.ts` |
| Landing | [landing.md](landing.md) | sitio público, `Landing.tsx`, `VehicleApplicationForm.tsx` |
| Arquitectura | [arquitectura.md](arquitectura.md) | visión general de repos y tecnologías |
| Usuarios y autenticación | [usuarios-auth.md](usuarios-auth.md) | `lib/adminAuth.ts`, `middleware/basicAuth.ts`, `routes/auth.ts`, `web/src/lib/auth.ts`, `Login.tsx` |
| Variables de entorno | [variables-entorno.md](variables-entorno.md) | `lib/env.ts`, `web/src/vite-env-required.ts`, cualquier `process.env` / `import.meta.env` nuevo |
| Flujo Git & Tickets | [flujo-git-tickets.md](flujo-git-tickets.md) | Política obligatoria: GitHub Issue -> Rama con #ID -> Commits con #ID |
| Evidencia km y gasolina (WhatsApp) | [kilometraje-evidencia.md](kilometraje-evidencia.md) | `routes/mileageEvidence.ts`, `MileageEvidence.tsx`, `AdminVehicles.tsx` (modal Kilometraje) |
| UX: Modales y Diálogos | [ux-modales-confirmaciones.md](ux-modales-confirmaciones.md) | Estándar de modales, confirmaciones y prohibición de `alert()` / `confirm()` |

> Los specs de conductores, cobranza, inspecciones, marketplace, landing y arquitectura son de feb-2026 y están orientados a lo técnico; revisarlos contra el código antes de confiar en ellos.

## Cómo escribir y mantener un spec

1. **Qué y por qué, no cómo.** Reglas, invariantes, decisiones con fecha y motivo, casos reales. No copiar esquemas ni código (viven en migraciones y en `src/`).
2. **Corto:** 50–150 líneas. Si crece, dividir por subdominio.
3. **Se actualiza en el mismo commit** que cambia la regla. Un cambio de regla sin spec actualizado está incompleto.
4. **Funcionalidad nueva:** primero se escribe/actualiza el spec, luego se implementa y la revisión se hace contra el spec.
5. Lo no decidido va en **"Preguntas abiertas"**; no se inventan reglas.
6. Encabezado: estado, fecha de última revisión, archivos de código principales.
