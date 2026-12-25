import earcut from 'earcut';
import type { Builder, Uv } from '../build';
import { CELL } from '../sheet';

/** The kinds in pipeline/city/pools.py. */
export const DECK = 0, EDGE = 1, LOUNGER = 2, SHADE = 3, LADDER = 4, RING = 5, LANE = 6;
/** Heights above the ground in metres. The water is the ground itself. */
const FLOOR = 0.1, RIM = 0.13, GRID = 8;
type P2 = [number, number];
type V3 = [number, number, number];
const TILE = ['#e4d6bd', '#ffffff', '#d9d6cf', '#cfd0d2', '#f2ead9'], STONE = ['#efe9dc', '#dcd7cc', '#f4f2ec', '#c9bda8', '#e6e2d8'], CLOTH = ['#f4f1e8', '#e9dfc8', '#f4f1e8', '#3f6f86', '#f4f1e8'], CANVAS = ['#f3efe4', '#d9c9a4', '#2f6f7a', '#c65a3c', '#f3efe4'];

/** The part of a polygon on one side of a line along an axis. */
function clip(p: P2[], axis: 0 | 1, at: number, keep: 1 | -1) {
  const out: P2[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], da = (a[axis] - at) * keep, db = (b[axis] - at) * keep;
    if (da >= 0) out.push(a);
    if (da > 0 !== db > 0 && da !== db) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  return out;
}

/** Where each hole begins in the list of all corners. */
const starts = (rings: P2[][]) => { let n = 0; return rings.slice(1).map((_, i) => (n += rings[i].length)); };

/** The floor around a pool, in tiles or in timber. The first ring is its outside, the others are the pools in it. */
export function deck(b: Builder, rings: P2[][], look: number, far: boolean) {
  const all = rings.flat(), wood = look === 3, uv: Uv = wood ? CELL.timber : CELL.floor, high = wood ? GRID / 8 : GRID / 4;
  const t = earcut(all.flat(), starts(rings));
  b.paint(TILE[look]);
  for (let i = 0; i < t.length; i += 3) {
    const tri = [all[t[i]], all[t[i + 1]], all[t[i + 2]]];
    if (far) { b.tri([...tri[0], FLOOR], [...tri[1], FLOOR], [...tri[2], FLOOR], [0, 0, 1], undefined, true); continue; }
    const lo = [0, 1].map((k) => Math.min(...tri.map((p) => p[k]))), hi = [0, 1].map((k) => Math.max(...tri.map((p) => p[k])));
    for (let gx = Math.floor(lo[0] / GRID); gx * GRID < hi[0]; gx++) for (let gy = Math.floor(lo[1] / high); gy * high < hi[1]; gy++) {
      const p = clip(clip(clip(clip(tri, 0, gx * GRID, 1), 0, (gx + 1) * GRID, -1), 1, gy * high, 1), 1, (gy + 1) * high, -1);
      const map = ([x, y]: P2): P2 => [uv[0] + (uv[2] - uv[0]) * (x / GRID - gx), uv[1] + (uv[3] - uv[1]) * (y / high - gy)];
      for (let k = 2; k < p.length; k++) b.tri([...p[0], FLOOR], [...p[k - 1], FLOOR], [...p[k], FLOOR], [0, 0, 1], [map(p[0]), map(p[k - 1]), map(p[k])], true);
    }
  }
  if (far) return;
  b.paint(STONE[look]); // the step down to the ground
  walls(b, rings[0], 0, FLOOR);
}
/** Upright faces along a ring, looking away from the shape: outlines run against the clock and holes with it. */
function walls(b: Builder, ring: P2[], z0: number, z1: number) {
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; b.quad([...p, z0], [...q, z0], [...q, z1], [...p, z1], [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0], undefined, true); });
}

/** The stone rim of a pool. Tiles run down to the water on its inside, which is a hole unless a path or a road cuts through the rim. */
export function rim(b: Builder, rings: P2[][], look: number, far: boolean) {
  const all = rings.flat(), t = earcut(all.flat(), starts(rings));
  b.paint(STONE[look]);
  for (let i = 0; i < t.length; i += 3) b.tri([...all[t[i]], RIM], [...all[t[i + 1]], RIM], [...all[t[i + 2]], RIM], [0, 0, 1], undefined, true);
  if (far) return;
  rings.forEach((r, i) => { b.paint(i ? '#3d8fb0' : STONE[look]); walls(b, r, 0, RIM); });
}

/** What stands beside the water. `turn` looks towards it. */
export function thing(b: Builder, kind: number, x: number, y: number, turn: number, look: number, long: number, far: boolean) {
  const f = [Math.sin(turn), Math.cos(turn)], r = [f[1], -f[0]], at = (u: number, v: number, z: number): V3 => [x + r[0] * u + f[0] * v, y + r[1] * u + f[1] * v, z];
  const box = (u: number, v: number, w: number, d: number, z0: number, z1: number) => { const p = at(u, v, 0); b.box(p[0], p[1], turn, w, d, z0, z1); };
  b.at(x, y);
  if (kind === LOUNGER) {
    const z = FLOOR + 0.32;
    b.paint(CLOTH[look]);
    if (far) { b.quad(at(-0.33, -0.95, z), at(0.33, -0.95, z), at(0.33, 0.95, z), at(-0.33, 0.95, z), [0, 0, 1]); return; }
    box(0, 0.33, 0.66, 1.24, z - 0.05, z + 0.05);
    // The back is raised
    const lift = 0.42, s: V3 = [f[0] * 0.55, f[1] * 0.55, 0.83];
    b.quad(at(-0.33, -0.29, z + 0.05), at(0.33, -0.29, z + 0.05), at(0.33, -0.92, z + lift), at(-0.33, -0.92, z + lift), s);
    b.quad(at(-0.33, -0.29, z - 0.02), at(0.33, -0.29, z - 0.02), at(0.33, -0.92, z + lift - 0.07), at(-0.33, -0.92, z + lift - 0.07), [-s[0], -s[1], -s[2]]);
    b.paint(look === 3 ? '#7a5a3a' : '#8a8f90'); for (const u of [-0.28, 0.28]) for (const v of [-0.7, 0.8]) box(u, v, 0.05, 0.05, FLOOR, z - 0.05);
  } else if (kind === SHADE) {
    const z = FLOOR + 2.15, n = far ? 4 : 8, wide = 1.35;
    b.paint('#d9d6cc'); if (!far) box(0, 0, 0.06, 0.06, FLOOR, z + 0.5);
    b.paint(CANVAS[look]);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, c = ((k + 1) / n) * Math.PI * 2, m = (a + c) / 2, p = at(Math.sin(a) * wide, Math.cos(a) * wide, z), q = at(Math.sin(c) * wide, Math.cos(c) * wide, z), top = at(0, 0, z + 0.5), o = at(Math.sin(m) * 0.35, Math.cos(m) * 0.35, 0.94);
      b.tri(p, q, top, [o[0] - x, o[1] - y, 0.94]); if (!far) b.tri(p, q, top, [x - o[0], y - o[1], -0.94]);
    }
  } else if (far) return;
  else if (kind === LADDER) {
    b.paint('#d5dadc');
    for (const u of [-0.26, 0.26]) { box(u, 0.12, 0.05, 0.05, 0, 0.9); box(u, -0.42, 0.05, 0.05, RIM, 0.9); box(u, -0.15, 0.05, 0.59, 0.86, 0.91); }
  } else if (kind === RING) {
    b.paint('#f2f2ee'); box(0, 0, 0.07, 0.07, FLOOR, 1.5); box(0, 0.06, 0.62, 0.03, 0.85, 1.47);
    const n = 10; b.paint('#e0572b');
    for (let k = 0; k < n; k++) { const a = (k / n) * 6.2832, c = ((k + 1) / n) * 6.2832, p = (t: number, s: number) => at(Math.sin(t) * s, 0.085, 1.16 + Math.cos(t) * s); if (k % 5 === 0) b.paint('#ffffff'); else b.paint('#e0572b'); b.quad(p(a, 0.17), p(c, 0.17), p(c, 0.28), p(a, 0.28), [f[0], f[1], 0]); }
  } else if (kind === LANE) {
    const n = Math.max(1, Math.round(long / 5));
    for (let k = 0; k < n; k++) { const v = ((k + 0.5) / n - 0.5) * long; b.paint(k === 0 || k === n - 1 ? '#d8402f' : k % 2 ? '#f4f4f0' : '#2f6fb0'); b.at(...(at(0, v, 0).slice(0, 2) as P2)); box(0, v, 0.11, long / n - 0.04, 0.01, 0.07); }
  }
}
