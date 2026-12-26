import { describe, expect, it } from 'vitest';
import { cover } from '../city/planting/turf';
import type { Sections } from '../data/schema';

const box = (x: number, y: number, w: number) => [x, y, x + w, y, x + w, y + w, x, y + w];
describe('where grass stands up', () => {
  it('keeps lawns below paths, roads and buildings', () => {
    const street = { p_xy: Int16Array.from([...box(0, 0, 400), ...box(40, 40, 80)]), p_n: Uint16Array.from([4, 4]), p_rings: Uint16Array.from([1, 1]), p_kind: Uint8Array.from([2, 0]), a_xy: Int16Array.from(box(200, 200, 80)), a_n: Uint16Array.from([4]), a_rings: Uint16Array.from([1]) } as Sections;
    const base = { a_xy: Int16Array.from(box(0, 0, 900)), a_n: Uint16Array.from([4]), a_rings: Uint8Array.from([1]), a_kind: Uint8Array.from([4]), b_xy: Int16Array.from(box(10, 10, 50)), b_n: Uint16Array.from([4]), b_rings: Uint8Array.from([1]) } as Sections;
    const far = { b_xy: Int16Array.from([...box(5, 5, 5), ...box(7, 7, 5)]), b_n: Uint16Array.from([4, 4]), b_rings: Uint8Array.from([1, 1]), b_tile: Uint16Array.from([3, 9]) } as Sections;
    const all = cover(street, base, far, 9, 1000, 2000).sort((a, b) => a.rank - b.rank);
    expect(all.map((s) => s.grown)).toEqual([true, true, false, false, false, false]);
    expect(all[1]).toMatchObject({ x0: 1000, x1: 1010, y0: 2000 });
    expect(all.filter((s) => s.x1 - s.x0 === 5)).toHaveLength(2);     // one in the tile, and the one of tile 9 in the overview
    expect(all.some((s) => s.x0 === 7)).toBe(true); expect(all.some((s) => s.x0 === 5)).toBe(false);
  });
});
