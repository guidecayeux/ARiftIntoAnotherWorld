import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadWorld } from '../src/loader.ts';
import { parseEntryType, scaffoldEntry } from '../src/scaffold.ts';
import { ENTRY_TYPES } from '../src/schemas.ts';

let tmp: string | undefined;
afterEach(async () => {
  if (tmp) await rm(tmp, { recursive: true, force: true });
  tmp = undefined;
});

async function load(files: Record<string, string>) {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'arift-'));
  const all = {
    'world.yaml': 'timeline: { start: 2026, end: 2526 }',
    'bodies/sun/entry.yaml':
      'kind: star\nradiusKm: 696340\nstellar: { distanceLy: 0, rightAscensionDeg: 0, declinationDeg: 0 }',
    'bodies/sun/en.md': '---\ntitle: Sun\n---\n',
    ...files,
  };
  for (const [rel, content] of Object.entries(all)) {
    await mkdir(path.dirname(path.join(tmp, rel)), { recursive: true });
    await writeFile(path.join(tmp, rel), content);
  }
  return loadWorld(tmp);
}

describe('scaffoldEntry', () => {
  it('accepts type names and folder names', () => {
    expect(parseEntryType('settlement')).toBe('settlement');
    expect(parseEntryType('settlements')).toBe('settlement');
    expect(parseEntryType('planet')).toBeUndefined();
  });

  it('writes an entry.yaml and a text file per locale', () => {
    const files = scaffoldEntry('settlement', 'free-belt', { title: 'Ceinture libre' });
    expect(Object.keys(files).sort()).toEqual([
      'settlements/free-belt/en.md',
      'settlements/free-belt/entry.yaml',
      'settlements/free-belt/fr.md',
    ]);
    expect(files['settlements/free-belt/fr.md']).toContain('title: "Ceinture libre"');
  });

  it('rejects ids that are not kebab-case', () => {
    expect(() => scaffoldEntry('probe', 'Big Probe')).toThrow(/kebab-case/);
  });

  it('produces valid entries once the required fields are set', async () => {
    const { issues } = await load({
      ...scaffoldEntry('settlement', 'sun-station', {
        fields: { body: 'sun', founded: '2100', orbital: 'true' },
      }),
    });
    expect(issues).toEqual([]);
  });

  it('leaves TODO markers that validation reports', async () => {
    const { issues } = await load(
      scaffoldEntry('settlement', 'something', { fields: { body: 'sun' } }),
    );
    expect(issues.map((i) => i.message).join('\n')).toMatch(/invalid date "TODO"/);
  });

  it('has a template for every entry type', () => {
    for (const type of ENTRY_TYPES) expect(() => scaffoldEntry(type, 'x')).not.toThrow();
  });
});
