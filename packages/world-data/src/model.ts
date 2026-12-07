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

export const WORLD_MODEL_VERSION = 1;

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

export interface ModelBody {
  id: string;
  kind: 'star' | 'planet' | 'dwarf-planet' | 'moon' | 'asteroid' | 'comet';
  parent: string | null;
  radiusKm: number;
  orbit: ModelOrbit | null;
  stellar: ModelStellar | null;
}

export interface ModelSettlement {
  id: string;
  kind: 'city' | 'colony' | 'base' | 'outpost' | 'station' | 'habitat';
  body: string;
  orbital: boolean;
  founded: ModelDate;
  abandoned: ModelDate | null;
  faction: string | null;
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
