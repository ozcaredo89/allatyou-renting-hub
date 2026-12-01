-- Migration: Nuevos campos de chequeo mecánico crítico en inspecciones (Control)
-- Ticket: #97

ALTER TABLE public.inspections
  ADD COLUMN IF NOT EXISTS oil_level_status TEXT NULL,
  ADD COLUMN IF NOT EXISTS coolant_reservoir_status TEXT NULL,
  ADD COLUMN IF NOT EXISTS dashboard_idle_status TEXT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'inspections_oil_level_check'
  ) THEN
    ALTER TABLE public.inspections
      ADD CONSTRAINT inspections_oil_level_check
      CHECK (oil_level_status IS NULL OR oil_level_status IN ('ok', 'low', 'dirty'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'inspections_coolant_reservoir_check'
  ) THEN
    ALTER TABLE public.inspections
      ADD CONSTRAINT inspections_coolant_reservoir_check
      CHECK (coolant_reservoir_status IS NULL OR coolant_reservoir_status IN ('ok', 'low', 'water_rust'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'inspections_dashboard_idle_check'
  ) THEN
    ALTER TABLE public.inspections
      ADD CONSTRAINT inspections_dashboard_idle_check
      CHECK (dashboard_idle_status IS NULL OR dashboard_idle_status IN ('normal', 'check_engine', 'rough_idle', 'overheating'));
  END IF;
END $$;
