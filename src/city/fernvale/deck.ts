import earcut from 'earcut';
import { Color } from 'three';
import type { Sections } from '../../data/schema';
import type { Builder } from '../build';
import { CELL } from '../sheet';
import { GRAIN, cross, sub, unit, type P3 } from './surface';

/**
 * The deck over the car park between Blocks 414 to 416 of Fernvale Link. pipeline/city/fernvale.py lays out the floor, the edge and the
 * plants; the playground, the pavilions and the rest are built here after photographs. Coordinates are metres from the deck's anchor.
 */
const WALL = '#e9e8e3', GREY = '#8d9294', FIN = '#a3a8aa', STEEL = '#9ba1a4';
/** Lawn, washed pebbles, planted bed, green, orange and yellow rubber, and the pale rim round them. */
const FLOORS = ['#a9c178', '#dedbd2', '#7f9156', '#63b391', '#ec8d68', '#f3bd70', '#eae4d8'], CELLS = [8, 8, 8, 4, 4, 4, 8];

export class Deck {
  constructor(private b: Builder, private x: number, private y: number, private lod: number) {}
  private p(u: number, v: number, z: number): P3 { return [this.x + u, this.y + v, z]; }

  floor(s: Sections) {
    const { b } = this, at = s.d_xyz, [l, o, r, t] = GRAIN;
    for (let i = 0; i < s.d_kind.length; i++) {
      const k = s.d_kind[i], q = [0, 1, 2].map((j) => this.p(at[i * 9 + j * 3] / 100, at[i * 9 + j * 3 + 1] / 100, at[i * 9 + j * 3 + 2] / 100)), w = CELLS[k], x0 = Math.floor((q[0][0] + q[1][0] + q[2][0]) / 3 / w), y0 = Math.floor((q[0][1] + q[1][1] + q[2][1]) / 3 / w);
      // Lawns are not evenly green
      const shade = k ? 1 : 0.92 + 0.16 * Math.abs(Math.sin(x0 * 12.9 + y0 * 78.2) * 43758.5 % 1);
      const map = (c: P3): [number, number] => { const m = c[0] / w - x0, n = c[1] / w - y0; return [l + (r - l) * (x0 & 1 ? 1 - m : m), o + (t - o) * (y0 & 1 ? 1 - n : n)]; };
      b.paint(FLOORS[k]); if (shade !== 1) b.paint(`rgb(${Math.round(169 * shade)},${Math.round(193 * shade)},${Math.round(120 * shade)})`);
      b.tri(q[0], q[1], q[2], [0, 0, 1], [map(q[0]), map(q[1]), map(q[2])]);
    }
  }

  /** `land` gives the height of the ground outside, over the same zero. */
  edge(s: Sections, land: (x: number, y: number) => number) {
    const { b, lod } = this;
    for (let i = 0; i < s.w_kind.length; i++) {
      const [ax, ay, cx, cy] = [0, 1, 2, 3].map((k) => s.w_xy[i * 4 + k] / 100), za = s.w_z[i * 2] / 100, zc = s.w_z[i * 2 + 1] / 100, beside = s.w_kind[i] & 1, door = s.w_kind[i] & 2;
      const L = Math.hypot(cx - ax, cy - ay), t = [(cx - ax) / L, (cy - ay) / L], n: P3 = [t[1], -t[0], 0], heading = Math.atan2(t[0], t[1]);
      const rise = beside ? 0 : 0.42, foot = Math.max(land(this.x + ax, this.y + ay), land(this.x + cx, this.y + cy)), z = (d: number) => za + ((zc - za) * d) / L;
      const q = (d: number, h: number, out: number): P3 => this.p(ax + t[0] * d + n[0] * out, ay + t[1] * d + n[1] * out, h);
      const a = q(0, 0, 0), c = q(L, 0, 0);
      b.paint(WALL); b.skirt([a[0], a[1]], [c[0], c[1]], foot + 0.02, n);
      b.quad(q(0, foot, 0), q(L, foot, 0), q(L, zc + rise, 0), q(0, za + rise, 0), n);
      const open = Math.min(za, zc) - 0.55 - foot; // room for an opening in the wall of the car park
      if (door && open > 1.6) { b.paint('#141617'); b.quad(q(0.3, foot, 0.04), q(L - 0.3, foot, 0.04), q(L - 0.3, foot + Math.min(open, 2.5), 0.04), q(0.3, foot + Math.min(open, 2.5), 0.04), n); b.paint('#e5b92a'); b.quad(q(0.3, foot + Math.min(open, 2.5) - 0.3, 0.07), q(L - 0.3, foot + Math.min(open, 2.5) - 0.3, 0.07), q(L - 0.3, foot + Math.min(open, 2.5), 0.07), q(0.3, foot + Math.min(open, 2.5), 0.07), n); }
      else if (lod < 2 && L > 1.6 && open > 0.8) { // louvres, in panels between the columns
        const m = Math.max(1, Math.round(L / 3.2)), w = L / m, lo = foot + Math.max(0.35, open - 1.35), hi = foot + open;
        for (let k = 0; k < m; k++) { b.paint('#4c3f38'); b.quad(q(k * w + 0.3, lo, 0.03), q((k + 1) * w - 0.3, lo, 0.03), q((k + 1) * w - 0.3, hi, 0.03), q(k * w + 0.3, hi, 0.03), n, CELL.vent); }
      }
      if (beside) continue;
      b.paint(WALL); b.quad(q(0, za + rise, 0), q(L, zc + rise, 0), q(L, zc + rise, -0.16), q(0, za + rise, -0.16), [0, 0, 1]);
      b.quad(q(0, za, -0.16), q(L, zc, -0.16), q(L, zc + rise, -0.16), q(0, za + rise, -0.16), [-n[0], -n[1], 0]);
      if (lod) continue;
      b.paint(FIN); // grey fins, and a rail that holds them
      for (let d = 0.12; d < L; d += 0.24) { const [x, y] = q(d, 0, -0.08); b.box(x, y, heading, 0.09, 0.035, z(d) + rise, z(d) + rise + 0.85); }
      const top = (h: number, w0: number, w1: number) => { b.quad(q(0, za + h, w0), q(L, zc + h, w0), q(L, zc + h + 0.05, w0), q(0, za + h + 0.05, w0), n); b.quad(q(0, za + h, w1), q(L, zc + h, w1), q(L, zc + h + 0.05, w1), q(0, za + h + 0.05, w1), [-n[0], -n[1], 0]); };
      top(rise + 0.72, -0.05, -0.11);
    }
  }

  /** A curved white roof on round columns, with perforated screens under it and grey fins on top. */
  pavilion(ring: [number, number][], z: number) {
    const { b, lod } = this, N = ring.length, mx = ring.reduce((a, q) => a + q[0] / N, 0), my = ring.reduce((a, q) => a + q[1] / N, 0);
    const grow = (k: number, h: number): P3[] => ring.map(([x, y]) => { const l = Math.hypot(x - mx, y - my); return this.p(mx + ((x - mx) * (l + k)) / l, my + ((y - my) * (l + k)) / l, z + h); });
    const caps = (r: P3[], up: 1 | -1) => { const t = earcut(r.flatMap((q) => [q[0], q[1]])); for (let i = 0; i < t.length; i += 3) b.tri(r[t[i]], r[t[i + 1]], r[t[i + 2]], [0, 0, up]); };
    const band = (r: P3[], s: P3[], tilt: number) => r.forEach((a, i) => { const j = (i + 1) % N, l = Math.hypot(r[j][0] - a[0], r[j][1] - a[1]); if (l < 0.02) return; b.quad(a, r[j], s[j], s[i], unit([(r[j][1] - a[1]) / l, -(r[j][0] - a[0]) / l, tilt])); });
    // The rim is thin and round, the underside rises towards it
    b.paint('#efeee9'); band(grow(0.2, 3.2), grow(1.5, 3.55), -1.6); band(grow(1.5, 3.55), grow(1.6, 3.72), 0); band(grow(1.6, 3.72), grow(1.3, 3.88), 1); caps(grow(1.3, 3.88), 1); caps(grow(0.2, 3.2), -1);
    let run = 0; const spots: { x: number; y: number; h: number; d: number }[] = [];
    ring.forEach((a, i) => { const e = ring[(i + 1) % N], l = Math.hypot(e[0] - a[0], e[1] - a[1]); for (let d = run; d < l; d += 0.42) spots.push({ x: a[0] + ((e[0] - a[0]) * d) / l, y: a[1] + ((e[1] - a[1]) * d) / l, h: Math.atan2(e[0] - a[0], e[1] - a[1]), d: spots.length }); run = (run - l % 0.42 + 0.42) % 0.42; });
    spots.forEach((s, i) => {
      const q = this.p(s.x, s.y, 0), into = (k: number): [number, number] => { const l = Math.hypot(s.x - mx, s.y - my); return [this.x + mx + ((s.x - mx) * (l - k)) / l, this.y + my + ((s.y - my) * (l - k)) / l]; };
      if (i % 12 === 5) { const [x, y] = into(0.5); b.paint('#f0efea'); b.column(x, y, 0.3, z, z + 3.25, lod ? 6 : 12); }
      if (lod > 1) return;
      const f = [Math.sin(s.h), Math.cos(s.h)], high = 0.75 + 0.55 * Math.abs(Math.sin(i * 0.21) + 0.3 * Math.sin(i * 1.7));
      if (!lod || i % 2) { b.paint(FIN); b.box(q[0], q[1], s.h, 0.16, 0.05, z + 3.8, z + 3.88 + high); }
      if (i < spots.length * 0.6) { // the screen hangs from the roof along the outer side, a hand's width inside the edge
        const e = spots[(i + 1) % spots.length], n: P3 = [f[1], -f[0], 0], a = this.p(s.x, s.y, z + 2.15), c = this.p(e.x, e.y, z + 2.15);
        b.paint('#c3c7c8'); const up = (g: P3): P3 => [g[0], g[1], z + 3.22];
        b.quad(a, c, up(c), up(a), n, GRAIN); b.quad(a, c, up(c), up(a), [-n[0], -n[1], 0], GRAIN); if (i % 3 === 0) { b.paint(FIN); b.box(a[0], a[1], s.h, 0.07, 0.05, z + 2.12, z + 3.3); };
      }
    });
    // Seats along the middle
    b.paint('#b9b5ab'); b.box(this.x + mx, this.y + my, 1.2, 0.5, 5, z, z + 0.44); b.paint('#c9c5bb'); b.box(this.x + mx, this.y + my, 1.2, 0.56, 5.1, z + 0.44, z + 0.5);
  }

  /** The white concrete box that lets air into the car park. */
  vent(u: number, v: number, z: number, heading: number) {
    const { b } = this, [x, y] = this.p(u, v, 0), s = Math.sin(heading), c = Math.cos(heading), at = (i: number, j: number, h: number): P3 => [x + c * i + s * j, y - s * i + c * j, z + h];
    b.paint('#dddcd6'); b.box(x, y, heading, 3, 7, z, z + 0.3);
    b.paint('#8d9294'); for (const k of [-1, 1]) { b.quad(at(k * 1.3, -3, 0.3), at(k * 1.3, 3, 0.3), at(k * 1.3, 3, 1.05), at(k * 1.3, -3, 1.05), [k * c, -k * s, 0], CELL.vent); b.quad(at(-1.3, k * 3, 0.3), at(1.3, k * 3, 0.3), at(1.3, k * 3, 1.05), at(-1.3, k * 3, 1.05), [k * s, k * c, 0], CELL.vent); }
    b.paint('#efeee9'); b.box(x, y, heading, 3.5, 7.4, z + 1.05, z + 1.3, true);
  }

  // ---- the playground of the photographs: a ladybird on a tower, red slides, a bridge, a see-saw like a log, and a spring rider
  playground(u: number, v: number, z: number) {
    const { b, lod } = this, near = lod === 0, [ox, oy] = this.p(u, v, 0), H = 1.02, s = Math.sin(H), c = Math.cos(H); // j looks the way the photograph does, i to its right
    const at = (i: number, j: number, h: number): P3 => [ox + c * i + s * j, oy - s * i + c * j, z + h];
    const POST = '#b98a4c', RED = '#cf2027', DEEP = '#a8181f', BLACK = '#26282b';
    const box = (i: number, j: number, w: number, d: number, h0: number, h1: number, col: string, turn = 0) => { const q = at(i, j, 0); b.paint(col); b.box(q[0], q[1], H + turn, w, d, z + h0, z + h1, true); };
    const post = (i: number, j: number, h: number, r = 0.07, col = POST) => { const q = at(i, j, 0); b.paint(col); b.column(q[0], q[1], r, z, z + h, near ? 8 : 4, true); };
    /** A round pipe through points, or half of one, open at the top. */
    const pipe = (path: P3[], r: number, col: string | ((k: number) => string), sides: number, trough = false) => {
      const ring = path.map((p, k) => { const a = path[Math.max(0, k - 1)], e = path[Math.min(path.length - 1, k + 1)], d = unit(sub(e, a)), side = unit(cross(d, [0, 0, 1])), up = cross(side, d); return Array.from({ length: sides + 1 }, (_, i) => { const t = trough ? Math.PI + (Math.PI * i) / sides : (i / sides) * Math.PI * 2, ct = Math.cos(t), st = Math.sin(t), n: P3 = [side[0] * ct + up[0] * st, side[1] * ct + up[1] * st, side[2] * ct + up[2] * st]; return { n, p: [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r] as P3 }; }); });
      for (let k = 1; k < ring.length; k++) { b.paint(typeof col === 'string' ? col : col(k)); for (let i = 0; i < sides; i++) { const q = [ring[k - 1][i], ring[k - 1][i + 1], ring[k][i + 1], ring[k][i]], n = unit([q[0].n[0] + q[1].n[0], q[0].n[1] + q[1].n[1], q[0].n[2] + q[1].n[2]]); b.quad(q[0].p, q[1].p, q[2].p, q[3].p, n); if (trough) b.quad(q[0].p, q[1].p, q[2].p, q[3].p, [-n[0], -n[1], -n[2]]); } }
    };
    const both = (q: [P3, P3, P3, P3], col: string) => { const n = unit(cross(sub(q[1], q[0]), sub(q[3], q[0]))); b.paint(col); b.quad(...q, n); b.quad(...q, [-n[0], -n[1], -n[2]]); };
    // The tall tower on six posts, its floor at 1.7 m, and the ladybird's back as its roof
    const I = 0.6, J = 2.2, hex = (r: number, h: number) => Array.from({ length: 6 }, (_, k) => { const a = ((k + 0.5) / 6) * Math.PI * 2; return at(I + Math.sin(a) * r, J + Math.cos(a) * r, h); });
    for (let k = 0; k < 6; k++) { const a = ((k + 0.5) / 6) * Math.PI * 2; post(I + Math.sin(a) * 1.05, J + Math.cos(a) * 1.05, 3.9); }
    const cap = (r: P3[], n: P3) => { for (let k = 2; k < 6; k++) b.tri(r[0], r[k - 1], r[k], n); }, skirtOf = (r0: P3[], r1: P3[], col: (k: number) => string) => r0.forEach((a, k) => { const e = r0[(k + 1) % 6], n = unit(cross(sub(e, a), sub(r1[k], a))), m = ((k + 1) / 6) * Math.PI * 2, out = n[0] * (c * Math.sin(m) + s * Math.cos(m)) + n[1] * (-s * Math.sin(m) + c * Math.cos(m)) > 0 ? n : ([-n[0], -n[1], -n[2]] as P3); b.paint(col(k)); b.quad(a, e, r1[(k + 1) % 6], r1[k], out); });
    b.paint(BLACK); cap(hex(1.02, 1.7), [0, 0, 1]); cap(hex(1.02, 1.62), [0, 0, -1]);
    const face = (k: number) => (k === 3 || k === 4 ? BLACK : RED);
    skirtOf(hex(1.55, 3.75), hex(0.75, 4.75), face); b.paint(DEEP); cap(hex(0.75, 4.75), [0, 0, 1]); b.paint('#7d1a1f'); cap(hex(1.55, 3.75), [0, 0, -1]);
    if (near) {
      for (let k = 0; k < 6; k++) { // its spots, or its eyes
        const a = ((k + 1) / 6) * Math.PI * 2, dir = d3(Math.sin(a), Math.cos(a)), n = unit([dir[0] * 0.78, dir[1] * 0.78, 0.54]), t = unit(cross([0, 0, 1], n)), w = cross(n, t), o = at(I + Math.sin(a) * 1.02, J + Math.cos(a) * 1.02, 4.25), disc = (off: number, h: number, r: number, col: string, out: number) => { b.paint(col); const P = (q: number): P3 => { const x = off + Math.cos(q) * r, y = h + Math.sin(q) * r; return [o[0] + t[0] * x + w[0] * y + n[0] * out, o[1] + t[1] * x + w[1] * y + n[1] * out, o[2] + t[2] * x + w[2] * y + n[2] * out]; }; for (let i = 1; i < 9; i++) b.tri(P(0), P((i / 10) * 6.283), P(((i + 1) / 10) * 6.283), n); };
        if (face(k) === BLACK) { for (const e of k === 3 ? [-0.28, 0.28] : [0]) { disc(e, 0.1, 0.17, '#f4f4f0', 0.05); disc(e, 0.07, 0.09, '#1f7f86', 0.07); } } else disc(0, 0.02, 0.22, BLACK, 0.05);
      }
      for (const e of [-1, 1]) pipe([at(I + e * 0.3 - 0.35, J - 0.75, 4.7), at(I + e * 0.42 - 0.45, J - 0.95, 5.15), at(I + e * 0.62 - 0.45, J - 0.95, 5.3)], 0.04, BLACK, 5);
    }
    // Panels under and beside its floor
    both([at(I - 0.5, J - 0.95, 0.05), at(I + 0.95, J - 0.6, 0.05), at(I + 0.95, J - 0.6, 1.3), at(I - 0.5, J - 0.95, 1.3)], RED);
    both([at(I - 0.5, J + 0.95, 1.7), at(I + 0.55, J + 0.95, 1.7), at(I + 0.55, J + 0.95, 2.6), at(I - 0.5, J + 0.95, 2.6)], RED);
    // A tube that winds down to the right, one turn of it see-through
    const coil = Array.from({ length: near ? 19 : 9 }, (_, k, n = near ? 18 : 8) => { const t = k / n, a = -0.5 + t * 4.4; return at(I + 1 + 0.95 + Math.sin(a - 1.1) * 0.95, J + 0.2 + Math.cos(a - 1.1) * 0.95 - 0.35, 2.35 - 1.95 * t); });
    pipe([at(I + 0.95, J + 0.1, 2.35), ...coil], 0.38, (k) => (near && k > 5 && k < 9 ? '#d9d3d1' : RED), near ? 12 : 6);
    // The lower tower with a slide in front, one to the left, stairs and a small red roof
    const A = -3.3, B = 1.6;
    for (const i of [-0.65, 0.65]) for (const j of [-0.65, 0.65]) post(A + i, B + j, 2.5);
    box(A, B, 1.36, 1.36, 1.12, 1.2, BLACK);
    both([at(A - 1.1, B - 0.8, 2.75), at(A + 1, B - 0.8, 2.95), at(A + 1, B + 0.8, 2.95), at(A - 1.1, B + 0.8, 2.75)], DEEP);
    for (const e of [-0.36, 0.36]) both([at(A + e - 0.24, B - 0.66, 1.2), at(A + e + 0.24, B - 0.66, 1.2), at(A + e * 0.9 + 0.2, B - 0.66, 2.25), at(A + e * 0.9 - 0.2, B - 0.66, 2.25)], RED);
    const chute = (i: number, j: number, di: number, dj: number, from: number, len: number) => { pipe(Array.from({ length: 9 }, (_, k) => { const t = k / 8; return at(i + di * len * t, j + dj * len * t, 0.32 + (from - 0.02) * (1 - t) ** 1.15 + 0.1 * Math.sin(t * 9) * (1 - t)); }), 0.3, RED, near ? 7 : 4, true); const q = at(i + di * len * 0.6, j + dj * len * 0.6, 0); b.paint(DEEP); b.column(q[0], q[1], 0.06, z, z + from * 0.4, 5); };
    chute(A, B - 0.62, 0.1, -1, 1.2, 2.6); chute(A - 0.6, B + 0.3, -1, 0.12, 1.2, 2.4);
    for (let k = 0; k < 5; k++) box(A - 0.95 - k * 0.27, B - 0.55, 0.27, 0.8, 0.96 - k * 0.22, 1.02 - k * 0.22, BLACK);
    for (const e of [-0.97, -0.13]) { b.paint(STEEL); pipe([at(A - 0.75, B + e, 2.05), at(A - 2.1, B + e, 0.95), at(A - 2.1, B + e, 0)], 0.03, STEEL, 4); if (near) for (let k = 1; k < 9; k++) { const x = A - 0.75 - k * 0.15; pipe([at(x, B + e, 2.05 - k * 0.122), at(x, B + e, 1.2 - k * 0.122)], 0.014, STEEL, 3); } }
    // The bridge between the towers, arched, with red sides
    const n0 = near ? 6 : 2, bx = (t: number) => A + 0.68 + t * (I - 1 - A - 0.62), bz = (t: number) => 1.2 + 0.32 * Math.sin(t * Math.PI) + 0.35 * t;
    for (let k = 0; k < n0; k++) { const t0 = k / n0, t1 = (k + 1) / n0; for (const e of [-0.5, 0.5]) { const j = B + 0.2 + e; both([at(bx(t0), j, bz(t0) - 0.1), at(bx(t1), j, bz(t1) - 0.1), at(bx(t1), j, bz(t1) + 0.85), at(bx(t0), j, bz(t0) + 0.85)], k === n0 / 2 - 1 || k === 1 ? DEEP : RED); } both([at(bx(t0), B - 0.3, bz(t0)), at(bx(t1), B - 0.3, bz(t1)), at(bx(t1), B + 0.7, bz(t1)), at(bx(t0), B + 0.7, bz(t0))], BLACK); }
    // A see-saw that looks like a log on springs
    const sx = 1.4, sy = -2.6; box(sx, sy, 0.75, 0.42, 0.3, 1.25, '#4a2620'); box(sx, sy, 0.5, 0.3, 0, 0.3, BLACK); box(sx, sy, 0.6, 0.46, 0.98, 1.16, '#d97a45');
    { const q = at(sx, sy, 0); b.paint(BLACK); b.box(q[0], q[1], H, 3.1, 0.12, z + 0.58, z + 0.66, true); for (const e of [-1, 1]) { box(sx + e * 1.4, sy, 0.46, 0.26, 0.66, 0.7, BLACK); if (near) pipe(Array.from({ length: 9 }, (_, k) => at(sx + e * 0.88 + Math.sin(k * 0.785) * 0.02, sy + Math.sin(k * 0.785) * 0.16, 0.84 + 0.17 * Math.cos(k * 0.785 + Math.PI))), 0.022, BLACK, 4); } }
    // A yellow snail on a spring
    box(4.6, 0.4, 0.22, 0.22, 0, 0.45, '#2f3234'); box(4.6, 0.4, 0.3, 0.75, 0.45, 0.85, '#eab52c', 0.8); box(4.45, 0.2, 0.26, 0.26, 0.75, 1.15, '#f0c33c', 0.8);
    function d3(i: number, j: number): P3 { return [c * i + s * j, -s * i + c * j, 0]; }
    // Lamps with a curved head
    for (const [i, j] of [[-6.2, -3.6], [5.6, -3.4], [-1.8, 7.6]]) { post(i, j, 4.1, 0.06, GREY); const k = i < 0 ? 1 : -1; pipe([at(i, j, 4.05), at(i + k * 0.5, j, 4.25), at(i + k * 1.05, j, 4.1)], 0.06, GREY, 5); const q = at(i + k * 0.75, j, 0); b.paint('#f4f1e2', 0.8); b.box(q[0], q[1], H, 0.55, 0.22, z + 4.02, z + 4.07, true); }
  }

  /** Blue benches under a flat roof, in front of a low wall with grey fins. */
  shelter(u: number, v: number, z: number, heading: number) {
    const { b, lod } = this, [x, y] = this.p(u, v, 0), s = Math.sin(heading), c = Math.cos(heading), at = (i: number, j: number): [number, number] => [x + c * i + s * j, y - s * i + c * j];
    const box = (i: number, j: number, w: number, d: number, h0: number, h1: number, col: string) => { b.paint(col); b.box(...at(i, j), heading, w, d, z + h0, z + h1, true); };
    box(0, 1.3, 9, 0.16, 0, 0.85, '#e4e3de'); if (!lod) for (let i = -4.4; i < 4.5; i += 0.26) box(i, 1.3, 0.05, 0.1, 0.85, 1.75, FIN);
    for (const i of [-3, 0, 3]) { box(i, 0.6, 0.22, 0.22, 0, 2.55, '#9a9793'); }
    box(0, 0.2, 9, 2.6, 2.55, 2.68, '#a9a5a0'); box(0, -0.2, 9.2, 3.3, 2.75, 2.82, '#83605a');
    for (const i of [-1.5, 1.6]) for (const [j, h0, h1, d] of [[0.25, 0.4, 0.46, 0.48], [0.48, 0.5, 0.92, 0.05]]) box(i, j, 1.9, d, h0, h1, '#2a6fb4');
    for (const i of [-2.3, -0.7, 0.8, 2.4]) box(i, 0.25, 0.06, 0.44, 0, 0.4, '#1f5a96');
  }
}

/** Retaining walls beside the pavement, and the covered way from the bus stop. Both stand on the land outside the deck. */
export function street(b: Builder, s: Sections, x: number, y: number, lod: number) {
  const n = s.b_xy.length / 4;
  for (let i = 0; i < n; i++) {
    const [ax, ay, cx, cy] = [0, 1, 2, 3].map((k) => s.b_xy[i * 4 + k] / 100), mx = x + (ax + cx) / 2, my = y + (ay + cy) / 2;
    b.at(mx, my).paint('#cfcdc3'); b.post(mx, my, Math.atan2(cx - ax, cy - ay), 0.16, Math.hypot(cx - ax, cy - ay) + 0.02, 1.15);
    b.paint('#dad8cf'); b.box(mx, my, Math.atan2(cx - ax, cy - ay), 0.22, Math.hypot(cx - ax, cy - ay) + 0.02, 1.15, 1.2);
  }
  const [ax, ay, cx, cy] = s.l_xy, L = Math.hypot(cx - ax, cy - ay), t = [(cx - ax) / L, (cy - ay) / L], heading = Math.atan2(t[0], t[1]), z = 3.6;
  b.at(ax, ay);
  for (const d of [0.7, L - 0.5]) for (const e of [-1.15, 1.15]) { b.paint('#4a5055'); b.post(ax + t[0] * d + t[1] * e, ay + t[1] * d - t[0] * e, heading, 0.16, 0.16, z); }
  const slab = (w: number, z0: number, z1: number, col: string) => { b.paint(col); b.box(ax + (t[0] * L) / 2, ay + (t[1] * L) / 2, heading, w, L + 0.8, z0, z1, true); };
  slab(2.9, z + 0.16, z + 0.22, '#c9cbc8'); if (lod < 2) { slab(0.12, z, z + 0.16, '#4a5055'); for (const e of [-1.35, 1.35]) { b.paint('#4a5055'); b.box(ax + (t[0] * L) / 2 + t[1] * e, ay + (t[1] * L) / 2 - t[0] * e, heading, 0.14, L + 0.8, z, z + 0.24, true); } }
}

/** Buangkok Drive: grass on the median, concrete slabs and gutters in the bus bays, and lamps. All of it follows the land. */
export function drive(b: Builder, s: Sections, x: number, y: number, lod: number) {
  const W = 4, [l, o, r, t] = GRAIN, looks = [['#8fa863', 0.15], ['#c4c1b7', 0.02], ['#96928a', 0.025]] as const;
  for (let i = 0; i < s.t_kind.length; i++) {
    const [colour, z] = looks[s.t_kind[i]], q = [0, 1, 2].map((k): P3 => [x + s.t_xy[i * 6 + k * 2] / 100, y + s.t_xy[i * 6 + k * 2 + 1] / 100, z]);
    const x0 = Math.floor((q[0][0] + q[1][0] + q[2][0]) / 3 / W), y0 = Math.floor((q[0][1] + q[1][1] + q[2][1]) / 3 / W);
    const map = (c: P3): [number, number] => { const m = c[0] / W - x0, n = c[1] / W - y0; return [l + (r - l) * (x0 & 1 ? 1 - m : m), o + (t - o) * (y0 & 1 ? 1 - n : n)]; };
    if (s.t_kind[i]) { const slab = Math.abs(Math.sin(Math.floor((q[0][0] + q[1][0] + q[2][0]) / 3 / 8) * 12.9) * 43758.5 % 1); b.paint(new Color(colour).multiplyScalar(0.94 + 0.1 * slab)); b.tri(q[0], q[1], q[2], [0, 0, 1], undefined, true); continue; } // slabs of concrete age differently
    b.paint(colour); b.tri(q[0], q[1], q[2], [0, 0, 1], [map(q[0]), map(q[1]), map(q[2])], true);
  }
  for (let i = 0; i < s.p_at.length; i += 3) {
    const [px, py, h] = s.p_at.subarray(i, i + 3), f = [Math.sin(h), Math.cos(h)], n = lod ? 5 : 8;
    b.at(px, py).paint('#9aa0a2'); b.column(px, py, 0.15, 0, 1.2, n, true); b.column(px, py, 0.085, 1.2, 8.6, n);
    // The arm bends over the road
    const bend = Array.from({ length: 6 }, (_, k): [number, number] => { const a = (k / 5) * 1.35; return [1.7 * (1 - Math.cos(a)), 8.6 + 1.45 * Math.sin(a)]; });
    for (let k = 1; k < 6; k++) { const [u0, z0] = bend[k - 1], [u1, z1] = bend[k], p = (u: number, w: number, z: number): P3 => [px + f[0] * u + f[1] * w, py + f[1] * u - f[0] * w, z]; for (const e of [-1, 1]) b.quad(p(u0, e * 0.06, z0 - 0.06), p(u1, e * 0.06, z1 - 0.06), p(u1, e * 0.06, z1 + 0.06), p(u0, e * 0.06, z0 + 0.06), [e * f[1], -e * f[0], 0]); b.quad(p(u0, -0.06, z0 + 0.06), p(u0, 0.06, z0 + 0.06), p(u1, 0.06, z1 + 0.06), p(u1, -0.06, z1 + 0.06), [-0.5 * f[0], -0.5 * f[1], 0.86]); b.quad(p(u0, -0.06, z0 - 0.06), p(u0, 0.06, z0 - 0.06), p(u1, 0.06, z1 - 0.06), p(u1, -0.06, z1 - 0.06), [0.5 * f[0], 0.5 * f[1], -0.86]); }
    b.paint('#7f8587'); b.box(px + f[0] * 1.75, py + f[1] * 1.75, h, 0.3, 0.75, 9.98, 10.1); b.paint('#f6f1de', 0.9); b.box(px + f[0] * 1.75, py + f[1] * 1.75, h, 0.24, 0.6, 9.94, 9.98, true);
  }
}
