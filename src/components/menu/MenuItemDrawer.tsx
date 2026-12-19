import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { JalaliDateInput } from '../JalaliDateInput';
import {
  mapMenuCogsError,
  useAddMenuItemPriceHistory,
  useDeleteMenuItemPriceHistoryEntry,
  useDeleteRecipeHistoryEntry,
  useSaveMenuItemRecipe,
  useUpdateMenuItemMultiplier,
  useUpdateMenuItemPriceHistoryEntry,
  useUpdateRecipeHistoryEntry,
} from '../../hooks/useMenuCogs';
import {
  buildIngredientPriceMap,
  buildMenuItemProfitTimeline,
  calculateMenuItemCogs,
  calculateRecipeLineCost,
  compareHistoryDesc,
} from '../../lib/finance/cogs';
import type {
  Ingredient,
  IngredientPriceHistory,
  MenuItem,
  MenuItemPriceHistory,
  RecipeHistory,
  RecipeHistorySnapshotItem,
  RecipeItem,
  RecipeUsageScope,
} from '../../lib/finance/types';
import {
  formatPercent,
  formatToman,
  parseDecimalInput,
  parseTomanInput,
  rateToPercent,
} from '../../lib/format';
import { isoToJalali, todayIso } from '../../lib/jalali';

interface MenuItemDrawerProps {
  menuItem: MenuItem;
  ingredients: Ingredient[];
  recipeItems: RecipeItem[];
  recipeHistory: RecipeHistory[];
  menuPriceHistory: MenuItemPriceHistory[];
  allIngredientPriceHistory: IngredientPriceHistory[];
  onClose: () => void;
}

type DrawerTab = 'recipe' | 'pricing' | 'timeline';

interface DraftRecipeLine {
  localId: string;
  ingredient_id: string;
  usage_scope: RecipeUsageScope;
  quantityText: string;
}

function makeLocalId() {
  return Math.random().toString(36).slice(2, 10);
}

export function MenuItemDrawer({
  menuItem,
  ingredients,
  recipeItems,
  recipeHistory,
  menuPriceHistory,
  allIngredientPriceHistory,
  onClose,
}: MenuItemDrawerProps) {
  const saveRecipe = useSaveMenuItemRecipe();
  const updateMultiplier = useUpdateMenuItemMultiplier();
  const addMenuPrice = useAddMenuItemPriceHistory();
  const updateMenuPriceEntry = useUpdateMenuItemPriceHistoryEntry();
  const deleteMenuPriceEntry = useDeleteMenuItemPriceHistoryEntry();
  const updateRecipeHistory = useUpdateRecipeHistoryEntry();
  const deleteRecipeHistory = useDeleteRecipeHistoryEntry();

  const [activeTab, setActiveTab] = useState<DrawerTab>('recipe');

  const ingredientsById = useMemo(
    () => new Map(ingredients.map((i) => [i.id, i])),
    [ingredients],
  );
  const priceMap = useMemo(() => buildIngredientPriceMap(ingredients), [ingredients]);
  const foodIngredients = useMemo(
    () => ingredients.filter((i) => i.kind === 'food'),
    [ingredients],
  );
  const packagingIngredients = useMemo(
    () => ingredients.filter((i) => i.kind === 'packaging'),
    [ingredients],
  );

  // ---------------------------------------------------------------------------
  // Tab 1: Recipe & Packaging Draft State
  // ---------------------------------------------------------------------------
  const itemRecipeLines = useMemo(
    () => recipeItems.filter((r) => r.menu_item_id === menuItem.id),
    [recipeItems, menuItem.id],
  );

  const [draftLines, setDraftLines] = useState<DraftRecipeLine[]>([]);
  const [recipeDate, setRecipeDate] = useState(() => todayIso());
  const [recipeNote, setRecipeNote] = useState('');
  const [recipeError, setRecipeError] = useState<string | null>(null);
  const [recipeSavedNotice, setRecipeSavedNotice] = useState(false);

  useEffect(() => {
    setDraftLines(
      itemRecipeLines.map((line) => ({
        localId: line.id,
        ingredient_id: line.ingredient_id,
        usage_scope: line.usage_scope,
        quantityText: String(line.quantity),
      })),
    );
    setRecipeDate(todayIso());
    setRecipeNote('');
    setRecipeError(null);
    setRecipeSavedNotice(false);
  }, [menuItem.id, itemRecipeLines]);

  const parsedDraftForLiveCalc = useMemo(() => {
    const validLines: Array<{
      ingredient_id: string;
      usage_scope: RecipeUsageScope;
      quantity: number;
    }> = [];
    for (const line of draftLines) {
      if (!line.ingredient_id) continue;
      const qty = parseDecimalInput(line.quantityText);
      if (qty === null) continue;
      validLines.push({
        ingredient_id: line.ingredient_id,
        usage_scope: line.usage_scope,
        quantity: qty,
      });
    }
    return calculateMenuItemCogs(menuItem, validLines, priceMap);
  }, [draftLines, menuItem, priceMap]);

  function addDraftLine(scope: RecipeUsageScope) {
    setRecipeSavedNotice(false);
    setDraftLines((prev) => [
      ...prev,
      {
        localId: makeLocalId(),
        ingredient_id: '',
        usage_scope: scope,
        quantityText: scope === 'takeaway' ? '1' : '',
      },
    ]);
  }

  function updateDraftLine(localId: string, patch: Partial<DraftRecipeLine>) {
    setRecipeSavedNotice(false);
    setDraftLines((prev) =>
      prev.map((line) => (line.localId === localId ? { ...line, ...patch } : line)),
    );
  }

  function removeDraftLine(localId: string) {
    setRecipeSavedNotice(false);
    setDraftLines((prev) => prev.filter((line) => line.localId !== localId));
  }

  async function handleSaveRecipe(event: FormEvent) {
    event.preventDefault();
    setRecipeError(null);
    setRecipeSavedNotice(false);

    if (!recipeDate) {
      setRecipeError('انتخاب تاریخ اعمال الزامی است.');
      return;
    }

    const seenKeys = new Set<string>();
    const snapshot: RecipeHistorySnapshotItem[] = [];

    for (const line of draftLines) {
      if (!line.ingredient_id) {
        setRecipeError('لطفاً برای همه ردیف‌ها ماده اولیه یا بسته‌بندی را انتخاب کنید.');
        return;
      }
      const key = `${line.usage_scope}:${line.ingredient_id}`;
      if (seenKeys.has(key)) {
        setRecipeError('یک قلم را نمی‌توانید دو بار در همان بخش (سالنی یا بسته‌بندی) اضافه کنید.');
        return;
      }
      seenKeys.add(key);

      const qty = parseDecimalInput(line.quantityText);
      if (qty === null) {
        setRecipeError('مقدار هر ردیف باید عددی مثبت (حداکثر ۴ رقم اعشار) باشد.');
        return;
      }

      const ing = ingredientsById.get(line.ingredient_id);
      if (!ing) {
        setRecipeError('قلم انتخاب‌شده یافت نشد.');
        return;
      }

      snapshot.push({
        ingredient_id: ing.id,
        ingredient_name: ing.name,
        unit: ing.unit,
        quantity: qty,
        usage_scope: line.usage_scope,
      });
    }

    try {
      await saveRecipe.mutateAsync({
        menu_item_id: menuItem.id,
        effective_date: recipeDate,
        note: recipeNote,
        items_snapshot: snapshot,
      });
      setRecipeNote('');
      setRecipeSavedNotice(true);
    } catch (err) {
      setRecipeError(mapMenuCogsError(err));
    }
  }

  // ---------------------------------------------------------------------------
  // Tab 2: Menu Price & Target Multiplier State
  // ---------------------------------------------------------------------------
  const currentSummary = useMemo(
    () => calculateMenuItemCogs(menuItem, itemRecipeLines, priceMap),
    [menuItem, itemRecipeLines, priceMap],
  );

  const [multiplierText, setMultiplierText] = useState(() =>
    menuItem.target_cogs_multiplier !== null ? String(menuItem.target_cogs_multiplier) : '',
  );
  const [multiplierSaved, setMultiplierSaved] = useState(false);
  const [multiplierError, setMultiplierError] = useState<string | null>(null);

  const [newMenuPriceText, setNewMenuPriceText] = useState('');
  const [newMenuPriceDate, setNewMenuPriceDate] = useState(() => todayIso());
  const [newMenuPriceNote, setNewMenuPriceNote] = useState('');
  const [pricingError, setPricingError] = useState<string | null>(null);

  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editPriceText, setEditPriceText] = useState('');
  const [editPriceDate, setEditPriceDate] = useState('');
  const [editPriceNote, setEditPriceNote] = useState('');

  useEffect(() => {
    setMultiplierText(
      menuItem.target_cogs_multiplier !== null ? String(menuItem.target_cogs_multiplier) : '',
    );
    setMultiplierSaved(false);
    setMultiplierError(null);
  }, [menuItem.id, menuItem.target_cogs_multiplier]);

  const parsedMultiplierPreview = useMemo(() => {
    const trimmed = multiplierText.trim();
    if (!trimmed) return { valid: true, value: null as number | null };
    const parsed = parseDecimalInput(trimmed, { maxDecimals: 2 });
    return { valid: parsed !== null, value: parsed };
  }, [multiplierText]);

  const previewSummary = useMemo(
    () =>
      calculateMenuItemCogs(
        {
          menu_price: menuItem.menu_price,
          target_cogs_multiplier: parsedMultiplierPreview.valid
            ? parsedMultiplierPreview.value
            : menuItem.target_cogs_multiplier,
        },
        itemRecipeLines,
        priceMap,
      ),
    [menuItem, parsedMultiplierPreview, itemRecipeLines, priceMap],
  );

  const sortedMenuPrices = useMemo(
    () =>
      menuPriceHistory
        .filter((h) => h.menu_item_id === menuItem.id)
        .sort(compareHistoryDesc),
    [menuPriceHistory, menuItem.id],
  );

  async function handleSaveMultiplier(event: FormEvent) {
    event.preventDefault();
    setMultiplierError(null);
    setMultiplierSaved(false);

    if (!parsedMultiplierPreview.valid) {
      setMultiplierError('ضریب قیمت‌گذاری باید عددی مثبت (حداکثر ۲ رقم اعشار) یا خالی باشد.');
      return;
    }

    try {
      await updateMultiplier.mutateAsync({
        id: menuItem.id,
        target_cogs_multiplier: parsedMultiplierPreview.value,
      });
      setMultiplierSaved(true);
    } catch (err) {
      setMultiplierError(mapMenuCogsError(err));
    }
  }

  async function handleAddMenuPrice(event: FormEvent) {
    event.preventDefault();
    setPricingError(null);

    const parsed = parseTomanInput(newMenuPriceText);
    if (parsed === null) {
      setPricingError('قیمت منو باید یک عدد صحیح غیرمنفی باشد.');
      return;
    }
    if (!newMenuPriceDate) {
      setPricingError('تاریخ اعمال الزامی است.');
      return;
    }

    try {
      await addMenuPrice.mutateAsync({
        menu_item_id: menuItem.id,
        menu_price: parsed,
        effective_date: newMenuPriceDate,
        note: newMenuPriceNote,
      });
      setNewMenuPriceText('');
      setNewMenuPriceNote('');
    } catch (err) {
      setPricingError(mapMenuCogsError(err));
    }
  }

  async function handleSavePriceHistoryEdit(entry: MenuItemPriceHistory) {
    setPricingError(null);
    const parsed = parseTomanInput(editPriceText);
    if (parsed === null) {
      setPricingError('قیمت منو باید یک عدد صحیح غیرمنفی باشد.');
      return;
    }
    if (!editPriceDate) {
      setPricingError('تاریخ اعمال الزامی است.');
      return;
    }
    try {
      await updateMenuPriceEntry.mutateAsync({
        id: entry.id,
        menu_item_id: menuItem.id,
        menu_price: parsed,
        effective_date: editPriceDate,
        note: editPriceNote,
      });
      setEditingPriceId(null);
    } catch (err) {
      setPricingError(mapMenuCogsError(err));
    }
  }

  // ---------------------------------------------------------------------------
  // Tab 3: Unified Profit Timeline & Editable Recipe History
  // ---------------------------------------------------------------------------
  const itemRecipeHistory = useMemo(
    () =>
      recipeHistory
        .filter((r) => r.menu_item_id === menuItem.id)
        .sort(compareHistoryDesc),
    [recipeHistory, menuItem.id],
  );

  const ingredientPriceHistoryById = useMemo(() => {
    const map = new Map<string, IngredientPriceHistory[]>();
    for (const h of allIngredientPriceHistory) {
      const list = map.get(h.ingredient_id);
      if (list) list.push(h);
      else map.set(h.ingredient_id, [h]);
    }
    return map;
  }, [allIngredientPriceHistory]);

  const timeline = useMemo(
    () =>
      buildMenuItemProfitTimeline(
        menuItem,
        itemRecipeHistory,
        sortedMenuPrices,
        ingredientPriceHistoryById,
        itemRecipeLines,
        ingredientsById,
      ).reverse(),
    [
      menuItem,
      itemRecipeHistory,
      sortedMenuPrices,
      ingredientPriceHistoryById,
      itemRecipeLines,
      ingredientsById,
    ],
  );

  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [editRecipeDate, setEditRecipeDate] = useState('');
  const [editRecipeNote, setEditRecipeNote] = useState('');
  const [editRecipeItems, setEditRecipeItems] = useState<
    Array<{ localId: string; ingredient_id: string; usage_scope: RecipeUsageScope; quantityText: string }>
  >([]);
  const [recipeHistoryError, setRecipeHistoryError] = useState<string | null>(null);

  function startEditRecipeHistory(entry: RecipeHistory) {
    setEditingRecipeId(entry.id);
    setEditRecipeDate(entry.effective_date);
    setEditRecipeNote(entry.note);
    setEditRecipeItems(
      entry.items_snapshot.map((item) => ({
        localId: makeLocalId(),
        ingredient_id: item.ingredient_id,
        usage_scope: item.usage_scope,
        quantityText: String(item.quantity),
      })),
    );
    setRecipeHistoryError(null);
  }

  async function saveRecipeHistoryEdit(entry: RecipeHistory) {
    setRecipeHistoryError(null);
    if (!editRecipeDate) {
      setRecipeHistoryError('تاریخ اعمال الزامی است.');
      return;
    }
    const seenKeys = new Set<string>();
    const snapshot: RecipeHistorySnapshotItem[] = [];

    for (const line of editRecipeItems) {
      if (!line.ingredient_id) {
        setRecipeHistoryError('لطفاً قلم هر ردیف را انتخاب کنید.');
        return;
      }
      const key = `${line.usage_scope}:${line.ingredient_id}`;
      if (seenKeys.has(key)) {
        setRecipeHistoryError('قلم تکراری در یک بخش مجاز نیست.');
        return;
      }
      seenKeys.add(key);

      const qty = parseDecimalInput(line.quantityText);
      if (qty === null) {
        setRecipeHistoryError('مقدار باید عددی مثبت باشد.');
        return;
      }
      const ing = ingredientsById.get(line.ingredient_id);
      const original = entry.items_snapshot.find((s) => s.ingredient_id === line.ingredient_id);
      snapshot.push({
        ingredient_id: line.ingredient_id,
        ingredient_name: ing?.name ?? original?.ingredient_name ?? 'قلم',
        unit: ing?.unit ?? original?.unit ?? '',
        quantity: qty,
        usage_scope: line.usage_scope,
      });
    }

    try {
      await updateRecipeHistory.mutateAsync({
        id: entry.id,
        menu_item_id: menuItem.id,
        effective_date: editRecipeDate,
        note: editRecipeNote,
        items_snapshot: snapshot,
      });
      setEditingRecipeId(null);
    } catch (err) {
      setRecipeHistoryError(mapMenuCogsError(err));
    }
  }

  function renderScopeLines(scope: RecipeUsageScope, title: string, subtitle: string) {
    const lines = draftLines.filter((l) => l.usage_scope === scope);
    const primaryList = scope === 'takeaway' ? packagingIngredients : foodIngredients;
    const secondaryList = scope === 'takeaway' ? foodIngredients : packagingIngredients;

    return (
      <div className="space-y-2.5 rounded-lg border border-neutral-200 bg-neutral-50 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-neutral-900">{title}</h4>
            <p className="text-xs text-neutral-500">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => addDraftLine(scope)}
            className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>افزودن ردیف</span>
          </button>
        </div>

        {lines.length === 0 ? (
          <p className="rounded border border-dashed border-neutral-300 bg-white px-3 py-3 text-center text-xs text-neutral-500">
            هیچ ردیفی در این بخش ثبت نشده است.
          </p>
        ) : (
          <div className="space-y-2">
            {lines.map((line) => {
              const selectedIng = line.ingredient_id
                ? ingredientsById.get(line.ingredient_id)
                : undefined;
              const qty = parseDecimalInput(line.quantityText);
              const lineCost =
                selectedIng && qty !== null
                  ? Math.round(calculateRecipeLineCost(qty, selectedIng.unit_price))
                  : null;

              return (
                <div
                  key={line.localId}
                  className="grid items-center gap-2 rounded-md border border-neutral-200 bg-white p-2 sm:grid-cols-12"
                >
                  <div className="sm:col-span-5">
                    <select
                      value={line.ingredient_id}
                      onChange={(e) =>
                        updateDraftLine(line.localId, { ingredient_id: e.target.value })
                      }
                      className="w-full rounded border border-neutral-300 bg-white px-2 py-1.5 text-xs text-neutral-900 focus:border-neutral-900 focus:outline-none"
                    >
                      <option value="">انتخاب قلم...</option>
                      {primaryList.length > 0 && (
                        <optgroup label={scope === 'takeaway' ? 'اقلام بسته‌بندی' : 'مواد اولیه'}>
                          {primaryList.map((ing) => (
                            <option key={ing.id} value={ing.id}>
                              {ing.name} ({ing.unit} — {formatToman(ing.unit_price)} تومان)
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {secondaryList.length > 0 && (
                        <optgroup label={scope === 'takeaway' ? 'مواد اولیه' : 'اقلام بسته‌بندی'}>
                          {secondaryList.map((ing) => (
                            <option key={ing.id} value={ing.id}>
                              {ing.name} ({ing.unit} — {formatToman(ing.unit_price)} تومان)
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        dir="ltr"
                        inputMode="decimal"
                        value={line.quantityText}
                        onChange={(e) =>
                          updateDraftLine(line.localId, { quantityText: e.target.value })
                        }
                        placeholder="مقدار"
                        className="w-full rounded border border-neutral-300 bg-white px-2 py-1.5 text-left text-xs tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none"
                      />
                      <span className="shrink-0 text-[11px] text-neutral-500">
                        {selectedIng?.unit ?? ''}
                      </span>
                    </div>
                    {selectedIng?.unit.trim() === 'کیلوگرم' && qty !== null && (
                      <div dir="ltr" className="mt-0.5 text-left text-[10px] tabular-nums text-neutral-500">
                        (≈ {Math.round(qty * 10000) / 10} گرم)
                      </div>
                    )}
                  </div>

                  <div className="text-left sm:col-span-3">
                    <span dir="ltr" className="text-xs font-medium tabular-nums text-neutral-800">
                      {lineCost !== null ? `${formatToman(lineCost)} تومان` : '—'}
                    </span>
                  </div>

                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      onClick={() => removeDraftLine(line.localId)}
                      className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-red-600"
                      aria-label="حذف ردیف"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-neutral-900/40">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 flex h-full w-full max-w-3xl flex-col bg-white shadow-xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span dir="ltr" className="rounded bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700">
                {menuItem.code}
              </span>
              <h3 className="text-base font-bold text-neutral-900">
                {menuItem.name}
                {menuItem.variant ? ` (${menuItem.variant})` : ''}
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-neutral-500">
              دسته‌بندی: {menuItem.category} • قیمت منو:{' '}
              <span dir="ltr" className="font-semibold tabular-nums text-neutral-800">
                {formatToman(menuItem.menu_price, { withUnit: true })}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-neutral-500 hover:bg-neutral-100"
            aria-label="بستن"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Drawer Tabs */}
        <div className="border-b border-neutral-200 px-5">
          <nav className="-mb-px flex gap-4">
            {[
              { id: 'recipe' as const, label: 'رسپی و بسته‌بندی' },
              { id: 'pricing' as const, label: 'قیمت منو و ضریب' },
              { id: 'timeline' as const, label: 'روند تغییرات سود و تاریخچه' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={[
                  'border-b-2 py-2.5 text-sm font-medium transition-colors',
                  activeTab === tab.id
                    ? 'border-neutral-900 text-neutral-900'
                    : 'border-transparent text-neutral-500 hover:text-neutral-800',
                ].join(' ')}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Drawer Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {activeTab === 'recipe' && (
            <form onSubmit={handleSaveRecipe} className="space-y-4">
              {ingredients.length === 0 && (
                <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-600">
                  ابتدا در تب «مواد اولیه و بسته‌بندی» اقلام خود را تعریف کنید تا بتوانید به رسپی اضافه کنید.
                </div>
              )}

              {renderScopeLines(
                'base',
                'مواد اولیه پایه (سالنی)',
                'بهای تمام‌شده سفارش‌های سالنی (Dine-in) فقط از جمع این بخش محاسبه می‌شود.',
              )}

              {renderScopeLines(
                'takeaway',
                'اقلام بسته‌بندی (بیرون‌بر / ارسال)',
                'این اقلام در سفارش‌های بیرون‌بر و پلتفرم‌ها به بهای پایه اضافه می‌شوند (بدون اعمال ضریب سود).',
              )}

              <div className="grid gap-3 rounded-lg border border-neutral-200 bg-white p-3.5 sm:grid-cols-3">
                <JalaliDateInput
                  id="recipe-effective-date"
                  label="تاریخ اعمال رسپی"
                  value={recipeDate}
                  onChange={setRecipeDate}
                  required
                />
                <div className="sm:col-span-2">
                  <label htmlFor="recipe-note" className="mb-1 block text-sm font-medium text-neutral-700">
                    علت تغییر / یادداشت (اختیاری)
                  </label>
                  <input
                    id="recipe-note"
                    type="text"
                    value={recipeNote}
                    onChange={(e) => setRecipeNote(e.target.value)}
                    placeholder="مثال: اصلاح وزن پنیر یا تغییر نوع ظرف بیرون‌بر"
                    className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                  />
                </div>
              </div>

              {/* Live Calculation Summary */}
              <div className="grid gap-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3.5 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-neutral-500">بهای سالنی (پایه)</span>
                  <p dir="ltr" className="mt-0.5 text-sm font-bold tabular-nums text-neutral-900">
                    {formatToman(parsedDraftForLiveCalc.baseUnitCogs)} تومان
                  </p>
                  <span className="text-[11px] text-neutral-500">
                    فودکاست:{' '}
                    <span dir="ltr" className="tabular-nums">
                      {parsedDraftForLiveCalc.baseFoodCostPct !== null
                        ? formatPercent(rateToPercent(parsedDraftForLiveCalc.baseFoodCostPct), 1)
                        : '—'}
                    </span>
                  </span>
                </div>

                <div>
                  <span className="text-neutral-500">هزینه بسته‌بندی</span>
                  <p dir="ltr" className="mt-0.5 text-sm font-bold tabular-nums text-neutral-900">
                    {formatToman(parsedDraftForLiveCalc.packagingCost)} تومان
                  </p>
                </div>

                <div>
                  <span className="text-neutral-500">بهای بیرون‌بر / ارسال</span>
                  <p dir="ltr" className="mt-0.5 text-sm font-bold tabular-nums text-neutral-900">
                    {formatToman(parsedDraftForLiveCalc.takeawayUnitCogs)} تومان
                  </p>
                  <span className="text-[11px] text-neutral-500">
                    فودکاست:{' '}
                    <span dir="ltr" className="tabular-nums">
                      {parsedDraftForLiveCalc.takeawayFoodCostPct !== null
                        ? formatPercent(rateToPercent(parsedDraftForLiveCalc.takeawayFoodCostPct), 1)
                        : '—'}
                    </span>
                  </span>
                </div>

                <div>
                  <span className="text-neutral-500">قیمت پیشنهادی (با ضریب)</span>
                  <p dir="ltr" className="mt-0.5 text-sm font-bold tabular-nums text-neutral-900">
                    {parsedDraftForLiveCalc.suggestedPrice !== null
                      ? `${formatToman(parsedDraftForLiveCalc.suggestedPrice)} تومان`
                      : 'ضریب تنظیم نشده'}
                  </p>
                  {parsedDraftForLiveCalc.priceVariance !== null && (
                    <span
                      dir="ltr"
                      className={[
                        'text-[11px] tabular-nums',
                        parsedDraftForLiveCalc.priceVariance < 0
                          ? 'font-semibold text-red-600'
                          : 'text-neutral-600',
                      ].join(' ')}
                    >
                      اختلاف منو:{' '}
                      {parsedDraftForLiveCalc.priceVariance > 0
                        ? `+${formatToman(parsedDraftForLiveCalc.priceVariance)}`
                        : formatToman(parsedDraftForLiveCalc.priceVariance)}
                    </span>
                  )}
                </div>
              </div>

              {recipeError && <p className="text-sm text-red-600">{recipeError}</p>}
              {recipeSavedNotice && (
                <p className="text-sm text-neutral-700">نسخه جدید رسپی با موفقیت ذخیره و در تاریخچه ثبت شد.</p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="submit"
                  disabled={saveRecipe.isPending}
                  className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                >
                  {saveRecipe.isPending ? 'در حال ذخیره...' : 'ثبت نسخه جدید رسپی'}
                </button>
              </div>
            </form>
          )}

          {activeTab === 'pricing' && (
            <div className="space-y-6">
              {/* Target Multiplier Section */}
              <form
                onSubmit={handleSaveMultiplier}
                className="space-y-3 rounded-lg border border-neutral-200 bg-neutral-50 p-4"
              >
                <h4 className="text-sm font-bold text-neutral-900">ضریب قیمت‌گذاری (COGS Multiplier)</h4>
                <p className="text-xs leading-5 text-neutral-600">
                  فرمول قیمت پیشنهادی: <span dir="ltr" className="font-medium">ROUND(base_cogs × multiplier) + packaging_cost</span>{' '}
                  (ضریب فقط روی بهای پایه مواد اولیه اعمال می‌شود و هزینه بسته‌بندی با ضریب ۱ اضافه می‌گردد).
                </p>

                <div className="grid items-end gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="drawer-multiplier" className="mb-1 block text-xs font-medium text-neutral-700">
                      ضریب هدف (مثال: 3.2)
                    </label>
                    <input
                      id="drawer-multiplier"
                      type="text"
                      dir="ltr"
                      inputMode="decimal"
                      value={multiplierText}
                      onChange={(e) => {
                        setMultiplierText(e.target.value);
                        setMultiplierSaved(false);
                      }}
                      placeholder="اختیاری"
                      className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-left text-sm tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none"
                    />
                  </div>
                  <div className="rounded border border-neutral-200 bg-white px-3 py-2 text-xs">
                    <span className="text-neutral-500">قیمت پیشنهادی با این ضریب:</span>
                    <p dir="ltr" className="mt-0.5 text-sm font-bold tabular-nums text-neutral-900">
                      {previewSummary.suggestedPrice !== null
                        ? `${formatToman(previewSummary.suggestedPrice)} تومان`
                        : '—'}
                    </p>
                  </div>
                  <div className="rounded border border-neutral-200 bg-white px-3 py-2 text-xs">
                    <span className="text-neutral-500">اختلاف قیمت فعلی منو:</span>
                    <p
                      dir="ltr"
                      className={[
                        'mt-0.5 text-sm font-bold tabular-nums',
                        previewSummary.priceVariance !== null && previewSummary.priceVariance < 0
                          ? 'text-red-600'
                          : 'text-neutral-900',
                      ].join(' ')}
                    >
                      {previewSummary.priceVariance !== null
                        ? previewSummary.priceVariance > 0
                          ? `+${formatToman(previewSummary.priceVariance)} تومان`
                          : `${formatToman(previewSummary.priceVariance)} تومان`
                        : '—'}
                    </p>
                  </div>
                </div>

                {currentSummary.effectiveMultiplier !== null && (
                  <p className="text-xs text-neutral-600">
                    ضریب واقعی فعلی منو (نسبت درآمد خالص بدون بسته‌بندی به بهای پایه):{' '}
                    <span dir="ltr" className="font-semibold tabular-nums">
                      {currentSummary.effectiveMultiplier.toFixed(2)}×
                    </span>
                  </p>
                )}

                {multiplierError && <p className="text-xs text-red-600">{multiplierError}</p>}
                {multiplierSaved && <p className="text-xs text-neutral-700">ضریب با موفقیت ذخیره شد.</p>}

                <button
                  type="submit"
                  disabled={updateMultiplier.isPending}
                  className="rounded-md bg-neutral-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                >
                  {updateMultiplier.isPending ? 'در حال ذخیره...' : 'ذخیره ضریب'}
                </button>
              </form>

              {/* Add New Menu Price */}
              <form
                onSubmit={handleAddMenuPrice}
                className="space-y-3 rounded-lg border border-neutral-200 bg-white p-4"
              >
                <h4 className="text-sm font-bold text-neutral-900">ثبت تغییر قیمت منو</h4>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="new-menu-price" className="mb-1 block text-xs font-medium text-neutral-700">
                      قیمت جدید (تومان)
                    </label>
                    <input
                      id="new-menu-price"
                      type="text"
                      dir="ltr"
                      inputMode="numeric"
                      value={newMenuPriceText}
                      onChange={(e) => setNewMenuPriceText(e.target.value)}
                      placeholder={formatToman(menuItem.menu_price)}
                      required
                      className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-left text-sm tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none"
                    />
                  </div>
                  <JalaliDateInput
                    id="new-menu-price-date"
                    label="تاریخ اعمال"
                    value={newMenuPriceDate}
                    onChange={setNewMenuPriceDate}
                    required
                  />
                  <div>
                    <label htmlFor="new-menu-price-note" className="mb-1 block text-xs font-medium text-neutral-700">
                      یادداشت (اختیاری)
                    </label>
                    <input
                      id="new-menu-price-note"
                      type="text"
                      value={newMenuPriceNote}
                      onChange={(e) => setNewMenuPriceNote(e.target.value)}
                      placeholder="علت تغییر قیمت"
                      className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                    />
                  </div>
                </div>
                {pricingError && <p className="text-xs text-red-600">{pricingError}</p>}
                <button
                  type="submit"
                  disabled={addMenuPrice.isPending}
                  className="rounded-md bg-neutral-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                >
                  {addMenuPrice.isPending ? 'در حال ثبت...' : 'ثبت قیمت جدید'}
                </button>
              </form>

              {/* Menu Price History */}
              <div className="space-y-2">
                <h4 className="text-sm font-bold text-neutral-900">تاریخچه قیمت فروش منو</h4>
                {sortedMenuPrices.length === 0 ? (
                  <p className="text-xs text-neutral-500">سابقه‌ای ثبت نشده است.</p>
                ) : (
                  <div className="space-y-2">
                    {sortedMenuPrices.map((entry) => {
                      const isEditing = editingPriceId === entry.id;
                      const isEdited = entry.updated_at !== entry.created_at;

                      return (
                        <div
                          key={entry.id}
                          className="rounded-md border border-neutral-200 bg-neutral-50 p-3"
                        >
                          {isEditing ? (
                            <div className="space-y-2.5">
                              <div className="grid gap-2 sm:grid-cols-3">
                                <input
                                  type="text"
                                  dir="ltr"
                                  inputMode="numeric"
                                  value={editPriceText}
                                  onChange={(e) => setEditPriceText(e.target.value)}
                                  className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-left text-sm tabular-nums"
                                />
                                <JalaliDateInput
                                  value={editPriceDate}
                                  onChange={setEditPriceDate}
                                  required
                                />
                                <input
                                  type="text"
                                  value={editPriceNote}
                                  onChange={(e) => setEditPriceNote(e.target.value)}
                                  placeholder="یادداشت"
                                  className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-sm"
                                />
                              </div>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  disabled={updateMenuPriceEntry.isPending}
                                  onClick={() => void handleSavePriceHistoryEdit(entry)}
                                  className="rounded bg-neutral-900 px-3 py-1 text-xs font-medium text-white"
                                >
                                  ذخیره اصلاحیه
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPriceId(null)}
                                  className="rounded border border-neutral-300 bg-white px-3 py-1 text-xs text-neutral-700"
                                >
                                  انصراف
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span dir="ltr" className="text-xs font-semibold tabular-nums text-neutral-700">
                                    {isoToJalali(entry.effective_date)}
                                  </span>
                                  <span dir="ltr" className="text-sm font-bold tabular-nums text-neutral-900">
                                    {formatToman(entry.menu_price, { withUnit: true })}
                                  </span>
                                  {isEdited && (
                                    <span className="rounded bg-neutral-200 px-1.5 py-0.5 text-[11px] text-neutral-600">
                                      اصلاح‌شده
                                    </span>
                                  )}
                                </div>
                                {entry.note && <p className="mt-0.5 text-xs text-neutral-600">{entry.note}</p>}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPriceId(entry.id);
                                    setEditPriceText(String(entry.menu_price));
                                    setEditPriceDate(entry.effective_date);
                                    setEditPriceNote(entry.note);
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-100"
                                >
                                  <Pencil className="h-3 w-3" />
                                  <span>اصلاح</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={sortedMenuPrices.length <= 1 || deleteMenuPriceEntry.isPending}
                                  onClick={() =>
                                    void deleteMenuPriceEntry.mutateAsync({
                                      id: entry.id,
                                      menu_item_id: menuItem.id,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-100 disabled:opacity-40"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>حذف</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'timeline' && (
            <div className="space-y-6">
              <div>
                <h4 className="text-sm font-bold text-neutral-900">
                  خط زمانی تغییرات سود و بهای تمام‌شده
                </h4>
                <p className="mt-0.5 text-xs text-neutral-500">
                  تمامی تغییرات قیمت مواد اولیه/بسته‌بندی، برند، رسپی و قیمت منو به‌ترتیب تاریخ اعمال و با اثر دقیق بر سود هر پرس نمایش داده می‌شوند.
                </p>

                {timeline.length === 0 ? (
                  <p className="mt-3 rounded border border-neutral-200 bg-neutral-50 p-4 text-xs text-neutral-500">
                    هنوز رویدادی در تاریخچه این آیتم ثبت نشده است.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {timeline.map((ev) => (
                      <div
                        key={`${ev.kind}-${ev.eventId}`}
                        className="rounded-lg border border-neutral-200 bg-white p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span dir="ltr" className="text-xs font-semibold tabular-nums text-neutral-600">
                              {isoToJalali(ev.effectiveDate)}
                            </span>
                            <span className="rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs font-medium text-neutral-800">
                              {ev.title}
                            </span>
                            {ev.isEdited && (
                              <span className="rounded bg-neutral-200 px-1.5 py-0.5 text-[11px] text-neutral-600">
                                اصلاح‌شده
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-xs">
                            <span>
                              سود ناخالص بیرون‌بر:{' '}
                              <span dir="ltr" className="font-bold tabular-nums text-neutral-900">
                                {formatToman(ev.summary.grossMarginTakeaway)}
                              </span>
                            </span>
                            {ev.deltaGrossMarginTakeaway !== null && ev.deltaGrossMarginTakeaway !== 0 && (
                              <span
                                dir="ltr"
                                className={[
                                  'rounded px-1.5 py-0.5 font-semibold tabular-nums',
                                  ev.deltaGrossMarginTakeaway < 0
                                    ? 'bg-red-50 text-red-700'
                                    : 'bg-neutral-100 text-neutral-800',
                                ].join(' ')}
                              >
                                اثر سود: {ev.deltaGrossMarginTakeaway > 0 ? '+' : ''}
                                {formatToman(ev.deltaGrossMarginTakeaway)}
                              </span>
                            )}
                          </div>
                        </div>

                        <p className="mt-1.5 text-xs text-neutral-700">{ev.detail}</p>
                        {ev.note && (
                          <p className="mt-1 text-xs text-neutral-500">یادداشت: {ev.note}</p>
                        )}

                        <div className="mt-2 flex flex-wrap gap-4 border-t border-neutral-100 pt-2 text-[11px] text-neutral-500">
                          <span>
                            بهای سالنی:{' '}
                            <span dir="ltr" className="tabular-nums text-neutral-800">
                              {formatToman(ev.summary.baseUnitCogs)}
                            </span>
                          </span>
                          <span>
                            بسته‌بندی:{' '}
                            <span dir="ltr" className="tabular-nums text-neutral-800">
                              {formatToman(ev.summary.packagingCost)}
                            </span>
                          </span>
                          <span>
                            قیمت منو:{' '}
                            <span dir="ltr" className="tabular-nums text-neutral-800">
                              {formatToman(ev.summary.menuPrice)}
                            </span>
                          </span>
                          <span>
                            فودکاست سالنی:{' '}
                            <span dir="ltr" className="tabular-nums text-neutral-800">
                              {ev.summary.baseFoodCostPct !== null
                                ? formatPercent(rateToPercent(ev.summary.baseFoodCostPct), 1)
                                : '—'}
                            </span>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Editable Recipe History Versions */}
              <div className="space-y-2 border-t border-neutral-200 pt-4">
                <h4 className="text-sm font-bold text-neutral-900">
                  نسخه‌های ثبت‌شده رسپی (اصلاح خطای تایپی)
                </h4>
                {recipeHistoryError && <p className="text-xs text-red-600">{recipeHistoryError}</p>}

                {itemRecipeHistory.length === 0 ? (
                  <p className="text-xs text-neutral-500">هنوز نسخه‌ای از رسپی ثبت نشده است.</p>
                ) : (
                  <div className="space-y-2">
                    {itemRecipeHistory.map((entry) => {
                      const isEditing = editingRecipeId === entry.id;
                      return (
                        <div
                          key={entry.id}
                          className="rounded-md border border-neutral-200 bg-neutral-50 p-3"
                        >
                          {isEditing ? (
                            <div className="space-y-3">
                              <div className="grid gap-2 sm:grid-cols-2">
                                <JalaliDateInput
                                  label="تاریخ اعمال"
                                  value={editRecipeDate}
                                  onChange={setEditRecipeDate}
                                  required
                                />
                                <div>
                                  <label className="mb-1 block text-xs font-medium text-neutral-700">
                                    یادداشت
                                  </label>
                                  <input
                                    type="text"
                                    value={editRecipeNote}
                                    onChange={(e) => setEditRecipeNote(e.target.value)}
                                    className="w-full rounded border border-neutral-300 bg-white px-2.5 py-2 text-sm"
                                  />
                                </div>
                              </div>

                              <div className="space-y-1.5">
                                {editRecipeItems.map((line) => (
                                  <div key={line.localId} className="grid grid-cols-12 items-center gap-2">
                                    <select
                                      value={line.usage_scope}
                                      onChange={(e) =>
                                        setEditRecipeItems((prev) =>
                                          prev.map((x) =>
                                            x.localId === line.localId
                                              ? { ...x, usage_scope: e.target.value as RecipeUsageScope }
                                              : x,
                                          ),
                                        )
                                      }
                                      className="col-span-3 rounded border border-neutral-300 bg-white px-2 py-1 text-xs"
                                    >
                                      <option value="base">سالنی</option>
                                      <option value="takeaway">بسته‌بندی</option>
                                    </select>
                                    <select
                                      value={line.ingredient_id}
                                      onChange={(e) =>
                                        setEditRecipeItems((prev) =>
                                          prev.map((x) =>
                                            x.localId === line.localId
                                              ? { ...x, ingredient_id: e.target.value }
                                              : x,
                                          ),
                                        )
                                      }
                                      className="col-span-5 rounded border border-neutral-300 bg-white px-2 py-1 text-xs"
                                    >
                                      <option value="">انتخاب...</option>
                                      {ingredients.map((ing) => (
                                        <option key={ing.id} value={ing.id}>
                                          {ing.name} ({ing.unit})
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      type="text"
                                      dir="ltr"
                                      value={line.quantityText}
                                      onChange={(e) =>
                                        setEditRecipeItems((prev) =>
                                          prev.map((x) =>
                                            x.localId === line.localId
                                              ? { ...x, quantityText: e.target.value }
                                              : x,
                                          ),
                                        )
                                      }
                                      className="col-span-3 rounded border border-neutral-300 bg-white px-2 py-1 text-left text-xs tabular-nums"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditRecipeItems((prev) =>
                                          prev.filter((x) => x.localId !== line.localId),
                                        )
                                      }
                                      className="col-span-1 flex justify-end text-neutral-500 hover:text-red-600"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ))}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditRecipeItems((prev) => [
                                      ...prev,
                                      {
                                        localId: makeLocalId(),
                                        ingredient_id: '',
                                        usage_scope: 'base',
                                        quantityText: '',
                                      },
                                    ])
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-medium text-neutral-700 hover:text-neutral-900"
                                >
                                  <Plus className="h-3 w-3" />
                                  <span>افزودن ردیف</span>
                                </button>
                              </div>

                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  disabled={updateRecipeHistory.isPending}
                                  onClick={() => void saveRecipeHistoryEdit(entry)}
                                  className="rounded bg-neutral-900 px-3 py-1 text-xs font-medium text-white"
                                >
                                  ذخیره اصلاحیه رسپی
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingRecipeId(null)}
                                  className="rounded border border-neutral-300 bg-white px-3 py-1 text-xs text-neutral-700"
                                >
                                  انصراف
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span dir="ltr" className="text-xs font-semibold tabular-nums text-neutral-700">
                                    {isoToJalali(entry.effective_date)}
                                  </span>
                                  <span className="text-xs text-neutral-500">
                                    ({entry.items_snapshot.length} قلم)
                                  </span>
                                  {entry.note && <span className="text-xs text-neutral-700">— {entry.note}</span>}
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {entry.items_snapshot.map((s, i) => (
                                    <span
                                      key={`${s.usage_scope}-${s.ingredient_id}-${i}`}
                                      className="rounded border border-neutral-200 bg-white px-2 py-0.5 text-[11px] text-neutral-700"
                                    >
                                      {s.usage_scope === 'takeaway' ? '[بسته‌بندی] ' : ''}
                                      {s.ingredient_name}:{' '}
                                      <span dir="ltr" className="tabular-nums">
                                        {s.quantity}
                                      </span>{' '}
                                      {s.unit}
                                    </span>
                                  ))}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startEditRecipeHistory(entry)}
                                  className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-100"
                                >
                                  <Pencil className="h-3 w-3" />
                                  <span>اصلاح</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={deleteRecipeHistory.isPending}
                                  onClick={() =>
                                    void deleteRecipeHistory.mutateAsync({
                                      id: entry.id,
                                      menu_item_id: menuItem.id,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-100 disabled:opacity-40"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>حذف</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
