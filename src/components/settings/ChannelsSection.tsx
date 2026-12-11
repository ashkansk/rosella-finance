import { useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Power } from 'lucide-react';
import {
  mapSettingsError,
  useAccounts,
  useCreateSalesChannel,
  useSalesChannels,
  useToggleSalesChannelActive,
  useUpdateSalesChannel,
} from '../../hooks/useSettings';
import {
  ACCOUNT_TYPE_LABELS,
  CHANNEL_CODE_LABELS,
  CHANNEL_CODES,
  isSalesDestinationAccount,
  type ChannelCode,
  type SalesChannel,
} from '../../lib/finance/types';
import { formatPercent } from '../../lib/format';
import { normalizeDigits } from '../../lib/jalali';

interface ChannelFormState {
  name: string;
  code: ChannelCode | '';
  default_account_id: string;
  default_commission_pct: string;
}

const INITIAL_FORM: ChannelFormState = {
  name: '',
  code: '',
  default_account_id: '',
  default_commission_pct: '0',
};

export function ChannelsSection() {
  const { data: channels = [], isLoading, error } = useSalesChannels();
  const { data: accounts = [] } = useAccounts();
  const createChannel = useCreateSalesChannel();
  const updateChannel = useUpdateSalesChannel();
  const toggleActive = useToggleSalesChannelActive();

  const [formOpen, setFormOpen] = useState(false);
  const [editingChannel, setEditingChannel] = useState<SalesChannel | null>(null);
  const [form, setForm] = useState<ChannelFormState>(INITIAL_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const accountById = useMemo(
    () => new Map(accounts.map((acc) => [acc.id, acc])),
    [accounts],
  );

  // Only active operating and platform_wallet accounts are valid sales destinations (never petty_cash)
  const eligibleAccounts = useMemo(
    () => accounts.filter(isSalesDestinationAccount),
    [accounts],
  );

  // If editing a channel whose currently assigned account was later deactivated, keep it selectable
  const selectableAccounts = useMemo(() => {
    if (!editingChannel?.default_account_id) return eligibleAccounts;
    const exists = eligibleAccounts.some((acc) => acc.id === editingChannel.default_account_id);
    if (exists) return eligibleAccounts;
    const assigned = accountById.get(editingChannel.default_account_id);
    if (!assigned || assigned.type === 'petty_cash') return eligibleAccounts;
    return [assigned, ...eligibleAccounts];
  }, [eligibleAccounts, editingChannel, accountById]);

  function openCreateForm() {
    setEditingChannel(null);
    setForm(INITIAL_FORM);
    setFormError(null);
    setFormOpen(true);
  }

  function openEditForm(channel: SalesChannel) {
    setEditingChannel(channel);
    setForm({
      name: channel.name,
      code: channel.code ?? '',
      default_account_id: channel.default_account_id ?? '',
      default_commission_pct: String(channel.default_commission_pct),
    });
    setFormError(null);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingChannel(null);
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (!form.name.trim()) {
      setFormError('وارد کردن نام کانال فروش الزامی است.');
      return;
    }

    const normalizedPct = normalizeDigits(form.default_commission_pct).trim();
    const parsedPct = normalizedPct === '' ? 0 : Number(normalizedPct);
    if (!Number.isFinite(parsedPct) || parsedPct < 0 || parsedPct > 100) {
      setFormError('درصد کمیسیون باید عددی بین 0 تا 100 باشد.');
      return;
    }

    const roundedPct = Math.round(parsedPct * 100) / 100;

    const payload = {
      name: form.name.trim(),
      code: form.code === '' ? null : form.code,
      default_account_id: form.default_account_id === '' ? null : form.default_account_id,
      default_commission_pct: roundedPct,
    };

    try {
      if (editingChannel) {
        await updateChannel.mutateAsync({ id: editingChannel.id, input: payload });
      } else {
        await createChannel.mutateAsync(payload);
      }
      closeForm();
    } catch (err) {
      setFormError(mapSettingsError(err));
    }
  }

  async function handleToggleActive(channel: SalesChannel) {
    setFormError(null);
    try {
      await toggleActive.mutateAsync({ id: channel.id, is_active: !channel.is_active });
    } catch (err) {
      setFormError(mapSettingsError(err));
    }
  }

  const isSaving = createChannel.isPending || updateChannel.isPending;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-neutral-900">کانال‌های فروش</h2>
          <p className="text-sm text-neutral-500">
            کانال‌های فروش، حساب مقصد پیش‌فرض و درصد کمیسیون پیش‌فرض هر کانال را مدیریت کنید.
          </p>
        </div>
        {!formOpen && (
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-1.5 rounded-md bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            <Plus className="h-4 w-4" />
            <span>افزودن کانال</span>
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
            {editingChannel ? `ویرایش کانال «${editingChannel.name}»` : 'افزودن کانال فروش جدید'}
          </h3>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="channel-name" className="mb-1 block text-sm font-medium text-neutral-700">
                نام کانال
              </label>
              <input
                id="channel-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="مثال: وب‌سایت رزلا"
                required
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="channel-code" className="mb-1 block text-sm font-medium text-neutral-700">
                کد سیستمی (اختیاری)
              </label>
              <select
                id="channel-code"
                value={form.code}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, code: e.target.value as ChannelCode | '' }))
                }
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              >
                <option value="">بدون کد سیستمی (کانال سفارشی)</option>
                {CHANNEL_CODES.map((code) => (
                  <option key={code} value={code}>
                    {CHANNEL_CODE_LABELS[code]} ({code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="channel-account" className="mb-1 block text-sm font-medium text-neutral-700">
                حساب مقصد پیش‌فرض (اختیاری)
              </label>
              <select
                id="channel-account"
                value={form.default_account_id}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, default_account_id: e.target.value }))
                }
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              >
                <option value="">انتخاب نشده</option>
                {selectableAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} — {ACCOUNT_TYPE_LABELS[acc.type]}
                    {!acc.is_active ? ' (غیرفعال)' : ''}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-neutral-500">
                تنها حساب‌های عملیاتی و کیف‌پول پلتفرم فعال قابل انتخاب هستند.
              </p>
            </div>

            <div>
              <label
                htmlFor="channel-commission"
                className="mb-1 block text-sm font-medium text-neutral-700"
              >
                درصد کمیسیون پیش‌فرض (%)
              </label>
              <input
                id="channel-commission"
                type="text"
                dir="ltr"
                inputMode="decimal"
                value={form.default_commission_pct}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, default_commission_pct: e.target.value }))
                }
                placeholder="0"
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-left text-sm tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none"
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
              {isSaving ? 'در حال ذخیره...' : editingChannel ? 'ذخیره تغییرات' : 'ثبت کانال'}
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

      {isLoading ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
          در حال بارگذاری کانال‌های فروش...
        </div>
      ) : error ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-red-600">
          {mapSettingsError(error)}
        </div>
      ) : channels.length === 0 ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          هیچ کانال فروشی ثبت نشده است.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="w-full border-collapse text-right text-sm">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500">
                <th className="px-4 py-3 font-medium">نام کانال</th>
                <th className="px-4 py-3 font-medium">کد سیستمی</th>
                <th className="px-4 py-3 font-medium">حساب مقصد پیش‌فرض</th>
                <th className="px-4 py-3 font-medium">کمیسیون پیش‌فرض</th>
                <th className="px-4 py-3 font-medium">وضعیت</th>
                <th className="px-4 py-3 text-left font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {channels.map((channel) => {
                const defaultAccount = channel.default_account_id
                  ? accountById.get(channel.default_account_id)
                  : null;

                return (
                  <tr
                    key={channel.id}
                    className={channel.is_active ? '' : 'bg-neutral-50 text-neutral-400'}
                  >
                    <td className="px-4 py-3 font-medium text-neutral-900">{channel.name}</td>
                    <td className="px-4 py-3">
                      {channel.code ? (
                        <span className="inline-flex items-center gap-1.5 rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs text-neutral-700">
                          <span>{CHANNEL_CODE_LABELS[channel.code]}</span>
                          <code dir="ltr" className="text-[11px] text-neutral-500">
                            {channel.code}
                          </code>
                        </span>
                      ) : (
                        <span className="text-xs text-neutral-400">سفارشی</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-neutral-700">
                      {defaultAccount ? (
                        <span>
                          {defaultAccount.name}
                          {!defaultAccount.is_active && (
                            <span className="mr-1 text-xs text-neutral-400">(غیرفعال)</span>
                          )}
                        </span>
                      ) : (
                        <span className="text-neutral-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span dir="ltr" className="inline-block tabular-nums text-neutral-800">
                        {formatPercent(channel.default_commission_pct)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={[
                          'inline-block rounded px-2 py-0.5 text-xs',
                          channel.is_active
                            ? 'bg-neutral-900 text-white'
                            : 'bg-neutral-200 text-neutral-600',
                        ].join(' ')}
                      >
                        {channel.is_active ? 'فعال' : 'غیرفعال'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-left">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditForm(channel)}
                          className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>ویرایش</span>
                        </button>
                        <button
                          type="button"
                          disabled={toggleActive.isPending}
                          onClick={() => void handleToggleActive(channel)}
                          className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
                        >
                          <Power className="h-3.5 w-3.5" />
                          <span>{channel.is_active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}</span>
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
    </section>
  );
}
