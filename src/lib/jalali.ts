import jalaali from 'jalaali-js';

export const JALALI_MONTH_NAMES = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
] as const;

export const JALALI_WEEKDAY_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const;

export interface JalaliDateParts {
  jy: number;
  jm: number;
  jd: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function pad4(n: number): string {
  return String(n).padStart(4, '0');
}

/**
 * Converts Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII (0-9).
 */
export function normalizeDigits(input: string): string {
  return input
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

export function isValidJalali(jy: number, jm: number, jd: number): boolean {
  if (!Number.isInteger(jy) || !Number.isInteger(jm) || !Number.isInteger(jd)) {
    return false;
  }
  if (jy < 1200 || jy > 1600) {
    return false;
  }
  return jalaali.isValidJalaaliDate(jy, jm, jd);
}

export function getJalaliMonthDays(jy: number, jm: number): number {
  if (!Number.isInteger(jy) || !Number.isInteger(jm) || jm < 1 || jm > 12) {
    throw new RangeError(`Invalid Jalali year/month: ${jy}/${jm}`);
  }
  return jalaali.jalaaliMonthLength(jy, jm);
}

/**
 * Returns the weekday index of the 1st day of the given Jalali month,
 * where 0 = Saturday (شنبه) and 6 = Friday (جمعه).
 */
export function getJalaliMonthStartWeekday(jy: number, jm: number): number {
  const { gy, gm, gd } = jalaali.toGregorian(jy, jm, 1);
  const utcDay = new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay();
  return (utcDay + 1) % 7;
}

export function formatJalaliParts(jy: number, jm: number, jd: number): string {
  return `${pad4(jy)}/${pad2(jm)}/${pad2(jd)}`;
}

export function parseIsoDate(iso: string): { gy: number; gm: number; gd: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;

  const gy = Number(match[1]);
  const gm = Number(match[2]);
  const gd = Number(match[3]);

  if (gm < 1 || gm > 12 || gd < 1 || gd > 31) return null;

  const check = new Date(Date.UTC(gy, gm - 1, gd));
  if (
    check.getUTCFullYear() !== gy ||
    check.getUTCMonth() + 1 !== gm ||
    check.getUTCDate() !== gd
  ) {
    return null;
  }

  return { gy, gm, gd };
}

export function isoToJalaliParts(iso: string): JalaliDateParts | null {
  const parsed = parseIsoDate(iso);
  if (!parsed) return null;
  return jalaali.toJalaali(parsed.gy, parsed.gm, parsed.gd);
}

/**
 * Converts an ISO date string (YYYY-MM-DD) to a Jalali string (YYYY/MM/DD).
 * Returns empty string if input is empty or invalid.
 */
export function isoToJalali(iso: string): string {
  const parts = isoToJalaliParts(iso);
  if (!parts) return '';
  return formatJalaliParts(parts.jy, parts.jm, parts.jd);
}

export function jalaliPartsToIso(jy: number, jm: number, jd: number): string | null {
  if (!isValidJalali(jy, jm, jd)) return null;
  const { gy, gm, gd } = jalaali.toGregorian(jy, jm, jd);
  return `${pad4(gy)}-${pad2(gm)}-${pad2(gd)}`;
}

/**
 * Converts a Jalali date string (YYYY/MM/DD or YYYY-MM-DD, Persian/Arabic/ASCII digits)
 * to an ISO date string (YYYY-MM-DD). Returns null if invalid.
 */
export function jalaliToIso(input: string): string | null {
  const normalized = normalizeDigits(input).trim();
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(normalized);
  if (!match) return null;

  const jy = Number(match[1]);
  const jm = Number(match[2]);
  const jd = Number(match[3]);

  return jalaliPartsToIso(jy, jm, jd);
}

/**
 * Returns local today's date as ISO YYYY-MM-DD (no UTC timezone drift).
 */
export function todayIso(now: Date = new Date()): string {
  return `${pad4(now.getFullYear())}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function todayJalali(now: Date = new Date()): string {
  return isoToJalali(todayIso(now));
}
