import * as THREE from 'three';
import type { Sections } from '../../data/schema';
import type { Open } from '../types';
import { hall } from './hall';
import { lookOf, type Look } from './looks';
import { ARCH, ROOF, ROOF_COLOUR, across, roofAt, tiled } from './roofs';
import { Faces, TILES, depth, flatGround, glass, lettering, solid } from './shapes';
import { Boards } from './sign';

type P = [number, number];
export interface Station { axis: P[]; across: P[]; lift: number; lo: number[]; hi: number[]; hall: number; light: boolean; plats: { lo: number[]; hi: number[]; side: number }[]; wings: P[][]; bridges: [P, P][] }

/** Unpacks what pipeline/city/stations.py wrote. Offsets run across the station, left of its direction positive. */
export function stations(s: Sections): Station[] {
  const out: Station[] = [];
  let a = 0, f = 0, q = 0;
  for (let i = 0; i < s.a_n.length; i++) {
    const n = s.a_n[i], axis: P[] = [], cut = (v: Sections[string], from: number, k: number) => Array.from({ length: n }, (_, j) => v[from + j] / k);
    for (let j = 0; j < n; j++) axis.push([s.a_xy[(a + j) * 2] / 10, s.a_xy[(a + j) * 2 + 1] / 10]);
    const across = axis.map((_, j): P => { const p = axis[Math.max(0, j - 1)], r = axis[Math.min(n - 1, j + 1)], l = Math.hypot(r[0] - p[0], r[1] - p[1]); return [-(r[1] - p[1]) / l, (r[0] - p[0]) / l]; });
    const plats = Array.from({ length: s.a_plats[i] }, () => { const p = { lo: cut(s.f_lo, f, 100), hi: cut(s.f_hi, f, 100), side: s.f_side[q++] }; f += n; return p; });
    out.push({ axis, across, lift: s.a_lift[a + (n >> 1)] / 100, lo: cut(s.a_lo, a, 10), hi: cut(s.a_hi, a, 10), hall: s.a_hall[i], light: s.a_light[i] === 1, plats, wings: [], bridges: [] });
    a += n;
  }
  let w = 0;
  s.w_n.forEach((n, i) => { const ring: P[] = []; for (let j = 0; j < n; j++, w++) ring.push([s.w_xy[w * 2] / 10, s.w_xy[w * 2 + 1] / 10]); out[s.w_ref[i]].wings.push(ring); });
  s.b_ref.forEach((r, i) => out[r].bridges.push([[s.b_xy[i * 4] / 10, s.b_xy[i * 4 + 1] / 10], [s.b_xy[i * 4 + 2] / 10, s.b_xy[i * 4 + 3] / 10]]));
  return out;
}

const CONCRETE = '#c9c6be', WALL = '#dcd9d0', DARK = '#4b5357', FLOOR = '#a9a59b', WINDOW = '#8fa9ad', BARGE = '#5b352c', STEP = 8;

/** One station. `near` adds what only shows from close by: screen doors, columns, benches and signs. */
function raise(t: Station, kind: number, look: Look, ground: (x: number, y: number) => number, near: boolean, f: Faces, g: Faces, text: Faces, board: [number, number, number, number] | null) {
  const n = t.axis.length, m = n >> 1, rail = ground(...t.axis[m]) + t.lift, top = rail + (t.light ? 0.95 : 1.05), under = rail - (t.light ? 1.85 : 2.6);
  const at = (i: number, o: number, h: number): [number, number, number] => [t.axis[i][0] + t.across[i][0] * o, h, t.axis[i][1] + t.across[i][1] * o];
  const strip = (to: Faces, a: (i: number) => [number, number], b: (i: number) => [number, number], from = 0, end = n - 1) => { for (let i = from; i < end; i++) to.quad(at(i, ...a(i)), at(i + 1, ...a(i + 1)), at(i + 1, ...b(i + 1)), at(i, ...b(i))); };

  // The station's own deck, as deep as the viaduct on either side
  f.paint(CONCRETE);
  strip(f, (i) => [t.lo[i], under], (i) => [t.hi[i], under]);
  for (const o of [t.lo, t.hi]) strip(f, (i) => [o[i], under], (i) => [o[i], top + 0.1]);
  for (const e of [0, n - 1]) for (const p of t.plats) f.quad(at(e, p.lo[e], under), at(e, p.hi[e], under), at(e, p.hi[e], top), at(e, p.lo[e], top));

  for (const p of t.plats) {
    f.paint(FLOOR, 0.35); strip(f, (i) => [p.lo[i], top], (i) => [p.hi[i], top]);
    for (const [bit, o, s] of [[1, p.lo, 1], [2, p.hi, -1]] as const) {
      f.paint(CONCRETE); strip(f, (i) => [o[i], rail - 0.5], (i) => [o[i], top]);
      if (p.side & bit) {
        if (!near) continue;
        f.paint('#e3b72e', 0.3); strip(f, (i) => [o[i] + s * 0.55, top + 0.03], (i) => [o[i] + s * 0.85, top + 0.03]);
        // Screen doors reach to the chest on stations in the open
        strip(g, (i) => [o[i] + s * 0.16, top], (i) => [o[i] + s * 0.16, top + 1.35]);
        f.paint('#8b9497', 0.2); strip(f, (i) => [o[i] + s * 0.08, top + 1.35], (i) => [o[i] + s * 0.26, top + 1.35]);
        for (let i = 0; i < n - 1; i++) for (const k of [0, 0.5]) {
          const a = at(i, o[i] + s * 0.17, 0), b = at(i + 1, o[i + 1] + s * 0.17, 0), l = Math.hypot(b[0] - a[0], b[2] - a[2]), dx = (b[0] - a[0]) / l, dy = (b[2] - a[2]) / l;
          f.box(a[0] + dx * l * (k + 0.25), a[2] + dy * l * (k + 0.25), dx, dy, 0.42, 0.09, top, top + 1.38);
        }
      } else {
        // The back of a side platform
        f.paint(WALL, 0.12); strip(f, (i) => [o[i], top], (i) => [o[i], top + 1.2]);
        f.paint('#93a5a7', 0.3); strip(g, (i) => [o[i], top + 1.2], (i) => [o[i], top + 2.6]);
      }
    }
    const row = (i: number) => (p.lo[i] + p.hi[i]) / 2, wide = p.hi[m] - p.lo[m];
    if (near) for (let i = 1; i < n - 1; i++) {
      const d: P = [t.across[i][1], -t.across[i][0]];
      if (i % 2 && !tiled(kind)) for (const o of wide > 8 ? [-wide * 0.22, wide * 0.22] : [0]) {
        const [x, , y] = at(i, row(i) + o, 0);
        f.paint('#d5d7d3', 0.3).box(x, y, d[0], d[1], 0.24, 0.24, top, top + 4.4, false);
      }
      if (i % 4 === 2 && Math.abs(Math.abs(i - m) - 2) > 1) { const [x, , y] = at(i, row(i), 0); f.paint('#6b5a49', 0.2).box(x, y, d[0], d[1], 1.1, 0.25, top + 0.38, top + 0.46); }
    }
    // Where the stairs and escalators come up
    if (near && t.hall && !t.light && wide > 6) for (const e of [-1, 1]) {
      const i = m + e * 2, [x, , y] = at(i, row(i), 0), d: P = [t.across[i][1], -t.across[i][0]], w = Math.min(2.2, wide / 2 - 2);
      f.paint('#262b2d', 0.15).box(x, y, d[0], d[1], 4.2, w, top, top + 0.02);
      for (const s of [-1, 1]) { const o = [-d[1] * w * s, d[0] * w * s]; g.quad([x + o[0] - d[0] * 4.2, top, y + o[1] - d[1] * 4.2], [x + o[0] + d[0] * 4.2, top, y + o[1] + d[1] * 4.2], [x + o[0] + d[0] * 4.2, top + 1.1, y + o[1] + d[1] * 4.2], [x + o[0] - d[0] * 4.2, top + 1.1, y + o[1] - d[1] * 4.2]); f.paint('#aeb5b7', 0.2).box(x + o[0], y + o[1], d[0], d[1], 4.2, 0.05, top + 1.1, top + 1.18); }
    }
    // Lamps hang in a line along the platform
    f.paint('#f4f1e6', 1.3); strip(f, (i) => [row(i) - 0.12, top + 3.45], (i) => [row(i) + 0.12, top + 3.45]);
    if (near && board) for (const k of [0.25, 0.5, 0.75]) {
      const i = Math.round((n - 1) * k), c = at(i, row(i), 0), d: P = [t.across[i][1], -t.across[i][0]], [x, , y] = c;
      for (const s of [1, -1]) name(text, [x - t.across[i][0] * 0.05 * s, y - t.across[i][1] * 0.05 * s], [d[0] * s, d[1] * s], 2.2, top + 2.75, top + 3.3, board);
    }
  }

  /** The room at each end of an island platform. */
  const rooms = () => {
    for (const [i, to] of [[0, -1], [n - 1, 1]]) for (const p of t.plats) {
      const d: P = [t.across[i][1] * to, -t.across[i][0] * to], w = (p.hi[i] - p.lo[i]) / 2 - 1.7, [x, , y] = at(i, (p.lo[i] + p.hi[i]) / 2, 0);
      if (w < 1) continue;
      f.paint(look.room ?? '#d9d6cd', 0.05).box(x - d[0] * 3.2, y - d[1] * 3.2, d[0], d[1], 3, w, top, top + 3); f.paint(look.door ?? '#7a2f28', 0.05).box(x - d[0] * 0.18, y - d[1] * 0.18, d[0], d[1], 0.04, 0.95, top, top + 2.3);
    }
  };
  const tone = look.roof ?? (t.light && kind === ROOF.VAULT ? '#6fa39b' : ROOF_COLOUR[kind]);
  /** What belongs to a gable: a dark ceiling, columns on the platform, boards along the gables, and a room at each end of the platform. */
  type V = [number, number, number];
  const timber = (rows: V[][]) => {
    const last = rows.length - 1, malay = kind === ROOF.MALAY, edge = look.edge ?? BARGE, A = rows[0].length - 1, ridge = A / 2, mixed = (a: V, b: V, k: number, up = 0): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + up, a[2] + (b[2] - a[2]) * k];
    f.paint('#565d5e', 0.3); f.sheet(rows.map((r) => r.map((q): V => [q[0], q[1] - 0.2, q[2]])));
    for (let i = 1; i < n - 1; i += near ? 2 : 4) {
      const c = (t.lo[i] + t.hi[i]) / 2, w = (t.hi[i] - t.lo[i]) / 2 + 0.9, d: P = [t.across[i][1], -t.across[i][0]];
      for (const p of t.plats) for (const k of [-0.22, 0.22]) {
        const o = (p.lo[i] + p.hi[i]) / 2 + k * (p.hi[i] - p.lo[i]), r = roofAt(kind, 0, 0.5, w), [x, , y] = at(i, o, 0);
        f.paint('#c9c7bf', 0.2).box(x, y, d[0], d[1], 0.3, 0.3, top, top + roofAt(kind, Math.min(1, Math.abs(o - c) / (w * r.full)), 0.5, w).h - 0.15, false);
      }
      if (near) { const r = rows[i * S], [a, b] = [r[0], r[A]]; f.paint('#6d5a48', 0.2).quad([a[0], a[1] - 0.45, a[2]], [b[0], b[1] - 0.45, b[2]], [b[0], b[1] - 0.05, b[2]], [a[0], a[1] - 0.05, a[2]]); }
    }
    for (const [k, i, to] of [[0, 0, -1], [last, n - 1, 1]]) {
      const d: P = [t.across[i][1] * to, -t.across[i][0] * to], r = rows[k].map((q): V => [q[0] + d[0] * 0.12, q[1], q[2] + d[1] * 0.12]), beam = (a: V, b: V, tall: number) => f.quad([a[0], a[1] - tall, a[2]], [b[0], b[1] - tall, b[2]], b, a);
      f.paint(edge, 0.02); for (let j = 0; j < A; j++) beam([r[j][0], r[j][1] + 0.12, r[j][2]], [r[j + 1][0], r[j + 1][1] + 0.12, r[j + 1][2]], 0.6);
      if (near) {
        // The open gable: a tie beam, a post and struts
        f.paint(look.struts ?? '#5d6668', 0.12);
        const a = mixed(r[0], r[ridge], 0.12), b = mixed(r[A], r[ridge], 0.12), foot = mixed([a[0], r[0][1], a[2]], [b[0], r[A][1], b[2]], 0.5), high = r[ridge][1] - r[0][1];
        beam([a[0], r[0][1] + 0.5, a[2]], [b[0], r[A][1] + 0.5, b[2]], 0.32);
        for (const e of [a, b]) {
          const s: P = [e[0] - foot[0], e[2] - foot[2]], p = (u: number, h: number): V => [foot[0] + s[0] * u, r[0][1] + 0.4 + high * h, foot[2] + s[1] * u];
          beam(p(0, 0.08), p(0.5, 0.42), 0.34); beam(p(0.78, 0.06), p(0.12, 0.62), 0.34);
          f.quad(p(-0.02, 0), p(0.02, 0), p(0.02, 0.84), p(-0.02, 0.84));
        }
      }
    }
    // The capping along the ridge, dark at Eunos
    f.paint(malay ? edge : tone, 0.02); f.sheet([-0.3, 0, 0.3].map((o) => rows.map((r): V => { const d = Math.hypot(r[A][0] - r[0][0], r[A][2] - r[0][2]); return [r[ridge][0] + ((r[A][0] - r[0][0]) / d) * o, r[ridge][1] + (o ? -0.1 : 0.22), r[ridge][2] + ((r[A][2] - r[0][2]) / d) * o]; })));
    // Two short roofs that stand above the ridge, with louvres under them
    if (kind === ROOF.TILED && !t.light) for (const [a, b] of [[0.29, 0.44], [0.56, 0.71]].map((q) => q.map((v) => Math.round(v * last)))) {
      const cut = rows.slice(a, b + 1).map((r) => [mixed(r[ridge], r[ridge - 1], 0.62), r[ridge], mixed(r[ridge], r[ridge + 1], 0.62)]), up = cut.map((r) => r.map((q): V => [q[0], q[1] + 0.95, q[2]]));
      f.paint(tone, 0.02); f.sheet(up, (k, i) => [TILES + (k * STEP) / S, 50 + Math.abs(i - 1) * 3.4]);
      f.paint('#4a3a33', 0.02); for (const o of [0, 2]) f.sheet([cut.map((r) => mixed(r[o], r[1], 0.12)), up.map((r) => mixed(r[o], r[1], 0.12))]);
      for (const k of [0, cut.length - 1]) f.sheet([cut[k], up[k]]);
    }
  };

  /** A white rib that springs from below the deck and goes over the station. */
  const rib = (i: number) => {
    const c = (t.lo[i] + t.hi[i]) / 2, w = (t.hi[i] - t.lo[i]) / 2 + 0.9 * 1.03, d: P = [t.across[i][1], -t.across[i][0]], path: P[] = [[w - 1.9, under - top - 0.5], [w - 0.35, under - top + 0.6], [w, 0]], steps = near ? 16 : 8;
    for (let k = 0; k <= steps; k++) { const a = (Math.PI * k) / steps; path.push([w * Math.cos(a), ARCH[0] + ARCH[1] * Math.sin(a)]); }
    path.push([-w, 0], [0.35 - w, under - top + 0.6], [1.9 - w, under - top - 0.5]);
    const half = 0.75, thick = 0.5, line = (s: number, inner: boolean) => path.map(([o, h], k): V => {
      const a = path[Math.max(0, k - 1)], b = path[Math.min(path.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = inner ? thick : -0.18, q = at(i, c + o - ((b[1] - a[1]) / l) * m, top + h + ((b[0] - a[0]) / l) * m);
      return [q[0] + d[0] * half * s, q[1], q[2] + d[1] * half * s];
    });
    f.paint('#e9e8e1', 0.1); f.sheet([line(-1, true), line(-1, false), line(1, false), line(1, true)]);
  };
  /** Awnings beside a concrete roof, struts under them, and the boxes with louvres that let the heat out. */
  const slab = (rows: V[][]) => {
    f.paint(look.awning ?? '#a9b4b6', 0.08); for (const [a, b] of [[0, 1], [3, 2]]) f.sheet(rows.map((r): V[] => [[r[a][0], r[a][1] + 0.05, r[a][2]], [r[b][0], r[b][1] + 0.05, r[b][2]]]));
    f.paint('#8f8c84', 0.25); f.sheet(rows.map((r) => [r[1], r[2]].map((q): V => [q[0], q[1] - 0.7, q[2]]))); for (const j of [1, 2]) f.sheet([rows.map((r) => r[j]), rows.map((r): V => [r[j][0], r[j][1] - 0.7, r[j][2]])]);
    for (const k of [0, rows.length - 1]) { const [a, b] = [rows[k][1], rows[k][2]]; f.quad([a[0], a[1] - 0.7, a[2]], [b[0], b[1] - 0.7, b[2]], b, a); }
    for (let i = 2; i < n - 1; i += 3) {
      const r = rows[i * S], m: P = [(r[1][0] + r[2][0]) / 2, (r[1][2] + r[2][2]) / 2], d: P = [t.across[i][1], -t.across[i][0]], w = Math.hypot(r[1][0] - r[2][0], r[1][2] - r[2][2]) * 0.27, h = r[1][1];
      f.paint(look.awning ?? '#a9b4b6', 0.03).box(m[0], m[1], d[0], d[1], 7, w, h, h + 2.3); f.paint(tone, 0.02).box(m[0], m[1], d[0], d[1], 6.5, w - 0.4, h + 2.3, h + 2.35);
      if (near) { f.paint('#46565f', 0.02); for (const u of [0.7, 1.1, 1.5]) f.box(m[0], m[1], d[0], d[1], 6.4, w + 0.03, h + u, h + u + 0.14, false); }
    }
  };

  // Roof
  const wings = 0.9, S = 2, U = across(kind), A = U.length - 1, own = tiled(kind), rows: [number, number, number][][] = [], eave: [number, number, number][][] = [[], []];
  for (let k = 0; k <= (n - 1) * S; k++) {
    const i = Math.min(n - 2, Math.floor(k / S)), v = k / S - i, mix = (a: number[]) => a[i] + (a[i + 1] - a[i]) * v, lo = mix(t.lo) - wings, hi = mix(t.hi) + wings, c = (lo + hi) / 2, w = (hi - lo) / 2, l: [number, number, number][] = [];
    for (let j = 0; j <= A; j++) {
      const u = U[j], r = roofAt(kind, u, k / ((n - 1) * S), w), o = c + u * w * r.full, a = at(i, o, 0), b = at(i + 1, o, 0);
      l.push([a[0] + (b[0] - a[0]) * v, top + (t.light ? r.h * 0.86 : r.h), a[2] + (b[2] - a[2]) * v]);
    }
    rows.push(l);
    for (const [e, q] of [[0, l[0]], [1, l[A]]] as const) eave[e].push(q);
  }
  f.paint(tone, own ? 0.02 : 0.1);
  f.sheet(rows, own && kind !== ROOF.GABLE ? (k, i) => [TILES + (k * STEP) / S, 50 + Math.abs(U[i]) * 11] : undefined);
  if (own) timber(rows);
  if (own || kind === ROOF.DOMES || kind === ROOF.CONCRETE) rooms();
  if (kind === ROOF.DOMES) for (let i = 0; i < n; i++) rib(i);
  if (kind === ROOF.CONCRETE) slab(rows);
  f.paint(look.edge ?? (own ? BARGE : '#eef0ee'), own ? 0.02 : 0.25); for (const e of eave) f.sheet([e, e.map((q) => [q[0], q[1] - (look.deep ?? (kind === ROOF.WAVES ? 1.1 : 0.45)), q[2]] as [number, number, number])]);
  /** A pair of steel legs in a V, that lean outwards from the deck to the edge of the roof. */
  const lean = (i: number, o: number, s: number) => {
    const d: P = [t.across[i][1], -t.across[i][0]], e = eave[s > 0 ? 0 : 1][i * S];
    for (const k of [-1, 1]) for (const w of [0, 1]) {
      const a = at(i, o + s * 0.1, top - 0.6), l = k * 2.1, m = 0.3, b: V = [e[0] + d[0] * l, e[1] - 0.35, e[2] + d[1] * l], n = t.across[i];
      if (w) f.quad([a[0] - d[0] * m, a[1], a[2] - d[1] * m], [a[0] + d[0] * m, a[1], a[2] + d[1] * m], [b[0] + d[0] * m, b[1], b[2] + d[1] * m], [b[0] - d[0] * m, b[1], b[2] - d[1] * m]);
      else f.quad([a[0] - n[0] * m, a[1], a[2] - n[1] * m], [a[0] + n[0] * m, a[1], a[2] + n[1] * m], [b[0] + n[0] * m, b[1], b[2] + n[1] * m], [b[0] - n[0] * m, b[1], b[2] - n[1] * m]);
    }
  };
  // What holds the roof at its edges
  f.paint('#b8bdbb', 0.15);
  for (let i = 1; i < n - 1; i += near ? 2 : 4) for (const [o, s] of [[t.lo[i], 1], [t.hi[i], -1]]) {
    const [x, , y] = at(i, o + s * 0.15, 0);
    if (kind === ROOF.WAVES) { f.paint('#dfe3e2', 0.12); lean(i, o - s * 0.35, s); }
    else if (kind !== ROOF.EXPO && kind !== ROOF.DOMES && !own) f.box(x, y, t.across[i][1], -t.across[i][0], 0.2, 0.2, top, top + (t.light ? 3.3 : 3.9), false);
  }
  if (kind === ROOF.WAVES) {
    // Closed below, with tall glass between thin posts and a smooth white band along the deck
    f.paint('#b9b4a6', 0.3); f.sheet(rows.map((r) => r.map((q): V => [q[0], q[1] - 1, q[2]])));
    for (const [e, o, s] of [[eave[0], t.lo, -1], [eave[1], t.hi, 1]] as const) {
      f.paint('#e4e7e6', 0.08); strip(f, (i) => [o[i] + s * 0.05, rail - 0.4], (i) => [o[i] + s * 0.45, rail + 0.3]); strip(f, (i) => [o[i] + s * 0.45, rail + 0.3], (i) => [o[i] + s * 0.05, top + 0.35]);
      for (let i = 0; i < n - 1; i++) {
        const a = at(i, o[i] - s * 0.35, top), b = at(i + 1, o[i + 1] - s * 0.35, top), roof = (k: number) => e[i * S][1] + (e[(i + 1) * S][1] - e[i * S][1]) * k - 1;
        g.quad(a, b, [b[0], roof(1), b[2]], [a[0], roof(0), a[2]]);
        if (near) for (const k of [0, 0.25, 0.5, 0.75]) f.paint('#8d7550', 0.15).box(a[0] + (b[0] - a[0]) * k, a[2] + (b[2] - a[2]) * k, t.across[i][1], -t.across[i][0], 0.06, 0.1, top, roof(k), false);
      }
    }
  }
  if (kind === ROOF.EXPO) {
    // The ticket hall has a round roof of its own, 38 m wide
    const [x, , y] = at(n - 4, t.lo[n - 4] - 9, 0), disc = Array.from({ length: 33 }, (_, i): P => [x + Math.cos((i / 32) * Math.PI * 2) * 19, y + Math.sin((i / 32) * Math.PI * 2) * 19]);
    f.paint('#d4d8da', 0.12); f.sheet([disc.map(([a, b]) => [a, top + 8.3, b] as [number, number, number]), disc.map(([a, b]) => [x + (a - x) * 0.55, top + 9.8, y + (b - y) * 0.55] as [number, number, number]), disc.map(() => [x, top + 10.3, y] as [number, number, number])]);
    for (const a of [0.8, 2.4, 3.9, 5.5]) f.paint(CONCRETE).box(x + Math.cos(a) * 12, y + Math.sin(a) * 12, 1, 0, 0.5, 0.5, ground(x, y) - 1, top + 9, false);
  }

  // Ticket hall
  const mid = t.light ? 1 : 3, floor = ground(...t.axis[m]);
  if (t.hall && near) hall(t, ground, under, f, g, (at, d, half, h) => board && name(text, at, d, half, h, h + half / 4, board));
  else if (t.hall) {
    const inset = t.light ? 0.5 : 1.6, a = m - mid, b = m + mid, base = t.hall === 2 ? floor + 5 : floor - 2, step = t.hall === 2 ? base + 0.9 : floor + 0.5, head = Math.min(under - 0.5, step + 3.2);
    if (t.hall === 2) { f.paint(CONCRETE); strip(f, (i) => [t.lo[i] + inset, base], (i) => [t.hi[i] - inset, base], a, b); }
    const sides: [(i: number) => number][] = [[(i) => t.lo[i] + inset], [(i) => t.hi[i] - inset]];
    const face = (p: (h: number) => [number, number, number], q: (h: number) => [number, number, number]) => {
      f.paint(WALL); f.quad(p(base), q(base), q(step), p(step)); f.quad(p(head), q(head), q(under), p(under));
      f.paint(WINDOW, 0.6); f.quad(p(step), q(step), q(head), p(head));
    };
    for (const [o] of sides) for (let i = a; i < b; i++) face((h) => at(i, o(i), h), (h) => at(i + 1, o(i + 1), h));
    for (const e of [a, b]) for (let k = 0; k < 2; k++) { const lo = sides[0][0](e), w = sides[1][0](e) - lo; face((h) => at(e, lo + (w * k) / 2, h), (h) => at(e, lo + (w * (k + 1)) / 2, h)); }
  }
  const floorAt = ground(...t.axis[m]);
  // The name on both sides, in the middle and towards both ends. Between two ribs where there are any
  if (board) for (const j of t.light || !near ? [m] : [m - 5, m, m + 5]) for (const [o, s] of [[t.lo, 1], [t.hi, -1]] as const) {
    const ribs = kind === ROOF.DOMES, a = at(j, o[j] - s * (ribs ? 0.75 : 0.4), 0), b = at(j + 1, o[j + 1] - s * (ribs ? 0.75 : 0.4), 0), k = ribs ? 0.5 : 0, h = rail - (t.light ? 1.4 : 1.9);
    name(text, [a[0] + (b[0] - a[0]) * k, a[2] + (b[2] - a[2]) * k], [t.across[j][1] * s, -t.across[j][0] * s], t.light ? 5 : ribs ? 3.2 : 8, h, h + (t.light ? 1.25 : ribs ? 0.8 : 2), board);
    // A large one below the ribs, on the wall of the hall
    if (ribs && j === m && t.hall === 1 && under - floorAt > 7) { const q = at(m, o[m] + s * 1.35, 0); name(text, [q[0], q[2]], [t.across[m][1] * s, -t.across[m][0] * s], 8, under - 2.5, under - 0.5, board); }
  }

  // The rest of a larger building, under its mapped outline
  for (const w of t.wings) {
    const g0 = Math.min(...w.map((p) => ground(...p))) - 0.05, h = g0 + 5.6;
    f.paint('#c3c7c4', 0.05); f.lid(w, h);
    w.forEach((p, i) => {
      const q = w[(i + 1) % w.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = near ? Math.max(1, Math.round(l / 4)) : 1, d: P = [(q[0] - p[0]) / (l || 1), (q[1] - p[1]) / (l || 1)];
      const pane = (a: number, b: number, h0: number, h1: number, out = 0) => { const u = (s: number, k: number): [number, number, number] => [p[0] + d[0] * s + d[1] * out, k, p[1] + d[1] * s - d[0] * out]; f.quad(u(a, h0), u(b, h0), u(b, h1), u(a, h1)); };
      f.paint('#6d8388', 0.55); pane(0, l, g0, h - 1.5); f.paint(WALL); pane(0, l, h - 1.5, h + 0.5);
      if (near && l > 1.5) for (let k = 0; k < n; k++) {
        // Bays of glass between columns, over a dark base. A few are solid
        const a = (l * k) / n, b = (l * (k + 1)) / n;
        f.paint('#6f7371', 0.03); pane(a, b, g0, g0 + 0.35, 0.05); f.paint('#59656a', 0.05); pane(a, b, g0 + 2.75, g0 + 2.87, 0.05);
        for (const s of [1, 2]) { const c = a + ((b - a) * s) / 3; pane(c - 0.05, c + 0.05, g0, h - 1.5, 0.05); }
        if ((k + i) % 5 === 3) { f.paint(WALL, 0.05); pane(a, b, g0 + 0.35, h - 1.5, 0.06); }
        f.paint('#e3e0d7', 0.08).box(p[0] + d[0] * a, p[1] + d[1] * a, d[0], d[1], 0.24, 0.24, g0, h - 1.2, false);
      }
    });
  }

  // Bridges over the road, each down to an exit
  for (const [a, b] of t.bridges) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: P = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, h = floor + 5.6, foot = ground(...b);
    f.paint(CONCRETE).box(x, y, d[0], d[1], l / 2 + 1.6, 1.7, h - 0.6, h);
    f.paint('#cfd6d6', 0.1).box(x, y, d[0], d[1], l / 2 + 2, 2, h + 2.9, h + 3.05);
    for (const s of [-1, 1]) {
      const ox = -d[1] * 1.6 * s, oy = d[0] * 1.6 * s;
      g.quad([a[0] + ox, h, a[1] + oy], [b[0] + ox, h, b[1] + oy], [b[0] + ox, h + 1.2, b[1] + oy], [a[0] + ox, h + 1.2, a[1] + oy]);
      if (near) for (let k = 0; k <= Math.floor(l / 5); k++) f.paint(DARK).box(a[0] + d[0] * k * 5 + ox, a[1] + d[1] * k * 5 + oy, d[0], d[1], 0.07, 0.07, h, h + 2.9, false);
    }
    // Lift shaft at the end, and stairs beside it that run along the road
    f.paint(WALL, 0.1).box(b[0] + d[0] * 2.8, b[1] + d[1] * 2.8, d[0], d[1], 1.2, 1.2, foot - 1, h + 3.6);
    const e: P = [-d[1], d[0]], run = (h - foot) * 1.75, u = (s: number, o: number, k: number): [number, number, number] => [b[0] + e[0] * s + d[0] * o, k, b[1] + e[1] * s + d[1] * o];
    f.paint(FLOOR, 0.1); f.quad(u(1.5, -1.2, h), u(1.5, 1.2, h), u(1.5 + run, 1.2, foot), u(1.5 + run, -1.2, foot)); f.quad(u(1.5, -1.2, h - 0.5), u(1.5, 1.2, h - 0.5), u(1.5 + run, 1.2, foot - 0.5), u(1.5 + run, -1.2, foot - 0.5));
    f.paint(WALL); for (const o of [-1.25, 1.25]) f.quad(u(1.5, o, h - 0.6), u(1.5 + run, o, foot - 0.6), u(1.5 + run, o, foot + 1), u(1.5, o, h + 1));
    f.paint('#cfd6d6', 0.1); f.quad(u(1.2, -1.6, h + 3), u(1.2, 1.6, h + 3), u(1.5 + run, 1.6, foot + 2.7), u(1.5 + run, -1.6, foot + 2.7));
  }
}
/** A board with the station's name, read from the side its direction runs left to right on. */
function name(to: Faces, [x, y]: P, [dx, dy]: P, half: number, h0: number, h1: number, uv: [number, number, number, number]) {
  to.quad([x - dx * half, h0, y - dy * half], [x + dx * half, h0, y + dy * half], [x + dx * half, h1, y + dy * half], [x - dx * half, h1, y - dy * half], uv);
}

const open: Open = async (city) => {
  const s = await city.load('stations.bin'), all = stations(s), names = JSON.parse(new TextDecoder().decode(s.names as Uint8Array)) as [string, string[]][], boards = new Boards(names), signs = lettering(boards.texture), ground = flatGround(city.ground);
  return {
    rings: [450, 3200],
    block(spots, tile, lod) {
      const f = new Faces(), g = new Faces(), text = new Faces(), group = new THREE.Group();
      // From afar the glass is painted, which saves a draw call for each square
      for (const p of spots) { const i = tile.p_ref[p.i]; raise(all[i], p.kind, lookOf(names[i][1]), ground, lod === 0, f, lod ? f : g, text, lod === 0 ? boards.of(i) : null); }
      const body = f.mesh(solid), panes = g.mesh(glass), title = text.mesh(signs);
      if (body) { body.castShadow = body.receiveShadow = true; body.customDepthMaterial = depth; }
      for (const o of [body, panes, title]) if (o) group.add(o);
      return group;
    },
  };
};
export default open;
