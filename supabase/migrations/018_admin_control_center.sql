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
