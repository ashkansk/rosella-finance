import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type {
  Ingredient,
  IngredientInput,
  IngredientPriceHistory,
  MenuItem,
  MenuItemInput,
  MenuItemPriceHistory,
  RecipeHistory,
  RecipeHistorySnapshotItem,
  RecipeItem,
} from '../lib/finance/types';

export const menuCogsKeys = {
  all: ['menuCogs'] as const,
  ingredients: ['menuCogs', 'ingredients'] as const,
  ingredientPriceHistory: ['menuCogs', 'ingredientPriceHistory'] as const,
  menuItems: ['menuCogs', 'menuItems'] as const,
  menuItemPriceHistory: ['menuCogs', 'menuItemPriceHistory'] as const,
  recipeItems: ['menuCogs', 'recipeItems'] as const,
  recipeHistory: ['menuCogs', 'recipeHistory'] as const,
};

export function mapMenuCogsError(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const pgError = error as PostgrestError;
    if (pgError.code === '23505') {
      const msg = `${pgError.message ?? ''} ${pgError.details ?? ''}`.toLowerCase();
      if (msg.includes('code')) {
        return 'کد واردشده قبلاً ثبت شده است.';
      }
      if (msg.includes('name')) {
        return 'نام واردشده تکراری است.';
      }
      return 'مقدار واردشده تکراری است.';
    }
    if (pgError.code === '23503') {
      return 'این قلم در رسپی یک یا چند آیتم منو استفاده شده و قابل حذف نیست.';
    }
    if (pgError.code === '23514') {
      return 'مقدار واردشده خارج از محدوده مجاز است.';
    }
    if (pgError.code === '42501') {
      return 'شما مجوز انجام این عملیات را ندارید.';
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'خطا در ذخیره‌سازی اطلاعات. لطفاً دوباره تلاش کنید.';
}

function requireClient(): SupabaseClient {
  if (!supabase) {
    throw new Error('اتصال به Supabase پیکربندی نشده است.');
  }
  return supabase;
}

// -----------------------------------------------------------------------------
// Row Normalizers
// -----------------------------------------------------------------------------

function normalizeIngredient(row: Ingredient): Ingredient {
  return {
    ...row,
    unit_price: Number(row.unit_price),
  };
}

function normalizeIngredientPriceHistory(row: IngredientPriceHistory): IngredientPriceHistory {
  return {
    ...row,
    unit_price: Number(row.unit_price),
  };
}

function normalizeMenuItem(row: MenuItem): MenuItem {
  return {
    ...row,
    menu_price: Number(row.menu_price),
    target_cogs_multiplier:
      row.target_cogs_multiplier !== null && row.target_cogs_multiplier !== undefined
        ? Number(row.target_cogs_multiplier)
        : null,
  };
}

function normalizeMenuItemPriceHistory(row: MenuItemPriceHistory): MenuItemPriceHistory {
  return {
    ...row,
    menu_price: Number(row.menu_price),
  };
}

function normalizeRecipeItem(row: RecipeItem): RecipeItem {
  return {
    ...row,
    quantity: Number(row.quantity),
  };
}

function normalizeRecipeHistory(row: RecipeHistory): RecipeHistory {
  const snapshot = Array.isArray(row.items_snapshot) ? row.items_snapshot : [];
  return {
    ...row,
    items_snapshot: snapshot.map((item) => ({
      ...item,
      quantity: Number(item.quantity),
    })),
  };
}

// -----------------------------------------------------------------------------
// Sync Helpers (keep current tables synced with latest effective_date history)
// -----------------------------------------------------------------------------

async function syncIngredientFromLatestHistory(
  client: SupabaseClient,
  ingredientId: string,
): Promise<void> {
  const { data, error } = await client
    .from('ingredient_price_history')
    .select('unit_price, brand')
    .eq('ingredient_id', ingredientId)
    .order('effective_date', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data) return;

  const { error: updateError } = await client
    .from('ingredient')
    .update({
      unit_price: Number(data.unit_price),
      brand: data.brand ?? '',
    })
    .eq('id', ingredientId);

  if (updateError) throw updateError;
}

async function syncMenuItemPriceFromLatestHistory(
  client: SupabaseClient,
  menuItemId: string,
): Promise<void> {
  const { data, error } = await client
    .from('menu_item_price_history')
    .select('menu_price')
    .eq('menu_item_id', menuItemId)
    .order('effective_date', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data) return;

  const { error: updateError } = await client
    .from('menu_item')
    .update({
      menu_price: Number(data.menu_price),
    })
    .eq('id', menuItemId);

  if (updateError) throw updateError;
}

async function syncRecipeItemsFromLatestHistory(
  client: SupabaseClient,
  menuItemId: string,
): Promise<void> {
  const { data, error } = await client
    .from('recipe_history')
    .select('items_snapshot')
    .eq('menu_item_id', menuItemId)
    .order('effective_date', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;

  const snapshot: RecipeHistorySnapshotItem[] = Array.isArray(data?.items_snapshot)
    ? (data.items_snapshot as RecipeHistorySnapshotItem[])
    : [];

  let validRows = snapshot;
  if (snapshot.length > 0) {
    const ids = Array.from(new Set(snapshot.map((item) => item.ingredient_id)));
    const { data: existingIngredients, error: ingError } = await client
      .from('ingredient')
      .select('id')
      .in('id', ids);

    if (ingError) throw ingError;
    const validIds = new Set((existingIngredients ?? []).map((row) => row.id as string));
    validRows = snapshot.filter((item) => validIds.has(item.ingredient_id));
  }

  const { error: deleteError } = await client
    .from('recipe_item')
    .delete()
    .eq('menu_item_id', menuItemId);

  if (deleteError) throw deleteError;

  if (validRows.length > 0) {
    const { error: insertError } = await client.from('recipe_item').insert(
      validRows.map((item) => ({
        menu_item_id: menuItemId,
        ingredient_id: item.ingredient_id,
        usage_scope: item.usage_scope,
        quantity: Number(item.quantity),
      })),
    );
    if (insertError) throw insertError;
  }
}

// -----------------------------------------------------------------------------
// Queries
// -----------------------------------------------------------------------------

export function useIngredients() {
  return useQuery({
    queryKey: menuCogsKeys.ingredients,
    queryFn: async (): Promise<Ingredient[]> => {
      const client = requireClient();
      const { data, error } = await client
        .from('ingredient')
        .select('*')
        .order('kind', { ascending: true })
        .order('name', { ascending: true });

      if (error) throw error;
      return ((data ?? []) as Ingredient[]).map(normalizeIngredient);
    },
  });
}

export function useAllIngredientPriceHistory() {
  return useQuery({
    queryKey: menuCogsKeys.ingredientPriceHistory,
    queryFn: async (): Promise<IngredientPriceHistory[]> => {
      const client = requireClient();
      const { data, error } = await client
        .from('ingredient_price_history')
        .select('*')
        .order('effective_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) throw error;
      return ((data ?? []) as IngredientPriceHistory[]).map(normalizeIngredientPriceHistory);
    },
  });
}

export function useMenuItems() {
  return useQuery({
    queryKey: menuCogsKeys.menuItems,
    queryFn: async (): Promise<MenuItem[]> => {
      const client = requireClient();
      const { data, error } = await client
        .from('menu_item')
        .select('*')
        .order('is_active', { ascending: false })
        .order('code', { ascending: true });

      if (error) throw error;
      return ((data ?? []) as MenuItem[]).map(normalizeMenuItem);
    },
  });
}

export function useAllMenuItemPriceHistory() {
  return useQuery({
    queryKey: menuCogsKeys.menuItemPriceHistory,
    queryFn: async (): Promise<MenuItemPriceHistory[]> => {
      const client = requireClient();
      const { data, error } = await client
        .from('menu_item_price_history')
        .select('*')
        .order('effective_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) throw error;
      return ((data ?? []) as MenuItemPriceHistory[]).map(normalizeMenuItemPriceHistory);
    },
  });
}

export function useRecipeItems() {
  return useQuery({
    queryKey: menuCogsKeys.recipeItems,
    queryFn: async (): Promise<RecipeItem[]> => {
      const client = requireClient();
      const { data, error } = await client
        .from('recipe_item')
        .select('*')
        .order('created_at', { ascending: true });

      if (error) throw error;
      return ((data ?? []) as RecipeItem[]).map(normalizeRecipeItem);
    },
  });
}

export function useAllRecipeHistory() {
  return useQuery({
    queryKey: menuCogsKeys.recipeHistory,
    queryFn: async (): Promise<RecipeHistory[]> => {
      const client = requireClient();
      const { data, error } = await client
        .from('recipe_history')
        .select('*')
        .order('effective_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) throw error;
      return ((data ?? []) as RecipeHistory[]).map(normalizeRecipeHistory);
    },
  });
}

// -----------------------------------------------------------------------------
// Ingredient & Price History Mutations
// -----------------------------------------------------------------------------

export interface CreateIngredientPayload {
  input: IngredientInput;
  effective_date: string;
  note: string;
}

export function useCreateIngredient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ input, effective_date, note }: CreateIngredientPayload): Promise<Ingredient> => {
      const client = requireClient();
      const trimmedCode = input.code?.trim() || null;

      const { data: created, error } = await client
        .from('ingredient')
        .insert({
          code: trimmedCode,
          name: input.name.trim(),
          kind: input.kind,
          category: input.category.trim(),
          brand: input.brand.trim(),
          unit: input.unit.trim(),
          unit_price: input.unit_price,
        })
        .select('*')
        .single();

      if (error) throw error;
      const ingredient = normalizeIngredient(created as Ingredient);

      const { error: historyError } = await client
        .from('ingredient_price_history')
        .insert({
          ingredient_id: ingredient.id,
          unit_price: ingredient.unit_price,
          brand: ingredient.brand,
          effective_date,
          note: note.trim(),
        });

      if (historyError) {
        await client.from('ingredient').delete().eq('id', ingredient.id);
        throw historyError;
      }

      return ingredient;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.ingredients });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.ingredientPriceHistory });
    },
  });
}

export interface UpdateIngredientPayload {
  id: string;
  input: IngredientInput;
  priceChanged: boolean;
  effective_date: string;
  note: string;
}

export function useUpdateIngredient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      input,
      priceChanged,
      effective_date,
      note,
    }: UpdateIngredientPayload): Promise<void> => {
      const client = requireClient();
      const trimmedCode = input.code?.trim() || null;

      const { error } = await client
        .from('ingredient')
        .update({
          code: trimmedCode,
          name: input.name.trim(),
          kind: input.kind,
          category: input.category.trim(),
          unit: input.unit.trim(),
          ...(priceChanged ? {} : { brand: input.brand.trim(), unit_price: input.unit_price }),
        })
        .eq('id', id);

      if (error) throw error;

      if (priceChanged) {
        const { error: historyError } = await client
          .from('ingredient_price_history')
          .insert({
            ingredient_id: id,
            unit_price: input.unit_price,
            brand: input.brand.trim(),
            effective_date,
            note: note.trim(),
          });

        if (historyError) throw historyError;
        await syncIngredientFromLatestHistory(client, id);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.ingredients });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.ingredientPriceHistory });
    },
  });
}

export interface BatchIngredientPriceChangeItem {
  ingredient_id: string;
  unit_price: number;
  brand: string;
  effective_date: string;
  note: string;
}

export function useBatchUpdateIngredientPrices() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (items: BatchIngredientPriceChangeItem[]): Promise<void> => {
      if (items.length === 0) return;
      const client = requireClient();

      const { error } = await client.from('ingredient_price_history').insert(
        items.map((item) => ({
          ingredient_id: item.ingredient_id,
          unit_price: item.unit_price,
          brand: item.brand.trim(),
          effective_date: item.effective_date,
          note: item.note.trim(),
        })),
      );

      if (error) throw error;

      const uniqueIds = Array.from(new Set(items.map((item) => item.ingredient_id)));
      await Promise.all(uniqueIds.map((id) => syncIngredientFromLatestHistory(client, id)));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.ingredients });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.ingredientPriceHistory });
    },
  });
}

export function useUpdateIngredientPriceHistoryEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ingredient_id,
      unit_price,
      brand,
      effective_date,
      note,
    }: {
      id: string;
      ingredient_id: string;
      unit_price: number;
      brand: string;
      effective_date: string;
      note: string;
    }): Promise<void> => {
      const client = requireClient();
      const { error } = await client
        .from('ingredient_price_history')
        .update({
          unit_price,
          brand: brand.trim(),
          effective_date,
          note: note.trim(),
        })
        .eq('id', id);

      if (error) throw error;
      await syncIngredientFromLatestHistory(client, ingredient_id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.ingredients });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.ingredientPriceHistory });
    },
  });
}

export function useDeleteIngredientPriceHistoryEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ingredient_id,
    }: {
      id: string;
      ingredient_id: string;
    }): Promise<void> => {
      const client = requireClient();
      const { error } = await client
        .from('ingredient_price_history')
        .delete()
        .eq('id', id);

      if (error) throw error;
      await syncIngredientFromLatestHistory(client, ingredient_id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.ingredients });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.ingredientPriceHistory });
    },
  });
}

export function useDeleteIngredient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      const client = requireClient();
      const { error } = await client.from('ingredient').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.ingredients });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.ingredientPriceHistory });
    },
  });
}

// -----------------------------------------------------------------------------
// Menu Item & Menu Price History Mutations
// -----------------------------------------------------------------------------

export interface CreateMenuItemPayload {
  input: MenuItemInput;
  effective_date: string;
  note: string;
}

export function useCreateMenuItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ input, effective_date, note }: CreateMenuItemPayload): Promise<MenuItem> => {
      const client = requireClient();
      const { data: created, error } = await client
        .from('menu_item')
        .insert({
          code: input.code.trim(),
          name: input.name.trim(),
          variant: input.variant?.trim() || null,
          category: input.category.trim(),
          menu_price: input.menu_price,
          target_cogs_multiplier: input.target_cogs_multiplier,
        })
        .select('*')
        .single();

      if (error) throw error;
      const menuItem = normalizeMenuItem(created as MenuItem);

      const { error: historyError } = await client
        .from('menu_item_price_history')
        .insert({
          menu_item_id: menuItem.id,
          menu_price: menuItem.menu_price,
          effective_date,
          note: note.trim(),
        });

      if (historyError) {
        await client.from('menu_item').delete().eq('id', menuItem.id);
        throw historyError;
      }

      return menuItem;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.menuItems });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.menuItemPriceHistory });
    },
  });
}

export interface UpdateMenuItemPayload {
  id: string;
  input: MenuItemInput;
  priceChanged: boolean;
  effective_date: string;
  note: string;
}

export function useUpdateMenuItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      input,
      priceChanged,
      effective_date,
      note,
    }: UpdateMenuItemPayload): Promise<void> => {
      const client = requireClient();
      const { error } = await client
        .from('menu_item')
        .update({
          code: input.code.trim(),
          name: input.name.trim(),
          variant: input.variant?.trim() || null,
          category: input.category.trim(),
          target_cogs_multiplier: input.target_cogs_multiplier,
          ...(priceChanged ? {} : { menu_price: input.menu_price }),
        })
        .eq('id', id);

      if (error) throw error;

      if (priceChanged) {
        const { error: historyError } = await client
          .from('menu_item_price_history')
          .insert({
            menu_item_id: id,
            menu_price: input.menu_price,
            effective_date,
            note: note.trim(),
          });

        if (historyError) throw historyError;
        await syncMenuItemPriceFromLatestHistory(client, id);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.menuItems });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.menuItemPriceHistory });
    },
  });
}

export function useUpdateMenuItemMultiplier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      target_cogs_multiplier,
    }: {
      id: string;
      target_cogs_multiplier: number | null;
    }): Promise<void> => {
      const client = requireClient();
      const { error } = await client
        .from('menu_item')
        .update({ target_cogs_multiplier })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.menuItems });
    },
  });
}

export function useAddMenuItemPriceHistory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      menu_item_id,
      menu_price,
      effective_date,
      note,
    }: {
      menu_item_id: string;
      menu_price: number;
      effective_date: string;
      note: string;
    }): Promise<void> => {
      const client = requireClient();
      const { error } = await client.from('menu_item_price_history').insert({
        menu_item_id,
        menu_price,
        effective_date,
        note: note.trim(),
      });
      if (error) throw error;
      await syncMenuItemPriceFromLatestHistory(client, menu_item_id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.menuItems });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.menuItemPriceHistory });
    },
  });
}

export function useUpdateMenuItemPriceHistoryEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      menu_item_id,
      menu_price,
      effective_date,
      note,
    }: {
      id: string;
      menu_item_id: string;
      menu_price: number;
      effective_date: string;
      note: string;
    }): Promise<void> => {
      const client = requireClient();
      const { error } = await client
        .from('menu_item_price_history')
        .update({
          menu_price,
          effective_date,
          note: note.trim(),
        })
        .eq('id', id);
      if (error) throw error;
      await syncMenuItemPriceFromLatestHistory(client, menu_item_id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.menuItems });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.menuItemPriceHistory });
    },
  });
}

export function useDeleteMenuItemPriceHistoryEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      menu_item_id,
    }: {
      id: string;
      menu_item_id: string;
    }): Promise<void> => {
      const client = requireClient();
      const { error } = await client
        .from('menu_item_price_history')
        .delete()
        .eq('id', id);
      if (error) throw error;
      await syncMenuItemPriceFromLatestHistory(client, menu_item_id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.menuItems });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.menuItemPriceHistory });
    },
  });
}

export function useToggleMenuItemActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      is_active,
    }: {
      id: string;
      is_active: boolean;
    }): Promise<void> => {
      const client = requireClient();
      const { error } = await client.from('menu_item').update({ is_active }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.menuItems });
    },
  });
}

// -----------------------------------------------------------------------------
// Recipe & Recipe History Mutations
// -----------------------------------------------------------------------------

export function useSaveMenuItemRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      menu_item_id,
      effective_date,
      note,
      items_snapshot,
    }: {
      menu_item_id: string;
      effective_date: string;
      note: string;
      items_snapshot: RecipeHistorySnapshotItem[];
    }): Promise<void> => {
      const client = requireClient();
      const { error } = await client.from('recipe_history').insert({
        menu_item_id,
        effective_date,
        note: note.trim(),
        items_snapshot,
      });

      if (error) throw error;
      await syncRecipeItemsFromLatestHistory(client, menu_item_id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.recipeItems });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.recipeHistory });
    },
  });
}

export function useUpdateRecipeHistoryEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      menu_item_id,
      effective_date,
      note,
      items_snapshot,
    }: {
      id: string;
      menu_item_id: string;
      effective_date: string;
      note: string;
      items_snapshot: RecipeHistorySnapshotItem[];
    }): Promise<void> => {
      const client = requireClient();
      const { error } = await client
        .from('recipe_history')
        .update({
          effective_date,
          note: note.trim(),
          items_snapshot,
        })
        .eq('id', id);

      if (error) throw error;
      await syncRecipeItemsFromLatestHistory(client, menu_item_id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.recipeItems });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.recipeHistory });
    },
  });
}

export function useDeleteRecipeHistoryEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      menu_item_id,
    }: {
      id: string;
      menu_item_id: string;
    }): Promise<void> => {
      const client = requireClient();
      const { error } = await client.from('recipe_history').delete().eq('id', id);
      if (error) throw error;
      await syncRecipeItemsFromLatestHistory(client, menu_item_id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.recipeItems });
      queryClient.invalidateQueries({ queryKey: menuCogsKeys.recipeHistory });
    },
  });
}
