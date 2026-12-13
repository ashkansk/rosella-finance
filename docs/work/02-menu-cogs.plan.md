# Plan — PRD 02: Ingredients, Packaging, Recipes, History & Pricing (COGS)

Target PRD: `docs/work/02-menu-cogs.md`  
Domain rules: `docs/DOMAIN.md`

---

## 1. Key Design Decisions Finalized

1. **Unified Ingredients & Variable Packaging (`ingredient.kind` + `recipe_item.usage_scope`):**
   - Packaging items (e.g., *Kraft Paper Bag with Handles*, *300ml Kraft Paper Bowl with Lid*, *Sauce Cup*) live in `public.ingredient` with `kind = 'packaging'` alongside `kind = 'food'`, sharing `code`, free-text `category`, optional free-text `brand`, free-text `unit`, `unit_price`, and price history.
   - `public.recipe_item` includes `usage_scope` (`'base' | 'takeaway'`):
     - `base_unit_cogs = ROUND(SUM(qty * unit_price WHERE usage_scope = 'base'))` — Dine-in (`سالن`) COGS.
     - `packaging_cost = ROUND(SUM(qty * unit_price WHERE usage_scope = 'takeaway'))` — dynamic packaging COGS (no static `menu_item.packaging_cost` column).
     - `takeaway_unit_cogs = base_unit_cogs + packaging_cost` — Takeaway (`بیرون‌بر`) & Delivery COGS.
2. **Dine-in (Salon Serve) vs. Takeaway Support:**
   - Every menu item computes and displays both **Dine-in (`base_unit_cogs`, `base_food_cost_pct`)** and **Takeaway/Delivery (`takeaway_unit_cogs`, `takeaway_food_cost_pct`)** costs against a single `menu_price`.
   - In PRD 03 (Orders), in-store orders choose `service_type = 'dine_in'` (`سالن`) or `'takeaway'` (`بیرون‌بر`), selecting `base_unit_cogs` vs. `takeaway_unit_cogs` automatically.
3. **Item-Level Pricing Coefficient (`target_cogs_multiplier`):**
   - Optional per-item coefficient on `menu_item` (e.g., `3.20` for lasagnas, different values per item/category).
   - Formula: `suggested_price = Math.round(base_unit_cogs * target_cogs_multiplier) + packaging_cost` *(multiplier applied strictly to food/base COGS; packaging added at `1×` cost)*.
   - `price_variance = menu_price - suggested_price` (example: `base = 500`, `packaging = 100`, `multiplier = 3.2` → `suggested_price = 1,700`; if `menu_price = 1,600` → `price_variance = -100`, clearly flagging selling below calculated price).
4. **Editable Point-in-Time History as Single Source of Truth (No Meta-Audit Table):**
   - Skip a separate "audit-of-audit" table (`history of history`) to avoid over-engineering. Instead, keep 3 lightweight, editable `effective_date DATE` history tables (`ingredient_price_history`, `recipe_history`, `menu_item_price_history`), each carrying `updated_at` to indicate if a row was later corrected.
   - **No cached COGS columns on `recipe_history`:** `items_snapshot` stores only structure (`{ ingredient_id, ingredient_name, unit, quantity, usage_scope }`), so historical COGS is always computed dynamically from the `recipe_history` active on date `D` × `ingredient_price_history` active on date `D` vs. `menu_item_price_history` active on date `D`.
   - **Typo corrections auto-reflect everywhere:** Fixing a mistaken past price or recipe row immediately updates historical COGS, profit timelines, and PRD 03+ itemized order P&L reports without stale duplicate cost data, while adding a new entry with a newer `effective_date` never alters past dates.
5. **Batch & Single Price Updates:**
   - Supports both a **Batch Price Update modal** (`BatchPriceUpdateModal.tsx` — 1 `effective_date` + shared `note`, updating 1 or more ingredients/packaging items & optional `brand` with live COGS impact preview before confirming) AND quick inline single-item price editing.
6. **Dynamic Category/Channel Discounts (`discount_rule`):**
   - Deferred to **PRD 03 (Orders)** where `service_type` and Order Entry live (never stored as fixed discounts on `menu_item`).

---

## 2. Database Migration, RLS Policies & Grants

Single append-only, idempotent SQL migration: `supabase/migrations/003_menu_cogs.sql`  
*(Follows `AGENTS.md`: singular table names, English `snake_case` PG enums for logic-bearing fields only, `BIGINT` Toman integers, ISO `DATE` for `effective_date`, `created_at` + `updated_at` with `public.set_updated_at()`, RLS via `public.is_allowed_user()`, explicit `authenticated` `GRANT`s only, zero hardcoded seed data.)*

### 2.1 PostgreSQL Enum Types
- `public.ingredient_kind`: `('food', 'packaging')`
- `public.recipe_usage_scope`: `('base', 'takeaway')`

*(Free-text with UI `<datalist>` suggestions — NOT DB enums: `ingredient.unit`, `ingredient.category`, `ingredient.brand`, `menu_item.category`.)*

### 2.2 Tables
1. **`public.ingredient`**
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `code TEXT NULL UNIQUE CHECK (code IS NULL OR char_length(trim(code)) > 0)` *(auto-suggested `ING-01`, LTR)*
   - `name TEXT NOT NULL UNIQUE CHECK (char_length(trim(name)) > 0)`
   - `kind public.ingredient_kind NOT NULL DEFAULT 'food'`
   - `category TEXT NOT NULL DEFAULT ''`
   - `brand TEXT NOT NULL DEFAULT ''` *(synced with latest `ingredient_price_history`)*
   - `unit TEXT NOT NULL CHECK (char_length(trim(unit)) > 0)`
   - `unit_price BIGINT NOT NULL CHECK (unit_price >= 0)` *(synced with latest `ingredient_price_history`)*
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`

2. **`public.ingredient_price_history`**
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `ingredient_id UUID NOT NULL REFERENCES public.ingredient(id) ON DELETE CASCADE`
   - `unit_price BIGINT NOT NULL CHECK (unit_price >= 0)`
   - `brand TEXT NOT NULL DEFAULT ''`
   - `effective_date DATE NOT NULL DEFAULT CURRENT_DATE`
   - `note TEXT NOT NULL DEFAULT ''`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - Index: `idx_ingredient_price_history_lookup (ingredient_id, effective_date DESC, created_at DESC)`

3. **`public.menu_item`**
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `code TEXT NOT NULL UNIQUE CHECK (char_length(trim(code)) > 0)` *(auto-suggested `ITEM-01`, LTR)*
   - `name TEXT NOT NULL CHECK (char_length(trim(name)) > 0)`
   - `variant TEXT NULL CHECK (variant IS NULL OR char_length(trim(variant)) > 0)`
   - `category TEXT NOT NULL CHECK (char_length(trim(category)) > 0)`
   - `menu_price BIGINT NOT NULL CHECK (menu_price >= 0)` *(synced with latest `menu_item_price_history`)*
   - `target_cogs_multiplier NUMERIC(5,2) NULL CHECK (target_cogs_multiplier IS NULL OR target_cogs_multiplier > 0)`
   - `is_active BOOLEAN NOT NULL DEFAULT true`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`

4. **`public.menu_item_price_history`**
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `menu_item_id UUID NOT NULL REFERENCES public.menu_item(id) ON DELETE CASCADE`
   - `menu_price BIGINT NOT NULL CHECK (menu_price >= 0)`
   - `effective_date DATE NOT NULL DEFAULT CURRENT_DATE`
   - `note TEXT NOT NULL DEFAULT ''`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - Index: `idx_menu_item_price_history_lookup (menu_item_id, effective_date DESC, created_at DESC)`

5. **`public.recipe_item`** *(current active recipe & takeaway packaging lines)*
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `menu_item_id UUID NOT NULL REFERENCES public.menu_item(id) ON DELETE CASCADE`
   - `ingredient_id UUID NOT NULL REFERENCES public.ingredient(id) ON DELETE RESTRICT`
   - `usage_scope public.recipe_usage_scope NOT NULL DEFAULT 'base'`
   - `quantity NUMERIC(12,4) NOT NULL CHECK (quantity > 0)`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `UNIQUE (menu_item_id, ingredient_id, usage_scope)`
   - Indexes: `idx_recipe_item_menu_item_id (menu_item_id)`, `idx_recipe_item_ingredient_id (ingredient_id)`

6. **`public.recipe_history`** *(point-in-time recipe versions; no cached COGS columns)*
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `menu_item_id UUID NOT NULL REFERENCES public.menu_item(id) ON DELETE CASCADE`
   - `effective_date DATE NOT NULL DEFAULT CURRENT_DATE`
   - `items_snapshot JSONB NOT NULL` *(array of `{ ingredient_id, ingredient_name, unit, quantity, usage_scope }`)*
   - `note TEXT NOT NULL DEFAULT ''`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - Index: `idx_recipe_history_lookup (menu_item_id, effective_date DESC, created_at DESC)`

### 2.3 Triggers, RLS & Grants
- Attach `public.set_updated_at()` `BEFORE UPDATE` trigger to all 6 tables.
- Enable RLS (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`) on all 6 tables.
- Explicit `SELECT`, `INSERT`, `UPDATE`, `DELETE` policies on all 6 tables for `TO authenticated USING (public.is_allowed_user()) WITH CHECK (public.is_allowed_user())`.
- Explicit least-privilege `GRANT SELECT, INSERT, UPDATE, DELETE` on all 6 tables to `authenticated` only (zero grants to `anon` or `PUBLIC`).

---

## 3. Files to Create or Modify

### Database Migration
- **Create** `supabase/migrations/003_menu_cogs.sql`

### Pure Finance Types & COGS/Pricing Engine (`src/lib/finance/`)
- **Modify** `src/lib/finance/types.ts` — add `IngredientKind`, `RecipeUsageScope`, label maps, row/input types (`Ingredient`, `IngredientPriceHistory`, `MenuItem`, `MenuItemPriceHistory`, `RecipeItem`, `RecipeHistory`, `RecipeHistorySnapshotItem`), `MenuItemCogsSummary`, and `ProfitTimelineEntry`.
- **Create** `src/lib/finance/cogs.ts` — pure live, pricing, point-in-time, and profit-timeline functions:
  - `calculateRecipeLineCost(quantity, unitPrice)`
  - `calculateSuggestedPrice(baseUnitCogs, packagingCost, multiplier)` -> `Math.round(baseUnitCogs * multiplier) + packagingCost`
  - `calculateMenuItemCogs(menuItem, recipeItems, ingredientsById)` -> `{ baseUnitCogs, packagingCost, takeawayUnitCogs, menuPrice, suggestedPrice, priceVariance, effectiveMultiplier, baseFoodCostPct, takeawayFoodCostPct, grossMarginBase, grossMarginTakeaway, baseLineCount, packagingLineCount }`
  - `calculateAllMenuCogs(menuItems, recipeItems, ingredients)`
  - `getAffectedMenuItemIds(ingredientId, recipeItems)`
  - `getLatestEntry(history)` / `getEntryAsOf(history, asOfIsoDate)`
  - `calculateMenuItemCogsAsOf(menuItem, asOfIsoDate, recipeHistory, menuPriceHistory, ingredientPriceHistoryById, currentIngredientsById)`
  - `buildMenuItemProfitTimeline(menuItem, recipeHistory, menuPriceHistory, ingredientPriceHistoryById, ingredientsById)`
  - `suggestNextCode(prefix, existingCodes)` (works for `ING-01` and `ITEM-01`)
- **Create** `src/lib/finance/cogs.test.ts` — unit tests for dual-scope COGS rounding, `500 * 3.2 + 100 = 1,700` & `-100` variance, zero-price/null-multiplier safety, live ripple, `asOfDate` lookup, typo correction without overwriting newer prices, and `buildMenuItemProfitTimeline`.

### Data Hooks (`src/hooks/`)
- **Create** `src/hooks/useMenuCogs.ts` — React Query queries and mutations:
  - Queries: `useIngredients()`, `useAllIngredientPriceHistory()`, `useMenuItems()`, `useAllMenuItemPriceHistory()`, `useRecipeItems()`, `useAllRecipeHistory()`.
  - Mutations keep `ingredient` (`unit_price`, `brand`), `menu_item` (`menu_price`), and `recipe_item` synced to the latest effective history row on every insert, edit, or delete.

### UI Components & Page (`src/components/menu/`, `src/pages/`)
- **Create** `src/components/menu/BatchPriceUpdateModal.tsx` — 1 `effective_date` + shared `note`, update 1+ ingredients/packaging items & optional `brand` with live COGS impact preview before confirming.
- **Create** `src/components/menu/IngredientPriceHistoryModal.tsx` — chronological history with inline edit (typo correction) and delete (blocked if sole entry remains).
- **Create** `src/components/menu/IngredientsSection.tsx` — filters, inline single-item price edit + live COGS impact preview, batch price update trigger, and delete protection (`ON DELETE RESTRICT`).
- **Create** `src/components/menu/MenuItemsSection.tsx` — filters, optional **"مشاهده در تاریخ..."** (`JalaliDateInput`) historical inspection mode, Dine-in (`base_unit_cogs` / `base_food_cost_pct`) & Takeaway (`packaging_cost` / `takeaway_unit_cogs` / `takeaway_food_cost_pct`) columns, suggested price & variance display, and soft deactivation.
- **Create** `src/components/menu/MenuItemDrawer.tsx` — 3 tabs:
  1. **رسپی و بسته‌بندی** (`base` + `takeaway` scopes, `effective_date` + `note`, live COGS/suggested price footer)
  2. **قیمت منو و ضریب** (`target_cogs_multiplier` with live `base × multiplier + packaging` preview, add/edit/delete `menu_item_price_history`)
  3. **روند تغییرات سود و تاریخچه** (chronological profit & cost timeline + editable past `recipe_history` entries)
- **Create** `src/pages/MenuPage.tsx` — 2-tab page (`منو و بهای تمام‌شده` | `مواد اولیه و بسته‌بندی`) + compact summary strip.
- **Modify** `src/App.tsx` — wire `/menu` route to `MenuPage`.

---

## 4. Key Validations & Edge Cases

1. **Sync Invariant:** Any insert/edit/delete on `ingredient_price_history`, `menu_item_price_history`, or `recipe_history` automatically re-syncs the corresponding current table (`ingredient`, `menu_item`, `recipe_item`) to the latest effective row (`effective_date DESC, created_at DESC`), so backdated entries never overwrite newer values.
2. **Pricing Coefficient Formula:** `suggested_price = Math.round(base_unit_cogs * target_cogs_multiplier) + packaging_cost`; `price_variance = menu_price - suggested_price`. Multiplier validated `> 0` (up to 2 decimals, Persian/Arabic digits normalized).
3. **Referential & Deletion Safety:** Deleting an ingredient/packaging item used in `recipe_item` is blocked in UI and DB (`ON DELETE RESTRICT`). Deleting the sole remaining price history row is blocked in UI. Menu items use soft deactivation (`is_active = false`).
4. **Input Normalization:** Toman inputs use `parseTomanInput`; decimal inputs (`quantity`, `target_cogs_multiplier`) normalize Persian/Arabic digits and validate strictly.

---

## 5. Manual Verification Checklist

### Migration & Security
- [ ] Push `supabase/migrations/003_menu_cogs.sql` (applied via Supabase GitHub integration) and confirm all 6 tables and 2 enums exist with RLS enabled and `authenticated` grants only.
- [ ] Confirm fresh catalog starts empty and unauthenticated/non-allowlisted callers get zero access.

### Automated Checks
- [ ] `npm run test` passes all existing tests plus `src/lib/finance/cogs.test.ts` (dual-scope COGS, `500 * 3.2 + 100 = 1,700` suggested price & `-100` variance, as-of date lookup, typo correction, and profit change timeline).
- [ ] `npm run build` succeeds with zero TypeScript or Vite bundling errors.

### Functional Verification
- [ ] **Ingredients & Packaging CRUD:** Add food ingredients (with `ING-01`, `brand`, custom `category`, custom `unit`) and packaging items (*کیسه کرافت دسته‌دار*, *ظرف کرافت ۳۰۰ میل با درب*, *ظرف سس*).
- [ ] **Batch Price Update:** Open "ثبت تغییر قیمت گروهی", pick an `effective_date` + `note`, update 2–3 items (including a brand switch), preview COGS impact, confirm, and verify affected menu items recalculate immediately.
- [ ] **Menu Item, Recipe & Pricing Coefficient:** Create a menu item (`menu_price = 1,600`, `target_cogs_multiplier = 3.2`), add `base` food lines totaling `500` and `takeaway` packaging lines totaling `100`, and verify `suggested_price = 1,700` and `-100` under-priced variance display cleanly.
- [ ] **Typo Correction & Historical Lookup:** Edit a mistaken price in `ingredient_price_history` or a past `recipe_history` entry; verify the "مشاهده در تاریخ..." view and the item's **روند تغییرات سود و تاریخچه** timeline update immediately without altering newer prices.
- [ ] **Dine-in vs. Takeaway Display:** Verify every menu item displays separate Dine-in (`بهای سالنی` / `فودکاست سالنی`) and Takeaway (`بسته‌بندی` / `بهای بیرون‌بر` / `فودکاست بیرون‌بر`) values.
