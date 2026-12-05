-- ============================================================================
-- Migration 023: Admin Staff Profiles (Employee ID, ID Photo, Custom Role
-- Access), 8-Hour Auto-Logout Audit, and Light/Dark UI Theme Customization
-- ============================================================================

-- 1. Extend public.admin_staff_roles with Employee Profile & Custom Role Access
ALTER TABLE public.admin_staff_roles
  ADD COLUMN IF NOT EXISTS employee_id TEXT,
  ADD COLUMN IF NOT EXISTS id_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS designation TEXT NOT NULL DEFAULT 'Admin Staff',
  ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT 'Operations',
  ADD COLUMN IF NOT EXISTS custom_permissions JSONB,
  ADD COLUMN IF NOT EXISTS assigned_by TEXT,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_staff_roles_employee_id
  ON public.admin_staff_roles (employee_id)
  WHERE employee_id IS NOT NULL AND employee_id <> '';

-- 2. Extend public.app_system_settings with Light & Dark UI Theme Customization
ALTER TABLE public.app_system_settings
  ADD COLUMN IF NOT EXISTS ui_theme_config JSONB NOT NULL DEFAULT '{}'::jsonb;
