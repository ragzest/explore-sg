import earcut from 'earcut';
import { HALL, HIGH, RAMP, type Tunnels } from '../../travel/tunnels';
import { build, type Berth } from './berths';

/** One square of the map, as plain arrays: ramps, tunnels and halls are drawn in different passes. */
export interface Batch { /** x, metres above the street, z */ pos: number[]; /** metres across or up, metres along, half width or height, and what it is */ at: number[] }
export interface Square { solid: Batch[]; /** Outlines of the ramps at street level, and of doorways: 0 for tunnels, 1 for halls. */ hole: number[][]; berths: Berth[] }
export const FLOOR = 0, ROOF = 1, WALL = 2, LINTEL = 3;
/** Parts of a berth. FLAT carries its colour in place of the metres. */
export const PLATFORM = 4, GLASS = 5, PAINT = 6, FLAT = 7;
export const CHUNK = 500;
const PARAPET = 0.9;

export interface Door { x: number; y: number; heading: number; half: number; down: number; hall: boolean }

/** Cuts all the shapes into squares, so that only those near the rider are ever built. */
export function squares(map: Tunnels, doors: Door[], berths: Berth[] = []) {
  const s = map.s, out = new Map<string, (() => void)[]>(), made = { now: null as Square | null };
  const later = (x: number, y: number, build: () => void) => { const k = `${Math.floor(x / CHUNK)}_${Math.floor(y / CHUNK)}`, l = out.get(k); if (l) l.push(build); else out.set(k, [build]); };
  const quad = (b: Batch, p: number[][], a: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) { b.pos.push(p[i][0], p[i][2], -p[i][1]); b.at.push(...a[i]); } };

  for (const l of map.list) {
    let run = 0;
    const side: number[][] = [];
    for (let k = l.from; k < l.from + l.n; k++) {
      const a = Math.max(l.from, k - 1), b = Math.min(l.from + l.n - 1, k + 1), dx = map.x[b] - map.x[a], dy = map.y[b] - map.y[a], e = Math.hypot(dx, dy) || 1, w = l.half + 0.15;
      if (k > l.from) run += Math.hypot(map.x[k] - map.x[k - 1], map.y[k] - map.y[k - 1]);
      side.push([map.x[k] - (dy / e) * w, map.y[k] + (dx / e) * w, map.x[k] + (dy / e) * w, map.y[k] - (dx / e) * w, -map.down[k], run]);
    }
    for (let i = 1; i < side.length; i++) {
      const p = side[i - 1], q = side[i], w = l.half;
      later(p[0], p[1], () => {
        const b = made.now!.solid[l.cover], at = (kind: number) => [[-w, p[5], w, kind], [w, p[5], w, kind], [w, q[5], w, kind], [-w, q[5], w, kind]];
        quad(b, [[p[0], p[1], p[4]], [p[2], p[3], p[4]], [q[2], q[3], q[4]], [q[0], q[1], q[4]]], at(FLOOR));
        if (l.cover !== RAMP) quad(b, [[p[2], p[3], p[4] + HIGH], [p[0], p[1], p[4] + HIGH], [q[0], q[1], q[4] + HIGH], [q[2], q[3], q[4] + HIGH]], [[w, p[5], w, ROOF], [-w, p[5], w, ROOF], [-w, q[5], w, ROOF], [w, q[5], w, ROOF]]);
      });
    }
  }
  for (let r = 0, i = 0; r < s.w_n.length; i += s.w_n[r++]) for (let k = i + 1, run = 0; k < i + s.w_n[r]; k++) {
    const cover = s.w_cover[r], v = [k - 1, k].map((j) => [s.w_xy[j * 2] / 20, s.w_xy[j * 2 + 1] / 20, s.w_down[j] / 50]), [a, b] = v, l = Math.hypot(b[0] - a[0], b[1] - a[1]), from = run;
    run += l;
    later(a[0], a[1], () => {
      const tall = (d: number) => (cover === RAMP ? d + Math.min(PARAPET, d * 0.6) : HIGH), ha = tall(a[2]), hb = tall(b[2]);
      quad(made.now!.solid[cover], [[b[0], b[1], -b[2]], [a[0], a[1], -a[2]], [a[0], a[1], ha - a[2]], [b[0], b[1], hb - b[2]]], [[0, from + l, hb, WALL], [0, from, ha, WALL], [ha, from, ha, WALL], [hb, from + l, hb, WALL]]);
    });
  }
  const rings: { xy: number[]; holes: number[] }[] = [];
  for (let r = 0, i = 0; r < s.o_n.length; i += s.o_n[r++]) {
    if (!s.o_hole[r]) rings.push({ xy: [], holes: [] });
    const g = rings[rings.length - 1];
    if (s.o_hole[r]) g.holes.push(g.xy.length / 2);
    for (let k = i * 2; k < (i + s.o_n[r]) * 2; k++) g.xy.push(s.o_xy[k] / 20);
  }
  for (const { xy, holes } of rings) later(xy[0], xy[1], () => { for (const i of earcut(xy, holes)) made.now!.hole[0].push(xy[i * 2], 0, -xy[i * 2 + 1]); });
  for (const d of doors) later(d.x, d.y, () => {
    // The doorway stands a hand's width outside the walls, facing out
    const ox = Math.sin(d.heading), oy = Math.cos(d.heading), w = d.half + 0.1, x = d.x + ox * 0.06, y = d.y + oy * 0.06, l = [x + oy * w, y - ox * w], r = [x - oy * w, y + ox * w];
    const z = [-d.down, HIGH - d.down], top = Math.max(HIGH - d.down + 0.7, PARAPET), hole = made.now!.hole[d.hall ? 1 : 0], b = made.now!.solid[d.hall ? 2 : 1];
    // The ground is stored half a metre low, so the buried part of the wall would cross the doorway: open that too, and bring the floor out
    if (d.hall) {
      const far = (p: number[]) => [p[0] + ox * 3, p[1] + oy * 3, z[0]], at = (u: number, v: number) => [u, v, w, FLOOR];
      quad(b, [[l[0], l[1], z[0]], [r[0], r[1], z[0]], far(r), far(l)], [at(-w, 0), at(w, 0), at(w, 3), at(-w, 3)]);
      z[0] -= 0.7;
    }
    for (const [p, h] of [[l, 0], [r, 0], [r, 1], [l, 0], [r, 1], [l, 1]] as [number[], number][]) hole.push(p[0], z[h], -p[1]);
    quad(b, [[l[0], l[1], z[1]], [r[0], r[1], z[1]], [r[0], r[1], top], [l[0], l[1], top]], [[0, 0, top - z[1], LINTEL], [0, 2 * w, top - z[1], LINTEL], [top - z[1], 2 * w, top - z[1], LINTEL], [top - z[1], 0, top - z[1], LINTEL]]);
  });
  for (const b of berths) later(b.x, b.y, () => { made.now!.berths.push(b); build(b, made.now!.solid[HALL]); });
  return {
    keys: [...out.keys()],
    build(key: string): Square {
      made.now = { solid: [0, 1, 2].map(() => ({ pos: [], at: [] })), hole: [[], []], berths: [] };
      for (const f of out.get(key) ?? []) f();
      return made.now;
    },
  };
}
