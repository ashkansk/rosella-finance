-- =============================================================================
-- Migration 001: Foundation, Auth Allowlist, RLS & Core Settings
-- Rosella Finance
-- =============================================================================
-- Conventions:
--   - Singular table names (allowed_user, account, sales_channel, app_setting)
--   - English snake_case PostgreSQL ENUM types
--   - Row-Level Security enabled on every table via public.is_allowed_user()
--   - Zero hardcoded personal emails or bank account names
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. PostgreSQL Enum Types
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'account_type' AND n.nspname = 'public'
  ) THEN
    CREATE TYPE public.account_type AS ENUM (
      'operating',
      'platform_wallet',
      'petty_cash'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'tax_status' AND n.nspname = 'public'
  ) THEN
    CREATE TYPE public.tax_status AS ENUM (
      'taxable',
      'non_taxable'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'channel_code' AND n.nspname = 'public'
  ) THEN
    CREATE TYPE public.channel_code AS ENUM (
      'in_store',
      'website',
      'snappfood',
      'tapsifood'
    );
  END IF;
END
$$;

-- -----------------------------------------------------------------------------
-- 2. Auth Allowlist & Reusable Helpers
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.allowed_user (
  email TEXT PRIMARY KEY CHECK (email = lower(trim(email)) AND char_length(email) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- SECURITY DEFINER prevents RLS recursion when policies on allowed_user invoke this function.
CREATE OR REPLACE FUNCTION public.is_allowed_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.allowed_user u
      WHERE u.email = lower(trim(COALESCE(auth.jwt() ->> 'email', '')))
    );
$$;

REVOKE ALL ON FUNCTION public.is_allowed_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_allowed_user() TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Core Settings Tables
-- -----------------------------------------------------------------------------

-- 3.1 Financial Accounts (starts empty — zero hardcoded personal/bank names)
CREATE TABLE IF NOT EXISTS public.account (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE CHECK (char_length(trim(name)) > 0),
  type public.account_type NOT NULL,
  tax_status public.tax_status NOT NULL DEFAULT 'non_taxable',
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_account_set_updated_at ON public.account;
CREATE TRIGGER trg_account_set_updated_at
  BEFORE UPDATE ON public.account
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3.2 Sales Channels
CREATE TABLE IF NOT EXISTS public.sales_channel (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE CHECK (char_length(trim(name)) > 0),
  code public.channel_code NULL,
  default_account_id UUID NULL REFERENCES public.account(id) ON DELETE SET NULL,
  default_commission_pct NUMERIC(5,2) NOT NULL DEFAULT 0
    CHECK (default_commission_pct >= 0 AND default_commission_pct <= 100),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_sales_channel_set_updated_at ON public.sales_channel;
CREATE TRIGGER trg_sales_channel_set_updated_at
  BEFORE UPDATE ON public.sales_channel
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Generic default channels (users can edit/add e.g. website from Settings)
INSERT INTO public.sales_channel (name, code, default_commission_pct)
VALUES
  ('حضوری', 'in_store', 0),
  ('اسنپ‌فود', 'snappfood', 0),
  ('تپسی‌فود', 'tapsifood', 0)
ON CONFLICT (name) DO NOTHING;

-- 3.3 App Settings (singleton row)
CREATE TABLE IF NOT EXISTS public.app_setting (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id = true),
  estimated_income_tax_rate NUMERIC(5,4) NOT NULL DEFAULT 0.1200
    CHECK (estimated_income_tax_rate >= 0 AND estimated_income_tax_rate <= 1),
  default_working_days INTEGER NOT NULL DEFAULT 26
    CHECK (default_working_days >= 1 AND default_working_days <= 31),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_app_setting_set_updated_at ON public.app_setting;
CREATE TRIGGER trg_app_setting_set_updated_at
  BEFORE UPDATE ON public.app_setting
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.app_setting (id, estimated_income_tax_rate, default_working_days)
VALUES (true, 0.1200, 26)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. Row-Level Security Policies
-- -----------------------------------------------------------------------------

-- allowed_user: read-only for allowlisted authenticated users; managed via SQL Editor
ALTER TABLE public.allowed_user ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS allowed_user_select ON public.allowed_user;
CREATE POLICY allowed_user_select
  ON public.allowed_user
  FOR SELECT
  TO authenticated
  USING (public.is_allowed_user());

-- account
ALTER TABLE public.account ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS account_select ON public.account;
CREATE POLICY account_select
  ON public.account
  FOR SELECT
  TO authenticated
  USING (public.is_allowed_user());

DROP POLICY IF EXISTS account_insert ON public.account;
CREATE POLICY account_insert
  ON public.account
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS account_update ON public.account;
CREATE POLICY account_update
  ON public.account
  FOR UPDATE
  TO authenticated
  USING (public.is_allowed_user())
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS account_delete ON public.account;
CREATE POLICY account_delete
  ON public.account
  FOR DELETE
  TO authenticated
  USING (public.is_allowed_user());

-- sales_channel
ALTER TABLE public.sales_channel ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sales_channel_select ON public.sales_channel;
CREATE POLICY sales_channel_select
  ON public.sales_channel
  FOR SELECT
  TO authenticated
  USING (public.is_allowed_user());

DROP POLICY IF EXISTS sales_channel_insert ON public.sales_channel;
CREATE POLICY sales_channel_insert
  ON public.sales_channel
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS sales_channel_update ON public.sales_channel;
CREATE POLICY sales_channel_update
  ON public.sales_channel
  FOR UPDATE
  TO authenticated
  USING (public.is_allowed_user())
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS sales_channel_delete ON public.sales_channel;
CREATE POLICY sales_channel_delete
  ON public.sales_channel
  FOR DELETE
  TO authenticated
  USING (public.is_allowed_user());

-- app_setting (no DELETE policy to protect the singleton row)
ALTER TABLE public.app_setting ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS app_setting_select ON public.app_setting;
CREATE POLICY app_setting_select
  ON public.app_setting
  FOR SELECT
  TO authenticated
  USING (public.is_allowed_user());

DROP POLICY IF EXISTS app_setting_insert ON public.app_setting;
CREATE POLICY app_setting_insert
  ON public.app_setting
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS app_setting_update ON public.app_setting;
CREATE POLICY app_setting_update
  ON public.app_setting
  FOR UPDATE
  TO authenticated
  USING (public.is_allowed_user())
  WITH CHECK (public.is_allowed_user());
