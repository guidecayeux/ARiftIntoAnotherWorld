import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadWorldOrThrow } from '../src/loader.ts';
import type { Milestone, World } from '../src/world.ts';

const CONTENT_DIR = fileURLToPath(new URL('../../../content', import.meta.url));
let world: World;
beforeAll(async () => {
  world = await loadWorldOrThrow(CONTENT_DIR);
});
const milestones = (list: Milestone[]) => list.map((m) => `${m.kind} ${m.entry.id}`);

describe('World.snapshot', () => {
  it('lists milestones of the year, of the previous decade and settlements founded so far', () => {
    const snapshot = world.snapshot(2068);
    expect(milestones(snapshot.thisYear)).toEqual(['founded jezero-colony']);
    expect(milestones(snapshot.recent)).toEqual([]);
    expect(snapshot.settlements.map((s) => [s.entry.id, s.isNew])).toEqual([
      ['shackleton-base', false],
      ['jezero-colony', true],
    ]);
    expect(milestones(world.snapshot(2045).recent)).toEqual(['founded shackleton-base']);
  });

  it('sums known populations', () => {
    const snapshot = world.snapshot(2520); // after the last census: held
    const jezero = snapshot.settlements.find((s) => s.entry.id === 'jezero-colony');
    expect(jezero?.population).toBe(3_400_000);
    expect(snapshot.population).toBe(
      snapshot.settlements.reduce((sum, s) => sum + (s.population ?? 0), 0),
    );
  });

  it('follows probes', () => {
    expect(world.snapshot(2209).probes).toEqual([]);
    expect(world.snapshot(2250).probes[0]).toMatchObject({ status: 'cruising' });
    expect(world.snapshot(2300).probes[0]).toMatchObject({ status: 'arrived', progress: 1 });
  });
});
