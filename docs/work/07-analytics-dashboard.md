# PRD 07: Executive P&L, Promo/Courier Analytics, Balances & Backup

## Goal
Deliver the core financial control center: true P&L, promo/gift profitability analyzer, own-courier P&L, live dynamic account balances, virtual tax reserve, and full local backup export.

## Requirements
- **Date Range Selector:** Jalali Month selector + custom Jalali range (defaults to current Jalali month).
- **Section 1 — True P&L Summary:**
  - Gross Sales, Instant Discounts, Net Sales, COGS (toggle between Actual Ledger COGS from `raw_materials` vs. Estimated Order COGS), Gross Profit & %, OpEx (grouped by dynamic category, plus Platform Commissions), Staff Meals, **Net Operating Profit**.
  - Informational line below P&L: `برداشت شخصی مالک` (`personal_draw`, clearly separated; does not affect Net Operating Profit).
- **Section 2 — Promo & Gift Profitability Analyzer (Grouped Dynamically by `sales_channel`):**
  - Columns: Gross Sales, Instant Discounts, Redeemed Cashback, Gift Menu Value, Gift COGS, **Total Promo Burden %**, **Effective Net Take %**, and **Break-Even Volume Lift %** (using `docs/DOMAIN.md` Section 4 formula, with explicit warning if margin <= promo rate).
- **Section 3 — Own Courier (`own_courier` / `پیک مجموعه`) P&L Card:**
  - Customer Delivery Fees Collected (`SUM("order".delivery_income)`) vs. Actual Courier OpEx Paid (`SUM(transaction.amount)` where `category.system_tag = 'courier_expense'`) -> Net Courier Profit/Loss.
- **Section 4 — Liquidity, Receivables & Petty Cash (Two Separate Cards, 100% Dynamic):**
  - **Rosella Cash & Receivables:** Dynamically lists every active `operating` and `platform_wallet` account with its live balance.
  - **Petty Cash Owed:** Dynamically lists every active `petty_cash` account showing how much Rosella owes back.
- **Section 5 — Virtual Tax Reserve & Data Sovereignty:**
  - Computes `SUM(Taxable Revenue) * app_setting.estimated_income_tax_rate` (displaying the active rate with a link to edit in Settings).
  - One-click **Export Full Backup (JSON)** downloading all user tables locally (optional CSV export per table).

## Acceptance Criteria
- Every KPI matches `docs/DOMAIN.md` with zero double-counting of courier costs, personal draws, or gift discounts.
- Adding a new account, channel, or category in Settings automatically appears in Dashboard breakdowns with zero code changes.
- Full backup downloads cleanly and contains all tables.
