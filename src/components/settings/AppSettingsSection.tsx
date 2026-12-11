import { useEffect, useState, type FormEvent } from 'react';
import {
  mapSettingsError,
  useAppSetting,
  useUpdateAppSetting,
} from '../../hooks/useSettings';
import { percentToRate, rateToPercent } from '../../lib/format';
import { normalizeDigits } from '../../lib/jalali';

export function AppSettingsSection() {
  const { data: appSetting, isLoading, error } = useAppSetting();
  const updateAppSetting = useUpdateAppSetting();

  const [taxRatePct, setTaxRatePct] = useState('12');
  const [workingDays, setWorkingDays] = useState('26');
  const [formError, setFormError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!appSetting) return;
    setTaxRatePct(String(rateToPercent(appSetting.estimated_income_tax_rate)));
    setWorkingDays(String(appSetting.default_working_days));
  }, [appSetting]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setSavedNotice(false);

    const parsedPct = Number(normalizeDigits(taxRatePct).trim());
    if (!Number.isFinite(parsedPct) || parsedPct < 0 || parsedPct > 100) {
      setFormError('نرخ ذخیره مالیات بر درآمد باید عددی بین 0 تا 100 درصد باشد.');
      return;
    }

    const parsedDays = Number(normalizeDigits(workingDays).trim());
    if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 31) {
      setFormError('تعداد روزهای کاری ماه باید یک عدد صحیح بین 1 تا 31 باشد.');
      return;
    }

    try {
      await updateAppSetting.mutateAsync({
        estimated_income_tax_rate: percentToRate(parsedPct),
        default_working_days: parsedDays,
      });
      setSavedNotice(true);
    } catch (err) {
      setFormError(mapSettingsError(err));
    }
  }

  if (isLoading) {
    return (
      <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
        در حال بارگذاری تنظیمات عمومی...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-red-600">
        {mapSettingsError(error)}
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-neutral-900">تنظیمات عمومی مالی</h2>
        <p className="text-sm text-neutral-500">
          پارامترهای پایه برای محاسبه ذخیره مالیات مجازی و هدف فروش روزانه.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="max-w-xl space-y-5 rounded-lg border border-neutral-200 bg-white p-5 shadow-sm"
      >
        <div>
          <label htmlFor="tax-rate-pct" className="mb-1 block text-sm font-medium text-neutral-800">
            نرخ ذخیره تخمینی مالیات بر درآمد (%)
          </label>
          <input
            id="tax-rate-pct"
            type="text"
            dir="ltr"
            inputMode="decimal"
            value={taxRatePct}
            onChange={(e) => {
              setTaxRatePct(e.target.value);
              setSavedNotice(false);
            }}
            required
            className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-left text-sm tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none"
          />
          <p className="mt-1.5 text-xs leading-5 text-neutral-500">
            این درصد به‌عنوان حاشیه امن (ذخیره مجازی مالیات بر درآمد) روی درآمد خالص حساب‌های «مشمول مالیات» در داشبورد اعمال می‌شود (پیش‌فرض: 12%).
          </p>
        </div>

        <div>
          <label htmlFor="working-days" className="mb-1 block text-sm font-medium text-neutral-800">
            تعداد روزهای کاری پیش‌فرض در ماه
          </label>
          <input
            id="working-days"
            type="text"
            dir="ltr"
            inputMode="numeric"
            value={workingDays}
            onChange={(e) => {
              setWorkingDays(e.target.value);
              setSavedNotice(false);
            }}
            required
            className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-left text-sm tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none"
          />
          <p className="mt-1.5 text-xs leading-5 text-neutral-500">
            عددی بین 1 تا 31 (مثلاً 26 روز در صورت تعطیلی جمعه‌ها) برای محاسبه تارگت فروش روزانه از روی تارگت ماهانه.
          </p>
        </div>

        {formError && <p className="text-sm text-red-600">{formError}</p>}
        {savedNotice && <p className="text-sm text-neutral-700">تنظیمات با موفقیت ذخیره شد.</p>}

        <div>
          <button
            type="submit"
            disabled={updateAppSetting.isPending}
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
          >
            {updateAppSetting.isPending ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
          </button>
        </div>
      </form>
    </section>
  );
}
