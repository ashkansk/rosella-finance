-- =============================================================================
-- Migration 003: Ingredients, Packaging, Recipes, History & Menu Catalog (COGS)
-- Rosella Finance
-- =============================================================================
-- Conventions:
--   - Singular table names (ingredient, ingredient_price_history, menu_item,
--     menu_item_price_history, recipe_item, recipe_history)
--   - English snake_case PostgreSQL ENUM types for logic-bearing columns
--   - Free-text unit/category/brand columns (no rigid DB enums)
--   - BIGINT for all Toman monetary amounts; ISO DATE for effective_date
--   - Row-Level Security enabled on every table via public.is_allowed_user()
--   - Least-privilege GRANTs for authenticated role only (zero anon/PUBLIC grants)
--   - Zero hardcoded ingredients or menu items
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. PostgreSQL Enum Types
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'ingredient_kind' AND n.nspname = 'public'
  ) THEN
    CREATE TYPE public.ingredient_kind AS ENUM (
      'food',
      'packaging'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'recipe_usage_scope' AND n.nspname = 'public'
  ) THEN
    CREATE TYPE public.recipe_usage_scope AS ENUM (
      'base',
      'takeaway'
    );
  END IF;
END
$$;

-- -----------------------------------------------------------------------------
-- 2. Ingredients, Packaging & Price History
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ingredient (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NULL UNIQUE CHECK (code IS NULL OR char_length(trim(code)) > 0),
  name TEXT NOT NULL UNIQUE CHECK (char_length(trim(name)) > 0),
  kind public.ingredient_kind NOT NULL DEFAULT 'food',
  category TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL CHECK (char_length(trim(unit)) > 0),
  unit_price BIGINT NOT NULL CHECK (unit_price >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_ingredient_set_updated_at ON public.ingredient;
CREATE TRIGGER trg_ingredient_set_updated_at
  BEFORE UPDATE ON public.ingredient
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.ingredient_price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ingredient_id UUID NOT NULL REFERENCES public.ingredient(id) ON DELETE CASCADE,
  unit_price BIGINT NOT NULL CHECK (unit_price >= 0),
  brand TEXT NOT NULL DEFAULT '',
  effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ingredient_price_history_lookup
  ON public.ingredient_price_history (ingredient_id, effective_date DESC, created_at DESC);

DROP TRIGGER IF EXISTS trg_ingredient_price_history_set_updated_at ON public.ingredient_price_history;
CREATE TRIGGER trg_ingredient_price_history_set_updated_at
  BEFORE UPDATE ON public.ingredient_price_history
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Menu Catalog & Menu Price History
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.menu_item (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (char_length(trim(code)) > 0),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  variant TEXT NULL CHECK (variant IS NULL OR char_length(trim(variant)) > 0),
  category TEXT NOT NULL CHECK (char_length(trim(category)) > 0),
  menu_price BIGINT NOT NULL CHECK (menu_price >= 0),
  target_cogs_multiplier NUMERIC(5,2) NULL
    CHECK (target_cogs_multiplier IS NULL OR target_cogs_multiplier > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_menu_item_set_updated_at ON public.menu_item;
CREATE TRIGGER trg_menu_item_set_updated_at
  BEFORE UPDATE ON public.menu_item
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.menu_item_price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_item_id UUID NOT NULL REFERENCES public.menu_item(id) ON DELETE CASCADE,
  menu_price BIGINT NOT NULL CHECK (menu_price >= 0),
  effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_menu_item_price_history_lookup
  ON public.menu_item_price_history (menu_item_id, effective_date DESC, created_at DESC);

DROP TRIGGER IF EXISTS trg_menu_item_price_history_set_updated_at ON public.menu_item_price_history;
CREATE TRIGGER trg_menu_item_price_history_set_updated_at
  BEFORE UPDATE ON public.menu_item_price_history
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Recipes & Point-in-Time Recipe History
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.recipe_item (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_item_id UUID NOT NULL REFERENCES public.menu_item(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES public.ingredient(id) ON DELETE RESTRICT,
  usage_scope public.recipe_usage_scope NOT NULL DEFAULT 'base',
  quantity NUMERIC(12,4) NOT NULL CHECK (quantity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (menu_item_id, ingredient_id, usage_scope)
);

CREATE INDEX IF NOT EXISTS idx_recipe_item_menu_item_id
  ON public.recipe_item (menu_item_id);

CREATE INDEX IF NOT EXISTS idx_recipe_item_ingredient_id
  ON public.recipe_item (ingredient_id);

DROP TRIGGER IF EXISTS trg_recipe_item_set_updated_at ON public.recipe_item;
CREATE TRIGGER trg_recipe_item_set_updated_at
  BEFORE UPDATE ON public.recipe_item
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.recipe_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_item_id UUID NOT NULL REFERENCES public.menu_item(id) ON DELETE CASCADE,
  effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
  items_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recipe_history_lookup
  ON public.recipe_history (menu_item_id, effective_date DESC, created_at DESC);

DROP TRIGGER IF EXISTS trg_recipe_history_set_updated_at ON public.recipe_history;
CREATE TRIGGER trg_recipe_history_set_updated_at
  BEFORE UPDATE ON public.recipe_history
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Row-Level Security Policies
-- -----------------------------------------------------------------------------

-- ingredient
ALTER TABLE public.ingredient ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ingredient_select ON public.ingredient;
CREATE POLICY ingredient_select
  ON public.ingredient FOR SELECT TO authenticated
  USING (public.is_allowed_user());

DROP POLICY IF EXISTS ingredient_insert ON public.ingredient;
CREATE POLICY ingredient_insert
  ON public.ingredient FOR INSERT TO authenticated
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS ingredient_update ON public.ingredient;
CREATE POLICY ingredient_update
  ON public.ingredient FOR UPDATE TO authenticated
  USING (public.is_allowed_user())
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS ingredient_delete ON public.ingredient;
CREATE POLICY ingredient_delete
  ON public.ingredient FOR DELETE TO authenticated
  USING (public.is_allowed_user());

-- ingredient_price_history
ALTER TABLE public.ingredient_price_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ingredient_price_history_select ON public.ingredient_price_history;
CREATE POLICY ingredient_price_history_select
  ON public.ingredient_price_history FOR SELECT TO authenticated
  USING (public.is_allowed_user());

DROP POLICY IF EXISTS ingredient_price_history_insert ON public.ingredient_price_history;
CREATE POLICY ingredient_price_history_insert
  ON public.ingredient_price_history FOR INSERT TO authenticated
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS ingredient_price_history_update ON public.ingredient_price_history;
CREATE POLICY ingredient_price_history_update
  ON public.ingredient_price_history FOR UPDATE TO authenticated
  USING (public.is_allowed_user())
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS ingredient_price_history_delete ON public.ingredient_price_history;
CREATE POLICY ingredient_price_history_delete
  ON public.ingredient_price_history FOR DELETE TO authenticated
  USING (public.is_allowed_user());

-- menu_item
ALTER TABLE public.menu_item ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS menu_item_select ON public.menu_item;
CREATE POLICY menu_item_select
  ON public.menu_item FOR SELECT TO authenticated
  USING (public.is_allowed_user());

DROP POLICY IF EXISTS menu_item_insert ON public.menu_item;
CREATE POLICY menu_item_insert
  ON public.menu_item FOR INSERT TO authenticated
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS menu_item_update ON public.menu_item;
CREATE POLICY menu_item_update
  ON public.menu_item FOR UPDATE TO authenticated
  USING (public.is_allowed_user())
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS menu_item_delete ON public.menu_item;
CREATE POLICY menu_item_delete
  ON public.menu_item FOR DELETE TO authenticated
  USING (public.is_allowed_user());

-- menu_item_price_history
ALTER TABLE public.menu_item_price_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS menu_item_price_history_select ON public.menu_item_price_history;
CREATE POLICY menu_item_price_history_select
  ON public.menu_item_price_history FOR SELECT TO authenticated
  USING (public.is_allowed_user());

DROP POLICY IF EXISTS menu_item_price_history_insert ON public.menu_item_price_history;
CREATE POLICY menu_item_price_history_insert
  ON public.menu_item_price_history FOR INSERT TO authenticated
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS menu_item_price_history_update ON public.menu_item_price_history;
CREATE POLICY menu_item_price_history_update
  ON public.menu_item_price_history FOR UPDATE TO authenticated
  USING (public.is_allowed_user())
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS menu_item_price_history_delete ON public.menu_item_price_history;
CREATE POLICY menu_item_price_history_delete
  ON public.menu_item_price_history FOR DELETE TO authenticated
  USING (public.is_allowed_user());

-- recipe_item
ALTER TABLE public.recipe_item ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS recipe_item_select ON public.recipe_item;
CREATE POLICY recipe_item_select
  ON public.recipe_item FOR SELECT TO authenticated
  USING (public.is_allowed_user());

DROP POLICY IF EXISTS recipe_item_insert ON public.recipe_item;
CREATE POLICY recipe_item_insert
  ON public.recipe_item FOR INSERT TO authenticated
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS recipe_item_update ON public.recipe_item;
CREATE POLICY recipe_item_update
  ON public.recipe_item FOR UPDATE TO authenticated
  USING (public.is_allowed_user())
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS recipe_item_delete ON public.recipe_item;
CREATE POLICY recipe_item_delete
  ON public.recipe_item FOR DELETE TO authenticated
  USING (public.is_allowed_user());

-- recipe_history
ALTER TABLE public.recipe_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS recipe_history_select ON public.recipe_history;
CREATE POLICY recipe_history_select
  ON public.recipe_history FOR SELECT TO authenticated
  USING (public.is_allowed_user());

DROP POLICY IF EXISTS recipe_history_insert ON public.recipe_history;
CREATE POLICY recipe_history_insert
  ON public.recipe_history FOR INSERT TO authenticated
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS recipe_history_update ON public.recipe_history;
CREATE POLICY recipe_history_update
  ON public.recipe_history FOR UPDATE TO authenticated
  USING (public.is_allowed_user())
  WITH CHECK (public.is_allowed_user());

DROP POLICY IF EXISTS recipe_history_delete ON public.recipe_history;
CREATE POLICY recipe_history_delete
  ON public.recipe_history FOR DELETE TO authenticated
  USING (public.is_allowed_user());

-- -----------------------------------------------------------------------------
-- 6. Table Privileges (least-privilege grants for authenticated; RLS enforces allowlist)
-- -----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.ingredient,
  public.ingredient_price_history,
  public.menu_item,
  public.menu_item_price_history,
  public.recipe_item,
  public.recipe_history
TO authenticated;
