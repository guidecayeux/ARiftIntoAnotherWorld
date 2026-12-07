import {
  BODY_KINDS,
  compareFuzzyDates,
  formatFuzzyDate,
  type AnyEntry,
  type BodyKind,
  type Entry,
  type EntryType,
  type FuzzyDate,
  type Locale,
  type World,
} from '@arift/world-data';

/** A body and, recursively, what orbits it (closest first). */
export interface BodyNode {
  entry: Entry<'body'>;
  children: BodyNode[];
}

export interface BodyGroup {
  kind: BodyKind;
  nodes: BodyNode[];
}

/** A star and its satellites, grouped by kind (planets, dwarf planets…). */
export interface StarSystem {
  star: Entry<'body'>;
  groups: BodyGroup[];
}

function bodyNode(world: World, entry: Entry<'body'>): BodyNode {
  return { entry, children: world.satellites(entry.id).map((child) => bodyNode(world, child)) };
}

/** Every star system, the Sun's first, then by distance from the Sun. */
export function starSystems(world: World): StarSystem[] {
  return world
    .list('body')
    .filter((b) => b.data.parent === undefined)
    .sort((a, b) => (a.data.stellar?.distanceLy ?? 0) - (b.data.stellar?.distanceLy ?? 0))
    .map((star) => {
      const nodes = world.satellites(star.id).map((child) => bodyNode(world, child));
      return {
        star,
        groups: BODY_KINDS.map((kind) => ({
          kind,
          nodes: nodes.filter((n) => n.entry.data.kind === kind),
        })).filter((g) => g.nodes.length > 0),
      };
    });
}

/** Body ids in reading order: star, then its satellites depth-first by distance. */
export function bodyOrder(world: World): string[] {
  const walk = (node: BodyNode): string[] => [node.entry.id, ...node.children.flatMap(walk)];
  return starSystems(world).flatMap(({ star, groups }) => [
    star.id,
    ...groups.flatMap((g) => g.nodes.flatMap(walk)),
  ]);
}

export interface SettlementGroup {
  body: Entry<'body'>;
  settlements: Entry<'settlement'>[];
}

/** Settlements grouped by the body they are on, bodies in reading order. */
export function settlementsByBody(world: World): SettlementGroup[] {
  return bodyOrder(world)
    .map((id) => ({
      body: world.require(id) as Entry<'body'>,
      settlements: world.settlementsOn(id),
    }))
    .filter((g) => g.settlements.length > 0);
}

export interface ListedEntry {
  entry: AnyEntry;
  /** Short line shown next to the title (usually a date). */
  meta?: string;
}

/** Flat listing of a type that has no tree: dated types chronologically, others by title. */
export function flatListing(world: World, type: EntryType, locale: Locale): ListedEntry[] {
  const fmt = (date: FuzzyDate | undefined) => (date ? formatFuzzyDate(date, locale) : undefined);
  const range = (start?: FuzzyDate, end?: FuzzyDate) =>
    start || end ? `${fmt(start) ?? '?'} – ${fmt(end) ?? ''}`.trim() : undefined;
  const byTitle = (entries: AnyEntry[]) => {
    const collator = new Intl.Collator(locale);
    return [...entries].sort((a, b) =>
      collator.compare(world.title(a.id, locale), world.title(b.id, locale)),
    );
  };
  const byDate = <T extends AnyEntry>(entries: T[], date: (e: T) => FuzzyDate) =>
    [...entries].sort((a, b) => compareFuzzyDates(date(a), date(b)));

  switch (type) {
    case 'event':
      return world.chronology().map((entry) => ({ entry, meta: fmt(entry.data.date) }));
    case 'probe':
      return byDate(world.list('probe'), (p) => p.data.launched).map((entry) => ({
        entry,
        meta: fmt(entry.data.launched),
      }));
    default:
      return byTitle(world.list().filter((e) => e.type === type)).map((entry) => {
        switch (entry.type) {
          case 'character':
            return { entry, meta: range(entry.data.born, entry.data.died) };
          case 'faction':
            return { entry, meta: range(entry.data.founded, entry.data.dissolved) };
          case 'technology':
            return { entry, meta: fmt(entry.data.introduced) };
          default:
            return { entry };
        }
      });
  }
}
