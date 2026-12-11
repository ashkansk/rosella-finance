# DOMAIN.md — Rosella Financial & Accounting Rules

This document is the single source of truth for all accounting invariants and KPI formulas. All calculations live as pure functions in `src/lib/finance/`.

## 1. Account Boundaries (Dynamic, Role-Driven)
All accounts are user-created in the `accounts` table. Business logic MUST check `account.kind` (never account names):

1. **`operating` (Operating Bank Accounts — POS / Card-to-Card / Other):**
   - Represents Rosella's liquid operating accounts.
   - Each account defines its own `payment_method` (`کارت‌خوان (پوز)` | `کارت‌به‌کارت` | `سایر`) and `tax_status` (`مشمول مالیات` | `غیرمشمول`).
   - Receives direct sales and platform settlements (`تسویه پلتفرم`).
2. **`platform_wallet` (Platform Receivables):**
   - Optional `platform_code` (`snappfood` | `tapsifood` | `null`) links importers automatically.
   - Holds unsettled delivery-platform revenue until settled into any `operating` account via `تسویه پلتفرم`. Balance reconciles to zero upon full settlement.
3. **`petty_cash` (Personal Cards / Owner Out-of-Pocket):**
   - **NEVER track personal bank balances or personal household groceries paid from personal cards.**
   - Only tracks how much Rosella owes back to the owner:
     `petty_cash_owed = SUM(business expenses paid via petty_cash) - SUM(تسویه تنخواه reimbursements)`.

## 2. Sales, Discounts, Gifts, Cashback & Courier Rules
- **Catalog has NO fixed discounts:** Discounts belong strictly to `order_items`, never `menu_items`.
- **Historical Snapshots:** Changing a menu price or ingredient cost later MUST NOT alter past `order_items` snapshots (`unit_price`, `unit_cogs`).
- **Per-Item Discounts & Multi-Item Gifts:**
  - Each line item has `discount_pct` (`0` to `100`).
  - If `discount_pct == 100`, row type is `گیفت`:
    - `instant_discount = 0`, `net_sales = 0` (prevents double-counting discount + gift)
    - `gift_menu_value = gross_sales`, `gift_cogs = unit_cogs * qty`
  - Otherwise row type is `فروش`:
    - `instant_discount = round(gross_sales * discount_pct / 100)`
    - `net_sales = gross_sales - instant_discount`
    - `gift_menu_value = 0`, `gift_cogs = 0`
- **Redeemed Cashback (`کش‌بک مصرف‌شده`):** Order-level amount. Logged ONLY on the order where a returning customer actually redeems cashback and the platform deducts it from settlement (never on the earning order).
- **Platform Commission (`کمیسیون پلتفرم`):** Dynamic order-level amount (varies by platform and whether `پیک مجموعه` or `پیک پلتفرم` is used).
- **Own Courier (`پیک مجموعه`) — Zero Double-Counting Rule:**
  - `delivery_income` (customer-paid delivery fee) is order-level and adds to `net_receivable`.
  - `analytical_courier_cost` on an order is **analytical-only** (for per-order courier P&L visibility) and is **NEVER** deducted from `net_receivable` or global P&L.
  - Actual courier payouts or courier-wallet top-ups are logged in `transactions` under `tx_type = 'هزینه جاری'` with a category tagged `system_tag = 'courier_expense'`. This ledger entry is the single source of truth for global P&L and cash balance.
- **Order Net Receivable Formula:**
  `net_receivable = SUM(item.net_sales) - redeemed_cashback - platform_commission + delivery_income`
- **Aggregate Imported Orders:** Platform exports often omit per-item prices. Orders support `is_aggregate = true` (single summary line with order-level gross/discount/net) alongside normal itemized orders.

## 3. Non-Sales Ledger (`transactions`) Dual-Impact Rules
All amounts are stored as **positive `BIGINT` integers**. Shared `receipt_id` (e.g., `R-101`) links split lines from mixed grocery/butcher receipts.

- **Fixed Accounting Types (`tx_type`):**
  `مواد اولیه`, `هزینه جاری`, `غذای پرسنل`, `برداشت شخصی`, `تزریق سرمایه`, `تسویه پلتفرم`, `تسویه تنخواه`.
- **Dynamic Subcategories (`transaction_categories`):**
  User-editable subcategories mapped to a `tx_type`, with optional `system_tag` (e.g., `courier_expense`) so analytics never depend on hardcoded Persian strings.
- **Personal Draws (`برداشت شخصی`):**
  ONLY allowed on `operating` accounts (when personal bills are paid from Rosella's operating accounts). Disallowed on `petty_cash` accounts.
- **P&L Impact (`pnl_impact`):**
  - `مواد اولیه`, `هزینه جاری`, `غذای پرسنل` -> `-amount`
  - `برداشت شخصی`, `تزریق سرمایه`, `تسویه پلتفرم`, `تسویه تنخواه` -> `0`
- **Cash / Balance Impact (`cash_impact`):**
  - `تزریق سرمایه` -> `+amount` on `account_id`
  - `تسویه پلتفرم` -> `+amount` on target `operating` `account_id`, AND `-amount` on source `platform_wallet` `counterparty_account_id`
  - `تسویه تنخواه` -> `-amount` on source `operating` `account_id`, AND `-amount` on `petty_cash` owed (`counterparty_account_id`)
  - All other types (`مواد اولیه`, `هزینه جاری`, `غذای پرسنل`, `برداشت شخصی`) -> `-amount` on `account_id` (for `petty_cash`, this increases amount owed to owner).

## 4. Key KPI Formulas
- **Total Promo Burden:** `Instant Discounts + Redeemed Cashback + Gift COGS`
- **Total Promo Burden %:** `Total Promo Burden / Gross Sales`
- **Effective Net Take % (per channel):** `(Net Sales - Redeemed Cashback - Platform Commission) / Gross Sales`
- **Break-Even Volume Lift %:** Given base gross margin `M = 1 - (Base COGS / Gross Sales)` and effective promo rate `d = Total Promo Burden / Gross Sales`:
  `BreakEvenLift = d / (M - d)` (if `M <= d`, promos lose money on every unit — display clear warning state).
- **Own Courier Net P&L:** `SUM(orders.delivery_income) - SUM(transactions.amount WHERE category.system_tag = 'courier_expense')`
- **Virtual Tax Reserve:** `SUM(Taxable Net Revenue) * app_settings.tax_reserve_rate` (default `12%`, user-configurable).
- **Cash Flow Scope:** Personal commitments (`تعهد شخصی`) exist ONLY in the Cash Flow Calendar to prevent bank overdrafts; they NEVER enter P&L.
