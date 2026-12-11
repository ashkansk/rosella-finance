# PRD 03: Orders, Multi-Item Sales, Discounts & Gifts

## Goal
Record daily orders with per-item variable discounts, multi-item gifts, redeemed cashback, dynamic platform commissions, and own-courier tracking.

## Requirements
- **Schema (`orders` + `order_items`):**
  - `orders`: `id`, `order_code` (unique, e.g. `ORD-0001`, `SF-...`, `TF-...`), `order_date` (ISO DATE), `channel_id` (FK to `sales_channels`), `service_type` (`سالن (حضوری)` | `بیرون‌بر (حضوری)` | `پیک پلتفرم` | `پیک مجموعه`), `account_id` (FK to `accounts` — restricted to `operating` or `platform_wallet`), `redeemed_cashback` (BIGINT, default `0`), `platform_commission` (BIGINT, default `0`), `delivery_income` (BIGINT, default `0`), `analytical_courier_cost` (BIGINT, default `0`), `is_aggregate` (BOOLEAN, default `false`), `notes`.
  - `order_items`: `id`, `order_id` (FK, cascade delete), `menu_item_id` (nullable FK for aggregate imports), `item_label` (snapshot text), `qty` (INT), `unit_price` (BIGINT snapshot), `unit_cogs` (BIGINT snapshot; auto-adds `packaging_cost` when `service_type != 'سالن (حضوری)'`), `discount_pct` (NUMERIC `0`–`100`).
- **Pure Calculation Module (`src/lib/finance/orders.ts`):**
  - Implement all line-item and order-level formulas exactly per `docs/DOMAIN.md` Section 2 (100% discount = `گیفت` with zero double-counting; `analytical_courier_cost` excluded from `net_receivable`).
- **Order Entry UI:**
  - Selecting `account_id` displays its derived `payment_method` and `tax_status`.
  - Add multiple line items with independent `discount_pct` and a quick "گیفت (100%)" toggle per line.
  - Pre-fill `platform_commission` suggestion from `channel.default_commission_pct` (fully editable per order).
  - Live summary bar: Gross Sales, Instant Discount, Net Sales, Gift Menu Value, Gift COGS, Net Receivable, and analytical courier delta (when `پیک مجموعه`).
- **Orders List View:**
  - Filter by Jalali date range, channel, service type, account, and search by `order_code`/notes.
  - Edit existing orders (e.g., to fill in actual commission or analytical courier cost later).

## Acceptance Criteria
- A single order supports mixed discounts (e.g., 15%, 10%, 0%) alongside multiple 100% gift items with zero double-counting.
- `analytical_courier_cost` never reduces `net_receivable`.
- Subsequent menu price or ingredient updates do not mutate historical `order_items` snapshots.
