# Asistencia vehicular (planes B2C)

- **Estado:** vigente
- **Última revisión:** 2026-12-06 (#111)
- **Código:** `web/src/pages/Assistance.tsx` (página `/assistance`), `web/src/components/AssistanceCheckout.tsx`, `src/routes/assistanceOrders.ts` (pasarela Nequi/Bre-B + comprobante, #103), `web/src/pages/AdminAssistanceOrders.tsx`

## Planes y precios

| Plan | Id | Precio | Equivalente diario |
|---|---|---|---|
| SOS / Asistencia en vía | `sos` | $75.000 / mes | ≈ $2.500 |
| Básico / Preventivo | `basico` | $180.000 / mes | ≈ $6.000 |
| VIP | `vip` | $375.000 / mes | ≈ $12.500 |

El precio autoritativo vive en el backend (`ASSISTANCE_PLANS` en `assistanceOrders.ts`); la página solo lo muestra. Si cambia un precio, cambiarlo en los dos lugares y en esta tabla.

**Los planes son acumulativos** (confirmado por el dueño, 2026-12-06): Básico incluye todo lo del SOS y VIP incluye todo lo del Básico.

- **SOS:** línea de WhatsApp 24/7 atendida por una persona, atención presencial en carretera, paso de corriente, cambio de llanta, apertura de puertas, apoyo en choque o accidente, revisión de multas, gestión de grúa (el cliente paga la distancia).
- **Básico (+):** revisión semanal de multas, recordatorios de SOAT y Tecnomecánica, gestión de reparaciones con red de talleres aliados, 1 lavada sencilla al mes.
- **VIP (+):** **grúa incluida dentro de la ciudad**, 4 lavadas al mes (1 detallada), alineación y balanceo cada 4 meses, revisión de niveles de aceite, de amortiguación y ruidos, calibración de ruedas.

Los repuestos y la mano de obra de reparaciones **no** están incluidos en ningún plan.

## Promesas de servicio (confirmadas por el dueño, 2026-12-06)

- **Tiempo de llegada:** menos de 45 minutos en condiciones normales de tráfico, dentro de la zona de cobertura.
- **Cobertura:** Cali y su área metropolitana: Jamundí, Yumbo, Palmira y Candelaria.
- **Grúa:** incluida dentro de la ciudad solo en VIP. En SOS y Básico AllAtYou la coordina y el cliente paga la distancia.
- **Sin plan (pago por evento):** se atiende a no-clientes varados; se cotiza por WhatsApp caso a caso (no hay tarifa pública).
- **Permanencia:** ninguna; se cancela cuando quiera. No se promete devolución de dinero.

## Reglas de comunicación

- No publicar testimonios que no sean de clientes reales con permiso (riesgo SIC). Mientras no haya, se usa el bloque "Mi compromiso contigo" firmado por el fundador.
- Las cifras de "¿Cuánto te cuesta NO tenerla?" son estimadas y llevan asterisco + disclaimer.
- Flotas ($11.900/día/vehículo) y Plan Socio (50% sobre alquileres) no son planes B2C: van en un bloque aparte al final y se contratan por WhatsApp.

## Preguntas abiertas

- Tarifa de referencia del servicio por evento (hoy: se cotiza).
- Valor por km de la grúa en SOS y Básico.
