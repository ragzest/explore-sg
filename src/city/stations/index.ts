import * as THREE from 'three';
import type { Sections } from '../../data/schema';
import type { Open } from '../types';
import { hall } from './hall';
import { ROOF, ROOF_COLOUR, roofAt } from './roofs';
import { Faces, depth, flatGround, glass, lettering, solid } from './shapes';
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

const CONCRETE = '#c9c6be', WALL = '#dcd9d0', DARK = '#4b5357', FLOOR = '#a9a59b', WINDOW = '#8fa9ad';

/** One station. `near` adds what only shows from close by: screen doors, columns, benches and signs. */
function raise(t: Station, kind: number, ground: (x: number, y: number) => number, near: boolean, f: Faces, g: Faces, text: Faces, board: [number, number, number, number] | null) {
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
      if (i % 2) for (const o of wide > 8 ? [-wide * 0.22, wide * 0.22] : [0]) {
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

  // Roof
  const wings = 0.9, S = kind === ROOF.DOMES || kind === ROOF.MALAY ? 4 : 2, A = 12, rows: [number, number, number][][] = [], eave: [number, number, number][][] = [[], []];
  for (let k = 0; k <= (n - 1) * S; k++) {
    const i = Math.min(n - 2, Math.floor(k / S)), v = k / S - i, mix = (a: number[]) => a[i] + (a[i + 1] - a[i]) * v, lo = mix(t.lo) - wings, hi = mix(t.hi) + wings, c = (lo + hi) / 2, w = (hi - lo) / 2, l: [number, number, number][] = [];
    for (let j = 0; j <= A; j++) {
      const u = (j / A) * 2 - 1, r = roofAt(kind, u, k / ((n - 1) * S), w), o = c + u * w * r.full, a = at(i, o, 0), b = at(i + 1, o, 0);
      l.push([a[0] + (b[0] - a[0]) * v, top + (t.light ? r.h * 0.86 : r.h), a[2] + (b[2] - a[2]) * v]);
    }
    rows.push(l);
    for (const [e, q] of [[0, l[0]], [1, l[A]]] as const) eave[e].push(q);
  }
  f.paint(t.light && kind === ROOF.VAULT ? '#8fb5b2' : ROOF_COLOUR[kind], 0.1); f.sheet(rows);
  f.paint('#eef0ee', 0.25); for (const e of eave) f.sheet([e, e.map((q) => [q[0], q[1] - 0.45, q[2]] as [number, number, number])]);
  // What holds the roof at its edges
  f.paint('#b8bdbb', 0.15);
  for (let i = 1; i < n - 1; i += near ? 2 : 4) for (const [o, s] of [[t.lo[i], 1], [t.hi[i], -1]]) {
    const [x, , y] = at(i, o + s * 0.15, 0);
    if (kind !== ROOF.EXPO) f.box(x, y, t.across[i][1], -t.across[i][0], 0.2, 0.2, top, top + (t.light ? 3.3 : 3.9), false);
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
  if (board) for (const [o, s] of [[t.lo[m], 1], [t.hi[m], -1]]) {
    const [x, , y] = at(m, o - s * 0.4, 0), h = rail - (t.light ? 1.4 : 1.9);
    name(text, [x, y], [t.across[m][1] * s, -t.across[m][0] * s], t.light ? 5 : 8, h, h + (t.light ? 1.25 : 2), board);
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
  const s = await city.load('stations.bin'), all = stations(s), boards = new Boards(JSON.parse(new TextDecoder().decode(s.names as Uint8Array)) as [string, string[]][]), signs = lettering(boards.texture), ground = flatGround(city.ground);
  return {
    rings: [450, 3200],
    block(spots, tile, lod) {
      const f = new Faces(), g = new Faces(), text = new Faces(), group = new THREE.Group();
      // From afar the glass is painted, which saves a draw call for each square
      for (const p of spots) { const i = tile.p_ref[p.i]; raise(all[i], p.kind, ground, lod === 0, f, lod ? f : g, text, lod === 0 ? boards.of(i) : null); }
      const body = f.mesh(solid), panes = g.mesh(glass), names = text.mesh(signs);
      if (body) { body.castShadow = body.receiveShadow = true; body.customDepthMaterial = depth; }
      for (const o of [body, panes, names]) if (o) group.add(o);
      return group;
    },
  };
};
export default open;
