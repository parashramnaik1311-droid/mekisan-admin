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
