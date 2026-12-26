import * as THREE from 'three';
import { LINE_COLOURS, lineOfCode, type Sections } from '../../data/schema';
import { glow } from '../glow';
import { Faces, depth, flatGround, glass, lettering, solid } from '../stations/shapes';
import { pitKey, pits } from './pits';
import { Boards } from '../stations/sign';
import type { Open } from '../types';

type P = [number, number];
type Q = [number, number, number];
interface Door { at: P; out: P; half: number }
export interface Entrance { ring: P[]; doors: Door[] }

/** Unpacks the entrance buildings that pipeline/city/exits.py wrote. Outlines run anticlockwise. */
export function entrances(s: Sections): Entrance[] {
  let k = 0;
  const out: Entrance[] = Array.from(s.e_n, (n) => ({ ring: Array.from({ length: n }, (): P => [s.e_xy[k * 2] / 100, s.e_xy[k++ * 2 + 1] / 100]), doors: [] }));
  s.o_ring.forEach((r, i) => out[r].doors.push({ at: [s.o_xy[i * 2] / 100, s.o_xy[i * 2 + 1] / 100], out: [s.o_out[i * 2] / 1e4, s.o_out[i * 2 + 1] / 1e4], half: s.o_half[i] / 10 }));
  return out;
}

/** The parts of a wall that stay closed, as fractions of its length. */
export function walls(a: P, b: P, doors: Door[]): [number, number][] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: P = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], gaps: [number, number][] = [];
  for (const { at, half } of doors) {
    const u = (at[0] - a[0]) * d[0] + (at[1] - a[1]) * d[1], off = Math.abs((at[0] - a[0]) * d[1] - (at[1] - a[1]) * d[0]);
    if (off < 0.2 && u > 0 && u < l) gaps.push([Math.max(0, (u - half) / l), Math.min(1, (u + half) / l)]);
  }
  const out: [number, number][] = [];
  let from = 0;
  for (const [s, e] of gaps.sort((x, y) => x[0] - y[0])) { if (s > from) out.push([from, s]); from = Math.max(from, e); }
  if (from < 1) out.push([from, 1]);
  return out.filter(([s, e]) => (e - s) * l > 0.15);
}

const HIGH = 3.5, FASCIA = 0.6, EAVES = 0.7, STEEL = '#59656a', PALE = '#dfe1dd', STONE = '#b9b4a8';

/** An entrance: glass on a low stone base, steel posts and a flat roof that reaches out over the pavement. */
function raise({ ring, doors }: Entrance, ground: (x: number, y: number) => number, near: boolean, f: Faces, g: Faces) {
  const n = ring.length, at = ring.map((p) => ground(...p)), floor = Math.max(...at) + 0.06, top = floor + HIGH;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: P = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], q = (u: number, h: number): [number, number, number] => [a[0] + (b[0] - a[0]) * u, h, a[1] + (b[1] - a[1]) * u];
    f.paint(STONE).quad(q(0, at[i] - 0.05), q(1, at[(i + 1) % n] - 0.05), q(1, floor), q(0, floor)); // no deeper, or it shows through the pavement
    for (const [s, e] of walls(a, b, doors)) {
      f.paint(STONE, 0.1).quad(q(s, floor), q(e, floor), q(e, floor + 0.35), q(s, floor + 0.35));
      if (near) g.quad(q(s, floor + 0.35), q(e, floor + 0.35), q(e, top), q(s, top));
      else f.paint('#8ba3a6', 0.8).quad(q(s, floor + 0.35), q(e, floor + 0.35), q(e, top), q(s, top));
      if (!near) continue;
      const k = Math.max(1, Math.round(((e - s) * l) / 2.4));
      for (let j = 0; j <= k; j++) { const [x, , y] = q(s + ((e - s) * j) / k, 0); f.paint(STEEL, 0.05).box(x, y, d[0], d[1], 0.05, 0.07, floor, top, false); }
      f.box(...mid(q(s, 0), q(e, 0)), d[0], d[1], ((e - s) * l) / 2, 0.05, floor + 2.35, floor + 2.43, false);
    }
  });
  f.paint('#9b978d', 0.45).lid(ring, floor);
  // The roof, a little larger than the walls
  const wide = ring.map((p, i): P => {
    const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], u = Math.hypot(p[0] - a[0], p[1] - a[1]), v = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const x = (p[1] - a[1]) / u + (b[1] - p[1]) / v, y = -(p[0] - a[0]) / u - (b[0] - p[0]) / v, s = (EAVES * 2) / Math.max(x * x + y * y, 1);
    return [p[0] + x * s, p[1] + y * s];
  });
  f.paint('#d6d3c8', 0.7).lid(wide, top);
  f.paint(PALE, 0.08).lid(wide, top + FASCIA);
  wide.forEach((a, i) => { const b = wide[(i + 1) % n]; f.quad([a[0], top, a[1]], [b[0], top, b[1]], [b[0], top + FASCIA, b[1]], [a[0], top + FASCIA, a[1]]); });
  // Steps up to a door where the land falls away
  if (near) for (const { at: [x, y], out: o, half } of doors) {
    const rise = floor - ground(x + o[0], y + o[1]), k = Math.min(9, Math.ceil(rise / 0.16) - 1);
    for (let j = 1; j <= k; j++) f.paint(j % 2 ? '#a5a093' : STONE, 0.1).box(x + o[0] * (j * 0.3 - 0.15), y + o[1] * (j * 0.3 - 0.15), -o[1], o[0], half, 0.15, floor - rise - 0.05, floor - (rise * j) / (k + 1));
  }
  // Stairs and escalators lead down behind the first door, in a pit that the shader draws
  if (near) for (const { at: [x, y], out: o, half } of doors.slice(0, 1)) {
    const c = (a: number, r: number): P => [x - o[0] * a + o[1] * r, y - o[1] * a - o[0] * r], fits = (l: number, w: number) => [[1.6, w], [1.6, -w], [1.6 + l, w], [1.6 + l, -w]].every(([a, r]) => inside(c(a, r * 1.12), ring));
    const size = [[6.4, 2.1], [6.4, 1.6], [5, 2.1], [5, 1.6], [4, 1.3], [3, 1]].find(([l, w]) => w <= half + 0.8 && fits(l, w));
    if (!size) continue;
    const [l, w] = size, h = (q: P, up: number): [number, number, number] => [q[0], floor + up, q[1]];
    pits.set(pitKey(...c(1.6, 0)), { floor, l, w });
    f.pit([c(1.6, w), c(1.6, -w), c(1.6 + l, -w), c(1.6 + l, w)].map((q) => h(q, 0.015)) as [Q, Q, Q, Q], [-o[0], -o[1]], l, w);
    for (const [p, q] of [[c(1.6, w), c(1.6 + l, w)], [c(1.6 + l, w), c(1.6 + l, -w)], [c(1.6 + l, -w), c(1.6, -w)]]) {
      g.quad(h(p, 0), h(q, 0), h(q, 1.05), h(p, 1.05));
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      f.paint('#aeb5b7', 0.2).box((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (q[0] - p[0]) / d, (q[1] - p[1]) / d, d / 2, 0.04, floor + 1.05, floor + 1.12);
    }
    // Where the handrails of the escalators begin
    if (w > 1.2) for (const r of [-0.36, 0.36]) { const q = c(1.6, w * r); f.paint('#9aa3a5', 0.15).box(q[0], q[1], o[0], o[1], 0.5, 0.025, floor, floor + 0.88, false); f.paint('#1d2123').box(q[0], q[1], o[0], o[1], 0.55, 0.05, floor + 0.88, floor + 0.95); }
  }
  if (near && doors.length) furnish(ring, doors[0], floor, top, f);
  return { floor, top };
}
/** What stands inside: a clad wall at the far end with lit maps and posters, a lift where there is room behind the stairs, and rows of lamps. Layouts are estimates. */
function furnish(ring: P[], { at: [x, y], out: o, half }: Door, floor: number, top: number, f: Faces) {
  const c = (a: number, r: number): P => [x - o[0] * a + o[1] * r, y - o[1] * a - o[0] * r], q = (a: number, r: number, h: number): Q => { const p = c(a, r); return [p[0], floor + h, p[1]]; };
  let deep = 0; while (deep < 40 && inside(c(deep + 0.25, 0), ring)) deep += 0.25;
  if (deep < 2.5) return;
  const reach = (a: number, side: number) => { let r = 0; while (r < 12 && inside(c(a, (r + 0.2) * side), ring)) r += 0.2; return r; };
  const back = deep - 0.35, l = reach(back, -1) - 0.15, r = reach(back, 1) - 0.15, tall = top - floor;
  if (l + r > 1.2) {
    f.paint('#a9b0b0', 0.4).quad(q(back, -l, 0), q(back, r, 0), q(back, r, tall), q(back, -l, tall));
    f.paint('#5f7478', 0.4).quad(q(back - 0.02, -l, tall - 0.75), q(back - 0.02, r, tall - 0.75), q(back - 0.02, r, tall - 0.55), q(back - 0.02, -l, tall - 0.55));
    // Panels: a map on pale paper with a few coloured lines, then posters
    const n = Math.min(4, Math.floor((l + r) / 1.5));
    for (let i = 0; i < n; i++) {
      const m = -l + ((l + r) * (i + 0.5)) / n, pane = (a: number, b: number, h0: number, h1: number, off: number) => f.quad(q(back - off, m + a, h0), q(back - off, m + b, h0), q(back - off, m + b, h1), q(back - off, m + a, h1));
      f.paint('#2b3235', 0.2); pane(-0.55, 0.55, 0.85, 2.35, 0.04); f.paint(['#efece0', '#c98a5b', '#7fa7a0', '#d8c27a'][i], 0.9); pane(-0.49, 0.49, 0.91, 2.29, 0.05);
      if (i) { f.paint(['', '#f0e4d2', '#e9efe8', '#a9583f'][i], 0.9); pane(-0.4, 0.4, 1.05, 1.4, 0.06); pane(-0.2, 0.2, 1.6, 2.1, 0.06); }
      else for (const [t, h] of [['#d42e12', 1.2], ['#009645', 1.5], ['#fa9e0d', 1.85], ['#005ec4', 2.05]] as const) { f.paint(t, 0.7); pane(-0.42 + h * 0.06, 0.42, h, h + 0.035, 0.06); }
    }
  }
  const lift = back - 1.4;
  if (lift > 9.8 && Math.min(reach(lift, 1), reach(lift, -1)) > 1.3) {
    const m = c(lift, 0);
    f.paint('#c4cac9', 0.35).box(m[0], m[1], o[0], o[1], 0.95, 0.95, floor, floor + 2.75);
    f.paint('#7f898b', 0.4).quad(q(lift - 0.97, -0.5, 0.02), q(lift - 0.97, 0.5, 0.02), q(lift - 0.97, 0.5, 2.1), q(lift - 0.97, -0.5, 2.1));
    f.paint('#3a4245', 0.2).quad(q(lift - 0.98, -0.012, 0.02), q(lift - 0.98, 0.012, 0.02), q(lift - 0.98, 0.012, 2.1), q(lift - 0.98, -0.012, 2.1));
  }
  // A long hall: on each way through it a row of gates and machines, then benches, columns and boards along its middle
  const way = (from: P, e: P) => {
    const w = (a: number, r: number): P => [from[0] + e[0] * a - e[1] * r, from[1] + e[1] * a + e[0] * r], span = (a: number, side: number) => { let r = 0; while (r < 12 && inside(w(a, (r + 0.2) * side), ring)) r += 0.2; return r; };
    for (let a = 7, k = 0; a < 70 && inside(w(a + 3, 0), ring); a += 5, k++) {
      const u = 0.45 - span(a, -1), v = span(a, 1) - 0.45, wide = v - u, m = (u + v) / 2, box = (r: number, da: number, dr: number, h0: number, h1: number, s = a) => { const p = w(s, r); f.box(p[0], p[1], e[0], e[1], da, dr, floor + h0, floor + h1); };
      if (wide < 3) continue;
      if (!k) {
        for (let r = u + 0.5; r < v - 0.4; r += 0.95) { f.paint('#c3c8c9', 0.35); box(r, 0.85, 0.12, 0, 1.02); f.paint('#3fbf6b', 1.2); box(r, 0.88, 0.06, 0.84, 0.92); }
        f.paint('#17383f', 0.5); box(m, 0.08, Math.min(3, wide / 2 - 0.4), 2.35, 2.8); f.paint('#e8efec', 0.9); box(m, 0.09, Math.min(2.2, wide / 2 - 0.8), 2.52, 2.63);
      } else if (k % 3 === 1) {
        f.paint('#d8dcdc', 0.35); box(v - 0.45, 1.9, 0.4, 0, 1.95); f.paint('#5fa3c9', 1.1); for (const s of [-1.2, 0, 1.2]) box(v - 0.87, 0.35, 0.03, 1, 1.55, a + s);
        f.paint('#5b6265', 0.1); box(m, 0.9, 0.22, 0.4, 0.47); for (const s of [-0.7, 0.7]) box(m, 0.07, 0.2, 0, 0.4, a + s);
      } else if (k % 3 === 2) {
        f.paint('#17383f', 0.4); box(m, 0.07, 0.7, 0, 2.1); f.paint('#efece0', 0.9); box(m, 0.08, 0.6, 0.8, 1.95);
      } else { f.paint('#d9d7cf', 0.3); box(m, 0.35, 0.35, 0, tall); f.paint('#8b6a4c', 0.1); box(m, 0.75, 0.75, 0.4, 0.48); }
    }
  };
  if (deep > 18) way(c(5, 0), [-o[0], -o[1]]);
  else if (deep > 3.5) for (const s of [1, -1]) way(c(deep / 2, 0), [o[1] * s, -o[0] * s]);
  // Lamps across the ceiling, and a dark beam between them
  for (let a = 1.2; a < deep - 0.8; a += 1.8) {
    const u = -reach(a, -1) + 0.3, v = reach(a, 1) - 0.3;
    if (v - u < 1) continue;
    f.paint('#fffaf0', 1.3).quad(q(a - 0.06, u, tall - 0.04), q(a + 0.06, u, tall - 0.04), q(a + 0.06, v, tall - 0.04), q(a - 0.06, v, tall - 0.04));
    f.paint('#6d777a', 0.1).quad(q(a + 0.9, u, tall - 0.22), q(a + 0.9, v, tall - 0.22), q(a + 0.9, v, tall), q(a + 0.9, u, tall));
  }
  // A post with directions beside the door
  if (half < reach(1, 1) - 0.6) { const p = c(1, half + 0.35); f.paint('#17383f', 0.3).box(p[0], p[1], -o[1], o[0], 0.3, 0.06, floor, floor + 1.9); f.paint('#dfe8e6', 0.8).quad(q(0.93, half + 0.12, 1.1), q(0.93, half + 0.58, 1.1), q(0.93, half + 0.58, 1.75), q(0.93, half + 0.12, 1.75)); }
}
const mid = (a: readonly number[], b: readonly number[]): P => [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2];
function inside([x, y]: P, ring: P[]) {
  let hit = false;
  ring.forEach(([ax, ay], i) => { const [bx, by] = ring[(i + 1) % ring.length]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit; });
  return hit;
}

const open: Open = async (city) => {
  const s = await city.load('entrances.bin'), all = entrances(s), text = JSON.parse(new TextDecoder().decode(s.text as Uint8Array)) as { stations: [string, string[]][]; codes: string[] };
  const boards = new Boards(text.stations, 14, text.codes), signs = lettering(boards.texture), ground = flatGround(city.ground);
  return {
    rings: [260, 1400],
    block(spots, tile, lod) {
      const f = new Faces(), g = new Faces(), t = new Faces(), near = lod === 0, group = new THREE.Group();
      for (const p of spots) {
        const ring = tile.p_ring[p.i], o: P = [Math.sin(p.heading), Math.cos(p.heading)], along: P = [-o[1], o[0]];     // left to right for someone who faces the sign
        if (ring < 65535) raise(all[ring], ground, near, f, g);
        if (!near) continue;
        const board = (x: number, y: number, half: number, h0: number, h1: number, uv: [number, number, number, number]) =>
          t.quad([x - along[0] * half, h0, y - along[1] * half], [x + along[0] * half, h0, y + along[1] * half], [x + along[0] * half, h1, y + along[1] * half], [x - along[0] * half, h1, y - along[1] * half], uv);
        const code = boards.code(tile.p_code[p.i]), name = boards.of(tile.p_station[p.i]);
        if (tile.p_own[p.i]) {
          // Over the door, on the edge of the roof
          const e = all.find((q) => q.doors.some((d) => Math.hypot(d.at[0] - p.x, d.at[1] - p.y) < 0.1)), h = Math.max(...(e?.ring ?? [[p.x, p.y] as P]).map((q) => ground(...q))) + 0.06 + HIGH + 0.03, x = p.x + o[0] * (EAVES + 0.12), y = p.y + o[1] * (EAVES + 0.12);
          board(x - along[0] * 1.95, y - along[1] * 1.95, 0.3, h, h + 0.6, code);
          board(x + along[0] * 0.35, y + along[1] * 0.35, 1.95, h + 0.05, h + 0.54, name);
        } else {
          // A post with the letter of the exit on both sides, in the colour of the line
          const h = ground(p.x, p.y), line = LINE_COLOURS[lineOfCode(text.stations[tile.p_station[p.i]][1][0] ?? '')];
          f.paint('#4a5258', 0.1).box(p.x, p.y, along[0], along[1], 0.42, 0.1, h - 0.05, h + 3);
          f.paint(line, 0.7).box(p.x, p.y, along[0], along[1], 0.44, 0.12, h + 3, h + 3.16);
          for (const k of [1, -1]) {
            const x = p.x + o[0] * 0.115 * k, y = p.y + o[1] * 0.115 * k, r = along.map((v) => v * k) as P;
            const face = (half: number, h0: number, h1: number, uv: [number, number, number, number]) => t.quad([x - r[0] * half, h0, y - r[1] * half], [x + r[0] * half, h0, y + r[1] * half], [x + r[0] * half, h1, y + r[1] * half], [x - r[0] * half, h1, y - r[1] * half], uv);
            face(0.36, h + 2.2, h + 2.92, code); face(0.4, h + 2.05, h + 2.15, name);
          }
        }
      }
      const body = f.mesh(solid), panes = g.mesh(glass), names = t.mesh(signs);
      if (body) { body.castShadow = body.receiveShadow = true; body.customDepthMaterial = depth; }
      for (const m of [body, panes, names]) if (m) group.add(m);
      const doors = spots.flatMap((p) => all[tile.p_ring[p.i]]?.doors ?? []).flatMap(({ at, out }) => [at[0] + out[0] * 1.5, at[1] + out[1] * 1.5]);
      if (doors.length) glow(group, city, doors, 0.8);
      return group;
    },
  };
};
export default open;
