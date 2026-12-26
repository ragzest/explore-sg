import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Builder } from '../city/build';
import { DEEP, entrance } from '../city/doorsteps/entrance';
import { doorways } from '../city/planting/turf';
import { parseContainer } from '../data/container';

const DIR = 'public/city/doorsteps/', m = JSON.parse(readFileSync(`${DIR}manifest.json`, 'utf8')) as { tiles: string[] };
const draw = (near: boolean, rise: number, steps: number, path: number, ramp: number) => {
  const b = new Builder(0, 0); b.at(0, 0); entrance(b, { x: 0, y: 0, heading: 0, kind: 1, i: 0 }, near, DEEP, rise, steps, path, ramp);
  const size = b.size, g = b.mesh(undefined as never).geometry; g.computeBoundingBox();
  return { size, box: g.boundingBox! };
};

describe('steps and ramps of void decks', () => {
  it('reaches the floor, and its handrails no higher than a person', () => {
    expect(draw(false, 0.6, 4, 0, 0).box.max.y).toBeCloseTo(0.6); expect(draw(true, 0.6, 4, 0, 7).box.max.y).toBeCloseTo(1.52, 1);
  });
  it('is long enough for a ramp of 1 in 12, on the side that is given', () => {
    expect(draw(false, 0.6, 4, 0, 7.2).box.max.x).toBeCloseTo(0.9 + 7.2 + 1); expect(draw(false, 0.6, 4, 0, -7.2).box.min.x).toBeCloseTo(-9.1);
  });
  it('stays light', () => { expect(draw(true, 1, 7, 8, 12).size).toBeLessThan(1600); expect(draw(false, 1, 7, 8, 12).size).toBeLessThan(130); });
  it('keeps grass off the steps, the path and the ramp', () => {
    const s = { p_kind: Uint8Array.from([1]), p_xy: Int16Array.from([0, 0]), p_turn: Uint16Array.from([0]), p_steps: Uint8Array.from([3]), p_path: Uint8Array.from([80]), p_ramp: Int16Array.from([-100]) };
    const [way, ramp] = doorways(s, 0, 0);
    expect(Math.max(...way.filter((_, i) => i % 2))).toBeCloseTo(6); expect(Math.min(...ramp.filter((_, i) => i % 2 === 0))).toBeCloseTo(-6.9);
  });
  it('holds believable steps and ramps', () => {
    for (const t of m.tiles) {
      const raw = gunzipSync(readFileSync(`${DIR}${t}.bin`)), s = parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
      s.p_kind.forEach((k, i) => { expect(k > 0).toBe(s.p_steps[i] > 0); expect(s.p_rise[i]).toBeLessThanOrEqual(150); expect(Math.abs(s.p_ramp[i])).toBeLessThanOrEqual(260); if (s.p_ramp[i]) expect(k).toBe(1); });
    }
  });
});
