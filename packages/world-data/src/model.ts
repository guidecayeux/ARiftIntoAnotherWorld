/**
 * The world model: a JSON snapshot of everything spatial and temporal in the
 * content (bodies, orbits, settlements, probes, events), plus localized titles.
 *
 * This is the contract between the content and any explorer (the 2D SVG
 * explorer today, a 3D engine tomorrow). It must stay engine-agnostic and
 * serializable. Bump WORLD_MODEL_VERSION on any breaking change.
 */
import type { Locale } from './locales.ts';
import type { EntryType } from './schemas.ts';

export type { Locale, EntryType };

/**
 * History:
 * - 2: bodies gain `belt` and `radiusKm` becomes nullable (belts have none); settlements gain
 *   `lagrange` and `population`.
 */
export const WORLD_MODEL_VERSION = 2;

/** Text per locale; at least one locale is present. */
export type LocalizedString = Partial<Record<Locale, string>>;

export interface ModelDate {
  /** `YYYY`, `YYYY-MM` or `YYYY-MM-DD` (Gregorian). */
  iso: string;
  /** Fractional year, for computations and time sliders. */
  year: number;
}

export interface ModelEntry {
  id: string;
  type: EntryType;
  title: LocalizedString;
  summary: LocalizedString;
  tags: string[];
  sample: boolean;
}

export interface ModelOrbit {
  semiMajorAxisKm: number;
  eccentricity: number;
  periodDays: number;
  inclinationDeg: number;
  longitudeOfAscendingNodeDeg: number;
  argumentOfPeriapsisDeg: number;
  meanAnomalyDeg: number;
  /** Fractional year of the epoch at which `meanAnomalyDeg` is given. */
  epochYear: number;
}

export interface ModelStellar {
  distanceLy: number;
  rightAscensionDeg: number;
  declinationDeg: number;
}

/** A ring-shaped region around the parent body. */
export interface ModelBelt {
  innerRadiusKm: number;
  outerRadiusKm: number;
}

export interface ModelBody {
  id: string;
  kind: 'star' | 'planet' | 'dwarf-planet' | 'moon' | 'asteroid' | 'comet' | 'belt';
  parent: string | null;
  /** Null for belts only. */
  radiusKm: number | null;
  orbit: ModelOrbit | null;
  stellar: ModelStellar | null;
  /** Set for belts only (which have no orbit). */
  belt: ModelBelt | null;
}

export type ModelLagrangePoint = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';

export interface ModelPopulationPoint {
  date: ModelDate;
  count: number;
}

export interface ModelSettlement {
  id: string;
  kind: 'city' | 'colony' | 'base' | 'outpost' | 'station' | 'habitat';
  body: string;
  orbital: boolean;
  /** Lagrange point of the pair (parent of `body`, `body`), or null. */
  lagrange: ModelLagrangePoint | null;
  founded: ModelDate;
  abandoned: ModelDate | null;
  faction: string | null;
  /** Censuses in chronological order (possibly empty). See `populationAt`. */
  population: ModelPopulationPoint[];
}

export interface ModelProbe {
  id: string;
  origin: string;
  destination: string;
  launched: ModelDate;
  cruiseSpeedC: number;
  /** Distance from the Sun to the destination, in light-years. */
  distanceLy: number;
  /** Fractional year of arrival at cruise speed. */
  arrivalYear: number;
  faction: string | null;
}

export interface ModelEvent {
  id: string;
  date: ModelDate;
  end: ModelDate | null;
  related: string[];
}

export interface WorldModel {
  version: typeof WORLD_MODEL_VERSION;
  locales: Locale[];
  defaultLocale: Locale;
  timeline: { start: ModelDate; end: ModelDate };
  entries: ModelEntry[];
  bodies: ModelBody[];
  settlements: ModelSettlement[];
  probes: ModelProbe[];
  events: ModelEvent[];
}

/**
 * Population of a settlement at a fractional year: 0 outside its lifetime, null when unknown
 * (no census yet), the last census after the last one, and in between an exponential
 * interpolation (linear when either census is zero), which matches how populations grow.
 */
export function populationAt(
  settlement: Pick<ModelSettlement, 'founded' | 'abandoned' | 'population'>,
  year: number,
): number | null {
  const { founded, abandoned, population } = settlement;
  if (year < founded.year || (abandoned && year >= abandoned.year)) return 0;
  const after = population.findIndex((p) => p.date.year > year);
  if (after === 0) return null;
  const before = population[(after === -1 ? population.length : after) - 1];
  if (!before) return null;
  const next = after === -1 ? undefined : population[after];
  if (!next) return before.count;
  const t = (year - before.date.year) / (next.date.year - before.date.year);
  const value =
    before.count > 0 && next.count > 0
      ? before.count * (next.count / before.count) ** t
      : before.count + (next.count - before.count) * t;
  return Math.round(value);
}
