-- ============================================================================
-- Migration 020: Seller KYC Document Verification Gate + Manual Strike Hold
-- 1. Sellers must upload verification documents (Aadhaar, License, GST/PAN, Shop Front)
--    and all Seller Hub actions remain locked until Admin approves (`verified = TRUE`).
-- 2. Admin can manually pause/stop strikes (`strike_paused = TRUE`) temporarily
--    when deciding not to strike a flagged user/partner/seller.
-- ============================================================================

-- 1. Extend public.agro_shops with Seller KYC Docs & Strike Hold
ALTER TABLE public.agro_shops
  ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS kyc_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS aadhaar_doc_url TEXT,
  ADD COLUMN IF NOT EXISTS license_doc_url TEXT,
  ADD COLUMN IF NOT EXISTS gst_doc_url TEXT,
  ADD COLUMN IF NOT EXISTS shop_front_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS kyc_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS kyc_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS strike_paused BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS strike_paused_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS strike_pause_reason TEXT;

UPDATE public.agro_shops
SET kyc_status = 'verified'
WHERE verified = TRUE
  AND (kyc_status IS NULL OR LOWER(kyc_status) = 'pending');

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.agro_shops'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%kyc_status%'
  LOOP
    EXECUTE format('ALTER TABLE public.agro_shops DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
  ALTER TABLE public.agro_shops
    ADD CONSTRAINT agro_shops_kyc_status_check
    CHECK (LOWER(kyc_status) IN ('pending', 'submitted', 'verified', 'rejected'));
END $$;

-- 2. Extend public.delivery_partners with Manual Strike Hold
ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS strike_paused BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS strike_paused_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS strike_pause_reason TEXT;

-- 3. Extend public.user_security_profiles with Manual Strike Hold
ALTER TABLE public.user_security_profiles
  ADD COLUMN IF NOT EXISTS strike_paused BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS strike_paused_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS strike_pause_reason TEXT;

-- 4. Allow strike_paused_hold & strike_resumed in fraud_strikes ledger
DO $$
DECLARE
  c RECORD;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'fraud_strikes'
  ) THEN
    FOR c IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.fraud_strikes'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%action_taken%'
    LOOP
      EXECUTE format('ALTER TABLE public.fraud_strikes DROP CONSTRAINT IF EXISTS %I', c.conname);
    END LOOP;
    ALTER TABLE public.fraud_strikes
      ADD CONSTRAINT fraud_strikes_action_taken_check
      CHECK (
        action_taken IN (
          'warning_1_day_block',
          'warning_7_day_block',
          'permanent_lifetime_block',
          'manual_unblock',
          'strike_paused_hold',
          'strike_resumed'
        )
      );
  END IF;
END $$;
