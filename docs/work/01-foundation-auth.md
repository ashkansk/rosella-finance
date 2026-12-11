# PRD 01: Foundation, Auth, Security & Core Settings

## Goal
Boot a minimal RTL Persian serverless web app connected to Supabase with locked-down authentication and dynamic core configuration (accounts, channels, and app settings).

## Requirements
- **App Shell:** Vite + React + TypeScript + Tailwind CSS, `dir="rtl"`, Vazirmatn font, clean neutral layout with responsive navigation placeholders for: داشبورد، فروش و سفارشات، ایمپورت، تراکنش‌ها، منو و بهای تمام‌شده، تقویم نقدینگی و تارگت، تنظیمات.
- **Core Utilities (`src/lib/`):**
  - Jalali date formatting and Jalali date picker input (converts cleanly to/from ISO `YYYY-MM-DD`).
  - Toman integer formatter (`1,550,000`) with LTR display.
- **Auth & Security:**
  - Email + Password login screen only (no signup UI).
  - `allowed_user` table (`email TEXT PRIMARY KEY`, `created_at`) + SQL helper `is_allowed_user()` used in RLS policies on every table.
- **Dynamic Settings Tables & CRUD UI (all table names singular, all PG enums English `snake_case`):**
  1. **`account`:** `id`, `name` (unique), `type` (PG enum `account_type`: `operating` | `platform_wallet` | `petty_cash`), `tax_status` (PG enum `tax_status`: `taxable` | `non_taxable`), `is_active`, `notes`, `created_at`, `updated_at`.
     - Zero hardcoded personal bank names in migrations. Start empty with a clear onboarding prompt in Settings.
     - Note: Payment method (`pos`, `card_to_card`, `website`, `platform_online`, `cash`, `other`) belongs on `order` (PRD 03), not `account`, since one bank account can receive multiple payment methods.
  2. **`sales_channel`:** `id`, `name` (unique), `code` (nullable PG enum `channel_code`: `in_store` | `website` | `snappfood` | `tapsifood`), `default_account_id` (nullable FK -> `account`), `default_commission_pct` (NUMERIC, default `0`), `is_active`, `created_at`, `updated_at`.
     - Seed only generic defaults (`حضوری` / `in_store`, `اسنپ‌فود` / `snappfood`, `تپسی‌فود` / `tapsifood`); user can add/edit channels (e.g., future website with `code = 'website'`) and assign optional default destination accounts without migrations.
  3. **`app_setting`:** Single-row config storing `estimated_income_tax_rate` (NUMERIC `0`..`1`, default `0.1200` for dashboard virtual tax reserve) and `default_working_days` (INT `1`..`31`, default `26` — simple monthly working-day count for PRD 06 daily sales pacing), `created_at`, `updated_at`.

## Acceptance Criteria
- Unauthenticated or non-allowlisted requests to Supabase return 0 rows on every table.
- User can log in, navigate all placeholder pages in RTL Persian, and create/edit/deactivate accounts, sales channels, and app settings.
