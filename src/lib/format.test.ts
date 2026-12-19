import { describe, expect, it } from 'vitest';
import {
  formatPercent,
  formatToman,
  parseDecimalInput,
  parseTomanInput,
  percentToRate,
  rateToPercent,
} from './format';

describe('format utilities', () => {
  it('formats integer Toman amounts with thousand separators', () => {
    expect(formatToman(0)).toBe('0');
    expect(formatToman(1550000)).toBe('1,550,000');
    expect(formatToman(-250000)).toBe('-250,000');
    expect(formatToman(1550000, { withUnit: true })).toBe('1,550,000 تومان');
    expect(formatToman(Number.NaN)).toBe('0');
  });

  it('parses Toman inputs with Persian/Arabic digits and separators', () => {
    expect(parseTomanInput('1,550,000')).toBe(1550000);
    expect(parseTomanInput('۱٬۵۵۰٬۰۰۰')).toBe(1550000);
    expect(parseTomanInput('١٥٥٠٠٠٠ تومان')).toBe(1550000);
    expect(parseTomanInput('0')).toBe(0);
  });

  it('rejects empty, fractional, or disallowed negative Toman inputs', () => {
    expect(parseTomanInput('')).toBeNull();
    expect(parseTomanInput('   ')).toBeNull();
    expect(parseTomanInput('12.5')).toBeNull();
    expect(parseTomanInput('abc')).toBeNull();
    expect(parseTomanInput('-5000')).toBeNull();
    expect(parseTomanInput('-5,000', { allowNegative: true })).toBe(-5000);
  });

  it('converts between percentage and decimal rate without float drift', () => {
    expect(percentToRate(12)).toBe(0.12);
    expect(percentToRate(12.5)).toBe(0.125);
    expect(percentToRate(0)).toBe(0);
    expect(percentToRate(100)).toBe(1);

    expect(rateToPercent(0.12)).toBe(12);
    expect(rateToPercent(0.125)).toBe(12.5);
    expect(rateToPercent(0.14)).toBe(14); // notorious float case 0.14 * 100
  });

  it('formats percentages cleanly', () => {
    expect(formatPercent(12)).toBe('12%');
    expect(formatPercent(12.5)).toBe('12.5%');
    expect(formatPercent(12.345)).toBe('12.35%');
  });

  it('parses decimal quantities with Persian/Arabic digits and enforces constraints', () => {
    expect(parseDecimalInput('12.5')).toBe(12.5);
    expect(parseDecimalInput('۱۸۰')).toBe(180);
    expect(parseDecimalInput('۰٫۲۵')).toBe(0.25);
    expect(parseDecimalInput('3.2', { maxDecimals: 2 })).toBe(3.2);
    expect(parseDecimalInput('0')).toBeNull();
    expect(parseDecimalInput('0', { allowZero: true })).toBe(0);
    expect(parseDecimalInput('-1.5')).toBeNull();
    expect(parseDecimalInput('1.23456', { maxDecimals: 4 })).toBeNull();
  });
});
