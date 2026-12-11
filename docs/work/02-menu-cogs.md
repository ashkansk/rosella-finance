# PRD 02: Ingredients, Recipes & Menu Catalog (COGS)

## Goal
Manage raw ingredient unit prices and menu item recipes so unit COGS and Base Food Cost % recalculate dynamically with zero hardcoded discounts or rigid enums.

## Requirements
- **Ingredients (`ingredient` table):**
  - Fields: `id`, `name` (unique), `unit` (free-text/suggested list, e.g., گرم، عدد، میلی‌لیتر، بطری — not a rigid DB enum), `unit_price` (BIGINT Toman per unit), `created_at`, `updated_at`.
  - CRUD UI with fast inline price updates (shows live recalculation across affected menu items).
- **Menu Items (`menu_item` table):**
  - Fields: `id`, `code` (unique, e.g. `ITEM-01`), `name`, `variant` (nullable, e.g. بزرگ، متوسط، سالنی، بیرون‌بر), `category` (free-text/suggested list — not a rigid DB enum), `menu_price` (BIGINT), `packaging_cost` (BIGINT, default `0` — applied for takeaway/delivery), `is_active`, `created_at`, `updated_at`.
  - No fixed discount columns on `menu_item`.
- **Recipes (`recipe_item` table):**
  - Fields: `id`, `menu_item_id` (FK), `ingredient_id` (FK), `quantity` (NUMERIC), `created_at`, `updated_at`.
  - Clean recipe builder modal/drawer per menu item.
- **Live Calculated Fields (`src/lib/finance/cogs.ts`):**
  - `base_unit_cogs = ROUND(SUM(recipe_item.quantity * ingredient.unit_price))`
  - `takeaway_unit_cogs = base_unit_cogs + packaging_cost`
  - `base_food_cost_pct = base_unit_cogs / menu_price`
- **No Hardcoded Menu Data in Migrations:** Leave catalog empty on fresh install; optionally provide a simple CSV/JSON quick-import helper or clean "Add Item" flow.

## Acceptance Criteria
- Updating any ingredient price immediately recalculates `base_unit_cogs`, `takeaway_unit_cogs`, and `base_food_cost_pct` for every menu item using it.
- Adding a new category or measurement unit works directly from the UI without DB changes.
