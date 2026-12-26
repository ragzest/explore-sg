import * as THREE from 'three';
import type { Builder } from '../build';

/** Coordinates are scene metres, x east, y north, z up from the ground of each thing's anchor. */
export type P3 = [number, number, number];
export type P2 = [number, number];
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: P3): P3 => { const d = Math.hypot(...a) || 1; return [a[0] / d, a[1] / d, a[2] / d]; };

/** A bar of `n` sides between two points in the air. */
export function bar(b: Builder, a: P3, c: P3, r: number, n = 4) {
  const d = unit(sub(c, a)), s = unit(Math.abs(d[2]) > 0.95 ? cross(d, [1, 0, 0]) : cross(d, [0, 0, 1])), u = cross(s, d);
  const off = (k: number): P3 => { const t = ((k + 0.5) / n) * Math.PI * 2; return [s[0] * Math.cos(t) * r + u[0] * Math.sin(t) * r, s[1] * Math.cos(t) * r + u[1] * Math.sin(t) * r, s[2] * Math.cos(t) * r + u[2] * Math.sin(t) * r]; };
  for (let k = 0; k < n; k++) { const p = off(k), q = off(k + 1), add = (o: P3, e: P3): P3 => [o[0] + e[0], o[1] + e[1], o[2] + e[2]]; b.quad(add(a, p), add(a, q), add(c, q), add(c, p), unit(add(p, q))); }
}

/** Walls round an outline, whatever its direction. */
export function walls(b: Builder, ring: P3[], z0: number, z1: number) {
  ring.forEach((a, i) => { const c = ring[(i + 1) % ring.length], d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, n: P3 = [(c[1] - a[1]) / d, -(c[0] - a[0]) / d, 0]; if (z0 === 0) b.skirt([a[0], a[1]], [c[0], c[1]], z1, n); else b.quad([a[0], a[1], z0], [c[0], c[1], z0], [c[0], c[1], z1], [a[0], a[1], z1], n); });
}
export function lid(b: Builder, ring: P3[], z: number) {
  for (const t of THREE.ShapeUtils.triangulateShape(ring.map(([x, y]) => new THREE.Vector2(x, y)), [])) { const [p, q, r] = t.map((i): P3 => [ring[i][0], ring[i][1], z]); b.tri(p, q, r, [0, 0, 1]); }
}
