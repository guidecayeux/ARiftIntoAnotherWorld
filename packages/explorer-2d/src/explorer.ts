/**
 * DOM/SVG explorer. Reads only the world model JSON, so it can be swapped for
 * (or coexist with) a 3D explorer consuming the same model.
 */
import {
  populationAt,
  type Locale,
  type LocalizedString,
  type ModelDate,
  type ModelEntry,
  type WorldModel,
} from '@arift/world-data/model';
import {
  isExplorable,
  neighborhoodLayout,
  systemLayout,
  type BeltNode,
  type ProbeStatus,
  type SystemNode,
} from './layout.ts';

export type ExplorerView = { kind: 'system'; center: string } | { kind: 'neighborhood' };

export interface ExplorerStrings {
  solarSystem: string;
  neighborhood: string;
  year: string;
  openEntry: string;
  explore: string;
  close: string;
  activeSettlements: string;
  founded: string;
  population: string;
  lagrange: string;
  launched: string;
  arrival: string;
  lightYears: string;
  lastEvent: string;
  probeStatus: Record<ProbeStatus, string>;
}

export const DEFAULT_STRINGS: ExplorerStrings = {
  solarSystem: 'Solar System',
  neighborhood: 'Stellar neighbourhood',
  year: 'Year',
  openEntry: 'Open entry',
  explore: 'Explore',
  close: 'Close',
  activeSettlements: 'Active settlements',
  founded: 'Founded',
  population: 'Population',
  lagrange: 'Lagrange point',
  launched: 'Launched',
  arrival: 'Arrival',
  lightYears: 'ly',
  lastEvent: 'Latest event:',
  probeStatus: { planned: 'Not launched yet', cruising: 'En route', arrived: 'Arrived' },
};

export interface ExplorerOptions {
  locale: Locale;
  strings?: Partial<ExplorerStrings>;
  /** URL of an entry's wiki page; when omitted, no link is shown. */
  entryHref?: (id: string) => string;
  initialYear?: number;
  initialView?: ExplorerView;
  onViewChange?: (view: ExplorerView) => void;
  onYearChange?: (year: number) => void;
}

export interface Explorer {
  readonly view: ExplorerView;
  readonly year: number;
  setView(view: ExplorerView): void;
  setYear(year: number): void;
  select(id: string | null): void;
  destroy(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const EXTENT = 500;

type Attrs = Record<string, string | number>;

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  return element;
}

function html<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function localize(value: LocalizedString, locale: Locale, fallback = ''): string {
  return value[locale] ?? Object.values(value).find((v) => v !== undefined) ?? fallback;
}

export function createExplorer(
  container: HTMLElement,
  model: WorldModel,
  options: ExplorerOptions,
): Explorer {
  const { locale } = options;
  const strings: ExplorerStrings = { ...DEFAULT_STRINGS, ...options.strings };
  const entries = new Map<string, ModelEntry>(model.entries.map((e) => [e.id, e]));
  const title = (id: string) => localize(entries.get(id)?.title ?? {}, locale, id);
  const rootStar =
    model.bodies.find((b) => b.parent === null && b.stellar?.distanceLy === 0) ?? model.bodies[0];
  const yearFormat = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
    useGrouping: false,
  });
  const numberFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });

  let view: ExplorerView = options.initialView ?? { kind: 'system', center: rootStar?.id ?? '' };
  let year = clampYear(options.initialYear ?? model.timeline.start.year);
  let selected: string | null = null;

  function clampYear(value: number): number {
    return Math.min(model.timeline.end.year, Math.max(model.timeline.start.year, value));
  }

  // --- Skeleton -----------------------------------------------------------
  const root = html('div', 'arift-explorer');
  const toolbar = html('nav', 'arift-explorer__toolbar');
  const stage = html('div', 'arift-explorer__stage');
  const canvas = svg('svg', {
    viewBox: `${-EXTENT} ${-EXTENT} ${EXTENT * 2} ${EXTENT * 2}`,
    class: 'arift-explorer__svg',
    role: 'group',
  });
  const panel = html('aside', 'arift-explorer__panel');
  const timeline = html('div', 'arift-explorer__timeline');
  const sliderLabel = html('label', 'arift-explorer__year');
  const slider = html('input');
  Object.assign(slider, {
    type: 'range',
    min: String(model.timeline.start.year),
    max: String(model.timeline.end.year),
    step: String(1 / 12),
  });
  const yearOutput = html('output');
  const lastEvent = html('p', 'arift-explorer__event');
  sliderLabel.append(html('span', undefined, strings.year), slider, yearOutput);
  timeline.append(sliderLabel, lastEvent);
  stage.append(canvas, panel);
  root.append(toolbar, stage, timeline);
  container.replaceChildren(root);

  slider.addEventListener('input', () => api.setYear(Number(slider.value)));

  // --- Rendering ----------------------------------------------------------
  function button(label: string, onClick: () => void, className = 'arift-explorer__button') {
    const b = html('button', className, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function renderToolbar() {
    const crumbs: string[] = [];
    if (view.kind === 'system') {
      for (let id: string | null = view.center; id;) {
        crumbs.unshift(id);
        id = model.bodies.find((b) => b.id === id)?.parent ?? null;
      }
    }
    const items = crumbs.map((id, i) => {
      const label = id === rootStar?.id ? strings.solarSystem : title(id);
      const isCurrent = i === crumbs.length - 1;
      const b = button(label, () => api.setView({ kind: 'system', center: id }));
      if (isCurrent) b.setAttribute('aria-current', 'page');
      return b;
    });
    const neighborhood = button(strings.neighborhood, () => api.setView({ kind: 'neighborhood' }));
    if (view.kind === 'neighborhood') neighborhood.setAttribute('aria-current', 'page');
    toolbar.replaceChildren(
      ...(items.length
        ? items
        : [
            button(
              strings.solarSystem,
              () => rootStar && api.setView({ kind: 'system', center: rootStar.id }),
            ),
          ]),
      html('span', 'arift-explorer__spacer'),
      neighborhood,
    );
  }

  function selectable(group: SVGGElement, id: string) {
    group.classList.add('arift-explorer__selectable');
    if (id === selected) group.classList.add('is-selected');
    group.setAttribute('tabindex', '0');
    group.setAttribute('role', 'button');
    group.setAttribute('aria-label', title(id));
    group.addEventListener('click', (event) => {
      event.stopPropagation();
      api.select(id);
    });
    group.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        api.select(id);
      }
    });
    return group;
  }

  function label(text: string, x: number, y: number, className = 'arift-explorer__label') {
    const t = svg('text', { x, y, class: className, 'text-anchor': 'middle' });
    t.textContent = text;
    return t;
  }

  function bodyNode(node: SystemNode, isCenter: boolean): SVGGElement {
    const { x, y } = node.position;
    const g = svg('g', { class: `arift-explorer__body arift-explorer__body--${node.body.kind}` });
    g.append(svg('circle', { cx: x, cy: y, r: node.radius }));
    if (!isCenter) g.append(label(title(node.body.id), x, y + node.radius + 26));
    if (!isCenter && node.settlementCount > 0) {
      const bx = x + node.radius * 0.8;
      const by = y - node.radius * 0.8;
      const badge = svg('g', { class: 'arift-explorer__badge' });
      badge.append(
        svg('circle', { cx: bx, cy: by, r: 9 }),
        label(String(node.settlementCount), bx, by + 4),
      );
      g.append(badge);
    }
    return selectable(g, node.body.id);
  }

  function beltNode({ body, innerRadius, outerRadius }: BeltNode): SVGGElement {
    const g = svg('g', { class: 'arift-explorer__belt' });
    // Ring drawn as two concentric circles filled with the even-odd rule.
    const circle = (r: number) => `M${r},0A${r},${r} 0 1,0 ${-r},0A${r},${r} 0 1,0 ${r},0Z`;
    g.append(
      svg('path', { d: circle(outerRadius) + circle(innerRadius), 'fill-rule': 'evenodd' }),
      label(title(body.id), 0, -outerRadius - 8, 'arift-explorer__belt-label'),
    );
    return selectable(g, body.id);
  }

  function renderSystem(centerId: string) {
    const layout = systemLayout(model, centerId, year, { extent: EXTENT });
    const orbits = svg('g', { class: 'arift-explorer__orbits' });
    for (const node of layout.satellites) {
      orbits.append(svg('circle', { cx: 0, cy: 0, r: node.orbitRadius }));
    }
    const settlements = svg('g', { class: 'arift-explorer__settlements' });
    for (const { settlement, position } of layout.settlements) {
      const g = svg('g', { class: 'arift-explorer__settlement' });
      // Marker size grows with the log of the population (7 when unknown).
      const population = populationAt(settlement, year);
      const s = population === null ? 7 : Math.min(14, 5 + Math.log10(population + 1) * 1.4);
      g.append(
        svg('rect', {
          x: position.x - s,
          y: position.y - s,
          width: s * 2,
          height: s * 2,
          transform: `rotate(45 ${position.x} ${position.y})`,
        }),
        label(title(settlement.id), position.x, position.y + 32),
      );
      settlements.append(selectable(g, settlement.id));
    }
    canvas.replaceChildren(
      ...layout.belts.map(beltNode),
      orbits,
      bodyNode(layout.center, true),
      ...layout.satellites.map((n) => bodyNode(n, false)),
      settlements,
    );
    canvas.setAttribute('aria-label', title(centerId));
  }

  function renderNeighborhood() {
    const layout = neighborhoodLayout(model, year, { extent: EXTENT });
    const grid = svg('g', { class: 'arift-explorer__grid' });
    const maxLy = Math.floor(EXTENT / layout.scale);
    for (let ly = 1; ly <= maxLy; ly++) {
      grid.append(svg('circle', { cx: 0, cy: 0, r: ly * layout.scale }));
      grid.append(
        label(
          `${ly} ${strings.lightYears}`,
          0,
          -ly * layout.scale - 4,
          'arift-explorer__grid-label',
        ),
      );
    }
    const probes = svg('g', { class: 'arift-explorer__probes' });
    for (const node of layout.probes) {
      if (node.state.status === 'planned') continue;
      const g = svg('g', { class: `arift-explorer__probe is-${node.state.status}` });
      g.append(
        svg('line', {
          x1: 0,
          y1: 0,
          x2: node.target.x,
          y2: node.target.y,
          class: 'arift-explorer__trajectory',
        }),
        svg('circle', { cx: node.position.x, cy: node.position.y, r: 6 }),
        label(title(node.probe.id), node.position.x, node.position.y - 16),
      );
      probes.append(selectable(g, node.probe.id));
    }
    const stars = layout.stars.map(({ body, position }) => {
      const g = svg('g', { class: 'arift-explorer__body arift-explorer__body--star' });
      g.append(
        svg('circle', { cx: position.x, cy: position.y, r: body.id === rootStar?.id ? 14 : 10 }),
        label(title(body.id), position.x, position.y + 38),
      );
      return selectable(g, body.id);
    });
    canvas.replaceChildren(grid, probes, ...stars);
    canvas.setAttribute('aria-label', strings.neighborhood);
  }

  function fact(name: string, value: string) {
    const row = html('div', 'arift-explorer__fact');
    row.append(html('dt', undefined, name), html('dd', undefined, value));
    return row;
  }

  function renderPanel() {
    panel.hidden = selected === null;
    if (selected === null) return panel.replaceChildren();
    const id = selected;
    const entry = entries.get(id);
    const facts = html('dl', 'arift-explorer__facts');
    const body = model.bodies.find((b) => b.id === id);
    const settlement = model.settlements.find((s) => s.id === id);
    const probe = model.probes.find((p) => p.id === id);
    if (body && view.kind === 'system') {
      const count = systemLayout(model, body.id, year, { extent: EXTENT }).center.settlementCount;
      facts.append(fact(strings.activeSettlements, String(count)));
    }
    if (settlement) {
      facts.append(fact(strings.founded, settlement.founded.iso));
      if (settlement.lagrange) {
        const secondary = model.bodies.find((b) => b.id === settlement.body);
        const pair = secondary?.parent ? `${title(secondary.parent)}–${title(secondary.id)}` : '';
        facts.append(fact(strings.lagrange, `${settlement.lagrange} ${pair}`.trim()));
      }
      const population = populationAt(settlement, year);
      if (population !== null) {
        facts.append(fact(strings.population, numberFormat.format(population)));
      }
    }
    if (probe) {
      const state = neighborhoodLayout(model, year, { extent: EXTENT }).probes.find(
        (p) => p.probe.id === id,
      )?.state;
      facts.append(
        fact(strings.launched, probe.launched.iso),
        fact(strings.arrival, yearFormat.format(Math.floor(probe.arrivalYear))),
      );
      if (state) {
        facts.append(
          fact(
            strings.probeStatus[state.status],
            `${numberFormat.format(state.distanceLy)} / ${numberFormat.format(probe.distanceLy)} ${strings.lightYears}`,
          ),
        );
      }
    }
    const actions = html('div', 'arift-explorer__actions');
    const explorable = body && isExplorable(model, body.id);
    if (explorable && !(view.kind === 'system' && view.center === body.id)) {
      actions.append(
        button(strings.explore, () => api.setView({ kind: 'system', center: body.id })),
      );
    }
    if (options.entryHref) {
      const link = html('a', 'arift-explorer__button', strings.openEntry);
      link.href = options.entryHref(id);
      actions.append(link);
    }
    actions.append(button(strings.close, () => api.select(null)));
    panel.replaceChildren(
      html('h2', undefined, title(id)),
      ...(entry && localize(entry.summary, locale)
        ? [html('p', undefined, localize(entry.summary, locale))]
        : []),
      facts,
      actions,
    );
  }

  function renderTimeline() {
    slider.value = String(year);
    yearOutput.textContent = yearFormat.format(Math.floor(year));
    // Latest founding, abandonment or launch up to the selected year.
    const milestones: { id: string; date: ModelDate }[] = [
      ...model.settlements.flatMap((s) => [
        { id: s.id, date: s.founded },
        ...(s.abandoned ? [{ id: s.id, date: s.abandoned }] : []),
      ]),
      ...model.probes.map((p) => ({ id: p.id, date: p.launched })),
    ];
    let latest: (typeof milestones)[number] | undefined;
    for (const m of milestones) {
      if (m.date.year <= year && (!latest || m.date.year >= latest.date.year)) latest = m;
    }
    lastEvent.textContent = latest
      ? `${strings.lastEvent} ${latest.date.iso} — ${title(latest.id)}`
      : '';
  }

  function render() {
    renderToolbar();
    if (view.kind === 'system') renderSystem(view.center);
    else renderNeighborhood();
    renderPanel();
    renderTimeline();
  }

  canvas.addEventListener('click', () => api.select(null));

  const api: Explorer = {
    get view() {
      return view;
    },
    get year() {
      return year;
    },
    setView(next) {
      view = next;
      selected = null;
      render();
      options.onViewChange?.(view);
    },
    setYear(next) {
      year = clampYear(next);
      render();
      options.onYearChange?.(year);
    },
    select(id) {
      selected = id;
      render();
    },
    destroy() {
      root.remove();
    },
  };

  render();
  return api;
}
