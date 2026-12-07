/**
 * Earth (Gregorian) dates with variable precision: a year, a month or a day.
 * Written in content as `2187`, `2187-03` or `2187-03-14`.
 */
export interface FuzzyDate {
  /** Canonical string form, e.g. `2187`, `2187-03`, `2187-03-14`. */
  iso: string;
  year: number;
  month?: number;
  day?: number;
}

const FUZZY_DATE_RE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
}

export function parseFuzzyDate(input: string | number): FuzzyDate | null {
  const match = FUZZY_DATE_RE.exec(String(input).trim());
  if (!match) return null;
  const [, y, m, d] = match;
  const year = Number(y);
  if (m === undefined) return { iso: `${y}`, year };
  const month = Number(m);
  if (month < 1 || month > 12) return null;
  if (d === undefined) return { iso: `${y}-${m}`, year, month };
  const day = Number(d);
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { iso: `${y}-${m}-${d}`, year, month, day };
}

/**
 * Converts a date to a fractional year (e.g. 2187-07-02 ≈ 2187.5).
 * Imprecise dates resolve to the start of their period.
 */
export function toDecimalYear(date: FuzzyDate): number {
  const { year, month = 1, day = 1 } = date;
  let dayOfYear = day - 1;
  for (let m = 1; m < month; m++) dayOfYear += daysInMonth(year, m);
  return year + dayOfYear / (isLeapYear(year) ? 366 : 365);
}

export function compareFuzzyDates(a: FuzzyDate, b: FuzzyDate): number {
  return toDecimalYear(a) - toDecimalYear(b);
}

/** Human-readable date in the given BCP 47 locale (`fr`, `en`…). */
export function formatFuzzyDate(date: FuzzyDate, locale: string): string {
  if (date.month === undefined) return String(date.year);
  const utc = new Date(0);
  utc.setUTCFullYear(date.year, date.month - 1, date.day ?? 1);
  const options: Intl.DateTimeFormatOptions =
    date.day === undefined
      ? { year: 'numeric', month: 'long', timeZone: 'UTC' }
      : { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' };
  return new Intl.DateTimeFormat(locale, options).format(utc);
}
