import { Router, Request, Response } from "express";
import { supabase } from "../lib/supabase";

const r = Router();

// ==========================================
// 1. OBTENER REGLAS
// ==========================================
r.get("/rules", async (req: Request, res: Response) => {
    try {
        const { data, error } = await supabase
            .from("expense_audit_rules")
            .select("*")
            .order("item_name", { ascending: true });

        if (error) throw error;
        return res.json(data || []);
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// ==========================================
// 2. ACTUALIZAR REGLA MANUALMENTE
// ==========================================
r.put("/rules/:id", async (req: Request, res: Response) => {
    const { id } = req.params;
    const {
        item_name,
        category,
        avg_price,
        max_allowed_price,
        expected_frequency_days,
        price_tolerance_pct,
        frequency_tolerance_days,
        is_active,
        keywords
    } = req.body;

    try {
        const updatePayload: Record<string, any> = {
            updated_at: new Date().toISOString()
        };
        if (item_name !== undefined) updatePayload.item_name = item_name;
        if (category !== undefined) updatePayload.category = category;
        if (avg_price !== undefined) updatePayload.avg_price = avg_price;
        if (max_allowed_price !== undefined) updatePayload.max_allowed_price = max_allowed_price;
        if (expected_frequency_days !== undefined) updatePayload.expected_frequency_days = expected_frequency_days;
        if (price_tolerance_pct !== undefined) {
            const parsed = Number(price_tolerance_pct);
            updatePayload.price_tolerance_pct = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
        }
        if (frequency_tolerance_days !== undefined) {
            const parsed = Math.round(Number(frequency_tolerance_days));
            updatePayload.frequency_tolerance_days = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
        }
        if (is_active !== undefined) updatePayload.is_active = is_active;
        if (keywords !== undefined) updatePayload.keywords = keywords;

        const { data, error } = await supabase
            .from("expense_audit_rules")
            .update(updatePayload)
            .eq("id", id)
            .select()
            .single();

        if (error) throw error;
        return res.json(data);
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// Helper compartido para rango de fechas según ?year=YYYY o últimos 12 meses
function getAuditDateBounds(yearQuery: string | null): { fromDate: string; toDate: string | null } {
    if (yearQuery && /^\d{4}$/.test(yearQuery)) {
        return {
            fromDate: `${yearQuery}-01-01`,
            toDate: `${yearQuery}-12-31`
        };
    }
    const oneYearAgo = new Date();
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
    return {
        fromDate: oneYearAgo.toISOString().split("T")[0]!,
        toDate: null
    };
}

// Helper compartido para inicializar los buckets mensuales del histórico de gastos
function buildMonthlyHistoryBuckets(yearQuery: string | null): {
    historyMap: Record<string, { label: string; total: number }>;
    historyKeys: string[];
} {
    const monthNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
    const historyMap: Record<string, { label: string; total: number }> = {};
    const historyKeys: string[] = [];

    if (yearQuery && /^\d{4}$/.test(yearQuery)) {
        // Si es un año específico, mostrar los 12 meses de ese año
        const yr = parseInt(yearQuery, 10);
        for (let m = 0; m < 12; m++) {
            const key = `${yr}-${String(m + 1).padStart(2, '0')}`;
            const label = `${monthNames[m]} ${yr}`;
            historyKeys.push(key);
            historyMap[key] = { label, total: 0 };
        }
    } else {
        // Últimos 12 meses
        for (let i = 11; i >= 0; i--) {
            const d = new Date();
            d.setDate(1); // FIX: prevent month skipping on the 31st
            d.setMonth(d.getMonth() - i);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            const label = `${monthNames[d.getMonth()]} ${d.getFullYear()}`;
            historyKeys.push(key);
            historyMap[key] = { label, total: 0 };
        }
    }

    return { historyMap, historyKeys };
}

// ==========================================
// 3. OBTENER DATOS DEL DASHBOARD DE AUDITORÍA
// ==========================================
r.get("/dashboard", async (req: Request, res: Response) => {
    try {
        const yearQuery = req.query.year ? String(req.query.year).trim() : null;
        const { fromDate, toDate } = getAuditDateBounds(yearQuery);
        const PAGE_SIZE = 1000;

        // A. Paginación en paralelo de gastos para garantizar 100% de registros en una sola ronda
        const fetchExpensesPromise = (async () => {
            let baseQ = supabase
                .from("expenses")
                .select("item, total_amount, category, date, expense_vehicles(plate, share_amount)", { count: "exact" })
                .gte("date", fromDate)
                .order("id", { ascending: true });

            if (toDate) baseQ = baseQ.lte("date", toDate);

            const { data: firstPage, count, error } = await baseQ.range(0, PAGE_SIZE - 1);
            if (error) throw error;

            const all = [...(firstPage || [])];
            const totalCount = count ?? all.length;

            if (totalCount > PAGE_SIZE) {
                const remainingPromises = [];
                for (let from = PAGE_SIZE; from < totalCount; from += PAGE_SIZE) {
                    let q = supabase
                        .from("expenses")
                        .select("item, total_amount, category, date, expense_vehicles(plate, share_amount)")
                        .gte("date", fromDate)
                        .order("id", { ascending: true })
                        .range(from, from + PAGE_SIZE - 1);

                    if (toDate) q = q.lte("date", toDate);
                    remainingPromises.push(q);
                }

                const results = await Promise.all(remainingPromises);
                for (const res of results) {
                    if (res.error) throw res.error;
                    if (res.data) all.push(...res.data);
                }
            }

            return all;
        })();

        // B. Paginación en paralelo de expense_vehicles para análisis de flota
        const fetchEVPromise = (async () => {
            const { data: firstPage, count, error } = await supabase
                .from("expense_vehicles")
                .select("plate, share_amount", { count: "exact" })
                .order("expense_id", { ascending: true })
                .range(0, PAGE_SIZE - 1);

            if (error) throw error;
            const all = [...(firstPage || [])];
            const totalCount = count ?? all.length;

            if (totalCount > PAGE_SIZE) {
                const remainingPromises = [];
                for (let from = PAGE_SIZE; from < totalCount; from += PAGE_SIZE) {
                    remainingPromises.push(
                        supabase
                            .from("expense_vehicles")
                            .select("plate, share_amount")
                            .order("expense_id", { ascending: true })
                            .range(from, from + PAGE_SIZE - 1)
                    );
                }
                const results = await Promise.all(remainingPromises);
                for (const res of results) {
                    if (res.error) throw res.error;
                    if (res.data) all.push(...res.data);
                }
            }

            return all;
        })();

        // C. Alertas activas: traemos las 50 más recientes para agilidad extrema + conteo exacto
        const fetchAlertsPromise = supabase
            .from("expense_alerts")
            .select("*, expense_audit_rules(item_name), expenses(date, total_amount)", { count: "exact" })
            .eq("is_resolved", false)
            .order("created_at", { ascending: false })
            .limit(50);

        // D. Placas registradas en la flota para el filtro del heatmap
        const fetchVehiclesPromise = supabase
            .from("vehicles")
            .select("plate")
            .order("plate", { ascending: true });

        // Disparo concurrente con Promise.all
        const [expenses, evData, alertsRes, vehiclesRes] = await Promise.all([
            fetchExpensesPromise,
            fetchEVPromise,
            fetchAlertsPromise,
            fetchVehiclesPromise
        ]);

        if (alertsRes.error) throw alertsRes.error;
        if (vehiclesRes.error) throw vehiclesRes.error;
        const alerts = alertsRes.data || [];
        const activeAlertsCount = alertsRes.count ?? alerts.length;

        const plateSet = new Set<string>();
        (vehiclesRes.data || []).forEach((v: any) => {
            if (v.plate) plateSet.add(String(v.plate).toUpperCase().trim());
        });
        (evData || []).forEach((ev: any) => {
            if (ev.plate) plateSet.add(String(ev.plate).toUpperCase().trim());
        });
        const availablePlates = Array.from(plateSet).sort();

        // --- A. TOP INSUMOS ---
        const costMap: Record<string, number> = {};
        let totalExpensesSum = 0;

        (expenses || []).forEach(e => {
            const amount = Number(e.total_amount) || 0;
            totalExpensesSum += amount;

            let name = e.item?.toLowerCase() || '';
            let group = "Otros";

            if (name.includes("llanta") || name.includes("caucho")) group = "Llantas";
            else if (name.includes("aceite") || name.includes("lubricante")) group = "Aceite y Lubricantes";
            else if (name.includes("freno") || name.includes("pastilla") || name.includes("bandas")) group = "Frenos";
            else if (name.includes("bateria")) group = "Baterías";
            else if (name.includes("amortiguador") || name.includes("suspension")) group = "Suspensión";
            else if (name.includes("filtro")) group = "Filtros";
            else if (name.includes("gasolina") || name.includes("combustible")) group = "Combustible";
            else if (name.includes("peaje")) group = "Peajes";
            else if (name.includes("lavado")) group = "Lavados";
            else if (e.category) group = `Otros (${e.category})`;

            costMap[group] = (costMap[group] || 0) + amount;
        });

        const topItems = Object.entries(costMap)
            .map(([name, amount]) => ({ name, amount, percentage: Math.round((amount / (totalExpensesSum || 1)) * 100) || 0 }))
            .sort((a, b) => b.amount - a.amount)
            .slice(0, 10);

        // --- B. TOP VEHÍCULOS (COSTO VS FRECUENCIA EN EL PERÍODO) ---
        const vehicleStatsMap: Record<
            string,
            { total_expenses: number; days: Set<string>; records_count: number }
        > = {};

        (expenses || []).forEach((e: any) => {
            const dayKey = e.date ? String(e.date).substring(0, 10) : null;
            const evs = Array.isArray(e.expense_vehicles) ? e.expense_vehicles : [];
            evs.forEach((ev: any) => {
                const plate = ev.plate ? String(ev.plate).toUpperCase().trim() : "";
                if (!plate) return;
                if (!vehicleStatsMap[plate]) {
                    vehicleStatsMap[plate] = { total_expenses: 0, days: new Set<string>(), records_count: 0 };
                }
                vehicleStatsMap[plate].total_expenses += Number(ev.share_amount) || 0;
                vehicleStatsMap[plate].records_count += 1;
                if (dayKey) vehicleStatsMap[plate].days.add(dayKey);
            });
        });

        const vehicleStatsList = Object.entries(vehicleStatsMap).map(([plate, st]) => ({
            plate,
            total_expenses: st.total_expenses,
            days_count: st.days.size,
            records_count: st.records_count
        }));

        const worstVehicles = [...vehicleStatsList]
            .sort((a, b) => b.total_expenses - a.total_expenses)
            .slice(0, 8);

        const mostFrequentVehicles = [...vehicleStatsList]
            .sort(
                (a, b) =>
                    b.days_count - a.days_count ||
                    b.records_count - a.records_count ||
                    b.total_expenses - a.total_expenses
            )
            .slice(0, 8);

        // --- D. HISTÓRICO DE GASTOS (POR MESES DEL PERÍODO) ---
        const { historyMap, historyKeys } = buildMonthlyHistoryBuckets(yearQuery);

        (expenses || []).forEach(e => {
            if (!e.date) return;
            const key = e.date.substring(0, 7); // YYYY-MM
            if (historyMap[key]) {
                historyMap[key].total += (Number(e.total_amount) || 0);
            }
        });

        const expensesHistory = historyKeys.map(key => ({
            month: historyMap[key]!.label,
            total: historyMap[key]!.total
        }));

        // --- E. MAPA DE CALOR DIARIO (HEATMAP TIPO GITHUB) ---
        const dailyExpensesMap: Record<string, { total: number; count: number }> = {};
        (expenses || []).forEach(e => {
            if (!e.date) return;
            const dayKey = e.date.substring(0, 10);
            if (!dailyExpensesMap[dayKey]) {
                dailyExpensesMap[dayKey] = { total: 0, count: 0 };
            }
            dailyExpensesMap[dayKey].total += (Number(e.total_amount) || 0);
            dailyExpensesMap[dayKey].count += 1;
        });

        const dailyExpenses = Object.entries(dailyExpensesMap).map(([date, val]) => ({
            date,
            total: val.total,
            count: val.count
        }));

        return res.json({
            summary: {
                total_expenses_year: totalExpensesSum,
                active_alerts_count: activeAlertsCount
            },
            top_expense_items: topItems,
            worst_roi_vehicles: worstVehicles,
            most_frequent_vehicles: mostFrequentVehicles,
            active_alerts: alerts || [],
            expenses_history: expensesHistory,
            daily_expenses: dailyExpenses,
            available_plates: availablePlates
        });

    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// ==========================================
// 3b. HEATMAP DIARIO FILTRADO POR PLACA(S)
// ==========================================
r.get("/heatmap", async (req: Request, res: Response) => {
    try {
        const yearQuery = req.query.year ? String(req.query.year).trim() : null;
        const platesRaw = req.query.plates ? String(req.query.plates) : "";
        const platesList = Array.from(
            new Set(
                platesRaw
                    .split(",")
                    .map((p) => p.toUpperCase().trim())
                    .filter((p) => /^[A-Z0-9]{4,10}$/.test(p))
            )
        );

        const { fromDate, toDate } = getAuditDateBounds(yearQuery);
        const PAGE_SIZE = 1000;
        const dailyExpensesMap: Record<string, { total: number; count: number }> = {};
        const monthlyBuckets = platesList.length > 0 ? buildMonthlyHistoryBuckets(yearQuery) : null;

        if (platesList.length > 0) {
            let baseQ = supabase
                .from("expenses")
                .select("id, date, expense_vehicles!inner(plate, share_amount)", { count: "exact" })
                .in("expense_vehicles.plate", platesList)
                .gte("date", fromDate)
                .order("id", { ascending: true });

            if (toDate) baseQ = baseQ.lte("date", toDate);

            const { data: firstPage, count, error } = await baseQ.range(0, PAGE_SIZE - 1);
            if (error) throw error;

            const all = [...(firstPage || [])];
            const totalCount = count ?? all.length;

            if (totalCount > PAGE_SIZE) {
                const remainingPromises = [];
                for (let from = PAGE_SIZE; from < totalCount; from += PAGE_SIZE) {
                    let q = supabase
                        .from("expenses")
                        .select("id, date, expense_vehicles!inner(plate, share_amount)")
                        .in("expense_vehicles.plate", platesList)
                        .gte("date", fromDate)
                        .order("id", { ascending: true })
                        .range(from, from + PAGE_SIZE - 1);
                    if (toDate) q = q.lte("date", toDate);
                    remainingPromises.push(q);
                }
                const results = await Promise.all(remainingPromises);
                for (const resPage of results) {
                    if (resPage.error) throw resPage.error;
                    if (resPage.data) all.push(...resPage.data);
                }
            }

            all.forEach((e: any) => {
                if (!e.date) return;
                const dayKey = String(e.date).substring(0, 10);
                const shareSum = (e.expense_vehicles || []).reduce(
                    (acc: number, ev: any) => acc + (Number(ev.share_amount) || 0),
                    0
                );
                if (!dailyExpensesMap[dayKey]) {
                    dailyExpensesMap[dayKey] = { total: 0, count: 0 };
                }
                dailyExpensesMap[dayKey].total += shareSum;
                dailyExpensesMap[dayKey].count += 1;

                const monthKey = String(e.date).substring(0, 7);
                if (monthlyBuckets && monthlyBuckets.historyMap[monthKey]) {
                    monthlyBuckets.historyMap[monthKey].total += shareSum;
                }
            });
        } else {
            let baseQ = supabase
                .from("expenses")
                .select("id, date, total_amount", { count: "exact" })
                .gte("date", fromDate)
                .order("id", { ascending: true });

            if (toDate) baseQ = baseQ.lte("date", toDate);

            const { data: firstPage, count, error } = await baseQ.range(0, PAGE_SIZE - 1);
            if (error) throw error;

            const all = [...(firstPage || [])];
            const totalCount = count ?? all.length;

            if (totalCount > PAGE_SIZE) {
                const remainingPromises = [];
                for (let from = PAGE_SIZE; from < totalCount; from += PAGE_SIZE) {
                    let q = supabase
                        .from("expenses")
                        .select("id, date, total_amount")
                        .gte("date", fromDate)
                        .order("id", { ascending: true })
                        .range(from, from + PAGE_SIZE - 1);
                    if (toDate) q = q.lte("date", toDate);
                    remainingPromises.push(q);
                }
                const results = await Promise.all(remainingPromises);
                for (const resPage of results) {
                    if (resPage.error) throw resPage.error;
                    if (resPage.data) all.push(...resPage.data);
                }
            }

            all.forEach((e: any) => {
                if (!e.date) return;
                const dayKey = String(e.date).substring(0, 10);
                if (!dailyExpensesMap[dayKey]) {
                    dailyExpensesMap[dayKey] = { total: 0, count: 0 };
                }
                dailyExpensesMap[dayKey].total += Number(e.total_amount) || 0;
                dailyExpensesMap[dayKey].count += 1;
            });
        }

        const dailyExpenses = Object.entries(dailyExpensesMap).map(([date, val]) => ({
            date,
            total: val.total,
            count: val.count
        }));

        if (monthlyBuckets) {
            const expensesHistory = monthlyBuckets.historyKeys.map(key => ({
                month: monthlyBuckets.historyMap[key]!.label,
                total: monthlyBuckets.historyMap[key]!.total
            }));
            return res.json({
                daily_expenses: dailyExpenses,
                expenses_history: expensesHistory
            });
        }

        return res.json({ daily_expenses: dailyExpenses });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// ==========================================
// 4. LISTAR / RESUMEN / LIMPIAR / RESOLVER ALERTAS
// ==========================================
r.get("/alerts/summary", async (_req: Request, res: Response) => {
    try {
        const { data, count, error } = await supabase
            .from("expense_alerts")
            .select("id, vehicle_plate, alert_type, message, actual_value, expected_value, created_at, expense_audit_rules(item_name), expenses(date, total_amount)", { count: "exact" })
            .eq("is_resolved", false)
            .order("created_at", { ascending: false })
            .limit(5);

        if (error) throw error;
        return res.json({
            active_alerts_count: count ?? (data?.length || 0),
            latest_alerts: data || []
        });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

r.get("/alerts", async (req: Request, res: Response) => {
    try {
        const status = String(req.query.status || "active").toLowerCase();
        const type = String(req.query.type || "all").toUpperCase();
        const search = String(req.query.search || "").trim();
        const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
        const offset = Math.max(0, Number(req.query.offset) || 0);

        let q = supabase
            .from("expense_alerts")
            .select("*, expense_audit_rules(item_name), expenses(date, total_amount)", { count: "exact" })
            .order("created_at", { ascending: false });

        if (status === "active") {
            q = q.eq("is_resolved", false);
        } else if (status === "resolved") {
            q = q.eq("is_resolved", true);
        }

        if (type === "PRICE_HIGH" || type === "FREQUENCY_HIGH") {
            q = q.eq("alert_type", type);
        }

        if (search) {
            const safeSearch = search.replace(/[,()]/g, " ").trim();
            if (safeSearch) {
                q = q.or(`vehicle_plate.ilike.%${safeSearch}%,message.ilike.%${safeSearch}%`);
            }
        }

        const { data, count, error } = await q.range(offset, offset + limit - 1);
        if (error) throw error;

        return res.json({
            alerts: data || [],
            total: count ?? (data?.length || 0),
            limit,
            offset
        });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

r.post("/alerts/cleanup", async (req: Request, res: Response) => {
    try {
        const days = Math.max(1, Math.min(365, Math.round(Number(req.body?.days) || 30)));
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - days);
        const cutoffIso = cutoff.toISOString();

        const { data, error } = await supabase
            .from("expense_alerts")
            .update({
                is_resolved: true,
                resolved_at: new Date().toISOString(),
                resolution_note: `Limpieza manual: alerta anterior a los últimos ${days} días`
            })
            .eq("is_resolved", false)
            .lt("created_at", cutoffIso)
            .select("id");

        if (error) throw error;
        return res.json({ success: true, resolved_count: (data || []).length });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

r.put("/alerts/:id/resolve", async (req: Request, res: Response) => {
    try {
        let { resolution_note } = req.body;
        
        // Validación de tipo y longitud
        if (resolution_note !== undefined && resolution_note !== null) {
            if (typeof resolution_note !== 'string') {
                return res.status(400).json({ error: "La nota de resolución debe ser texto" });
            }
            resolution_note = resolution_note.trim().substring(0, 500);
        }

        const { data, error } = await supabase
            .from("expense_alerts")
            .update({
                is_resolved: true,
                resolved_at: new Date().toISOString(),
                resolution_note: resolution_note || null
            })
            .eq("id", req.params.id)
            .select()
            .single();

        if (error) throw error;
        return res.json({ success: true, alert: data });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// ==========================================
// 5. ANALIZAR INPUT DE GASTO (ASISTENCIA UI)
// ==========================================
r.post("/analyze-input", async (req: Request, res: Response) => {
    const { item, plates } = req.body;
    if (!item || !plates || !plates.length) return res.json({ suggestion: null });

    try {
        // 1. Buscar regla activa que coincida con el nombre
        const { data: rules } = await supabase.from("expense_audit_rules").select("*").eq("is_active", true);
        if (!rules) return res.json({ suggestion: null });

        let normItem = item.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

        const matchedRule = rules.find(r => {
            let rName = r.item_name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
            if (normItem.includes(rName)) return true;
            if (r.keywords && Array.isArray(r.keywords)) {
                return r.keywords.some((kw: string) => normItem.includes(kw));
            }
            return false;
        });

        if (!matchedRule) return res.json({ suggestion: null });

        // 2. Si hay regla, buscar el último cambio para cada placa para la advertencia de frecuencia
        let lastChanges: Record<string, number> = {}; // plate -> days ago
        let freqWarning = false;

        if (matchedRule.expected_frequency_days) {
            const freqTolDays = Math.max(0, Number(matchedRule.frequency_tolerance_days || 0));
            const minAllowedDays = Math.max(1, matchedRule.expected_frequency_days - freqTolDays);
            for (const plate of plates) {
                // Buscamos manual en DB. Importante: usamos ilike con el item_name base de la regla
                const { data: priorExpenses } = await supabase
                    .from("expenses")
                    .select("date, expense_vehicles!inner(plate)")
                    .eq("expense_vehicles.plate", plate)
                    .ilike("item", `%${matchedRule.item_name}%`)
                    .order("date", { ascending: false })
                    .limit(1);

                if (priorExpenses && priorExpenses.length > 0) {
                    const lastDate = new Date((priorExpenses as any)[0].date);
                    const diffDays = Math.floor((new Date().getTime() - lastDate.getTime()) / (1000 * 3600 * 24));
                    lastChanges[plate] = diffDays;
                    if (diffDays < minAllowedDays) {
                        freqWarning = true;
                    }
                }
            }
        }

        const priceTolPct = Math.max(0, Number(matchedRule.price_tolerance_pct || 0));
        const freqTolDays = Math.max(0, Number(matchedRule.frequency_tolerance_days || 0));

        return res.json({
            suggestion: {
                rule_id: matchedRule.id,
                item_name: matchedRule.item_name,
                max_allowed_price: matchedRule.max_allowed_price,
                price_tolerance_pct: priceTolPct,
                expected_frequency_days: matchedRule.expected_frequency_days,
                frequency_tolerance_days: freqTolDays,
                last_changes: lastChanges,
                freq_warning: freqWarning
            }
        });

    } catch (err: any) {
        console.error("Error analyze-input:", err);
        return res.status(500).json({ error: err.message });
    }
});

// ==========================================
// 6. OBTENER ITEMS HISTÓRICOS (FASE 3)
// ==========================================
r.get("/historical-items", async (req: Request, res: Response) => {
    try {
        // Obtenemos todos los ítems de las reglas de auditoría primero
        const { data: rules, error: rulesErr } = await supabase
            .from("expense_audit_rules")
            .select("item_name, max_allowed_price, avg_price, category")
            .eq("is_active", true);

        if (rulesErr) throw rulesErr;

        // Formateamos como mapa para que la lista sea única
        const itemsMap = new Map<string, any>();
        (rules || []).forEach(r => {
            itemsMap.set(r.item_name.toLowerCase().trim(), {
                id: `rule-${r.item_name}`,
                item_name: r.item_name,
                category: r.category || 'Otros',
                max_allowed_price: r.max_allowed_price,
                avg_price: r.avg_price,
                is_rule: true
            });
        });

        // Ahora sacamos los históricos únicos puros desde la tabla expenses
        // Agruparemos en JS ya que el endpoint base puede ser pesado, limitamos a la ventana útil de 1 año
        const oneYearAgo = new Date(new Date().setFullYear(new Date().getFullYear() - 1)).toISOString().split('T')[0];

        const { data: expenses, error: expErr } = await supabase
            .from("expenses")
            .select("item, category, total_amount")
            .gte("date", oneYearAgo);

        if (expErr) throw expErr;

        (expenses || []).forEach(e => {
            const rawName = (e.item || "").trim();
            if (!rawName) return;
            const key = rawName.toLowerCase();

            // Si ya existe por la regla, lo saltamos
            if (itemsMap.has(key)) return;

            // Conservamos el item en el mapa marcándolo como NO regla
            itemsMap.set(key, {
                id: `hist-${rawName}`,
                item_name: rawName,
                category: e.category || 'Otros',
                max_allowed_price: null,
                avg_price: Number(e.total_amount),
                is_rule: false
            });
        });

        // Convertimos el map a array y devolvemos ordenado alfabéticamente
        const combinedItems = Array.from(itemsMap.values()).sort((a, b) => a.item_name.localeCompare(b.item_name));

        return res.json(combinedItems);
    } catch (err: any) {
        console.error("Error fetching historical items:", err);
        return res.status(500).json({ error: err.message });
    }
});

export default r;
