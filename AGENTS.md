# AGENTS.md — Rosella Finance

## 1. Project Overview
Minimal, fast, serverless web app for managing the finances of **Rosella Lasagna Bar** (menu COGS, multi-channel sales/promos/gifts, platform imports, mixed-receipt expense ledger, platform settlements, cash-flow calendar, monthly targets, and executive P&L).
- **UI Language & Direction:** Persian (`fa-IR`), strictly RTL (`dir="rtl"`), using Vazirmatn font. Codes/IDs (`ORD-0001`, `R-101`, `SF-123`, `TX-0001`) and numbers remain LTR (`dir="ltr"`).
- **Domain Rules:** Always read `docs/DOMAIN.md` before planning or implementing any financial logic, schema, or calculation.

## 2. Tech Stack & Architectural Constraints
- **Frontend:** Vite + React + TypeScript + Tailwind CSS (minimal dependencies; no heavy global state managers — use React Query or lightweight hooks).
- **Backend (Serverless):** Supabase (PostgreSQL + Supabase Auth + Row-Level Security). No custom Node/Express server.
- **Dates:** Store all dates in PostgreSQL as ISO `DATE` (`YYYY-MM-DD`). Display and accept user input in **Jalali (Shamsi)** (`YYYY/MM/DD`) using a lightweight utility (`jalaali-js` or `date-fns-jalali`).
- **Currency:** Iranian Toman (`تومان`). Store ALL monetary amounts as **PostgreSQL `BIGINT` integers** (never floats). Format with thousand separators (`#,##0`) and LTR numeric alignment.
- **Modularity:** Keep pure financial calculation functions in `src/lib/finance/` (decoupled from UI/DB) so this module can later merge into Rosella's core platform.
- **Anti-Overengineering Rule:** Build only what the active PRD specifies. No multi-tenancy, no complex RBAC matrices, no premature abstractions.
- **Database Schema Conventions:**
  - **Singular table names:** ALL PostgreSQL table names MUST be singular (non-plural), e.g., `allowed_user`, `account`, `sales_channel`, `app_setting`, `"order"` (quote reserved SQL keywords like `"order"` in raw SQL migrations).
  - **English PostgreSQL enums:** ALL fixed enums MUST be defined as PostgreSQL `ENUM` types using English `snake_case` values (never Persian strings in DB columns). Map English enum codes to Persian (`fa-IR`) display labels in `src/lib/finance/`.
  - **Standard timestamps:** Every table includes `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`; mutable tables also include `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- **Separation of Logic & Appearance:** Keep UI clean, neutral, and functional. Do **not** invent custom color systems, theming, or custom highlighting rules — visual styling, custom colors, and advanced report highlighting will be planned separately in a later phase.

## 3. Mandatory Workflow (PRD -> Plan -> Approve -> Implement)
Strictly follow this 4-step loop for every PRD in `docs/prds/`:

1. **PLAN:** When asked to plan a PRD (e.g., `docs/prds/0X-name.md`), read `AGENTS.md`, `docs/DOMAIN.md`, and the target PRD. Create a concise plan file **right beside the PRD** named `docs/prds/0X-name.plan.md` covering:
   - Database migrations and RLS policies needed
   - Files to create or modify
   - Key calculation logic, validations, and edge cases
   - Manual verification checklist
2. **STOP & WAIT:** After creating or updating the `.plan.md` file, **do NOT write application code or run migrations yet.** Wait for the user to review, refine, and explicitly approve the plan.
3. **IMPLEMENT:** Only after explicit user approval (e.g., "approved", "implement", "go ahead"), execute the approved `.plan.md` cleanly and verify typecheck/build (`npm run build`).
4. **VERIFY:** Report completion against the PRD's acceptance criteria and note any manual steps required (e.g., applying SQL migrations in Supabase).

## 4. Non-Negotiable Security Rules
- **RLS on every table:** Every SQL migration creating a table MUST enable Row-Level Security (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`) and restrict `SELECT/INSERT/UPDATE/DELETE` strictly to authenticated users whose email exists in the `allowed_user` table (via a reusable SQL helper function `is_allowed_user()`).
- **No public signup UI:** Login screen only (Email + Password). Public signups must be disabled in Supabase Auth.
- **No hardcoded user emails or secrets:** Never hardcode personal emails, bank account names, or secrets in code or SQL migrations. Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` may exist in frontend `.env`.
- **Client-side file parsing:** Parse platform `.xlsx` exports strictly in the browser (`xlsx` library). Never send raw files to external APIs.

## 5. No-Hardcoding Rule
Never hardcode business-specific master data in code or SQL logic:
- **User-managed in DB:** Allowed user emails, financial accounts, transaction subcategories, sales channels, menu items, ingredients, recipes, `estimated_income_tax_rate`, default commission %, and monthly targets.
- **System-level fixed enums (logic-bearing only, English `snake_case` PG `ENUM`s):** `account.type`, `account.tax_status`, `sales_channel.code`, `order.service_type`, `order.payment_method`, `transaction.tx_type`, `transaction_category.system_tag`, `cashflow_item.bucket`, and `cashflow_item.status`. All business logic must branch on these semantic codes, never on display names.
