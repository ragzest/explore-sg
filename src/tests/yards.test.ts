import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Builder } from '../city/build';
import { BAY, BAYS, BOXES, LONG, PALLETS, SKIP, baysOf, yard, type Yard } from '../city/yards/yard';
import { parseContainer } from '../data/container';

const DIR = 'public/city/yards/', m = JSON.parse(readFileSync(`${DIR}manifest.json`, 'utf8')) as { tiles: string[] };
const row: Yard = { x: 100, y: 200, heading: 0.7, kind: BAYS, n: 5, high: 0 };
const size = (kind: number, n: number, high: number, lod: number) => { const b = new Builder(100, 200); yard(b, { ...row, kind, n, high }, lod); return b.size; };

describe('factory yards', () => {
  it('puts the bays side by side in front of the wall', () => {
    const at = baysOf(row), out = (p: { x: number; y: number }) => Math.sin(0.7) * (p.x - 100) + Math.cos(0.7) * (p.y - 200);
    expect(at).toHaveLength(5);
    at.forEach((p, i) => { expect(out(p) - LONG / 2).toBeCloseTo(0.4); if (i) expect(Math.hypot(p.x - at[i - 1].x, p.y - at[i - 1].y)).toBeCloseTo(BAY); });
  });
  it('gets lighter farther away', () => {
    for (const [k, n, high] of [[BAYS, 5, 0], [BOXES, 1, 2]]) { expect(size(k, n, high, 1)).toBeLessThan(size(k, n, high, 0)); expect(size(k, n, high, 2)).toBeLessThan(size(k, n, high, 1)); }
    expect(size(BAYS, 6, 0, 0)).toBeLessThan(620); expect(size(BOXES, 1, 1, 0)).toBeLessThan(260); expect(size(BOXES, 1, 2, 2)).toBeLessThan(30);
  });
  it('holds rows of two to six bays and stacks of believable height', () => {
    for (const t of m.tiles) {
      const raw = gunzipSync(readFileSync(`${DIR}${t}.bin`)), s = parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
      s.p_kind.forEach((k, i) => {
        expect(k).toBeLessThanOrEqual(SKIP);
        if (k === BAYS) { expect(s.p_n[i]).toBeGreaterThanOrEqual(2); expect(s.p_n[i]).toBeLessThanOrEqual(6); } else expect(s.p_high[i]).toBeLessThanOrEqual(k === PALLETS ? 3 : 2 + (k === SKIP ? 1 : 0));
      });
    }
  });
});
