import type { Builder } from '../build';
import type { Spot } from '../types';
import { at, round } from './round';

/** A Singapore street hydrant: a red post on a concrete base, a square head and an outlet with a chain on either side. After photos of Merchant Road and an HDB block. */
export function hydrant(b: Builder, s: Spot, near: boolean) {
  const { x, y, heading } = s, part = (r: number, f: number, w: number, d: number, z0: number, z1: number) => { const [u, v] = at(s, r, f); b.box(u, v, heading, w, d, z0, z1, true); };
  if (near) { b.paint('#aaa69b'); b.post(x, y, heading, 0.6, 0.6, 0.05); }
  b.paint('#ad2a2b');
  round(b, x, y, near ? [[0.15, 0.05], [0.15, 0.08], [0.085, 0.1], [0.085, 0.66], [0.1, 0.67]] : [[0.1, 0], [0.09, 0.66]], near ? 12 : 6);
  part(0, 0, 0.21, 0.2, 0.66, 0.8);
  if (!near) { part(0, 0, 0.52, 0.12, 0.68, 0.78); return; }
  round(b, x, y, [[0.14, 0.8], [0.11, 0.84], [0.04, 0.88], [0.035, 0.91], [0.015, 0.92]], 8, heading + Math.PI / 8);
  // Outlets: eight-sided tubes with a collar and a cap, lying across the head
  const [ax, ay] = [Math.cos(heading), -Math.sin(heading)], [fx, fy] = [Math.sin(heading), Math.cos(heading)];
  const ring = (r: number, u: number, k: number): [number, number, number] => { const a = (k * Math.PI) / 4; return [x + ax * u + fx * Math.cos(a) * r, y + ay * u + fy * Math.cos(a) * r, 0.73 + Math.sin(a) * r]; };
  for (const o of [-1, 1]) {
    const steps = [[0.055, 0.1], [0.055, 0.17], [0.07, 0.175], [0.07, 0.25], [0.028, 0.255], [0.028, 0.29]];
    for (let i = 0; i + 1 < steps.length; i++) for (let k = 0; k < 8; k++) {
      const [r0, u0] = steps[i], [r1, u1] = steps[i + 1], a = ((k + 0.5) * Math.PI) / 4, flat = Math.abs(u1 - u0) < 0.01, n: [number, number, number] = flat ? [ax * o * Math.sign(r0 - r1), ay * o * Math.sign(r0 - r1), 0] : [fx * Math.cos(a), fy * Math.cos(a), Math.sin(a)];
      b.quad(ring(r0, u0 * o, k), ring(r0, u0 * o, k + 1), ring(r1, u1 * o, k + 1), ring(r1, u1 * o, k), n);
    }
    // The chain, as links that hang from the cap to the post
    for (let k = 0; k < 6; k++) { const t = (k + 0.5) / 6; part(o * (0.21 - t * 0.11), 0.075 * (1 - t), k % 2 ? 0.012 : 0.028, k % 2 ? 0.028 : 0.012, 0.66 - Math.sin(t * Math.PI * 0.72) * 0.17 - 0.02, 0.66 - Math.sin(t * Math.PI * 0.72) * 0.17 + 0.02); }
  }
}
