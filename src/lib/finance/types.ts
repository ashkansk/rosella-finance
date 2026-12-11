export type AccountType = 'operating' | 'platform_wallet' | 'petty_cash';
export type TaxStatus = 'taxable' | 'non_taxable';
export type ChannelCode = 'in_store' | 'website' | 'snappfood' | 'tapsifood';

export const ACCOUNT_TYPES: readonly AccountType[] = [
  'operating',
  'platform_wallet',
  'petty_cash',
] as const;

export const TAX_STATUSES: readonly TaxStatus[] = [
  'taxable',
  'non_taxable',
] as const;

export const CHANNEL_CODES: readonly ChannelCode[] = [
  'in_store',
  'website',
  'snappfood',
  'tapsifood',
] as const;

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  operating: 'حساب عملیاتی',
  platform_wallet: 'کیف‌پول پلتفرم',
  petty_cash: 'تنخواه مالک',
};

export const ACCOUNT_TYPE_DESCRIPTIONS: Record<AccountType, string> = {
  operating: 'حساب‌های بانکی یا صندوق نقدی عملیاتی مجموعه (دریافت فروش مستقیم و تسویه پلتفرم‌ها).',
  platform_wallet: 'دریافتنی تسویه‌نشده در پلتفرم‌های سفارش آنلاین تا زمان واریز به حساب عملیاتی.',
  petty_cash: 'تنها برای ثبت هزینه‌های کاری پرداخت‌شده از کارت شخصی مالک و پیگیری مبلغ قابل بازپرداخت.',
};

export const TAX_STATUS_LABELS: Record<TaxStatus, string> = {
  taxable: 'مشمول مالیات',
  non_taxable: 'غیرمشمول',
};

export const CHANNEL_CODE_LABELS: Record<ChannelCode, string> = {
  in_store: 'حضوری',
  website: 'وب‌سایت',
  snappfood: 'اسنپ‌فود',
  tapsifood: 'تپسی‌فود',
};

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  tax_status: TaxStatus;
  is_active: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface AccountInput {
  name: string;
  type: AccountType;
  tax_status: TaxStatus;
  notes: string;
}

export interface SalesChannel {
  id: string;
  name: string;
  code: ChannelCode | null;
  default_account_id: string | null;
  default_commission_pct: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SalesChannelInput {
  name: string;
  code: ChannelCode | null;
  default_account_id: string | null;
  default_commission_pct: number;
}

export interface AppSetting {
  id: boolean;
  estimated_income_tax_rate: number;
  default_working_days: number;
  created_at: string;
  updated_at: string;
}

export interface AppSettingInput {
  estimated_income_tax_rate: number;
  default_working_days: number;
}

/**
 * Accounts eligible to receive customer sales / platform order proceeds.
 * Excludes petty_cash (owner personal cards never receive customer sales).
 */
export function isSalesDestinationAccount(account: Pick<Account, 'type' | 'is_active'>): boolean {
  return account.is_active && (account.type === 'operating' || account.type === 'platform_wallet');
}
