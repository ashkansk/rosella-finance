# PRD 05: Expense Ledger, Mixed Receipts, Petty Cash & Settlements

## Goal
Track all non-sales money flows (COGS purchases, OpEx, courier payouts, staff meals, owner personal draws, capital injections, platform settlements, and petty-cash reimbursements) with strict P&L vs. Cash separation.

## Requirements
- **Dynamic Categories (`transaction_categories` table):**
  - Fields: `id`, `name`, `tx_type`, `system_tag` (nullable: `courier_expense` | `null`), `is_active`.
  - Seed sensible Persian defaults per `tx_type` (including a `هزینه پیک مجموعه` category with `system_tag = 'courier_expense'`). Full CRUD in Settings so users can add/rename categories freely.
- **Schema (`transactions` table):**
  - Fields: `id`, `tx_code` (auto `TX-0001`), `tx_date` (ISO DATE), `receipt_id` (nullable, e.g., `R-101`), `tx_type` (fixed accounting enum per `DOMAIN.md`), `category_id` (FK to `transaction_categories`), `description`, `amount` (BIGINT > 0), `account_id` (FK to `accounts`), `counterparty_account_id` (nullable FK to `accounts`).
- **Pure Calculation & Validation (`src/lib/finance/ledger.ts`):**
  - Compute `pnl_impact` and `cash_impact` per `docs/DOMAIN.md` Section 3.
  - Enforce guardrails:
    - Block `برداشت شخصی` if `account.kind === 'petty_cash'`.
    - Require `counterparty_account_id` (`kind === 'platform_wallet'`) when `tx_type === 'تسویه پلتفرم'` (and `account.kind === 'operating'`).
    - Require `counterparty_account_id` (`kind === 'petty_cash'`) when `tx_type === 'تسویه تنخواه'` (and `account.kind === 'operating'`).
- **Mixed-Receipt Split Entry Form:**
  - Enter Date, shared `receipt_id`, and Account once, then add 1 or more split lines (e.g., meat for lasagna -> `مواد اولیه`, meat for team lunch -> `غذای پرسنل`).
  - Show a concise reminder when `petty_cash` is selected that personal household items must be omitted.
- **Ledger Table:**
  - Displays computed `اثر بر سود و زیان` and `اثر بر موجودی نقد` columns.
  - Filter by Jalali date range, `tx_type`, category, account, and `receipt_id`.

## Acceptance Criteria
- A mixed receipt saves multiple linked rows sharing `receipt_id`.
- `برداشت شخصی` shows `0` P&L impact and `-amount` cash impact, and cannot be logged against a `petty_cash` account.
- `تسویه پلتفرم` adds cash to the chosen `operating` account and reduces the chosen `platform_wallet` receivable by the exact same amount.
