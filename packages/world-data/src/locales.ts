export const LOCALES = ['fr', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'fr';

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/** Locales to try, in order, when displaying content for `locale`. */
export function fallbackChain(locale: Locale): Locale[] {
  return [locale, ...LOCALES.filter((l) => l !== locale)];
}
