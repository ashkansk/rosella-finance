# DOMAIN.md — Rosella Financial & Accounting Rules

This document is the single source of truth for all accounting invariants and KPI formulas. All calculations live as pure functions in `src/lib/finance/`.

All PostgreSQL table names are **singular** and all PostgreSQL `ENUM` values are **English `snake_case`** (Persian labels shown in parentheses are UI display labels only).

## 1. Account Boundaries (Dynamic, Role-Driven)
All accounts are user-created in the `account` table. Business logic MUST check `account.type` (never account names). An `account` represents a financial bucket/bank/wallet — NOT a payment method (a single operating bank account can receive POS, card-to-card, online gateway, and platform settlement inflows).

1. **`operating` (حساب عملیاتی — Operating Bank / Cash Accounts):**
   - Represents Rosella's liquid operating accounts.
   - Each account defines its `tax_status` (`taxable` / `مشمول مالیات` | `non_taxable` / `غیرمشمول`).
   - Receives direct sales (POS, card-to-card, online website gateway, cash) and platform settlements (`platform_settlement`).
2. **`platform_wallet` (کیف‌پول / دریافتنی پلتفرم — Platform Receivables):**
   - Holds unsettled delivery-platform revenue (a receivable, not liquid cash yet) until settled into any `operating` account via `platform_settlement`. Balance reconciles to zero upon full settlement.
   - Linked from `sales_channel.default_account_id` (optional FK -> `account`) so importers and order forms know the default destination account without coupling accounts 1-to-1 to channels.
3. **`petty_cash` (تنخواه / کارت شخصی مالک — Owner Out-of-Pocket):**
   - **NEVER track personal bank balances or personal household groceries paid from personal cards.**
   - Only tracks how much Rosella owes back to the owner:
     `petty_cash_owed = SUM(business expenses paid via petty_cash) - SUM(petty_cash_reimbursement)`.

## 2. Sales, Discounts, Gifts, Cashback & Courier Rules
- **Catalog has NO fixed discounts:** Discounts belong strictly to `order_item`, never `menu_item`.
- **Historical Snapshots:** Changing a menu price or ingredient cost later MUST NOT alter past `order_item` snapshots (`unit_price`, `unit_cogs`).
- **Payment Method & Destination Account (`order`):**
  - Each `order` records both `payment_method` (`pos` | `card_to_card` | `website` | `platform_online` | `cash` | `other`) and `account_id` (destination `operating` or `platform_wallet` account).
- **Service Type (`order.service_type`):**
  - `dine_in` (`سالن (حضوری)`) | `takeaway` (`بیرون‌بر (حضوری)`) | `platform_courier` (`پیک پلتفرم`) | `own_courier` (`پیک مجموعه`).
- **Per-Item Discounts & Multi-Item Gifts:**
  - Each line item has `discount_pct` (`0` to `100`).
  - If `discount_pct == 100`, row type is gift (`گیفت`):
    - `instant_discount = 0`, `net_sales = 0` (prevents double-counting discount + gift)
    - `gift_menu_value = gross_sales`, `gift_cogs = unit_cogs * qty`
  - Otherwise row type is sale (`فروش`):
    - `instant_discount = round(gross_sales * discount_pct / 100)`
    - `net_sales = gross_sales - instant_discount`
    - `gift_menu_value = 0`, `gift_cogs = 0`
- **Redeemed Cashback (`کش‌بک مصرف‌شده`):** Order-level amount. Logged ONLY on the order where a returning customer actually redeems cashback and the platform deducts it from settlement (never on the earning order).
- **Platform Commission (`کمیسیون پلتفرم`):** Dynamic order-level amount (varies by channel and whether `own_courier` or `platform_courier` is used).
- **Own Courier (`own_courier` / `پیک مجموعه`) — Zero Double-Counting Rule:**
  - `delivery_income` (customer-paid delivery fee) is order-level and adds to `net_receivable`.
  - `analytical_courier_cost` on an order is **analytical-only** (for per-order courier P&L visibility) and is **NEVER** deducted from `net_receivable` or global P&L.
  - Actual courier payouts or courier-wallet top-ups are logged in `transaction` under `tx_type = 'operating_expense'` with a category tagged `system_tag = 'courier_expense'`. This ledger entry is the single source of truth for global P&L and cash balance.
- **Order Net Receivable Formula:**
  `net_receivable = SUM(item.net_sales) - redeemed_cashback - platform_commission + delivery_income`
- **Aggregate Imported Orders:** Platform exports often omit per-item prices. `order` supports `is_aggregate = true` (single summary line with order-level gross/discount/net) alongside normal itemized orders.

## 3. Non-Sales Ledger (`transaction`) Dual-Impact Rules
All amounts are stored as **positive `BIGINT` integers**. Shared `receipt_id` (e.g., `R-101`) links split lines from mixed grocery/butcher receipts.

- **Fixed Accounting Types (`tx_type` PG enum):**
  - `raw_materials` (`مواد اولیه`)
  - `operating_expense` (`هزینه جاری`)
  - `staff_meal` (`غذای پرسنل`)
  - `personal_draw` (`برداشت شخصی`)
  - `capital_injection` (`تزریق سرمایه`)
  - `platform_settlement` (`تسویه پلتفرم`)
  - `petty_cash_reimbursement` (`تسویه تنخواه`)
- **Dynamic Subcategories (`transaction_category`):**
  User-editable subcategories mapped to a `tx_type`, with optional `system_tag` (`courier_expense` | `null`) so analytics never depend on hardcoded Persian strings.
- **Personal Draws (`personal_draw` / `برداشت شخصی`):**
  ONLY allowed on `operating` accounts (when personal bills are paid from Rosella's operating accounts). Disallowed on `petty_cash` accounts.
- **P&L Impact (`pnl_impact`):**
  - `raw_materials`, `operating_expense`, `staff_meal` -> `-amount`
  - `personal_draw`, `capital_injection`, `platform_settlement`, `petty_cash_reimbursement` -> `0`
- **Cash / Balance Impact (`cash_impact`):**
  - `capital_injection` -> `+amount` on `account_id`
  - `platform_settlement` -> `+amount` on target `operating` `account_id`, AND `-amount` on source `platform_wallet` `counterparty_account_id`
  - `petty_cash_reimbursement` -> `-amount` on source `operating` `account_id`, AND `-amount` on `petty_cash` owed (`counterparty_account_id`)
  - All other types (`raw_materials`, `operating_expense`, `staff_meal`, `personal_draw`) -> `-amount` on `account_id` (for `petty_cash`, this increases amount owed to owner).

## 4. Key KPI Formulas
- **Total Promo Burden:** `Instant Discounts + Redeemed Cashback + Gift COGS`
- **Total Promo Burden %:** `Total Promo Burden / Gross Sales`
- **Effective Net Take % (per channel):** `(Net Sales - Redeemed Cashback - Platform Commission) / Gross Sales`
- **Break-Even Volume Lift %:** Given base gross margin `M = 1 - (Base COGS / Gross Sales)` and effective promo rate `d = Total Promo Burden / Gross Sales`:
  `BreakEvenLift = d / (M - d)` (if `M <= d`, promos lose money on every unit — display clear warning state).
- **Own Courier Net P&L:** `SUM("order".delivery_income) - SUM(transaction.amount WHERE category.system_tag = 'courier_expense')`
- **Virtual Tax Reserve:** `SUM(Taxable Net Revenue) * app_setting.estimated_income_tax_rate` (default `12%`, user-configurable safety buffer for estimated annual income tax).
- **Cash Flow Scope:** Personal commitments (`personal_obligation` / `تعهد شخصی`) exist ONLY in `cashflow_item` (Cash Flow Calendar) to prevent bank overdrafts; they NEVER enter P&L.
