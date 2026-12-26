import type { Solid } from '../../travel/solids';
import type { Builder, Uv } from '../build';

/** What pipeline/city/gardens.py says about a front yard, added up in p_kind. Left and right as seen from the house. */
export const WALL = 1, PAVED = 2, PORCH = 4, CAR = 8, LEFT = 16, RIGHT = 32, ENTRY = 64, POSTS = 128;

export interface Yard {
  /** Middle of the yard, and the way from the house to the street. */
  x: number; y: number; heading: number; kind: number; wide: number; deep: number;
  /** Height of the house's floor, and of the ground at the gate, above the ground at the house. */
  lift: number;
  /** For the way into an office or a tower instead: metres in front of the doors that no footpath crosses. */
  drop: number;
}
/** Steps up to a floor above the pavement: how many, and whether they run straight out or along the wall. None where they would block a footpath. */
export function stepsOf(f: Yard) {
  const n = Math.ceil(f.lift / 0.165), door = Math.min(2.1, f.wide / 2 - 1.1), turn = door + 0.3 + n * 0.3 > f.wide / 2 - 0.8;
  if (f.lift <= 0.17 || f.lift > 2.6) return null;
  return 1.1 + n * 0.3 <= f.drop ? { n, door, out: true } : !turn && f.drop >= 1.55 ? { n, door, out: false } : null;
}
type V3 = [number, number, number];
/** The white corner of the picture, for plain colours. */
const WHITE: Uv = [0.001, 0.001, 0.001, 0.001];

const PLASTER = ['#efe9dc', '#e8e0d0', '#f3f1ea', '#d9d2c4', '#e6d8c0', '#cfcac0', '#f0e2cd'], STONE = ['#8b8379', '#6f6a64', '#a5988a'];
const GATE = ['#2c2f31', '#5a3b28', '#7b8185', '#e4e2dc', '#20342b'], FLOOR = ['#a8a297', '#8f8b84', '#b5a48f', '#9a6a55', '#77756f'], ROOF = ['#e9e6de', '#d7d3c8', '#6d747a', '#8b5a44', '#4c5356'];
/** The same number from 0 to 1 for the same yard. */
export const chance = (f: { x: number; y: number }, k: number) => { const v = Math.sin(Math.round(f.x * 10) * 1.29898 + Math.round(f.y * 10) * 7.8233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };

/** Where the porch and the gate are, in metres along the house. A narrow plot has one across its whole width. */
export function bayOf(f: Yard) {
  const full = f.wide < 8.2, w = full ? f.wide - 0.2 : 6, side = chance(f, 1) < 0.5 ? -1 : 1, mid = full ? 0 : side * (f.wide / 2 - 0.1 - w / 2);
  const gate = Math.min(3.6, f.wide * 0.55), at = full ? side * (f.wide / 2 - 0.35 - gate / 2) : mid;
  return { w, mid, gate, at };
}
/** Middle of the parked car, and the way it points. */
export function carOf(f: Yard) {
  const { at } = bayOf(f), sin = Math.sin(f.heading), cos = Math.cos(f.heading), o = Math.min(0, 2.9 - f.deep / 2); // close to the house
  return { x: f.x - cos * at + sin * o, y: f.y + sin * at + cos * o, heading: chance(f, 9) < 0.7 ? f.heading + Math.PI : f.heading };
}

/** Draws one yard. Positions are along the house to its left (a) and out from its wall (o). Returns the walls and gates, for whoever could run into them. */
export function yard(b: Builder, f: Yard, near: boolean): Solid[] {
  const solids: Solid[] = [], dir = [Math.sin(f.heading), Math.cos(f.heading)], left = [-dir[1], dir[0]], h = f.wide / 2, D = f.deep, { w, mid, gate, at: door } = bayOf(f);
  const at = (a: number, o: number): [number, number] => [f.x + left[0] * a + dir[0] * (o - D / 2), f.y + left[1] * a + dir[1] * (o - D / 2)];
  const of = (list: string[], k: number) => list[Math.floor(chance(f, k) * list.length)], up: V3 = [0, 0, 1];
  // Everything that lies or stands on the ground follows it, corner by corner
  const flat = (a0: number, a1: number, o0: number, o1: number, z: number) => b.quad([...at(a1, o0), z], [...at(a0, o0), z], [...at(a0, o1), z], [...at(a1, o1), z], up, undefined, true);
  /** A wall from one point to another whose top follows the ground too. The sides are 14 cm apart. */
  const wall = (a0: number, o0: number, a1: number, o1: number, z: number, t = 0.07) => {
    const len = Math.hypot(a1 - a0, o1 - o0); if (len < 0.15) return;
    const ua = (a1 - a0) / len, uo = (o1 - o0) / len, na = uo * t, no = -ua * t;
    const p = (a: number, o: number, s: number, up_: number): V3 => [...at(a + na * s, o + no * s), up_];
    for (const s of [1, -1]) b.quad(p(a0, o0, s, 0), p(a1, o1, s, 0), p(a1, o1, s, z), p(a0, o0, s, z), [(left[0] * uo - dir[0] * ua) * s, (left[1] * uo - dir[1] * ua) * s, 0], undefined, true);
    b.quad(p(a0, o0, -1, z), p(a1, o1, -1, z), p(a1, o1, 1, z), p(a0, o0, 1, z), up, undefined, true);
    solids.push({ x: at((a0 + a1) / 2, 0)[0] + dir[0] * (o0 + o1) / 2, y: at((a0 + a1) / 2, 0)[1] + dir[1] * (o0 + o1) / 2, heading: Math.atan2(left[0] * ua + dir[0] * uo, left[1] * ua + dir[1] * uo), w: t * 2, l: len, z0: 0, z1: z });
  };
  b.at(...at(0, 0));

  if (f.kind & ENTRY) { // the roof over the way into an office or a tower: level, on two posts or hung from the wall by rods
    const z = Math.max(2.9, f.lift + 3.5), t = 0.35, m = f.wide / 2 - 0.5, metal = of(['#8b8f91', '#5c6063', '#b9bbb8'], 2);
    b.paint(metal).box(...at(0, D / 2), f.heading, f.wide, D, z, z + t, true);
    b.paint('#fff6e2', 0.9); for (const s of [-1, 0, 1]) { const [x, y] = at(s * m * 0.6, D * 0.55); b.box(x, y, f.heading, 0.5, 0.5, z - 0.03, z, true); }
    b.paint(metal);
    for (const s of [-1, 1]) {
      if (f.kind & POSTS) b.post(...at(s * m, D - 0.45), f.heading, 0.3, 0.3, z);
      else if (near) for (const e of [-1, 1]) b.quad([...at(s * m, 0.02), z + 1.7 + e * 0.03], [...at(s * m, D - 0.3), z + t + e * 0.03], [...at(s * m, D - 0.3), z + t - e * 0.03], [...at(s * m, 0.02), z + 1.7 - e * 0.03], [left[0] * e, left[1] * e, 0]);
    }
    entrance(b, f, at, near, metal);
    return solids;
  }
  if (f.kind & PAVED) {
    b.paint(of(FLOOR, 2));
    if (f.wide < 8.2) flat(-h + 0.05, h - 0.05, 0, D, 0.05); else flat(mid - w / 2, mid + w / 2, 0, D, 0.05);
  }
  if (f.kind & WALL) {
    const high = 1.1 + 0.5 * chance(f, 3), tone = chance(f, 4) < 0.2 ? of(STONE, 5) : of(PLASTER, 5), a0 = door - gate / 2, a1 = door + gate / 2, line = D - 0.1;
    b.paint(tone);
    wall(-h, line, a0, line, high); wall(a1, line, h, line, high);
    if (f.kind & LEFT) wall(h - 0.07, 0.05, h - 0.07, line - 0.07, high);
    if (f.kind & RIGHT) wall(-h + 0.07, 0.05, -h + 0.07, line - 0.07, high);
    // Gate posts, and a gate of steel bars
    for (const a of [a0 - 0.12, a1 + 0.12]) if (Math.abs(a) < h) { b.paint(tone); b.at(...at(a, line)).box(...at(a, line), f.heading, 0.3, 0.3, 0, high + 0.25); if (near) { b.paint('#8e8a82').box(...at(a, line), f.heading, 0.38, 0.38, high + 0.25, high + 0.31); } }
    b.at(...at(door, line)).paint(of(GATE, 6));
    const top = high + 0.1, n = near ? 6 : 1, gap = near ? 0.05 : 0;
    for (let k = 0; k < n; k++) {
      const z0 = 0.12 + ((top - 0.12) * k) / n, z1 = 0.12 + ((top - 0.12) * (k + 1)) / n - gap;
      for (const s of [1, -1]) b.quad([...at(a0, line + 0.02 * s), z0], [...at(a1, line + 0.02 * s), z0], [...at(a1, line + 0.02 * s), z1], [...at(a0, line + 0.02 * s), z1], [dir[0] * s, dir[1] * s, 0], undefined, true);
    }
    solids.push({ x: at(door, line)[0], y: at(door, line)[1], heading: f.heading, w: gate, l: 0.1, z0: 0, z1: top });
    if (near) for (const a of [a0 + 0.05, door, a1 - 0.05]) b.quad([...at(a - 0.04, line + 0.03), 0.06], [...at(a + 0.04, line + 0.03), 0.06], [...at(a + 0.04, line + 0.03), top], [...at(a - 0.04, line + 0.03), top], [dir[0], dir[1], 0], undefined, true);
    // Potted plants along the wall, as nearly every yard has
    if (near && D > 2.4) for (let k = 0; k < 3; k++) {
      const a = (door > 0 ? -1 : 1) * (h - 0.5 - k * 0.55), r = 0.16 + 0.06 * chance(f, 20 + k);
      if (Math.abs(a - door) < gate / 2 + 0.2 || chance(f, 30 + k) < 0.3) continue;
      const p = at(a, line - 0.45); b.at(...p).paint(['#9a5236', '#5d5f5e', '#d8d3c6'][Math.floor(chance(f, 40 + k) * 3)]).box(...p, f.heading, r * 2, r * 2, 0.05, 0.4);
      bush(b, p[0], p[1], 0.4, r * 1.9, 0.5 + 0.5 * chance(f, 50 + k), chance(f, 60 + k));
    }
  }
  if (f.kind & PORCH) {
    // A slab on two posts, or a thin metal roof that slopes to the street
    const slab = chance(f, 7) < 0.55, z = Math.max(2.35 + Math.max(0, f.drop), f.lift + 2.75), reach = Math.min(D - 0.35, 5.4), t = slab ? 0.22 : 0.07, fall = slab ? 0 : 0.25;
    const q = (a: number, o: number, up_: number): V3 => [...at(a, o), up_ - (o / reach) * fall], x0 = mid - w / 2, x1 = mid + w / 2;
    b.at(...at(mid, 0)).paint(slab ? of(PLASTER, 5) : of(ROOF, 8));
    b.quad(q(x1, 0, z + t), q(x0, 0, z + t), q(x0, reach, z + t), q(x1, reach, z + t), up);
    b.quad(q(x1, 0, z), q(x0, 0, z), q(x0, reach, z), q(x1, reach, z), [0, 0, -1]);
    b.quad(q(x1, reach, z), q(x0, reach, z), q(x0, reach, z + t), q(x1, reach, z + t), [dir[0], dir[1], 0]);
    for (const s of [1, -1]) { const x = s > 0 ? x1 : x0; b.quad(q(x, 0, z), q(x, reach, z), q(x, reach, z + t), q(x, 0, z + t), [left[0] * s, left[1] * s, 0]); }
    b.paint(slab ? of(PLASTER, 5) : '#6b7074');
    for (const s of [-1, 1]) b.post(...at(mid + s * (w / 2 - 0.15), reach - 0.2), f.heading, slab ? 0.24 : 0.09, slab ? 0.24 : 0.09, z - fall);
  }
  return solids;
}

/** Doors in a frame on the wall, and the steps up to them. The lobby is behind the glass, in the wall itself. */
function entrance(b: Builder, f: Yard, at: (a: number, o: number) => [number, number], near: boolean, metal: string) {
  const door = Math.min(2.1, f.wide / 2 - 1.1), z = Math.max(0, f.lift), stairs = stepsOf(f), H = 2.75;
  if (door < 0.8 || (f.lift > 0.17 && !stairs)) return;              // no way up: leave the wall as it is
  const bar = (a: number, o: number, w: number, d: number, z0: number, z1: number, under = false) => b.box(...at(a, o), f.heading, w, d, z0, z1, under);
  b.paint(metal);
  for (const s of [-1, 1]) bar(s * (door + 0.11), 0.17, 0.22, 0.34, z, z + H + 0.25);
  bar(0, 0.17, door * 2, 0.34, z + H, z + H + 0.25, true);
  // Tinted glass, because a pillar of the wall may be right behind it
  const [gx, gy] = at(0, 0);
  b.paint('#46555a', 0.35).panel(gx, gy, f.heading, 0.07, door * 2, z, z + H, WHITE);
  if (near) {
    b.paint('#2b2f31'); for (const a of [-door / 2, 0, door / 2]) bar(a, 0.1, 0.06, 0.08, z, z + H);
    bar(0, 0.1, door * 2, 0.08, z, z + 0.1);
    b.paint('#d9dcdc'); for (const s of [-1, 1]) bar(s * 0.12, 0.18, 0.035, 0.05, z + 0.8, z + 1.6);
    b.paint('#3b3d3f'); if (!stairs) bar(0, 0.95, door * 1.5, 1.1, 0, 0.02);             // a mat
  }
  if (!stairs) return;
  const { n, out } = stairs, w = door * 2 + 0.6, deep = out ? 1.1 : 1.45;
  b.paint('#a9a59c'); b.post(...at(0, deep / 2 + 0.02), f.heading, w, deep, z);
  for (let i = 1; i < n; i++) {
    const top = z * (1 - i / n);
    b.paint(i % 2 ? '#b4b0a7' : '#a9a59c');
    if (out) b.post(...at(0, deep + (i - 0.5) * 0.3), f.heading, w, 0.3, top); else b.post(...at(w / 2 + (i - 0.5) * 0.3, deep / 2 + 0.02), f.heading, 0.3, deep, top);
  }
  if (!near || n < 3) return;
  b.paint('#c3c7c8');
  const run = (n - 1) * 0.3, rail = (a0: number, o0: number, z0: number, a1: number, o1: number, z1: number) => {
    const [x0, y0] = at(a0, o0), [x1, y1] = at(a1, o1), l = Math.hypot(x1 - x0, y1 - y0), side = [(y1 - y0) / l, -(x1 - x0) / l];
    for (const e of [1, -1]) b.quad([x0, y0, z0 + 0.86], [x1, y1, z1 + 0.86], [x1, y1, z1 + 0.92], [x0, y0, z0 + 0.92], [side[0] * e, side[1] * e, 0]);
    b.box(x0, y0, f.heading, 0.045, 0.045, z0, z0 + 0.9); b.box(x1, y1, f.heading, 0.045, 0.045, z1, z1 + 0.9);
  };
  const low = z / n;
  if (out) for (const s of [-1, 1]) rail(s * (w / 2 - 0.05), deep, z, s * (w / 2 - 0.05), deep + run, low);
  else { rail(w / 2, deep - 0.05, z, w / 2 + run, deep - 0.05, low); rail(-w / 2 + 0.05, deep - 0.05, z, w / 2, deep - 0.05, z); }
}

/** Leaves of a potted plant: a few tilted blades. */
function bush(b: Builder, x: number, y: number, z: number, r: number, h: number, seed: number) {
  b.paint(['#3f6b2c', '#55803a', '#2f5a34', '#6f8a3a'][Math.floor(seed * 4)]);
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9 + seed * 6, s = Math.sin(a), c = Math.cos(a), out = r * (0.8 + 0.4 * ((k * 0.37 + seed) % 1)), tip = z + h * (0.65 + 0.35 * ((k * 0.61 + seed) % 1)), w = 0.09;
    b.tri([x - c * w, y + s * w, z + 0.02], [x + c * w, y - s * w, z + 0.02], [x + s * out * 0.55, y + c * out * 0.55, tip], [-s * 0.3, -c * 0.3, 0.9]);
    b.tri([x + s * out * 0.55 - c * w, y + c * out * 0.55 + s * w, tip - 0.12], [x + s * out * 0.55 + c * w, y + c * out * 0.55 - s * w, tip - 0.12], [x + s * out * 1.3, y + c * out * 1.3, tip - 0.2], [0, 0, 1]);
    b.tri([x - c * w, y + s * w, z + 0.02], [x + c * w, y - s * w, z + 0.02], [x + s * out * 0.55, y + c * out * 0.55, tip], [s, c, 0.2]);
  }
}
