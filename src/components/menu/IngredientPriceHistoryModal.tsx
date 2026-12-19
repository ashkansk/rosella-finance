import { useMemo, useState } from 'react';
import { Pencil, Trash2, X } from 'lucide-react';
import { JalaliDateInput } from '../JalaliDateInput';
import {
  mapMenuCogsError,
  useDeleteIngredientPriceHistoryEntry,
  useUpdateIngredientPriceHistoryEntry,
} from '../../hooks/useMenuCogs';
import { compareHistoryDesc } from '../../lib/finance/cogs';
import type { Ingredient, IngredientPriceHistory } from '../../lib/finance/types';
import { formatToman, parseTomanInput } from '../../lib/format';
import { isoToJalali } from '../../lib/jalali';

interface IngredientPriceHistoryModalProps {
  ingredient: Ingredient;
  history: IngredientPriceHistory[];
  onClose: () => void;
}

export function IngredientPriceHistoryModal({
  ingredient,
  history,
  onClose,
}: IngredientPriceHistoryModalProps) {
  const updateEntry = useUpdateIngredientPriceHistoryEntry();
  const deleteEntry = useDeleteIngredientPriceHistoryEntry();

  const sortedHistory = useMemo(
    () => [...history].sort(compareHistoryDesc),
    [history],
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editNote, setEditNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  function startEdit(entry: IngredientPriceHistory) {
    setEditingId(entry.id);
    setEditPrice(String(entry.unit_price));
    setEditBrand(entry.brand);
    setEditDate(entry.effective_date);
    setEditNote(entry.note);
    setError(null);
  }

  async function saveEdit(entry: IngredientPriceHistory) {
    setError(null);
    const parsedPrice = parseTomanInput(editPrice);
    if (parsedPrice === null) {
      setError('قیمت باید یک عدد صحیح غیرمنفی باشد.');
      return;
    }
    if (!editDate) {
      setError('تاریخ اعمال الزامی است.');
      return;
    }

    try {
      await updateEntry.mutateAsync({
        id: entry.id,
        ingredient_id: ingredient.id,
        unit_price: parsedPrice,
        brand: editBrand,
        effective_date: editDate,
        note: editNote,
      });
      setEditingId(null);
    } catch (err) {
      setError(mapMenuCogsError(err));
    }
  }

  async function handleDelete(entry: IngredientPriceHistory) {
    if (sortedHistory.length <= 1) return;
    setError(null);
    try {
      await deleteEntry.mutateAsync({ id: entry.id, ingredient_id: ingredient.id });
    } catch (err) {
      setError(mapMenuCogsError(err));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/40 p-4">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-lg border border-neutral-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-neutral-900">
              تاریخچه قیمت «{ingredient.name}»
            </h3>
            <p className="mt-0.5 text-xs text-neutral-500">
              واحد: {ingredient.unit} — ویرایش اشتباهات تایپی در این بخش بلافاصله در گزارش‌های تاریخی لحاظ می‌شود.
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

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {error && <p className="mb-3 text-sm text-red-600">{error}</p>}

          {sortedHistory.length === 0 ? (
            <p className="text-sm text-neutral-500">هیچ سابقه‌ای برای این قلم ثبت نشده است.</p>
          ) : (
            <div className="space-y-2.5">
              {sortedHistory.map((entry, idx) => {
                const prevEntry = idx < sortedHistory.length - 1 ? sortedHistory[idx + 1] : null;
                const delta = prevEntry ? entry.unit_price - prevEntry.unit_price : null;
                const isEdited = entry.updated_at !== entry.created_at;
                const isEditing = editingId === entry.id;

                return (
                  <div
                    key={entry.id}
                    className="rounded-md border border-neutral-200 bg-neutral-50 p-3"
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid gap-3 sm:grid-cols-3">
                          <JalaliDateInput
                            label="تاریخ اعمال"
                            value={editDate}
                            onChange={setEditDate}
                            required
                          />
                          <div>
                            <label className="mb-1 block text-xs font-medium text-neutral-700">
                              قیمت واحد (تومان)
                            </label>
                            <input
                              type="text"
                              dir="ltr"
                              inputMode="numeric"
                              value={editPrice}
                              onChange={(e) => setEditPrice(e.target.value)}
                              className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-2 text-left text-sm tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-medium text-neutral-700">
                              برند
                            </label>
                            <input
                              type="text"
                              value={editBrand}
                              onChange={(e) => setEditBrand(e.target.value)}
                              className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-neutral-700">
                            یادداشت / علت
                          </label>
                          <input
                            type="text"
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={updateEntry.isPending}
                            onClick={() => void saveEdit(entry)}
                            className="rounded bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                          >
                            {updateEntry.isPending ? 'در حال ذخیره...' : 'ذخیره اصلاحیه'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                          >
                            انصراف
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span dir="ltr" className="text-xs font-semibold tabular-nums text-neutral-700">
                              {isoToJalali(entry.effective_date)}
                            </span>
                            <span dir="ltr" className="text-sm font-bold tabular-nums text-neutral-900">
                              {formatToman(entry.unit_price, { withUnit: true })}
                            </span>
                            {delta !== null && delta !== 0 && (
                              <span
                                dir="ltr"
                                className={[
                                  'rounded px-1.5 py-0.5 text-xs tabular-nums',
                                  delta > 0
                                    ? 'bg-red-50 text-red-700'
                                    : 'bg-neutral-200 text-neutral-800',
                                ].join(' ')}
                              >
                                {delta > 0 ? `+${formatToman(delta)}` : formatToman(delta)}
                              </span>
                            )}
                            {entry.brand && (
                              <span className="rounded border border-neutral-200 bg-white px-2 py-0.5 text-xs text-neutral-700">
                                برند: {entry.brand}
                              </span>
                            )}
                            {isEdited && (
                              <span className="rounded bg-neutral-200 px-1.5 py-0.5 text-[11px] text-neutral-600">
                                اصلاح‌شده
                              </span>
                            )}
                          </div>
                          {entry.note && (
                            <p className="text-xs text-neutral-600">{entry.note}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEdit(entry)}
                            className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-100"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>اصلاح</span>
                          </button>
                          <button
                            type="button"
                            disabled={sortedHistory.length <= 1 || deleteEntry.isPending}
                            onClick={() => void handleDelete(entry)}
                            title={
                              sortedHistory.length <= 1
                                ? 'حداقل یک رکورد قیمت باید باقی بماند.'
                                : 'حذف رکورد تاریخچه'
                            }
                            className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"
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
    </div>
  );
}
