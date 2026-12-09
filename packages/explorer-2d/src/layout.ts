/**
 * Pure layout computations (no DOM): where things are drawn for a given date.
 * Distances are compressed on a log scale so the whole system stays readable;
 * the model keeps real orbital elements for future accurate (3D) renderers.
 */
import type {
  ModelBelt,
  ModelBody,
  ModelLagrangePoint,
  ModelOrbit,
  ModelProbe,
  ModelSettlement,
  ModelStellar,
  WorldModel,
} from '@arift/world-data/model';

const DAYS_PER_YEAR = 365.25;
const deg = (d: number) => (d * Math.PI) / 180;

export interface Point {
  x: number;
  y: number;
}

/** Schematic angular position (degrees) on a circular approximation of the orbit. */
export function orbitalLongitudeDeg(orbit: ModelOrbit, year: number): number {
  const elapsedDays = (year - orbit.epochYear) * DAYS_PER_YEAR;
  const meanAnomaly = orbit.meanAnomalyDeg + (360 * elapsedDays) / orbit.periodDays;
  const longitude = orbit.longitudeOfAscendingNodeDeg + orbit.argumentOfPeriapsisDeg + meanAnomaly;
  return ((longitude % 360) + 360) % 360;
}

/** Maps `value` from [min, max] to [outMin, outMax] on a log scale. */
export function logScale(
  value: number,
  [min, max]: readonly [number, number],
  [outMin, outMax]: readonly [number, number],
): number {
  if (max <= min) return (outMin + outMax) / 2;
  const t = (Math.log(value) - Math.log(min)) / (Math.log(max) - Math.log(min));
  return outMin + Math.min(1, Math.max(0, t)) * (outMax - outMin);
}

export function polar(radius: number, angleDeg: number): Point {
  // Screen y axis points down: negate to keep counter-clockwise orbits.
  return { x: radius * Math.cos(deg(angleDeg)), y: -radius * Math.sin(deg(angleDeg)) };
}

export function isSettlementActive(settlement: ModelSettlement, year: number): boolean {
  return (
    settlement.founded.year <= year &&
    (settlement.abandoned === null || settlement.abandoned.year > year)
  );
}

export type ProbeStatus = 'planned' | 'cruising' | 'arrived';

export interface ProbeState {
  status: ProbeStatus;
  /** Fraction of the journey covered, 0..1. */
  progress: number;
  /** Distance from the Sun, light-years. */
  distanceLy: number;
}

export function probeState(probe: ModelProbe, year: number): ProbeState {
  if (year < probe.launched.year) return { status: 'planned', progress: 0, distanceLy: 0 };
  if (year >= probe.arrivalYear) {
    return { status: 'arrived', progress: 1, distanceLy: probe.distanceLy };
  }
  const distanceLy = Math.min(probe.distanceLy, (year - probe.launched.year) * probe.cruiseSpeedC);
  return {
    status: 'cruising',
    progress: probe.distanceLy > 0 ? distanceLy / probe.distanceLy : 1,
    distanceLy,
  };
}

/** Top-down projection of a star's position on the celestial equator plane (light-years). */
export function stellarPosition(stellar: ModelStellar): Point {
  const r = stellar.distanceLy * Math.cos(deg(stellar.declinationDeg));
  return polar(r, stellar.rightAscensionDeg);
}

// ---------------------------------------------------------------------------

export interface SystemNode {
  body: ModelBody;
  position: Point;
  /** Drawn radius of the body. */
  radius: number;
  /** Drawn radius of its orbit (0 for the centre). */
  orbitRadius: number;
  /** Active settlements on this body and, recursively, its satellites. */
  settlementCount: number;
  /** True if the body has satellites or settlements to zoom into. */
  explorable: boolean;
}

export interface SettlementNode {
  settlement: ModelSettlement;
  position: Point;
}

export interface BeltNode {
  body: ModelBody & { belt: ModelBelt };
  /** Drawn inner and outer radii of the ring. */
  innerRadius: number;
  outerRadius: number;
}

export interface SystemLayout {
  center: SystemNode;
  satellites: SystemNode[];
  belts: BeltNode[];
  settlements: SettlementNode[];
}

export interface SystemLayoutOptions {
  /** Half-width of the drawing area. */
  extent: number;
}

function descendants(model: WorldModel, bodyId: string): string[] {
  const children = model.bodies.filter((b) => b.parent === bodyId).map((b) => b.id);
  return [bodyId, ...children.flatMap((id) => descendants(model, id))];
}

/**
 * The body whose system view shows a settlement: its own body, except for settlements at a
 * Lagrange point or in a belt, which are drawn around the parent (the primary of the pair).
 */
export function settlementHost(model: WorldModel, settlement: ModelSettlement): string {
  const body = model.bodies.find((b) => b.id === settlement.body);
  if (body?.parent && (settlement.lagrange !== null || body.kind === 'belt')) return body.parent;
  return settlement.body;
}

/** True if a body has satellites or settlements to zoom into (belts never do). */
export function isExplorable(model: WorldModel, bodyId: string): boolean {
  if (model.bodies.find((b) => b.id === bodyId)?.kind === 'belt') return false;
  return (
    model.bodies.some((b) => b.parent === bodyId) ||
    model.settlements.some((s) => settlementHost(model, s) === bodyId)
  );
}

function settlementCount(model: WorldModel, bodyId: string, year: number): number {
  const ids = new Set(descendants(model, bodyId));
  return model.settlements.filter(
    (s) => ids.has(settlementHost(model, s)) && isSettlementActive(s, year),
  ).length;
}

function bodyRadius(radiusKm: number | null, extent: number): number {
  return logScale(radiusKm ?? 5, [5, 100_000], [extent * 0.006, extent * 0.04]);
}

/**
 * Schematic position of a Lagrange point of a satellite drawn at `node`: L4/L5 lead/trail it by
 * 60° on its orbit, L3 is opposite, L1/L2 sit just inside/outside it.
 */
export function lagrangePosition(node: SystemNode, point: ModelLagrangePoint, gap: number): Point {
  const angle = (Math.atan2(-node.position.y, node.position.x) * 180) / Math.PI;
  const r = node.orbitRadius;
  switch (point) {
    case 'L1':
      return polar(r - gap, angle);
    case 'L2':
      return polar(r + gap, angle);
    case 'L3':
      return polar(r, angle + 180);
    case 'L4':
      return polar(r, angle + 60);
    case 'L5':
      return polar(r, angle - 60);
  }
}

/** Stable pseudo-random angle (degrees) for an id, to spread settlements along a belt. */
function angleFor(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 360;
}

/** Layout of a body and what orbits it (planets around the Sun, moons around a planet…). */
export function systemLayout(
  model: WorldModel,
  centerId: string,
  year: number,
  { extent }: SystemLayoutOptions,
): SystemLayout {
  const centerBody = model.bodies.find((b) => b.id === centerId);
  if (!centerBody) throw new Error(`Unknown body "${centerId}"`);

  const centerRadius = extent * 0.08;
  const children = model.bodies
    .filter(
      (b): b is ModelBody & { orbit: ModelOrbit } => b.parent === centerId && b.orbit !== null,
    )
    .sort((a, b) => a.orbit.semiMajorAxisKm - b.orbit.semiMajorAxisKm);
  const beltBodies = model.bodies.filter(
    (b): b is ModelBody & { belt: ModelBelt } => b.parent === centerId && b.belt !== null,
  );
  const distances = [
    ...children.map((b) => b.orbit.semiMajorAxisKm),
    ...beltBodies.flatMap((b) => [b.belt.innerRadiusKm, b.belt.outerRadiusKm]),
  ];
  const range: [number, number] = [Math.min(...distances), Math.max(...distances)];
  const ringRange: [number, number] = [centerRadius + extent * 0.15, extent * 0.9];

  const satellites = children.map((body): SystemNode => {
    const orbitRadius = logScale(body.orbit.semiMajorAxisKm, range, ringRange);
    return {
      body,
      position: polar(orbitRadius, orbitalLongitudeDeg(body.orbit, year)),
      radius: bodyRadius(body.radiusKm, extent),
      orbitRadius,
      settlementCount: settlementCount(model, body.id, year),
      explorable: isExplorable(model, body.id),
    };
  });

  const belts = beltBodies.map((body): BeltNode => ({
    body,
    innerRadius: logScale(body.belt.innerRadiusKm, range, ringRange),
    outerRadius: logScale(body.belt.outerRadiusKm, range, ringRange),
  }));

  const active = model.settlements.filter(
    (s) => settlementHost(model, s) === centerId && isSettlementActive(s, year),
  );
  const local = active.filter((s) => s.body === centerId);
  const settlements = active.flatMap((settlement): SettlementNode[] => {
    if (settlement.body === centerId) {
      const ring = settlement.orbital ? centerRadius + extent * 0.06 : centerRadius * 0.7;
      const i = local.indexOf(settlement);
      return [{ settlement, position: polar(ring, 90 + (360 * i) / local.length) }];
    }
    const belt = belts.find((b) => b.body.id === settlement.body);
    if (belt) {
      const ring = (belt.innerRadius + belt.outerRadius) / 2;
      return [{ settlement, position: polar(ring, angleFor(settlement.id)) }];
    }
    const secondary = satellites.find((n) => n.body.id === settlement.body);
    if (secondary && settlement.lagrange) {
      const gap = Math.max(secondary.radius * 2.5, extent * 0.05);
      return [{ settlement, position: lagrangePosition(secondary, settlement.lagrange, gap) }];
    }
    return [];
  });

  return {
    center: {
      body: centerBody,
      position: { x: 0, y: 0 },
      radius: centerRadius,
      orbitRadius: 0,
      settlementCount: settlementCount(model, centerId, year),
      explorable: false,
    },
    satellites,
    belts,
    settlements,
  };
}

export interface StarNode {
  body: ModelBody;
  position: Point;
}

export interface ProbeNode {
  probe: ModelProbe;
  state: ProbeState;
  position: Point;
  target: Point;
}

export interface NeighborhoodLayout {
  stars: StarNode[];
  probes: ProbeNode[];
  /** Drawing units per light-year. */
  scale: number;
}

/** Stars around the Sun and probes travelling to them, on a linear scale. */
export function neighborhoodLayout(
  model: WorldModel,
  year: number,
  { extent }: SystemLayoutOptions,
): NeighborhoodLayout {
  const stars = model.bodies.filter(
    (b): b is ModelBody & { stellar: ModelStellar } => b.stellar !== null,
  );
  const maxDistance = Math.max(1, ...stars.map((s) => s.stellar.distanceLy));
  const scale = (extent * 0.85) / maxDistance;
  const project = (stellar: ModelStellar) => {
    const p = stellarPosition(stellar);
    return { x: p.x * scale, y: p.y * scale };
  };
  const starNodes = stars.map((body) => ({ body, position: project(body.stellar) }));

  const probes = model.probes.flatMap((probe): ProbeNode[] => {
    const destination = stars.find((s) => s.id === probe.destination);
    if (!destination) return [];
    const target = project(destination.stellar);
    const state = probeState(probe, year);
    return [
      {
        probe,
        state,
        target,
        position: { x: target.x * state.progress, y: target.y * state.progress },
      },
    ];
  });

  return { stars: starNodes, probes, scale };
}
