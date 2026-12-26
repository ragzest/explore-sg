import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Builder } from '../city/build';
import { TABLE, YARD, core, furnish, halls, items, name, overhead, place, seen, shell, surfaces, upstairs } from '../city/hawkers/hall';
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
      expect(list.length).toBeGreaterThan(20);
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
    expect(b.size).toBeLessThan(30_000);
  });
});
