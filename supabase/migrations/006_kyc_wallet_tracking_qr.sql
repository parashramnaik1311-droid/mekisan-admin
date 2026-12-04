-- ============================================================================
-- Migration 006: Partner KYC, Bank Details, Wallet Withdrawals,
-- Live Order Tracking Events & Buyer QR Payment Columns (Safe & Additive)
-- ============================================================================

-- 1. KYC, Bank & Terms columns on public.delivery_partners
ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS aadhaar_front_url TEXT;

ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS aadhaar_back_url TEXT;

ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS selfie_url TEXT;

ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'submitted';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'delivery_partners_kyc_status_check'
      AND conrelid = 'public.delivery_partners'::regclass
  ) THEN
    ALTER TABLE public.delivery_partners
      ADD CONSTRAINT delivery_partners_kyc_status_check
      CHECK (kyc_status IN ('pending', 'submitted', 'verified', 'rejected'));
  END IF;
END $$;

ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS bank_account_holder TEXT;

ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS bank_account_number TEXT;

ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS bank_ifsc TEXT;

ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS bank_name TEXT;

ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS upi_id TEXT;

ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS accepted_terms BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS accepted_terms_at TIMESTAMPTZ;

-- 2. Buyer Payment / QR Collection columns on public.orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_collected BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_method TEXT;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_collected_at TIMESTAMPTZ;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_reference TEXT;

-- 3. Partner Wallet Withdrawals table
CREATE TABLE IF NOT EXISTS public.partner_withdrawals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID NOT NULL REFERENCES public.delivery_partners(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  bank_account_holder TEXT NOT NULL,
  bank_account_number TEXT NOT NULL,
  bank_ifsc TEXT NOT NULL,
  bank_name TEXT,
  upi_id TEXT,
  status TEXT NOT NULL DEFAULT 'transferred' CHECK (status IN ('pending', 'processing', 'transferred', 'failed')),
  reference_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  transferred_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_withdrawals_partner_id
  ON public.partner_withdrawals(partner_id, created_at DESC);

ALTER TABLE public.partner_withdrawals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "partner_withdrawals_select_own" ON public.partner_withdrawals;
CREATE POLICY "partner_withdrawals_select_own"
  ON public.partner_withdrawals
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.delivery_partners dp
      WHERE dp.id = partner_withdrawals.partner_id
        AND dp.user_id = auth.uid()
    )
  );

-- 4. Live Order Tracking Events table
CREATE TABLE IF NOT EXISTS public.order_tracking_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  partner_id UUID REFERENCES public.delivery_partners(id) ON DELETE SET NULL,
  status TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_tracking_events_order_id
  ON public.order_tracking_events(order_id, created_at ASC);

ALTER TABLE public.order_tracking_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "order_tracking_events_select_authenticated" ON public.order_tracking_events;
CREATE POLICY "order_tracking_events_select_authenticated"
  ON public.order_tracking_events
  FOR SELECT
  TO authenticated
  USING (TRUE);

-- 5. Enable Realtime for tracking events
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.order_tracking_events;
    EXCEPTION
      WHEN duplicate_object THEN
        NULL;
    END;
  END IF;
END $$;
