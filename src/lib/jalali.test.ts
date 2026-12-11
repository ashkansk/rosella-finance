import { describe, expect, it } from 'vitest';
import {
  getJalaliMonthDays,
  getJalaliMonthStartWeekday,
  isoToJalali,
  isValidJalali,
  JALALI_MONTH_NAMES,
  jalaliToIso,
  normalizeDigits,
  todayIso,
  todayJalali,
} from './jalali';

describe('jalali utilities', () => {
  it('normalizes Persian and Arabic-Indic digits to ASCII', () => {
    expect(normalizeDigits('۱۴۰۴/۰۱/۰۵')).toBe('1404/01/05');
    expect(normalizeDigits('١٤٠٤/١٢/٢٩')).toBe('1404/12/29');
    expect(normalizeDigits('1403/06/31')).toBe('1403/06/31');
  });

  it('converts ISO dates to Jalali accurately', () => {
    expect(isoToJalali('2025-03-21')).toBe('1404/01/01');
    expect(isoToJalali('2025-03-20')).toBe('1403/12/30'); // 1403 is a leap year
    expect(isoToJalali('2026-03-20')).toBe('1404/12/29'); // 1404 is not a leap year
    expect(isoToJalali('2026-03-21')).toBe('1405/01/01');
  });

  it('returns empty string for invalid ISO dates', () => {
    expect(isoToJalali('')).toBe('');
    expect(isoToJalali('2025-02-30')).toBe('');
    expect(isoToJalali('not-a-date')).toBe('');
  });

  it('converts Jalali dates (ASCII, Persian, Arabic digits) to ISO accurately', () => {
    expect(jalaliToIso('1404/01/01')).toBe('2025-03-21');
    expect(jalaliToIso('۱۴۰۳/۱۲/۳۰')).toBe('2025-03-20');
    expect(jalaliToIso('١٤٠٤-١-٥')).toBe('2025-03-25');
  });

  it('rejects invalid Jalali dates including non-leap Esfand 30 and second-half 31', () => {
    expect(isValidJalali(1403, 12, 30)).toBe(true); // 1403 is leap
    expect(isValidJalali(1404, 12, 30)).toBe(false); // 1404 is non-leap
    expect(isValidJalali(1404, 7, 31)).toBe(false); // Mehr has 30 days
    expect(isValidJalali(1404, 6, 31)).toBe(true); // Shahrivar has 31 days

    expect(jalaliToIso('1404/12/30')).toBeNull();
    expect(jalaliToIso('1404/07/31')).toBeNull();
    expect(jalaliToIso('1404/13/01')).toBeNull();
    expect(jalaliToIso('invalid')).toBeNull();
  });

  it('computes month lengths properly across leap and non-leap years', () => {
    expect(getJalaliMonthDays(1404, 1)).toBe(31);
    expect(getJalaliMonthDays(1404, 7)).toBe(30);
    expect(getJalaliMonthDays(1403, 12)).toBe(30);
    expect(getJalaliMonthDays(1404, 12)).toBe(29);
    expect(JALALI_MONTH_NAMES).toHaveLength(12);
  });

  it('computes Saturday-based start weekday for Jalali months without timezone drift', () => {
    // 1404/01/01 is 2025-03-21, which is a Friday -> index 6 (Saturday=0..Friday=6)
    expect(getJalaliMonthStartWeekday(1404, 1)).toBe(6);
  });

  it('formats local today consistently without UTC drift', () => {
    const sample = new Date(2025, 2, 21, 0, 15, 0); // 2025-03-21 local time
    expect(todayIso(sample)).toBe('2025-03-21');
    expect(todayJalali(sample)).toBe('1404/01/01');
  });
});
