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
  - `allowed_users` table (`email TEXT PRIMARY KEY`, `created_at`) + SQL helper `is_allowed_user()` used in RLS policies on every table.
- **Dynamic Settings Tables & CRUD UI:**
  1. **`accounts`:** `id`, `name`, `kind` (`operating` | `platform_wallet` | `petty_cash`), `payment_method` (`کارت‌خوان (پوز)` | `کارت‌به‌کارت` | `پرداخت آنلاین پلتفرم` | `تنخواه` | `سایر`), `tax_status` (`مشمول مالیات` | `غیرمشمول`), `platform_code` (nullable: `snappfood` | `tapsifood`), `is_active`, `notes`.
     - Zero hardcoded personal bank names in migrations. Start empty with a clear onboarding prompt in Settings.
  2. **`sales_channels`:** `id`, `name` (unique), `platform_code` (nullable: `in_person` | `snappfood` | `tapsifood`), `default_commission_pct` (NUMERIC, default `0`), `is_active`.
     - Seed only generic defaults (`حضوری`, `اسنپ‌فود`, `تپسی‌فود`); user can add/edit channels without migrations.
  3. **`app_settings`:** Key-value or single-row config storing `tax_reserve_rate` (default `0.12`) and `default_working_days` (default `30`).

## Acceptance Criteria
- Unauthenticated or non-allowlisted requests to Supabase return 0 rows on every table.
- User can log in, navigate all placeholder pages in RTL Persian, and create/edit/deactivate accounts, channels, and app settings.
