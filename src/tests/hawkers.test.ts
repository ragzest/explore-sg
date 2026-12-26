import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Builder } from '../city/build';
import { TABLE, YARD, core, furnish, halls, items, name, overhead, place, seen, shell, surfaces, upstairs } from '../city/hawkers/hall';
import { blocks, levelOf, upper, uppers } from '../city/hawkers/upper';
import { parseContainer } from '../data/container';
import { pointInRing } from '../engine/geometry';

const read = (f: string) => { const b = readFileSync(`public/city/hawkers/${f}`), u = b[0] === 0x1f ? gunzipSync(b) : b; return parseContainer(new Uint8Array(u).buffer); };
const all = halls(read('halls.bin'));
const build = (i: number, near: boolean) => {
  const h = all[i], s = read(`hall${i}.bin`), list = items(h, s), b = new Builder(...h.mid);
  surfaces(b, h, s, near); name(b, h, s); upstairs(b, h);
  for (const t of list) furnish(b, h, t, near && seen(h, t));
  if (near) overhead(b, h, list.filter((t) => t.kind === TABLE));
  return { size: b.size, list, h };
};

describe('hawker centres', () => {
  it('keeps everything inside the hall, but for tables in the open', () => {
    for (let i = 0; i < all.length; i++) {
      const { list, h } = build(i, false), flat = h.ring.flatMap(([u, v]) => place(h, u, v));
      expect(list.length).toBeGreaterThan(h.stalls + h.slabs ? 20 : 3); // a hut may have a table or two
      for (const t of list) expect(pointInRing(flat, h.ring.length, t.x, t.y)).toBe(t.kind !== YARD);
    }
  });
  it('stays within the triangles one hall may use', () => {
    const near = all.map((_, i) => build(i, true).size), far = all.map((_, i) => build(i, false).size);
    if (process.env.SHOW) console.log(near.join(' '), '|', far.join(' '));
    expect(Math.max(...near)).toBeLessThan(60_500);
    expect(Math.max(...far)).toBeLessThan(12_000);
  }, 30000); // builds every hall twice, 3 s and more on a slow runner
  it('draws all roofs together cheaply', () => {
    const b = new Builder(0, 0);
    for (const h of all) { shell(b, h); core(b, h); }
    if (process.env.SHOW) console.log(b.size, all.reduce((n, h) => n + h.ring.length, 0));
    expect(b.size).toBeLessThan(34_000);
  });
  it('keeps the stalls of an upper floor level on a slope', () => {
    const u = uppers(read('upper.bin')).find((o) => o.low > 0)!, b = new Builder(0, 0);
    upper(b, u, 0);
    const at = (b as unknown as { a: number[] }).a;
    for (let i = 0; i < at.length; i += 2) { expect(at[i]).toBeCloseTo(u.mid[0], 3); expect(at[i + 1]).toBeCloseTo(-u.mid[1], 3); }
  });
  it('hangs open corridors on buildings whose food is upstairs', () => {
    const list = uppers(read('upper.bin')), b = new Builder(0, 0);
    expect(list.map((u) => u.name)).toContain('CHINATOWN COMPLEX MARKET');
    for (const u of list) {
      upper(b, u, levelOf(u, () => 0));
      if (u.low) expect(u.low).toBeGreaterThan(3.4); // people and awnings pass below
      else for (const { p, q } of u.walls) { // or it is on the ground, and solid
        const x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2;
        expect(Math.min(...blocks(u).map((s) => Math.hypot(s.x - x, s.y - y)))).toBeLessThan(1);
      }
      for (const { p, q, a, c } of u.walls) { // the edge lies in front of the wall, which has the building on its left
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]), out = (e: number[]) => ((e[0] - p[0]) * (q[1] - p[1]) - (e[1] - p[1]) * (q[0] - p[0])) / l;
        expect(out(a)).toBeCloseTo(1.1, 0); expect(out(c)).toBeCloseTo(1.1, 0);
      }
    }
    expect(b.size).toBeLessThan(16_000);
  });
});
