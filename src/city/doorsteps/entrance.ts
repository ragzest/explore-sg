import type { Builder } from '../build';
import { at } from '../furniture/round';
import { CELL } from '../sheet';
import type { Spot } from '../types';

/** Steps, a ramp and a short path where people walk into a void deck. The same sizes as in pipeline/city/doorsteps.py, in metres. */
const WIDE = 1.8, RAMP = 1.3, TREAD = 0.3, SLOPE = 12, PATH = 1.5, BRICK = 0.11;
/** Depth of the landing, and of the one where people of the part `people` walk in. */
export const DEEP = 1.4, SHORT = 0.3;
type V3 = [number, number, number];
const CONCRETE = '#b7b2a6', STEEL = '#aeb4b6', BRICKS = '#9c4f3d';

/** A round bar between two points, drawn with four sides. */
function bar(b: Builder, p: V3, q: V3, r: number) {
  const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, n = [-dy / l, dx / l];
  const c = (v: V3, i: number, j: number): V3 => [v[0] + n[0] * r * i, v[1] + n[1] * r * i, v[2] + r * j];
  for (const [i, j, k, m] of [[1, -1, 1, 1], [-1, 1, -1, -1], [1, 1, -1, 1], [-1, -1, 1, -1]]) b.quad(c(p, i, j), c(q, i, j), c(q, k, m), c(p, k, m), [n[0] * (i + k) / 2, n[1] * (i + k) / 2, (j + m) / 2]);
}
/** Two handrails on posts, along points that are given with the height of the floor there. */
function rail(b: Builder, heading: number, line: V3[]) {
  b.paint(STEEL);
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1], line[i]], long = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(long / 1.5));
    for (const h of [0.55, 0.9]) bar(b, [p[0], p[1], p[2] + h], [q[0], q[1], q[2] + h], 0.02);
    for (let k = i > 1 ? 1 : 0; k <= n; k++) { const f = k / n, z = p[2] + (q[2] - p[2]) * f; b.box(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, heading, 0.045, 0.045, z, z + 0.9); }
  }
}

/** `ramp` is its length, negative to the left. Everything stands on the ground, `rise` metres below the floor at the wall. */
export function entrance(b: Builder, s: Spot, near: boolean, deep: number, rise: number, steps: number, path: number, ramp: number) {
  const q = (r: number, f: number, z: number): V3 => [...at(s, r, f), z], out: V3 = [Math.sin(s.heading), Math.cos(s.heading), 0], right: V3 = [out[1], -out[0], 0];
  const riser = 0.15, end = steps ? deep + (steps - 1) * TREAD : 0;
  if (steps) {
    b.paint(CONCRETE); b.post(...at(s, 0, deep / 2 - 0.03), s.heading, WIDE, deep + 0.06, rise);
    for (let k = 1; k < steps; k++) b.post(...at(s, 0, deep + (k - 0.5) * TREAD), s.heading, WIDE, TREAD, rise - k * riser);
    if (near) { // a darker strip along the edge of every step, and studs that warn people who cannot see them
      b.paint('#6f6a60'); for (let k = 0; k < steps; k++) { const f = deep + k * TREAD, z = rise - k * riser + 0.004; b.quad(q(-WIDE / 2, f - 0.05, z), q(WIDE / 2, f - 0.05, z), q(WIDE / 2, f, z), q(-WIDE / 2, f, z), [0, 0, 1]); }
      b.paint('#d8ad35'); if (deep > 0.5) b.quad(q(-WIDE / 2, deep - 0.42, rise + 0.004), q(WIDE / 2, deep - 0.42, rise + 0.004), q(WIDE / 2, deep - 0.12, rise + 0.004), q(-WIDE / 2, deep - 0.12, rise + 0.004), [0, 0, 1], CELL.glazed);
    }
  }
  const way = Math.sign(ramp), long = Math.abs(ramp), from = (way * WIDE) / 2, to = from + ramp, foot = rise - long / SLOPE, inner = deep - RAMP;
  if (ramp) {
    b.paint(CONCRETE);
    b.quad(q(from, inner, rise), q(to, inner, foot), q(to, deep, foot), q(from, deep, rise), [right[0] * way / SLOPE, right[1] * way / SLOPE, 1]);
    // Its sides are cut into pieces that follow the ground
    const n = Math.max(1, Math.round(long / 2));
    for (const [f, k] of [[inner, -1], [deep, 1]]) for (let i = 0; i < n; i++) {
      const r0 = from + (ramp * i) / n, r1 = from + (ramp * (i + 1)) / n, z = (r: number) => rise - Math.abs(r - from) / SLOPE;
      b.side(at(s, r0, f), at(s, r1, f), z(r0), z(r1), [out[0] * k, out[1] * k, 0]);
    }
    if (near) { // a kerb on the open side, and a landing at the foot
      const c = (r: number, f: number, up: number): V3 => q(r, f, rise - Math.abs(r - from) / SLOPE + up);
      b.quad(c(from, deep - 0.08, 0.07), c(to, deep - 0.08, 0.07), c(to, deep, 0.07), c(from, deep, 0.07), [0, 0, 1]);
      b.quad(c(from, deep - 0.08, 0), c(to, deep - 0.08, 0), c(to, deep - 0.08, 0.07), c(from, deep - 0.08, 0.07), [-out[0], -out[1], 0]);
      b.quad(c(from, deep, -0.02), c(to, deep, -0.02), c(to, deep, 0.07), c(from, deep, 0.07), out);
    }
    b.paint('#aaa598'); b.quad(q(to, inner, 0.04), q(to + way, inner, 0.04), q(to + way, deep, 0.04), q(to, deep, 0.04), [0, 0, 1], undefined, true);
  }
  if (near && steps && (rise > 0.4 || ramp)) {
    const low = Math.max(0, steps - 1), down = (r: number): V3[] => [q(r, 0.1, rise), q(r, deep - 0.05, rise), q(r, end - 0.05, rise - low * riser)];
    for (const k of [-1, 1]) if (k !== way) rail(b, s.heading, down(k * (WIDE / 2 - 0.05)));
    if (ramp) {
      rail(b, s.heading, [q(from + way * 0.05, deep - 0.04, rise), q(to, deep - 0.04, foot)]);
      if (inner > 0) rail(b, s.heading, [q(from + way * 0.3, inner + 0.04, rise - 0.3 / SLOPE), q(to, inner + 0.04, foot)]);
      if (steps > 1) rail(b, s.heading, [q(from - way * 0.05, deep + 0.02, rise), q(from - way * 0.05, end - 0.05, rise - low * riser)]);
    }
  }
  if (path > 0.05) { // laid on the ground, a metre at a time
    const n = Math.max(1, Math.round(path / (near ? 1.2 : 4))), g = (r: number, k: number, z: number): V3 => q(r, end + (path * k) / n, z), w = PATH / 2, up: V3 = [0, 0, 1];
    for (let k = 0; k < n; k++) {
      b.paint(k % 2 && near ? '#b1aca0' : '#aca79b'); b.quad(g(-w, k, 0.045), g(w, k, 0.045), g(w, k + 1, 0.045), g(-w, k + 1, 0.045), up, undefined, true);
      if (near) for (const e of [-1, 1]) {
        const m = Math.max(1, Math.round(path / n / 0.24));
        for (let i = 0; i < m; i++) { b.paint(i % 2 ? BRICKS : '#88412f'); b.quad(g(e * w, k + i / m, 0.07), g(e * (w + BRICK), k + i / m, 0.07), g(e * (w + BRICK), k + (i + 1) / m, 0.07), g(e * w, k + (i + 1) / m, 0.07), up, undefined, true); }
      }
    }
  }
}
