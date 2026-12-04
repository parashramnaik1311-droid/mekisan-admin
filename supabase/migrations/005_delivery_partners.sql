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
