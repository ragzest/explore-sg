import { Builder } from '../build';
import { sheet } from '../sheet';
import type { Open } from '../types';

/** Running tracks and football fields. Kinds and units as in pipeline/city/fields.py. */
const TRACK = 0, STEP = 0.05, LANE = 1.22, UP = 0.05, WHITE = 0.09;
type P2 = readonly [number, number];
const RED = '#8d4a3e', LINE = '#e6e3da', PAINT = '#e9ede2';

/** The inward way at each corner of a ring that runs against the clock, long enough to keep a strip equally wide in bends. */
export function inward(ring: P2[]): P2[] {
  const n = ring.length, side = ring.map((p, i): P2 => { const q = ring[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(p[1] - q[1]) / l, (q[0] - p[0]) / l]; });
  return ring.map((_, i): P2 => { const a = side[(i + n - 1) % n], c = side[i], k = 1 / Math.max(0.5, 1 + a[0] * c[0] + a[1] * c[1]); return [(a[0] + c[0]) * k, (a[1] + c[1]) * k]; });
}

/** Lanes and the lines between them lie side by side, not on top of one another, so nothing flickers. */
function track(b: Builder, ring: P2[], lanes: number, lod: number) {
  const way = inward(ring), n = ring.length, at = (i: number, d: number) => [ring[i % n][0] + way[i % n][0] * d, ring[i % n][1] + way[i % n][1] * d, UP] as const;
  const strip = (from: number, to: number) => { for (let i = 0; i < n; i++) b.quad(at(i, from), at(i + 1, from), at(i + 1, to), at(i, to), [0, 0, 1], undefined, true); };
  if (lod) { b.paint(RED); strip(0, lanes * LANE); return; }
  for (let k = 0; k <= lanes; k++) {
    b.paint(LINE); strip(k * LANE, k * LANE + WHITE);
    if (k < lanes) { b.paint(RED); strip(k * LANE + WHITE, (k + 1) * LANE); }
  }
}

function field(b: Builder, x: number, y: number, heading: number, wide: number, long: number, lod: number) {
  const s = Math.sin(heading), c = Math.cos(heading), X = wide / 2, Y = long / 2, w = lod ? 0.1 : 0.06;
  const p = (u: number, v: number) => [x + c * u + s * v, y - s * u + c * v, UP] as const;
  /** A line on the ground, in pieces, so that it follows the land. */
  const line = (u0: number, v0: number, u1: number, v1: number) => {
    const l = Math.hypot(u1 - u0, v1 - v0), k = Math.max(1, Math.ceil(l / 7)), a = ((v1 - v0) / l) * w, o = (-(u1 - u0) / l) * w, at = (t: number, e: number) => p(u0 + ((u1 - u0) * t) / k + a * e, v0 + ((v1 - v0) * t) / k + o * e);
    for (let i = 0; i < k; i++) b.quad(at(i, -1), at(i, 1), at(i + 1, 1), at(i + 1, -1), [0, 0, 1], undefined, true);
  };
  const arc = (v: number, r: number, from: number, to: number, n: number) => { for (let i = 0; i < n; i++) { const a = from + ((to - from) * i) / n, e = from + ((to - from) * (i + 1)) / n; line(Math.cos(a) * r, v + Math.sin(a) * r, Math.cos(e) * r, v + Math.sin(e) * r); } };
  b.at(x, y).paint(PAINT);
  line(-X, -Y, X, -Y); line(X, -Y, X, Y); line(X, Y, -X, Y); line(-X, Y, -X, -Y); line(-X, 0, X, 0);
  const f = Math.min(1, long / 100, wide / 64), circle = lod ? 12 : 28;       // the marks of a small field are smaller
  arc(0, 9.15 * f, 0, Math.PI * 2, circle);
  for (const e of [-1, 1]) {
    for (const [half, deep] of [[20.16 * f, 16.5 * f], [9.16 * f, 5.5 * f]]) { line(-half, e * Y, -half, e * (Y - deep)); line(-half, e * (Y - deep), half, e * (Y - deep)); line(half, e * (Y - deep), half, e * Y); }
    const a = Math.acos(5.5 / 9.15); arc(e * (Y - 11 * f), 9.15 * f, e > 0 ? -Math.PI / 2 - a : Math.PI / 2 - a, e > 0 ? -Math.PI / 2 + a : Math.PI / 2 + a, lod ? 3 : 8);
    // A goal, 7.32 by 2.44 m on a full field
    const g = f > 0.75 ? 3.66 : 2.5, h = f > 0.75 ? 2.44 : 2, [gx, gy] = p(0, e * Y);
    b.at(gx, gy).paint('#f1f1ec');
    for (const k of [-1, 1]) { const [a0, a1] = p(k * g, e * Y); b.box(a0, a1, heading, 0.12, 0.12, 0, h + 0.06); if (!lod) { const [q0, q1] = p(k * g, e * (Y + 0.8)); b.box(q0, q1, heading, 0.05, 1.6, 0.02, 0.07); } }
    b.box(gx, gy, heading, 2 * g, 0.12, h - 0.06, h + 0.06, true);
    b.paint(PAINT);
  }
}

const open: Open = async (city) => {
  const material = await sheet();
  let outlines: Promise<{ xy: ArrayLike<number>; n: ArrayLike<number>; start: number[] }> | undefined;
  return {
    get rings() { return city.riding ? [150, 500] : [500, 2600]; },
    async block(spots, tile, lod) {
      const o = await (outlines ??= city.load('rings.bin').then((s) => { let sum = 0; return { xy: s.r_xy, n: s.r_n, start: Array.from(s.r_n, (k) => (sum += k) - k) }; }));
      const b = new Builder(spots[0].x, spots[0].y);
      for (const s of spots) {
        if (s.kind === TRACK) { const f = tile.c_a[s.i]; b.at(s.x, s.y); track(b, Array.from({ length: o.n[f] }, (_, k): P2 => [s.x + o.xy[(o.start[f] + k) * 2] * STEP, s.y + o.xy[(o.start[f] + k) * 2 + 1] * STEP]), tile.c_b[s.i], lod); }
        else field(b, s.x, s.y, s.heading + (tile.p_turn[s.i] / 25600) * 2 * Math.PI, tile.c_a[s.i] * STEP, tile.c_b[s.i] * STEP, lod);
      }
      return b.mesh(material, false);
    },
  };
};
export default open;
