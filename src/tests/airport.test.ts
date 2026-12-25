import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SHAPES, aircraft, type Plane } from '../city/airport/aircraft';
import { VEHICLES } from '../city/airport/vehicles';

const size = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return { box: g.boundingBox!, triangles: g.index!.count / 3 }; };

describe('airport models', () => {
  // Published length, span and height in metres. The models stand in for a family of types, so allow a few percent
  const real: Record<Plane, [number, number, number]> = { narrow: [37.6, 35.8, 11.8], wide: [66.8, 64.8, 17.1], super: [72.7, 79.8, 24.1], freighter: [70.6, 64.4, 19.4], prop: [27.2, 27.1, 7.65], jet: [24, 23, 6.9], light: [8.2, 11, 2.1] };
  for (const k of Object.keys(SHAPES) as Plane[]) it(`${k} has real dimensions, wheels on the ground and few triangles`, () => {
    const { box, triangles } = size(aircraft(k, true)), [length, span, height] = real[k];
    expect(Math.abs(box.max.z - box.min.z - length) / length).toBeLessThan(0.07);
    expect(Math.abs(box.max.x - box.min.x - span) / span).toBeLessThan(0.07);
    expect(Math.abs(box.max.y - height) / height).toBeLessThan(0.08);
    expect(Math.abs(box.min.y)).toBeLessThan(0.1);
    expect(triangles).toBeLessThan(3500);
    expect(size(aircraft(k, false)).triangles).toBeLessThan(500);
  });
  it('vehicles stand on the ground and stay light', () => {
    for (const g of Object.values(VEHICLES)) { const { box, triangles } = size(g); expect(Math.abs(box.min.y)).toBeLessThan(0.05); expect(triangles).toBeLessThan(650); }
  });
});
