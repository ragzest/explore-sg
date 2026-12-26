import type { Builder, Uv } from '../build';
import { CELL } from '../sheet';

export type P3 = readonly [number, number, number];
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A square of plain grain from the picture of a path, between two of its joints. Tinted, it is grass, rubber or washed pebbles. */
const [pl, po, pr, pt] = CELL.path;
export const GRAIN: Uv = [pl + (pr - pl) * 0.008, po + (pt - po) * 0.02, pl + (pr - pl) * 0.242, pt - (pt - po) * 0.02];

/** One step of cutting a polygon: the part of it on one side of a line. The last two numbers of a point are its place on the surface. */
type Q = [number, number, number, number, number];
function half(p: Q[], axis: 3 | 4, at: number, keep: 1 | -1) {
  const out: Q[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], da = (a[axis] - at) * keep, db = (b[axis] - at) * keep;
    if (da >= 0) out.push(a);
    if (da > 0 !== db > 0 && da !== db) { const t = da / (da - db); out.push(a.map((v, k) => v + (b[k] - v) * t) as Q); }
  });
  return out;
}

/**
 * A flat polygon covered with a picture that repeats every `w` by `h` metres, upright along the slope, mirrored each time.
 * `n` is the side it is seen from.
 */
export function tiled(b: Builder, corners: P3[], n: P3, uv: Uv, w: number, h: number) {
  // Along the eaves, and up the slope
  const flat = Math.hypot(n[0], n[1]) < 0.05, u: P3 = flat ? [1, 0, 0] : unit([-n[1], n[0], 0]), v = flat ? [0, 1, 0] as P3 : cross(n, u);
  const at: Q[] = corners.map((p) => [...p, dot(p, u) / w, dot(p, v) / h]), us = at.map((p) => p[3]), vs = at.map((p) => p[4]);
  for (let i = Math.floor(Math.min(...us) + 1e-6); i < Math.max(...us) - 1e-6; i++) {
    const col = half(half(at, 3, i, 1), 3, i + 1, -1);
    for (let j = Math.floor(Math.min(...vs) + 1e-6); j < Math.max(...vs) - 1e-6; j++) {
      const p = half(half(col, 4, j, 1), 4, j + 1, -1);
      const map = (q: Q): [number, number] => { const s = q[3] - i, t = q[4] - j; return [uv[0] + (uv[2] - uv[0]) * (i & 1 ? 1 - s : s), uv[1] + (uv[3] - uv[1]) * (j & 1 ? 1 - t : t)]; };
      const xyz = (q: Q): P3 => [q[0], q[1], q[2]];
      for (let k = 2; k < p.length; k++) b.tri(xyz(p[0]), xyz(p[k - 1]), xyz(p[k]), n, [map(p[0]), map(p[k - 1]), map(p[k])]);
    }
  }
}
