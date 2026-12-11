import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Power } from 'lucide-react';
import {
  mapSettingsError,
  useAccounts,
  useCreateAccount,
  useToggleAccountActive,
  useUpdateAccount,
} from '../../hooks/useSettings';
import {
  ACCOUNT_TYPE_DESCRIPTIONS,
  ACCOUNT_TYPE_LABELS,
  ACCOUNT_TYPES,
  TAX_STATUS_LABELS,
  TAX_STATUSES,
  type Account,
  type AccountType,
  type TaxStatus,
} from '../../lib/finance/types';

interface AccountFormState {
  name: string;
  type: AccountType;
  tax_status: TaxStatus;
  notes: string;
}

const INITIAL_FORM: AccountFormState = {
  name: '',
  type: 'operating',
  tax_status: 'non_taxable',
  notes: '',
};

export function AccountsSection() {
  const { data: accounts = [], isLoading, error } = useAccounts();
  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount();
  const toggleActive = useToggleAccountActive();

  const [formOpen, setFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [form, setForm] = useState<AccountFormState>(INITIAL_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  function openCreateForm() {
    setEditingAccount(null);
    setForm(INITIAL_FORM);
    setFormError(null);
    setFormOpen(true);
  }

  function openEditForm(account: Account) {
    setEditingAccount(account);
    setForm({
      name: account.name,
      type: account.type,
      tax_status: account.tax_status,
      notes: account.notes,
    });
    setFormError(null);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingAccount(null);
    setFormError(null);
  }

  function handleTypeChange(nextType: AccountType) {
    setForm((prev) => ({
      ...prev,
      type: nextType,
      // Petty cash defaults to non_taxable per DOMAIN.md
      tax_status: nextType === 'petty_cash' ? 'non_taxable' : prev.tax_status,
    }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (!form.name.trim()) {
      setFormError('وارد کردن نام حساب الزامی است.');
      return;
    }

    try {
      if (editingAccount) {
        await updateAccount.mutateAsync({ id: editingAccount.id, input: form });
      } else {
        await createAccount.mutateAsync(form);
      }
      closeForm();
    } catch (err) {
      setFormError(mapSettingsError(err));
    }
  }

  async function handleToggleActive(account: Account) {
    setFormError(null);
    try {
      await toggleActive.mutateAsync({ id: account.id, is_active: !account.is_active });
    } catch (err) {
      setFormError(mapSettingsError(err));
    }
  }

  const isSaving = createAccount.isPending || updateAccount.isPending;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-neutral-900">حساب‌های مالی</h2>
          <p className="text-sm text-neutral-500">
            حساب‌های عملیاتی، کیف‌پول پلتفرم‌ها و تنخواه مالک را تعریف و مدیریت کنید.
          </p>
        </div>
        {!formOpen && (
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-1.5 rounded-md bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            <Plus className="h-4 w-4" />
            <span>افزودن حساب</span>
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
            {editingAccount ? `ویرایش حساب «${editingAccount.name}»` : 'افزودن حساب مالی جدید'}
          </h3>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="account-name" className="mb-1 block text-sm font-medium text-neutral-700">
                نام حساب
              </label>
              <input
                id="account-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="مثال: حساب عملیاتی اصلی"
                required
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="account-type" className="mb-1 block text-sm font-medium text-neutral-700">
                نوع حساب
              </label>
              <select
                id="account-type"
                value={form.type}
                onChange={(e) => handleTypeChange(e.target.value as AccountType)}
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              >
                {ACCOUNT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {ACCOUNT_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="account-tax-status" className="mb-1 block text-sm font-medium text-neutral-700">
                وضعیت مالیاتی
              </label>
              <select
                id="account-tax-status"
                value={form.tax_status}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, tax_status: e.target.value as TaxStatus }))
                }
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              >
                {TAX_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {TAX_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="account-notes" className="mb-1 block text-sm font-medium text-neutral-700">
                توضیحات (اختیاری)
              </label>
              <input
                id="account-notes"
                type="text"
                value={form.notes}
                onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                placeholder="توضیح کوتاه برای یادآوری"
                className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>
          </div>

          <p className="mt-3 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs leading-5 text-neutral-600">
            {ACCOUNT_TYPE_DESCRIPTIONS[form.type]}
            {form.type === 'petty_cash' &&
              ' موجودی کارت شخصی و هزینه‌های شخصی خانوار هرگز در سامانه ثبت نمی‌شود؛ تنها هزینه‌های کاری پرداخت‌شده توسط مالک و بازپرداخت آن پیگیری می‌شود.'}
          </p>

          {formError && <p className="mt-3 text-sm text-red-600">{formError}</p>}

          <div className="mt-4 flex items-center gap-2">
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              {isSaving ? 'در حال ذخیره...' : editingAccount ? 'ذخیره تغییرات' : 'ثبت حساب'}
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
          در حال بارگذاری حساب‌ها...
        </div>
      ) : error ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-red-600">
          {mapSettingsError(error)}
        </div>
      ) : accounts.length === 0 ? (
        /* Empty-state onboarding explaining the 3 accounting account types */
        <div className="rounded-lg border border-neutral-200 bg-white p-6">
          <h3 className="text-base font-bold text-neutral-900">هنوز هیچ حساب مالی تعریف نشده است</h3>
          <p className="mt-1 text-sm leading-6 text-neutral-600">
            برای شروع ثبت فروش‌ها، تسویه پلتفرم‌ها و هزینه‌ها، حساب‌های مجموعه را متناسب با یکی از ۳ نقش حسابداری زیر ایجاد کنید:
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {ACCOUNT_TYPES.map((type) => (
              <div key={type} className="rounded-md border border-neutral-200 bg-neutral-50 p-3">
                <p className="text-sm font-semibold text-neutral-900">{ACCOUNT_TYPE_LABELS[type]}</p>
                <p className="mt-1 text-xs leading-5 text-neutral-600">
                  {ACCOUNT_TYPE_DESCRIPTIONS[type]}
                </p>
              </div>
            ))}
          </div>
          {!formOpen && (
            <button
              type="button"
              onClick={openCreateForm}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
            >
              <Plus className="h-4 w-4" />
              <span>ایجاد اولین حساب</span>
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="w-full border-collapse text-right text-sm">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500">
                <th className="px-4 py-3 font-medium">نام حساب</th>
                <th className="px-4 py-3 font-medium">نوع حساب</th>
                <th className="px-4 py-3 font-medium">وضعیت مالیاتی</th>
                <th className="px-4 py-3 font-medium">وضعیت</th>
                <th className="px-4 py-3 font-medium">توضیحات</th>
                <th className="px-4 py-3 text-left font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {accounts.map((account) => (
                <tr key={account.id} className={account.is_active ? '' : 'bg-neutral-50 text-neutral-400'}>
                  <td className="px-4 py-3 font-medium text-neutral-900">{account.name}</td>
                  <td className="px-4 py-3">
                    <span className="inline-block rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs text-neutral-700">
                      {ACCOUNT_TYPE_LABELS[account.type]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-neutral-700">
                    {TAX_STATUS_LABELS[account.tax_status]}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={[
                        'inline-block rounded px-2 py-0.5 text-xs',
                        account.is_active
                          ? 'bg-neutral-900 text-white'
                          : 'bg-neutral-200 text-neutral-600',
                      ].join(' ')}
                    >
                      {account.is_active ? 'فعال' : 'غیرفعال'}
                    </span>
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 text-neutral-600">
                    {account.notes || '—'}
                  </td>
                  <td className="px-4 py-3 text-left">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditForm(account)}
                        className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>ویرایش</span>
                      </button>
                      <button
                        type="button"
                        disabled={toggleActive.isPending}
                        onClick={() => void handleToggleActive(account)}
                        className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
                      >
                        <Power className="h-3.5 w-3.5" />
                        <span>{account.is_active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
