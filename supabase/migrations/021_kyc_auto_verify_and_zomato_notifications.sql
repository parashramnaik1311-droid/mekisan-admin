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
