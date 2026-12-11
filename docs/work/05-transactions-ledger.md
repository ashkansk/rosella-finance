# PRD 05: Expense Ledger, Mixed Receipts, Petty Cash & Settlements

## Goal
Track all non-sales money flows (COGS purchases, OpEx, courier payouts, staff meals, owner personal draws, capital injections, platform settlements, and petty-cash reimbursements) with strict P&L vs. Cash separation.

## Requirements
- **Dynamic Categories (`transaction_category` table):**
  - Fields: `id`, `name`, `tx_type` (PG enum per `DOMAIN.md`), `system_tag` (nullable PG enum: `courier_expense`), `is_active`, `created_at`, `updated_at`.
  - Seed sensible Persian defaults per `tx_type` (including a `هزینه پیک مجموعه` category with `system_tag = 'courier_expense'`). Full CRUD in Settings so users can add/rename categories freely.
- **Schema (`transaction` table):**
  - Fields: `id`, `tx_code` (auto `TX-0001`), `tx_date` (ISO DATE), `receipt_id` (nullable, e.g., `R-101`), `tx_type` (PG enum: `raw_materials` | `operating_expense` | `staff_meal` | `personal_draw` | `capital_injection` | `platform_settlement` | `petty_cash_reimbursement`), `category_id` (FK to `transaction_category`), `description`, `amount` (BIGINT > 0), `account_id` (FK to `account`), `counterparty_account_id` (nullable FK to `account`), `created_at`, `updated_at`.
- **Pure Calculation & Validation (`src/lib/finance/ledger.ts`):**
  - Compute `pnl_impact` and `cash_impact` per `docs/DOMAIN.md` Section 3.
  - Enforce guardrails:
    - Block `personal_draw` if `account.type === 'petty_cash'`.
    - Require `counterparty_account_id` (`type === 'platform_wallet'`) when `tx_type === 'platform_settlement'` (and `account.type === 'operating'`).
    - Require `counterparty_account_id` (`type === 'petty_cash'`) when `tx_type === 'petty_cash_reimbursement'` (and `account.type === 'operating'`).
- **Mixed-Receipt Split Entry Form:**
  - Enter Date, shared `receipt_id`, and Account once, then add 1 or more split lines (e.g., meat for lasagna -> `raw_materials`, meat for team lunch -> `staff_meal`).
  - Show a concise reminder when `petty_cash` is selected that personal household items must be omitted.
- **Ledger Table:**
  - Displays computed `اثر بر سود و زیان` and `اثر بر موجودی نقد` columns.
  - Filter by Jalali date range, `tx_type`, category, account, and `receipt_id`.

## Acceptance Criteria
- A mixed receipt saves multiple linked rows sharing `receipt_id`.
- `personal_draw` shows `0` P&L impact and `-amount` cash impact, and cannot be logged against a `petty_cash` account.
- `platform_settlement` adds cash to the chosen `operating` account and reduces the chosen `platform_wallet` receivable by the exact same amount.
