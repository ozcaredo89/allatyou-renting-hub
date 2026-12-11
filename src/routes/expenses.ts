// src/routes/expenses.ts
import { Router, Request, Response } from "express";
import { supabase } from "../lib/supabase";
import { advanceRateError } from "../lib/advanceRate";

const PLATE_RE = /^[A-Z]{3}\d{3}$/;
const r = Router();

/** Util: prorrateo exacto en centavos */
function splitEven(totalCents: number, n: number): number[] {
  const base = Math.floor(totalCents / n);
  const rem = totalCents % n;
  return Array.from({ length: n }, (_, i) => base + (i < rem ? 1 : 0));
}

/** Tipo interno para adjuntos ya normalizados */
type NormalizedAttachment = {
  kind: "evidence" | "invoice";
  url: string;
};

/** 
 * NUEVO: Función para comprobar las reglas de auditoría y generar alertas preventivas.
 * No bloquea la creación del gasto, solo genera alarmas silenciosas asíncronamente o aprende ítems nuevos.
 */
async function checkExpenseAuditRules(expenseId: number, item: string, category: string, totalAmount: number, date: string, plates: string[]) {
  try {
    // 1. Traer reglas activas
    const { data: rules } = await supabase.from("expense_audit_rules").select("*").eq("is_active", true);
    if (!rules || !rules.length) return;

    let normItem = item.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

    // 2. Buscar si el texto libre que ingresó el usuario coincide con alguna regla conocida
    const matchedRule = rules.find(r => {
      let rName = r.item_name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (normItem.includes(rName)) return true;
      if (r.keywords && Array.isArray(r.keywords)) {
        return r.keywords.some((kw: string) => normItem.includes(kw));
      }
      return false;
    });

    if (!matchedRule) {
      // LEARNING MECHANISM: Auto-crear la regla para que esté disponible en el autocomplete inmediatamente
      await supabase.from("expense_audit_rules").insert([{
        item_name: item.trim(),
        category: category || "Otros",
        avg_price: totalAmount,
        max_allowed_price: Math.round(totalAmount * 1.25 * 100) / 100, // 25% de holgura por defecto
        expected_frequency_days: 60, // Frecuencia conservadora genérica
        price_tolerance_pct: 0,
        frequency_tolerance_days: 0,
        is_active: true,
        keywords: [normItem.split(" ")[0]?.substring(0, 15) || ""]
      }]);
      return;
    }

    const alertsToInsert: any[] = [];
    const expenseDate = new Date(date);

    for (const plate of plates) {
      // 3. Revisión de Precio: ¿Supera el umbral máximo tolerado (tope + % tolerancia)?
      if (matchedRule.max_allowed_price) {
        const priceTolPct = Math.max(0, Number(matchedRule.price_tolerance_pct || 0));
        const effectiveMaxPrice = Math.round(Number(matchedRule.max_allowed_price) * (1 + priceTolPct / 100) * 100) / 100;
        if (totalAmount > effectiveMaxPrice) {
          alertsToInsert.push({
            expense_id: expenseId,
            vehicle_plate: plate,
            rule_id: matchedRule.id,
            alert_type: "PRICE_HIGH",
            message: priceTolPct > 0
              ? `El gasto de "${item}" ($${totalAmount}) excede el tope permitido ($${matchedRule.max_allowed_price} + ${priceTolPct}% tol. = $${effectiveMaxPrice}).`
              : `El gasto de "${item}" ($${totalAmount}) excede el tope permitido esperado ($${effectiveMaxPrice}).`,
            actual_value: totalAmount,
            expected_value: effectiveMaxPrice
          });
        }
      }

      // 4. Revisión de Frecuencia: ¿Se cambió muy pronto este repuesto (considerando tolerancia en días)?
      if (matchedRule.expected_frequency_days) {
        // Buscar el último gasto en este vehículo que parezca ser el mismo ítem
        const { data: priorExpenses } = await supabase
          .from("expenses")
          .select("date, expense_vehicles!inner(plate)")
          .eq("expense_vehicles.plate", plate)
          .lt("date", date) // Antes de la fecha reportada
          .ilike("item", `%${matchedRule.item_name.substring(0, 5)}%`) // Aproximación básica al texto
          .order("date", { ascending: false })
          .limit(1);

        if (priorExpenses && priorExpenses.length > 0) {
          const lastDate = new Date((priorExpenses as any[])[0].date);
          const diffTime = Math.abs(expenseDate.getTime() - lastDate.getTime());
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          const freqTolDays = Math.max(0, Number(matchedRule.frequency_tolerance_days || 0));
          const minAllowedDays = Math.max(1, matchedRule.expected_frequency_days - freqTolDays);

          if (diffDays < minAllowedDays) {
            alertsToInsert.push({
              expense_id: expenseId,
              vehicle_plate: plate,
              rule_id: matchedRule.id,
              alert_type: "FREQUENCY_HIGH",
              message: freqTolDays > 0
                ? `Recambio sospechosamente prematuro. Se cambió a los ${diffDays} días (esperado: ${matchedRule.expected_frequency_days} días, tolerancia: -${freqTolDays} días → mín. ${minAllowedDays} días).`
                : `Recambio sospechosamente prematuro. Se cambió a los ${diffDays} días, pero lo normal son ${matchedRule.expected_frequency_days} días.`,
              actual_value: diffDays,
              expected_value: minAllowedDays
            });
          }
        }
      }
    }

    if (alertsToInsert.length > 0) {
      await supabase.from("expense_alerts").insert(alertsToInsert);
    }

  } catch (e) {
    console.error("Auditoría Background - Error validando gasto:", e);
  }
}

async function rollbackExpenses(expenseIds: number[]) {
  if (!expenseIds || expenseIds.length === 0) return;
  try {
    await supabase.from("expense_alerts").delete().in("expense_id", expenseIds);
    await supabase.from("expense_audit_log").delete().in("expense_id", expenseIds);
    await supabase.from("expense_attachments").delete().in("expense_id", expenseIds);
    await supabase.from("expense_vehicles").delete().in("expense_id", expenseIds);
    await supabase.from("expenses").delete().in("id", expenseIds);
  } catch (err) {
    console.error("[Expenses] Error rolling back expenses:", err);
  }
}

r.post("/", async (req: Request, res: Response) => {
  let insertedExpenses: any[] | null = null;
  try {
    const {
      date,
      item,
      category = "Otros",
      description,
      total_amount,
      items, // NUEVO: Fase 3, array de {item, category, amount}
      plates,
      attachment_url,     // legacy
      attachments         // nuevo
    } = req.body || {};

    // 1. Validaciones Generales Compartidas
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
      return res.status(400).json({ error: "date must be YYYY-MM-DD" });

    if (!Array.isArray(plates) || plates.length === 0)
      return res.status(400).json({ error: "plates must be non-empty array" });

    const normPlates = Array.from(new Set(plates.map((p: unknown) => String(p || "").toUpperCase().trim())));
    if (normPlates.some((p) => !PLATE_RE.test(p)))
      return res.status(400).json({ error: "all plates must match ABC123 format" });

    const { data: vdata, error: vErr } = await supabase.from("vehicles").select("plate").in("plate", normPlates);
    if (vErr) return res.status(500).json({ error: vErr.message });

    const found = new Set((vdata || []).map((r) => r.plate));
    const missing = normPlates.filter((p) => !found.has(p));
    if (missing.length) return res.status(400).json({ error: "unknown plates", missing });

    let desc: string | null = null;
    if (typeof description === "string" && description.trim()) desc = description.trim();

    // 2. Normalizar Attachments
    const normAttachments: NormalizedAttachment[] = [];
    if (Array.isArray(attachments)) {
      for (const raw of attachments) {
        if (!raw) continue;
        const kind = String(raw.kind || "").toLowerCase();
        const url = String(raw.url || "").trim();
        if (url && (kind === "evidence" || kind === "invoice")) {
          normAttachments.push({ kind: kind as "evidence" | "invoice", url });
        }
      }
    }
    if (!normAttachments.length && typeof attachment_url === "string" && attachment_url.trim()) {
      normAttachments.push({ kind: "evidence", url: attachment_url.trim() });
    }
    const firstAttachmentUrl = normAttachments[0]?.url ?? null;

    // 3. Normalizar Lista de Gastos a Crear
    let expensesList: { item: string; category: string; amount: number }[] = [];

    if (Array.isArray(items) && items.length > 0) {
      for (const i of items) {
        if (typeof i.item === "string" && i.item.trim() && typeof i.amount === "number" && isFinite(i.amount) && i.amount > 0) {
          expensesList.push({ item: i.item.trim(), category: i.category || "Otros", amount: Number(i.amount.toFixed(2)) });
        }
      }
    } else if (typeof item === "string" && item.trim() && typeof total_amount === "number" && isFinite(total_amount) && total_amount > 0) {
      expensesList.push({ item: item.trim(), category: category || "Otros", amount: Number(total_amount.toFixed(2)) });
    }

    if (expensesList.length === 0) {
      return res.status(400).json({ error: "No valid items/amounts provided" });
    }

    // 3.0. Km del odómetro al hacer el cambio de aceite (opcional, Issue #83).
    // Solo aplica a un gasto de UNA placa con algún ítem 'Cambio de aceite'.
    const rawOdo = req.body?.odometer_km;
    let oilOdometerKm: number | null = null;
    if (rawOdo !== undefined && rawOdo !== null && String(rawOdo).trim() !== "") {
      const n = Number(String(rawOdo).replace(/\D/g, ""));
      if (!Number.isFinite(n) || n <= 0) return res.status(400).json({ error: "odometer_km debe ser un número positivo" });
      if (normPlates.length === 1 && expensesList.some((e) => e.category === "Cambio de aceite")) oilOdometerKm = n;
    }

    // El km del cambio de aceite debe ser mayor que la última lectura manual anterior a esa fecha (Issue #85).
    // Si no viene km (p. ej. gastos sincronizados desde el taller) no se exige: se estima con el odómetro.
    if (oilOdometerKm) {
      const { data: prevRows, error: prevErr } = await supabase
        .from("vehicle_mileage_logs")
        .select("mileage_km, recorded_at")
        .eq("plate", normPlates[0])
        .eq("source", "manual")
        .lt("recorded_at", `${date}T17:00:00Z`)
        .order("recorded_at", { ascending: false })
        .limit(1);
      if (prevErr) return res.status(500).json({ error: prevErr.message });
      const prev = prevRows?.[0];
      if (prev && oilOdometerKm <= Number(prev.mileage_km)) {
        return res.status(400).json({
          error: `El kilometraje del cambio de aceite (${oilOdometerKm.toLocaleString("es-CO")} km) debe ser mayor que la última lectura de ${normPlates[0]} (${Number(prev.mileage_km).toLocaleString("es-CO")} km el ${String(prev.recorded_at).slice(0, 10)}).`,
        });
      }
    }

    // 3.1. Pre-validación de leasing y anticipos operativos ANTES de guardar el gasto
    const applyToLeasing = Boolean(req.body?.apply_to_leasing);
    const leasingExcessMethod = req.body?.leasing_excess_method as "cash" | "advance" | "none" | undefined;
    const leasingAdvanceInstallments = Math.max(1, Number(req.body?.leasing_advance_installments) || 10);
    const leasingAdvanceStartDate = String(req.body?.leasing_advance_start_date || date);
    // Tasa y cuota del anticipo por excedente (si no vienen: clientes viejos, 0% repartido exacto)
    const leasingAdvanceRate = Number(req.body?.leasing_advance_rate_percent ?? 0);
    const leasingAdvanceDaily = Math.round(Number(req.body?.leasing_advance_daily_installment) || 0);

    let leasingSummary: any = null;
    let targetPlate: string | null = null;
    let totalExpenseAmount = 0;
    let excess = 0;

    if (applyToLeasing && normPlates.length === 1) {
      targetPlate = normPlates[0] ?? null;
      totalExpenseAmount = expensesList.reduce((sum, e) => sum + e.amount, 0);

      if (targetPlate) {
        const { data: summary } = await supabase
          .from("leasing_contracts_summary_vw")
          .select("*")
          .eq("plate", targetPlate)
          .maybeSingle();

        if (summary) {
          leasingSummary = summary;
          const availableFund = Math.max(0, Number(summary.maintenance_fund_available ?? summary.maintenance_fund_accumulated));
          excess = Math.max(0, totalExpenseAmount - availableFund);

          // Si hay excedente y se eligió abrir anticipo operativo, validar ANTES de escribir en la DB
          if (excess > 0 && leasingExcessMethod === "advance") {
            if (leasingAdvanceDaily > 0) {
              const rateErr = advanceRateError(Math.round(excess), leasingAdvanceDaily, leasingAdvanceInstallments, leasingAdvanceRate);
              if (rateErr) return res.status(400).json({ error: rateErr });
            }

            // Un anticipo activo por conductor (anticipos.md §1); sin conductor, por placa
            const summaryDriverId = summary.driver_id ?? null;
            let advQ = supabase.from("operational_advances").select("id").eq("status", "active").limit(1);
            advQ = summaryDriverId ? advQ.eq("driver_id", summaryDriverId) : advQ.is("driver_id", null).eq("plate", targetPlate);
            const { data: existingAdv } = await advQ;

            const activeAdv = existingAdv?.[0];
            if (activeAdv) {
              return res.status(400).json({
                error: `${summaryDriverId ? "El conductor de la placa" : "La placa"} ${targetPlate} ya tiene un anticipo operativo activo (#${activeAdv.id}). Solo se permite un anticipo activo por conductor. Selecciona 'Pago en Efectivo' para cubrir el excedente de $${Math.round(excess).toLocaleString("es-CO")}.`
              });
            }
          }
        }
      }
    }

    // 4. Batch Insert de la tabla principal `expenses`
    const { data: expRows, error: eErr } = await supabase
      .from("expenses")
      .insert(expensesList.map(e => ({
        date,
        item: e.item,
        category: e.category,
        description: desc,
        total_amount: e.amount,
        attachment_url: firstAttachmentUrl
      })))
      .select();

    if (eErr || !expRows) return res.status(500).json({ error: eErr?.message || "Error inserting expenses" });
    insertedExpenses = expRows;

    // 5. Bulk prepare de relaciones (Vehículos, Adjuntos, Logs)
    const expenseVehiclesRows: any[] = [];
    const expenseAttachmentsRows: any[] = [];
    const expenseAuditLogRows: any[] = [];

    for (let i = 0; i < insertedExpenses.length; i++) {
      const exp = insertedExpenses[i];
      const originalInput = expensesList[i]!;

      // Prorrateo exacto para este gasto específico
      const totalCents = Math.round(originalInput.amount * 100);
      const centsArray = splitEven(totalCents, normPlates.length);
      const shares = centsArray.map((c) => Number((c / 100).toFixed(2)));

      normPlates.forEach((plate, idx) => {
        expenseVehiclesRows.push({ expense_id: exp.id, plate, share_amount: shares[idx] });
      });

      normAttachments.forEach(a => {
        expenseAttachmentsRows.push({ expense_id: exp.id, kind: a.kind, url: a.url });
      });

      expenseAuditLogRows.push({
        expense_id: exp.id,
        action: "created",
        changed_fields: { plates: normPlates, shares, attachments: normAttachments, category: exp.category },
        actor: null
      });

      // 6. TRIGGER background audit evaluation per item
      checkExpenseAuditRules(exp.id, exp.item, exp.category || 'Otros', exp.total_amount, exp.date, normPlates);
    }

    if (expenseVehiclesRows.length > 0) await supabase.from("expense_vehicles").insert(expenseVehiclesRows);
    if (expenseAttachmentsRows.length > 0) await supabase.from("expense_attachments").insert(expenseAttachmentsRows);
    if (expenseAuditLogRows.length > 0) await supabase.from("expense_audit_log").insert(expenseAuditLogRows);

    // 6.1. Lectura del odómetro del cambio de aceite → lectura manual de ese día (mediodía Colombia).
    // Es la que usa lib/oilChange.ts como km del último cambio y sirve de base al odómetro.
    if (oilOdometerKm) {
      const oilExp = insertedExpenses.find((e: any) => e.category === "Cambio de aceite") || insertedExpenses[0];
      const { error: odoErr } = await supabase.from("vehicle_mileage_logs").insert({
        plate: normPlates[0],
        mileage_km: oilOdometerKm,
        recorded_at: `${date}T17:00:00Z`,
        source: "manual",
        notes: `Cambio de aceite (gasto #${oilExp?.id})`,
      });
      if (odoErr) console.error("[Expenses] No se pudo guardar el km del cambio de aceite:", odoErr.message);
    }

    // 7. DESCUENTO DE FONDO DE MANTENIMIENTO LEASING (Si aplica)
    let leasingDebitNote: any = null;

    if (applyToLeasing && targetPlate && leasingSummary && insertedExpenses.length > 0) {
      const primaryExpense = insertedExpenses[0];
      if (primaryExpense) {
        let createdAdvanceId: number | null = null;

        // Si hay excedente y se eligió abrir anticipo operativo
        if (excess > 0 && leasingExcessMethod === "advance") {
          let driverName = "Conductor " + targetPlate;
          if (leasingSummary.driver_id) {
            const { data: drv } = await supabase.from("drivers").select("full_name").eq("id", leasingSummary.driver_id).single();
            if (drv?.full_name) driverName = drv.full_name;
          }

          // Con cuota explícita: N cuotas iguales (incluyen interés). Sin ella: prorrateo exacto del excedente al 0%
          const exactInstallments = leasingAdvanceDaily > 0
            ? Array.from({ length: leasingAdvanceInstallments }, () => leasingAdvanceDaily)
            : splitEven(Math.round(excess), leasingAdvanceInstallments);
          const dailyInst = exactInstallments[0] || Math.round(excess / leasingAdvanceInstallments);

          const { data: advIns, error: advErr } = await supabase
            .from("operational_advances")
            .insert({
              person_name: driverName,
              person_type: "driver",
              driver_id: leasingSummary.driver_id ?? null,
              plate: targetPlate,
              amount: Math.round(excess),
              rate_percent: leasingAdvanceDaily > 0 ? leasingAdvanceRate : 0,
              installments: leasingAdvanceInstallments,
              start_date: leasingAdvanceStartDate,
              status: "active",
              notes: `Excedente de mantenimiento por gasto(s): ${insertedExpenses.map(e => e.item).join(", ")}`,
              daily_installment: dailyInst,
              current_installment: 0
            })
            .select("*")
            .single();

          if (advErr || !advIns) {
            // Revertir el gasto para no dejarlo huérfano/duplicado
            await rollbackExpenses(insertedExpenses.map(e => e.id));
            return res.status(500).json({ error: "Error al crear el anticipo operativo: " + (advErr?.message || "desconocido") });
          }

          createdAdvanceId = advIns.id;

          const advSchedule = exactInstallments.map((instAmount, i) => {
            const installmentNo = i + 1;
            const dueDate = new Date(advIns.start_date);
            dueDate.setDate(dueDate.getDate() + i);

            return {
              advance_id: advIns.id,
              installment_no: installmentNo,
              due_date: dueDate.toISOString().slice(0, 10),
              installment_amount: instAmount,
              interest_amount: 0,
              principal_amount: instAmount,
              status: "pending",
            };
          });

          const { error: schErr } = await supabase.from("operational_advance_schedule").insert(advSchedule);
          if (schErr) {
            // Revertir anticipo y revertir el gasto para no dejar datos inconsistentes
            await supabase.from("operational_advances").delete().eq("id", advIns.id);
            await rollbackExpenses(insertedExpenses.map(e => e.id));
            return res.status(500).json({ error: "Error al generar cronograma del anticipo: " + schErr.message });
          }
        }

        // Crear la Nota Débito atómica vía RPC
        const method = excess > 0 ? (leasingExcessMethod || "cash") : "none";
        const itemsSummary = insertedExpenses.map(e => `${e.item} ($${e.total_amount})`).join(" + ");
        const { data: rpcRes, error: rpcErr } = await supabase.rpc("create_leasing_maintenance_debit", {
          p_contract_id: leasingSummary.contract_id,
          p_expense_id: primaryExpense.id,
          p_plate: targetPlate,
          p_total_expense: totalExpenseAmount,
          p_excess_method: method,
          p_advance_id: createdAdvanceId,
          p_notes: `Gasto: ${itemsSummary}`
        });

        if (rpcErr) {
          console.error("[Expenses] Error creating leasing debit note:", rpcErr.message);
          // Si habíamos creado un anticipo, revertirlo y revertir gasto para no dejar deuda huérfana
          if (createdAdvanceId) {
            await supabase.from("operational_advance_schedule").delete().eq("advance_id", createdAdvanceId);
            await supabase.from("operational_advances").delete().eq("id", createdAdvanceId);
            await rollbackExpenses(insertedExpenses.map(e => e.id));
            return res.status(500).json({
              error: `Error al generar la Nota Débito de leasing (${rpcErr.message}). Se revirtió la operación para evitar inconsistencias.`
            });
          }
          return res.status(207).json({
            expenses: insertedExpenses,
            success: true,
            debit_note: null,
            debit_note_error: `El gasto fue registrado, pero no se pudo generar la Nota Débito: ${rpcErr.message}`
          });
        } else if (rpcRes) {
          leasingDebitNote = rpcRes;
        }
      }
    }

    return res.status(201).json({ expenses: insertedExpenses, success: true, debit_note: leasingDebitNote });
  } catch (err: any) {
    if (insertedExpenses && insertedExpenses.length > 0) {
      await rollbackExpenses(insertedExpenses.map(e => e.id)).catch(() => {});
    }
    return res.status(500).json({ error: err?.message || "internal error" });
  }
});

const MAX_EXPENSES_LIMIT = 2000;

/**
 * Sanitiza texto para su uso seguro dentro de PostgREST .or() con ilike."%...%"
 * 1) Escapar backslashes: \ -> \\
 * 2) Escapar comodines SQL: % y _ -> \% y \_
 * 3) Escapar comillas dobles PostgREST: " -> \" (PostgREST requiere backslash para comillas dentro de strings delimitados por comillas dobles)
 * Probado empíricamente contra Supabase/PostgREST con casos borde (\, \", ,, (), etc.).
 */
function sanitizePostgrestIlike(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/[%_]/g, "\\$&")
    .replace(/"/g, '\\"');
}

// Listar gastos (incluye categoría y búsqueda libre)
r.get("/", async (req: Request, res: Response) => {
  const limit = Math.min(Math.max(parseInt(String(req.query.limit || 50), 10) || 50, 1), MAX_EXPENSES_LIMIT);
  const offset = Math.max(parseInt(String(req.query.offset || 0), 10) || 0, 0);
  const from = String(req.query.from || "");
  const to = String(req.query.to || "");
  const plate = String(req.query.plate || "").toUpperCase().trim();
  const platesRaw = String(req.query.plates || "");
  const platesList = Array.from(
    new Set(
      platesRaw
        .split(",")
        .map((p) => p.toUpperCase().trim())
        .filter((p) => /^[A-Z0-9]{4,10}$/.test(p))
    )
  );
  const search = String(req.query.search || req.query.q || "").trim();

  // NUEVO: Agregamos "category" al select
  const useInnerVehicleJoin = Boolean(plate || platesList.length > 0);
  const selectStr = `
    id, date, item, category, description, total_amount, attachment_url, created_at, updated_at,
    expense_attachments(kind, url),
    ${useInnerVehicleJoin
      ? "expense_vehicles!inner(plate, share_amount)"
      : "expense_vehicles(plate, share_amount)"
    }
  `;

  let q = supabase
    .from("expenses")
    .select(selectStr as any, { count: "exact" })
    .order("date", { ascending: false })
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (from) q = q.gte("date", from);
  if (to) q = q.lte("date", to);

  if (platesList.length > 0) {
    q = q.in("expense_vehicles.plate", platesList);
  } else if (plate) {
    const safePlate = sanitizePostgrestIlike(plate);
    q = q.ilike("expense_vehicles.plate", `%${safePlate}%`);
  }

  if (search) {
    const safeQ = sanitizePostgrestIlike(search);
    q = q.or(`item.ilike."%${safeQ}%",description.ilike."%${safeQ}%"`);
  }

  const { data, error, count } = await q;

  if (error) return res.status(500).json({ error: error.message });

  // Enriquecer de forma segura con notas débito asociadas
  const items = data ?? [];
  const expenseIds = items.map((e: any) => e.id);
  const debitsMap = new Map<number, any>();

  if (expenseIds.length > 0) {
    try {
      const { data: debits } = await supabase
        .from("leasing_maintenance_debits")
        .select("id, expense_id, contract_id, amount_deducted, excess_amount, excess_payment_method, advance_id")
        .in("expense_id", expenseIds);

      if (debits && Array.isArray(debits)) {
        debits.forEach((d: any) => {
          if (d.expense_id) debitsMap.set(d.expense_id, d);
        });
      }
    } catch {
      // Ignorar si la tabla aún no existe o falla la consulta auxiliar
    }
  }

  const enrichedItems = items.map((e: any) => ({
    ...e,
    leasing_debit_note: debitsMap.get(e.id) || null
  }));

  res.json({ items: enrichedItems, total: count ?? 0, limit, offset });
});

r.put("/:id/attachment", async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const { attachment_url } = req.body || {};
  if (!id || typeof attachment_url !== "string")
    return res.status(400).json({ error: "id and attachment_url required" });

  const { data: prev, error: gErr } = await supabase
    .from("expenses")
    .select("attachment_url")
    .eq("id", id)
    .single();
  if (gErr) return res.status(500).json({ error: gErr.message });

  const { data, error } = await supabase
    .from("expenses")
    .update({ attachment_url, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  await supabase.from("expense_audit_log").insert([
    {
      expense_id: id,
      action: "attachment_added",
      changed_fields: {
        attachment_url: {
          old: prev?.attachment_url ?? null,
          new: attachment_url
        }
      },
      actor: null
    }
  ]);

  res.json(data);
});

r.post("/:id/attachments", async (req: Request, res: Response) => {
  const id = Number(req.params.id);

  if (!id || !Number.isFinite(id)) {
    return res.status(400).json({ error: "invalid id" });
  }

  const incoming = Array.isArray(req.body?.attachments) ? req.body.attachments : [];

  if (!incoming.length) {
    return res.status(400).json({ error: "attachments must be non-empty" });
  }

  const normalized: NormalizedAttachment[] = [];
  for (const raw of incoming) {
    if (!raw) continue;
    const kind = String(raw.kind || "").toLowerCase();
    const url = String(raw.url || "").trim();
    if (!url) continue;
    if (kind !== "evidence" && kind !== "invoice") continue;
    normalized.push({ kind, url });
  }

  if (!normalized.length) {
    return res.status(400).json({ error: "valid attachments required" });
  }

  const { data: current, error: curErr } = await supabase
    .from("expense_attachments")
    .select("id")
    .eq("expense_id", id);

  if (curErr) return res.status(500).json({ error: curErr.message });

  const existingCount = (current ?? []).length;

  if (existingCount + normalized.length > 5) {
    return res.status(400).json({
      error: `max 5 attachments allowed (current: ${existingCount}, new: ${normalized.length})`
    });
  }

  const rows = normalized.map(a => ({
    expense_id: id,
    kind: a.kind,
    url: a.url
  }));

  const { data: inserted, error: insErr } = await supabase
    .from("expense_attachments")
    .insert(rows)
    .select();

  if (insErr) return res.status(500).json({ error: insErr.message });

  await supabase.from("expense_audit_log").insert([
    {
      expense_id: id,
      action: "attachments_added",
      changed_fields: { added: normalized.map(a => a.url) },
      actor: null
    }
  ]);

  res.status(201).json({ attachments: inserted });
});

r.put("/:id", async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const { date, item, category, description, total_amount } = req.body; // NUEVO: recibe category

  if (!id) return res.status(400).json({ error: "Invalid ID" });

  try {
    const { data, error } = await supabase
      .from("expenses")
      .update({
        date,
        item,
        category, // NUEVO: actualiza category
        description,
        total_amount
      })
      .eq("id", id)
      .select()
      .single();

    if (error) throw new Error(error.message);

    // NUEVO: Si cambian el monto, item o fecha, re-evaluar auditoría (asíncronamente) considerando las placas asociadas
    const { data: evs } = await supabase.from("expense_vehicles").select("plate").eq("expense_id", id);
    const plates = evs ? evs.map((ev: any) => ev.plate) : [];
    if (plates.length > 0) {
      // Borrar alertas viejas del gasto si lo están editando (para no duplicar)
      await supabase.from("expense_alerts").delete().eq("expense_id", id);
      checkExpenseAuditRules(id, item, category || "Otros", Number(total_amount), date, plates);
    }

    return res.json(data);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default r;