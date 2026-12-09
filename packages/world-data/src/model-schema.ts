/**
 * Runtime schema of the world model, and its JSON Schema export for consumers written in other
 * languages (a 3D engine in Godot, Unity…). `model.ts` stays the source of truth for the types:
 * the compile-time check at the bottom fails if this schema and `WorldModel` ever disagree.
 *
 * Kept out of `model.ts` so that explorers importing the model types do not pull in zod.
 */
import { z } from 'zod';
import { LOCALES } from './locales.ts';
import { WORLD_MODEL_VERSION, type WorldModel } from './model.ts';
import { BODY_KINDS, ENTRY_TYPES, LAGRANGE_POINTS, SETTLEMENT_KINDS } from './schemas.ts';

const id = z.string().describe('Entry id (kebab-case, unique across all entry types).');
const locale = z.enum(LOCALES);
const localizedString = z
  .partialRecord(locale, z.string())
  .describe('Text per locale; at least one locale is present.');

const date = z
  .object({
    iso: z.string().describe('`YYYY`, `YYYY-MM` or `YYYY-MM-DD` (Gregorian).'),
    year: z.number().describe('Fractional year, for computations and time sliders.'),
  })
  .meta({ id: 'ModelDate' });

const entry = z
  .object({
    id,
    type: z.enum(ENTRY_TYPES),
    title: localizedString,
    summary: localizedString,
    tags: z.array(z.string()),
    sample: z.boolean().describe('Placeholder content, meant to be replaced.'),
  })
  .meta({ id: 'ModelEntry' });

const orbit = z
  .object({
    semiMajorAxisKm: z.number(),
    eccentricity: z.number(),
    periodDays: z.number(),
    inclinationDeg: z.number(),
    longitudeOfAscendingNodeDeg: z.number(),
    argumentOfPeriapsisDeg: z.number(),
    meanAnomalyDeg: z.number(),
    epochYear: z.number().describe('Fractional year of the epoch of `meanAnomalyDeg`.'),
  })
  .meta({ id: 'ModelOrbit', description: 'Keplerian elements around the parent body.' });

const stellar = z
  .object({
    distanceLy: z.number(),
    rightAscensionDeg: z.number(),
    declinationDeg: z.number(),
  })
  .meta({ id: 'ModelStellar', description: 'Position of a star relative to the Sun.' });

const belt = z
  .object({ innerRadiusKm: z.number(), outerRadiusKm: z.number() })
  .meta({ id: 'ModelBelt', description: 'A ring-shaped region around the parent body.' });

const body = z
  .object({
    id,
    kind: z.enum(BODY_KINDS),
    parent: id.nullable(),
    radiusKm: z.number().nullable().describe('Null for belts only.'),
    orbit: orbit.nullable(),
    stellar: stellar.nullable(),
    belt: belt.nullable().describe('Set for belts only (which have no orbit).'),
  })
  .meta({ id: 'ModelBody' });

const settlement = z
  .object({
    id,
    kind: z.enum(SETTLEMENT_KINDS),
    body: id,
    orbital: z.boolean(),
    lagrange: z
      .enum(LAGRANGE_POINTS)
      .nullable()
      .describe('Lagrange point of the pair (parent of `body`, `body`).'),
    founded: date,
    abandoned: date.nullable(),
    faction: id.nullable(),
    population: z
      .array(z.object({ date, count: z.number() }).meta({ id: 'ModelPopulationPoint' }))
      .describe('Censuses in chronological order; interpolate exponentially in between.'),
  })
  .meta({ id: 'ModelSettlement' });

const probe = z
  .object({
    id,
    origin: id,
    destination: id,
    launched: date,
    cruiseSpeedC: z.number().describe('Cruise speed as a fraction of the speed of light.'),
    distanceLy: z.number().describe('Distance from the Sun to the destination.'),
    arrivalYear: z.number().describe('Fractional year of arrival at cruise speed.'),
    faction: id.nullable(),
  })
  .meta({ id: 'ModelProbe' });

const event = z
  .object({ id, date, end: date.nullable(), related: z.array(id) })
  .meta({ id: 'ModelEvent' });

export const worldModelSchema = z
  .object({
    version: z.literal(WORLD_MODEL_VERSION),
    locales: z.array(locale),
    defaultLocale: locale,
    timeline: z.object({ start: date, end: date }),
    entries: z.array(entry),
    bodies: z.array(body),
    settlements: z.array(settlement),
    probes: z.array(probe),
    events: z.array(event),
  })
  .meta({
    title: 'A Rift Into Another World: world model',
    description:
      'Engine-agnostic snapshot of the bodies, settlements, probes and events of the world. ' +
      '`version` changes on every breaking change.',
  });

/** JSON Schema (draft 2020-12) of the world model. */
export function worldModelJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(worldModelSchema, { target: 'draft-2020-12' }) as Record<string, unknown>;
}

// Compile-time check: the schema and the `WorldModel` interface describe the same type.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const inSync: Same<z.output<typeof worldModelSchema>, WorldModel> = true;
void inSync;
