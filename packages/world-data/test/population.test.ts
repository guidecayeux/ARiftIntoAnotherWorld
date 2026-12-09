import { describe, expect, it } from 'vitest';
import { populationAt, type ModelSettlement } from '../src/model.ts';

const at = (year: number) => ({ iso: String(year), year });
const settlement = (
  population: [number, number][],
  abandoned: number | null = null,
): Pick<ModelSettlement, 'founded' | 'abandoned' | 'population'> => ({
  founded: at(2100),
  abandoned: abandoned === null ? null : at(abandoned),
  population: population.map(([year, count]) => ({ date: at(year), count })),
});

describe('populationAt', () => {
  it('is zero outside the lifetime of the settlement', () => {
    const s = settlement([[2100, 10]], 2200);
    expect(populationAt(s, 2099)).toBe(0);
    expect(populationAt(s, 2200)).toBe(0);
  });

  it('is unknown before the first census or without censuses', () => {
    expect(populationAt(settlement([[2110, 10]]), 2105)).toBeNull();
    expect(populationAt(settlement([]), 2150)).toBeNull();
  });

  it('interpolates exponentially between censuses and holds the last one', () => {
    const s = settlement([
      [2100, 100],
      [2120, 10_000],
    ]);
    expect(populationAt(s, 2100)).toBe(100);
    expect(populationAt(s, 2110)).toBe(1000);
    expect(populationAt(s, 2120)).toBe(10_000);
    expect(populationAt(s, 2300)).toBe(10_000);
  });

  it('interpolates linearly from or to zero', () => {
    const s = settlement([
      [2100, 0],
      [2110, 100],
    ]);
    expect(populationAt(s, 2105)).toBe(50);
  });
});
