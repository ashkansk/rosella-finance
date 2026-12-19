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

// -----------------------------------------------------------------------------
// PRD 02: Ingredients, Packaging, Recipes, History & Menu Catalog (COGS)
// -----------------------------------------------------------------------------

export type IngredientKind = 'food' | 'packaging';
export type RecipeUsageScope = 'base' | 'takeaway';

export const INGREDIENT_KINDS: readonly IngredientKind[] = ['food', 'packaging'] as const;
export const RECIPE_USAGE_SCOPES: readonly RecipeUsageScope[] = ['base', 'takeaway'] as const;

export const INGREDIENT_KIND_LABELS: Record<IngredientKind, string> = {
  food: 'ماده اولیه',
  packaging: 'بسته‌بندی',
};

export const RECIPE_USAGE_SCOPE_LABELS: Record<RecipeUsageScope, string> = {
  base: 'پایه (سالنی)',
  takeaway: 'بسته‌بندی (بیرون‌بر/ارسال)',
};

export interface Ingredient {
  id: string;
  code: string | null;
  name: string;
  kind: IngredientKind;
  category: string;
  brand: string;
  unit: string;
  unit_price: number;
  created_at: string;
  updated_at: string;
}

export interface IngredientInput {
  code: string | null;
  name: string;
  kind: IngredientKind;
  category: string;
  brand: string;
  unit: string;
  unit_price: number;
}

export interface IngredientPriceHistory {
  id: string;
  ingredient_id: string;
  unit_price: number;
  brand: string;
  effective_date: string;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface IngredientPriceHistoryInput {
  ingredient_id: string;
  unit_price: number;
  brand: string;
  effective_date: string;
  note: string;
}

export interface MenuItem {
  id: string;
  code: string;
  name: string;
  variant: string | null;
  category: string;
  menu_price: number;
  target_cogs_multiplier: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MenuItemInput {
  code: string;
  name: string;
  variant: string | null;
  category: string;
  menu_price: number;
  target_cogs_multiplier: number | null;
}

export interface MenuItemPriceHistory {
  id: string;
  menu_item_id: string;
  menu_price: number;
  effective_date: string;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface MenuItemPriceHistoryInput {
  menu_item_id: string;
  menu_price: number;
  effective_date: string;
  note: string;
}

export interface RecipeItem {
  id: string;
  menu_item_id: string;
  ingredient_id: string;
  usage_scope: RecipeUsageScope;
  quantity: number;
  created_at: string;
  updated_at: string;
}

export interface RecipeLineInput {
  ingredient_id: string;
  usage_scope: RecipeUsageScope;
  quantity: number;
}

export interface RecipeHistorySnapshotItem {
  ingredient_id: string;
  ingredient_name: string;
  unit: string;
  quantity: number;
  usage_scope: RecipeUsageScope;
}

export interface RecipeHistory {
  id: string;
  menu_item_id: string;
  effective_date: string;
  items_snapshot: RecipeHistorySnapshotItem[];
  note: string;
  created_at: string;
  updated_at: string;
}

export interface MenuItemCogsSummary {
  baseUnitCogs: number;
  packagingCost: number;
  takeawayUnitCogs: number;
  menuPrice: number;
  suggestedPrice: number | null;
  priceVariance: number | null;
  effectiveMultiplier: number | null;
  baseFoodCostPct: number | null;
  takeawayFoodCostPct: number | null;
  grossMarginBase: number;
  grossMarginTakeaway: number;
  baseLineCount: number;
  packagingLineCount: number;
}

export type ProfitTimelineEventKind = 'ingredient_price' | 'recipe' | 'menu_price';

export interface ProfitTimelineEntry {
  eventId: string;
  kind: ProfitTimelineEventKind;
  effectiveDate: string;
  createdAt: string;
  title: string;
  detail: string;
  note: string;
  isEdited: boolean;
  summary: MenuItemCogsSummary;
  deltaBaseCogs: number | null;
  deltaPackagingCost: number | null;
  deltaTakeawayCogs: number | null;
  deltaMenuPrice: number | null;
  deltaGrossMarginTakeaway: number | null;
  deltaBaseFoodCostPct: number | null;
}
