import { normalizeDigits } from './jalali';

const integerFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

export interface FormatTomanOptions {
  withUnit?: boolean;
}

/**
 * Formats an integer Toman amount with ASCII thousand separators (e.g. 1,550,000).
 * Non-finite numbers fall back to "0".
 */
export function formatToman(amount: number, options?: FormatTomanOptions): string {
  if (!Number.isFinite(amount)) {
    return options?.withUnit ? '0 تومان' : '0';
  }
  const rounded = Math.round(amount);
  const safeZero = Object.is(rounded, -0) ? 0 : rounded;
  const formatted = integerFormatter.format(safeZero);
  return options?.withUnit ? `${formatted} تومان` : formatted;
}

export interface ParseTomanOptions {
  allowNegative?: boolean;
}

/**
 * Parses a user-entered Toman string (supports Persian/Arabic/ASCII digits and thousand separators)
 * into a safe integer. Returns null if empty, fractional, or invalid.
 */
export function parseTomanInput(input: string, options?: ParseTomanOptions): number | null {
  const normalized = normalizeDigits(input)
    .replace(/تومان/g, '')
    .replace(/[,\u066C\s_]/g, '')
    .trim();

  if (!normalized) return null;

  const pattern = options?.allowNegative ? /^-?\d+$/ : /^\d+$/;
  if (!pattern.test(normalized)) return null;

  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed)) return null;

  return Object.is(parsed, -0) ? 0 : parsed;
}

export interface ParseDecimalOptions {
  maxDecimals?: number;
  allowZero?: boolean;
}

/**
 * Parses a positive (or optionally zero) decimal string supporting Persian/Arabic digits
 * and decimal separator (٫). Returns null if empty or invalid.
 */
export function parseDecimalInput(input: string, options?: ParseDecimalOptions): number | null {
  const maxDecimals = options?.maxDecimals ?? 4;
  const allowZero = options?.allowZero ?? false;

  const normalized = normalizeDigits(input)
    .replace(/\u066B/g, '.')
    .replace(/[,\u066C\s_]/g, '')
    .trim();

  if (!normalized) return null;

  const match = /^(\d+)(?:\.(\d+))?$/.exec(normalized);
  if (!match) return null;

  const fraction = match[2] ?? '';
  if (fraction.length > maxDecimals) return null;

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  if (allowZero ? parsed < 0 : parsed <= 0) return null;

  return parsed;
}

/**
 * Formats a percentage value (0..100 scale, e.g. 12.5 -> "12.5%").
 */
export function formatPercent(pct: number, maxFractionDigits = 2): string {
  if (!Number.isFinite(pct)) return '0%';
  const formatter = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  });
  return `${formatter.format(pct)}%`;
}

/**
 * Converts a UI percentage (0..100, up to 2 decimal places) to a DB decimal rate (0..1)
 * using integer rounding to avoid floating-point artifacts (e.g., 12 -> 0.12).
 */
export function percentToRate(pct: number): number {
  return Math.round(pct * 100) / 10000;
}

/**
 * Converts a DB decimal rate (0..1) to a UI percentage (0..100)
 * using integer rounding (e.g., 0.12 -> 12).
 */
export function rateToPercent(rate: number): number {
  return Math.round(rate * 10000) / 100;
}
