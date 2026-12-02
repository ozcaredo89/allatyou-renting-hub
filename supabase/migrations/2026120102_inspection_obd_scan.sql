-- Migration: Escáner OBD (computadora) en inspecciones de Control
-- Ticket: #99

ALTER TABLE public.inspections
  ADD COLUMN IF NOT EXISTS obd_scan_status TEXT NULL,
  ADD COLUMN IF NOT EXISTS obd_codes TEXT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'inspections_obd_scan_check'
  ) THEN
    ALTER TABLE public.inspections
      ADD CONSTRAINT inspections_obd_scan_check
      CHECK (obd_scan_status IS NULL OR obd_scan_status IN ('no_codes', 'pending_codes', 'active_codes'));
  END IF;
END $$;
