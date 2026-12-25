import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Builder } from '../city/build';
import { HEDGE, LIFT, MESH, RAILING, WALL, fence } from '../city/fences/fence';
import { parseContainer } from '../data/container';

const DIR = 'public/city/fences/', m = JSON.parse(readFileSync(`${DIR}manifest.json`, 'utf8')) as { tiles: string[] };
const span = { x: 100, y: 200, dir: [0.6, 0.8] as [number, number], half: 4, za: 0, zb: 0, ja: 0, jb: 0 };
const draw = (kind: number, lod: number) => { const b = new Builder(100, 200), solid = fence(b, span, kind, 2, 3, lod); return { size: b.size, solid }; };

describe('fences and walls', () => {
  it('stops a rider along the whole piece, and no further', () => {
    for (const k of [RAILING, MESH, WALL, HEDGE]) { const s = draw(k, 0).solid!; expect(s.l).toBeCloseTo(8); expect(s.w).toBeLessThan(1); expect(Math.sin(s.heading)).toBeCloseTo(0.6); expect(s.z1).toBe(2); }
  });
  it('leaves the way under a lift gate open', () => { expect(draw(LIFT, 0).solid).toBeNull(); });
  it('gets lighter farther away', () => {
    for (const k of [RAILING, MESH, WALL]) { expect(draw(k, 1).size).toBeLessThan(draw(k, 0).size); expect(draw(k, 2).size).toBeLessThanOrEqual(draw(k, 1).size); expect(draw(k, 2).size).toBeLessThan(80); }
  });
  it('holds short pieces of a believable height', () => {
    for (const t of m.tiles) {
      const raw = gunzipSync(readFileSync(`${DIR}${t}.bin`)), s = parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
      s.p_kind.forEach((k, i) => { expect(k).toBeLessThanOrEqual(LIFT); expect(s.p_high[i]).toBeGreaterThanOrEqual(12); expect(s.p_high[i]).toBeLessThanOrEqual(80); expect(Math.hypot(s.p_dx[i], s.p_dy[i]) / 40).toBeLessThan(4.6); });
    }
  });
});
