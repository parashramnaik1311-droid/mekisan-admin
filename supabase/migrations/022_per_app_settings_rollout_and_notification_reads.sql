-- ============================================================================
-- Migration 022: Per-App Settings (Buyer, Seller, Partner), Staged/Limited
-- User Rollout Testing, Mandatory Force Update & Notification Mark-as-Read
-- ============================================================================

-- 1. Extend public.app_system_settings for per-app config & staged rollout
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

-- Seed separate setting rows for Buyer, Seller, and Partner apps
-- Copies baseline version/maintenance from 'default' row if present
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

-- 2. Extend public.app_notifications with read tracking
ALTER TABLE public.app_notifications
  ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS read_by TEXT;

CREATE INDEX IF NOT EXISTS idx_app_notifications_is_read
  ON public.app_notifications (is_read, created_at DESC);

-- Allow authenticated users to mark their own direct notification as read
DROP POLICY IF EXISTS "app_notifications_update_own_read" ON public.app_notifications;
CREATE POLICY "app_notifications_update_own_read"
  ON public.app_notifications FOR UPDATE TO authenticated
  USING (target_user_id = auth.uid())
  WITH CHECK (target_user_id = auth.uid());

-- 3. Per-user read receipts for broadcast & direct app_notifications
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

-- RPC helpers for Buyer / Seller / Partner apps to mark 1 or all notifications read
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

-- 4. Enable Realtime on app_system_settings so maintenance/update toggles propagate live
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
