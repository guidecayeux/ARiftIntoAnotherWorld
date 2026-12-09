import { z } from 'zod';
import { parseFuzzyDate } from './dates.ts';

export const ENTRY_TYPES = [
  'body',
  'settlement',
  'probe',
  'faction',
  'character',
  'technology',
  'event',
] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

/** Folder under `content/` holding each entry type. */
export const ENTRY_FOLDERS: Record<EntryType, string> = {
  body: 'bodies',
  settlement: 'settlements',
  probe: 'probes',
  faction: 'factions',
  character: 'characters',
  technology: 'technologies',
  event: 'events',
};

export const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const idSchema = z
  .string()
  .regex(ID_PATTERN, 'ids are kebab-case: lowercase letters, digits and hyphens');

export const fuzzyDateSchema = z.union([z.string(), z.number().int()]).transform((value, ctx) => {
  const date = parseFuzzyDate(value);
  if (!date) {
    ctx.addIssue({
      code: 'custom',
      message: `invalid date "${value}" (expected YYYY, YYYY-MM or YYYY-MM-DD)`,
    });
    return z.NEVER;
  }
  return date;
});

const common = {
  tags: z.array(z.string()).default([]),
  /** Placeholder content generated at project init, meant to be replaced. */
  sample: z.boolean().default(false),
};

export const BODY_KINDS = [
  'star',
  'planet',
  'dwarf-planet',
  'moon',
  'asteroid',
  'comet',
  'belt',
] as const;
export type BodyKind = (typeof BODY_KINDS)[number];

/** Keplerian orbital elements around the parent body. */
export const orbitSchema = z.strictObject({
  semiMajorAxisKm: z.number().positive(),
  eccentricity: z.number().min(0).lt(1),
  periodDays: z.number().positive(),
  inclinationDeg: z.number().default(0),
  longitudeOfAscendingNodeDeg: z.number().default(0),
  argumentOfPeriapsisDeg: z.number().default(0),
  /** Mean anomaly at `epoch` (defaults to J2000, 2000-01-01). */
  meanAnomalyDeg: z.number().default(0),
  epoch: fuzzyDateSchema.optional(),
});

/** Position of a star relative to the Sun (equatorial coordinates). */
export const stellarSchema = z.strictObject({
  distanceLy: z.number().min(0),
  rightAscensionDeg: z.number().min(0).lt(360),
  declinationDeg: z.number().min(-90).max(90),
});

/** A ring-shaped region around the parent body (asteroid belt, Kuiper belt…). */
export const beltSchema = z
  .strictObject({
    innerRadiusKm: z.number().positive(),
    outerRadiusKm: z.number().positive(),
  })
  .refine((b) => b.outerRadiusKm > b.innerRadiusKm, {
    message: 'outerRadiusKm must be greater than innerRadiusKm',
  });

export const bodySchema = z
  .strictObject({
    ...common,
    kind: z.enum(BODY_KINDS),
    parent: idSchema.optional(),
    /** Required, except for belts. */
    radiusKm: z.number().positive().optional(),
    orbit: orbitSchema.optional(),
    stellar: stellarSchema.optional(),
    /** Required for belts, and only for them. */
    belt: beltSchema.optional(),
  })
  .superRefine((body, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (body.kind === 'belt') {
      if (!body.belt) issue('belt', 'a belt needs `belt` radii');
      if (!body.parent) issue('parent', 'a belt needs a parent');
      if (body.orbit) issue('orbit', 'a belt has no orbit (use `belt` radii)');
      if (body.radiusKm !== undefined) issue('radiusKm', 'a belt has no radius (use `belt` radii)');
      return;
    }
    if (body.belt) issue('belt', 'only belts have `belt` radii');
    if (body.radiusKm === undefined) issue('radiusKm', 'required');
    if (body.parent && !body.orbit) {
      ctx.addIssue({
        code: 'custom',
        path: ['orbit'],
        message: 'a body with a parent needs an orbit',
      });
    }
    if (!body.parent && (body.kind !== 'star' || !body.stellar)) {
      ctx.addIssue({
        code: 'custom',
        path: ['parent'],
        message: 'only stars with `stellar` coordinates may have no parent',
      });
    }
  });

export const SETTLEMENT_KINDS = [
  'city',
  'colony',
  'base',
  'outpost',
  'station',
  'habitat',
] as const;

/** A population census: how many people lived in a settlement at a date. */
export const populationPointSchema = z.strictObject({
  date: fuzzyDateSchema,
  count: z.number().int().min(0),
});

export const LAGRANGE_POINTS = ['L1', 'L2', 'L3', 'L4', 'L5'] as const;
export type LagrangePoint = (typeof LAGRANGE_POINTS)[number];

export const settlementSchema = z.strictObject({
  ...common,
  kind: z.enum(SETTLEMENT_KINDS),
  /** The body it stands on or orbits; for a belt, somewhere in the belt. */
  body: idSchema,
  /** True for stations/habitats orbiting the body rather than on its surface. */
  orbital: z.boolean().default(false),
  /**
   * Lagrange point of the pair formed by `body` and its parent (`body: moon, lagrange: L5` is
   * the Earth–Moon L5). Excludes `orbital`.
   */
  lagrange: z.enum(LAGRANGE_POINTS).optional(),
  founded: fuzzyDateSchema,
  abandoned: fuzzyDateSchema.optional(),
  faction: idSchema.optional(),
  /** Censuses in chronological order; values in between are interpolated. */
  population: z.array(populationPointSchema).default([]),
});

export const probeSchema = z.strictObject({
  ...common,
  launched: fuzzyDateSchema,
  origin: idSchema,
  destination: idSchema,
  /** Average cruise speed as a fraction of the speed of light. */
  cruiseSpeedC: z.number().gt(0).lt(1),
  faction: idSchema.optional(),
});

export const factionSchema = z.strictObject({
  ...common,
  founded: fuzzyDateSchema.optional(),
  dissolved: fuzzyDateSchema.optional(),
  headquarters: idSchema.optional(),
});

export const characterSchema = z.strictObject({
  ...common,
  born: fuzzyDateSchema.optional(),
  died: fuzzyDateSchema.optional(),
  birthplace: idSchema.optional(),
  faction: idSchema.optional(),
});

export const technologySchema = z.strictObject({
  ...common,
  introduced: fuzzyDateSchema.optional(),
});

export const eventSchema = z.strictObject({
  ...common,
  date: fuzzyDateSchema,
  end: fuzzyDateSchema.optional(),
  related: z.array(idSchema).default([]),
});

export const ENTRY_SCHEMAS = {
  body: bodySchema,
  settlement: settlementSchema,
  probe: probeSchema,
  faction: factionSchema,
  character: characterSchema,
  technology: technologySchema,
  event: eventSchema,
} as const satisfies Record<EntryType, z.ZodType>;

export type EntryDataMap = { [T in EntryType]: z.output<(typeof ENTRY_SCHEMAS)[T]> };
export type BodyData = EntryDataMap['body'];
export type SettlementData = EntryDataMap['settlement'];
export type ProbeData = EntryDataMap['probe'];
export type FactionData = EntryDataMap['faction'];
export type CharacterData = EntryDataMap['character'];
export type TechnologyData = EntryDataMap['technology'];
export type EventData = EntryDataMap['event'];

/** Which fields of each entry type reference other entries, and which types they may point to. */
export const REFERENCE_FIELDS: {
  [T in EntryType]: ReadonlyArray<{
    field: keyof EntryDataMap[T] & string;
    allowed: readonly EntryType[];
  }>;
} = {
  body: [{ field: 'parent', allowed: ['body'] }],
  settlement: [
    { field: 'body', allowed: ['body'] },
    { field: 'faction', allowed: ['faction'] },
  ],
  probe: [
    { field: 'origin', allowed: ['body', 'settlement'] },
    { field: 'destination', allowed: ['body'] },
    { field: 'faction', allowed: ['faction'] },
  ],
  faction: [{ field: 'headquarters', allowed: ['body', 'settlement'] }],
  character: [
    { field: 'birthplace', allowed: ['body', 'settlement'] },
    { field: 'faction', allowed: ['faction'] },
  ],
  technology: [],
  event: [{ field: 'related', allowed: ENTRY_TYPES }],
};

/** Front matter of a localized text file (`fr.md`, `en.md`). */
export const localizedFrontmatterSchema = z.strictObject({
  title: z.string().min(1),
  summary: z.string().min(1).optional(),
});

/** Global settings in `content/world.yaml`. */
export const worldSettingsSchema = z.strictObject({
  timeline: z.strictObject({
    start: fuzzyDateSchema,
    end: fuzzyDateSchema,
  }),
});
export type WorldSettings = z.output<typeof worldSettingsSchema>;
