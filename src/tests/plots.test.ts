import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Builder } from '../city/build';
import { GATE, WALL, hedge, plot } from '../city/plots/wall';
import { parseContainer } from '../data/container';

const DIR = 'public/city/plots/', m = JSON.parse(readFileSync(`${DIR}manifest.json`, 'utf8')) as { tiles: string[] };
const span = { x: 100, y: 200, dir: [0.6, 0.8] as [number, number], half: 1.9, za: 0, zb: 0, ja: 0, jb: 0 };
const draw = (kind: number, lod: number) => { const b = new Builder(100, 200), solid = plot(b, span, kind, 3, lod); return { size: b.size, solid }; };

describe('garden walls of large houses', () => {
  it('has hedges behind some walls that run on where two pieces meet, and stay out of the reach of riders', () => {
    const ups = Array.from({ length: 4000 }, (_, k) => hedge(k * 3.7, k * -2.1)), bare = ups.filter((u) => u < 0.1).length / ups.length;
    expect(bare).toBeGreaterThan(0.15); expect(bare).toBeLessThan(0.6); expect(Math.max(...ups)).toBeLessThan(1.6);
    for (let k = 0; k < 400; k++) expect(Math.abs(hedge(k * 9, 5) - hedge(k * 9 + 0.05, 5))).toBeLessThan(0.1);
    for (let k = 0; k < 60; k++) for (const [lod, most] of [[0, 1500], [1, 300], [2, 100]]) { const b = new Builder(k * 31, 9); plot(b, { ...span, x: k * 31, y: 9, half: 4.5 }, WALL, 3, lod); expect(b.size).toBeLessThan(most); }
  });
  it('stops a rider at walls and closed gates', () => { for (const k of [WALL, GATE]) { const s = draw(k, 0).solid!; expect(s.l).toBeCloseTo(3.8); expect(s.w).toBeLessThan(1); } });
  it('gets lighter farther away', () => { for (const k of [WALL, GATE]) { expect(draw(k, 1).size).toBeLessThan(draw(k, 0).size); expect(draw(k, 2).size).toBeLessThan(100); } });
  it('makes gates in many ways, none of them heavy', () => {
    const sizes = Array.from({ length: 251 }, (_, own) => [0, 1, 2].map((lod) => { const b = new Builder(100, 200); plot(b, span, GATE, own, lod); return b.size; }));
    expect(new Set(sizes.map((s) => s[0])).size).toBeGreaterThan(12);
    for (const [near, mid, far] of sizes) { expect(near).toBeLessThan(480); expect(mid).toBeLessThan(60); expect(far).toBeLessThan(40); }
  });
  it('holds short pieces, and gates wide enough for a car', () => {
    for (const t of m.tiles) {
      const raw = gunzipSync(readFileSync(`${DIR}${t}.bin`)), s = parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
      s.p_kind.forEach((k, i) => { const l = Math.hypot(s.p_dx[i], s.p_dy[i]) / 20; expect(k).toBeLessThanOrEqual(GATE); expect(l).toBeLessThan(9.2); if (k === GATE) expect(l).toBeGreaterThan(3.7); });
    }
  });
});
