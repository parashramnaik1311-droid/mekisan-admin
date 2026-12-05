-- ============================================================================
-- Me-Kisan OS Complete Combined Migrations (002 through 021)
-- Safe & Idempotent: Run once in Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- >>> START 002_add_per_person_rate_unit.sql <<<
-- Allow 'per_person' rate_unit on existing Supabase public.providers table
ALTER TABLE public.providers DROP CONSTRAINT IF EXISTS providers_rate_unit_check;
ALTER TABLE public.providers
  ADD CONSTRAINT providers_rate_unit_check
  CHECK (rate_unit IN ('per_day', 'per_acre', 'per_hour', 'per_person'));
-- >>> END 002_add_per_person_rate_unit.sql <<<

-- >>> START 003_seller_enquiries.sql <<<
-- Seller Enquiries table for Machinery, Labor & Krushi Seva Kendra leads
CREATE TABLE IF NOT EXISTS public.seller_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_code TEXT NOT NULL UNIQUE,
  target_type TEXT NOT NULL CHECK (target_type IN ('provider', 'shop')),
  provider_id UUID REFERENCES public.providers(id) ON DELETE CASCADE,
  shop_id UUID REFERENCES public.agro_shops(id) ON DELETE CASCADE,
  seller_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  buyer_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  buyer_name TEXT NOT NULL,
  buyer_phone TEXT NOT NULL,
  village TEXT NOT NULL,
  target_name TEXT NOT NULL,
  message TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'online' CHECK (channel IN ('online', 'whatsapp', 'call')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'contacted', 'resolved', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_seller_enquiries_seller ON public.seller_enquiries (seller_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_seller_enquiries_buyer ON public.seller_enquiries (buyer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_seller_enquiries_provider ON public.seller_enquiries (provider_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_seller_enquiries_shop ON public.seller_enquiries (shop_id, created_at DESC);

ALTER TABLE public.seller_enquiries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "enquiries_buyer_or_seller_read" ON public.seller_enquiries;
CREATE POLICY "enquiries_buyer_or_seller_read" ON public.seller_enquiries
  FOR SELECT USING (
    buyer_user_id = auth.uid()
    OR seller_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "enquiries_buyer_insert" ON public.seller_enquiries;
CREATE POLICY "enquiries_buyer_insert" ON public.seller_enquiries
  FOR INSERT WITH CHECK (buyer_user_id = auth.uid());

DROP POLICY IF EXISTS "enquiries_buyer_or_seller_update" ON public.seller_enquiries;
CREATE POLICY "enquiries_buyer_or_seller_update" ON public.seller_enquiries
  FOR UPDATE USING (
    buyer_user_id = auth.uid()
    OR seller_user_id = auth.uid()
  );
-- >>> END 003_seller_enquiries.sql <<<

-- >>> START 004_photos_column.sql <<<
-- Optional photo gallery arrays on providers and agro_shops
ALTER TABLE public.providers
  ADD COLUMN IF NOT EXISTS photos JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.agro_shops
  ADD COLUMN IF NOT EXISTS photos JSONB NOT NULL DEFAULT '[]'::jsonb;
-- >>> END 004_photos_column.sql <<<

-- >>> START 005_delivery_partners.sql <<<
-- ============================================================================
-- Migration 005: MeKisan Delivery Partner Schema (Safe & Additive)
-- ============================================================================
-- Non-destructive migration designed to run alongside existing MeKisan OS
-- tables (public.agro_shops, public.orders) without modifying or breaking
-- any existing columns, constraints, or RLS policies.
-- ============================================================================

-- 1. Create public.delivery_partners table
CREATE TABLE IF NOT EXISTS public.delivery_partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('bike', 'scooter', 'pickup', 'tempo')),
  vehicle_number TEXT NOT NULL,
  village TEXT NOT NULL,
  district TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  verified BOOLEAN NOT NULL DEFAULT TRUE,
  profile_photo TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_delivery_partners_user_id
  ON public.delivery_partners(user_id);

CREATE INDEX IF NOT EXISTS idx_delivery_partners_online
  ON public.delivery_partners(is_online)
  WHERE is_online = TRUE;

-- 2. Additive columns on existing public.orders table
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_partner_id UUID REFERENCES public.delivery_partners(id) ON DELETE SET NULL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_status TEXT DEFAULT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_delivery_status_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_delivery_status_check
      CHECK (
        delivery_status IS NULL OR
        delivery_status IN ('ready_for_pickup', 'assigned', 'picked_up', 'out_for_delivery', 'delivered')
      );
  END IF;
END $$;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC(10, 2) DEFAULT 40;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pickup_otp TEXT;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_otp TEXT;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS picked_up_at TIMESTAMPTZ;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS partner_lat DOUBLE PRECISION;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS partner_lng DOUBLE PRECISION;

CREATE INDEX IF NOT EXISTS idx_orders_delivery_available
  ON public.orders(delivery_mode, status, delivery_partner_id)
  WHERE delivery_mode = 'delivery' AND delivery_partner_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_orders_delivery_partner_id
  ON public.orders(delivery_partner_id)
  WHERE delivery_partner_id IS NOT NULL;

-- 3. Auto-update updated_at trigger for delivery_partners
CREATE OR REPLACE FUNCTION public.set_delivery_partners_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_delivery_partners_updated_at ON public.delivery_partners;
CREATE TRIGGER trg_delivery_partners_updated_at
  BEFORE UPDATE ON public.delivery_partners
  FOR EACH ROW
  EXECUTE FUNCTION public.set_delivery_partners_updated_at();

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.delivery_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- Policies for public.delivery_partners (idempotent drop + create)
DROP POLICY IF EXISTS "delivery_partners_select_own" ON public.delivery_partners;
CREATE POLICY "delivery_partners_select_own"
  ON public.delivery_partners
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "delivery_partners_insert_own" ON public.delivery_partners;
CREATE POLICY "delivery_partners_insert_own"
  ON public.delivery_partners
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "delivery_partners_update_own" ON public.delivery_partners;
CREATE POLICY "delivery_partners_update_own"
  ON public.delivery_partners
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Additive SELECT policy on public.orders for delivery partners
-- (Permissive policies OR together, preserving all existing MeKisan OS farmer/shop policies)
DROP POLICY IF EXISTS "orders_delivery_partner_select" ON public.orders;
CREATE POLICY "orders_delivery_partner_select"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (
    delivery_mode = 'delivery'
    AND (order_code IS NULL OR order_code NOT LIKE 'ENQ-%')
    AND (
      (status = 'accepted' AND delivery_partner_id IS NULL)
      OR EXISTS (
        SELECT 1
        FROM public.delivery_partners dp
        WHERE dp.id = orders.delivery_partner_id
          AND dp.user_id = auth.uid()
      )
    )
  );

-- 5. Ensure public.orders is in supabase_realtime publication (idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
    EXCEPTION
      WHEN duplicate_object THEN
        NULL;
    END;
  END IF;
END $$;
-- >>> END 005_delivery_partners.sql <<<

-- >>> START 006_kyc_wallet_tracking_qr.sql <<<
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
-- >>> END 006_kyc_wallet_tracking_qr.sql <<<

-- >>> START 007_zomato_dispatch.sql <<<
-- ============================================================================
-- Migration 007: Complete Zomato-Style Live Dispatch, Concentric Radius,
-- Daily GPS Tracking, Per-KM Delivery Fee, OTP -> QR Payment Gate & Realtime
-- (Safe & Idempotent — also ensures 006 columns & tables exist)
-- ============================================================================

-- A. Ensure 006 Partner KYC & Bank columns exist on public.delivery_partners
ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS aadhaar_front_url TEXT,
  ADD COLUMN IF NOT EXISTS aadhaar_back_url TEXT,
  ADD COLUMN IF NOT EXISTS selfie_url TEXT,
  ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'submitted',
  ADD COLUMN IF NOT EXISTS bank_account_holder TEXT,
  ADD COLUMN IF NOT EXISTS bank_account_number TEXT,
  ADD COLUMN IF NOT EXISTS bank_ifsc TEXT,
  ADD COLUMN IF NOT EXISTS bank_name TEXT,
  ADD COLUMN IF NOT EXISTS upi_id TEXT,
  ADD COLUMN IF NOT EXISTS accepted_terms BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS accepted_terms_at TIMESTAMPTZ;

-- B. New 007 Daily GPS + Background Performance Score columns on delivery_partners
ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS gps_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS completed_deliveries INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS declined_offers INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rating_score NUMERIC(3, 2) NOT NULL DEFAULT 5.0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'delivery_partners_kyc_status_check'
      AND conrelid = 'public.delivery_partners'::regclass
  ) THEN
    ALTER TABLE public.delivery_partners
      ADD CONSTRAINT delivery_partners_kyc_status_check
      CHECK (kyc_status IN ('pending', 'submitted', 'verified', 'rejected'));
  END IF;
END $$;

-- C. Ensure 006 + 007 Order Dispatch, OTP Gate & Payment columns exist on public.orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_collected BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS payment_collected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_reference TEXT,
  ADD COLUMN IF NOT EXISTS otp_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS otp_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS offered_partner_id UUID REFERENCES public.delivery_partners(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS offer_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS declined_partner_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS search_radius_m INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS buyer_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS buyer_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS distance_km NUMERIC(8, 2);

-- D. Ensure 006 tables exist (partner_withdrawals, order_tracking_events)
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
  ON public.partner_withdrawals FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.delivery_partners dp
      WHERE dp.id = partner_withdrawals.partner_id AND dp.user_id = auth.uid()
    )
  );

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
  ON public.order_tracking_events FOR SELECT TO authenticated USING (TRUE);

-- E. Critical for Live Zomato Realtime UPDATE broadcasts on public.orders
ALTER TABLE public.orders REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.order_tracking_events;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.delivery_partners;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
-- >>> END 007_zomato_dispatch.sql <<<

-- >>> START 008_orders_cancel_commission.sql <<<
-- ============================================================================
-- Migration 008: Order Cancellation Reasons (Buyer / Seller / Partner),
-- 75/25 Delivery Commission Split (Partner Earning vs Company Fee),
-- and Safe Schema Alignment for Pre-paid QR & COD Payments
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_by TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS partner_earning NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS company_fee NUMERIC(10, 2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_cancelled_by_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_cancelled_by_check
      CHECK (cancelled_by IS NULL OR cancelled_by IN ('buyer', 'seller', 'partner'));
  END IF;
END $$;
-- >>> END 008_orders_cancel_commission.sql <<<

-- >>> START 009_platform_fee_billing_tracking.sql <<<
-- ============================================================================
-- Migration 009: Platform Fee, Seller Commission Breakdown,
-- and Zomato-Style Live Order Status & Tracking Timestamps
-- (Safe & Idempotent for Production PostgreSQL / Supabase)
-- ============================================================================

-- 1. Admin-configurable Platform Fee & Commission Configuration Table
CREATE TABLE IF NOT EXISTS public.platform_config (
  config_key TEXT PRIMARY KEY DEFAULT 'default',
  platform_fee NUMERIC(10, 2) NOT NULL DEFAULT 5.00 CHECK (platform_fee >= 0),
  default_commission_percentage NUMERIC(5, 2) NOT NULL DEFAULT 5.00 CHECK (default_commission_percentage >= 0 AND default_commission_percentage <= 50),
  base_delivery_fee NUMERIC(10, 2) NOT NULL DEFAULT 20.00 CHECK (base_delivery_fee >= 0),
  per_km_delivery_fee NUMERIC(10, 2) NOT NULL DEFAULT 20.00 CHECK (per_km_delivery_fee >= 0),
  partner_delivery_share_pct NUMERIC(5, 2) NOT NULL DEFAULT 75.00,
  company_delivery_share_pct NUMERIC(5, 2) NOT NULL DEFAULT 25.00,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.platform_config (
  config_key,
  platform_fee,
  default_commission_percentage,
  base_delivery_fee,
  per_km_delivery_fee,
  partner_delivery_share_pct,
  company_delivery_share_pct
)
VALUES ('default', 5.00, 5.00, 20.00, 20.00, 75.00, 25.00)
ON CONFLICT (config_key) DO NOTHING;

ALTER TABLE public.platform_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "platform_config_public_read" ON public.platform_config;
CREATE POLICY "platform_config_public_read"
  ON public.platform_config FOR SELECT TO anon, authenticated
  USING (TRUE);

-- 2. Extend public.orders with billing, commission & granular live order_status
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS item_total NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS platform_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS commission_percentage NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
  ADD COLUMN IF NOT EXISTS commission_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS seller_payout NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS order_status TEXT DEFAULT 'placed',
  ADD COLUMN IF NOT EXISTS status_timestamps JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_order_status_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_order_status_check
      CHECK (
        order_status IS NULL OR
        order_status IN (
          'placed',
          'accepted',
          'packed',
          'picked_up',
          'out_for_delivery',
          'delivered',
          'cancelled',
          'rejected'
        )
      );
  END IF;
END $$;

-- 3. Dedicated normalized Order Billing Breakdown ledger table
CREATE TABLE IF NOT EXISTS public.order_billing_breakdown (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  item_total NUMERIC(10, 2) NOT NULL DEFAULT 0,
  platform_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  delivery_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  commission_percentage NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
  commission_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  seller_net_payout NUMERIC(10, 2) NOT NULL DEFAULT 0,
  partner_earning NUMERIC(10, 2) NOT NULL DEFAULT 0,
  company_delivery_share NUMERIC(10, 2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(10, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_billing_breakdown_order_id
  ON public.order_billing_breakdown(order_id);

ALTER TABLE public.order_billing_breakdown ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "order_billing_select_authorized" ON public.order_billing_breakdown;
CREATE POLICY "order_billing_select_authorized"
  ON public.order_billing_breakdown FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      LEFT JOIN public.agro_shops s ON s.id = o.shop_id
      LEFT JOIN public.delivery_partners dp ON dp.id = o.delivery_partner_id
      WHERE o.id = order_billing_breakdown.order_id
        AND (
          o.farmer_user_id = auth.uid()
          OR s.owner_user_id = auth.uid()
          OR dp.user_id = auth.uid()
        )
    )
  );

-- 4. Enable Realtime publication for live order status & billing sync
ALTER TABLE public.orders REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.order_billing_breakdown;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.platform_config;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
-- >>> END 009_platform_fee_billing_tracking.sql <<<

-- >>> START 010_seeds_fertilizers_pumps_nursery.sql <<<
-- Migration 010: Expand Marketplace Catalog for Seeds (Biyane), Fertilizers (Khate),
-- Spray Pumps & Tools (Favarani Pump), Crop Medicines, and Ropvatika / Plant Nurseries.
-- Idempotent and safe for production Postgres / Supabase SQL Editor.

-- 1. Distinguish Krushi Seva Kendra (`agro_shop`) vs Ropvatika/Nursery (`nursery`)
ALTER TABLE public.agro_shops
  ADD COLUMN IF NOT EXISTS shop_type TEXT NOT NULL DEFAULT 'agro_shop';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'agro_shops_shop_type_check'
  ) THEN
    ALTER TABLE public.agro_shops
      ADD CONSTRAINT agro_shops_shop_type_check
      CHECK (shop_type IN ('agro_shop', 'nursery'));
  END IF;
END $$;

-- 2. Categorize products (seed, fertilizer, pump, tool, nursery, organic, medicine)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'medicine';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_category_check'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_category_check
      CHECK (category IN ('medicine', 'organic', 'fertilizer', 'seed', 'pump', 'tool', 'nursery'));
  END IF;
END $$;

-- Update existing seed organic rows
UPDATE public.products
SET category = 'organic'
WHERE type = 'organic' AND category = 'medicine';

-- 3. Seed Starter Catalog for Seeds, Fertilizers, Spray Pumps & Tools, and Nursery Saplings
INSERT INTO public.products (name, technical_name, type, category, pack_size, banned) VALUES
  -- Seeds (Biyane)
  ('Soybean Certified Seeds (JS-335 / KDS-726)', 'Glycine max Certified Seed', 'organic', 'seed', '30 kg Bag', FALSE),
  ('Onion Red Seeds (कांदा बियाणे N-53 / Bhima)', 'Allium cepa Hybrid Onion Seed', 'organic', 'seed', '500 g', FALSE),
  ('Hybrid F1 Tomato Seeds (टोमॅटो संकरित बियाणे)', 'Solanum lycopersicum F1 Hybrid Seed', 'organic', 'seed', '10 g', FALSE),
  ('Bt Cotton Hybrid Seeds (कापूस बियाणे)', 'Gossypium hirsutum BG-II Seed', 'organic', 'seed', '475 g Packet', FALSE),
  ('Hybrid Maize Seeds (मका संकरित बियाणे)', 'Zea mays F1 Hybrid Seed', 'organic', 'seed', '5 kg', FALSE),
  ('Marigold Orange F1 Seeds (झेंडू बियाणे)', 'Tagetes erecta F1 Hybrid Seed', 'organic', 'seed', '10 g', FALSE),

  -- Fertilizers (Khate)
  ('Neem Coated Urea 46% N (युरिया खत)', 'Nitrogen 46% Urea Granular', 'chemical', 'fertilizer', '45 kg Bag', FALSE),
  ('DAP 18:46:0 Fertilizer (डीएपी खत)', 'Di-Ammonium Phosphate 18-46-0', 'chemical', 'fertilizer', '50 kg Bag', FALSE),
  ('NPK 19:19:19 Water Soluble (विद्राव्य खत)', 'NPK 19-19-19 + TE Water Soluble', 'chemical', 'fertilizer', '1 kg', FALSE),
  ('Potash MOP 0:0:60 (पोटॅश खत)', 'Muriate of Potash 60% K2O', 'chemical', 'fertilizer', '50 kg Bag', FALSE),
  ('Nano Urea Liquid Fertilizer (नॅनो युरिया)', 'Nano Nitrogen Liquid 4% N', 'chemical', 'fertilizer', '500 ml', FALSE),
  ('Organic Vermicompost (सेंद्रिय गांडूळ खत)', 'Enriched Vermicompost Organic Manure', 'organic', 'fertilizer', '25 kg Bag', FALSE),
  ('Chelated Micronutrient Mix (सूक्ष्म अन्नद्रव्ये)', 'EDTA Zn-Fe-Mn-Cu-B Micronutrient Mix', 'chemical', 'fertilizer', '1 kg', FALSE),

  -- Spray Pumps & Farm Tools (Favarani Pump)
  ('Battery Knapsack Spray Pump 16L (बॅटरी फवारणी पंप)', '12V 12Ah Double-Motor Battery Sprayer 16L', 'chemical', 'pump', '16 L Unit', FALSE),
  ('Manual Knapsack Hand Spray Pump 16L (हात फवारणी पंप)', 'HDPE Tank Manual Piston Sprayer 16L', 'chemical', 'pump', '16 L Unit', FALSE),
  ('4-Stroke Petrol Power Spray Pump 20L (पॉवर स्प्रेअर)', '25cc/35cc Engine Power Sprayer 20L', 'chemical', 'pump', '20 L Unit', FALSE),
  ('Brass Hollow Cone Spray Nozzle & Lance Kit', 'High-Pressure Brass Nozzle + Gun Kit', 'chemical', 'pump', '1 Set', FALSE),
  ('Drip Irrigation Screen Filter & Fittings Kit', '2-Inch 120 Mesh Drip Screen Filter Kit', 'chemical', 'pump', '1 Set', FALSE),

  -- Nursery / Ropvatika Saplings (रोपवाटिका रोपे)
  ('Tomato F1 Cocopeat Seedlings (टोमॅटो रोपे ट्रे)', 'Solanum lycopersicum Nursery Tray (104 Plants)', 'organic', 'nursery', '1 Tray (104 Plants)', FALSE),
  ('Chilli Hybrid Nursery Seedlings (मिरची रोपे ट्रे)', 'Capsicum annuum Nursery Tray (104 Plants)', 'organic', 'nursery', '1 Tray (104 Plants)', FALSE),
  ('Onion Transplanting Seedlings (कांदा रोपे पेंडी)', 'Allium cepa Healthy Nursery Saplings', 'organic', 'nursery', '1 Bundle', FALSE),
  ('Marigold / झेंडू Nursery Seedlings', 'Tagetes erecta Cocopeat Tray (104 Plants)', 'organic', 'nursery', '1 Tray (104 Plants)', FALSE),
  ('Red Lady Papaya Saplings (पपई रोपे)', 'Carica papaya Red Lady-786 Bag Plants', 'organic', 'nursery', '10 Plants', FALSE),
  ('Bhagwa Pomegranate Tissue/Air-Layer Plants (डाळिंब कलम)', 'Punica granatum Bhagwa Healthy Sapling', 'organic', 'nursery', '1 Plant', FALSE),
  ('Kesar / Alphonso Mango Grafted Sapling (आंबा कलम)', 'Mangifera indica Grafted Nursery Plant', 'organic', 'nursery', '1 Plant', FALSE)
ON CONFLICT (technical_name) DO UPDATE
SET category = EXCLUDED.category;
-- >>> END 010_seeds_fertilizers_pumps_nursery.sql <<<

-- >>> START 011_partner_cod_wallet_and_rate_card.sql <<<
-- ============================================================================
-- Migration 011: Delivery Partner COD Floating Cash Wallet, Settlements,
-- Cash Limit Enforcement, and Zomato/Swiggy-Style Rate Card Breakdown
-- (Safe & Idempotent for PostgreSQL / Supabase)
-- ============================================================================

-- 1. Add per-partner configurable COD floating cash limit (₹1,500 default; ₹2,000+ for seniors)
ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS cod_cash_limit NUMERIC(10, 2) NOT NULL DEFAULT 1500.00;

-- 2. Partner COD Cash Settlements Ledger (UPI / NetBanking / DebitCard / BillDesk / Weekly Auto-Deduct)
CREATE TABLE IF NOT EXISTS public.partner_cod_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID NOT NULL REFERENCES public.delivery_partners(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL CHECK (
    payment_method IN ('upi', 'net_banking', 'debit_card', 'billdesk', 'weekly_payout_deduction')
  ),
  payment_gateway TEXT,
  reference_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'settled' CHECK (status IN ('pending', 'settled', 'failed')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  settled_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_cod_settlements_partner_id
  ON public.partner_cod_settlements(partner_id, created_at DESC);

ALTER TABLE public.partner_cod_settlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "partner_cod_settlements_select_own" ON public.partner_cod_settlements;
CREATE POLICY "partner_cod_settlements_select_own"
  ON public.partner_cod_settlements FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.delivery_partners dp
      WHERE dp.id = partner_cod_settlements.partner_id AND dp.user_id = auth.uid()
    )
  );

-- 3. Extend orders with transparent Rate Card breakdown fields
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS partner_base_pay NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS partner_distance_pay NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS partner_surge_pay NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS partner_first_mile_km NUMERIC(8, 2),
  ADD COLUMN IF NOT EXISTS partner_last_mile_km NUMERIC(8, 2),
  ADD COLUMN IF NOT EXISTS partner_total_payout NUMERIC(10, 2);

-- 4. Enable Realtime publication on partner_cod_settlements
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.partner_cod_settlements;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
-- >>> END 011_partner_cod_wallet_and_rate_card.sql <<<

-- >>> START 012_per_km_delivery_25.sql <<<
-- ============================================================================
-- Migration 012: Update Per-KM Delivery Charge to ₹25/km & Base Fee ₹25,
-- keeping separate Platform Fee (₹5) per order
-- ============================================================================

UPDATE public.platform_config
SET
  base_delivery_fee = 25.00,
  per_km_delivery_fee = 25.00,
  platform_fee = COALESCE(platform_fee, 5.00),
  updated_at = NOW()
WHERE config_key = 'default';

INSERT INTO public.platform_config (
  config_key,
  platform_fee,
  default_commission_percentage,
  base_delivery_fee,
  per_km_delivery_fee,
  partner_delivery_share_pct,
  company_delivery_share_pct
)
VALUES ('default', 5.00, 5.00, 25.00, 25.00, 75.00, 25.00)
ON CONFLICT (config_key) DO NOTHING;
-- >>> END 012_per_km_delivery_25.sql <<<

-- >>> START 013_seller_buyer_wallets.sql <<<
-- ============================================================================
-- Migration 013: Encrypted Seller Bank Accounts, Seller Payout Withdrawals,
-- and Non-Withdrawable Buyer Wallet Ledger (Refund Credits + Order Debits)
-- ============================================================================

-- 1. Seller Encrypted Bank Details (AES-256-GCM ciphertext stored only)
CREATE TABLE IF NOT EXISTS public.seller_bank_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  account_holder_enc TEXT NOT NULL,
  account_number_enc TEXT NOT NULL,
  ifsc_enc TEXT NOT NULL,
  bank_name_enc TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.seller_bank_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "seller_bank_accounts_select_own" ON public.seller_bank_accounts;
CREATE POLICY "seller_bank_accounts_select_own"
  ON public.seller_bank_accounts FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- 2. Seller Payout Withdrawals Ledger
CREATE TABLE IF NOT EXISTS public.seller_withdrawals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  bank_account_holder TEXT NOT NULL,
  bank_account_number_masked TEXT NOT NULL,
  bank_ifsc_masked TEXT NOT NULL,
  bank_name TEXT,
  reference_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  transferred_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_seller_withdrawals_user
  ON public.seller_withdrawals (user_id, created_at DESC);

ALTER TABLE public.seller_withdrawals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "seller_withdrawals_select_own" ON public.seller_withdrawals;
CREATE POLICY "seller_withdrawals_select_own"
  ON public.seller_withdrawals FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- 3. Buyer Wallet Transactions (Refund Credits from cancelled prepaid orders & Order Payments ONLY — no withdrawals)
CREATE TABLE IF NOT EXISTS public.buyer_wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('refund_credit', 'order_debit')),
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_buyer_wallet_unique_order_tx
  ON public.buyer_wallet_transactions (order_id, tx_type)
  WHERE order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_buyer_wallet_user
  ON public.buyer_wallet_transactions (user_id, created_at DESC);

ALTER TABLE public.buyer_wallet_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "buyer_wallet_select_own" ON public.buyer_wallet_transactions;
CREATE POLICY "buyer_wallet_select_own"
  ON public.buyer_wallet_transactions FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
-- >>> END 013_seller_buyer_wallets.sql <<<

-- >>> START 014_anti_fraud_role_separation_policies.sql <<<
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
-- >>> END 014_anti_fraud_role_separation_policies.sql <<<

-- >>> START 015_razorpay_payments.sql <<<
-- ============================================================================
-- Migration 015: Razorpay Payment Gateway & RazorpayX Payout Audit Tables
-- Additive & Safe: Run before enabling live Razorpay keys at launch.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.razorpay_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_source TEXT NOT NULL CHECK (
    app_source IN ('buyer_order', 'cod_settlement', 'seller_payout', 'partner_payout')
  ),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  partner_id UUID REFERENCES public.delivery_partners(id) ON DELETE SET NULL,
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT UNIQUE,
  razorpay_signature TEXT,
  razorpay_payout_id TEXT,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created' CHECK (
    status IN ('created', 'paid', 'verified', 'failed', 'refunded', 'payout_queued', 'payout_processed')
  ),
  method TEXT,
  notes JSONB NOT NULL DEFAULT '{}'::jsonb,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rzp_tx_order_id ON public.razorpay_transactions (razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_rzp_tx_user_id ON public.razorpay_transactions (user_id, created_at DESC);

ALTER TABLE public.razorpay_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "razorpay_transactions_select_own" ON public.razorpay_transactions;
CREATE POLICY "razorpay_transactions_select_own"
  ON public.razorpay_transactions FOR SELECT TO authenticated
  USING (user_id = auth.uid());

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_signature TEXT,
  ADD COLUMN IF NOT EXISTS payment_gateway TEXT;

ALTER TABLE public.partner_cod_settlements
  ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_signature TEXT;

ALTER TABLE public.partner_withdrawals
  ADD COLUMN IF NOT EXISTS razorpay_payout_id TEXT,
  ADD COLUMN IF NOT EXISTS payout_mode TEXT;
-- >>> END 015_razorpay_payments.sql <<<

-- >>> START 016_razorpay_dynamic_qr.sql <<<
-- ============================================================================
-- Migration 016: Razorpay Dynamic UPI QR Code Support for Pay-on-Delivery
-- Enables branded "Me-Kisan OS" single-use fixed-amount UPI QR payments
-- settled directly into the company Razorpay account + Supabase Realtime.
-- ============================================================================

-- 1. Add Dynamic QR tracking & payment status columns to public.orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS razorpay_qr_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_qr_image_url TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_qr_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'PENDING';

-- 2. Normalize payment_method and payment_status constraints safely
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) ILIKE '%payment_status%'
        OR pg_get_constraintdef(oid) ILIKE '%payment_method%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;

  ALTER TABLE public.orders
    ADD CONSTRAINT orders_payment_status_check
    CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED'));

  ALTER TABLE public.orders
    ADD CONSTRAINT orders_payment_method_check
    CHECK (
      payment_method IS NULL OR payment_method IN (
        'ONLINE_PREPAID',
        'COD_CASH',
        'COD_UPI_QR',
        'cod',
        'cash',
        'upi',
        'upi_qr',
        'wallet',
        'razorpay'
      )
    );
END $$;

-- 3. Backfill payment_status = 'PAID' for previously collected/prepaid orders
UPDATE public.orders
SET payment_status = 'PAID'
WHERE payment_collected = TRUE
  AND (payment_status IS NULL OR payment_status <> 'PAID');

-- 4. Expand razorpay_transactions app_source if table exists
DO $$
DECLARE
  c RECORD;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'razorpay_transactions'
  ) THEN
    FOR c IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.razorpay_transactions'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%app_source%'
    LOOP
      EXECUTE format('ALTER TABLE public.razorpay_transactions DROP CONSTRAINT IF EXISTS %I', c.conname);
    END LOOP;

    ALTER TABLE public.razorpay_transactions
      ADD CONSTRAINT razorpay_transactions_app_source_check
      CHECK (app_source IN ('buyer_order', 'cod_settlement', 'cod_upi_qr', 'seller_payout', 'partner_payout'));
  END IF;
END $$;

-- 5. Fast lookup indexes for QR webhooks and active QR checks
CREATE INDEX IF NOT EXISTS idx_orders_razorpay_qr_id
  ON public.orders (razorpay_qr_id)
  WHERE razorpay_qr_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_payment_status
  ON public.orders (payment_status, delivery_partner_id);

-- 6. Ensure Supabase Realtime broadcasts UPDATE events on public.orders
ALTER TABLE public.orders REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'orders'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
    END IF;
  END IF;
END $$;
-- >>> END 016_razorpay_dynamic_qr.sql <<<

-- >>> START 017_netbanking_orders.sql <<<
-- ============================================================================
-- Migration 017: Me-Kisan OS Net Banking Orders & Dual Verification Schema
-- Adds selected_bank_code, ensures razorpay_order_id/payment_id/signature,
-- and harmonizes payment_method + case-insensitive payment_status constraints.
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS bank_code TEXT,
  ADD COLUMN IF NOT EXISTS selected_bank_code TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_signature TEXT,
  ADD COLUMN IF NOT EXISTS payment_gateway TEXT,
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending';

-- Safely replace constraints so both 'netbanking' ('pending'/'paid'/'failed')
-- and Dynamic QR ('COD_UPI_QR', 'PENDING'/'PAID'/'FAILED') coexist cleanly.
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) ILIKE '%payment_status%'
        OR pg_get_constraintdef(oid) ILIKE '%payment_method%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;

  ALTER TABLE public.orders
    ADD CONSTRAINT orders_payment_status_check
    CHECK (LOWER(payment_status) IN ('pending', 'paid', 'failed'));

  ALTER TABLE public.orders
    ADD CONSTRAINT orders_payment_method_check
    CHECK (
      payment_method IS NULL OR payment_method IN (
        'netbanking',
        'ONLINE_PREPAID',
        'COD_CASH',
        'COD_UPI_QR',
        'cod',
        'cash',
        'upi',
        'upi_qr',
        'wallet',
        'razorpay'
      )
    );
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_razorpay_order_id
  ON public.orders (razorpay_order_id)
  WHERE razorpay_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_bank_code
  ON public.orders (bank_code)
  WHERE bank_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_selected_bank_code
  ON public.orders (selected_bank_code)
  WHERE selected_bank_code IS NOT NULL;
-- >>> END 017_netbanking_orders.sql <<<

-- >>> START 018_admin_control_center.sql <<<
-- ============================================================================
-- Migration 018: Me-Kisan OS Full Admin Control Center Schema
-- Safe & Idempotent: Adds RBAC, Audit Logs, Zones, Coupons/Banners/Loyalty,
-- Support Tickets/Chat, Vendor/Customer Overrides, and App System Settings.
-- ============================================================================

-- 1. Extend agro_shops for Vendor timings, open/close, commission & radius
ALTER TABLE public.agro_shops
  ADD COLUMN IF NOT EXISTS is_open BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS open_time TEXT DEFAULT '08:00',
  ADD COLUMN IF NOT EXISTS close_time TEXT DEFAULT '21:00',
  ADD COLUMN IF NOT EXISTS commission_percentage NUMERIC(5, 2),
  ADD COLUMN IF NOT EXISTS delivery_radius_km NUMERIC(6, 2) NOT NULL DEFAULT 15.0,
  ADD COLUMN IF NOT EXISTS fssai_no TEXT;

-- 2. Ensure user_security_profiles exists & extend for Customer Block/Unblock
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

ALTER TABLE public.user_security_profiles
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS village TEXT,
  ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS blocked_reason TEXT,
  ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ;

-- 3. Extend orders with assigned_at & delivered_at analytics if missing
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS assigned_partner_note TEXT,
  ADD COLUMN IF NOT EXISTS manual_order BOOLEAN NOT NULL DEFAULT FALSE;

-- 4. Delivery Zones & Surge / Rain / Peak Pricing
CREATE TABLE IF NOT EXISTS public.delivery_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_name TEXT NOT NULL,
  city TEXT NOT NULL,
  district TEXT NOT NULL DEFAULT '',
  center_lat DOUBLE PRECISION NOT NULL DEFAULT 19.7515,
  center_lng DOUBLE PRECISION NOT NULL DEFAULT 75.7139,
  radius_km NUMERIC(6, 2) NOT NULL DEFAULT 15.0,
  base_fee NUMERIC(10, 2) NOT NULL DEFAULT 20.00,
  per_km_fee NUMERIC(10, 2) NOT NULL DEFAULT 25.00,
  surge_multiplier NUMERIC(4, 2) NOT NULL DEFAULT 1.00,
  rain_charge NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  peak_hour_charge NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Offers, Coupons, Banners, Campaigns & Loyalty Program
CREATE TABLE IF NOT EXISTS public.promo_coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  discount_type TEXT NOT NULL DEFAULT 'percent' CHECK (discount_type IN ('percent', 'flat')),
  discount_value NUMERIC(10, 2) NOT NULL CHECK (discount_value > 0),
  max_discount NUMERIC(10, 2) NOT NULL DEFAULT 500.00,
  min_order_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  usage_limit INTEGER NOT NULL DEFAULT 1000,
  used_count INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.app_banners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  subtitle TEXT DEFAULT '',
  section TEXT NOT NULL DEFAULT 'home_hero',
  image_url TEXT DEFAULT '',
  target_route TEXT DEFAULT '/bookings',
  sort_order INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel TEXT NOT NULL CHECK (channel IN ('push', 'sms', 'whatsapp')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'all_buyers',
  sent_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'sent',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Support & Dispute Tickets + Multi-Party Chat Messages
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code TEXT NOT NULL UNIQUE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  reporter_type TEXT NOT NULL DEFAULT 'customer' CHECK (reporter_type IN ('customer', 'vendor', 'rider')),
  reporter_name TEXT NOT NULL,
  reporter_phone TEXT DEFAULT '',
  issue_type TEXT NOT NULL DEFAULT 'OTHER' CHECK (
    issue_type IN ('MISSING_ITEM', 'LATE_DELIVERY', 'WRONG_ITEM', 'DAMAGED_ITEM', 'PAYMENT_ISSUE', 'OTHER')
  ),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  assigned_to TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('admin', 'customer', 'vendor', 'rider')),
  sender_name TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Roles & Permissions (RBAC) + Audit Logs
CREATE TABLE IF NOT EXISTS public.admin_staff_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'city_manager', 'support_agent', 'finance', 'marketing')),
  assigned_city TEXT DEFAULT 'All Cities',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON public.admin_audit_logs (created_at DESC);

-- 8. App & System Settings (Version Control, Tax, Currency, Templates, Policies, Referral/Loyalty)
CREATE TABLE IF NOT EXISTS public.app_system_settings (
  setting_key TEXT PRIMARY KEY DEFAULT 'default',
  min_android_version TEXT NOT NULL DEFAULT '1.0.0',
  latest_android_version TEXT NOT NULL DEFAULT '1.2.0',
  min_ios_version TEXT NOT NULL DEFAULT '1.0.0',
  latest_ios_version TEXT NOT NULL DEFAULT '1.2.0',
  force_update BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_message TEXT NOT NULL DEFAULT 'Scheduled maintenance in progress.',
  gst_percentage NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
  currency_code TEXT NOT NULL DEFAULT 'INR',
  currency_symbol TEXT NOT NULL DEFAULT '₹',
  supported_languages JSONB NOT NULL DEFAULT '["en","mr","hi"]'::jsonb,
  notification_templates JSONB NOT NULL DEFAULT '{"order_confirmed":"Your Me-Kisan OS order {{code}} is confirmed!","rider_assigned":"Partner {{rider}} is on the way.","order_delivered":"Order {{code}} delivered safely."}'::jsonb,
  terms_text TEXT NOT NULL DEFAULT 'Me-Kisan OS Platform Terms & Conditions apply across Buyer, Seller and Delivery Partners.',
  privacy_policy_text TEXT NOT NULL DEFAULT 'Me-Kisan OS protects farmer, merchant and delivery partner data strictly under Indian IT rules.',
  faqs JSONB NOT NULL DEFAULT '[{"q":"Return policy duration?","a":"7 days with photo proof for damaged/wrong/missing items."}]'::jsonb,
  referral_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  referral_bonus_referrer NUMERIC(10, 2) NOT NULL DEFAULT 50.00,
  referral_bonus_referee NUMERIC(10, 2) NOT NULL DEFAULT 25.00,
  loyalty_plan_name TEXT NOT NULL DEFAULT 'Me-Kisan Gold',
  loyalty_monthly_fee NUMERIC(10, 2) NOT NULL DEFAULT 99.00,
  loyalty_free_delivery_min NUMERIC(10, 2) NOT NULL DEFAULT 199.00,
  loyalty_extra_discount_pct NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
  loyalty_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  integration_providers JSONB NOT NULL DEFAULT '{"maps_provider":"Carto + OpenStreetMap","sms_provider":"Supabase / MSG91","payment_gateway":"Razorpay Live"}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.app_system_settings (setting_key)
VALUES ('default')
ON CONFLICT (setting_key) DO NOTHING;

-- Lock down all new admin tables with RLS (service_role bypasses automatically)
ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_staff_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_system_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_system_settings_public_read" ON public.app_system_settings;
CREATE POLICY "app_system_settings_public_read"
  ON public.app_system_settings FOR SELECT TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "promo_coupons_public_read" ON public.promo_coupons;
CREATE POLICY "promo_coupons_public_read"
  ON public.promo_coupons FOR SELECT TO anon, authenticated
  USING (is_active = TRUE);

DROP POLICY IF EXISTS "app_banners_public_read" ON public.app_banners;
CREATE POLICY "app_banners_public_read"
  ON public.app_banners FOR SELECT TO anon, authenticated
  USING (is_active = TRUE);
-- >>> END 018_admin_control_center.sql <<<

-- >>> START 019_fraud_three_strike_system.sql <<<
-- ============================================================================
-- Migration 019: Me-Kisan OS 3-Strike Fraud / Suspicious Activity System
-- 1st Strike: Warning 1 + 1 Day Block
-- 2nd Strike: Warning 2 + 7 Days Block
-- 3rd Strike: Lifetime / Permanent Block
-- Covers Partners (delivery_partners), Sellers (agro_shops), and Buyers (user_security_profiles)
-- ============================================================================

-- 1. Extend delivery_partners
ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS fraud_strike_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS blocked_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_permanently_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS suspension_reason TEXT,
  ADD COLUMN IF NOT EXISTS last_strike_at TIMESTAMPTZ;

-- 2. Extend agro_shops (Sellers)
ALTER TABLE public.agro_shops
  ADD COLUMN IF NOT EXISTS fraud_strike_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS blocked_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_permanently_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS suspension_reason TEXT,
  ADD COLUMN IF NOT EXISTS last_strike_at TIMESTAMPTZ;

-- 3. Ensure & extend user_security_profiles (Buyers / Cross-Role)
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

ALTER TABLE public.user_security_profiles
  ADD COLUMN IF NOT EXISTS fraud_strike_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS blocked_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_permanently_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS suspension_reason TEXT,
  ADD COLUMN IF NOT EXISTS last_strike_at TIMESTAMPTZ;

-- 4. Central Fraud Strike History Ledger
CREATE TABLE IF NOT EXISTS public.fraud_strikes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type TEXT NOT NULL CHECK (target_type IN ('partner', 'buyer', 'seller')),
  target_id TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  strike_number SMALLINT NOT NULL CHECK (strike_number BETWEEN 0 AND 3),
  action_taken TEXT NOT NULL CHECK (
    action_taken IN (
      'warning_1_day_block',
      'warning_7_day_block',
      'permanent_lifetime_block',
      'manual_unblock'
    )
  ),
  reason TEXT NOT NULL,
  blocked_until TIMESTAMPTZ,
  issued_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fraud_strikes_target
  ON public.fraud_strikes (target_type, target_id, created_at DESC);

ALTER TABLE public.fraud_strikes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "fraud_strikes_select_own" ON public.fraud_strikes;
CREATE POLICY "fraud_strikes_select_own"
  ON public.fraud_strikes FOR SELECT TO authenticated
  USING (user_id = auth.uid());
-- >>> END 019_fraud_three_strike_system.sql <<<

-- >>> START 020_seller_kyc_docs_and_strike_hold.sql <<<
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
-- >>> END 020_seller_kyc_docs_and_strike_hold.sql <<<

-- >>> START 021_kyc_auto_verify_and_zomato_notifications.sql <<<
-- ============================================================================
-- Migration 021: Automated KYC Verification, Per-Document Field Errors,
-- Legal Proof Consent & Zomato-Style Live Notifications System
-- ============================================================================

-- 1. Extend public.agro_shops with Seller KYC consent, auto-check & per-doc errors
ALTER TABLE public.agro_shops
  ADD COLUMN IF NOT EXISTS kyc_consent_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS kyc_consent_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS kyc_doc_errors JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS kyc_auto_check JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS kyc_verified_docs JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 2. Extend public.delivery_partners with Partner KYC consent, rejection errors & auto-check
ALTER TABLE public.delivery_partners
  ADD COLUMN IF NOT EXISTS kyc_consent_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS kyc_consent_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS kyc_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS kyc_doc_errors JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS kyc_auto_check JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS kyc_verified_docs JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS kyc_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS kyc_verified_at TIMESTAMPTZ;

-- 3. Zomato-Style Admin Broadcast & Targeted App Notifications Table
CREATE TABLE IF NOT EXISTS public.app_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_role TEXT NOT NULL DEFAULT 'all'
    CHECK (target_role IN ('all', 'buyer', 'seller', 'partner')),
  target_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  badge TEXT NOT NULL DEFAULT 'INFO',
  action_route TEXT DEFAULT '/',
  cta_label TEXT,
  image_url TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_notifications_role_created
  ON public.app_notifications (target_role, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_app_notifications_user_created
  ON public.app_notifications (target_user_id, created_at DESC)
  WHERE target_user_id IS NOT NULL;

ALTER TABLE public.app_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_notifications_select_target" ON public.app_notifications;
CREATE POLICY "app_notifications_select_target"
  ON public.app_notifications FOR SELECT TO authenticated
  USING (target_user_id IS NULL OR target_user_id = auth.uid());

-- Enable Realtime on app_notifications so Zomato-style alerts pop live across apps
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.app_notifications;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.agro_shops;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
-- >>> END 021_kyc_auto_verify_and_zomato_notifications.sql <<<


-- >>> START 022_per_app_settings_rollout_and_notification_reads.sql <<<
-- ============================================================================
-- Migration 022: Per-App Settings (Buyer, Seller, Partner), Staged/Limited
-- User Rollout Testing, Mandatory Force Update & Notification Mark-as-Read
-- ============================================================================

ALTER TABLE public.app_system_settings
  ADD COLUMN IF NOT EXISTS app_label TEXT NOT NULL DEFAULT 'Me-Kisan OS',
  ADD COLUMN IF NOT EXISTS android_store_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ios_store_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS update_title TEXT NOT NULL DEFAULT 'New App Update Available',
  ADD COLUMN IF NOT EXISTS update_notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS update_rollout_mode TEXT NOT NULL DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS rollout_percentage INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS test_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS test_phones JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS test_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS test_force_update BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS maintenance_ends_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'app_system_settings_rollout_mode_check'
  ) THEN
    ALTER TABLE public.app_system_settings
      ADD CONSTRAINT app_system_settings_rollout_mode_check
      CHECK (update_rollout_mode IN ('none', 'testing', 'all'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'app_system_settings_rollout_pct_check'
  ) THEN
    ALTER TABLE public.app_system_settings
      ADD CONSTRAINT app_system_settings_rollout_pct_check
      CHECK (rollout_percentage >= 0 AND rollout_percentage <= 100);
  END IF;
END $$;

INSERT INTO public.app_system_settings (
  setting_key,
  app_label,
  min_android_version,
  latest_android_version,
  min_ios_version,
  latest_ios_version,
  force_update,
  maintenance_mode,
  maintenance_message,
  update_rollout_mode,
  rollout_percentage
)
SELECT
  v.setting_key,
  v.app_label,
  COALESCE(d.min_android_version, '1.0.0'),
  COALESCE(d.latest_android_version, '1.2.0'),
  COALESCE(d.min_ios_version, '1.0.0'),
  COALESCE(d.latest_ios_version, '1.2.0'),
  COALESCE(d.force_update, FALSE),
  COALESCE(d.maintenance_mode, FALSE),
  COALESCE(d.maintenance_message, 'Scheduled maintenance in progress.'),
  'all',
  100
FROM (
  VALUES
    ('buyer', 'Buyer App (शेतकरी)'),
    ('seller', 'Seller App (कृषी दुकाने)'),
    ('partner', 'Partner App (डिलिव्हरी रायडर्स)')
) AS v(setting_key, app_label)
LEFT JOIN public.app_system_settings d ON d.setting_key = 'default'
ON CONFLICT (setting_key) DO NOTHING;

ALTER TABLE public.app_notifications
  ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS read_by TEXT;

CREATE INDEX IF NOT EXISTS idx_app_notifications_is_read
  ON public.app_notifications (is_read, created_at DESC);

DROP POLICY IF EXISTS "app_notifications_update_own_read" ON public.app_notifications;
CREATE POLICY "app_notifications_update_own_read"
  ON public.app_notifications FOR UPDATE TO authenticated
  USING (target_user_id = auth.uid())
  WITH CHECK (target_user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.app_notification_reads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES public.app_notifications(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (notification_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_app_notification_reads_user
  ON public.app_notification_reads (user_id, notification_id);

ALTER TABLE public.app_notification_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_notification_reads_select_own" ON public.app_notification_reads;
CREATE POLICY "app_notification_reads_select_own"
  ON public.app_notification_reads FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "app_notification_reads_insert_own" ON public.app_notification_reads;
CREATE POLICY "app_notification_reads_insert_own"
  ON public.app_notification_reads FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "app_notification_reads_update_own" ON public.app_notification_reads;
CREATE POLICY "app_notification_reads_update_own"
  ON public.app_notification_reads FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.mark_app_notification_read(p_notification_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.app_notification_reads (notification_id, user_id, read_at)
  VALUES (p_notification_id, auth.uid(), NOW())
  ON CONFLICT (notification_id, user_id)
  DO UPDATE SET read_at = NOW();

  UPDATE public.app_notifications
  SET is_read = TRUE,
      read_at = COALESCE(read_at, NOW()),
      read_by = COALESCE(read_by, auth.uid()::text)
  WHERE id = p_notification_id
    AND target_user_id = auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_all_app_notifications_read(p_target_role TEXT DEFAULT 'all')
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  WITH inserted AS (
    INSERT INTO public.app_notification_reads (notification_id, user_id, read_at)
    SELECT n.id, auth.uid(), NOW()
    FROM public.app_notifications n
    WHERE (n.target_user_id IS NULL OR n.target_user_id = auth.uid())
      AND (p_target_role = 'all' OR n.target_role IN ('all', p_target_role))
    ON CONFLICT (notification_id, user_id) DO NOTHING
    RETURNING 1
  )
  SELECT COUNT(*)::INTEGER INTO v_count FROM inserted;

  UPDATE public.app_notifications
  SET is_read = TRUE,
      read_at = COALESCE(read_at, NOW()),
      read_by = COALESCE(read_by, auth.uid()::text)
  WHERE target_user_id = auth.uid()
    AND is_read = FALSE;

  RETURN v_count;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.app_system_settings;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.app_notification_reads;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
-- >>> END 022_per_app_settings_rollout_and_notification_reads.sql <<<
