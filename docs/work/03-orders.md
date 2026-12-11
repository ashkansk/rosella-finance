# PRD 03: Orders, Multi-Item Sales, Discounts & Gifts

## Goal
Record daily orders with per-item variable discounts, multi-item gifts, redeemed cashback, dynamic platform commissions, and own-courier tracking.

## Requirements
- **Schema (`order` + `order_item`):**
  - `"order"`: `id`, `order_code` (unique, e.g. `ORD-0001`, `SF-...`, `TF-...`), `order_date` (ISO DATE), `channel_id` (FK to `sales_channel`), `service_type` (PG enum: `dine_in` | `takeaway` | `platform_courier` | `own_courier`), `payment_method` (PG enum: `pos` | `card_to_card` | `website` | `platform_online` | `cash` | `other`), `account_id` (FK to `account` — restricted to `operating` or `platform_wallet`), `redeemed_cashback` (BIGINT, default `0`), `platform_commission` (BIGINT, default `0`), `delivery_income` (BIGINT, default `0`), `analytical_courier_cost` (BIGINT, default `0`), `is_aggregate` (BOOLEAN, default `false`), `notes`, `created_at`, `updated_at`.
  - `order_item`: `id`, `order_id` (FK to `"order"`, cascade delete), `menu_item_id` (nullable FK to `menu_item` for aggregate imports), `item_label` (snapshot text), `qty` (INT), `unit_price` (BIGINT snapshot), `unit_cogs` (BIGINT snapshot; auto-adds `packaging_cost` when `service_type != 'dine_in'`), `discount_pct` (NUMERIC `0`–`100`), `created_at`.
- **Pure Calculation Module (`src/lib/finance/orders.ts`):**
  - Implement all line-item and order-level formulas exactly per `docs/DOMAIN.md` Section 2 (100% discount = gift with zero double-counting; `analytical_courier_cost` excluded from `net_receivable`).
- **Order Entry UI:**
  - Selecting `channel_id` pre-fills `account_id` from `channel.default_account_id` (if set) and `platform_commission` suggestion from `channel.default_commission_pct` (both editable per order).
  - User selects `payment_method` (`کارت‌خوان (پوز)`, `کارت‌به‌کارت`, `پرداخت آنلاین سایت`, `پرداخت آنلاین پلتفرم`, `نقدی`, `سایر`) and destination `account_id` (displays account `tax_status`).
  - Add multiple line items with independent `discount_pct` and a quick "گیفت (100%)" toggle per line.
  - Live summary bar: Gross Sales, Instant Discount, Net Sales, Gift Menu Value, Gift COGS, Net Receivable, and analytical courier delta (when `service_type === 'own_courier'`).
- **Orders List View:**
  - Filter by Jalali date range, channel, service type, account, and search by `order_code`/notes.
  - Edit existing orders (e.g., to fill in actual commission or analytical courier cost later).

## Acceptance Criteria
- A single order supports mixed discounts (e.g., 15%, 10%, 0%) alongside multiple 100% gift items with zero double-counting.
- `analytical_courier_cost` never reduces `net_receivable`.
- Subsequent menu price or ingredient updates do not mutate historical `order_item` snapshots.
