import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { Builder } from '../city/build';
import { parseContainer } from '../data/container';

vi.mock('../city/sheet', () => ({ CELL: { hall: [0, 0, 1, 1], gallery: [0, 0, 1, 1], advert: () => [0, 0, 1, 1] }, PLAIN: [0, 0, 0, 0] }));
const { front } = await import('../city/mallfronts/front');

const DIR = 'public/city/mallfronts/', m = JSON.parse(readFileSync(`${DIR}manifest.json`, 'utf8')) as { tiles: string[] };
const one = { x: 100, y: 200, heading: 0.7, design: 1, wide: 16, deep: 4.5, tall: 21, top: 27.4, side: 1, lift: 0.4 };
const size = (f: Partial<typeof one>, lod: number) => { const b = new Builder(100, 200); front(b, { ...one, ...f }, lod); return b.size; };

describe('mall entrances', () => {
  it('get lighter farther away, and stay small', () => {
    expect(size({}, 0)).toBeLessThan(900);
    expect(size({}, 1)).toBeLessThan(size({}, 0));
    expect(size({}, 2)).toBeLessThan(200);
    expect(size({ tall: 0, side: 0, deep: 0, top: 9 }, 0)).toBeLessThan(size({}, 0));
  });
  it('keep the glass front below the name under the roof, and fit the wall', () => {
    for (const t of m.tiles) {
      const raw = gunzipSync(readFileSync(`${DIR}${t}.bin`)), s = parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
      s.p_kind.forEach((_, i) => {
        expect(s.p_top[i]).toBeGreaterThan(70); expect(s.p_top[i]).toBeLessThanOrEqual(280);
        if (s.p_tall[i]) expect(s.p_tall[i]).toBeLessThanOrEqual(s.p_top[i] - 63);
        expect(s.p_wide[i]).toBeGreaterThan(50); expect(s.p_wide[i]).toBeLessThanOrEqual(160);
        expect([0, 24, 34, 45]).toContain(s.p_deep[i]);
        expect(s.p_side[i]).toBeLessThanOrEqual(2);
      });
    }
  });
});
