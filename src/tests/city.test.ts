import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { cut } from '../city/cut';
import { unpack, wanted } from '../city/blocks';
import type { Manifest } from '../city/types';
import { parseContainer } from '../data/container';
import type { BuildingMeta } from '../data/schema';
import { polygons } from '../engine/geometry';
import { extrude, rowsOf } from '../engine/solids';

const root = new URL('../../public/', import.meta.url);
const bin = (f: string) => parseContainer(new Uint8Array(gunzipSync(readFileSync(new URL(f, root)))).buffer as ArrayBuffer);

describe('city parts', () => {
  it('sort every item of a tile into a block', () => {
    const m = JSON.parse(readFileSync(new URL('city/exits/manifest.json', root), 'utf8')) as Manifest;
    let n = 0;
    for (const t of m.tiles) {
      const [x, y] = t.split('_').map(Number);
      for (const [k, spots] of unpack(bin(`city/exits/${t}.bin`), x, y)) {
        const [bx, by] = k.split('_').map(Number);
        for (const s of spots) { expect(Math.floor(s.x / 500)).toBe(bx); expect(Math.floor(s.y / 500)).toBe(by); }
        n += spots.length;
      }
    }
    expect(n).toBe(m.count);
  });
  it('pick blocks by distance, nearest first', () => {
    const near = wanted(250, 250, 0, [100, 900]);
    expect(near[0]).toMatchObject({ bx: 0, by: 0, lod: 0 });
    expect(near.slice(1).every((b) => b.lod === 1)).toBe(true);
    expect(near.some((b) => b.bx === 1 && b.by === 1)).toBe(true);
    expect(wanted(250, 250, 1000, [100, 900])).toEqual([]);
  });
  it('replace one mapped building and leave the others as they were', () => {
    const f = readdirSync(new URL('data/tiles/', root)).filter((n) => n.endsWith('.bin')).sort()[100], s = bin(`data/tiles/${f}`);
    const meta = JSON.parse(readFileSync(new URL(`data/tiles/${f.replace('bin', 'json')}`, root), 'utf8')) as BuildingMeta[];
    const first = [...polygons(s, 'b', 0.1)].find((p) => p.ends[0] === 4)!, mid = [0, 1].map((k) => (first.flat[k] + first.flat[4 + k]) / 2);
    const t = cut(s, 0.1, mid), id = s.b_id[first.i];
    expect([...t.b_id]).not.toContain(id);
    expect([...t.b_id]).toEqual([...s.b_id].filter((b) => t.b_id.includes(b)));
    expect(t.b_top.length).toBe(t.b_rings.length);
    expect(extrude(t, 0.1, true, meta).start.length).toBe(t.b_id.length + 1);
    expect(cut(s, 0.1, [1e6, 1e6])).toBe(s);
  });
  it('lay the ridges of a row of houses along the row, however deep the houses are', () => {
    const row = (wide: number, deep: number) => {
      const xy = [0, 1, 2].flatMap((k) => [k * wide, 0, (k + 1) * wide, 0, (k + 1) * wide, deep, k * wide, deep].map((v) => v * 10));
      return rowsOf({ b_xy: Int16Array.from(xy), b_n: Uint16Array.from([4, 4, 4]), b_rings: Uint8Array.from([1, 1, 1]), b_style: Uint8Array.from([10, 10, 10]), b_top: Uint16Array.from([90, 90, 90]) } as never, 0.1)[1];
    };
    expect(row(6, 18)).toBe(1);   // neighbours along the long sides
    expect(row(12, 14)).toBe(1);
    expect(row(20, 12)).toBe(-1); // and at the ends
  });
  it('give a deep shophouse several low roofs instead of one great gable', () => {
    const UP = 1, high = (deep: number) => {
      const xy = [0, 1, 2].flatMap((k) => [k * 6, 0, (k + 1) * 6, 0, (k + 1) * 6, deep, k * 6, deep].map((v) => v * 10)), three = (v: number) => [v, v, v];
      const s = { b_xy: Int16Array.from(xy), b_n: Uint16Array.from(three(4)), b_rings: Uint8Array.from(three(1)), b_style: Uint8Array.from(three(10)), b_top: Uint16Array.from(three(90)), b_base: Uint16Array.from(three(0)), b_cat: Uint8Array.from(three(0)), b_year: Uint16Array.from(three(0)), b_levels: Uint8Array.from(three(0)), b_src: Uint8Array.from(three(0)), b_id: Int32Array.from([1, 2, 3]), b_ground: Uint8Array.from(three(0)) };
      const g = extrude(s as never, 0.1, true, {} as never), tops = Array.from(g.position as ArrayLike<number>);
      return tops.reduce((a, b, k) => (k % 3 === UP ? Math.max(a, b) : a), -Infinity);
    };
    expect(high(24)).toBeLessThan(high(12) + 0.6);
  });
});
