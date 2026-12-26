import { describe, expect, it } from 'vitest';
import { BED, plantsOf } from '../city/planting/bed';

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
