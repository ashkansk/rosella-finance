import { useMemo, useState } from 'react';
import { IngredientsSection } from '../components/menu/IngredientsSection';
import { MenuItemsSection } from '../components/menu/MenuItemsSection';
import {
  useAllIngredientPriceHistory,
  useAllMenuItemPriceHistory,
  useAllRecipeHistory,
  useIngredients,
  useMenuItems,
  useRecipeItems,
} from '../hooks/useMenuCogs';
import { calculateAllMenuCogs } from '../lib/finance/cogs';
import { formatPercent, rateToPercent } from '../lib/format';

type MenuTab = 'catalog' | 'ingredients';

export function MenuPage() {
  const [activeTab, setActiveTab] = useState<MenuTab>('catalog');

  const ingredientsQuery = useIngredients();
  const ingredientPriceHistoryQuery = useAllIngredientPriceHistory();
  const menuItemsQuery = useMenuItems();
  const menuPriceHistoryQuery = useAllMenuItemPriceHistory();
  const recipeItemsQuery = useRecipeItems();
  const recipeHistoryQuery = useAllRecipeHistory();

  const ingredients = ingredientsQuery.data ?? [];
  const ingredientPriceHistory = ingredientPriceHistoryQuery.data ?? [];
  const menuItems = menuItemsQuery.data ?? [];
  const menuPriceHistory = menuPriceHistoryQuery.data ?? [];
  const recipeItems = recipeItemsQuery.data ?? [];
  const recipeHistory = recipeHistoryQuery.data ?? [];

  const stats = useMemo(() => {
    const activeMenu = menuItems.filter((m) => m.is_active);
    const foodCount = ingredients.filter((i) => i.kind === 'food').length;
    const packagingCount = ingredients.filter((i) => i.kind === 'packaging').length;

    const summaries = calculateAllMenuCogs(activeMenu, recipeItems, ingredients);
    let basePctSum = 0;
    let basePctCount = 0;
    let takeawayPctSum = 0;
    let takeawayPctCount = 0;

    for (const item of activeMenu) {
      const s = summaries.get(item.id);
      if (!s) continue;
      if (s.baseFoodCostPct !== null && s.baseLineCount > 0) {
        basePctSum += s.baseFoodCostPct;
        basePctCount += 1;
      }
      if (s.takeawayFoodCostPct !== null && s.baseLineCount + s.packagingLineCount > 0) {
        takeawayPctSum += s.takeawayFoodCostPct;
        takeawayPctCount += 1;
      }
    }

    return {
      activeMenuCount: activeMenu.length,
      foodCount,
      packagingCount,
      avgBaseFoodCostPct: basePctCount > 0 ? basePctSum / basePctCount : null,
      avgTakeawayFoodCostPct: takeawayPctCount > 0 ? takeawayPctSum / takeawayPctCount : null,
    };
  }, [ingredients, menuItems, recipeItems]);

  const menuLoading =
    menuItemsQuery.isLoading || ingredientsQuery.isLoading || recipeItemsQuery.isLoading;
  const menuError =
    menuItemsQuery.error ?? ingredientsQuery.error ?? recipeItemsQuery.error;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-neutral-900">منو و بهای تمام‌شده (COGS)</h1>
        <p className="mt-1 text-sm text-neutral-500">
          مدیریت مواد اولیه، اقلام بسته‌بندی، رسپی سالنی/بیرون‌بر، قیمت‌گذاری با ضریب و تاریخچه تغییرات.
        </p>
      </div>

      {/* Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-neutral-200 bg-white p-3.5">
          <p className="text-xs text-neutral-500">آیتم‌های فعال منو</p>
          <p dir="ltr" className="mt-1 text-lg font-bold tabular-nums text-neutral-900">
            {stats.activeMenuCount}
          </p>
        </div>
        <div className="rounded-lg border border-neutral-200 bg-white p-3.5">
          <p className="text-xs text-neutral-500">مواد اولیه / بسته‌بندی</p>
          <p dir="ltr" className="mt-1 text-lg font-bold tabular-nums text-neutral-900">
            {stats.foodCount} / {stats.packagingCount}
          </p>
        </div>
        <div className="rounded-lg border border-neutral-200 bg-white p-3.5">
          <p className="text-xs text-neutral-500">میانگین فودکاست سالنی</p>
          <p dir="ltr" className="mt-1 text-lg font-bold tabular-nums text-neutral-900">
            {stats.avgBaseFoodCostPct !== null
              ? formatPercent(rateToPercent(stats.avgBaseFoodCostPct), 1)
              : '—'}
          </p>
        </div>
        <div className="rounded-lg border border-neutral-200 bg-white p-3.5">
          <p className="text-xs text-neutral-500">میانگین فودکاست بیرون‌بر</p>
          <p dir="ltr" className="mt-1 text-lg font-bold tabular-nums text-neutral-900">
            {stats.avgTakeawayFoodCostPct !== null
              ? formatPercent(rateToPercent(stats.avgTakeawayFoodCostPct), 1)
              : '—'}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-neutral-200">
        <nav className="-mb-px flex flex-wrap gap-2" aria-label="بخش‌های منو و بهای تمام‌شده">
          {[
            { id: 'catalog' as const, label: 'منو و بهای تمام‌شده' },
            { id: 'ingredients' as const, label: 'مواد اولیه و بسته‌بندی' },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={[
                  'border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'border-neutral-900 text-neutral-900'
                    : 'border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-700',
                ].join(' ')}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div>
        {activeTab === 'catalog' && (
          <MenuItemsSection
            menuItems={menuItems}
            ingredients={ingredients}
            recipeItems={recipeItems}
            recipeHistory={recipeHistory}
            menuPriceHistory={menuPriceHistory}
            ingredientPriceHistory={ingredientPriceHistory}
            isLoading={menuLoading}
            error={menuError}
          />
        )}
        {activeTab === 'ingredients' && (
          <IngredientsSection
            ingredients={ingredients}
            priceHistory={ingredientPriceHistory}
            menuItems={menuItems}
            recipeItems={recipeItems}
            isLoading={ingredientsQuery.isLoading}
            error={ingredientsQuery.error}
          />
        )}
      </div>
    </div>
  );
}
