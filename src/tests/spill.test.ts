import { expect, test } from 'vitest';
import { STYLE, type Sections } from '../data/schema';
import { along, shine, spill } from '../engine/spill';

/** One building 20 m by 10 m, in tenths of a metre, anticlockwise. */
const house = (style: number, top: number, more: Record<string, number> = {}): Sections => ({
  b_xy: Int16Array.from([0, 0, 200, 0, 200, 100, 0, 100]), b_n: Uint16Array.from([4]), b_rings: Uint8Array.from([1]),
  b_style: Uint8Array.from([style]), b_top: Uint16Array.from([top * 10]), b_base: Uint16Array.from([more.base ?? 0]), b_ground: Uint8Array.from([more.ground ?? 0]),
});

test('lights stand just outside the wall, all the way round', () => {
  const at = along([0, 0, 20, 0, 20, 10, 0, 10], 4);
  expect(at.length / 2).toBeGreaterThan(7);
  for (let i = 0; i < at.length; i += 2) {
    const [x, y] = [at[i], at[i + 1]], off = Math.max(-x, x - 20, -y, y - 10);
    expect(off).toBeCloseTo(1);
  }
});

test('shops shine more than a void deck, and houses or parts in mid-air not at all', () => {
  const of = (s: Sections) => shine(s, 0, 200);
  expect(of(house(STYLE.HDB_SLAB, 40, { ground: 1 }))).toBeGreaterThan(of(house(STYLE.HDB_SLAB, 40)));
  expect(of(house(STYLE.HDB_SLAB, 40))).toBeGreaterThan(0);
  expect(of(house(STYLE.HOUSE, 9))).toBe(0);
  expect(of(house(STYLE.MALL, 20, { base: 80 }))).toBe(0);
});

test('a tile gives scene positions on its own ground', () => {
  const list = spill(house(STYLE.MALL, 20), 0.1, 1000, 500, (x) => x + 3);
  expect(list.length % 4).toBe(0);
  for (let i = 0; i < list.length; i += 4) {
    expect(list[i]).toBeGreaterThan(998); expect(list[i]).toBeLessThan(1022);
    expect(list[i + 1]).toBeCloseTo(list[i] - 1000 + 3, 3);
    expect(list[i + 2]).toBeLessThan(-498); expect(list[i + 2]).toBeGreaterThan(-512);
  }
});
