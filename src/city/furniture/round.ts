import type { Builder } from '../build';
import type { Spot } from '../types';
import { matters } from '../../travel/solids';

type P3 = [number, number, number];

/** A point relative to an item: `r` metres to the right of the way it faces, `f` metres forward. */
export const at = (s: Spot, r: number, f: number): [number, number] => [s.x + Math.cos(s.heading) * r + Math.sin(s.heading) * f, s.y - Math.sin(s.heading) * r + Math.cos(s.heading) * f];

/** A round body with `sides` faces: rings of [radius, height] from the bottom up, closed at the top. */
export function round(b: Builder, x: number, y: number, rings: readonly (readonly [number, number])[], sides: number, turn = 0) {
  const p = (r: number, z: number, k: number): P3 => { const a = turn + (k / sides) * Math.PI * 2; return [x + Math.sin(a) * r, y + Math.cos(a) * r, z]; };
  for (let i = 0; i + 1 < rings.length; i++) {
    const [r0, z0] = rings[i], [r1, z1] = rings[i + 1], l = Math.hypot(r0 - r1, z1 - z0) || 1, out = (z1 - z0) / l, up = (r0 - r1) / l;
    for (let k = 0; k < sides; k++) { const a = turn + ((k + 0.5) / sides) * Math.PI * 2; b.quad(p(r0, z0, k), p(r0, z0, k + 1), p(r1, z1, k + 1), p(r1, z1, k), [Math.sin(a) * out, Math.cos(a) * out, up]); }
  }
  const [r, z] = rings[rings.length - 1], wide = Math.max(...rings.map((q) => q[0]));
  // Hidden inside: what a rider runs into
  if (matters(rings[0][1], z)) b.column(x, y, wide * 0.6, rings[0][1], z - 0.05, 3);
  for (let k = 1; k + 1 < sides; k++) b.tri(p(r, z, 0), p(r, z, k), p(r, z, k + 1), [0, 0, 1]);
}
