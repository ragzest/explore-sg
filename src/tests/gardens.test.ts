import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Builder } from '../city/build';
import { ENTRY, LEFT, PAVED, PORCH, POSTS, RIGHT, WALL, bayOf, carOf, stepsOf, yard, type Yard } from '../city/gardens/yard';
import { parseContainer } from '../data/container';

const DIR = 'public/city/gardens/', m = JSON.parse(readFileSync(`${DIR}manifest.json`, 'utf8')) as { tiles: string[] };
const home: Yard = { x: 100, y: 200, heading: 0.7, kind: WALL | PAVED | PORCH | LEFT | RIGHT, wide: 6.5, deep: 6, lift: 0.1, drop: 0 };
/** Metres along the house and out from it, for a point of the city. */
const inside = (f: Yard, x: number, y: number) => { const s = Math.sin(f.heading), c = Math.cos(f.heading), dx = x - f.x, dy = y - f.y; return [-c * dx + s * dy, s * dx + c * dy + f.deep / 2]; };

describe('front yards and entrances', () => {
  it('keeps every wall, gate and post inside the plot', () => {
    for (let k = 0; k < 60; k++) {
      const f = { ...home, x: 100 + k * 7.3, wide: 4 + k / 4, deep: 2 + (k % 9) }, b = new Builder(f.x, f.y), s = yard(b, { ...f, kind: f.deep < 4.7 ? f.kind & ~PORCH : f.kind }, true);
      expect(s.length).toBeGreaterThan(2);
      for (const q of s) { const [a, o] = inside(f, q.x, q.y); expect(Math.abs(a)).toBeLessThan(f.wide / 2 + 0.01); expect(o).toBeGreaterThan(0); expect(o).toBeLessThan(f.deep); }
    }
  });
  it('parks the car behind the gate, under the porch', () => {
    for (let k = 0; k < 40; k++) {
      const f = { ...home, x: 100 + k * 3.1, wide: 4.5 + k / 5, deep: 4.7 + k / 8 }, [a, o] = inside(f, ...(({ x, y }) => [x, y] as const)(carOf(f))), { mid, w } = bayOf(f);
      expect(Math.abs(a) + 0.95).toBeLessThan(f.wide / 2); expect(Math.abs(a - mid) + 0.9).toBeLessThan(w / 2 + 0.1); expect(o).toBeGreaterThan(2.3); expect(o + 2.3).toBeLessThan(f.deep + 0.01);
    }
  });
  it('costs little for each yard', () => {
    const count = (kind: number, near: boolean) => { const b = new Builder(0, 0); yard(b, { ...home, kind }, near); return b.size; };
    expect(count(home.kind, true)).toBeLessThan(230); expect(count(home.kind, false)).toBeLessThan(110); expect(count(ENTRY | POSTS, true)).toBeLessThan(200);
  });
  it('hangs a roof without posts where people pass', () => {
    const solids = (kind: number) => { const b = new Builder(0, 0); yard(b, { ...home, wide: 12, deep: 2.4, kind }, true); return b; };
    expect(solids(ENTRY).size).toBeLessThan(solids(ENTRY | POSTS).size);
  });
  it('puts steps only where they fit between the wall and the first footpath', () => {
    const way = (lift: number, drop: number, wide = 12) => stepsOf({ ...home, kind: ENTRY, deep: 6, wide, lift, drop });
    expect(way(0.1, 6)).toBeNull(); expect(way(1, 6)?.out).toBe(true); expect(way(1, 2)?.out).toBe(false); expect(way(1, 1)).toBeNull(); expect(way(1, 2, 6)).toBeNull(); expect(way(4, 6)).toBeNull();
    for (const [lift, drop] of [[0.5, 3], [1, 6], [1, 2], [2, 6]]) {
      const f = { ...home, kind: ENTRY | POSTS, wide: 12, deep: 6, lift, drop }, b = new Builder(f.x, f.y), used = new Builder(f.x, f.y);
      yard(b, f, true); yard(used, { ...f, drop: 0 }, true);
      expect(b.size).toBeGreaterThan(used.size); expect(b.size).toBeLessThan(450);
      const { n, out, door } = stepsOf(f)!;
      if (out) expect(1.1 + (n - 1) * 0.3).toBeLessThan(drop); else expect(door + 0.3 + (n - 1) * 0.3).toBeLessThan(f.wide / 2 - 0.5);
    }
  });
  it('has yards that are deep enough for what stands in them', () => {
    for (const t of m.tiles) {
      const raw = gunzipSync(readFileSync(`${DIR}${t}.bin`)), s = parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
      s.p_kind.forEach((k, i) => { if (k & PORCH) expect(s.p_deep[i]).toBeGreaterThanOrEqual(47); if (k & WALL) expect(s.p_deep[i]).toBeGreaterThanOrEqual(15); });
    }
  });
});
