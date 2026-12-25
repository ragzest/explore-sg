import * as THREE from 'three';
import { LINE_COLOURS, lineOfCode, type Sections } from '../../data/schema';
import { Faces, depth, flatGround, glass, lettering, solid } from '../stations/shapes';
import { Boards } from '../stations/sign';
import type { Open } from '../types';

type P = [number, number];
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
  const n = ring.length, at = ring.map((p) => ground(...p)), base = Math.min(...at) - 0.6, floor = Math.max(...at) + 0.06, top = floor + HIGH;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: P = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], q = (u: number, h: number): [number, number, number] => [a[0] + (b[0] - a[0]) * u, h, a[1] + (b[1] - a[1]) * u];
    f.paint(STONE).quad(q(0, base), q(1, base), q(1, floor), q(0, floor));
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
  f.paint('#f3eedd', 0.95).lid(wide, top);
  f.paint(PALE, 0.08).lid(wide, top + FASCIA);
  wide.forEach((a, i) => { const b = wide[(i + 1) % n]; f.quad([a[0], top, a[1]], [b[0], top, b[1]], [b[0], top + FASCIA, b[1]], [a[0], top + FASCIA, a[1]]); });
  // Steps up to a door where the land falls away
  if (near) for (const { at: [x, y], out: o, half } of doors) {
    const rise = floor - ground(x + o[0], y + o[1]), k = Math.min(9, Math.ceil(rise / 0.16) - 1);
    for (let j = 1; j <= k; j++) f.paint(STONE, 0.1).box(x + o[0] * (j * 0.3 - 0.15), y + o[1] * (j * 0.3 - 0.15), -o[1], o[0], half, 0.15, base, floor - (rise * j) / (k + 1));
  }
  // Stairs lead down behind the first door
  if (near) for (const { at: [x, y], out: o, half } of doors.slice(0, 1)) {
    const c: P = [x - o[0] * 3.6, y - o[1] * 3.6], w = Math.min(half, 1.5) * 0.8;
    if (!inside(c, ring)) continue;
    f.paint('#2b2f31').box(c[0], c[1], o[0], o[1], 2.1, w, floor + 0.01, floor + 0.03);
    f.paint('#777f82', 0.2); for (let j = 0; j < 6; j++) f.box(c[0] + o[0] * (1.9 - j * 0.32), c[1] + o[1] * (1.9 - j * 0.32), -o[1], o[0], w, 0.03, floor + 0.03, floor + 0.045);
    f.paint(STEEL); for (const s of [-1, 1]) f.box(c[0] - o[1] * s * (w + 0.06), c[1] + o[0] * s * (w + 0.06), o[0], o[1], 2.1, 0.05, floor, floor + 1);
  }
  return { floor, top };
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
          f.paint('#4a5258', 0.1).box(p.x, p.y, along[0], along[1], 0.42, 0.1, h - 0.3, h + 3);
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
      return group;
    },
  };
};
export default open;
