# PRD 06: Cash Flow Calendar & Monthly Target Tracker

## Goal
Provide 30–60 day forward liquidity visibility (preventing check overdrafts) and daily sales pacing toward any user-defined monthly free-cash target.

## Requirements
- **Cash Flow Calendar (`cashflow_items` table):**
  - Fields: `id`, `due_date` (ISO DATE), `title`, `bucket` (`تعهد رستوران` | `تعهد شخصی` | `ورودی نقدی`), `priority` (`1` | `2` | `3`), `amount` (BIGINT > 0), `status` (`در انتظار` | `انجام شد`), `notes`.
  - Starting Operating Cash Balance defaults to live sum of active `operating` accounts (with optional manual override for what-if planning).
  - Chronological table calculating running `موجودی پیش‌بینی‌شده`; clearly flag negative projected balances.
  - Filter toggle: "فقط رستوران" vs "همه (شامل تعهد شخصی)" — personal items remain strictly isolated here and never enter P&L.
- **Monthly Target Tracker (`monthly_targets` table):**
  - Fields: `id`, `jalali_year` (INT), `jalali_month` (INT 1–12), `free_cash_target` (BIGINT), `contribution_margin_override` (nullable NUMERIC), `working_days` (INT, defaults from `app_settings.default_working_days`). Unique on `(jalali_year, jalali_month)`.
  - Pure pacing engine (`src/lib/finance/targets.ts`) reading actual sales from `orders` for the selected Jalali month:
    - Effective Margin = `contribution_margin_override` if set, else actual trailing Contribution Margin from DB (fallback prompt if no history yet).
    - `Monthly Sales Target = free_cash_target / effective_margin`
    - `Daily Target = Monthly Sales Target / working_days`
    - Daily table (days 1..N): Actual Daily Sales, Cumulative Actual, Cumulative Target, Variance, Month-End Run Rate, Required Daily Sales (Remaining Days).
  - Clean line chart (e.g., Recharts) plotting Cumulative Actual vs. Cumulative Target pace.

## Acceptance Criteria
- Any scheduled outflow causing projected balance < 0 is immediately flagged.
- Adding a new order immediately updates the current Jalali month's Run Rate and Required Daily Sales.
