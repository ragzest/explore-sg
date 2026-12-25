import earcut from 'earcut';
import type { Builder, Uv } from '../build';
import type { Solid } from '../../travel/solids';
import { UV } from './atlas';

export type P3 = readonly [number, number, number];
const STEEL = '#b9bec1', DARK = '#3a3f43', ROPE = '#3b4a63';
/** Posts, panels, roofs and slides of each colour scheme. */
export const SCHEMES = [['#2f6fb0', '#f0b72f', '#d8402f'], ['#e07b2c', '#3b9a8f', '#f2c838'], ['#5a9a3c', '#e9a13b', '#3c74b8'], ['#c8372d', '#f3c13a', '#2f73b5'], ['#7a5a40', '#8fb04a', '#d98b3a'], ['#4b4f8f', '#e56a54', '#5bb0b8'], ['#5d676d', '#e58a2d', '#5d676d'], ['#3f6d57', '#d9d4c6', '#3f6d57']];

/** Draws play equipment in its own frame: u to the right, v to the front, z up, in metres. */
export class Pen {
  readonly solids: Solid[] = [];
  private x = 0; private y = 0; private s = 0; private c = 1;
  /** `far` leaves out what nobody sees from 150 m away. */
  constructor(readonly b: Builder, readonly far: boolean) {}
  at(x: number, y: number, heading: number) { this.x = x; this.y = y; this.s = Math.sin(heading); this.c = Math.cos(heading); this.b.at(x, y); return this; }
  p([u, v, z]: P3): P3 { return [this.x + this.c * u + this.s * v, this.y - this.s * u + this.c * v, z]; }
  n([u, v, z]: P3): P3 { return [this.c * u + this.s * v, -this.s * u + this.c * v, z]; }
  get heading() { return Math.atan2(this.s, this.c); }
  /** Something a rider cannot pass. */
  solid(u: number, v: number, w: number, l: number, z0: number, z1: number) { const [x, y] = this.p([u, v, 0]); this.solids.push({ x, y, heading: this.heading, w, l, z0, z1 }); }

  slab(u: number, v: number, w: number, l: number, z0: number, z1: number) { const [x, y] = this.p([u, v, 0]); this.b.box(x, y, this.heading, w, l, z0, z1, true); }
  /** A flat piece that is seen from both sides. */
  sheet(a: P3, b: P3, c: P3, d: P3, uv?: Uv) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1;
    const m = this.n([n[0] / l, n[1] / l, n[2] / l]), q = [a, b, c, d].map((v) => this.p(v));
    this.b.quad(q[0], q[1], q[2], q[3], m, uv); this.b.quad(q[0], q[1], q[2], q[3], [-m[0], -m[1], -m[2]], uv);
  }
  /** A round bar. One that starts on the ground stands on its own bit of it, so that no leg hangs in the air on a slope. */
  tube(a: P3, b: P3, r: number, sides = 6, r2 = r) {
    if (this.far) { if (r < 0.03) return; sides = 3; }
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, w = d.map((v) => v / l), own = a[2] <= 0;
    const t = Math.abs(w[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], e0 = [w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]], k = Math.hypot(...e0), e = e0.map((v) => v / k);
    const f = [w[1] * e[2] - w[2] * e[1], w[2] * e[0] - w[0] * e[2], w[0] * e[1] - w[1] * e[0]];
    const dir = (i: number): P3 => { const g = (i / sides) * Math.PI * 2, p = Math.cos(g), q = Math.sin(g); return [e[0] * p + f[0] * q, e[1] * p + f[1] * q, e[2] * p + f[2] * q]; };
    const on = (o: P3, n: P3, q: number) => this.p([o[0] + n[0] * q, o[1] + n[1] * q, Math.max(0, o[2] + n[2] * q)]);
    for (let i = 0; i < sides; i++) { const g = dir(i), h = dir(i + 1); this.b.quad(on(a, g, r), on(a, h, r), on(b, h, r2), on(b, g, r2), this.n(dir(i + 0.5)), undefined, own); }
  }
  path(points: P3[], r: number, sides = 6) { for (let i = 1; i < points.length; i++) this.tube(points[i - 1], points[i], r, sides); }
  ring(o: P3, r: number, thick: number, n = 12, upright = false) {
    const at = (i: number): P3 => { const a = (i / n) * Math.PI * 2; return upright ? [o[0] + Math.cos(a) * r, o[1], o[2] + Math.sin(a) * r] : [o[0] + Math.cos(a) * r, o[1] + Math.sin(a) * r, o[2]]; };
    for (let i = 0; i < n; i++) this.tube(at(i), at(i + 1), thick, 4);
  }
  disc(u: number, v: number, z: number, r: number, thick: number, n = 14) {
    const at = (i: number, h: number) => { const a = (i / n) * Math.PI * 2; return this.p([u + Math.cos(a) * r, v + Math.sin(a) * r, h]); }, mid = this.p([u, v, z]);
    for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; this.b.tri(mid, at(i, z), at(i + 1, z), [0, 0, 1]); this.b.quad(at(i, z - thick), at(i + 1, z - thick), at(i + 1, z), at(i, z), this.n([Math.cos(a), Math.sin(a), 0])); }
  }
  /** A side view (v, z), so many metres thick around u. */
  cut(side: [number, number][], u: number, thick: number, uv?: Uv) {
    const flat = side.flat(), t = earcut(flat), at = (i: number, s: number) => this.p([u + (s * thick) / 2, side[i][0], side[i][1]]);
    const zs = side.map((p) => p[1]), vs = side.map((p) => p[0]), v0 = Math.min(...vs), size = Math.max(Math.max(...vs) - v0, Math.max(...zs));
    const map = uv && ((i: number): [number, number] => [uv[0] + (uv[2] - uv[0]) * (side[i][0] - v0) / size, uv[1] + (uv[3] - uv[1]) * side[i][1] / size]);
    for (const s of [-1, 1]) for (let i = 0; i < t.length; i += 3) this.b.tri(at(t[i], s), at(t[i + 1], s), at(t[i + 2], s), this.n([s, 0, 0]), map && [map(t[i]), map(t[i + 1]), map(t[i + 2])]);
    let area = 0; side.forEach(([a, b], i) => { const [c, d] = side[(i + 1) % side.length]; area += a * d - c * b; });
    side.forEach(([a, b], i) => { const j = (i + 1) % side.length, [c, d] = side[j], l = Math.hypot(c - a, d - b) || 1, k = Math.sign(area) / l; this.b.quad(at(i, -1), at(i, 1), at(j, 1), at(j, -1), this.n([0, (d - b) * k, (a - c) * k]), uv); });
  }
}

const HALF = 0.62;
function tower(p: Pen, u: number, v: number, z: number, [post, , roof]: string[], top: 'peak' | 'gable' | 'none') {
  p.b.paint(post); for (const i of [-1, 1]) for (const j of [-1, 1]) p.tube([u + i * HALF, v + j * HALF, 0], [u + i * HALF, v + j * HALF, z + (top === 'none' ? 0.95 : 2)], 0.055, 8);
  p.b.paint(DARK); p.slab(u, v, HALF * 2, HALF * 2, z - 0.07, z);
  p.b.paint(roof); const e = HALF + 0.2, b = z + 1.9, t = z + 2.55;
  if (top === 'peak') for (const [i, j, k, l] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) p.sheet([u + i * e, v + j * e, b], [u + k * e, v + l * e, b], [u, v, t], [u, v, t]);
  if (top === 'gable') { for (const i of [-1, 1]) p.sheet([u + i * e, v - e, b], [u + i * e, v + e, b], [u, v + e, t - 0.1], [u, v - e, t - 0.1]); p.b.paint(post); for (const j of [-1, 1]) p.sheet([u - e + 0.1, v + j * HALF, b + 0.02], [u + e - 0.1, v + j * HALF, b + 0.02], [u, v + j * HALF, t - 0.14], [u, v + j * HALF, t - 0.14]); }
  p.solid(u, v, HALF * 2, HALF * 2, 0, z);
}
/** The side of a deck: a plastic panel with a round window, or bars. */
function guard(p: Pen, a: [number, number], b: [number, number], z: number, colour: string, panel: boolean) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), at = (t: number, h: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z + h];
  p.b.paint(colour);
  if (panel) {
    p.sheet(at(0.05, 0.08), at(0.95, 0.08), at(0.95, 0.34), at(0.05, 0.34)); p.sheet(at(0.05, 0.66), at(0.95, 0.66), at(0.95, 0.9), at(0.05, 0.9));
    p.sheet(at(0.05, 0.34), at(0.3, 0.34), at(0.3, 0.66), at(0.05, 0.66)); p.sheet(at(0.7, 0.34), at(0.95, 0.34), at(0.95, 0.66), at(0.7, 0.66));
  } else { p.tube(at(0, 0.88), at(1, 0.88), 0.03); p.tube(at(0, 0.12), at(1, 0.12), 0.03); const n = Math.round(l / 0.13); for (let i = 1; i < n; i++) p.tube(at(i / n, 0.12), at(i / n, 0.88), 0.013, 4); }
}
/** An open slide going down in the direction (du, dv). */
function slide(p: Pen, u: number, v: number, du: number, dv: number, z: number, colour: string) {
  const run = z * 1.45, s: [number, number][] = [[0, z], [0.3, z - 0.02], [0.3 + run * 0.15, z * 0.88], [0.3 + run * 0.8, z * 0.27], [0.3 + run, 0.2], [0.75 + run, 0.17]], w = 0.25;
  const at = (i: number, side: number, up: number): P3 => [u + du * s[i][0] + dv * side, v + dv * s[i][0] - du * side, s[i][1] + up];
  p.b.paint(colour);
  for (let i = 0; i + 1 < s.length; i++) { p.sheet(at(i, -w, 0), at(i, w, 0), at(i + 1, w, 0), at(i + 1, -w, 0)); for (const k of [-1, 1]) { p.sheet(at(i, k * w, 0), at(i + 1, k * w, 0), at(i + 1, k * (w + 0.05), 0.16), at(i, k * (w + 0.05), 0.16)); } }
  p.b.paint(STEEL); const e = s.length - 1; p.tube([at(e, 0, 0)[0] - du * 0.2, at(e, 0, 0)[1] - dv * 0.2, 0], [at(e, 0, 0)[0] - du * 0.2, at(e, 0, 0)[1] - dv * 0.2, 0.18], 0.04);
  p.solid(u + du * (0.4 + run / 2), v + dv * (0.4 + run / 2), du ? run : 0.6, du ? 0.6 : run, 0, z * 0.7);
}
/** A closed tube slide with one bend. */
function pipe(p: Pen, u: number, v: number, z: number, colour: string, mirror: number) {
  const n = p.far ? 5 : 10, r = 0.4, at = (t: number): P3 => [u + mirror * 0.9 * (1 - Math.cos(t * Math.PI * 0.9)) / 2 * 1.4, v + 0.1 + 2.9 * Math.sin(t * Math.PI * 0.55) / 0.98 * (1 - 0.12 * t), 0.5 + (z + 0.42 - 0.5) * (1 - t) ** 1.25];
  p.b.paint(colour);
  for (let i = 0; i < n; i++) p.tube(at(i / n), at(Math.min(1, (i + 1.04) / n)), r, 12);
  p.b.paint(DARK); const m = at(1), k = at(1 - 1 / n), d = Math.hypot(m[0] - k[0], m[1] - k[1]) || 1, f: P3 = [(m[0] - k[0]) / d, (m[1] - k[1]) / d, 0];
  for (let i = 0; i < 10; i++) { const a = (i / 10) * 2 * Math.PI, b = ((i + 1) / 10) * 2 * Math.PI, q = (g: number): P3 => [m[0] - f[1] * Math.cos(g) * r * 0.9 + f[0] * 0.05, m[1] + f[0] * Math.cos(g) * r * 0.9 + f[1] * 0.05, m[2] + Math.sin(g) * r * 0.9]; const o: P3 = [m[0] + f[0] * 0.05, m[1] + f[1] * 0.05, m[2]]; p.b.tri(p.p(o), p.p(q(a)), p.p(q(b)), p.n(f)); }
  p.b.paint(STEEL); const h = at(0.55); p.tube([h[0], h[1], 0], [h[0], h[1], h[2] - r], 0.045);
  p.solid(h[0], h[1], 1.2, 2.4, 0, 1.4);
}
function steps(p: Pen, u: number, v: number, z: number, colour: string) {
  const n = Math.round(z / 0.24), deep = 0.2;
  p.b.paint(DARK); for (let i = 1; i < n; i++) p.slab(u, v - (n - i) * deep + deep / 2, 0.8, deep, i * (z / n) - 0.05, i * (z / n));
  p.b.paint(colour); for (const k of [-0.44, 0.44]) { p.tube([u + k, v - (n - 1) * deep, 0], [u + k, v - (n - 1) * deep, 0.95], 0.03); p.tube([u + k, v - (n - 1) * deep, 0.95], [u + k, v, z + 0.9], 0.03); p.sheet([u + k, v - (n - 1) * deep, 0.05], [u + k, v, z - 0.15], [u + k, v, z], [u + k, v - (n - 1) * deep, 0.22]); }
  p.solid(u, v - (n * deep) / 2, 0.9, n * deep, 0, z * 0.6);
}
/** A slanting net to climb up. */
function net(p: Pen, u: number, v: number, z: number, out: number) {
  const at = (s: number, t: number): P3 => [u + s * 0.55, v + out * (1 - t), z * t];
  p.b.paint(ROPE); for (let i = -2; i <= 2; i++) p.tube(at(i / 2, 0), at(i / 2, 1), 0.016, 4); for (let j = 1; j < 6; j++) p.tube(at(-1, j / 6), at(1, j / 6), 0.016, 4);
}
function rungs(p: Pen, u: number, v: number, z: number, colour: string) {
  p.b.paint(colour); for (const k of [-0.3, 0.3]) p.tube([u + k, v + 0.35, 0], [u + k, v, z + 0.6], 0.028); for (let j = 1; j * 0.27 < z; j++) { const t = (j * 0.27) / (z + 0.6); p.tube([u - 0.3, v + 0.35 * (1 - t), j * 0.27], [u + 0.3, v + 0.35 * (1 - t), j * 0.27], 0.02, 5); }
}
function bridge(p: Pen, u0: number, u1: number, v: number, za: number, zb: number, colour: string) {
  const n = Math.round((u1 - u0) / 0.2), sag = (t: number) => za + (zb - za) * t - 0.45 * t * (1 - t);
  p.b.paint('#8a6a48'); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; p.slab(u0 + (u1 - u0) * t, v, 0.16, 1, sag(t) - 0.05, sag(t)); }
  for (const k of [-0.55, 0.55]) for (let i = 0; i < 6; i++) { const a = i / 6, b = (i + 1) / 6, U = (t: number) => u0 + (u1 - u0) * t; p.b.paint(colour); p.tube([U(a), v + k, sag(a) + 0.85], [U(b), v + k, sag(b) + 0.85], 0.03); p.b.paint(ROPE); p.tube([U(a), v + k, sag(a) + 0.42], [U(b), v + k, sag(b) + 0.42], 0.014, 4); p.tube([U(b), v + k, sag(b)], [U(b), v + k, sag(b) + 0.85], 0.014, 4); }
}

type Draw = (p: Pen, s: string[], n: number) => void;
export const KIT: Draw[] = [
  (p, s, n) => { // one tower
    const z = 1.2, v = -0.7; tower(p, 0, v, z, s, n % 2 ? 'peak' : 'gable');
    slide(p, 0, v + HALF, 0, 1, z, s[1]); steps(p, 0, v - HALF, z, s[0]); guard(p, [-HALF, v - HALF], [-HALF, v + HALF], z, s[2], true); guard(p, [HALF, v - HALF], [HALF, v + HALF], z, s[1], false);
  },
  (p, s, n) => { // two towers and a bridge
    const v = -0.6, a = 1.2, c = 1.5; tower(p, -2.3, v, a, s, 'peak'); tower(p, 1.5, v, c, s, n % 2 ? 'peak' : 'gable'); bridge(p, -2.3 + HALF, 1.5 - HALF, v, a, c, s[0]);
    slide(p, -2.3, v + HALF, 0, 1, a, s[1]); steps(p, -2.3, v - HALF, a, s[0]); guard(p, [-2.3 - HALF, v - HALF], [-2.3 - HALF, v + HALF], a, s[2], true);
    net(p, 1.5, v + HALF, c, 1.1); guard(p, [1.5 - HALF, v - HALF], [1.5 + HALF, v - HALF], c, s[1], true);
    rungs(p, 1.5, v - HALF - 0.35, 0.3, s[0]); slide(p, 1.5 + HALF, v, 1, 0, 0.95, s[2]);
  },
  (p, s) => { // three towers
    const v = -0.8, L = -3.4, R = 3.5, a = 1.2, m = 2, c = 1.4; tower(p, L, v, a, s, 'gable'); tower(p, 0, v, m, s, 'peak'); tower(p, R, v, c, [s[0], s[1], s[1]], 'peak');
    bridge(p, L + HALF, -HALF, v, a, m, s[0]); bridge(p, HALF, R - HALF, v, m, c, s[0]);
    pipe(p, 0, v + HALF, m, s[1], 1); slide(p, L, v + HALF, 0, 1, a, s[2]); steps(p, L, v - HALF, a, s[0]); guard(p, [L - HALF, v - HALF], [L - HALF, v + HALF], a, s[1], true);
    guard(p, [-HALF, v - HALF], [HALF, v - HALF], m, s[2], true); net(p, R, v - HALF, c, -1.1); slide(p, R, v + HALF, 0, 1, c, s[1]); guard(p, [R + HALF, v - HALF], [R + HALF, v + HALF], c, s[2], false);
  },
  (p, s) => { // swings
    p.b.paint(s[0]); for (const u of [-1.7, 1.7]) for (const v of [-0.9, 0.9]) p.tube([u, v, 0], [u, 0, 2.3], 0.045, 8); p.tube([-1.8, 0, 2.3], [1.8, 0, 2.3], 0.045, 8);
    for (const u of [-0.8, 0.8]) { p.b.paint(STEEL); for (const k of [-0.22, 0.22]) p.tube([u + k, 0, 0.5], [u + k, 0, 2.3], 0.01, 4); p.b.paint('#1f2224'); p.slab(u, 0, 0.46, 0.18, 0.46, 0.5); }
    for (const u of [-1.7, 1.7]) p.solid(u, 0, 0.2, 1.8, 0, 2.3);
  },
  (p, s) => { // a dome of ropes
    const r = 1.9, at = (a: number, e: number): P3 => [Math.cos(a) * Math.cos(e) * r, Math.sin(a) * Math.cos(e) * r, Math.sin(e) * r];
    for (let i = 0; i < 10; i++) for (let j = 0; j < 4; j++) { const a = (i / 10) * Math.PI * 2, b = ((i + 1) / 10) * Math.PI * 2, e = (j * Math.PI) / 8, f = ((j + 1) * Math.PI) / 8; p.b.paint(s[0]); if (i % 2 === 0) p.tube(at(a, e), at(a, f), 0.032, 6); p.b.paint(s[2]); if (j) p.tube(at(a, e), at(b, e), 0.018, 4); if (j < 3 && i % 2 === 0) { p.tube(at(a, e), at(b, f), 0.016, 4); p.tube(at((((i + 2) % 10) / 10) * Math.PI * 2, e), at(b, f), 0.016, 4); } }
    p.solid(0, 0, 3, 3, 0, 1.4);
  },
  (p, s) => { // a roundabout
    p.b.paint(s[2]); p.disc(0, 0, 0.16, 1.15, 0.08, 18); p.b.paint(DARK); p.disc(0, 0, 0.09, 0.3, 0.09, 8);
    p.b.paint(s[1]); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a); p.tube([c * 1.05, d * 1.05, 0.16], [c * 1.05, d * 1.05, 0.85], 0.022); p.tube([c * 1.05, d * 1.05, 0.85], [0, 0, 0.95], 0.022); } p.tube([0, 0, 0.16], [0, 0, 0.95], 0.04);
    p.solid(0, 0, 2, 2, 0, 0.9);
  },
  (p, s, n) => { // an animal on a spring
    p.b.paint('#2c2f31'); p.disc(0, 0, 0.05, 0.2, 0.05, 10); for (let i = 0; i < (p.far ? 0 : 24); i++) { const f = (k: number): P3 => [Math.cos(k * 1.05) * 0.1, Math.sin(k * 1.05) * 0.1, 0.05 + k * 0.0145]; p.tube(f(i), f(i + 1), 0.016, 4); }
    p.b.paint(s[n % 3]);
    const fish: [number, number][] = [[-0.55, 0.42], [-0.3, 0.55], [0.05, 0.4], [0.4, 0.48], [0.56, 0.68], [0.42, 0.88], [0.12, 0.8], [-0.12, 0.66], [-0.32, 0.72], [-0.55, 0.92]];
    const horse: [number, number][] = [[-0.5, 0.4], [0.32, 0.4], [0.36, 0.72], [0.58, 0.78], [0.56, 0.95], [0.34, 1.05], [0.18, 0.92], [0.1, 0.66], [-0.34, 0.66], [-0.52, 0.76]];
    p.cut(n % 2 ? fish : horse, 0, 0.07); p.b.paint(DARK); p.slab(0, -0.1, 0.3, 0.32, 0.68, 0.72); p.tube([-0.2, 0.2, 0.82], [0.2, 0.2, 0.82], 0.016); p.tube([-0.2, 0.16, 0.45], [0.2, 0.16, 0.45], 0.016);
  },
  (p, s) => { // a seesaw
    const h = (v: number) => 0.5 + v * 0.16; p.b.paint(s[0]); p.tube([0, -1.5, h(-1.5)], [0, 1.5, h(1.5)], 0.055, 8); for (const u of [-0.25, 0.25]) p.tube([u, 0, 0], [0, 0, 0.5], 0.04);
    for (const v of [-1.35, 1.35]) { const i = Math.sign(v); p.b.paint(s[1]); p.slab(0, v, 0.26, 0.34, h(v) + 0.04, h(v) + 0.08); p.b.paint(STEEL); p.tube([0, v - i * 0.4, h(v)], [0, v - i * 0.4, h(v) + 0.32], 0.018); p.tube([-0.17, v - i * 0.4, h(v) + 0.32], [0.17, v - i * 0.4, h(v) + 0.32], 0.018); }
    p.solid(0, 0, 0.5, 2.8, 0, 0.7);
  },
  (p) => { // a bench
    p.b.paint('#6c7276'); for (const u of [-0.6, 0.6]) { p.tube([u, 0.16, 0], [u, 0.16, 0.42], 0.025); p.tube([u, -0.16, 0], [u, -0.24, 0.84], 0.025); p.tube([u, -0.18, 0.4], [u, 0.2, 0.4], 0.02); }
    p.b.paint('#96704a'); for (let i = 0; i < 4; i++) p.slab(0, -0.14 + i * 0.11, 1.6, 0.09, 0.42, 0.45); for (const z of [0.55, 0.7]) p.slab(0, -0.2 - (z - 0.55) * 0.12, 1.6, 0.03, z, z + 0.1);
    p.solid(0, 0, 1.6, 0.5, 0, 0.8);
  },
  (p) => { // the notice, for people who come in
    p.b.paint('#6c7276'); for (const u of [-0.34, 0.34]) p.tube([u, 0, 0], [u, 0, 1.75], 0.028); p.b.paint('#a9aeb0'); p.slab(0, 0, 0.62, 0.03, 0.85, 1.7); p.b.paint('#ffffff'); const [x, y] = p.p([0, 0, 0]); p.b.panel(x, y, p.heading + Math.PI, 0.02, 0.58, 0.88, 1.67, UV.sign);
    p.solid(0, 0, 0.7, 0.1, 0, 1.7);
  },
  (p) => dragon(p),
  (p, s) => { // a chest press for two
    p.b.paint(s[0]); p.tube([0, 0, 0], [0, 0, 1.75], 0.07, 8); for (const k of [-1, 1]) { p.b.paint(s[0]); p.tube([0, 0, 0.32], [0, k * 0.75, 0.32], 0.035); p.b.paint(s[1]); p.slab(0, k * 0.7, 0.36, 0.34, 0.42, 0.47); p.slab(0, k * 0.88, 0.36, 0.05, 0.55, 1.05); p.b.paint(STEEL); p.tube([0, k * 0.75, 0.32], [0, k * 0.75, 0.42], 0.03); for (const u of [-0.32, 0.32]) { p.tube([0, 0, 1.65], [u, k * 0.3, 1.55], 0.022); p.tube([u, k * 0.3, 1.55], [u, k * 0.36, 0.85], 0.022); p.tube([u, k * 0.36, 0.9], [u * 0.6, k * 0.36, 0.9], 0.02); } }
    p.solid(0, 0, 0.7, 1.8, 0, 1.6);
  },
  (p, s) => { // pull-up bars in two heights
    p.b.paint(s[0]); [[-1.2, 2.1], [0, 2.3], [1.2, 1.9]].forEach(([u, z]) => { p.tube([u, 0, 0], [u, 0, z], 0.05, 8); p.solid(u, 0, 0.12, 0.12, 0, z); }); p.b.paint(STEEL); p.tube([-1.2, 0, 2], [0, 0, 2], 0.02); p.tube([0, 0, 1.8], [1.2, 0, 1.8], 0.02);
  },
  (p, s) => { // an air walker
    p.b.paint(s[0]); for (const u of [-0.55, 0.55]) p.tube([u, 0, 0], [u, 0, 1.25], 0.045, 8); p.tube([-0.55, 0, 1.25], [0.55, 0, 1.25], 0.035); p.b.paint(STEEL); p.tube([-0.3, 0.12, 1.25], [0.3, 0.12, 1.25], 0.02);
    for (const [u, v] of [[-0.22, 0.35], [0.22, -0.35]]) { p.b.paint(STEEL); p.tube([u, 0, 1.22], [u, v, 0.25], 0.025); p.b.paint(s[1]); p.slab(u, v, 0.17, 0.36, 0.2, 0.25); } p.solid(0, 0, 1.2, 0.5, 0, 1.25);
  },
  (p, s) => { // three twisting discs round a post
    p.b.paint(s[0]); p.tube([0, 0, 0], [0, 0, 1.3], 0.055, 8); p.ring([0, 0, 1.2], 0.38, 0.02, 14); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; p.b.paint(STEEL); p.tube([0, 0, 1.2], [Math.cos(a) * 0.38, Math.sin(a) * 0.38, 1.2], 0.018); p.tube([0, 0, 0.1], [Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.1], 0.03); p.b.paint(s[1]); p.disc(Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.18, 0.2, 0.07, 12); } p.solid(0, 0, 1.6, 1.6, 0, 1.2);
  },
  (p, s) => { // a seat with pedals
    p.b.paint(s[0]); p.tube([0, -0.45, 0], [0, -0.45, 0.45], 0.05, 8); p.tube([0, -0.45, 0.3], [0, 0.45, 0.25], 0.035); p.tube([0, 0.45, 0], [0, 0.45, 0.95], 0.045, 8); p.b.paint(s[1]); p.slab(0, -0.45, 0.4, 0.38, 0.45, 0.5); p.slab(0, -0.66, 0.4, 0.05, 0.6, 1);
    p.b.paint(s[0]); p.tube([0, -0.64, 0.45], [0, -0.68, 0.8], 0.025); p.b.paint(STEEL); p.tube([-0.25, 0.42, 0.95], [0.25, 0.42, 0.95], 0.02); p.tube([-0.12, 0.45, 0.42], [0.12, 0.45, 0.42], 0.02); p.b.paint(DARK); p.slab(-0.18, 0.4, 0.1, 0.2, 0.5, 0.53); p.slab(0.18, 0.5, 0.1, 0.2, 0.31, 0.34); p.solid(0, 0, 0.5, 1.3, 0, 0.9);
  },
];

/** The dragon that HDB's own designer drew in the 1970s: a tiled head with slides, a body of steel hoops, a tiled tail. The size is estimated. */
function dragon(p: Pen) {
  const T = UV.tiles, skin = '#d9662f';
  p.b.paint(skin); p.cut([[1.5, 0], [4, 0], [4, 1], [4.75, 1.05], [4.8, 1.45], [4.05, 1.6], [4.7, 1.85], [4.75, 2.2], [4.1, 2.55], [3.6, 3.05], [3.05, 3], [2.8, 3.5], [2.45, 2.85], [2.1, 3.1], [1.95, 2.4], [1.6, 2.3], [1.7, 1.7], [1.35, 1.5]], 0, 1.3, T);
  for (const k of [-1, 1]) { p.b.paint('#f2efe4'); for (const [r, c, o] of [[0.32, '#f2efe4', 0.67], [0.15, '#17191b', 0.69]] as const) { p.b.paint(c); for (let i = 0; i < 12; i++) { const q = (j: number) => p.p([k * o, 3.35 + Math.cos((j / 12) * 2 * Math.PI) * r, 2.35 + Math.sin((j / 12) * 2 * Math.PI) * r]); p.b.tri(p.p([k * o, 3.35, 2.35]), q(i), q(i + 1), p.n([k, 0, 0])); } }
    p.b.paint('#f2efe4'); p.cut([[4.4, 1.45], [4.65, 1.45], [4.52, 1.7]], k * 0.5, 0.12);
    // Slides of polished stone on both sides of the head
    p.b.paint('#c9c3b5'); p.sheet([k * 0.65, 2, 1.45], [k * 0.65, 2.7, 1.45], [k * 2.1, 2.7, 0.12], [k * 2.1, 2, 0.12]); p.b.paint(skin); for (const v of [1.96, 2.74]) p.sheet([k * 0.65, v, 1.25], [k * 0.65, v, 1.7], [k * 2.15, v, 0.36], [k * 2.15, v, 0], T); }
  p.solid(0, 3, 1.4, 3, 0, 3); p.solid(-1.3, 2.35, 1.4, 0.8, 0, 0.8); p.solid(1.3, 2.35, 1.4, 0.8, 0, 0.8);
  const n = 13, at = (i: number) => { const t = i / n; return { v: 1.6 - t * 5, z: 1.05 + 0.45 * Math.sin(t * 8.5 + 0.6), r: 0.75 - t * 0.25, u: 0.35 * Math.sin(t * 5) }; };
  for (let i = 0; i <= n; i++) { const a = at(i); p.b.paint(i % 2 ? '#2f7fb5' : '#e3b32e'); p.ring([a.u, a.v, a.z], a.r, 0.03, 12, true); if (i % 4 === 2) { p.b.paint(STEEL); for (const k of [-1, 1]) p.tube([a.u + k * a.r * 0.8, a.v, 0], [a.u + k * a.r * 0.8, a.v, a.z - a.r * 0.6], 0.035); } }
  p.b.paint('#c33a2b'); for (let i = 0; i < n; i++) for (const g of [0.25, 0.75, 1.25, 1.75]) { const a = at(i), b = at(i + 1), c = Math.cos(g * Math.PI), s = Math.sin(g * Math.PI); p.tube([a.u + c * a.r, a.v, a.z + s * a.r], [b.u + c * b.r, b.v, b.z + s * b.r], 0.025, 5); }
  p.b.paint(skin); p.cut([[-3.2, 0], [-3.1, 1.5], [-3.7, 1.7], [-4.1, 2.5], [-4.75, 2.7], [-4.5, 2.1], [-4.8, 1.7], [-4.3, 1.4], [-4.2, 0]], 0, 0.6, T); p.solid(0, -3.9, 0.7, 1.6, 0, 2.2); p.solid(0, -1, 1.5, 4.4, 0, 1.6);
}

const TALL = { tennis: 1.0, volley: 2.43, badminton: 1.55 };
/** A net across the court, with its posts. */
export function across(p: Pen, kind: keyof typeof TALL, wide: number, up: boolean) {
  const h = TALL[kind], low = kind === 'tennis' ? 0.06 : h - (kind === 'volley' ? 1 : 0.76), w = wide / 2;
  p.b.paint(kind === 'tennis' ? '#2d4a3a' : STEEL); for (const u of [-w, w]) { p.tube([u, 0, 0], [u, 0, h + 0.05], 0.045, 8); p.solid(u, 0, 0.1, 0.1, 0, h); }
  if (!up) return;
  p.b.paint('#eeeeea'); p.slab(0, 0, wide, 0.03, h - 0.07, h); if (p.far) return;
  p.b.paint('#1c2422'); const step = 0.17; for (let u = -w + step; u < w; u += step) p.sheet([u, 0, low], [u + 0.014, 0, low], [u + 0.014, 0, h - 0.07], [u, 0, h - 0.07]); for (let z = low; z < h - 0.08; z += step) p.sheet([-w, 0, z], [w, 0, z], [w, 0, z + 0.014], [-w, 0, z + 0.014]);
  p.solid(0, 0, wide, 0.06, low, h);
}
/** A basketball stand at the end of a court, its board over the line. `line` is where the court ends, `back` where the post may stand. */
export function hoop(p: Pen, end: number, line: number, back: number) {
  const pole = end * Math.min(back, line + 0.9), board = end * (line - 1.2), rim = board - end * 0.38;
  p.b.paint('#3a4247'); p.tube([0, pole, 0], [0, pole, 3.1], 0.09, 8); p.tube([0, pole, 3.1], [0, board + end * 0.1, 3.45], 0.07, 8); p.tube([0, pole, 2.3], [0, board + end * 0.1, 3.1], 0.04); p.b.paint('#2c5c94'); p.tube([0, pole, 0], [0, pole, 1.8], 0.15, 8);
  p.b.paint('#eceeed'); p.slab(0, board, 1.8, 0.05, 2.9, 3.95);
  if (!p.far) { const f = board - end * 0.03; p.b.paint('#c2402f'); for (const [w, z0, z1] of [[1.7, 2.95, 3.9], [0.59, 3.05, 3.5]]) for (const [a, b, c, d] of [[-w / 2, z0, w / 2, z0 + 0.05], [-w / 2, z1 - 0.05, w / 2, z1], [-w / 2, z0, -w / 2 + 0.05, z1], [w / 2 - 0.05, z0, w / 2, z1]]) p.sheet([a, f, b], [c, f, b], [c, f, d], [a, f, d]); }
  p.b.paint('#d8542a'); p.ring([0, rim, 3.05], 0.23, 0.012, 14); p.tube([0, board, 3.05], [0, rim + end * 0.23, 3.05], 0.02);
  p.b.paint('#efefec'); for (let i = 0; i < 10; i++) for (const d of [1, -1]) { const a = (i / 10) * Math.PI * 2, b = ((i + d) / 10) * Math.PI * 2; p.tube([Math.cos(a) * 0.22, rim + Math.sin(a) * 0.22, 3.04], [Math.cos(b) * 0.14, rim + Math.sin(b) * 0.14, 2.65], 0.006, 3); }
  p.solid(0, pole, 0.3, 0.3, 0, 3);
}
export function goal(p: Pen, end: number, line: number) {
  const v = end * line, b = v + end * 0.9; p.b.paint('#eceeed'); for (const u of [-1.5, 1.5]) { p.tube([u, v, 0], [u, v, 2], 0.045, 8); p.tube([u, v, 2], [u, b, 0.05], 0.025); } p.tube([-1.5, v, 2], [1.5, v, 2], 0.045, 8); p.tube([-1.5, b, 0.05], [1.5, b, 0.05], 0.025);
  p.b.paint('#d6d8d6'); for (let i = 1; i < 12; i++) { const u = -1.5 + i * 0.25, t = i / 12; p.tube([u, v, 2], [u, b, 0.05], 0.008, 3); p.tube([-1.5, v + (b - v) * t, 2 - 1.95 * t], [1.5, v + (b - v) * t, 2 - 1.95 * t], 0.008, 3); }
  p.solid(0, v + end * 0.45, 3, 0.9, 0, 1.6);
}
/** Posts and rails along one side of a court, with a gap to walk in on the first bay. */
export function fence(p: Pen, a: [number, number], b: [number, number], gate: boolean) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(l / 3)), at = (t: number, z: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z];
  p.b.paint('#3f6b55'); for (let i = 0; i <= n; i++) p.tube(at(i / n, 0), at(i / n, 3), 0.04, 6);
  for (const z of [0.12, 1, 2, 2.97]) p.tube(at(gate && z < 2.5 ? 1 / n : 0, z), at(1, z), 0.024, 5);
  const m = at(gate ? 0.5 + 0.5 / n : 0.5, 0), long = l * (gate ? 1 - 1 / n : 1), e = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]); p.solid(m[0], m[1], e ? long : 0.08, e ? 0.08 : long, 0, 3);
}
