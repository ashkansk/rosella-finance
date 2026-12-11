# Plan — PRD 01: Foundation, Auth, Security & Core Settings

Target PRD: `docs/work/01-foundation-auth.md`  
Domain rules: `docs/DOMAIN.md`

---

## 1. Database Migrations & RLS Policies

Single idempotent SQL migration: `supabase/migrations/001_foundation_auth_settings.sql`  
Follows `AGENTS.md` schema conventions: **singular table names**, **English `snake_case` PostgreSQL `ENUM` types**, and **`created_at` (plus `updated_at` on mutable tables) on every table**.

### 1.1 PostgreSQL Enum Types (English `snake_case`)
- `public.account_type`: `('operating', 'platform_wallet', 'petty_cash')`
- `public.tax_status`: `('taxable', 'non_taxable')`
- `public.channel_code`: `('in_store', 'website', 'snappfood', 'tapsifood')`
  *(Note: `payment_method` — `pos`, `card_to_card`, `website`, `platform_online`, `cash`, `other` — belongs on `"order"` in PRD 03, not `account`, because a single operating bank account can receive multiple payment methods.)*

### 1.2 Auth Allowlist & RLS Helper
- **`public.allowed_user`**
  - `email TEXT PRIMARY KEY CHECK (email = lower(trim(email)) AND char_length(email) > 0)`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
  - **Zero hardcoded emails** in migration; user inserts allowed emails manually in Supabase SQL Editor.
- **`public.is_allowed_user() RETURNS BOOLEAN`**
  - `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public`
  - Returns `true` iff `auth.uid() IS NOT NULL` and `lower(trim(COALESCE(auth.jwt() ->> 'email', '')))` exists in `public.allowed_user`.
  - `SECURITY DEFINER` prevents infinite RLS recursion when policies on `allowed_user` invoke `is_allowed_user()`.
  - `REVOKE ALL ON FUNCTION public.is_allowed_user() FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.is_allowed_user() TO authenticated, anon;`
- **`public.set_updated_at()`** trigger function for automatic `updated_at` updates.

### 1.3 Core Settings Tables
1. **`public.account`** (starts empty — zero hardcoded bank/personal names)
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `name TEXT NOT NULL UNIQUE CHECK (char_length(trim(name)) > 0)`
   - `type public.account_type NOT NULL`
   - `tax_status public.tax_status NOT NULL DEFAULT 'non_taxable'`
   - `is_active BOOLEAN NOT NULL DEFAULT true`
   - `notes TEXT NOT NULL DEFAULT ''`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
2. **`public.sales_channel`**
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `name TEXT NOT NULL UNIQUE CHECK (char_length(trim(name)) > 0)`
   - `code public.channel_code NULL` (optional semantic code for importers/defaults; `NULL` for custom channels)
   - `default_account_id UUID NULL REFERENCES public.account(id) ON DELETE SET NULL` (optional default destination account for orders/imports on this channel)
   - `default_commission_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (default_commission_pct >= 0 AND default_commission_pct <= 100)`
   - `is_active BOOLEAN NOT NULL DEFAULT true`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - Seed generic defaults (`ON CONFLICT (name) DO NOTHING`):
     - `('حضوری', 'in_store', 0)`
     - `('اسنپ‌فود', 'snappfood', 0)`
     - `('تپسی‌فود', 'tapsifood', 0)`
     *(User can add a website channel with `code = 'website'` anytime from Settings.)*
3. **`public.app_setting`** (single-row general config)
   - `id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id = true)`
   - `estimated_income_tax_rate NUMERIC(5,4) NOT NULL DEFAULT 0.1200 CHECK (estimated_income_tax_rate >= 0 AND estimated_income_tax_rate <= 1)`
     *(Configurable reserve % applied to taxable account net revenue on the PRD 07 dashboard as an income-tax safety buffer.)*
   - `default_working_days INTEGER NOT NULL DEFAULT 26 CHECK (default_working_days >= 1 AND default_working_days <= 31)`
     *(Simple scalar default for monthly open days — e.g. 26 when closed Fridays — used by PRD 06 to compute daily sales target from a monthly target; no shift/hours complexity.)*
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - Seed single row (`ON CONFLICT (id) DO NOTHING`): `(true, 0.1200, 26)`

*(Audit columns `created_by` / `updated_by` are omitted in v1 to keep the schema minimal.)*

### 1.4 Row-Level Security (Every Table)
Enable RLS (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`) on all 4 tables:
- `allowed_user`: `SELECT` allowed only when `public.is_allowed_user()`. No client `INSERT/UPDATE/DELETE` policies (managed strictly via Supabase SQL Editor / Dashboard).
- `account`, `sales_channel`: explicit `SELECT`, `INSERT`, `UPDATE`, `DELETE` policies for `TO authenticated USING (public.is_allowed_user()) WITH CHECK (public.is_allowed_user())`.
- `app_setting`: explicit `SELECT`, `INSERT`, `UPDATE` policies for `TO authenticated USING (public.is_allowed_user()) WITH CHECK (public.is_allowed_user())` (no `DELETE` policy to protect the singleton row).

---

## 2. Files to Create

### Project Bootstrap & Config
- `package.json` — Vite, React, TypeScript, Tailwind CSS, `@supabase/supabase-js`, `@tanstack/react-query`, `react-router-dom`, `jalaali-js`, `@fontsource/vazirmatn`, `lucide-react`, plus `vitest` (devDependency) for pure utility tests.
- `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `vite.config.ts`
- `index.html` — `<html lang="fa" dir="rtl">`, title `مدیریت مالی رزلا`
- `.env.example` — `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- `.gitignore` — `node_modules`, `dist`, `.env`, `.env.local`

### Database Migration
- `supabase/migrations/001_foundation_auth_settings.sql`

### Core Library & Pure Utilities (`src/lib/`)
- `src/lib/supabase.ts` — Supabase client + env validation helper (`isSupabaseConfigured`).
- `src/lib/finance/types.ts` — English enum unions (`AccountType`, `TaxStatus`, `ChannelCode`), Persian display label maps (`ACCOUNT_TYPE_LABELS`, `TAX_STATUS_LABELS`, `CHANNEL_CODE_LABELS`), and DB row types (`Account`, `SalesChannel`, `AppSetting`).
- `src/lib/jalali.ts` — Jalali ↔ ISO `YYYY-MM-DD` conversion (`isoToJalali`, `jalaliToIso`, `isValidJalali`, `todayIso`, `todayJalali`, `getJalaliMonthDays`, `JALALI_MONTH_NAMES`, `normalizeDigits`).
- `src/lib/format.ts` — Toman integer formatting/parsing (`formatToman`, `parseTomanInput`) and percentage helpers (`formatPercent`, `percentToRate`, `rateToPercent`).
- `src/lib/jalali.test.ts` & `src/lib/format.test.ts` — unit tests for Jalali conversions (including leap years), Persian/Arabic digit normalization, and integer Toman formatting/parsing.

### Auth & Data Hooks (`src/hooks/`)
- `src/hooks/useAuth.tsx` — `AuthProvider` + `useAuth()` managing Supabase session, `onAuthStateChange`, allowlist check against `allowed_user`, `signIn(email, password)`, and `signOut()`.
- `src/hooks/useSettings.ts` — React Query hooks for `account`, `sales_channel`, and `app_setting` (queries + create/update/toggle-active mutations with cache invalidation).

### UI Components (`src/components/`)
- `src/components/AppShell.tsx` — Clean neutral RTL layout with desktop sidebar + mobile drawer, 7 nav links (`داشبورد`, `فروش و سفارشات`, `ایمپورت`, `تراکنش‌ها`, `منو و بهای تمام‌شده`, `تقویم نقدینگی و تارگت`, `تنظیمات`), active route state, signed-in user email, and logout button.
- `src/components/ProtectedRoute.tsx` — Redirects unauthenticated users to `/login`; blocks authenticated non-allowlisted users with a clear Persian access-denied screen + sign-out button.
- `src/components/JalaliDateInput.tsx` — Controlled Jalali date input (`value: string` ISO `YYYY-MM-DD`, `onChange: (iso: string) => void`) with LTR `YYYY/MM/DD` typing (accepts Persian/English digits), validation, and a lightweight Jalali calendar popover with month/year navigation and "امروز" shortcut.
- `src/components/settings/AccountsSection.tsx` — Account list, empty-state onboarding prompt explaining the 3 accounting types, create/edit modal/form, and active/inactive toggle.
- `src/components/settings/ChannelsSection.tsx` — Sales channels list (showing `code`, optional default destination account, default commission %), create/edit form, and active/inactive toggle.
- `src/components/settings/AppSettingsSection.tsx` — Form for `estimated_income_tax_rate` (edited as `%`, stored as decimal `0..1`) and `default_working_days` (`1..31`) with clear Persian helper text.

### Pages & App Entry (`src/pages/`, `src/`)
- `src/pages/LoginPage.tsx` — Minimal centered RTL Email + Password login form (no signup UI).
- `src/pages/SettingsPage.tsx` — Clean tabbed/sectioned view of Accounts, Sales Channels, and General Settings.
- `src/pages/PlaceholderPage.tsx` — Clean neutral placeholder page reused by the 6 upcoming PRD routes.
- `src/index.css` — Tailwind CSS import + Vazirmatn font family + minimal neutral base styling.
- `src/App.tsx` — `QueryClientProvider`, `AuthProvider`, `BrowserRouter`, route definitions.
- `src/main.tsx` — React root mount importing `@fontsource/vazirmatn`.

---

## 3. Key Logic, Validations & Edge Cases

1. **Allowlist Auth Guard:**
   - After login and on session restore, query `allowed_user`; if 0 rows return, treat user as unauthorized (show Persian access-denied screen + sign-out button) rather than rendering empty pages.
2. **Account Type Validation & Defaults:**
   - `operating` (حساب عملیاتی): liquid bank/cash account; `tax_status` selectable (`taxable` / `non_taxable`).
   - `platform_wallet` (کیف‌پول پلتفرم): unsettled platform receivable; `tax_status` selectable.
   - `petty_cash` (تنخواه مالک): `tax_status` defaults to `non_taxable`; inline note per `DOMAIN.md` that personal cards only track business expenses owed back to the owner.
   - Soft deactivation (`is_active = false`) instead of hard delete to protect future `order` / `transaction` FKs.
   - Duplicate `name` (`23505`) mapped to Persian error ("نام واردشده تکراری است.").
3. **Channel Default Account Filtering:**
   - `sales_channel.default_account_id` dropdown only offers active `operating` and `platform_wallet` accounts (never `petty_cash`, since customer sales do not land in owner petty cash).
   - `default_commission_pct` validated to `0..100` (up to 2 decimals).
4. **App Settings Validation:**
   - `estimated_income_tax_rate`: UI percentage (`0`..`100`, e.g., `12`) converts to DB decimal (`0.1200`) using integer rounding (`Math.round(pct * 100) / 10000`) to avoid float precision artifacts.
   - `default_working_days`: integer `1..31`.
5. **Jalali Date & Toman Utilities:**
   - Normalize Persian (`۰-۹`) and Arabic (`٠-٩`) digits before parsing.
   - Validate via `jalaali-js` (`isValidJalaaliDate`) so invalid dates like `1404/12/30` (non-leap) or `1404/07/31` are rejected.
   - Pure integer `(year, month, day)` conversion with zero local-timezone UTC drift.
   - `formatToman` enforces integer values and LTR `tabular-nums` alignment.
6. **Missing `.env` Handling:**
   - Missing `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` displays a clear setup message instead of crashing.

---

## 4. Manual Verification Checklist

### Supabase Setup (Manual)
- [ ] Create Supabase project and disable **Allow new users to sign up** in Auth settings.
- [ ] Run `supabase/migrations/001_foundation_auth_settings.sql` in Supabase SQL Editor.
- [ ] Create an auth user in Supabase Auth (Email + Password) and insert their lowercase email into `public.allowed_user`.
- [ ] Create `.env` from `.env.example` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

### Automated Checks
- [ ] `npm run test` passes (`jalali.ts` and `format.ts` unit tests, including leap-year and Persian-digit cases).
- [ ] `npm run build` succeeds with zero TypeScript or Vite bundling errors.

### Functional & Security Verification
- [ ] **RLS (Unauthenticated):** Querying `account`, `sales_channel`, `app_setting`, `allowed_user` with anon key without a session returns `0` rows (writes rejected).
- [ ] **RLS (Non-allowlisted):** Logging in with a Supabase user not in `allowed_user` returns `0` rows and displays the Persian unauthorized screen.
- [ ] **Login & Logout:** Allowlisted user logs in via `/login` (no signup UI), session persists on refresh, and sign-out works cleanly.
- [ ] **RTL & Navigation:** All 7 navigation links render in RTL Persian with Vazirmatn font on desktop and mobile widths.
- [ ] **Accounts CRUD:** Empty-state onboarding prompt appears initially; user can create `operating`, `platform_wallet`, and `petty_cash` accounts, edit, deactivate/reactivate, and see duplicate-name validation.
- [ ] **Channels CRUD:** Seeded channels (`حضوری` / `in_store`, `اسنپ‌فود`, `تپسی‌فود`) appear; user can assign an optional default destination account, edit commission %, add a `website` channel, and deactivate/reactivate.
- [ ] **App Settings:** Default `12%` estimated income tax rate and `26` working days load, update, and persist across page reload.
