import { compareFuzzyDates, toDecimalYear, type FuzzyDate } from './dates.ts';
import { DEFAULT_LOCALE, LOCALES, fallbackChain, type Locale } from './locales.ts';
import { extractWikilinks, renderMarkdown } from './markdown.ts';
import {
  WORLD_MODEL_VERSION,
  type LocalizedString,
  type ModelDate,
  type WorldModel,
} from './model.ts';
import {
  REFERENCE_FIELDS,
  type EntryDataMap,
  type EntryType,
  type WorldSettings,
} from './schemas.ts';

export interface LocalizedText {
  title: string;
  summary?: string;
  markdown: string;
}

export interface Entry<T extends EntryType = EntryType> {
  id: string;
  type: T;
  data: EntryDataMap[T];
  texts: Partial<Record<Locale, LocalizedText>>;
}

export type AnyEntry = { [T in EntryType]: Entry<T> }[EntryType];

export interface DisplayText extends LocalizedText {
  /** Locale the text is actually written in. */
  locale: Locale;
  /** True when the requested locale had no translation. */
  isFallback: boolean;
}

export interface Reference {
  /** Structured field name, or null for a wikilink in the text. */
  via: string | null;
  target: string;
}

export interface LocalEntries {
  settlements: Entry<'settlement'>[];
  events: Entry<'event'>[];
  characters: Entry<'character'>[];
  factions: Entry<'faction'>[];
  probes: Entry<'probe'>[];
}

const toModelDate = (date: FuzzyDate): ModelDate => ({ iso: date.iso, year: toDecimalYear(date) });
const J2000 = 2000;

export class World {
  readonly settings: WorldSettings;
  readonly #entries = new Map<string, AnyEntry>();
  readonly #references = new Map<string, Reference[]>();
  readonly #backlinks = new Map<string, Set<string>>();
  #model: WorldModel | undefined;

  constructor(settings: WorldSettings, entries: readonly AnyEntry[]) {
    this.settings = settings;
    for (const entry of entries) this.#entries.set(entry.id, entry);
    for (const entry of entries) {
      const refs = computeReferences(entry);
      this.#references.set(entry.id, refs);
      for (const { target } of refs) {
        if (target === entry.id) continue;
        let set = this.#backlinks.get(target);
        if (!set) this.#backlinks.set(target, (set = new Set()));
        set.add(entry.id);
      }
    }
  }

  get(id: string): AnyEntry | undefined {
    return this.#entries.get(id);
  }

  require(id: string): AnyEntry {
    const entry = this.#entries.get(id);
    if (!entry) throw new Error(`Unknown entry "${id}"`);
    return entry;
  }

  /** All entries, or those of one type, sorted by id. */
  list(): AnyEntry[];
  list<T extends EntryType>(type: T): Entry<T>[];
  list(type?: EntryType): AnyEntry[] {
    return [...this.#entries.values()]
      .filter((e) => type === undefined || e.type === type)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  /** Text of an entry in `locale`, falling back to another locale if untranslated. */
  text(id: string, locale: Locale): DisplayText {
    const entry = this.require(id);
    for (const candidate of fallbackChain(locale)) {
      const text = entry.texts[candidate];
      if (text) return { ...text, locale: candidate, isFallback: candidate !== locale };
    }
    throw new Error(`Entry "${id}" has no text in any locale`);
  }

  title(id: string, locale: Locale): string {
    return this.#entries.has(id) ? this.text(id, locale).title : id;
  }

  /** Outgoing references: structured fields and wikilinks (all locales). */
  references(id: string): readonly Reference[] {
    return this.#references.get(id) ?? [];
  }

  /** Ids of entries that reference `id`, sorted. */
  backlinks(id: string): string[] {
    return [...(this.#backlinks.get(id) ?? [])].sort();
  }

  /** Bodies (and belts) around `bodyId`, closest first. */
  satellites(bodyId: string): Entry<'body'>[] {
    return this.list('body')
      .filter((b) => b.data.parent === bodyId)
      .sort((a, b) => orbitDistanceKm(a) - orbitDistanceKm(b));
  }

  settlementsOn(bodyId: string): Entry<'settlement'>[] {
    return this.list('settlement')
      .filter((s) => s.data.body === bodyId)
      .sort((a, b) => compareFuzzyDates(a.data.founded, b.data.founded));
  }

  /**
   * What is located at a body: its settlements, and the entries tied to the body
   * or to one of those settlements (events, characters born there, factions
   * headquartered there, probes launched from there). Satellites are not included.
   */
  localEntries(bodyId: string): LocalEntries {
    const settlements = this.settlementsOn(bodyId);
    const places = new Set([bodyId, ...settlements.map((s) => s.id)]);
    const at = (id: string | undefined) => id !== undefined && places.has(id);
    return {
      settlements,
      events: this.chronology().filter((e) => e.data.related.some((id) => places.has(id))),
      characters: this.list('character').filter((c) => at(c.data.birthplace)),
      factions: this.list('faction').filter((f) => at(f.data.headquarters)),
      probes: this.list('probe')
        .filter((p) => at(p.data.origin))
        .sort((a, b) => compareFuzzyDates(a.data.launched, b.data.launched)),
    };
  }

  /** Events sorted by date. */
  chronology(): Entry<'event'>[] {
    return this.list('event').sort((a, b) => compareFuzzyDates(a.data.date, b.data.date));
  }

  /**
   * Renders an entry's Markdown in `locale` (with fallback).
   * `href` builds the URL of another entry in the same locale.
   */
  renderHtml(id: string, locale: Locale, href: (id: string) => string): string {
    return renderMarkdown(this.text(id, locale).markdown, (target) =>
      this.#entries.has(target) ? { href: href(target), title: this.title(target, locale) } : null,
    );
  }

  /** Engine-agnostic JSON snapshot for explorers (2D now, 3D later). Computed once. */
  toModel(): WorldModel {
    return (this.#model ??= this.#buildModel());
  }

  #buildModel(): WorldModel {
    const localized = (entry: AnyEntry, pick: (t: LocalizedText) => string | undefined) => {
      const result: LocalizedString = {};
      for (const locale of LOCALES) {
        const value = entry.texts[locale] && pick(entry.texts[locale]);
        if (value !== undefined) result[locale] = value;
      }
      return result;
    };
    return {
      version: WORLD_MODEL_VERSION,
      locales: [...LOCALES],
      defaultLocale: DEFAULT_LOCALE,
      timeline: {
        start: toModelDate(this.settings.timeline.start),
        end: toModelDate(this.settings.timeline.end),
      },
      entries: this.list().map((e) => ({
        id: e.id,
        type: e.type,
        title: localized(e, (t) => t.title),
        summary: localized(e, (t) => t.summary),
        tags: e.data.tags,
        sample: e.data.sample,
      })),
      bodies: this.list('body').map(({ id, data }) => ({
        id,
        kind: data.kind,
        parent: data.parent ?? null,
        radiusKm: data.radiusKm ?? null,
        orbit: data.orbit
          ? {
              semiMajorAxisKm: data.orbit.semiMajorAxisKm,
              eccentricity: data.orbit.eccentricity,
              periodDays: data.orbit.periodDays,
              inclinationDeg: data.orbit.inclinationDeg,
              longitudeOfAscendingNodeDeg: data.orbit.longitudeOfAscendingNodeDeg,
              argumentOfPeriapsisDeg: data.orbit.argumentOfPeriapsisDeg,
              meanAnomalyDeg: data.orbit.meanAnomalyDeg,
              epochYear: data.orbit.epoch ? toDecimalYear(data.orbit.epoch) : J2000,
            }
          : null,
        stellar: data.stellar ?? null,
        belt: data.belt ?? null,
      })),
      settlements: this.list('settlement').map(({ id, data }) => ({
        id,
        kind: data.kind,
        body: data.body,
        orbital: data.orbital,
        lagrange: data.lagrange ?? null,
        founded: toModelDate(data.founded),
        abandoned: data.abandoned ? toModelDate(data.abandoned) : null,
        faction: data.faction ?? null,
        population: data.population.map(({ date, count }) => ({
          date: toModelDate(date),
          count,
        })),
      })),
      probes: this.list('probe').map(({ id, data }) => {
        const distanceLy = this.#distanceLy(data.destination);
        const launched = toModelDate(data.launched);
        return {
          id,
          origin: data.origin,
          destination: data.destination,
          launched,
          cruiseSpeedC: data.cruiseSpeedC,
          distanceLy,
          arrivalYear: launched.year + distanceLy / data.cruiseSpeedC,
          faction: data.faction ?? null,
        };
      }),
      events: this.chronology().map(({ id, data }) => ({
        id,
        date: toModelDate(data.date),
        end: data.end ? toModelDate(data.end) : null,
        related: data.related,
      })),
    };
  }

  #distanceLy(bodyId: string): number {
    const body = this.get(bodyId);
    return body?.type === 'body' ? (body.data.stellar?.distanceLy ?? 0) : 0;
  }
}

/** Typical distance from the parent: semi-major axis, or the middle of a belt. */
function orbitDistanceKm({ data }: Entry<'body'>): number {
  if (data.orbit) return data.orbit.semiMajorAxisKm;
  if (data.belt) return (data.belt.innerRadiusKm + data.belt.outerRadiusKm) / 2;
  return 0;
}

function computeReferences(entry: AnyEntry): Reference[] {
  const refs: Reference[] = [];
  const data = entry.data as Record<string, unknown>;
  for (const { field } of REFERENCE_FIELDS[entry.type] as ReadonlyArray<{ field: string }>) {
    const value = data[field];
    for (const target of Array.isArray(value) ? value : [value]) {
      if (typeof target === 'string') refs.push({ via: field, target });
    }
  }
  for (const locale of LOCALES) {
    const text = entry.texts[locale];
    if (!text) continue;
    for (const { target } of extractWikilinks(text.markdown)) refs.push({ via: null, target });
  }
  return refs;
}
