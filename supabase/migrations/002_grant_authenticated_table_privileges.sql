-- =============================================================================
-- Migration 002: Grant Least-Privilege Table Access to Authenticated Role
-- Rosella Finance
-- =============================================================================
-- PostgreSQL checks table-level GRANT privileges before evaluating RLS policies.
-- RLS policies from migration 001 still enforce public.is_allowed_user() on every row.
-- =============================================================================

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON TABLE public.allowed_user TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.account TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sales_channel TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.app_setting TO authenticated;
