-- Migration: Pedidos de planes de asistencia (pago Nequi / Bre-B con comprobante)
-- Ticket: #103

CREATE TABLE IF NOT EXISTS public.assistance_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  buyer_name TEXT NOT NULL,
  buyer_email TEXT NOT NULL,
  buyer_phone TEXT NOT NULL,
  plate TEXT NULL,
  is_gift BOOLEAN NOT NULL DEFAULT false,
  beneficiary_name TEXT NULL,
  beneficiary_phone TEXT NULL,
  payment_method TEXT NOT NULL,
  proof_url TEXT NOT NULL,
  ocr_status TEXT NULL,
  ocr_amount INTEGER NULL,
  ocr_reference TEXT NULL,
  ocr_provider_name TEXT NULL,
  ocr_receipt_date DATE NULL,
  status TEXT NOT NULL DEFAULT 'pending_review',
  reject_reason TEXT NULL,
  reviewed_at TIMESTAMPTZ NULL,
  reviewed_by TEXT NULL,
  accepts_terms BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assistance_orders_status_check') THEN
    ALTER TABLE public.assistance_orders
      ADD CONSTRAINT assistance_orders_status_check
      CHECK (status IN ('pending_review', 'approved', 'rejected'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assistance_orders_method_check') THEN
    ALTER TABLE public.assistance_orders
      ADD CONSTRAINT assistance_orders_method_check
      CHECK (payment_method IN ('nequi', 'breb'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS assistance_orders_status_idx ON public.assistance_orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS assistance_orders_ocr_ref_idx ON public.assistance_orders (ocr_reference) WHERE ocr_reference IS NOT NULL;

ALTER TABLE public.assistance_orders ENABLE ROW LEVEL SECURITY;
