import {
  ENTRY_FOLDERS,
  ENTRY_TYPES,
  LOCALES,
  type EntryType,
  type Locale,
} from '@arift/world-data';

export const localeParams = () => LOCALES.map((locale) => ({ params: { locale } }));

export const homeUrl = (locale: Locale) => `/${locale}/`;
export const wikiUrl = (locale: Locale) => `/${locale}/wiki/`;
/** Category pages use the content folder name as slug (`/wiki/category/bodies/`). */
export const categoryUrl = (locale: Locale, type: EntryType) =>
  `/${locale}/wiki/category/${ENTRY_FOLDERS[type]}/`;
export const typeFromSlug = (slug: string): EntryType | undefined =>
  ENTRY_TYPES.find((type) => ENTRY_FOLDERS[type] === slug);
export const entryUrl = (locale: Locale, id: string) => `/${locale}/wiki/${id}/`;
export const timelineUrl = (locale: Locale) => `/${locale}/timeline/`;
/** The world in a given year, or the year picker. */
export const yearUrl = (locale: Locale, year?: number) =>
  year === undefined ? `/${locale}/year/` : `/${locale}/year/${year}/`;
/** Relationship graph, optionally focused on an entry. */
export const graphUrl = (locale: Locale, focus?: string) =>
  `/${locale}/graph/${focus ? `?${new URLSearchParams({ focus })}` : ''}`;
export const searchUrl = (locale: Locale) => `/${locale}/search/`;

export function explorerUrl(locale: Locale, view?: string, year?: number): string {
  const params = new URLSearchParams();
  if (view) params.set('view', view);
  if (year !== undefined) params.set('year', String(Math.floor(year)));
  const query = params.toString();
  return `/${locale}/explorer/${query ? `?${query}` : ''}`;
}

/** Same page in another locale (every page exists in every locale). */
export function switchLocale(pathname: string, locale: Locale): string {
  return pathname.replace(/^\/[a-z]{2}(?=\/|$)/, `/${locale}`);
}
