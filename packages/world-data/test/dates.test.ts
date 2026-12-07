import { describe, expect, it } from 'vitest';
import { formatFuzzyDate, parseFuzzyDate, toDecimalYear } from '../src/dates.ts';

describe('parseFuzzyDate', () => {
  it('accepts years, months and days', () => {
    expect(parseFuzzyDate(2187)).toEqual({ iso: '2187', year: 2187 });
    expect(parseFuzzyDate('2187-03')).toEqual({ iso: '2187-03', year: 2187, month: 3 });
    expect(parseFuzzyDate('2188-02-29')).toEqual({
      iso: '2188-02-29',
      year: 2188,
      month: 2,
      day: 29,
    });
  });

  it('rejects invalid dates', () => {
    expect(parseFuzzyDate('2187-13')).toBeNull();
    expect(parseFuzzyDate('2187-02-29')).toBeNull();
    expect(parseFuzzyDate('21870')).toBeNull();
    expect(parseFuzzyDate('soon')).toBeNull();
  });
});

describe('toDecimalYear', () => {
  it('maps dates to fractional years', () => {
    expect(toDecimalYear({ iso: '2187', year: 2187 })).toBe(2187);
    expect(toDecimalYear({ iso: '2187-07-02', year: 2187, month: 7, day: 2 })).toBeCloseTo(
      2187.5,
      2,
    );
  });
});

describe('formatFuzzyDate', () => {
  it('formats according to precision and locale', () => {
    expect(formatFuzzyDate(parseFuzzyDate('2210')!, 'fr')).toBe('2210');
    expect(formatFuzzyDate(parseFuzzyDate('2210-05-03')!, 'fr')).toBe('3 mai 2210');
    expect(formatFuzzyDate(parseFuzzyDate('2210-05')!, 'en')).toBe('May 2210');
  });
});
