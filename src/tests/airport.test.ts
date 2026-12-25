import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SHAPES, aircraft, type Plane } from '../city/airport/aircraft';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { place, timetables } from '../city/airport/flights';
import { parseContainer } from '../data/container';
import { VEHICLES } from '../city/airport/vehicles';

const size = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return { box: g.boundingBox!, triangles: g.index!.count / 3 }; };

describe('airport models', () => {
  // Published length, span and height in metres. The models stand in for a family of types, so allow a few percent
  const real: Record<Plane, [number, number, number]> = { narrow: [37.6, 35.8, 11.8], wide: [66.8, 64.8, 17.1], super: [72.7, 79.8, 24.1], freighter: [70.6, 64.4, 19.4], prop: [27.2, 27.1, 7.65], jet: [24, 23, 6.9], light: [8.2, 11, 2.1] };
  for (const k of Object.keys(SHAPES) as Plane[]) it(`${k} has real dimensions, wheels on the ground and few triangles`, () => {
    const { box, triangles } = size(aircraft(k, 2)), [length, span, height] = real[k];
    expect(Math.abs(box.max.z - box.min.z - length) / length).toBeLessThan(0.07);
    expect(Math.abs(box.max.x - box.min.x - span) / span).toBeLessThan(0.07);
    expect(Math.abs(box.max.y - height) / height).toBeLessThan(0.08);
    expect(Math.abs(box.min.y)).toBeLessThan(0.1);
    expect(triangles).toBeLessThan(3500);
    expect(size(aircraft(k, 0)).triangles).toBeLessThan(500);
  });
  it('vehicles stand on the ground and stay light', () => {
    for (const g of Object.values(VEHICLES)) { const { box, triangles } = size(g); expect(Math.abs(box.min.y)).toBeLessThan(0.05); expect(triangles).toBeLessThan(650); }
  });
});

describe('moving aircraft', () => {
  const raw = gunzipSync(readFileSync('public/city/airport/flights.bin')), loops = timetables(parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer));
  it('never meet, for an hour', () => {
    let least = Infinity;
    for (let t = 0; t < 3600; t += 2) {
      const all = loops.flatMap((l) => Array.from({ length: l.count }, (_, i) => place(l, t, i)));
      for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) least = Math.min(least, Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y, 3 * (all[i].up - all[j].up)));
    }
    expect(least).toBeGreaterThan(120);
  });
  it('move without jumps, and turn the way they go', () => {
    for (const l of loops) for (let t = 6; t < l.seconds - 7; t += 0.5) {
      const a = place(l, t - l.start, 0), b = place(l, t - l.start + 0.5, 0), d = Math.hypot(b.x - a.x, b.y - a.y);
      expect(d).toBeLessThan(56);
      if (d > 1.5) expect(Math.cos(Math.atan2(b.x - a.x, b.y - a.y) - a.heading)).toBeGreaterThan(0.75);
    }
  });
});
