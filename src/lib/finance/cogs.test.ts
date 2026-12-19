import { describe, expect, it } from 'vitest';
import {
  buildMenuItemProfitTimeline,
  calculateAllMenuCogs,
  calculateMenuItemCogs,
  calculateMenuItemCogsAsOf,
  calculateSuggestedPrice,
  getAffectedMenuItemIds,
  getEntryAsOf,
  getLatestEntry,
  suggestNextCode,
} from './cogs';
import type {
  Ingredient,
  IngredientPriceHistory,
  MenuItem,
  MenuItemPriceHistory,
  RecipeHistory,
  RecipeItem,
} from './types';

function makeIngredient(overrides: Partial<Ingredient> & Pick<Ingredient, 'id' | 'name' | 'unit_price'>): Ingredient {
  return {
    code: null,
    kind: 'food',
    category: 'عمومی',
    brand: '',
    unit: 'گرم',
    created_at: '2025-01-01T10:00:00Z',
    updated_at: '2025-01-01T10:00:00Z',
    ...overrides,
  };
}

function makeMenuItem(overrides: Partial<MenuItem> & Pick<MenuItem, 'id' | 'code' | 'name' | 'menu_price'>): MenuItem {
  return {
    variant: null,
    category: 'لازانیا',
    target_cogs_multiplier: null,
    is_active: true,
    created_at: '2025-01-01T10:00:00Z',
    updated_at: '2025-01-01T10:00:00Z',
    ...overrides,
  };
}

describe('cogs calculations', () => {
  it('computes dual-scope COGS (base vs takeaway) with single rounding per scope', () => {
    const prices = new Map<string, number>([
      ['ing-1', 333], // 0.5 * 333 = 166.5
      ['ing-2', 333], // 0.5 * 333 = 166.5 -> sum 333 exact
      ['pkg-1', 1500],
      ['pkg-2', 200],
    ]);

    const summary = calculateMenuItemCogs(
      { menu_price: 2000, target_cogs_multiplier: null },
      [
        { ingredient_id: 'ing-1', usage_scope: 'base', quantity: 0.5 },
        { ingredient_id: 'ing-2', usage_scope: 'base', quantity: 0.5 },
        { ingredient_id: 'pkg-1', usage_scope: 'takeaway', quantity: 1 },
        { ingredient_id: 'pkg-2', usage_scope: 'takeaway', quantity: 0.5 }, // 100
      ],
      prices,
    );

    expect(summary.baseUnitCogs).toBe(333);
    expect(summary.packagingCost).toBe(1600);
    expect(summary.takeawayUnitCogs).toBe(1933);
    expect(summary.baseLineCount).toBe(2);
    expect(summary.packagingLineCount).toBe(2);
  });

  it('calculates suggested price applying multiplier strictly to base COGS + 1x packaging', () => {
    expect(calculateSuggestedPrice(500, 100, 3.2)).toBe(1700);
    expect(calculateSuggestedPrice(500, 100, null)).toBeNull();

    const summary = calculateMenuItemCogs(
      { menu_price: 1600, target_cogs_multiplier: 3.2 },
      [
        { ingredient_id: 'food-1', usage_scope: 'base', quantity: 1 },
        { ingredient_id: 'pkg-1', usage_scope: 'takeaway', quantity: 1 },
      ],
      new Map([
        ['food-1', 500],
        ['pkg-1', 100],
      ]),
    );

    expect(summary.baseUnitCogs).toBe(500);
    expect(summary.packagingCost).toBe(100);
    expect(summary.takeawayUnitCogs).toBe(600);
    expect(summary.suggestedPrice).toBe(1700);
    expect(summary.priceVariance).toBe(-100);
    expect(summary.effectiveMultiplier).toBe(3);
    expect(summary.baseFoodCostPct).toBeCloseTo(500 / 1600, 6);
    expect(summary.takeawayFoodCostPct).toBeCloseTo(600 / 1600, 6);
    expect(summary.grossMarginBase).toBe(1100);
    expect(summary.grossMarginTakeaway).toBe(1000);
  });

  it('handles zero menu_price and empty recipes safely without NaN or Infinity', () => {
    const summary = calculateMenuItemCogs(
      { menu_price: 0, target_cogs_multiplier: 3.2 },
      [],
      new Map(),
    );

    expect(summary.baseUnitCogs).toBe(0);
    expect(summary.packagingCost).toBe(0);
    expect(summary.takeawayUnitCogs).toBe(0);
    expect(summary.baseFoodCostPct).toBeNull();
    expect(summary.takeawayFoodCostPct).toBeNull();
    expect(summary.effectiveMultiplier).toBeNull();
    expect(summary.suggestedPrice).toBe(0);
    expect(summary.priceVariance).toBe(0);
  });

  it('ripples ingredient/packaging price changes across all affected menu items', () => {
    const ingredients: Ingredient[] = [
      makeIngredient({ id: 'cheese', name: 'پنیر', unit_price: 400 }),
      makeIngredient({ id: 'bag', name: 'کیسه کرافت', kind: 'packaging', unit: 'عدد', unit_price: 100 }),
    ];

    const menuItems: MenuItem[] = [
      makeMenuItem({ id: 'm1', code: 'ITEM-01', name: 'لازانیا کلاسیک', menu_price: 2000 }),
      makeMenuItem({ id: 'm2', code: 'ITEM-02', name: 'لازانیا اورو', menu_price: 2500 }),
    ];

    const recipeItems: RecipeItem[] = [
      { id: 'r1', menu_item_id: 'm1', ingredient_id: 'cheese', usage_scope: 'base', quantity: 2, created_at: '', updated_at: '' },
      { id: 'r2', menu_item_id: 'm1', ingredient_id: 'bag', usage_scope: 'takeaway', quantity: 1, created_at: '', updated_at: '' },
      { id: 'r3', menu_item_id: 'm2', ingredient_id: 'cheese', usage_scope: 'base', quantity: 3, created_at: '', updated_at: '' },
    ];

    expect(getAffectedMenuItemIds('cheese', recipeItems)).toEqual(['m1', 'm2']);

    const before = calculateAllMenuCogs(menuItems, recipeItems, ingredients);
    expect(before.get('m1')?.baseUnitCogs).toBe(800);
    expect(before.get('m1')?.takeawayUnitCogs).toBe(900);
    expect(before.get('m2')?.baseUnitCogs).toBe(1200);

    const overridePrices = new Map<string, number>([
      ['cheese', 500],
      ['bag', 150],
    ]);
    const after = calculateAllMenuCogs(menuItems, recipeItems, ingredients, overridePrices);
    expect(after.get('m1')?.baseUnitCogs).toBe(1000);
    expect(after.get('m1')?.packagingCost).toBe(150);
    expect(after.get('m1')?.takeawayUnitCogs).toBe(1150);
    expect(after.get('m2')?.baseUnitCogs).toBe(1500);
  });

  it('resolves point-in-time COGS & menu prices accurately and reflects typo edits without overwriting newer dates', () => {
    const cheese = makeIngredient({ id: 'cheese', name: 'موزارلا', unit_price: 600 });
    const bag = makeIngredient({ id: 'bag', name: 'کیسه کرافت', kind: 'packaging', unit: 'عدد', unit_price: 150 });
    const ingredientsById = new Map<string, Ingredient>([
      ['cheese', cheese],
      ['bag', bag],
    ]);

    const menuItem = makeMenuItem({
      id: 'lasagna',
      code: 'ITEM-01',
      name: 'لازانیا اورو',
      menu_price: 3500,
      target_cogs_multiplier: 3.2,
    });

    const recipeHistory: RecipeHistory[] = [
      {
        id: 'rh-1',
        menu_item_id: 'lasagna',
        effective_date: '2025-01-01',
        items_snapshot: [
          { ingredient_id: 'cheese', ingredient_name: 'موزارلا', unit: 'گرم', quantity: 2, usage_scope: 'base' },
          { ingredient_id: 'bag', ingredient_name: 'کیسه کرافت', unit: 'عدد', quantity: 1, usage_scope: 'takeaway' },
        ],
        note: 'رسپی اولیه',
        created_at: '2025-01-01T10:05:00Z',
        updated_at: '2025-01-01T10:05:00Z',
      },
      {
        id: 'rh-2',
        menu_item_id: 'lasagna',
        effective_date: '2025-02-15',
        items_snapshot: [
          { ingredient_id: 'cheese', ingredient_name: 'موزارلا', unit: 'گرم', quantity: 1.5, usage_scope: 'base' },
          { ingredient_id: 'bag', ingredient_name: 'کیسه کرافت', unit: 'عدد', quantity: 1, usage_scope: 'takeaway' },
        ],
        note: 'کاهش مصرف پنیر',
        created_at: '2025-02-15T10:00:00Z',
        updated_at: '2025-02-15T10:00:00Z',
      },
    ];

    const menuPriceHistory: MenuItemPriceHistory[] = [
      {
        id: 'mp-1',
        menu_item_id: 'lasagna',
        menu_price: 3000,
        effective_date: '2025-01-01',
        note: 'قیمت اولیه',
        created_at: '2025-01-01T10:04:00Z',
        updated_at: '2025-01-01T10:04:00Z',
      },
      {
        id: 'mp-2',
        menu_item_id: 'lasagna',
        menu_price: 3500,
        effective_date: '2025-03-01',
        note: 'افزایش نرخ بهار',
        created_at: '2025-03-01T09:00:00Z',
        updated_at: '2025-03-01T09:00:00Z',
      },
    ];

    const cheeseHistory: IngredientPriceHistory[] = [
      {
        id: 'ip-1',
        ingredient_id: 'cheese',
        unit_price: 400,
        brand: 'کاله',
        effective_date: '2025-01-01',
        note: 'خرید اول',
        created_at: '2025-01-01T10:00:00Z',
        updated_at: '2025-01-01T10:00:00Z',
      },
      {
        id: 'ip-2',
        ingredient_id: 'cheese',
        unit_price: 500,
        brand: 'پگاه',
        effective_date: '2025-02-01',
        note: 'تغییر برند',
        created_at: '2025-02-01T12:00:00Z',
        updated_at: '2025-02-01T12:00:00Z',
      },
      {
        id: 'ip-3',
        ingredient_id: 'cheese',
        unit_price: 600,
        brand: 'پگاه',
        effective_date: '2025-04-01',
        note: 'گرانی فروردین',
        created_at: '2025-04-01T09:00:00Z',
        updated_at: '2025-04-01T09:00:00Z',
      },
    ];

    const bagHistory: IngredientPriceHistory[] = [
      {
        id: 'bp-1',
        ingredient_id: 'bag',
        unit_price: 100,
        brand: '',
        effective_date: '2025-01-01',
        note: '',
        created_at: '2025-01-01T10:00:00Z',
        updated_at: '2025-01-01T10:00:00Z',
      },
      {
        id: 'bp-2',
        ingredient_id: 'bag',
        unit_price: 150,
        brand: '',
        effective_date: '2025-03-15',
        note: '',
        created_at: '2025-03-15T10:00:00Z',
        updated_at: '2025-03-15T10:00:00Z',
      },
    ];

    const ingHistoryMap = new Map<string, IngredientPriceHistory[]>([
      ['cheese', cheeseHistory],
      ['bag', bagHistory],
    ]);

    // Check latest entry helper ignores backdated vs newer ordering cleanly
    expect(getLatestEntry(cheeseHistory)?.unit_price).toBe(600);
    expect(getEntryAsOf(cheeseHistory, '2025-02-10')?.unit_price).toBe(500);

    // As of 2025-01-15: recipe 2x cheese @ 400 = 800, bag @ 100 = 100, menu price = 3000
    const jan = calculateMenuItemCogsAsOf(
      menuItem,
      '2025-01-15',
      recipeHistory,
      menuPriceHistory,
      ingHistoryMap,
      [],
      ingredientsById,
    );
    expect(jan.baseUnitCogs).toBe(800);
    expect(jan.packagingCost).toBe(100);
    expect(jan.menuPrice).toBe(3000);

    // As of 2025-02-20: recipe 1.5x cheese @ 500 = 750, bag @ 100 = 100, menu price = 3000
    const feb20 = calculateMenuItemCogsAsOf(
      menuItem,
      '2025-02-20',
      recipeHistory,
      menuPriceHistory,
      ingHistoryMap,
      [],
      ingredientsById,
    );
    expect(feb20.baseUnitCogs).toBe(750);
    expect(feb20.packagingCost).toBe(100);
    expect(feb20.menuPrice).toBe(3000);

    // Fix typo on ip-2 (500 -> 520): Feb 20 automatically updates, while Apr 01 stays 600
    const correctedCheeseHistory = cheeseHistory.map((h) =>
      h.id === 'ip-2' ? { ...h, unit_price: 520, updated_at: '2025-04-05T08:00:00Z' } : h,
    );
    const correctedMap = new Map(ingHistoryMap);
    correctedMap.set('cheese', correctedCheeseHistory);

    const feb20Fixed = calculateMenuItemCogsAsOf(
      menuItem,
      '2025-02-20',
      recipeHistory,
      menuPriceHistory,
      correctedMap,
      [],
      ingredientsById,
    );
    expect(feb20Fixed.baseUnitCogs).toBe(780); // 1.5 * 520
    expect(getLatestEntry(correctedCheeseHistory)?.unit_price).toBe(600);

    // Unified timeline shows all 6 events in chronological order with deltas
    const timeline = buildMenuItemProfitTimeline(
      menuItem,
      recipeHistory,
      menuPriceHistory,
      correctedMap,
      [],
      ingredientsById,
    );

    expect(timeline.map((t) => t.eventId)).toEqual([
      'mp-1', // 2025-01-01 initial menu price
      'rh-1', // 2025-01-01 initial recipe
      'ip-2', // 2025-02-01 cheese brand/price change
      'rh-2', // 2025-02-15 recipe quantity reduction
      'mp-2', // 2025-03-01 menu price raise
      'bp-2', // 2025-03-15 bag price raise
      'ip-3', // 2025-04-01 cheese price raise
    ]);

    const brandEvent = timeline.find((t) => t.eventId === 'ip-2')!;
    expect(brandEvent.isEdited).toBe(true);
    expect(brandEvent.detail).toContain('کاله ← پگاه');
    expect(brandEvent.deltaBaseCogs).toBe(240); // 2 * (520 - 400)
    expect(brandEvent.deltaGrossMarginTakeaway).toBe(-240);

    const recipeReduction = timeline.find((t) => t.eventId === 'rh-2')!;
    expect(recipeReduction.deltaBaseCogs).toBe(-260); // (1.5 - 2) * 520
    expect(recipeReduction.deltaGrossMarginTakeaway).toBe(260);
  });

  it('suggests sequential codes for ING and ITEM prefixes', () => {
    expect(suggestNextCode('ING', [])).toBe('ING-01');
    expect(suggestNextCode('ING', ['ING-01', 'ing-09', 'CUSTOM'])).toBe('ING-10');
    expect(suggestNextCode('ITEM', ['ITEM-03', 'ITEM-12'])).toBe('ITEM-13');
  });
});
