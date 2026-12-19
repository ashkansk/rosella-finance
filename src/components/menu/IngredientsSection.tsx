import { Fragment, useMemo, useState, type FormEvent } from 'react';
import { Check, History, Layers, Pencil, Plus, Trash2, X } from 'lucide-react';
import { JalaliDateInput } from '../JalaliDateInput';
import {
  mapMenuCogsError,
  useBatchUpdateIngredientPrices,
  useCreateIngredient,
  useDeleteIngredient,
  useUpdateIngredient,
} from '../../hooks/useMenuCogs';
import {
  buildIngredientPriceMap,
  calculateAllMenuCogs,
  getAffectedMenuItemIds,
  suggestNextCode,
} from '../../lib/finance/cogs';
import {
  INGREDIENT_KIND_LABELS,
  INGREDIENT_KINDS,
  type Ingredient,
  type IngredientKind,
  type IngredientPriceHistory,
  type MenuItem,
  type RecipeItem,
} from '../../lib/finance/types';
import { formatToman, parseTomanInput } from '../../lib/format';
import { todayIso } from '../../lib/jalali';
import { BatchPriceUpdateModal } from './BatchPriceUpdateModal';
import { IngredientPriceHistoryModal } from './IngredientPriceHistoryModal';

const DEFAULT_UNITS = ['گرم', 'کیلوگرم', 'عدد', 'میلی‌لیتر', 'لیتر', 'بطری', 'بسته'];
const DEFAULT_CATEGORIES = ['پروتئین', 'لبنیات', 'سس و ادویه', 'سبزیجات', 'خمیر و پاستا', 'نوشیدنی', 'بسته‌بندی'];

const subUnitPriceFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function getSubUnitPriceHint(unit: string, unitPrice: number): string | null {
  const trimmed = unit.trim();
  if (trimmed === 'کیلوگرم') {
    return `هر گرم: ${subUnitPriceFormatter.format(unitPrice / 1000)}`;
  }
  if (trimmed === 'لیتر') {
    return `هر میلی‌لیتر: ${subUnitPriceFormatter.format(unitPrice / 1000)}`;
  }
  return null;
}

interface IngredientsSectionProps {
  ingredients: Ingredient[];
  priceHistory: IngredientPriceHistory[];
  menuItems: MenuItem[];
  recipeItems: RecipeItem[];
  isLoading: boolean;
  error: unknown;
}

interface IngredientFormState {
  code: string;
  name: string;
  kind: IngredientKind;
  category: string;
  brand: string;
  unit: string;
  unit_price: string;
  effective_date: string;
  note: string;
}

export function IngredientsSection({
  ingredients,
  priceHistory,
  menuItems,
  recipeItems,
  isLoading,
  error,
}: IngredientsSectionProps) {
  const createIngredient = useCreateIngredient();
  const updateIngredient = useUpdateIngredient();
  const deleteIngredient = useDeleteIngredient();
  const quickBatchUpdate = useBatchUpdateIngredientPrices();

  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | IngredientKind>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Ingredient | null>(null);
  const [form, setForm] = useState<IngredientFormState>(() => ({
    code: '',
    name: '',
    kind: 'food',
    category: '',
    brand: '',
    unit: 'گرم',
    unit_price: '',
    effective_date: todayIso(),
    note: '',
  }));
  const [formError, setFormError] = useState<string | null>(null);

  // Fast inline price edit state
  const [inlineId, setInlineId] = useState<string | null>(null);
  const [inlinePrice, setInlinePrice] = useState('');
  const [inlineBrand, setInlineBrand] = useState('');
  const [inlineDate, setInlineDate] = useState(() => todayIso());
  const [inlineNote, setInlineNote] = useState('');
  const [inlineError, setInlineError] = useState<string | null>(null);

  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [historyTarget, setHistoryTarget] = useState<Ingredient | null>(null);

  const unitSuggestions = useMemo(() => {
    const set = new Set(DEFAULT_UNITS);
    for (const ing of ingredients) {
      if (ing.unit.trim()) set.add(ing.unit.trim());
    }
    return Array.from(set);
  }, [ingredients]);

  const categorySuggestions = useMemo(() => {
    const set = new Set(DEFAULT_CATEGORIES);
    for (const ing of ingredients) {
      if (ing.category.trim()) set.add(ing.category.trim());
    }
    return Array.from(set);
  }, [ingredients]);

  const brandSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const ing of ingredients) {
      if (ing.brand.trim()) set.add(ing.brand.trim());
    }
    return Array.from(set);
  }, [ingredients]);

  const distinctCategories = useMemo(() => {
    const set = new Set<string>();
    for (const ing of ingredients) {
      if (ing.category.trim()) set.add(ing.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [ingredients]);

  const usageCountByIngredientId = useMemo(() => {
    const counts = new Map<string, Set<string>>();
    for (const item of recipeItems) {
      const set = counts.get(item.ingredient_id) ?? new Set<string>();
      set.add(item.menu_item_id);
      counts.set(item.ingredient_id, set);
    }
    const result = new Map<string, number>();
    for (const [id, set] of counts) {
      result.set(id, set.size);
    }
    return result;
  }, [recipeItems]);

  const historyByIngredientId = useMemo(() => {
    const map = new Map<string, IngredientPriceHistory[]>();
    for (const entry of priceHistory) {
      const list = map.get(entry.ingredient_id);
      if (list) list.push(entry);
      else map.set(entry.ingredient_id, [entry]);
    }
    return map;
  }, [priceHistory]);

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredients.filter((ing) => {
      if (kindFilter !== 'all' && ing.kind !== kindFilter) return false;
      if (categoryFilter !== 'all' && ing.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        ing.name.toLowerCase().includes(q) ||
        (ing.code ?? '').toLowerCase().includes(q) ||
        ing.brand.toLowerCase().includes(q) ||
        ing.category.toLowerCase().includes(q)
      );
    });
  }, [ingredients, kindFilter, categoryFilter, search]);

  // Live COGS impact preview during inline price editing
  const inlineImpact = useMemo(() => {
    if (!inlineId) return [];
    const parsed = parseTomanInput(inlinePrice);
    if (parsed === null) return [];

    const ing = ingredients.find((x) => x.id === inlineId);
    if (!ing || parsed === ing.unit_price) return [];

    const affectedIds = new Set(getAffectedMenuItemIds(inlineId, recipeItems));
    if (affectedIds.size === 0) return [];

    const baseMap = buildIngredientPriceMap(ingredients);
    const nextMap = new Map(baseMap);
    nextMap.set(inlineId, parsed);

    const before = calculateAllMenuCogs(menuItems, recipeItems, ingredients, baseMap);
    const after = calculateAllMenuCogs(menuItems, recipeItems, ingredients, nextMap);

    return menuItems
      .filter((m) => affectedIds.has(m.id))
      .map((m) => ({
        menuItem: m,
        beforeTakeaway: before.get(m.id)?.takeawayUnitCogs ?? 0,
        afterTakeaway: after.get(m.id)?.takeawayUnitCogs ?? 0,
        beforeBase: before.get(m.id)?.baseUnitCogs ?? 0,
        afterBase: after.get(m.id)?.baseUnitCogs ?? 0,
      }));
  }, [inlineId, inlinePrice, ingredients, menuItems, recipeItems]);

  function openCreateForm() {
    setEditingItem(null);
    setForm({
      code: suggestNextCode('ING', ingredients.map((i) => i.code)),
      name: '',
      kind: 'food',
      category: '',
      brand: '',
      unit: 'گرم',
      unit_price: '',
      effective_date: todayIso(),
      note: '',
    });
    setFormError(null);
    setFormOpen(true);
  }

  function openEditForm(item: Ingredient) {
    setEditingItem(item);
    setForm({
      code: item.code ?? '',
      name: item.name,
      kind: item.kind,
      category: item.category,
      brand: item.brand,
      unit: item.unit,
      unit_price: String(item.unit_price),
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

  async function handleFormSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (!form.name.trim()) {
      setFormError('وارد کردن نام قلم الزامی است.');
      return;
    }
    if (!form.unit.trim()) {
      setFormError('وارد کردن واحد اندازه‌گیری الزامی است.');
      return;
    }

    const parsedPrice = parseTomanInput(form.unit_price);
    if (parsedPrice === null) {
      setFormError('قیمت واحد باید یک عدد صحیح غیرمنفی به تومان باشد.');
      return;
    }

    if (!form.effective_date) {
      setFormError('تاریخ اعمال قیمت الزامی است.');
      return;
    }

    const payload = {
      code: form.code.trim() || null,
      name: form.name.trim(),
      kind: form.kind,
      category: form.category.trim(),
      brand: form.brand.trim(),
      unit: form.unit.trim(),
      unit_price: parsedPrice,
    };

    try {
      if (editingItem) {
        const priceChanged =
          editingItem.unit_price !== parsedPrice || editingItem.brand !== payload.brand;
        await updateIngredient.mutateAsync({
          id: editingItem.id,
          input: payload,
          priceChanged,
          effective_date: form.effective_date,
          note: form.note,
        });
      } else {
        await createIngredient.mutateAsync({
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

  function startInlineEdit(item: Ingredient) {
    setInlineId(item.id);
    setInlinePrice(String(item.unit_price));
    setInlineBrand(item.brand);
    setInlineDate(todayIso());
    setInlineNote('');
    setInlineError(null);
  }

  async function saveInlineEdit(item: Ingredient) {
    setInlineError(null);
    const parsedPrice = parseTomanInput(inlinePrice);
    if (parsedPrice === null) {
      setInlineError('قیمت باید یک عدد صحیح غیرمنفی باشد.');
      return;
    }
    if (!inlineDate) {
      setInlineError('انتخاب تاریخ اعمال الزامی است.');
      return;
    }
    if (parsedPrice === item.unit_price && inlineBrand.trim() === item.brand) {
      setInlineId(null);
      return;
    }

    try {
      await quickBatchUpdate.mutateAsync([
        {
          ingredient_id: item.id,
          unit_price: parsedPrice,
          brand: inlineBrand.trim(),
          effective_date: inlineDate,
          note: inlineNote.trim(),
        },
      ]);
      setInlineId(null);
    } catch (err) {
      setInlineError(mapMenuCogsError(err));
    }
  }

  async function handleDelete(item: Ingredient) {
    setFormError(null);
    try {
      await deleteIngredient.mutateAsync(item.id);
    } catch (err) {
      setFormError(mapMenuCogsError(err));
    }
  }

  const isSaving = createIngredient.isPending || updateIngredient.isPending;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-neutral-900">مواد اولیه و اقلام بسته‌بندی</h2>
          <p className="text-sm text-neutral-500">
            با تغییر قیمت هر ماده اولیه یا بسته‌بندی، بهای تمام‌شده و قیمت پیشنهادی منو فوراً به‌روز می‌شود.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ingredients.length > 0 && (
            <button
              type="button"
              onClick={() => setBatchModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-50"
            >
              <Layers className="h-4 w-4" />
              <span>ثبت تغییر قیمت گروهی</span>
            </button>
          )}
          {!formOpen && (
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 rounded-md bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-neutral-800"
            >
              <Plus className="h-4 w-4" />
              <span>افزودن ماده / بسته‌بندی</span>
            </button>
          )}
        </div>
      </div>

      {/* Create / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleFormSubmit}
          className="rounded-lg border border-neutral-200 bg-white p-4 shadow-sm"
        >
          <h3 className="mb-4 text-sm font-bold text-neutral-900">
            {editingItem ? `ویرایش «${editingItem.name}»` : 'افزودن ماده اولیه یا قلم بسته‌بندی'}
          </h3>

          <datalist id="ing-unit-suggestions">
            {unitSuggestions.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
          <datalist id="ing-category-suggestions">
            {categorySuggestions.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <datalist id="ing-brand-suggestions">
            {brandSuggestions.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="ing-name" className="mb-1 block text-sm font-medium text-neutral-700">
                نام قلم
              </label>
              <input
                id="ing-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="مثال: پنیر موزارلا یا کیسه کرافت دسته‌دار"
                required
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ing-code" className="mb-1 block text-sm font-medium text-neutral-700">
                کد (اختیاری)
              </label>
              <input
                id="ing-code"
                type="text"
                dir="ltr"
                value={form.code}
                onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value }))}
                placeholder="ING-01"
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-left text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ing-kind" className="mb-1 block text-sm font-medium text-neutral-700">
                نوع قلم
              </label>
              <select
                id="ing-kind"
                value={form.kind}
                onChange={(e) => {
                  const nextKind = e.target.value as IngredientKind;
                  setForm((prev) => ({
                    ...prev,
                    kind: nextKind,
                    unit: nextKind === 'packaging' && !editingItem ? 'عدد' : prev.unit,
                    category:
                      nextKind === 'packaging' && !prev.category ? 'بسته‌بندی' : prev.category,
                  }));
                }}
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              >
                {INGREDIENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {INGREDIENT_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ing-category" className="mb-1 block text-sm font-medium text-neutral-700">
                دسته‌بندی (آزاد)
              </label>
              <input
                id="ing-category"
                type="text"
                list="ing-category-suggestions"
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                placeholder="لبنیات، پروتئین، بسته‌بندی..."
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ing-brand" className="mb-1 block text-sm font-medium text-neutral-700">
                برند (اختیاری)
              </label>
              <input
                id="ing-brand"
                type="text"
                list="ing-brand-suggestions"
                value={form.brand}
                onChange={(e) => setForm((prev) => ({ ...prev, brand: e.target.value }))}
                placeholder="مثال: کاله"
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ing-unit" className="mb-1 block text-sm font-medium text-neutral-700">
                واحد اندازه‌گیری
              </label>
              <input
                id="ing-unit"
                type="text"
                list="ing-unit-suggestions"
                value={form.unit}
                onChange={(e) => setForm((prev) => ({ ...prev, unit: e.target.value }))}
                placeholder="گرم، عدد، میلی‌لیتر..."
                required
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ing-price" className="mb-1 block text-sm font-medium text-neutral-700">
                قیمت هر واحد (تومان)
              </label>
              <input
                id="ing-price"
                type="text"
                dir="ltr"
                inputMode="numeric"
                value={form.unit_price}
                onChange={(e) => setForm((prev) => ({ ...prev, unit_price: e.target.value }))}
                placeholder="0"
                required
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-left text-sm tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <JalaliDateInput
              id="ing-effective-date"
              label="تاریخ اعمال قیمت"
              value={form.effective_date}
              onChange={(iso) => setForm((prev) => ({ ...prev, effective_date: iso }))}
              required
            />

            <div>
              <label htmlFor="ing-note" className="mb-1 block text-sm font-medium text-neutral-700">
                یادداشت تغییر قیمت (اختیاری)
              </label>
              <input
                id="ing-note"
                type="text"
                value={form.note}
                onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))}
                placeholder="علت قیمت یا تغییر برند"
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
              {isSaving ? 'در حال ذخیره...' : editingItem ? 'ذخیره تغییرات' : 'ثبت قلم'}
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

      {/* Filters */}
      {ingredients.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-200 bg-white p-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در کد، نام، برند یا دسته‌بندی..."
            className="min-w-56 flex-1 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
          />
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'all' | IngredientKind)}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
          >
            <option value="all">همه انواع</option>
            {INGREDIENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {INGREDIENT_KIND_LABELS[k]}
              </option>
            ))}
          </select>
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
        </div>
      )}

      {isLoading ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
          در حال بارگذاری مواد اولیه و بسته‌بندی...
        </div>
      ) : error ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-red-600">
          {mapMenuCogsError(error)}
        </div>
      ) : ingredients.length === 0 ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6">
          <h3 className="text-base font-bold text-neutral-900">هنوز ماده اولیه یا قلم بسته‌بندی ثبت نشده است</h3>
          <p className="mt-1 text-sm leading-6 text-neutral-600">
            برای محاسبه بهای تمام‌شده سالنی و بیرون‌بر، ابتدا مواد اولیه (مثلاً پنیر، گوشت، خمیر لازانیا) و اقلام بسته‌بندی (مثلاً کیسه کرافت، ظرف ۳۰۰ میل، ظرف سس) را تعریف کنید.
          </p>
          {!formOpen && (
            <button
              type="button"
              onClick={openCreateForm}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
            >
              <Plus className="h-4 w-4" />
              <span>ایجاد اولین قلم</span>
            </button>
          )}
        </div>
      ) : filteredIngredients.length === 0 ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
          موردی با فیلترهای انتخاب‌شده یافت نشد.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="w-full border-collapse text-right text-sm">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500">
                <th className="px-4 py-3 font-medium">کد</th>
                <th className="px-4 py-3 font-medium">نام</th>
                <th className="px-4 py-3 font-medium">نوع</th>
                <th className="px-4 py-3 font-medium">دسته / برند</th>
                <th className="px-4 py-3 font-medium">واحد</th>
                <th className="px-4 py-3 font-medium">قیمت واحد (تومان)</th>
                <th className="px-4 py-3 font-medium">آیتم‌های منو</th>
                <th className="px-4 py-3 text-left font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {filteredIngredients.map((item) => {
                const usageCount = usageCountByIngredientId.get(item.id) ?? 0;
                const isInlineEditing = inlineId === item.id;

                return (
                  <Fragment key={item.id}>
                    <tr>
                      <td className="px-4 py-3">
                        <span dir="ltr" className="text-xs text-neutral-600">
                          {item.code || '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-neutral-900">{item.name}</td>
                      <td className="px-4 py-3">
                        <span className="inline-block rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs text-neutral-700">
                          {INGREDIENT_KIND_LABELS[item.kind]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-600">
                        <div>{item.category || '—'}</div>
                        {item.brand && <div className="text-neutral-500">برند: {item.brand}</div>}
                      </td>
                      <td className="px-4 py-3 text-neutral-700">{item.unit}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() =>
                            isInlineEditing ? setInlineId(null) : startInlineEdit(item)
                          }
                          title="کلیک برای ویرایش سریع قیمت"
                          className="inline-flex items-center gap-1.5 rounded border border-transparent px-2 py-1 text-neutral-900 hover:border-neutral-300 hover:bg-neutral-50"
                        >
                          <span dir="ltr" className="font-semibold tabular-nums">
                            {formatToman(item.unit_price)}
                          </span>
                          <Pencil className="h-3 w-3 text-neutral-400" />
                        </button>
                        {(() => {
                          const hint = getSubUnitPriceHint(item.unit, item.unit_price);
                          return hint ? (
                            <div dir="ltr" className="px-2 text-left text-[11px] tabular-nums text-neutral-500">
                              {hint}
                            </div>
                          ) : null;
                        })()}
                      </td>
                      <td className="px-4 py-3">
                        <span dir="ltr" className="text-xs tabular-nums text-neutral-600">
                          {usageCount}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-left">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setHistoryTarget(item)}
                            className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                          >
                            <History className="h-3.5 w-3.5" />
                            <span>تاریخچه</span>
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
                            disabled={usageCount > 0 || deleteIngredient.isPending}
                            onClick={() => void handleDelete(item)}
                            title={
                              usageCount > 0
                                ? `در رسپی ${usageCount} آیتم منو استفاده شده و قابل حذف نیست.`
                                : 'حذف قلم'
                            }
                            className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>حذف</span>
                          </button>
                        </div>
                      </td>
                    </tr>

                    {isInlineEditing && (
                      <tr className="bg-neutral-50">
                        <td colSpan={8} className="px-4 py-3">
                          <div className="space-y-3">
                            <div className="grid gap-3 sm:grid-cols-4">
                              <div>
                                <label className="mb-1 block text-xs font-medium text-neutral-700">
                                  قیمت جدید (تومان)
                                </label>
                                <input
                                  type="text"
                                  dir="ltr"
                                  inputMode="numeric"
                                  value={inlinePrice}
                                  onChange={(e) => setInlinePrice(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void saveInlineEdit(item);
                                    } else if (e.key === 'Escape') {
                                      setInlineId(null);
                                    }
                                  }}
                                  autoFocus
                                  className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-left text-sm tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-neutral-700">
                                  برند
                                </label>
                                <input
                                  type="text"
                                  list="ing-brand-suggestions"
                                  value={inlineBrand}
                                  onChange={(e) => setInlineBrand(e.target.value)}
                                  className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                                />
                              </div>
                              <JalaliDateInput
                                label="تاریخ اعمال"
                                value={inlineDate}
                                onChange={setInlineDate}
                                required
                              />
                              <div>
                                <label className="mb-1 block text-xs font-medium text-neutral-700">
                                  یادداشت (اختیاری)
                                </label>
                                <input
                                  type="text"
                                  value={inlineNote}
                                  onChange={(e) => setInlineNote(e.target.value)}
                                  placeholder="علت تغییر قیمت یا برند"
                                  className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                                />
                              </div>
                            </div>

                            {inlineImpact.length > 0 && (
                              <div className="rounded border border-neutral-200 bg-white p-2.5">
                                <p className="mb-1.5 text-xs font-semibold text-neutral-700">
                                  اثر زنده روی بهای بیرون‌بر اقلام منو:
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  {inlineImpact.map((imp) => (
                                    <span
                                      key={imp.menuItem.id}
                                      className="inline-flex items-center gap-1.5 rounded border border-neutral-200 bg-neutral-50 px-2 py-1 text-xs text-neutral-800"
                                    >
                                      <span>{imp.menuItem.name}:</span>
                                      <span dir="ltr" className="tabular-nums font-semibold">
                                        {formatToman(imp.beforeTakeaway)} →{' '}
                                        {formatToman(imp.afterTakeaway)}
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {inlineError && <p className="text-xs text-red-600">{inlineError}</p>}

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={quickBatchUpdate.isPending}
                                onClick={() => void saveInlineEdit(item)}
                                className="inline-flex items-center gap-1 rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>{quickBatchUpdate.isPending ? 'در حال ثبت...' : 'ثبت قیمت'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setInlineId(null)}
                                className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>انصراف</span>
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {batchModalOpen && (
        <BatchPriceUpdateModal
          ingredients={ingredients}
          menuItems={menuItems}
          recipeItems={recipeItems}
          onClose={() => setBatchModalOpen(false)}
        />
      )}

      {historyTarget && (
        <IngredientPriceHistoryModal
          ingredient={historyTarget}
          history={historyByIngredientId.get(historyTarget.id) ?? []}
          onClose={() => setHistoryTarget(null)}
        />
      )}
    </section>
  );
}
