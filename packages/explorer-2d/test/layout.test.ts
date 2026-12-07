import { fileURLToPath } from 'node:url';
import { loadWorldOrThrow } from '@arift/world-data';
import type { ModelOrbit, ModelProbe, WorldModel } from '@arift/world-data/model';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  isSettlementActive,
  logScale,
  neighborhoodLayout,
  orbitalLongitudeDeg,
  probeState,
  stellarPosition,
  systemLayout,
} from '../src/layout.ts';

const CONTENT_DIR = fileURLToPath(new URL('../../../content', import.meta.url));
let model: WorldModel;
beforeAll(async () => {
  model = (await loadWorldOrThrow(CONTENT_DIR)).toModel();
});

const orbit: ModelOrbit = {
  semiMajorAxisKm: 1,
  eccentricity: 0,
  periodDays: 365.25,
  inclinationDeg: 0,
  longitudeOfAscendingNodeDeg: 0,
  argumentOfPeriapsisDeg: 0,
  meanAnomalyDeg: 90,
  epochYear: 2000,
};

describe('orbitalLongitudeDeg', () => {
  it('advances one full turn per period', () => {
    expect(orbitalLongitudeDeg(orbit, 2000)).toBeCloseTo(90);
    expect(orbitalLongitudeDeg(orbit, 2000.5)).toBeCloseTo(270);
    expect(orbitalLongitudeDeg(orbit, 2501)).toBeCloseTo(90);
  });
});

describe('logScale', () => {
  it('maps a range logarithmically and clamps', () => {
    expect(logScale(10, [1, 100], [0, 1])).toBeCloseTo(0.5);
    expect(logScale(1000, [1, 100], [0, 1])).toBe(1);
  });
});

describe('probeState', () => {
  const probe = {
    launched: { iso: '2200', year: 2200 },
    distanceLy: 4,
    cruiseSpeedC: 0.1,
    arrivalYear: 2240,
  } as ModelProbe;

  it('follows the probe along its journey', () => {
    expect(probeState(probe, 2199).status).toBe('planned');
    expect(probeState(probe, 2220)).toEqual({ status: 'cruising', progress: 0.5, distanceLy: 2 });
    expect(probeState(probe, 2300)).toEqual({ status: 'arrived', progress: 1, distanceLy: 4 });
  });
});

describe('stellarPosition', () => {
  it('projects equatorial coordinates (y axis down)', () => {
    const p = stellarPosition({ distanceLy: 2, rightAscensionDeg: 90, declinationDeg: 60 });
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(-1);
  });
});

describe('systemLayout', () => {
  it('orders satellites by orbit and counts settlements over time', () => {
    const before = systemLayout(model, 'sun', 2030, { extent: 500 });
    const after = systemLayout(model, 'sun', 2100, { extent: 500 });
    const radii = before.satellites.map((n) => n.orbitRadius);
    expect(radii).toEqual([...radii].sort((a, b) => a - b));
    const earth = (l: typeof before) => l.satellites.find((n) => n.body.id === 'earth');
    expect(earth(before)?.settlementCount).toBe(0);
    expect(earth(after)?.settlementCount).toBe(1); // Shackleton Base, on the Moon
    expect(earth(after)?.explorable).toBe(true);
  });

  it('places settlements around the centre body', () => {
    expect(systemLayout(model, 'moon', 2050, { extent: 500 }).settlements).toHaveLength(1);
    expect(systemLayout(model, 'moon', 2040, { extent: 500 }).settlements).toHaveLength(0);
  });
});

describe('isSettlementActive', () => {
  it('respects foundation and abandonment dates', () => {
    const s = model.settlements[0]!;
    expect(isSettlementActive(s, s.founded.year - 1)).toBe(false);
    expect(isSettlementActive({ ...s, abandoned: { iso: '2400', year: 2400 } }, 2401)).toBe(false);
  });
});

describe('neighborhoodLayout', () => {
  it('moves probes towards their destination', () => {
    const at = (year: number) => neighborhoodLayout(model, year, { extent: 500 }).probes[0]!;
    expect(at(2200).state.status).toBe('planned');
    expect(at(2250).state.progress).toBeGreaterThan(0);
    expect(at(2400).position).toEqual(at(2400).target);
  });

  it('round-trips through JSON (the explorer only needs the model)', async () => {
    const json = JSON.parse(JSON.stringify(model)) as WorldModel;
    expect(neighborhoodLayout(json, 2300, { extent: 500 })).toEqual(
      neighborhoodLayout(model, 2300, { extent: 500 }),
    );
  });
});
