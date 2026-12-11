# PRD 04: SnappFood & TapsiFood Browser Import Pipeline

## Goal
Import real SnappFood and TapsiFood `.xlsx` exports directly in the browser with automatic deduplication, header normalization, and batch preview.

## Requirements
- **Client-Side Parsers (`src/lib/importers/` using `xlsx`):**
  1. **SnappFood Parser (`.xlsx`, supports dropping multiple 7-day files at once):**
     - Trim all header names before matching.
     - Maps: `کد سفارش` -> `SF-{code}`, `تاریخ` (Jalali -> ISO), `جمع کل اقلام سفارش` -> gross, `abs(تخفیف درصدی اقلام سفارش) + abs(تخفیف کوپن)` -> discount, `هزینه ارسال پیک` -> `delivery_income`.
     - Auto-detect `service_type`: `delivery_income > 0` -> `پیک مجموعه`, else `پیک پلتفرم`.
     - Create as `is_aggregate = true` order with 1 summary `order_items` row (`item_label = 'سفارش تجمیعی اسنپ‌فود'`).
  2. **TapsiFood Parser (`orders.xlsx`, sheet `Orders`):**
     - Trim all header names (handles trailing spaces like `'مبلغ پرداخت شده '`).
     - Filter strictly `وضعیت سفارش === 'موفق'` (skip `لغو شده` and report skipped count).
     - Maps: `شماره سفارش` -> `TF-{code}`, `تاریخ ثبت سفارش` (strip time, Jalali -> ISO), `مبلغ پرداخت شده` -> gross/net, `روش تحویل سفارش` (contains `مجموعه` -> `پیک مجموعه`, else `پیک پلتفرم`), `محصولات` -> `notes`.
     - Create as `is_aggregate = true` order with 1 summary `order_items` row (`item_label = 'سفارش تجمیعی تپسی‌فود'`).
- **Dynamic Account & Commission Mapping:**
  - Auto-select target `channel_id` and `account_id` by matching `platform_code` (`snappfood` / `tapsifood`), with dropdown overrides in the import preview screen.
  - Optional batch commission % input in preview (defaults to channel's `default_commission_pct`, editable before import).
- **Import Preview & Commit:**
  - Show counts: Ready to import, Duplicates skipped (matched against existing `orders.order_code`), Cancelled/invalid rows skipped.
  - Commit all valid new rows cleanly in a batch insert.

## Acceptance Criteria
- Dropping 3 weekly SnappFood `.xlsx` files merges and imports them in one batch.
- Re-uploading the same file imports 0 duplicate orders.
- Cancelled TapsiFood rows are skipped automatically.
