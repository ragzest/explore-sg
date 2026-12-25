import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Builder } from '../city/build';
import { DECK, EDGE, LADDER, LANE, LOUNGER, RING, SHADE, deck, rim, thing } from '../city/pools/pool';
import { parseContainer } from '../data/container';

const DIR = 'public/city/pools/', m = JSON.parse(readFileSync(`${DIR}manifest.json`, 'utf8')) as { tiles: string[] };
const read = (f: string) => { const raw = gunzipSync(readFileSync(DIR + f)); return parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer); };
const square = (r: number): [number, number][] => [[-r, -r], [r, -r], [r, r], [-r, r]], ring = [square(8), square(5).reverse()];
/** Area of all faces that look up. */
const flat = (b: Builder) => { const p = b as unknown as { p: number[]; n: number[] }; let a = 0; for (let i = 0; i < p.p.length; i += 9) if (p.n[(i / 9) * 12 + 1] > 120) a += Math.abs((p.p[i + 3] - p.p[i]) * (p.p[i + 8] - p.p[i + 2]) - (p.p[i + 6] - p.p[i]) * (p.p[i + 5] - p.p[i + 2])) / 2; return a; };

describe('swimming pools', () => {
  it('leaves the water open in the middle of the deck', () => {
    for (const far of [true, false]) { const b = new Builder(0, 0); deck(b, ring, 0, far); expect(flat(b)).toBeCloseTo(256 - 100, 1); }
    const b = new Builder(0, 0); rim(b, ring, 0, false); expect(flat(b)).toBeCloseTo(256 - 100, 1);
  });
  it('costs little', () => {
    const size = (k: number, far: boolean) => { const b = new Builder(0, 0); thing(b, k, 0, 0, 1, 0, 50, far); return b.size; };
    expect(size(LOUNGER, false)).toBeLessThan(70); expect(size(SHADE, false)).toBeLessThan(40); expect(size(LADDER, false)).toBeLessThan(80); expect(size(RING, false)).toBeLessThan(60);
    expect(size(LOUNGER, true) + size(SHADE, true)).toBeLessThan(10); expect(size(LANE, true)).toBe(0);
  });
  it('points every deck and rim at outlines that exist', () => {
    const o = read('outlines.bin'); let used = 0, corners = 0;
    for (const n of o.f_n) { expect(n).toBeGreaterThan(2); corners += n; }
    expect(o.f_xy.length).toBe(corners * 2);
    for (const t of m.tiles) { const s = read(`${t}.bin`); s.p_kind.forEach((k, i) => { if (k === DECK || k === EDGE) { expect(s.c_n[i]).toBeLessThan(255); expect(s.c_a[i] + s.c_n[i]).toBeLessThanOrEqual(o.f_n.length); used += s.c_n[i]; } }); }
    expect(used).toBe(o.f_n.length);
  });
});
