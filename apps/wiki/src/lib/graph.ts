import type { EntryType, WorldGraph } from '@arift/world-data';
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from 'd3-force';

/**
 * Colour and shape per entry type. Seven hues cannot all be told apart by colour alone, so
 * every type also has its own shape, and every node carries its title.
 * Colours: the dark-surface steps of the validated categorical palette.
 */
export const TYPE_STYLE: Record<EntryType, { color: string; shape: Shape }> = {
  body: { color: '#338ced', shape: 'circle' },
  settlement: { color: '#00a888', shape: 'diamond' },
  probe: { color: '#e76624', shape: 'triangle' },
  faction: { color: '#9887ef', shape: 'square' },
  character: { color: '#e24d8b', shape: 'hexagon' },
  technology: { color: '#d28e05', shape: 'star' },
  event: { color: '#eb6263', shape: 'cross' },
};

export type Shape = 'circle' | 'diamond' | 'triangle' | 'square' | 'hexagon' | 'star' | 'cross';

/** SVG path of a shape of radius `r` centred on the origin. */
export function shapePath(shape: Shape, r: number): string {
  const polygon = (points: number, offsetDeg: number, radii: number[] = [r]) =>
    'M' +
    Array.from({ length: points }, (_, i) => {
      const a = ((offsetDeg + (360 * i) / points) * Math.PI) / 180;
      const radius = radii[i % radii.length]!;
      return `${(radius * Math.cos(a)).toFixed(2)},${(radius * Math.sin(a)).toFixed(2)}`;
    }).join('L') +
    'Z';
  switch (shape) {
    case 'circle':
      return `M${r},0A${r},${r} 0 1,1 ${-r},0A${r},${r} 0 1,1 ${r},0Z`;
    case 'diamond':
      return polygon(4, 0, [r * 1.2]);
    case 'triangle':
      return polygon(3, -90, [r * 1.25]);
    case 'square':
      return polygon(4, 45, [r * 1.25]);
    case 'hexagon':
      return polygon(6, 0, [r * 1.1]);
    case 'star':
      return polygon(10, -90, [r * 1.35, r * 0.6]);
    case 'cross': {
      const a = r * 0.4;
      const b = r * 1.1;
      return `M${-a},${-b}H${a}V${-a}H${b}V${a}H${a}V${b}H${-a}V${a}H${-b}V${-a}H${-a}Z`;
    }
  }
}

export interface PlacedNode {
  id: string;
  type: EntryType;
  x: number;
  y: number;
  /** Drawn radius, growing with the number of links. */
  r: number;
  degree: number;
}

export interface GraphLayout {
  nodes: PlacedNode[];
  edges: { source: string; target: string; via: string[] }[];
  /** Bounding box `[minX, minY, width, height]` with a margin. */
  viewBox: [number, number, number, number];
}

/**
 * Force-directed layout, computed once at build time. d3-force seeds its nodes on a fixed
 * spiral and uses its own deterministic random source, so builds are reproducible.
 */
export function layoutGraph(graph: WorldGraph): GraphLayout {
  const degree = new Map<string, number>();
  for (const { source, target } of graph.edges) {
    degree.set(source, (degree.get(source) ?? 0) + 1);
    degree.set(target, (degree.get(target) ?? 0) + 1);
  }
  type SimNode = SimulationNodeDatum & { id: string; type: EntryType; r: number };
  const nodes: SimNode[] = graph.nodes.map((n) => ({
    ...n,
    r: 5 + Math.sqrt(degree.get(n.id) ?? 0) * 2.5,
  }));
  const links = graph.edges.map((e) => ({ source: e.source, target: e.target }));

  forceSimulation(nodes)
    .force(
      'link',
      forceLink<SimNode, (typeof links)[number]>(links)
        .id((n) => n.id)
        .distance(60),
    )
    .force('charge', forceManyBody().strength(-220))
    .force('x', forceX(0).strength(0.05))
    .force('y', forceY(0).strength(0.05))
    .force(
      'collide',
      forceCollide<SimNode>((n) => n.r + 14),
    )
    .stop()
    .tick(400);

  const placed = nodes.map((n) => ({
    id: n.id,
    type: n.type,
    x: Math.round(n.x ?? 0),
    y: Math.round(n.y ?? 0),
    r: n.r,
    degree: degree.get(n.id) ?? 0,
  }));
  const margin = 80;
  const xs = placed.map((n) => n.x);
  const ys = placed.map((n) => n.y);
  const minX = Math.min(...xs) - margin;
  const minY = Math.min(...ys) - margin;
  return {
    nodes: placed,
    edges: graph.edges,
    viewBox: [minX, minY, Math.max(...xs) + margin - minX, Math.max(...ys) + margin - minY],
  };
}
