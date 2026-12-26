import type * as THREE from 'three';
import { spills } from '../engine/halos';
import { U } from '../engine/materials';
import type { City } from './types';

/** Height of the ground without the stretch of the hills, as the lamp map wants it. */
export const flat = (city: City) => (x: number, y: number) => city.ground(x, y) / (U.uLift.value || 1);

/** Switches a light on while something is in the city. `on` gives back how to switch it off. */
export function lit(o: THREE.Object3D, on: () => () => void) {
  let out: (() => void) | undefined;
  o.addEventListener('added', () => { out?.(); out = on(); });
  o.addEventListener('removed', () => { out?.(); out = undefined; });
}

/**
 * Lets something a part draws shine on the pavement at night, as the ground floors of the base map do (src/engine/spill.ts).
 * `at` holds x, y pairs in scene metres, `power` is 1 for the middle of a street lamp's pool.
 */
export function glow(o: THREE.Object3D, city: City, at: number[], power: number) {
  const ground = flat(city);
  lit(o, () => {
    const list = new Float32Array(at.length * 2);
    for (let i = 0; i < at.length; i += 2) list.set([at[i], ground(at[i], at[i + 1]), -at[i + 1], power], i * 2);
    return spills(list);
  });
}
