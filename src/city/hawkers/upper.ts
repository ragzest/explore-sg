import type { Sections } from '../../data/schema';
import type { Solid } from '../../travel/solids';
import type { Builder } from '../build';
import { letters, stalls, type P } from './hall';

/** Centres on an upper floor of a building that stays as it is: an open corridor in front of a row of lit stalls. See uppers() in pipeline/city/hawkers.py. */
export interface Upper {
  ref: number; mid: P; top: number; deck: boolean; name: string;
  /** All corners of the building, from which the level of its ground floor follows. */
  corners: P[];
  /** Heights of the floor and of the one above, from the ground floor up. */
  low: number; high: number;
  /** For each open wall the ends of the wall, the ends of the corridor's edge, and whether each end is closed off. */
  /** Middles of the steps at the edge of a ground floor, with the way they face. */
  stairs: { at: P; face: number }[];
  walls: { p: P; q: P; a: P; c: P; caps: [boolean, boolean] }[];
}
type V3 = [number, number, number];
const UNIT = 0.025, SLAB = 0.1, PARAPET = 1.05, BEAM = 0.75;

export function uppers(s: Sections): Upper[] {
  let k = 0, w = 0, t = 0, e = 0;
  return Array.from(s.n, (n, ref) => {
    const mid: P = [s.mid[ref * 2], s.mid[ref * 2 + 1]], corners = Array.from({ length: n }, (): P => [mid[0] + s.corner[k * 2] / 10, mid[1] + s.corner[k++ * 2 + 1] / 10]);
    const walls = Array.from({ length: s.walls[ref] }, () => {
      const [p, q, a, c] = [0, 1, 2, 3].map((i): P => [mid[0] + s.wall[w * 8 + i * 2] * UNIT, mid[1] + s.wall[w * 8 + i * 2 + 1] * UNIT]);
      return { p, q, a, c, caps: [!!s.caps[w * 2], !!s.caps[w++ * 2 + 1]] as [boolean, boolean] };
    });
    const stairs = Array.from({ length: s.stairs[ref] }, () => ({ at: [mid[0] + s.stair[e * 2] * UNIT, mid[1] + s.stair[e * 2 + 1] * UNIT] as P, face: s.stair_dir[e++] / 1e4 }));
    const name = String.fromCharCode(...s.name.subarray(t, (t += s.name_n[ref])));
    return { ref, mid, top: s.top[ref] / 10, deck: !!s.deck[ref], name, corners, low: s.low[ref] / 20, high: s.high[ref] / 20, stairs, walls };
  });
}

/** Level of the ground floor, as footing() in src/engine/solids.ts works it out. */
export function levelOf(u: Upper, ground: (x: number, y: number) => number) {
  const g = u.corners.map((c) => ground(...c)), mean = g.reduce((a, b) => a + b, 0) / g.length, max = Math.max(...g);
  return Math.max(mean, max + 1.5 - u.top, u.deck ? max - 0.3 : Math.min(max - 0.3, mean + 3));
}

/** What keeps vehicles out on the ground: the floor in front of the stalls, and the foot of the steps. The building behind is solid already. */
export const blocks = (u: Upper): Solid[] => u.low ? [] : [
  ...u.walls.map(({ p, q, a, c }) => ({
    x: (p[0] + q[0] + a[0] + c[0]) / 4, y: (p[1] + q[1] + a[1] + c[1]) / 4, heading: Math.atan2(q[1] - p[1], p[0] - q[0]),
    w: Math.hypot(c[0] - a[0], c[1] - a[1]), l: 1.1, z0: 0, z1: 3,
  })),
  ...u.stairs.map(({ at, face }) => ({ x: at[0] + Math.sin(face) * 0.4, y: at[1] + Math.cos(face) * 0.4, heading: face, w: 2.6, l: 0.8, z0: 0, z1: 1 })),
];

/** Draws one of them. `level` is the height of the ground floor above the ground at the building's middle, `rise` that of a point over the same. */
export function upper(b: Builder, u: Upper, level: number, rise: (x: number, y: number) => number = () => 0) {
  const z0 = level + u.low, z1 = level + u.high, look = { ref: u.ref * 13 + 5 };
  const open = u.low === 0; // on the ground floor one walks in
  b.at(...u.mid);
  u.walls.forEach(({ p, q, a, c, caps }, i) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), o: V3 = [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0], back: V3 = [-o[0], -o[1], 0], face = Math.atan2(o[0], o[1]);
    const wall = (from: P, to: P, low: number, high: number, n: V3) => b.quad([...from, low], [...to, low], [...to, high], [...from, high], n);
    // Slab and parapet outside, beam above, and the ceiling between
    b.paint('#e9e5da', 0.12); wall(a, c, z1 - BEAM, z1, o);
    if (!open) wall(a, c, z0 - SLAB, z0 + PARAPET, o);
    b.paint('#d9d4c7', 0.25);
    if (open) b.skirt(a, c, z0 + 0.05, o);
    else wall(a, c, z0, z0 + PARAPET, back);
    if (!open) b.quad([...p, z0 - SLAB], [...q, z0 - SLAB], [...c, z0 - SLAB], [...a, z0 - SLAB], [0, 0, -1]);
    b.quad([...p, z1], [...q, z1], [...c, z1], [...a, z1], [0, 0, 1]);
    b.paint('#f2f1ec', 0.6); b.quad([...p, z1 - BEAM], [...q, z1 - BEAM], [...c, z1 - BEAM], [...a, z1 - BEAM], [0, 0, -1]);
    b.paint('#a7a297', 0.15); b.quad([...p, z0 + 0.05], [...q, z0 + 0.05], [...c, z0 + 0.05], [...a, z0 + 0.05], [0, 0, 1]);
    caps.forEach((cap, k) => {
      if (!cap) return;
      const [from, to] = k ? [q, c] : [p, a], n: V3 = k ? [(q[0] - p[0]) / l, (q[1] - p[1]) / l, 0] : [(p[0] - q[0]) / l, (p[1] - q[1]) / l, 0];
      b.paint('#e9e5da', 0.12); wall(from, to, z0 - SLAB, z1, n);
    });
    // The wall behind it, lit, with the stalls
    const w = (e: P): P => [e[0] + o[0] * 0.05, e[1] + o[1] * 0.05];
    b.paint('#efe9da', 0.75); wall(w(p), w(q), z0, z1 - BEAM, o);
    if (l > 2) stalls(b, look, w(p), w(q), z0 + 0.05, i * 3, 2.9);
    const steps = Math.max(1, Math.round(l / 6)), dir = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], depth = Math.abs((a[0] - p[0]) * o[0] + (a[1] - p[1]) * o[1]);
    if (l > 3) for (let k = 0; k <= steps; k++) {
      const f = Math.min(l - 0.2, Math.max(0.2, (k / steps) * l));
      b.paint('#e9e5da', 0.12); b.box(p[0] + dir[0] * f + o[0] * (depth - 0.16), p[1] + dir[1] * f + o[1] * (depth - 0.16), face, 0.3, 0.3, z0, z1 - BEAM);
    }
  });
  for (const { at, face } of u.stairs) {
    const o = [Math.sin(face), Math.cos(face)], up = z0 + 0.05 - rise(at[0] + o[0], at[1] + o[1]), n = Math.ceil(up / 0.17) - 1;
    if (n < 1 || n * 0.28 > 3.4) continue;
    b.paint('#b9b4a8', 0.1);
    for (let k = 1; k <= n; k++) b.post(at[0] + o[0] * (k - 0.5) * 0.28, at[1] + o[1] * (k - 0.5) * 0.28, face, 2.6, 0.28, z0 + 0.05 - (up * k) / (n + 1));
  }
  // The name on the beam of the two longest walls that face different ways
  const long = u.walls.map((s) => ({ ...s, l: Math.hypot(s.c[0] - s.a[0], s.c[1] - s.a[1]) })).sort((x, y) => y.l - x.l), first = long[0];
  if (!first) return;
  const side = (s: typeof first) => Math.atan2(s.q[1] - s.p[1], -(s.q[0] - s.p[0])), other = long.find((s) => s.l > 12 && Math.cos(side(s) - side(first)) < 0.7);
  for (const s of other ? [first, other] : [first]) letters(b, u.name, (s.a[0] + s.c[0]) / 2, (s.a[1] + s.c[1]) / 2, side(s), s.l - 1, z1 - BEAM / 2, 0.52);
}
