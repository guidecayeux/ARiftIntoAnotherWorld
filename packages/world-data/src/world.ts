import { compareFuzzyDates, toDecimalYear, type FuzzyDate } from './dates.ts';
import { DEFAULT_LOCALE, LOCALES, fallbackChain, type Locale } from './locales.ts';
import { extractWikilinks, renderMarkdown } from './markdown.ts';
import {
  WORLD_MODEL_VERSION,
  populationAt,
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
  probes: Entry<'probe'>[];
}

/** A dated step in the history of the world, derived from settlements and probes. */
export type Milestone =
  | { kind: 'founded' | 'abandoned'; date: FuzzyDate; entry: Entry<'settlement'> }
  | { kind: 'launched'; date: FuzzyDate; entry: Entry<'probe'> };
export type MilestoneKind = Milestone['kind'];

/** How many years back a snapshot looks for recent milestones. */
export const RECENT_YEARS = 10;

export interface SnapshotSettlement {
  entry: Entry<'settlement'>;
  /** Mid-year population, null when unknown. */
  population: number | null;
  /** Founded during the snapshot year. */
  isNew: boolean;
}

export interface SnapshotProbe {
  entry: Entry<'probe'>;
  status: 'cruising' | 'arrived';
  /** Fraction of the journey covered at the end of the year, 0..1. */
  progress: number;
  arrivalYear: number;
}

/** The state of the world during one calendar year. */
export interface WorldSnapshot {
  year: number;
  /** Milestones dated within the year. */
  thisYear: Milestone[];
  /** Milestones of the previous `RECENT_YEARS` years, most recent first. */
  recent: Milestone[];
  settlements: SnapshotSettlement[];
  /** Sum of the known populations. */
  population: number;
  probes: SnapshotProbe[];
}

export interface GraphEdge {
  /** Ids of the two entries, sorted (edges are undirected). */
  source: string;
  target: string;
  /** How they are linked: field names, and `link` for wikilinks (either direction). */
  via: string[];
}

export interface WorldGraph {
  nodes: { id: string; type: EntryType }[];
  edges: GraphEdge[];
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

  /** Every entry and the references between them, merged into undirected edges. */
  graph(): WorldGraph {
    const edges = new Map<string, GraphEdge>();
    for (const [from, refs] of this.#references) {
      for (const { via, target } of refs) {
        if (target === from || !this.#entries.has(target)) continue;
        const [a, b] = [from, target].sort() as [string, string];
        const key = `${a}\u0000${b}`;
        const edge = edges.get(key) ?? { source: a, target: b, via: [] };
        const label = via ?? 'link';
        if (!edge.via.includes(label)) edge.via.push(label);
        edges.set(key, edge);
      }
    }
    return {
      nodes: this.list().map(({ id, type }) => ({ id, type })),
      edges: [...edges.values()].sort(
        (x, y) => x.source.localeCompare(y.source) || x.target.localeCompare(y.target),
      ),
    };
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
   * What is located at a body: its settlements, and the probes launched from the body or from
   * one of those settlements. Satellites are not included.
   */
  localEntries(bodyId: string): LocalEntries {
    const settlements = this.settlementsOn(bodyId);
    const places = new Set([bodyId, ...settlements.map((s) => s.id)]);
    const at = (id: string | undefined) => id !== undefined && places.has(id);
    return {
      settlements,
      probes: this.list('probe')
        .filter((p) => at(p.data.origin))
        .sort((a, b) => compareFuzzyDates(a.data.launched, b.data.launched)),
    };
  }

  /** Foundings, abandonments and launches, sorted by date. */
  chronology(): Milestone[] {
    const milestones: Milestone[] = [];
    for (const entry of this.list('settlement')) {
      milestones.push({ kind: 'founded', date: entry.data.founded, entry });
      if (entry.data.abandoned) {
        milestones.push({ kind: 'abandoned', date: entry.data.abandoned, entry });
      }
    }
    for (const entry of this.list('probe')) {
      milestones.push({ kind: 'launched', date: entry.data.launched, entry });
    }
    return milestones.sort((a, b) => compareFuzzyDates(a.date, b.date));
  }

  /**
   * What exists and what happened during calendar year `year`: dates count from the moment they
   * occur (a settlement founded in that year is listed), and an end date during the year ends it.
   */
  snapshot(year: number): WorldSnapshot {
    const start = year;
    const end = year + 1;
    const y = (date: FuzzyDate) => toDecimalYear(date);
    const alive = (from: FuzzyDate | undefined, to: FuzzyDate | undefined) =>
      (from === undefined || y(from) < end) && (to === undefined || y(to) >= end);
    const milestones = this.chronology();
    const model = this.toModel();

    const settlements = this.list('settlement')
      .filter((s) => alive(s.data.founded, s.data.abandoned))
      .sort((a, b) => compareFuzzyDates(a.data.founded, b.data.founded))
      .map((entry): SnapshotSettlement => {
        const modelSettlement = model.settlements.find((m) => m.id === entry.id);
        return {
          entry,
          population: modelSettlement ? populationAt(modelSettlement, year + 0.5) : null,
          isNew: y(entry.data.founded) >= start,
        };
      });

    const probes = this.list('probe')
      .filter((p) => y(p.data.launched) < end)
      .sort((a, b) => compareFuzzyDates(a.data.launched, b.data.launched))
      .map((entry): SnapshotProbe => {
        const probe = model.probes.find((m) => m.id === entry.id);
        const arrivalYear = probe?.arrivalYear ?? end;
        const launched = probe?.launched.year ?? start;
        return {
          entry,
          status: arrivalYear < end ? 'arrived' : 'cruising',
          progress: Math.min(1, (end - launched) / Math.max(arrivalYear - launched, 1e-9)),
          arrivalYear,
        };
      });

    return {
      year,
      thisYear: milestones.filter((m) => y(m.date) >= start && y(m.date) < end),
      recent: milestones
        .filter((m) => y(m.date) >= start - RECENT_YEARS && y(m.date) < start)
        .reverse(),
      settlements,
      population: settlements.reduce((sum, s) => sum + (s.population ?? 0), 0),
      probes,
    };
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
        };
      }),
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
