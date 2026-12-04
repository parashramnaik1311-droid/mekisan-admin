-- ============================================================================
-- Migration 014: Strict Anti-Fraud Rules, Role Separation, Collusion Detection,
-- Merchant Self-Delivery, Partner KYC/Device/COD/Proof Gates, Seller Settlements,
-- Buyer Cancellation Lock & Photo-Proof Refunds
-- ============================================================================

-- 1. User Security Profiles (shared cross-role identifier & policy ledger)
CREATE TABLE IF NOT EXISTS public.user_security_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  phone_number TEXT,
  email TEXT,
  device_fingerprint_id TEXT,
  upi_id TEXT,
  bank_account_hash TEXT,
  buyer_terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  buyer_terms_accepted_at TIMESTAMPTZ,
  seller_terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  seller_terms_accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_security_phone ON public.user_security_profiles(phone_number);
CREATE INDEX IF NOT EXISTS idx_user_security_device ON public.user_security_profiles(device_fingerprint_id);

ALTER TABLE public.user_security_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_security_profiles_select_own" ON public.user_security_profiles;
CREATE POLICY "user_security_profiles_select_own"
  ON public.user_security_profiles FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_security_profiles_upsert_own" ON public.user_security_profiles;
CREATE POLICY "user_security_profiles_upsert_own"
  ON public.user_security_profiles FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 2. Extend public.platform_config with configurable policy & penalty rates
ALTER TABLE public.platform_config
  ADD COLUMN IF NOT EXISTS buyer_cancellation_fee NUMERIC(10, 2) NOT NULL DEFAULT 30.00,
  ADD COLUMN IF NOT EXISTS seller_rejection_penalty NUMERIC(10, 2) NOT NULL DEFAULT 50.00,
  ADD COLUMN IF NOT EXISTS partner_cancel_penalty NUMERIC(10, 2) NOT NULL DEFAULT 50.00,
  ADD COLUMN IF NOT EXISTS default_cod_limit NUMERIC(10, 2) NOT NULL DEFAULT 2500.00;

UPDATE public.platform_config
SET
  buyer_cancellation_fee = COALESCE(buyer_cancellation_fee, 30.00),
  seller_rejection_penalty = COALESCE(seller_rejection_penalty, 50.00),
  partner_cancel_penalty = COALESCE(partner_cancel_penalty, 50.00),
  default_cod_limit = COALESCE(default_cod_limit, 2500.00)
WHERE config_key = 'default';

-- 3. Extend public.agro_shops with GST, Self-Delivery toggle, Seller Penalties & Merchant T&C
ALTER TABLE public.agro_shops
  ADD COLUMN IF NOT EXISTS gst_number TEXT,
  ADD COLUMN IF NOT EXISTS allow_self_delivery BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS seller_rejection_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS accepted_merchant_terms BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS accepted_merchant_terms_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS device_fingerprint_id TEXT,
  ADD COLUMN IF NOT EXISTS upi_id TEXT,
  ADD COLUMN IF NOT EXISTS bank_account_hash TEXT;

-- 4. Extend public.delivery_partners with full KYC docs, device lock, selfie cycle & ₹2,500 COD limit
ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'submitted',
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS pan_url TEXT,
  ADD COLUMN IF NOT EXISTS dl_url TEXT,
  ADD COLUMN IF NOT EXISTS rc_url TEXT,
  ADD COLUMN IF NOT EXISTS insurance_url TEXT,
  ADD COLUMN IF NOT EXISTS primary_device_id TEXT,
  ADD COLUMN IF NOT EXISTS device_fingerprint_id TEXT,
  ADD COLUMN IF NOT EXISTS last_selfie_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deliveries_since_selfie INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pending_cod_cash NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS cod_cash_limit NUMERIC(10, 2) NOT NULL DEFAULT 2500.00,
  ADD COLUMN IF NOT EXISTS cancel_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS penalty_warnings INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bank_account_hash TEXT;

ALTER TABLE public.delivery_partners
  ALTER COLUMN cod_cash_limit SET DEFAULT 2500.00;

UPDATE public.delivery_partners
SET cod_cash_limit = 2500.00
WHERE cod_cash_limit IS NULL OR cod_cash_limit < 2500.00;

-- Allow both uppercase 'VERIFIED' and lowercase 'verified' in kyc_status
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.delivery_partners'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%kyc_status%'
  LOOP
    EXECUTE format('ALTER TABLE public.delivery_partners DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
  ALTER TABLE public.delivery_partners
    ADD CONSTRAINT delivery_partners_kyc_status_check
    CHECK (LOWER(kyc_status) IN ('pending', 'submitted', 'verified', 'rejected'));
END $$;

-- 5. Extend public.orders for SELLER_SELF_DELIVERY, photo proofs, device IDs & fraud/payout hold
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%delivery_mode%'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
  ALTER TABLE public.orders
    ADD CONSTRAINT orders_delivery_mode_check
    CHECK (delivery_mode IN ('delivery', 'pickup', 'SELLER_SELF_DELIVERY'));
END $$;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS buyer_device_id TEXT,
  ADD COLUMN IF NOT EXISTS seller_device_id TEXT,
  ADD COLUMN IF NOT EXISTS rider_device_id TEXT,
  ADD COLUMN IF NOT EXISTS pickup_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS drop_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS rider_delivery_payout NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fraud_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS fraud_reason TEXT,
  ADD COLUMN IF NOT EXISTS payout_hold BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cancellation_fee NUMERIC(10, 2) NOT NULL DEFAULT 0;

-- 6. Admin Fraud Alerts Table
CREATE TABLE IF NOT EXISTS public.admin_fraud_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'high' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  buyer_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  seller_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  rider_id UUID REFERENCES public.delivery_partners(id) ON DELETE SET NULL,
  matched_identifiers JSONB NOT NULL DEFAULT '[]'::jsonb,
  gps_distance_m DOUBLE PRECISION,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed', 'confirmed_fraud')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_admin_fraud_alerts_status
  ON public.admin_fraud_alerts (status, created_at DESC);

ALTER TABLE public.admin_fraud_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_fraud_alerts_read_own_involved" ON public.admin_fraud_alerts;
CREATE POLICY "admin_fraud_alerts_read_own_involved"
  ON public.admin_fraud_alerts FOR SELECT TO authenticated
  USING (buyer_user_id = auth.uid() OR seller_user_id = auth.uid());

-- 7. Seller Settlements & Rejection Penalty Ledger Table
CREATE TABLE IF NOT EXISTS public.seller_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.agro_shops(id) ON DELETE CASCADE,
  seller_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  entry_type TEXT NOT NULL CHECK (
    entry_type IN ('order_credit', 'commission_fee', 'rejection_penalty', 'policy_penalty', 'payout_debit')
  ),
  amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'settled' CHECK (status IN ('pending', 'settled', 'deducted', 'held')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_seller_settlements_user
  ON public.seller_settlements (seller_user_id, created_at DESC);

ALTER TABLE public.seller_settlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "seller_settlements_select_own" ON public.seller_settlements;
CREATE POLICY "seller_settlements_select_own"
  ON public.seller_settlements FOR SELECT TO authenticated
  USING (seller_user_id = auth.uid());

-- 8. Delivery Partner Penalty Warnings Table
CREATE TABLE IF NOT EXISTS public.partner_penalties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID NOT NULL REFERENCES public.delivery_partners(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  penalty_type TEXT NOT NULL,
  warning_level SMALLINT NOT NULL DEFAULT 1,
  amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_penalties_partner
  ON public.partner_penalties (partner_id, created_at DESC);

ALTER TABLE public.partner_penalties ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "partner_penalties_select_own" ON public.partner_penalties;
CREATE POLICY "partner_penalties_select_own"
  ON public.partner_penalties FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.delivery_partners dp
      WHERE dp.id = partner_penalties.partner_id AND dp.user_id = auth.uid()
    )
  );

-- 9. Strict Buyer Photo-Proof Refund Requests Table
CREATE TABLE IF NOT EXISTS public.order_refund_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  buyer_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.agro_shops(id) ON DELETE CASCADE,
  reason_code TEXT NOT NULL CHECK (reason_code IN ('DAMAGED_ITEM', 'WRONG_ITEM', 'MISSING_ITEM')),
  description TEXT,
  proof_photo_url TEXT NOT NULL,
  refund_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'credited')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_order_refund_requests_buyer
  ON public.order_refund_requests (buyer_user_id, created_at DESC);

ALTER TABLE public.order_refund_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "order_refund_requests_select_own" ON public.order_refund_requests;
CREATE POLICY "order_refund_requests_select_own"
  ON public.order_refund_requests FOR SELECT TO authenticated
  USING (
    buyer_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.agro_shops s
      WHERE s.id = order_refund_requests.shop_id AND s.owner_user_id = auth.uid()
    )
  );

-- 10. Helper: Haversine Distance in Meters
CREATE OR REPLACE FUNCTION public.haversine_meters_sql(
  lat1 DOUBLE PRECISION,
  lng1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION,
  lng2 DOUBLE PRECISION
)
RETURNS DOUBLE PRECISION
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  r_earth DOUBLE PRECISION := 6371000.0;
  dlat DOUBLE PRECISION;
  dlng DOUBLE PRECISION;
  a DOUBLE PRECISION;
BEGIN
  IF lat1 IS NULL OR lng1 IS NULL OR lat2 IS NULL OR lng2 IS NULL THEN
    RETURN NULL;
  END IF;
  dlat := RADIANS(lat2 - lat1);
  dlng := RADIANS(lng2 - lng1);
  a := SIN(dlat / 2.0) * SIN(dlat / 2.0) +
       COS(RADIANS(lat1)) * COS(RADIANS(lat2)) *
       SIN(dlng / 2.0) * SIN(dlng / 2.0);
  RETURN r_earth * (2.0 * ATAN2(SQRT(a), SQRT(GREATEST(0.0, 1.0 - a))));
END;
$$;

-- 11. PostgreSQL Trigger: Mandatory KYC Gate on Delivery Partner Online Duty
CREATE OR REPLACE FUNCTION public.enforce_partner_online_kyc_gate()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.is_online = TRUE THEN
    IF LOWER(COALESCE(NEW.kyc_status, '')) <> 'verified' THEN
      RAISE EXCEPTION 'Delivery partner cannot go online until kyc_status is VERIFIED (admin approval required).'
        USING ERRCODE = 'P0001';
    END IF;
    IF COALESCE(NEW.pending_cod_cash, 0) >= COALESCE(NEW.cod_cash_limit, 2500.00) THEN
      -- Partner may view settlement status, but COD order matching is paused server-side
      NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_delivery_partners_online_kyc_gate ON public.delivery_partners;
CREATE TRIGGER trg_delivery_partners_online_kyc_gate
  BEFORE INSERT OR UPDATE OF is_online ON public.delivery_partners
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_partner_online_kyc_gate();

-- 12. PostgreSQL Trigger: Block Self-Ordering, Enforce Self-Delivery Payout=0, Block Rider Collusion & Flag GPS <=50m
CREATE OR REPLACE FUNCTION public.enforce_order_anti_fraud()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_shop_owner_id UUID;
  v_shop_lat DOUBLE PRECISION;
  v_shop_lng DOUBLE PRECISION;
  v_rider_user_id UUID;
  v_dist_m DOUBLE PRECISION;
  v_prior_close_count INTEGER := 0;
BEGIN
  SELECT owner_user_id, lat, lng
  INTO v_shop_owner_id, v_shop_lat, v_shop_lng
  FROM public.agro_shops
  WHERE id = NEW.shop_id;

  -- Skip ENQ-% fallback records
  IF NEW.order_code IS NOT NULL AND UPPER(NEW.order_code) LIKE 'ENQ-%' THEN
    RETURN NEW;
  END IF;

  -- Rule 1: Block buyer_id === seller_owner_id
  IF NEW.farmer_user_id IS NOT NULL AND v_shop_owner_id IS NOT NULL AND NEW.farmer_user_id = v_shop_owner_id THEN
    RAISE EXCEPTION 'Anti-Fraud Policy: You cannot place an order from your own shop (buyer_id matches seller_owner_id).'
      USING ERRCODE = 'P0001';
  END IF;

  -- Rule 2: Merchant Self-Delivery must bypass rider pool and trigger zero rider payout
  IF NEW.delivery_mode = 'SELLER_SELF_DELIVERY' THEN
    NEW.delivery_partner_id := NULL;
    NEW.offered_partner_id := NULL;
    NEW.partner_earning := 0;
    NEW.partner_total_payout := 0;
    NEW.rider_delivery_payout := 0;
    RETURN NEW;
  END IF;

  -- Rule 3: Block rider assignment if rider === buyer OR rider === seller owner
  IF NEW.delivery_partner_id IS NOT NULL THEN
    SELECT user_id
    INTO v_rider_user_id
    FROM public.delivery_partners
    WHERE id = NEW.delivery_partner_id;

    IF v_rider_user_id IS NOT NULL AND (
      (NEW.farmer_user_id IS NOT NULL AND v_rider_user_id = NEW.farmer_user_id)
      OR (v_shop_owner_id IS NOT NULL AND v_rider_user_id = v_shop_owner_id)
    ) THEN
      RAISE EXCEPTION 'Anti-Fraud Policy: Rider cannot be the same user as the Buyer or Seller.'
        USING ERRCODE = 'P0001';
    END IF;

    -- Rule 4: GPS Proximity <= 50 meters across multiple orders by the same Rider -> Flag & hold payout
    v_dist_m := public.haversine_meters_sql(v_shop_lat, v_shop_lng, NEW.buyer_lat, NEW.buyer_lng);
    IF v_dist_m IS NOT NULL AND v_dist_m <= 50.0 THEN
      SELECT COUNT(*)
      INTO v_prior_close_count
      FROM public.orders o
      JOIN public.agro_shops s ON s.id = o.shop_id
      WHERE o.delivery_partner_id = NEW.delivery_partner_id
        AND o.id <> NEW.id
        AND (o.order_code IS NULL OR UPPER(o.order_code) NOT LIKE 'ENQ-%')
        AND public.haversine_meters_sql(s.lat, s.lng, o.buyer_lat, o.buyer_lng) <= 50.0;

      IF v_prior_close_count >= 1 THEN
        NEW.fraud_flagged := TRUE;
        NEW.payout_hold := TRUE;
        NEW.fraud_reason := COALESCE(
          NEW.fraud_reason,
          format('Suspected Collusion / Fake Order: Shop & Buyer GPS within %.1fm repeatedly for same rider.', v_dist_m)
        );
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_anti_fraud_guard ON public.orders;
CREATE TRIGGER trg_orders_anti_fraud_guard
  BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_order_anti_fraud();
