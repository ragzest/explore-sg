import type * as THREE from 'three';
import { spills } from '../engine/halos';
import { U } from '../engine/materials';
import type { City } from './types';

/**
 * Lets something a part draws shine on the pavement at night while it is in the city, as the ground floors of the base map do
 * (src/engine/spill.ts). `at` holds x, y pairs in scene metres, `power` is 1 for the middle of a street lamp's pool.
 */
export function glow(o: THREE.Object3D, city: City, at: number[], power: number) {
  let out: (() => void) | undefined;
  o.addEventListener('added', () => {
    out?.();
    const list = new Float32Array(at.length * 2);
    for (let i = 0; i < at.length; i += 2) list.set([at[i], city.ground(at[i], at[i + 1]) / (U.uLift.value || 1), -at[i + 1], power], i * 2);
    out = spills(list);
  });
  o.addEventListener('removed', () => { out?.(); out = undefined; });
}
