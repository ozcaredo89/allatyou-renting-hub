-- Migración: Limpieza de alertas históricas (> 1 mes) y tolerancias en reglas de auditoría
-- Issue #95

-- 1. Tolerancias configurables en reglas de auditoría (precio % y frecuencia en días)
ALTER TABLE public.expense_audit_rules
    ADD COLUMN IF NOT EXISTS price_tolerance_pct DECIMAL(5,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS frequency_tolerance_days INT NOT NULL DEFAULT 0;

-- Asegurar existencia de resolution_note en expense_alerts
ALTER TABLE public.expense_alerts
    ADD COLUMN IF NOT EXISTS resolution_note TEXT;

-- 2. Limpieza de alertas activas anteriores al último mes (por fecha de creación o fecha del gasto)
UPDATE public.expense_alerts AS a
SET
    is_resolved = true,
    resolved_at = NOW(),
    resolution_note = 'Limpieza automática: alerta anterior al último mes'
WHERE a.is_resolved = false
  AND (
    a.created_at < NOW() - INTERVAL '1 month'
    OR EXISTS (
      SELECT 1
      FROM public.expenses AS e
      WHERE e.id = a.expense_id
        AND e.date < (CURRENT_DATE - INTERVAL '1 month')::date
    )
  );
