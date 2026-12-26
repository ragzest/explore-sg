import type { Sections } from '../../data/schema';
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
  walls: { p: P; q: P; a: P; c: P; caps: [boolean, boolean] }[];
}
type V3 = [number, number, number];
const UNIT = 0.025, SLAB = 0.28, PARAPET = 1.05, BEAM = 0.75;

export function uppers(s: Sections): Upper[] {
  let k = 0, w = 0, t = 0;
  return Array.from(s.n, (n, ref) => {
    const mid: P = [s.mid[ref * 2], s.mid[ref * 2 + 1]], corners = Array.from({ length: n }, (): P => [mid[0] + s.corner[k * 2] / 10, mid[1] + s.corner[k++ * 2 + 1] / 10]);
    const walls = Array.from({ length: s.walls[ref] }, () => {
      const [p, q, a, c] = [0, 1, 2, 3].map((i): P => [mid[0] + s.wall[w * 8 + i * 2] * UNIT, mid[1] + s.wall[w * 8 + i * 2 + 1] * UNIT]);
      return { p, q, a, c, caps: [!!s.caps[w * 2], !!s.caps[w++ * 2 + 1]] as [boolean, boolean] };
    });
    const name = String.fromCharCode(...s.name.subarray(t, (t += s.name_n[ref])));
    return { ref, mid, top: s.top[ref] / 10, deck: !!s.deck[ref], name, corners, low: s.low[ref] / 20, high: s.high[ref] / 20, walls };
  });
}

/** Level of the ground floor, as footing() in src/engine/solids.ts works it out. */
export function levelOf(u: Upper, ground: (x: number, y: number) => number) {
  const g = u.corners.map((c) => ground(...c)), mean = g.reduce((a, b) => a + b, 0) / g.length, max = Math.max(...g);
  return Math.max(mean, max + 1.5 - u.top, u.deck ? max - 0.3 : Math.min(max - 0.3, mean + 3));
}

/** Draws one of them. `level` is the height of the ground floor above the ground at the building's middle. */
export function upper(b: Builder, u: Upper, level: number) {
  const z0 = level + u.low, z1 = level + u.high, look = { ref: u.ref * 13 + 5 };
  b.at(...u.mid);
  u.walls.forEach(({ p, q, a, c, caps }, i) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), o: V3 = [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0], back: V3 = [-o[0], -o[1], 0], face = Math.atan2(o[0], o[1]);
    const wall = (from: P, to: P, low: number, high: number, n: V3) => b.quad([...from, low], [...to, low], [...to, high], [...from, high], n);
    // Slab and parapet outside, beam above, and the ceiling between
    b.paint('#e9e5da', 0.12); wall(a, c, z0 - SLAB, z0 + PARAPET, o); wall(a, c, z1 - BEAM, z1, o);
    b.paint('#d9d4c7', 0.25); wall(a, c, z0, z0 + PARAPET, back);
    b.quad([...p, z0 - SLAB], [...q, z0 - SLAB], [...c, z0 - SLAB], [...a, z0 - SLAB], [0, 0, -1]);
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
  // The name on the beam of the two longest walls that face different ways
  const long = u.walls.map((s) => ({ ...s, l: Math.hypot(s.c[0] - s.a[0], s.c[1] - s.a[1]) })).sort((x, y) => y.l - x.l), first = long[0];
  if (!first) return;
  const side = (s: typeof first) => Math.atan2(s.q[1] - s.p[1], -(s.q[0] - s.p[0])), other = long.find((s) => s.l > 12 && Math.cos(side(s) - side(first)) < 0.7);
  for (const s of other ? [first, other] : [first]) letters(b, u.name, (s.a[0] + s.c[0]) / 2, (s.a[1] + s.c[1]) / 2, side(s), s.l - 1, z1 - BEAM / 2, 0.52);
}
