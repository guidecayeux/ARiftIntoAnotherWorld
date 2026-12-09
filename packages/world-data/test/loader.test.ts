import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { loadWorld, loadWorldOrThrow } from '../src/loader.ts';

const CONTENT_DIR = fileURLToPath(new URL('../../../content', import.meta.url));

let tmp: string | undefined;
afterEach(async () => {
  if (tmp) await rm(tmp, { recursive: true, force: true });
  tmp = undefined;
});

/** Builds a content directory from a map of relative path → file contents. */
async function fixture(files: Record<string, string>): Promise<string> {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'arift-'));
  const all = { 'world.yaml': 'timeline: { start: 2026, end: 2526 }', ...files };
  for (const [rel, content] of Object.entries(all)) {
    await mkdir(path.dirname(path.join(tmp, rel)), { recursive: true });
    await writeFile(path.join(tmp, rel), content);
  }
  return tmp;
}

const SUN = {
  'bodies/sun/entry.yaml':
    'kind: star\nradiusKm: 696340\nstellar: { distanceLy: 0, rightAscensionDeg: 0, declinationDeg: 0 }',
  'bodies/sun/en.md': '---\ntitle: Sun\n---\n',
};

describe('the repository content', () => {
  it('is valid', async () => {
    const { issues } = await loadWorld(CONTENT_DIR);
    expect(issues).toEqual([]);
  });
});

describe('loadWorld', () => {
  it('reports schema errors, broken references and wikilinks', async () => {
    const dir = await fixture({
      ...SUN,
      'bodies/mars/entry.yaml': 'kind: planet\nparent: sun\nradiusKm: 3389',
      'bodies/mars/en.md': '---\ntitle: Mars\n---\n',
      'settlements/base/entry.yaml': 'kind: base\nbody: sun\nfounded: 2040',
      'settlements/base/en.md': '---\ntitle: Base\n---\nNear [[atlantis]].',
      'probes/p/entry.yaml': 'launched: 2100\norigin: nowhere\ndestination: sun\ncruiseSpeedC: 0.1',
      'probes/p/en.md': '---\ntitle: P\n---\n',
    });
    const { world, issues } = await loadWorld(dir);
    expect(world).toBeNull();
    expect(issues).toEqual([
      { file: 'bodies/mars/entry.yaml', message: 'orbit: a body with a parent needs an orbit' },
      { file: 'settlements/base', message: 'wikilink [[atlantis]] points to an unknown entry' },
      { file: 'probes/p', message: 'origin: "nowhere" points to an unknown entry' },
    ]);
  });

  it('checks the type of referenced entries', async () => {
    const dir = await fixture({
      ...SUN,
      'settlements/s/entry.yaml': 'kind: base\nbody: sun\nfounded: 2040',
      'settlements/s/en.md': '---\ntitle: S\n---\n',
      'settlements/base/entry.yaml': 'kind: base\nbody: s\nfounded: 2040',
      'settlements/base/en.md': '---\ntitle: Base\n---\n',
    });
    const { issues } = await loadWorld(dir);
    expect(issues).toEqual([
      { file: 'settlements/base', message: 'body: "s" must be a body, not a settlement' },
    ]);
  });

  it('checks the order of population censuses', async () => {
    const dir = await fixture({
      ...SUN,
      'settlements/base/entry.yaml': [
        'kind: base',
        'body: sun',
        'founded: 2040',
        'abandoned: 2090',
        'population:',
        '  - { date: 2030, count: 5 }',
        '  - { date: 2060, count: 50 }',
        '  - { date: 2050, count: 20 }',
        '  - { date: 2100, count: 0 }',
      ].join('\n'),
      'settlements/base/en.md': '---\ntitle: Base\n---\n',
    });
    const { issues } = await loadWorld(dir);
    expect(issues.map((i) => i.message)).toEqual([
      'population: 2030 is before the founding (2040)',
      'population: 2050 must come after 2060',
      'population: 2100 is after the abandonment (2090)',
    ]);
  });

  it('validates belts and Lagrange points', async () => {
    const dir = await fixture({
      ...SUN,
      'bodies/belt/entry.yaml': 'kind: belt\nparent: sun\nradiusKm: 5',
      'bodies/belt/en.md': '---\ntitle: Belt\n---\n',
      'settlements/l1/entry.yaml': 'kind: station\nbody: sun\nlagrange: L1\nfounded: 2100',
      'settlements/l1/en.md': '---\ntitle: L1\n---\n',
    });
    const { issues } = await loadWorld(dir);
    expect(issues).toEqual([
      {
        file: 'bodies/belt/entry.yaml',
        message:
          'belt: a belt needs `belt` radii; radiusKm: a belt has no radius (use `belt` radii)',
      },
      {
        file: 'settlements/l1',
        message: 'lagrange: "sun" must orbit a parent body to have Lagrange points',
      },
    ]);
  });

  it('rejects duplicate ids across types and missing texts', async () => {
    const dir = await fixture({
      ...SUN,
      'settlements/sun/entry.yaml': 'kind: base\nbody: sun\nfounded: 2040',
      'settlements/sun/en.md': '---\ntitle: S\n---\n',
      'settlements/silent/entry.yaml': 'kind: base\nbody: sun\nfounded: 2040',
    });
    const { issues } = await loadWorld(dir);
    expect(issues.map((i) => i.file).sort()).toEqual(['settlements/silent', 'settlements/sun']);
  });
});

describe('World', () => {
  it('falls back to another locale when a text is missing', async () => {
    const world = await loadWorldOrThrow(
      await fixture({
        ...SUN,
        'settlements/base/entry.yaml': 'kind: base\nbody: sun\nfounded: 2040',
        'settlements/base/fr.md': '---\ntitle: Base\n---\n',
      }),
    );
    expect(world.text('base', 'en')).toMatchObject({ locale: 'fr', isFallback: true });
    expect(world.text('sun', 'en')).toMatchObject({ locale: 'en', isFallback: false });
  });

  it('computes backlinks from fields and wikilinks', async () => {
    const world = await loadWorldOrThrow(CONTENT_DIR);
    const backlinks = world.backlinks('shackleton-base');
    expect(backlinks).toContain('moon'); // wikilink
    expect(backlinks).not.toContain('earth');
    expect(backlinks).not.toContain('shackleton-base');
  });

  it('gathers what is located at a body and its settlements', async () => {
    const world = await loadWorldOrThrow(CONTENT_DIR);
    const ids = (entries: { id: string }[]) => entries.map((e) => e.id);
    const mars = world.localEntries('mars');
    expect(ids(mars.settlements)).toEqual(['jezero-colony']);
    const earth = world.localEntries('earth');
    expect(ids(earth.probes)).toEqual(['lumen-1']);
    expect(ids(earth.settlements)).toEqual([]); // Shackleton Base is on the Moon
  });

  it('builds an undirected graph of references', async () => {
    const world = await loadWorldOrThrow(CONTENT_DIR);
    const { nodes, edges } = world.graph();
    expect(nodes).toHaveLength(world.list().length);
    const edge = (a: string, b: string) =>
      edges.find((e) => e.source === [a, b].sort()[0] && e.target === [a, b].sort()[1]);
    expect(edge('mars', 'phobos')?.via.sort()).toEqual(['link', 'parent']);
    expect(edge('jezero-colony', 'mars')?.via).toContain('body');
    expect(new Set(edges.map((e) => `${e.source}>${e.target}`)).size).toBe(edges.length);
  });

  it('renders wikilinks with localized titles', async () => {
    const world = await loadWorldOrThrow(CONTENT_DIR);
    const html = world.renderHtml('mars', 'fr', (id) => `/fr/wiki/${id}/`);
    expect(html).toContain('<a href="/fr/wiki/phobos/" class="wikilink">Phobos</a>');
    expect(html).toContain('<a href="/fr/wiki/deimos/" class="wikilink">Déimos</a>');
  });

  it('derives a sorted chronology from settlements and probes', async () => {
    const world = await loadWorldOrThrow(CONTENT_DIR);
    const chronology = world.chronology();
    expect(chronology.map((m) => `${m.kind} ${m.entry.id}`)).toContain('launched lumen-1');
    const years = chronology.map((m) => m.date.year);
    expect(years).toEqual([...years].sort((a, b) => a - b));
  });

  it('exports a world model', async () => {
    const model = (await loadWorldOrThrow(CONTENT_DIR)).toModel();
    expect(model.version).toBe(3);
    expect(model.timeline.start.year).toBe(2026);
    const probe = model.probes.find((p) => p.id === 'lumen-1');
    expect(probe?.distanceLy).toBe(4.37);
    expect(probe?.arrivalYear).toBeCloseTo(2210.33 + 4.37 / 0.05, 1);
    expect(JSON.parse(JSON.stringify(model))).toEqual(model);
  });
});
