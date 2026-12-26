import { describe, expect, it } from 'vitest';
import { BED, RUN, plantsOf, runOf } from '../city/planting/bed';
import { PATCH, PLANTS, kindOf, plant } from '../city/planting/plants';

const at = (kind: number) => ({ x: 100, y: 50, heading: Math.PI / 2, kind });   // the wall lies to the west

describe('beds along the walls of condominiums', () => {
  it('has the hedge at the wall and shrubs in front of it', () => {
    const [wall, front, soil] = plantsOf(at(BED + 1 + 3 * 2 + 9), 1.2, 0);
    expect(wall).toMatchObject({ kind: 2, high: 1.2 }); expect(wall.x).toBeCloseTo(99.55);
    expect(front).toMatchObject({ kind: 3 }); expect(front.x).toBeCloseTo(100.45);
    expect(soil).toMatchObject({ kind: 0, x: 100, y: 50 });
  });
  it('has no soil in a lawn, and only the row at the wall from afar', () => {
    expect(plantsOf(at(BED), 1, 0).map((p) => p.kind)).toEqual([1]);
    expect(plantsOf(at(BED + 2 + 3 + 9), 1, 1).map((p) => p.kind)).toEqual([3]);
  });
});

describe('runs along verges and footpaths', () => {
  it('fill six metres, in line, with the flowers on the side of the road', () => {
    const hedge = runOf(at(RUN), 0.8), both = runOf(at(RUN + 2), 0.8), low = runOf(at(RUN + 3), 0.5);
    expect(hedge.map((p) => p.kind)).toEqual([2, 2, 2]); expect(Math.abs(hedge[0].y - hedge[1].y)).toBeCloseTo(2); expect(hedge[0].x).toBeCloseTo(100);
    expect(both.filter((p) => p.kind === 3).every((p) => p.x > 100)).toBe(true);
    expect(low.length).toBe(6); expect(Math.max(...low.map((p) => p.high))).toBeLessThanOrEqual(0.5);
  });
});

describe('garden plants', () => {
  it('stand on the ground, stay in their bed and cost little', () => {
    for (const p of PLANTS) for (const d of [0, 1] as const) {
      const g = plant(p, d); g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      expect(min.y, p).toBeGreaterThan(-0.5); expect(max.y, p).toBeLessThan(1.6); expect(Math.max(max.x, -min.x), p).toBeLessThan(1.6);
      expect(g.index!.count / 3, p).toBeLessThanOrEqual(d ? 700 : 180);
    }
  });
  it('grow in groups of one kind, with nothing colourful in the forest', () => {
    const bed = Array.from({ length: 100 }, (_, i) => kindOf(5 * PATCH + (i % 10) * 1.3 + 0.2, 8 * PATCH + Math.floor(i / 10) * 1.3 + 0.2, 1, false)), most = Math.max(...PLANTS.map((p) => bed.filter((b) => b === p).length));
    expect(most).toBeGreaterThan(80);
    for (let i = 0; i < 200; i++) expect(['fern', 'shrub', 'nest']).toContain(kindOf(i * 7.3, i * 3.1, 1 + (i % 2) * 3, true));
  });
});
