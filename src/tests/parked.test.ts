import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MODELS, model } from '../city/traffic/models';
import { parseContainer } from '../data/container';

const dir = new URL('../../public/city/parked/', import.meta.url), manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));
const tile = (k: string) => { const b = gunzipSync(readFileSync(new URL(`${k}.bin`, dir))); return parseContainer(new Uint8Array(b).buffer as ArrayBuffer); };

describe('parking lots', () => {
  it('have the sizes URA gives them', () => {
    let n = 0, cars = 0, usual = 0, shut = 0;
    for (const k of manifest.tiles) {
      const t = tile(k);
      for (let i = 0; i < t.p_kind.length; i++) {
        n++; shut += t.p_shut[i];
        expect(t.p_long[i] / 10).toBeGreaterThanOrEqual(t.p_wide[i] / 20 - 0.1);
        if (t.p_kind[i] === 0) { cars++; if (Math.abs(t.p_wide[i] / 20 - 2.4) < 0.2 && Math.abs(t.p_long[i] / 10 - 5) < 0.7) usual++; }
      }
    }
    expect(n).toBe(manifest.count);
    expect(usual / cars).toBeGreaterThan(0.9);
    expect(shut / n).toBeLessThan(0.25);
  });
});

describe('vehicle models', () => {
  it('stay inside their budget and stand on the road', () => {
    for (const name of Object.keys(MODELS) as (keyof typeof MODELS)[]) for (const close of [false, true]) {
      const g = model(name, close), b = g.boundingBox!;
      expect(g.getAttribute('position').count / 3, name).toBeLessThan(close ? 12000 : 1400);
      expect(Math.abs(b.min.y), name).toBeLessThan(0.05);
    }
  });
});
