import type {
  Ingredient,
  IngredientPriceHistory,
  MenuItem,
  MenuItemCogsSummary,
  MenuItemPriceHistory,
  ProfitTimelineEntry,
  RecipeHistory,
  RecipeHistorySnapshotItem,
  RecipeItem,
  RecipeUsageScope,
} from './types';

export interface HistoryOrderKey {
  id: string;
  effective_date: string;
  created_at: string;
}

export interface RecipeLineLike {
  ingredient_id: string;
  usage_scope: RecipeUsageScope;
  quantity: number;
}

export function calculateRecipeLineCost(quantity: number, unitPrice: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(unitPrice) || quantity <= 0 || unitPrice < 0) {
    return 0;
  }
  return quantity * unitPrice;
}

/**
 * Computes suggested selling price using item-level COGS multiplier:
 * multiplier applies strictly to base (food) COGS, while packaging is passed through at 1x cost.
 */
export function calculateSuggestedPrice(
  baseUnitCogs: number,
  packagingCost: number,
  targetMultiplier: number | null,
): number | null {
  if (
    targetMultiplier === null ||
    !Number.isFinite(targetMultiplier) ||
    targetMultiplier <= 0
  ) {
    return null;
  }
  return Math.round(baseUnitCogs * targetMultiplier) + Math.round(packagingCost);
}

export function calculateFoodCostPct(unitCogs: number, menuPrice: number): number | null {
  if (!Number.isFinite(menuPrice) || menuPrice <= 0) {
    return null;
  }
  return unitCogs / menuPrice;
}

/**
 * Computes live or point-in-time COGS, pricing variance, and food cost metrics
 * for a single menu item from its recipe lines and ingredient price lookup.
 */
export function calculateMenuItemCogs(
  menuItem: Pick<MenuItem, 'menu_price' | 'target_cogs_multiplier'>,
  recipeLines: readonly RecipeLineLike[],
  priceByIngredientId: ReadonlyMap<string, number>,
): MenuItemCogsSummary {
  let rawBaseCost = 0;
  let rawPackagingCost = 0;
  let baseLineCount = 0;
  let packagingLineCount = 0;

  for (const line of recipeLines) {
    const unitPrice = priceByIngredientId.get(line.ingredient_id) ?? 0;
    const lineCost = calculateRecipeLineCost(line.quantity, unitPrice);
    if (line.usage_scope === 'takeaway') {
      rawPackagingCost += lineCost;
      packagingLineCount += 1;
    } else {
      rawBaseCost += lineCost;
      baseLineCount += 1;
    }
  }

  const baseUnitCogs = Math.round(rawBaseCost);
  const packagingCost = Math.round(rawPackagingCost);
  const takeawayUnitCogs = baseUnitCogs + packagingCost;
  const menuPrice = Math.round(menuItem.menu_price);

  const suggestedPrice = calculateSuggestedPrice(
    baseUnitCogs,
    packagingCost,
    menuItem.target_cogs_multiplier,
  );
  const priceVariance = suggestedPrice !== null ? menuPrice - suggestedPrice : null;
  const effectiveMultiplier =
    baseUnitCogs > 0 ? (menuPrice - packagingCost) / baseUnitCogs : null;

  return {
    baseUnitCogs,
    packagingCost,
    takeawayUnitCogs,
    menuPrice,
    suggestedPrice,
    priceVariance,
    effectiveMultiplier,
    baseFoodCostPct: calculateFoodCostPct(baseUnitCogs, menuPrice),
    takeawayFoodCostPct: calculateFoodCostPct(takeawayUnitCogs, menuPrice),
    grossMarginBase: menuPrice - baseUnitCogs,
    grossMarginTakeaway: menuPrice - takeawayUnitCogs,
    baseLineCount,
    packagingLineCount,
  };
}

export function buildIngredientPriceMap(
  ingredients: readonly Pick<Ingredient, 'id' | 'unit_price'>[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const ing of ingredients) {
    map.set(ing.id, ing.unit_price);
  }
  return map;
}

export function calculateAllMenuCogs(
  menuItems: readonly MenuItem[],
  recipeItems: readonly RecipeItem[],
  ingredients: readonly Ingredient[],
  overridePricesByIngredientId?: ReadonlyMap<string, number>,
): Map<string, MenuItemCogsSummary> {
  const priceMap = overridePricesByIngredientId ?? buildIngredientPriceMap(ingredients);
  const linesByMenuItem = new Map<string, RecipeItem[]>();

  for (const item of recipeItems) {
    const list = linesByMenuItem.get(item.menu_item_id);
    if (list) {
      list.push(item);
    } else {
      linesByMenuItem.set(item.menu_item_id, [item]);
    }
  }

  const summaries = new Map<string, MenuItemCogsSummary>();
  for (const menuItem of menuItems) {
    const lines = linesByMenuItem.get(menuItem.id) ?? [];
    summaries.set(menuItem.id, calculateMenuItemCogs(menuItem, lines, priceMap));
  }
  return summaries;
}

export function getAffectedMenuItemIds(
  ingredientId: string,
  recipeItems: readonly Pick<RecipeItem, 'menu_item_id' | 'ingredient_id'>[],
): string[] {
  const ids = new Set<string>();
  for (const item of recipeItems) {
    if (item.ingredient_id === ingredientId) {
      ids.add(item.menu_item_id);
    }
  }
  return Array.from(ids);
}

// -----------------------------------------------------------------------------
// Point-in-Time History Resolution
// -----------------------------------------------------------------------------

export function compareHistoryAsc(a: HistoryOrderKey, b: HistoryOrderKey): number {
  if (a.effective_date !== b.effective_date) {
    return a.effective_date < b.effective_date ? -1 : 1;
  }
  if (a.created_at !== b.created_at) {
    return a.created_at < b.created_at ? -1 : 1;
  }
  if (a.id !== b.id) {
    return a.id < b.id ? -1 : 1;
  }
  return 0;
}

export function compareHistoryDesc(a: HistoryOrderKey, b: HistoryOrderKey): number {
  return compareHistoryAsc(b, a);
}

export function getLatestEntry<T extends HistoryOrderKey>(entries: readonly T[]): T | null {
  if (entries.length === 0) return null;
  let latest = entries[0];
  for (let i = 1; i < entries.length; i += 1) {
    if (compareHistoryAsc(latest, entries[i]) < 0) {
      latest = entries[i];
    }
  }
  return latest;
}

export function getEarliestEntry<T extends HistoryOrderKey>(entries: readonly T[]): T | null {
  if (entries.length === 0) return null;
  let earliest = entries[0];
  for (let i = 1; i < entries.length; i += 1) {
    if (compareHistoryAsc(entries[i], earliest) < 0) {
      earliest = entries[i];
    }
  }
  return earliest;
}

/**
 * Returns the latest history entry with effective_date <= asOfIsoDate.
 * Returns null if no entry exists on or before asOfIsoDate.
 */
export function getEntryAsOf<T extends HistoryOrderKey>(
  entries: readonly T[],
  asOfIsoDate: string,
): T | null {
  let match: T | null = null;
  for (const entry of entries) {
    if (entry.effective_date <= asOfIsoDate) {
      if (!match || compareHistoryAsc(match, entry) < 0) {
        match = entry;
      }
    }
  }
  return match;
}

function getEntryUpToEvent<T extends HistoryOrderKey>(
  entries: readonly T[],
  point: HistoryOrderKey,
): T | null {
  let match: T | null = null;
  for (const entry of entries) {
    if (compareHistoryAsc(entry, point) <= 0) {
      if (!match || compareHistoryAsc(match, entry) < 0) {
        match = entry;
      }
    }
  }
  return match;
}

function resolveAsOfWithFallback<T extends HistoryOrderKey>(
  entries: readonly T[],
  asOfIsoDate: string,
): T | null {
  if (entries.length === 0) return null;
  return getEntryAsOf(entries, asOfIsoDate) ?? getEarliestEntry(entries);
}

export function calculateMenuItemCogsAsOf(
  menuItem: MenuItem,
  asOfIsoDate: string,
  recipeHistoryEntries: readonly RecipeHistory[],
  menuPriceHistoryEntries: readonly MenuItemPriceHistory[],
  ingredientPriceHistoryById: ReadonlyMap<string, readonly IngredientPriceHistory[]>,
  currentRecipeItems: readonly RecipeItem[],
  currentIngredientsById: ReadonlyMap<string, Ingredient>,
): MenuItemCogsSummary {
  const activeRecipeHistory = resolveAsOfWithFallback(recipeHistoryEntries, asOfIsoDate);
  const lines: readonly RecipeLineLike[] = activeRecipeHistory
    ? activeRecipeHistory.items_snapshot
    : currentRecipeItems;

  const activePriceHistory = resolveAsOfWithFallback(menuPriceHistoryEntries, asOfIsoDate);
  const activeMenuPrice = activePriceHistory ? activePriceHistory.menu_price : menuItem.menu_price;

  const priceMap = new Map<string, number>();
  for (const line of lines) {
    if (priceMap.has(line.ingredient_id)) continue;
    const history = ingredientPriceHistoryById.get(line.ingredient_id) ?? [];
    const activeIngPrice = resolveAsOfWithFallback(history, asOfIsoDate);
    if (activeIngPrice) {
      priceMap.set(line.ingredient_id, activeIngPrice.unit_price);
    } else {
      priceMap.set(line.ingredient_id, currentIngredientsById.get(line.ingredient_id)?.unit_price ?? 0);
    }
  }

  return calculateMenuItemCogs(
    { menu_price: activeMenuPrice, target_cogs_multiplier: menuItem.target_cogs_multiplier },
    lines,
    priceMap,
  );
}

// -----------------------------------------------------------------------------
// Unified Profit & Cost Change Timeline
// -----------------------------------------------------------------------------

function summarizeRecipeDiff(
  prevItems: readonly RecipeHistorySnapshotItem[] | null,
  nextItems: readonly RecipeHistorySnapshotItem[],
): string {
  if (!prevItems) {
    return `${nextItems.length} ردیف در رسپی اولیه ثبت شد`;
  }

  const keyOf = (item: RecipeHistorySnapshotItem) => `${item.usage_scope}:${item.ingredient_id}`;
  const prevMap = new Map(prevItems.map((item) => [keyOf(item), item]));
  const nextMap = new Map(nextItems.map((item) => [keyOf(item), item]));

  const parts: string[] = [];

  for (const [key, next] of nextMap) {
    const prev = prevMap.get(key);
    if (!prev) {
      parts.push(`+ ${next.ingredient_name} (${next.quantity} ${next.unit})`);
    } else if (prev.quantity !== next.quantity) {
      parts.push(`${next.ingredient_name}: ${prev.quantity} ← ${next.quantity} ${next.unit}`);
    }
  }

  for (const [key, prev] of prevMap) {
    if (!nextMap.has(key)) {
      parts.push(`− حذف ${prev.ingredient_name}`);
    }
  }

  return parts.length > 0 ? parts.join(' | ') : 'به‌روزرسانی رسپی بدون تغییر مقدار';
}

export function buildMenuItemProfitTimeline(
  menuItem: MenuItem,
  recipeHistoryEntries: readonly RecipeHistory[],
  menuPriceHistoryEntries: readonly MenuItemPriceHistory[],
  ingredientPriceHistoryById: ReadonlyMap<string, readonly IngredientPriceHistory[]>,
  currentRecipeItems: readonly RecipeItem[],
  ingredientsById: ReadonlyMap<string, Ingredient>,
): ProfitTimelineEntry[] {
  const sortedRecipes = [...recipeHistoryEntries].sort(compareHistoryAsc);
  const sortedMenuPrices = [...menuPriceHistoryEntries].sort(compareHistoryAsc);
  const earliestRecipe = sortedRecipes[0] ?? null;

  // Gather every ingredient ever referenced by this menu item's recipes
  const candidateIngredientIds = new Set<string>();
  for (const r of sortedRecipes) {
    for (const item of r.items_snapshot) {
      candidateIngredientIds.add(item.ingredient_id);
    }
  }
  for (const r of currentRecipeItems) {
    candidateIngredientIds.add(r.ingredient_id);
  }

  type RawEvent =
    | {
        kind: 'recipe';
        orderKey: HistoryOrderKey;
        entry: RecipeHistory;
        prevEntry: RecipeHistory | null;
      }
    | {
        kind: 'menu_price';
        orderKey: HistoryOrderKey;
        entry: MenuItemPriceHistory;
        prevEntry: MenuItemPriceHistory | null;
      }
    | {
        kind: 'ingredient_price';
        orderKey: HistoryOrderKey;
        entry: IngredientPriceHistory;
        prevEntry: IngredientPriceHistory | null;
        ingredientName: string;
        ingredientUnit: string;
      };

  const rawEvents: RawEvent[] = [];

  for (let i = 0; i < sortedRecipes.length; i += 1) {
    rawEvents.push({
      kind: 'recipe',
      orderKey: sortedRecipes[i],
      entry: sortedRecipes[i],
      prevEntry: i > 0 ? sortedRecipes[i - 1] : null,
    });
  }

  for (let i = 0; i < sortedMenuPrices.length; i += 1) {
    rawEvents.push({
      kind: 'menu_price',
      orderKey: sortedMenuPrices[i],
      entry: sortedMenuPrices[i],
      prevEntry: i > 0 ? sortedMenuPrices[i - 1] : null,
    });
  }

  for (const ingredientId of candidateIngredientIds) {
    const ingHistory = [...(ingredientPriceHistoryById.get(ingredientId) ?? [])].sort(
      compareHistoryAsc,
    );
    const ing = ingredientsById.get(ingredientId);
    const ingName = ing?.name ?? 'قلم حذف‌شده';
    const ingUnit = ing?.unit ?? '';

    for (let i = 0; i < ingHistory.length; i += 1) {
      const entry = ingHistory[i];

      // Skip initial/pre-recipe price rows that occurred before the item's earliest recipe
      if (earliestRecipe && compareHistoryAsc(entry, earliestRecipe) < 0) {
        continue;
      }

      // Confirm this ingredient was actually in the active recipe at this event point
      const activeRecipeAtEvent =
        sortedRecipes.length > 0 ? getEntryUpToEvent(sortedRecipes, entry) : null;
      const activeLines: readonly RecipeLineLike[] = activeRecipeAtEvent
        ? activeRecipeAtEvent.items_snapshot
        : currentRecipeItems;

      if (!activeLines.some((line) => line.ingredient_id === ingredientId)) {
        continue;
      }

      rawEvents.push({
        kind: 'ingredient_price',
        orderKey: entry,
        entry,
        prevEntry: i > 0 ? ingHistory[i - 1] : null,
        ingredientName: ingName,
        ingredientUnit: ingUnit,
      });
    }
  }

  rawEvents.sort((a, b) => compareHistoryAsc(a.orderKey, b.orderKey));

  const timeline: ProfitTimelineEntry[] = [];

  for (let i = 0; i < rawEvents.length; i += 1) {
    const ev = rawEvents[i];
    const point = ev.orderKey;

    const activeRecipe =
      sortedRecipes.length > 0
        ? getEntryUpToEvent(sortedRecipes, point) ?? sortedRecipes[0]
        : null;
    const activeLines: readonly RecipeLineLike[] = activeRecipe
      ? activeRecipe.items_snapshot
      : currentRecipeItems;

    const activePriceRow =
      sortedMenuPrices.length > 0
        ? getEntryUpToEvent(sortedMenuPrices, point) ?? sortedMenuPrices[0]
        : null;
    const activeMenuPrice = activePriceRow ? activePriceRow.menu_price : menuItem.menu_price;

    const priceMap = new Map<string, number>();
    for (const line of activeLines) {
      if (priceMap.has(line.ingredient_id)) continue;
      const ingHistory = ingredientPriceHistoryById.get(line.ingredient_id) ?? [];
      const activeIng =
        getEntryUpToEvent(ingHistory, point) ?? getEarliestEntry(ingHistory);
      priceMap.set(
        line.ingredient_id,
        activeIng ? activeIng.unit_price : (ingredientsById.get(line.ingredient_id)?.unit_price ?? 0),
      );
    }

    const summary = calculateMenuItemCogs(
      { menu_price: activeMenuPrice, target_cogs_multiplier: menuItem.target_cogs_multiplier },
      activeLines,
      priceMap,
    );

    const prevSummary = i > 0 ? timeline[i - 1].summary : null;

    let title = '';
    let detail = '';
    let note = '';
    let isEdited = false;

    if (ev.kind === 'recipe') {
      title = ev.prevEntry ? 'تغییر رسپی / بسته‌بندی' : 'ثبت رسپی اولیه';
      detail = summarizeRecipeDiff(
        ev.prevEntry?.items_snapshot ?? null,
        ev.entry.items_snapshot,
      );
      note = ev.entry.note;
      isEdited = ev.entry.updated_at !== ev.entry.created_at;
    } else if (ev.kind === 'menu_price') {
      title = ev.prevEntry ? 'تغییر قیمت منو' : 'ثبت قیمت منوی اولیه';
      detail = ev.prevEntry
        ? `${ev.prevEntry.menu_price.toLocaleString('en-US')} ← ${ev.entry.menu_price.toLocaleString('en-US')} تومان`
        : `${ev.entry.menu_price.toLocaleString('en-US')} تومان`;
      note = ev.entry.note;
      isEdited = ev.entry.updated_at !== ev.entry.created_at;
    } else {
      title = `تغییر قیمت ${ev.ingredientName}`;
      const priceText = ev.prevEntry
        ? `${ev.prevEntry.unit_price.toLocaleString('en-US')} ← ${ev.entry.unit_price.toLocaleString('en-US')} تومان`
        : `${ev.entry.unit_price.toLocaleString('en-US')} تومان`;
      const brandChanged =
        ev.prevEntry && ev.prevEntry.brand !== ev.entry.brand && (ev.prevEntry.brand || ev.entry.brand);
      const brandText = brandChanged
        ? ` | برند: ${ev.prevEntry?.brand || '—'} ← ${ev.entry.brand || '—'}`
        : ev.entry.brand
          ? ` | برند: ${ev.entry.brand}`
          : '';
      detail = `${priceText}${ev.ingredientUnit ? ` (هر ${ev.ingredientUnit})` : ''}${brandText}`;
      note = ev.entry.note;
      isEdited = ev.entry.updated_at !== ev.entry.created_at;
    }

    timeline.push({
      eventId: ev.orderKey.id,
      kind: ev.kind,
      effectiveDate: ev.orderKey.effective_date,
      createdAt: ev.orderKey.created_at,
      title,
      detail,
      note,
      isEdited,
      summary,
      deltaBaseCogs: prevSummary ? summary.baseUnitCogs - prevSummary.baseUnitCogs : null,
      deltaPackagingCost: prevSummary ? summary.packagingCost - prevSummary.packagingCost : null,
      deltaTakeawayCogs: prevSummary
        ? summary.takeawayUnitCogs - prevSummary.takeawayUnitCogs
        : null,
      deltaMenuPrice: prevSummary ? summary.menuPrice - prevSummary.menuPrice : null,
      deltaGrossMarginTakeaway: prevSummary
        ? summary.grossMarginTakeaway - prevSummary.grossMarginTakeaway
        : null,
      deltaBaseFoodCostPct:
        prevSummary &&
        summary.baseFoodCostPct !== null &&
        prevSummary.baseFoodCostPct !== null
          ? summary.baseFoodCostPct - prevSummary.baseFoodCostPct
          : null,
    });
  }

  return timeline;
}

/**
 * Generates the next sequential code like ING-01 or ITEM-01 based on existing codes.
 */
export function suggestNextCode(
  prefix: string,
  existingCodes: readonly (string | null | undefined)[],
): string {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escaped}-(\\d+)$`, 'i');
  let maxNumber = 0;

  for (const raw of existingCodes) {
    if (!raw) continue;
    const match = pattern.exec(raw.trim());
    if (!match) continue;
    const num = Number(match[1]);
    if (Number.isInteger(num) && num > maxNumber) {
      maxNumber = num;
    }
  }

  return `${prefix}-${String(maxNumber + 1).padStart(2, '0')}`;
}
