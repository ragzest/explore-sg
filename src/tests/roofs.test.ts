import { expect, it } from 'vitest';
import { FACE, extrude } from '../engine/solids';
import { STYLE } from '../data/schema';

const L = [0, 0, 60, 0, 60, 30, 30, 30, 30, 55, 0, 55];       // an L, so that its box covers ground it does not
const inside = (x: number, y: number) => x > -0.01 && x < 60.01 && y > -0.01 && y < 55.01 && !(x > 30.01 && y > 30.01);
function roof(style: number, high: number, at: number) {
  const one = (v: number) => new Uint16Array([v]), s = { b_xy: Float32Array.from(L, (v) => (v + at) * 10), b_n: one(6), b_rings: one(1), b_base: one(0), b_top: one(high * 10), b_cat: one(6), b_year: one(100), b_levels: one(0), b_src: one(0), b_id: one(0), b_style: one(style) } as never;
  const m = extrude(s, 0.1, true), seen = new Map<number, number>();
  for (let v = 0; v < m.position.length / 3; v++) {
    const x = m.position[v * 3] - at, y = -m.position[v * 3 + 2] - at, up = m.position[v * 3 + 1], face = m.aStyle[v * 4 + 1];
    if (up < high - 0.95) continue;
    seen.set(face, (seen.get(face) ?? 0) + 1);
    expect(inside(x, y), `${x}, ${y} of face ${face}`).toBe(true);
    if (face !== FACE.SIDE) expect(up).toBeLessThan(high + 9);
  }
  return { seen, triangles: m.index.length / 3 };
}

it('keeps everything on a roof within its walls, and cheap', () => {
  for (const [style, high] of [[STYLE.OFFICE_GLASS, 90], [STYLE.OFFICE_GRID, 20], [STYLE.MALL, 25], [STYLE.FACTORY, 20], [STYLE.SHED, 10], [STYLE.CONDO_TOWER, 80]]) for (let at = 0; at < 300; at += 23) {
    const { seen, triangles } = roof(style, high, at);
    expect(triangles).toBeLessThan(900);
    if (style === STYLE.OFFICE_GLASS || style === STYLE.MALL || style === STYLE.FACTORY) expect(seen.get(FACE.PLANT)).toBeGreaterThan(8);
  }
});
