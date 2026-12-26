import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HULLS, buildBoat } from '../travel/modes/boats';
import type { BoatKind } from '../data/waters';

describe('boats', () => {
  for (const kind of Object.keys(HULLS) as BoatKind[]) it(`${kind} fits the hull that keeps it clear of banks and other boats`, () => {
    const { root } = buildBoat(kind), box = new THREE.Box3().setFromObject(root), hull = HULLS[kind];
    let triangles = 0, calls = 0;
    root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { triangles += m.geometry.getAttribute('position').count / 3; calls++; } });
    // Fenders may touch the bank
    expect(Math.max(box.max.x, -box.min.x)).toBeLessThan(hull.beam + 0.3);
    expect(Math.max(box.max.z, -box.min.z)).toBeLessThan(hull.length + 0.45);
    expect(box.min.y).toBeLessThan(-0.2); // reaches into the water
    expect(triangles, 'triangles').toBeLessThan(16000); expect(calls, 'calls').toBeLessThan(36);
  });
  it('carries passengers on the other bumboats within what a boat may draw', () => {
    const count = (crew: boolean) => { let n = 0; buildBoat('bumboat', crew).root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) n += m.geometry.getAttribute('position').count / 3; }); return n; };
    const triangles = count(true), plain = count(false);
    expect(triangles).toBeGreaterThan(plain); expect(triangles).toBeLessThan(18000);
  });
});
