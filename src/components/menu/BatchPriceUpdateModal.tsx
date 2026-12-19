import { useMemo, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { JalaliDateInput } from '../JalaliDateInput';
import {
  mapMenuCogsError,
  useBatchUpdateIngredientPrices,
  type BatchIngredientPriceChangeItem,
} from '../../hooks/useMenuCogs';
import {
  buildIngredientPriceMap,
  calculateAllMenuCogs,
} from '../../lib/finance/cogs';
import {
  INGREDIENT_KIND_LABELS,
  INGREDIENT_KINDS,
  type Ingredient,
  type IngredientKind,
  type MenuItem,
  type RecipeItem,
} from '../../lib/finance/types';
import { formatToman, parseTomanInput } from '../../lib/format';
import { todayIso } from '../../lib/jalali';

interface BatchPriceUpdateModalProps {
  ingredients: Ingredient[];
  menuItems: MenuItem[];
  recipeItems: RecipeItem[];
  onClose: () => void;
}

interface RowDraft {
  priceText: string;
  brand: string;
  note: string;
}

export function BatchPriceUpdateModal({
  ingredients,
  menuItems,
  recipeItems,
  onClose,
}: BatchPriceUpdateModalProps) {
  const batchUpdate = useBatchUpdateIngredientPrices();

  const [effectiveDate, setEffectiveDate] = useState(() => todayIso());
  const [sharedNote, setSharedNote] = useState('');
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | IngredientKind>('all');
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const existingBrands = useMemo(() => {
    const set = new Set<string>();
    for (const ing of ingredients) {
      if (ing.brand.trim()) set.add(ing.brand.trim());
    }
    return Array.from(set);
  }, [ingredients]);

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredients.filter((ing) => {
      if (kindFilter !== 'all' && ing.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        ing.name.toLowerCase().includes(q) ||
        (ing.code ?? '').toLowerCase().includes(q) ||
        ing.brand.toLowerCase().includes(q) ||
        ing.category.toLowerCase().includes(q)
      );
    });
  }, [ingredients, kindFilter, search]);

  const parsedChanges = useMemo(() => {
    const items: Array<{
      ingredient: Ingredient;
      newPrice: number;
      newBrand: string;
      note: string;
    }> = [];
    const invalidIds = new Set<string>();

    for (const ing of ingredients) {
      const draft = drafts[ing.id];
      if (!draft) continue;

      const trimmedPrice = draft.priceText.trim();
      const trimmedBrand = draft.brand.trim();
      const hasPriceInput = trimmedPrice !== '';
      const brandChanged = trimmedBrand !== ing.brand;

      if (!hasPriceInput && !brandChanged) continue;

      let nextPrice = ing.unit_price;
      if (hasPriceInput) {
        const parsed = parseTomanInput(trimmedPrice);
        if (parsed === null) {
          invalidIds.add(ing.id);
          continue;
        }
        nextPrice = parsed;
      }

      if (nextPrice === ing.unit_price && !brandChanged) continue;

      items.push({
        ingredient: ing,
        newPrice: nextPrice,
        newBrand: trimmedBrand,
        note: draft.note.trim() || sharedNote.trim(),
      });
    }

    return { items, invalidIds };
  }, [drafts, ingredients, sharedNote]);

  // Compute live before -> after COGS & suggested-price impact on affected menu items
  const impactPreview = useMemo(() => {
    if (parsedChanges.items.length === 0) return [];

    const baseMap = buildIngredientPriceMap(ingredients);
    const nextMap = new Map(baseMap);
    for (const change of parsedChanges.items) {
      nextMap.set(change.ingredient.id, change.newPrice);
    }

    const before = calculateAllMenuCogs(menuItems, recipeItems, ingredients, baseMap);
    const after = calculateAllMenuCogs(menuItems, recipeItems, ingredients, nextMap);

    const impacts: Array<{
      menuItem: MenuItem;
      beforeBase: number;
      afterBase: number;
      beforeTakeaway: number;
      afterTakeaway: number;
      beforeSuggested: number | null;
      afterSuggested: number | null;
    }> = [];

    for (const item of menuItems) {
      const b = before.get(item.id);
      const a = after.get(item.id);
      if (!b || !a) continue;
      if (
        b.baseUnitCogs !== a.baseUnitCogs ||
        b.takeawayUnitCogs !== a.takeawayUnitCogs ||
        b.suggestedPrice !== a.suggestedPrice
      ) {
        impacts.push({
          menuItem: item,
          beforeBase: b.baseUnitCogs,
          afterBase: a.baseUnitCogs,
          beforeTakeaway: b.takeawayUnitCogs,
          afterTakeaway: a.takeawayUnitCogs,
          beforeSuggested: b.suggestedPrice,
          afterSuggested: a.suggestedPrice,
        });
      }
    }

    return impacts;
  }, [ingredients, menuItems, parsedChanges.items, recipeItems]);

  function updateDraft(ing: Ingredient, patch: Partial<RowDraft>) {
    setDrafts((prev) => {
      const current: RowDraft = prev[ing.id] ?? {
        priceText: '',
        brand: ing.brand,
        note: '',
      };
      return {
        ...prev,
        [ing.id]: { ...current, ...patch },
      };
    });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (!effectiveDate) {
      setFormError('انتخاب تاریخ اعمال الزامی است.');
      return;
    }

    if (parsedChanges.invalidIds.size > 0) {
      setFormError('قیمت واردشده برای برخی ردیف‌ها نامعتبر است (عدد صحیح غیرمنفی وارد کنید).');
      return;
    }

    if (parsedChanges.items.length === 0) {
      setFormError('هیچ تغییری در قیمت یا برند ثبت نشده است.');
      return;
    }

    const payload: BatchIngredientPriceChangeItem[] = parsedChanges.items.map((item) => ({
      ingredient_id: item.ingredient.id,
      unit_price: item.newPrice,
      brand: item.newBrand,
      effective_date: effectiveDate,
      note: item.note,
    }));

    try {
      await batchUpdate.mutateAsync(payload);
      onClose();
    } catch (err) {
      setFormError(mapMenuCogsError(err));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-lg border border-neutral-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-neutral-900">ثبت تغییر قیمت گروهی</h3>
            <p className="mt-0.5 text-xs text-neutral-500">
              قیمت یا برند یک یا چند قلم را با تاریخ اعمال مشخص ویرایش کرده و اثر آن روی بهای تمام‌شده منو را پیش از تأیید ببینید.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-neutral-500 hover:bg-neutral-100"
            aria-label="بستن"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          {/* Shared metadata & filters */}
          <div className="space-y-3 border-b border-neutral-200 bg-neutral-50 px-5 py-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <JalaliDateInput
                id="batch-effective-date"
                label="تاریخ اعمال تغییر"
                value={effectiveDate}
                onChange={setEffectiveDate}
                required
              />
              <div className="sm:col-span-2">
                <label htmlFor="batch-shared-note" className="mb-1 block text-sm font-medium text-neutral-700">
                  توضیح مشترک (اختیاری)
                </label>
                <input
                  id="batch-shared-note"
                  type="text"
                  value={sharedNote}
                  onChange={(e) => setSharedNote(e.target.value)}
                  placeholder="مثال: فاکتور خرید هفتگی / تغییر برند پنیر"
                  className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجو بر اساس نام، کد، برند یا دسته‌بندی..."
                className="min-w-56 flex-1 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
              <select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value as 'all' | IngredientKind)}
                className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              >
                <option value="all">همه اقلام</option>
                {INGREDIENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {INGREDIENT_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Editable grid */}
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
            <datalist id="batch-brand-suggestions">
              {existingBrands.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>

            <table className="w-full border-collapse text-right text-sm">
              <thead>
                <tr className="border-b border-neutral-200 text-xs text-neutral-500">
                  <th className="py-2 pl-3 font-medium">نام قلم</th>
                  <th className="py-2 pl-3 font-medium">واحد</th>
                  <th className="py-2 pl-3 font-medium">قیمت فعلی</th>
                  <th className="py-2 pl-3 font-medium">قیمت جدید (تومان)</th>
                  <th className="py-2 pl-3 font-medium">برند</th>
                  <th className="py-2 font-medium">یادداشت ردیف (اختیاری)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredIngredients.map((ing) => {
                  const draft = drafts[ing.id];
                  const isInvalid = parsedChanges.invalidIds.has(ing.id);

                  return (
                    <tr key={ing.id}>
                      <td className="py-2 pl-3">
                        <div className="font-medium text-neutral-900">{ing.name}</div>
                        <div className="text-xs text-neutral-500">
                          {INGREDIENT_KIND_LABELS[ing.kind]}
                          {ing.category ? ` • ${ing.category}` : ''}
                        </div>
                      </td>
                      <td className="py-2 pl-3 text-neutral-600">{ing.unit}</td>
                      <td className="py-2 pl-3">
                        <span dir="ltr" className="tabular-nums text-neutral-700">
                          {formatToman(ing.unit_price)}
                        </span>
                      </td>
                      <td className="py-2 pl-3">
                        <input
                          type="text"
                          dir="ltr"
                          inputMode="numeric"
                          value={draft?.priceText ?? ''}
                          onChange={(e) => updateDraft(ing, { priceText: e.target.value })}
                          placeholder={formatToman(ing.unit_price)}
                          className={[
                            'w-32 rounded-md border bg-white px-2.5 py-1.5 text-left text-sm tabular-nums focus:outline-none',
                            isInvalid
                              ? 'border-red-500 text-red-700'
                              : 'border-neutral-300 text-neutral-900 focus:border-neutral-900',
                          ].join(' ')}
                        />
                      </td>
                      <td className="py-2 pl-3">
                        <input
                          type="text"
                          list="batch-brand-suggestions"
                          value={draft?.brand ?? ing.brand}
                          onChange={(e) => updateDraft(ing, { brand: e.target.value })}
                          placeholder="برند..."
                          className="w-32 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                        />
                      </td>
                      <td className="py-2">
                        <input
                          type="text"
                          value={draft?.note ?? ''}
                          onChange={(e) => updateDraft(ing, { note: e.target.value })}
                          placeholder="در صورت خالی بودن از توضیح مشترک استفاده می‌شود"
                          className="w-full min-w-44 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Impact Preview */}
            {impactPreview.length > 0 && (
              <div className="mt-4 rounded-md border border-neutral-200 bg-neutral-50 p-3">
                <p className="text-xs font-bold text-neutral-800">
                  پیش‌نمایش اثر روی بهای تمام‌شده ({impactPreview.length} آیتم منو):
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {impactPreview.map((item) => (
                    <div
                      key={item.menuItem.id}
                      className="flex items-center justify-between rounded border border-neutral-200 bg-white px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-neutral-900">
                        {item.menuItem.name}
                        {item.menuItem.variant ? ` (${item.menuItem.variant})` : ''}
                      </span>
                      <span dir="ltr" className="tabular-nums text-neutral-700">
                        {formatToman(item.beforeTakeaway)} → {formatToman(item.afterTakeaway)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 px-5 py-3">
            <div className="text-xs text-neutral-600">
              {parsedChanges.items.length > 0 ? (
                <span>{parsedChanges.items.length} قلم برای ثبت آماده است.</span>
              ) : (
                <span>حداقل قیمت یا برند یک قلم را تغییر دهید.</span>
              )}
              {formError && <p className="mt-1 text-sm text-red-600">{formError}</p>}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={batchUpdate.isPending || parsedChanges.items.length === 0}
                className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
              >
                {batchUpdate.isPending ? 'در حال ثبت...' : 'تأیید و ثبت تغییرات'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
