import { useMemo, useState, type FormEvent } from 'react';
import { BookOpen, Pencil, Plus, Power, RotateCcw } from 'lucide-react';
import { JalaliDateInput } from '../JalaliDateInput';
import {
  mapMenuCogsError,
  useCreateMenuItem,
  useToggleMenuItemActive,
  useUpdateMenuItem,
} from '../../hooks/useMenuCogs';
import {
  calculateAllMenuCogs,
  calculateMenuItemCogsAsOf,
  suggestNextCode,
} from '../../lib/finance/cogs';
import type {
  Ingredient,
  IngredientPriceHistory,
  MenuItem,
  MenuItemCogsSummary,
  MenuItemPriceHistory,
  RecipeHistory,
  RecipeItem,
} from '../../lib/finance/types';
import {
  formatPercent,
  formatToman,
  parseDecimalInput,
  parseTomanInput,
  rateToPercent,
} from '../../lib/format';
import { isoToJalali, todayIso } from '../../lib/jalali';
import { MenuItemDrawer } from './MenuItemDrawer';

const DEFAULT_MENU_CATEGORIES = ['لازانیا', 'پیش‌غذا', 'نوشیدنی', 'ماکتیل', 'سس و کنارغذا'];

interface MenuItemsSectionProps {
  menuItems: MenuItem[];
  ingredients: Ingredient[];
  recipeItems: RecipeItem[];
  recipeHistory: RecipeHistory[];
  menuPriceHistory: MenuItemPriceHistory[];
  ingredientPriceHistory: IngredientPriceHistory[];
  isLoading: boolean;
  error: unknown;
}

interface MenuItemFormState {
  code: string;
  name: string;
  variant: string;
  category: string;
  menu_price: string;
  target_cogs_multiplier: string;
  effective_date: string;
  note: string;
}

export function MenuItemsSection({
  menuItems,
  ingredients,
  recipeItems,
  recipeHistory,
  menuPriceHistory,
  ingredientPriceHistory,
  isLoading,
  error,
}: MenuItemsSectionProps) {
  const createMenuItem = useCreateMenuItem();
  const updateMenuItem = useUpdateMenuItem();
  const toggleActive = useToggleMenuItemActive();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showInactive, setShowInactive] = useState(false);
  const [asOfDate, setAsOfDate] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [form, setForm] = useState<MenuItemFormState>(() => ({
    code: '',
    name: '',
    variant: '',
    category: '',
    menu_price: '',
    target_cogs_multiplier: '',
    effective_date: todayIso(),
    note: '',
  }));
  const [formError, setFormError] = useState<string | null>(null);

  const [drawerItemId, setDrawerItemId] = useState<string | null>(null);

  const categorySuggestions = useMemo(() => {
    const set = new Set(DEFAULT_MENU_CATEGORIES);
    for (const item of menuItems) {
      if (item.category.trim()) set.add(item.category.trim());
    }
    return Array.from(set);
  }, [menuItems]);

  const distinctCategories = useMemo(() => {
    const set = new Set<string>();
    for (const item of menuItems) {
      if (item.category.trim()) set.add(item.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [menuItems]);

  const ingredientsById = useMemo(
    () => new Map(ingredients.map((i) => [i.id, i])),
    [ingredients],
  );

  const recipeHistoryByMenuItem = useMemo(() => {
    const map = new Map<string, RecipeHistory[]>();
    for (const r of recipeHistory) {
      const list = map.get(r.menu_item_id);
      if (list) list.push(r);
      else map.set(r.menu_item_id, [r]);
    }
    return map;
  }, [recipeHistory]);

  const menuPriceHistoryByItem = useMemo(() => {
    const map = new Map<string, MenuItemPriceHistory[]>();
    for (const p of menuPriceHistory) {
      const list = map.get(p.menu_item_id);
      if (list) list.push(p);
      else map.set(p.menu_item_id, [p]);
    }
    return map;
  }, [menuPriceHistory]);

  const ingredientPriceHistoryById = useMemo(() => {
    const map = new Map<string, IngredientPriceHistory[]>();
    for (const h of ingredientPriceHistory) {
      const list = map.get(h.ingredient_id);
      if (list) list.push(h);
      else map.set(h.ingredient_id, [h]);
    }
    return map;
  }, [ingredientPriceHistory]);

  const liveSummaries = useMemo(
    () => calculateAllMenuCogs(menuItems, recipeItems, ingredients),
    [menuItems, recipeItems, ingredients],
  );

  const activeSummaries = useMemo(() => {
    if (!asOfDate) return liveSummaries;

    const map = new Map<string, MenuItemCogsSummary>();
    for (const item of menuItems) {
      const currentLines = recipeItems.filter((r) => r.menu_item_id === item.id);
      map.set(
        item.id,
        calculateMenuItemCogsAsOf(
          item,
          asOfDate,
          recipeHistoryByMenuItem.get(item.id) ?? [],
          menuPriceHistoryByItem.get(item.id) ?? [],
          ingredientPriceHistoryById,
          currentLines,
          ingredientsById,
        ),
      );
    }
    return map;
  }, [
    asOfDate,
    liveSummaries,
    menuItems,
    recipeItems,
    recipeHistoryByMenuItem,
    menuPriceHistoryByItem,
    ingredientPriceHistoryById,
    ingredientsById,
  ]);

  const filteredMenuItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (!showInactive && !item.is_active) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        (item.variant ?? '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [menuItems, showInactive, categoryFilter, search]);

  const drawerItem = useMemo(
    () => menuItems.find((m) => m.id === drawerItemId) ?? null,
    [menuItems, drawerItemId],
  );

  function openCreateForm() {
    setEditingItem(null);
    setForm({
      code: suggestNextCode('ITEM', menuItems.map((m) => m.code)),
      name: '',
      variant: '',
      category: '',
      menu_price: '',
      target_cogs_multiplier: '',
      effective_date: todayIso(),
      note: '',
    });
    setFormError(null);
    setFormOpen(true);
  }

  function openEditForm(item: MenuItem) {
    setEditingItem(item);
    setForm({
      code: item.code,
      name: item.name,
      variant: item.variant ?? '',
      category: item.category,
      menu_price: String(item.menu_price),
      target_cogs_multiplier:
        item.target_cogs_multiplier !== null ? String(item.target_cogs_multiplier) : '',
      effective_date: todayIso(),
      note: '',
    });
    setFormError(null);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingItem(null);
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (!form.code.trim()) {
      setFormError('کد آیتم منو الزامی است.');
      return;
    }
    if (!form.name.trim()) {
      setFormError('نام آیتم منو الزامی است.');
      return;
    }
    if (!form.category.trim()) {
      setFormError('دسته‌بندی آیتم منو الزامی است.');
      return;
    }

    const parsedPrice = parseTomanInput(form.menu_price);
    if (parsedPrice === null) {
      setFormError('قیمت منو باید یک عدد صحیح غیرمنفی به تومان باشد.');
      return;
    }

    let parsedMultiplier: number | null = null;
    if (form.target_cogs_multiplier.trim() !== '') {
      parsedMultiplier = parseDecimalInput(form.target_cogs_multiplier, { maxDecimals: 2 });
      if (parsedMultiplier === null) {
        setFormError('ضریب قیمت‌گذاری باید عددی مثبت (حداکثر ۲ رقم اعشار) باشد.');
        return;
      }
    }

    if (!form.effective_date) {
      setFormError('تاریخ اعمال قیمت الزامی است.');
      return;
    }

    const payload = {
      code: form.code.trim(),
      name: form.name.trim(),
      variant: form.variant.trim() || null,
      category: form.category.trim(),
      menu_price: parsedPrice,
      target_cogs_multiplier: parsedMultiplier,
    };

    try {
      if (editingItem) {
        await updateMenuItem.mutateAsync({
          id: editingItem.id,
          input: payload,
          priceChanged: editingItem.menu_price !== parsedPrice,
          effective_date: form.effective_date,
          note: form.note,
        });
      } else {
        await createMenuItem.mutateAsync({
          input: payload,
          effective_date: form.effective_date,
          note: form.note,
        });
      }
      closeForm();
    } catch (err) {
      setFormError(mapMenuCogsError(err));
    }
  }

  async function handleToggleActive(item: MenuItem) {
    setFormError(null);
    try {
      await toggleActive.mutateAsync({ id: item.id, is_active: !item.is_active });
    } catch (err) {
      setFormError(mapMenuCogsError(err));
    }
  }

  const isSaving = createMenuItem.isPending || updateMenuItem.isPending;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-neutral-900">کاتالوگ منو و بهای تمام‌شده</h2>
          <p className="text-sm text-neutral-500">
            مقایسه بهای سالنی (پایه)، هزینه بسته‌بندی، بهای بیرون‌بر و قیمت پیشنهادی بر اساس ضریب هر آیتم.
          </p>
        </div>
        {!formOpen && (
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-1.5 rounded-md bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            <Plus className="h-4 w-4" />
            <span>افزودن آیتم منو</span>
          </button>
        )}
      </div>

      {/* Create / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-neutral-200 bg-white p-4 shadow-sm"
        >
          <h3 className="mb-4 text-sm font-bold text-neutral-900">
            {editingItem ? `ویرایش «${editingItem.name}»` : 'افزودن آیتم منو جدید'}
          </h3>

          <datalist id="menu-category-suggestions">
            {categorySuggestions.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="menu-code" className="mb-1 block text-sm font-medium text-neutral-700">
                کد آیتم
              </label>
              <input
                id="menu-code"
                type="text"
                dir="ltr"
                value={form.code}
                onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value }))}
                placeholder="ITEM-01"
                required
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-left text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="menu-name" className="mb-1 block text-sm font-medium text-neutral-700">
                نام آیتم
              </label>
              <input
                id="menu-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="مثال: لازانیا اورو"
                required
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="menu-variant" className="mb-1 block text-sm font-medium text-neutral-700">
                سایز / نوع (اختیاری)
              </label>
              <input
                id="menu-variant"
                type="text"
                value={form.variant}
                onChange={(e) => setForm((prev) => ({ ...prev, variant: e.target.value }))}
                placeholder="مثال: تک‌نفره، بزرگ"
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="menu-category" className="mb-1 block text-sm font-medium text-neutral-700">
                دسته‌بندی (آزاد)
              </label>
              <input
                id="menu-category"
                type="text"
                list="menu-category-suggestions"
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                placeholder="لازانیا، ماکتیل..."
                required
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="menu-price" className="mb-1 block text-sm font-medium text-neutral-700">
                قیمت فروش منو (تومان)
              </label>
              <input
                id="menu-price"
                type="text"
                dir="ltr"
                inputMode="numeric"
                value={form.menu_price}
                onChange={(e) => setForm((prev) => ({ ...prev, menu_price: e.target.value }))}
                placeholder="0"
                required
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-left text-sm tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="menu-multiplier"
                className="mb-1 block text-sm font-medium text-neutral-700"
              >
                ضریب هدف روی بهای پایه (اختیاری)
              </label>
              <input
                id="menu-multiplier"
                type="text"
                dir="ltr"
                inputMode="decimal"
                value={form.target_cogs_multiplier}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, target_cogs_multiplier: e.target.value }))
                }
                placeholder="مثال: 3.2"
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-left text-sm tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <JalaliDateInput
              id="menu-effective-date"
              label="تاریخ اعمال قیمت"
              value={form.effective_date}
              onChange={(iso) => setForm((prev) => ({ ...prev, effective_date: iso }))}
              required
            />

            <div className="sm:col-span-2">
              <label htmlFor="menu-note" className="mb-1 block text-sm font-medium text-neutral-700">
                یادداشت (اختیاری)
              </label>
              <input
                id="menu-note"
                type="text"
                value={form.note}
                onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))}
                placeholder="توضیح قیمت یا تغییر"
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>
          </div>

          {formError && <p className="mt-3 text-sm text-red-600">{formError}</p>}

          <div className="mt-4 flex items-center gap-2">
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              {isSaving ? 'در حال ذخیره...' : editingItem ? 'ذخیره تغییرات' : 'ثبت آیتم'}
            </button>
            <button
              type="button"
              onClick={closeForm}
              className="rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            >
              انصراف
            </button>
          </div>
        </form>
      )}

      {!formOpen && formError && <p className="text-sm text-red-600">{formError}</p>}

      {/* Filters & Historical Inspection */}
      {menuItems.length > 0 && (
        <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-neutral-200 bg-white p-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو در کد، نام یا دسته‌بندی..."
              className="min-w-52 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
            />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
            >
              <option value="all">همه دسته‌ها</option>
              {distinctCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <label className="inline-flex cursor-pointer items-center gap-1.5 px-2 text-xs text-neutral-700">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="rounded border-neutral-300"
              />
              <span>نمایش غیرفعال‌ها</span>
            </label>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <JalaliDateInput
              id="menu-as-of-date"
              label="مشاهده بهای تمام‌شده در تاریخ:"
              value={asOfDate}
              onChange={setAsOfDate}
              placeholder="نمای زنده (امروز)"
              className="w-44"
            />
            {asOfDate && (
              <button
                type="button"
                onClick={() => setAsOfDate('')}
                className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>بازگشت به امروز</span>
              </button>
            )}
          </div>
        </div>
      )}

      {asOfDate && (
        <div className="rounded-md border border-neutral-200 bg-neutral-50 px-3.5 py-2 text-xs text-neutral-700">
          در حال نمایش کاتالوگ بر اساس رسپی و قیمت‌های فعال در تاریخ{' '}
          <span dir="ltr" className="font-bold tabular-nums">
            {isoToJalali(asOfDate)}
          </span>
          .
        </div>
      )}

      {isLoading ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
          در حال بارگذاری منو...
        </div>
      ) : error ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-red-600">
          {mapMenuCogsError(error)}
        </div>
      ) : menuItems.length === 0 ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6">
          <h3 className="text-base font-bold text-neutral-900">هنوز آیتم منویی ثبت نشده است</h3>
          <p className="mt-1 text-sm leading-6 text-neutral-600">
            اقلام منو را ثبت کنید و سپس از طریق «رسپی و سود»، مواد اولیه سالنی و بسته‌بندی بیرون‌بر هر آیتم را متصل کنید.
          </p>
          {!formOpen && (
            <button
              type="button"
              onClick={openCreateForm}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
            >
              <Plus className="h-4 w-4" />
              <span>ایجاد اولین آیتم منو</span>
            </button>
          )}
        </div>
      ) : filteredMenuItems.length === 0 ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
          آیتمی با فیلترهای انتخاب‌شده یافت نشد.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="w-full border-collapse text-right text-sm">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500">
                <th className="px-3 py-3 font-medium">کد</th>
                <th className="px-3 py-3 font-medium">نام آیتم</th>
                <th className="px-3 py-3 font-medium">قیمت منو</th>
                <th className="px-3 py-3 font-medium">بهای سالنی</th>
                <th className="px-3 py-3 font-medium">بسته‌بندی</th>
                <th className="px-3 py-3 font-medium">بهای بیرون‌بر</th>
                <th className="px-3 py-3 font-medium">فودکاست (سالن / بیرون‌بر)</th>
                <th className="px-3 py-3 font-medium">ضریب و قیمت پیشنهادی</th>
                <th className="px-3 py-3 font-medium">وضعیت</th>
                <th className="px-3 py-3 text-left font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {filteredMenuItems.map((item) => {
                const summary = activeSummaries.get(item.id);
                const hasRecipe = (summary?.baseLineCount ?? 0) + (summary?.packagingLineCount ?? 0) > 0;

                return (
                  <tr
                    key={item.id}
                    className={item.is_active ? '' : 'bg-neutral-50 text-neutral-400'}
                  >
                    <td className="px-3 py-3">
                      <span dir="ltr" className="text-xs text-neutral-600">
                        {item.code}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-neutral-900">
                        {item.name}
                        {item.variant && (
                          <span className="mr-1 text-xs font-normal text-neutral-500">
                            ({item.variant})
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-neutral-500">
                        {item.category}
                        {!hasRecipe && (
                          <span className="mr-1.5 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-500">
                            بدون رسپی
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span dir="ltr" className="font-semibold tabular-nums text-neutral-900">
                        {formatToman(summary?.menuPrice ?? item.menu_price)}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span dir="ltr" className="tabular-nums text-neutral-800">
                        {formatToman(summary?.baseUnitCogs ?? 0)}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span dir="ltr" className="tabular-nums text-neutral-700">
                        {formatToman(summary?.packagingCost ?? 0)}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span dir="ltr" className="font-medium tabular-nums text-neutral-900">
                        {formatToman(summary?.takeawayUnitCogs ?? 0)}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span dir="ltr" className="text-xs tabular-nums text-neutral-700">
                        {summary?.baseFoodCostPct !== null && summary?.baseFoodCostPct !== undefined
                          ? formatPercent(rateToPercent(summary.baseFoodCostPct), 1)
                          : '—'}
                        {' / '}
                        {summary?.takeawayFoodCostPct !== null &&
                        summary?.takeawayFoodCostPct !== undefined
                          ? formatPercent(rateToPercent(summary.takeawayFoodCostPct), 1)
                          : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {item.target_cogs_multiplier !== null && summary?.suggestedPrice !== null && summary ? (
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 text-xs">
                            <span dir="ltr" className="rounded bg-neutral-100 px-1.5 py-0.5 tabular-nums text-neutral-600">
                              {item.target_cogs_multiplier}×
                            </span>
                            <span dir="ltr" className="font-semibold tabular-nums text-neutral-900">
                              {formatToman(summary.suggestedPrice)}
                            </span>
                          </div>
                          {summary.priceVariance !== null && (
                            <div
                              dir="ltr"
                              className={[
                                'text-[11px] tabular-nums',
                                summary.priceVariance < 0
                                  ? 'font-semibold text-red-600'
                                  : 'text-neutral-500',
                              ].join(' ')}
                            >
                              {summary.priceVariance > 0
                                ? `+${formatToman(summary.priceVariance)}`
                                : formatToman(summary.priceVariance)}
                              {summary.priceVariance < 0 ? ' (کمتر از قیمت محاسبه‌شده)' : ''}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-neutral-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={[
                          'inline-block rounded px-2 py-0.5 text-xs',
                          item.is_active
                            ? 'bg-neutral-900 text-white'
                            : 'bg-neutral-200 text-neutral-600',
                        ].join(' ')}
                      >
                        {item.is_active ? 'فعال' : 'غیرفعال'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-left">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDrawerItemId(item.id)}
                          className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>رسپی و سود</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>ویرایش</span>
                        </button>
                        <button
                          type="button"
                          disabled={toggleActive.isPending}
                          onClick={() => void handleToggleActive(item)}
                          className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
                        >
                          <Power className="h-3.5 w-3.5" />
                          <span>{item.is_active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {drawerItem && (
        <MenuItemDrawer
          menuItem={drawerItem}
          ingredients={ingredients}
          recipeItems={recipeItems}
          recipeHistory={recipeHistory}
          menuPriceHistory={menuPriceHistory}
          allIngredientPriceHistory={ingredientPriceHistory}
          onClose={() => setDrawerItemId(null)}
        />
      )}
    </section>
  );
}
