import * as THREE from 'three';
import { busSkins } from './coach';
import { DO, PAINT, REAR, RIM, box, detail, limb, look, pair, pebble, solid, type Look } from './shapes';

/**
 * Cars, built from a few measurements. The body is a wall that runs round the car, with the bonnet and boot laid over it
 * and the cabin standing on top. Lamps, grilles, door gaps and window frames are painted on a skin (see `skins`), and the
 * windows are cut out of it, so the seats show behind the glass. The designs are made up: they copy no real model.
 */
export interface Spec {
  /** Metres from the middle to the front and back bumper, half the width, and the height of the sill. */
  F: number; B: number; W: number; sill: number;
  /** How far the round corners reach along the car, front and back. */
  round: [front: number, back: number];
  /** Height of the shoulder along the car: metres forward, height. From the front to the back. */
  shoulder: [number, number][];
  /** How far the front and back faces lie behind the bumpers, from the sill to the shoulder. */
  nose: [number, number][]; tail: [number, number][];
  /** Axles, wheel radius and half the track. */
  axles: [number, number]; r: number;
  /** The foot of the cabin and its roof: front, back, half width and how far the round corners reach. */
  foot: { f: number; b: number; w: number; cf: number; cb: number }; roof: { f: number; b: number; w: number; cf: number; cb: number; h: number };
  /** Side windows along the foot of the cabin, from and to. */
  panes: [number, number][];
  doors: number[]; seats: number[];
  /** Lamps and grille on the skin: from the middle outwards and up, in metres. */
  lamp: [number, number][]; rear: [number, number][]; grille: [half: number, low: number, high: number]; lines: number;
  clad?: boolean; handles?: boolean;
}

const saloon: Spec = {
  F: 2.3, B: 2.3, W: 0.9, sill: 0.2, round: [0.62, 0.42], axles: [1.38, -1.34], r: 0.325,
  shoulder: [[2.3, 0.7], [2.15, 0.755], [1.8, 0.83], [1.3, 0.885], [0.95, 0.92], [0, 0.945], [-1, 0.965], [-1.6, 1.0], [-2.1, 1.005], [-2.3, 0.985]],
  nose: [[0, 0.09], [0.2, 0.01], [0.45, 0], [0.62, 0.035], [0.85, 0.1], [1, 0.19]], tail: [[0, 0.12], [0.22, 0.015], [0.5, 0], [0.62, 0.045], [0.93, 0.07], [1, 0.1]],
  foot: { f: 1.08, b: -1.72, w: 0.83, cf: 0.32, cb: 0.3 }, roof: { f: 0.3, b: -0.98, w: 0.585, cf: 0.13, cb: 0.13, h: 1.44 },
  panes: [[0.8, -0.32], [-0.38, -1.27]], doors: [0.88, -0.35, -1.3], seats: [-0.12, -0.98],
  lamp: [[0.5, 0.61], [0.52, 0.665], [0.9, 0.725], [1.32, 0.775], [1.37, 0.735], [1.12, 0.64], [0.8, 0.6]], rear: [[0.34, 0.8], [0.34, 0.9], [0.8, 0.925], [1.3, 0.93], [1.33, 0.88], [1.0, 0.77], [0.72, 0.76]],
  grille: [0.44, 0.5, 0.66], lines: 5, handles: true,
};
const hatch: Spec = {
  F: 1.98, B: 1.95, W: 0.86, sill: 0.2, round: [0.52, 0.36], axles: [1.22, -1.23], r: 0.31,
  shoulder: [[1.98, 0.74], [1.85, 0.8], [1.5, 0.885], [1.15, 0.94], [0.9, 0.965], [0, 0.99], [-1, 1.02], [-1.6, 1.05], [-1.95, 1.05]],
  nose: [[0, 0.08], [0.2, 0.01], [0.42, 0], [0.6, 0.03], [0.85, 0.1], [1, 0.2]], tail: [[0, 0.1], [0.2, 0.01], [0.42, 0], [0.52, 0.05], [0.9, 0.08], [1, 0.1]],
  foot: { f: 1.02, b: -1.84, w: 0.79, cf: 0.3, cb: 0.24 }, roof: { f: 0.32, b: -1.5, w: 0.57, cf: 0.13, cb: 0.12, h: 1.5 },
  panes: [[0.76, -0.3], [-0.36, -1.24]], doors: [0.84, -0.33, -1.16], seats: [-0.1, -0.95],
  lamp: [[0.52, 0.64], [0.5, 0.72], [0.82, 0.8], [1.16, 0.86], [1.22, 0.8], [1.0, 0.67], [0.75, 0.63]], rear: [[0.62, 0.72], [0.58, 0.86], [0.62, 1.0], [0.98, 1.0], [1.06, 0.92], [0.98, 0.76], [0.8, 0.7]],
  grille: [0.42, 0.55, 0.66], lines: 3, handles: true,
};
const suv: Spec = {
  F: 2.25, B: 2.22, W: 0.92, sill: 0.27, round: [0.52, 0.4], axles: [1.34, -1.33], r: 0.365,
  shoulder: [[2.25, 0.9], [2.12, 0.96], [1.7, 1.03], [1.2, 1.07], [0.95, 1.09], [0, 1.115], [-1, 1.14], [-1.8, 1.17], [-2.22, 1.16]],
  nose: [[0, 0.1], [0.18, 0.01], [0.4, 0], [0.55, 0.03], [0.85, 0.06], [1, 0.15]], tail: [[0, 0.12], [0.2, 0.01], [0.42, 0], [0.5, 0.06], [0.9, 0.09], [1, 0.11]],
  foot: { f: 1.12, b: -2.08, w: 0.85, cf: 0.3, cb: 0.28 }, roof: { f: 0.42, b: -1.72, w: 0.63, cf: 0.14, cb: 0.13, h: 1.66 },
  panes: [[0.86, -0.27], [-0.33, -1.22], [-1.31, -1.78]], doors: [0.92, -0.3, -1.24], seats: [-0.05, -0.95],
  lamp: [[0.56, 0.78], [0.54, 0.87], [0.9, 0.93], [1.26, 0.97], [1.3, 0.92], [1.12, 0.8], [0.8, 0.765]], rear: [[0.42, 0.9], [0.42, 0.98], [0.8, 1.05], [1.24, 1.09], [1.28, 1.0], [1.06, 0.86], [0.78, 0.84]],
  grille: [0.48, 0.62, 0.86], lines: 5, clad: true, handles: true,
};
const mpv: Spec = {
  F: 2.33, B: 2.33, W: 0.9, sill: 0.2, round: [0.52, 0.32], axles: [1.45, -1.4], r: 0.325,
  shoulder: [[2.33, 0.88], [2.2, 0.94], [1.9, 1.0], [1.5, 1.03], [1, 1.04], [0, 1.045], [-1, 1.05], [-2, 1.06], [-2.33, 1.05]],
  nose: [[0, 0.09], [0.18, 0.01], [0.4, 0], [0.6, 0.03], [0.85, 0.08], [1, 0.18]], tail: [[0, 0.09], [0.18, 0.01], [0.38, 0], [0.45, 0.05], [0.9, 0.07], [1, 0.08]],
  foot: { f: 1.56, b: -2.25, w: 0.845, cf: 0.36, cb: 0.2 }, roof: { f: 0.62, b: -2.02, w: 0.69, cf: 0.15, cb: 0.12, h: 1.77 },
  panes: [[1.22, 0.02], [-0.05, -1.13], [-1.21, -1.98]], doors: [1.18, -0.01, -1.02], seats: [0.2, -0.75, -1.6],
  lamp: [[0.5, 0.74], [0.48, 0.82], [0.85, 0.9], [1.24, 0.97], [1.29, 0.91], [1.08, 0.76], [0.78, 0.72]], rear: [[0.72, 0.68], [0.7, 0.98], [0.74, 1.04], [1.02, 1.04], [1.06, 0.98], [1.0, 0.7], [0.86, 0.66]],
  grille: [0.44, 0.52, 0.82], lines: 7, handles: true,
};
export const CARS = { saloon, hatch, suv, mpv } as const;
export type Car = keyof typeof CARS;
/** How many steps the round corners take, front and back. */
const CORNER: [number, number] = [12, 9];
const ORDER = Object.keys(CARS) as Car[];

/** The straight line through some points, at `x`. The points run up or down. */
function along(p: [number, number][], x: number) {
  const down = p[0][0] > p[p.length - 1][0];
  for (let i = 1; i < p.length; i++) if (i === p.length - 1 || (down ? x >= p[i][0] : x <= p[i][0])) { const [a, u] = p[i - 1], [b, v] = p[i]; return u + (v - u) * Math.min(1, Math.max(0, (x - a) / (b - a))); }
  return p[0][1];
}
/** The same, with the corners taken off. */
const soft = (p: [number, number][], x: number, r: number) => (along(p, x - r) + along(p, x + r) + 2 * along(p, x)) / 4;
/** Half width up the side, from the sill to the shoulder: tucked in below, hollow in the middle, a crease under the windows. */
const SIDE: [number, number][] = [[0, 0.945], [0.08, 0.975], [0.3, 0.996], [0.48, 0.988], [0.68, 0.985], [0.8, 1], [0.9, 0.99], [0.96, 0.973], [1, 0.945]];
const LEVELS = [0, 0.05, 0.1, 0.22, 0.36, 0.5, 0.64, 0.75, 0.81, 0.87, 0.94, 1], FEW = [0, 0.1, 0.46, 0.81, 0.95, 1];

/** A place round the car, from the middle of the front to the middle of the back. `s` and `c` turn the corners, `f` is metres forward. */
interface Post { f: number; s: number; c: number; end: 1 | 0 | -1; /** metres along the skin */ u: number }
/** Posts round a plan with rounded corners. `extra` are places along the side that need a post. */
function posts(front: number, back: number, w: number, cf: number, cb: number, extra: number[], most: number, corner: [number, number]): Post[] {
  const out: Post[] = [], e = 0.76, arc = (n: number, end: 1 | -1, i: number) => { const a = ((i / n) * Math.PI) / 2, s = Math.sin(a) ** e, c = Math.cos(a) ** e; return { s, c, end, f: end > 0 ? front - cf * (1 - c) : back + cb * (1 - c), u: 0 } as Post; };
  for (let i = 0; i <= corner[0]; i++) out.push(arc(corner[0], 1, i));
  const from = front - cf, to = back + cb, fixed = extra.filter((f) => f < from - 0.004 && f > to + 0.004).sort((a, b) => b - a), stops = [from, ...fixed, to];
  stops.slice(1).forEach((b, i) => { const a = stops[i], n = Math.max(1, Math.ceil((a - b) / most)); for (let k = i ? 0 : 1; k < n; k++) out.push({ f: a + ((b - a) * k) / n, s: 1, c: 0, end: 0, u: 0 }); });
  for (let i = corner[1]; i >= 0; i--) out.push(arc(corner[1], -1, i));
  out.forEach((p, i) => { if (i) { const q = out[i - 1]; p.u = q.u + Math.hypot(p.f - q.f, (p.s - q.s) * w); } });
  return out;
}

/** Where things are on the skin: each car has a strip across it, the wall below and the cabin above. */
const LONG = 6.7, WALL = 0.7, LOW = 0.12, TALL = 1.12;
const onWall = (row: number, u: number, y: number) => [u / LONG, 1 - (row + 1 - ((y - LOW) / TALL) * WALL) / ORDER.length];
const onCabin = (row: number, u: number, t: number) => [u / LONG, 1 - (row + (1 - (0.03 + t * 0.94)) * (1 - WALL)) / ORDER.length];

const crown = (s: Spec, f: number) => 0.055 * Math.min(1, Math.max(0, Math.min(s.F - f, f + s.B) / 0.5)) ** 0.7;
/** Half the width of the shoulder. */
const edge = (s: Spec, p: Post) => s.W * along(SIDE, 1) * p.s;
/** Height of the bonnet or boot, `x` metres from the middle. */
const deck = (s: Spec, f: number, x: number) => soft(s.shoulder, f, 0.12) + crown(s, f) * (1 - Math.min(1, Math.abs(x) / (s.W * 0.945)) ** 2.4);

function cabin(s: Spec, n: { most: number; corner: [number, number] }) {
  const { foot: a, roof: b } = s, list = posts(a.f, a.b, a.w, a.cf, a.cb, s.panes.flat(), n.most, n.corner);
  const sides = [a.f - a.cf, a.b + a.cb], tops = [b.f - b.cf, b.b + b.cb];
  const top = (p: Post): [number, number] => [b.w * p.s, p.end > 0 ? b.f - b.cf * (1 - p.c) : p.end < 0 ? b.b + b.cb * (1 - p.c) : tops[0] + ((tops[1] - tops[0]) * (p.f - sides[0])) / (sides[1] - sides[0])];
  const long = b.f - b.b, eaves = (f: number) => { const k = (f - b.f) / -long; return b.h - 0.05 - 0.045 * Math.max(0, 0.45 - k) ** 1.5 / 0.3 - 0.05 * Math.max(0, k - 0.45) ** 1.5 / 0.4; };
  /** A point of the cabin's side, `t` of the way up. */
  const at = (p: Post, t: number, inset = 0): number[] => {
    const [x, f] = top(p), x0 = a.w * p.s, y0 = deck(s, p.f, x0) - 0.012, y1 = eaves(f), swell = 0.024 * Math.sin(Math.PI * Math.min(1, t));
    return [x0 + (x - x0) * t + (swell - inset) * p.s, y0 + (y1 - y0) * t - inset * 0.4 * t, p.f + (f - p.f) * t + (swell - inset) * p.c * p.end];
  };
  return { list, at, top, eaves };
}

/** Collects triangles, with their place on the skin. */
function sheet() {
  const pos: number[] = [], skin: number[] = [], kind: Look[] = [];
  type P = { p: number[]; t?: number[] };
  const NONE = [-1, -1];
  const tri = (a: P, b: P, c: P, k: Look) => {
    const u = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]], v = [c.p[0] - a.p[0], c.p[1] - a.p[1], c.p[2] - a.p[2]];
    if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) < 1e-7) return;
    for (const q of [a, b, c]) { pos.push(q.p[0], q.p[1], -q.p[2]); skin.push(...(q.t ?? NONE)); }
    kind.push(k);
  };
  return {
    /** A strip net of points: `rows[i][j]`, seen from outside with j going up and i going back along the right side. The left side is its mirror image. */
    net(rows: P[][], k: Look | ((i: number, j: number) => Look | null), inward = false) {
      for (const m of [1, -1]) {
        const side = rows.map((r) => r.map((q) => ({ p: [q.p[0] * m, q.p[1], q.p[2]], t: q.t })));
        for (let i = 1; i < side.length; i++) for (let j = 1; j < side[i].length; j++) {
          const A = side[i - 1][j - 1], B = side[i][j - 1], C = side[i][j], D = side[i - 1][j], l = typeof k === 'function' ? k(i, j) : k;
          if (!l) continue;
          if (m > 0 === inward) { tri(A, B, C, l); tri(A, C, D, l); } else { tri(A, C, B, l); tri(A, D, C, l); }
        }
      }
    },
    done() {
      const g = solid(pos, kind);
      g.setAttribute('aSkin', new THREE.BufferAttribute(new Float32Array(skin), 2));
      return g;
    },
  };
}

const SHUT: Look = ['#0b0d0f'], WELL: Look = ['#0c0d0e'], CLOTH: Look = ['#33363a'], TRIM: Look = ['#1d1f22'];
/** People who only sit in a moving car, and the inside of the cabin, which has the same windows as the outside. */
export const DRIVER = 7, LINING = 8;
/** The body of a car without its wheels. */
export function carBody(name: Car) {
  const s = CARS[name], row = ORDER.indexOf(name), fine = detail.fine, out = sheet(), R = s.r + 0.055, turn = fine ? 12 : 6, corner: [number, number] = fine ? CORNER : [5, 4];
  const arch = (f: number) => { const d = Math.min(...s.axles.map((a) => Math.abs(f - a))); return d < R ? s.r + Math.sqrt(R * R - d * d) : 0; };
  const cuts = s.axles.flatMap((a) => [a + R + 0.001, a - R - 0.001, ...Array.from({ length: turn + 1 }, (_, i) => a + R * 0.99999 * Math.cos((i / turn) * Math.PI))]);
  const wall = posts(s.F, -s.B, s.W, s.round[0], s.round[1], cuts, fine ? 0.42 : 1, corner), levels = fine ? LEVELS : FEW;
  const place = (p: Post, t: number, y: number) => {
    const inset = p.end > 0 ? along(s.nose, t) : p.end < 0 ? along(s.tail, t) : 0, near = Math.min(...s.axles.map((a) => Math.abs(p.f - a))), swell = 0.016 * Math.max(0, 1 - Math.max(0, near - R * 0.7) / 0.16) * Math.max(0, 1 - Math.max(0, y - s.r - R) / 0.14);
    return [(s.W * along(SIDE, t) + swell) * p.s, y, p.f - p.end * inset * p.c ** 0.6];
  };
  const side = wall.map((p) => {
    const top = deck(s, p.f, s.W), low = arch(p.f);
    return levels.map((l) => { const y = Math.max(low, s.sill + (top - s.sill) * l), t = (y - s.sill) / (top - s.sill), q = place(p, t, y); return { p: q, t: onWall(row, p.u, y) }; });
  });
  out.net(side, PAINT);
  // Bonnet and boot, with the gap round their lids. Along the cabin only a narrow shelf is left
  const deep = [s.foot.f - s.foot.cf + 0.02, s.foot.b + s.foot.cb - 0.02], across = fine ? [1, 0.975, 0.93, 0.917, 0.78, 0.55, 0.28, 0] : [1, 0.8, 0.4, 0];
  const lid = (i: number, j: number) => (fine && j === 3 && wall[i].f < s.F - 0.12 && wall[i].f > -s.B + 0.1 ? SHUT : PAINT);
  for (const part of [wall.filter((p) => p.f >= deep[0] - 0.3), wall.filter((p) => p.f <= deep[1] + 0.3)]) {
    const from = wall.indexOf(part[0]);
    out.net(part.map((p) => { const w = edge(s, p), end = side[wall.indexOf(p)][levels.length - 1].p; return across.map((k) => ({ p: [w * k, k === 1 ? end[1] : deck(s, p.f, w * k), end[2]] })); }), (i, j) => lid(from + i, j));
  }
  out.net(wall.map((p, i) => { const e = side[i][levels.length - 1].p; return [{ p: e }, { p: [Math.max(0, e[0] - 0.09), e[1] + 0.004, e[2]] }]; }).filter((_, i) => wall[i].f < deep[0] && wall[i].f > deep[1]), PAINT);
  // The cabin and its roof
  const c = cabin(s, { most: fine ? 0.35 : 1.2, corner: fine ? [9, 7] : [3, 3] }), up = fine ? [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1] : [0, 0.5, 1];
  const roof = fine ? [[0.985, 0.012], [0.955, 0.026], [0.88, 0.04], [0.6, 0.06], [0, 0.07]] : [[0.93, 0.03], [0, 0.06]];
  out.net(c.list.map((p) => up.map((t) => ({ p: c.at(p, t), t: onCabin(row, p.u, t) }))), PAINT);
  out.net(c.list.map((p) => {
    const [x, f] = c.top(p), y = c.eaves(f), mid = (s.roof.f + s.roof.b) / 2;
    return [{ p: c.at(p, 1) }, ...roof.map(([k, h]) => ({ p: [x * k, y + h, p.end ? mid + (f - mid) * (1 - (1 - Math.max(k, 0.955)) * p.c) : f] }))];
  }), PAINT);
  // Wheel wells and the floor
  for (const a of s.axles) {
    const rim = Array.from({ length: turn + 1 }, (_, i) => { const q = (i / turn) * Math.PI; return [a + R * Math.cos(q), s.r + R * Math.sin(q)]; });
    out.net(rim.map(([f, y]) => [s.W - 0.3, s.W * 0.985].map((x) => ({ p: [x, y, f] }))), WELL);
    out.net(rim.map(([f]) => [{ p: [s.W - 0.29, s.sill, f] }, { p: [s.W - 0.29, s.r + Math.sqrt(Math.max(0, R * R - (f - a) ** 2)), f] }]), WELL);
  }
  const parts = [out.done(), box(s.W * 1.2, 0.04, s.F + s.B - 0.4, 0, s.sill + 0.03, (s.F - s.B) / 2, WELL), box(s.W * 1.84, 0.04, s.axles[0] - s.axles[1] - R * 2, 0, s.sill + 0.03, (s.axles[0] + s.axles[1]) / 2, WELL)];
  // Windows are see-through, so what is behind them is drawn first: the seats, then the far side of the cabin
  if (fine) return [...inside(s, c), lining(s, c, row), ...parts, ...fittings(s, c)];
  parts.push(...pair(0.15, 0.11, 0.09, s.W + 0.07, deck(s, 0, s.W) + 0.1, s.panes[0][0] - 0.12, PAINT));
  return parts;
}

/** Seats, dashboard, steering wheel and a driver, who only shows in a moving car. Drivers sit on the right here. */
function inside(s: Spec, c: ReturnType<typeof cabin>) {
  const belt = deck(s, 0, s.W), dash = s.foot.f - 0.42, low = belt - 0.42, out: THREE.BufferGeometry[] = [];
  out.push(box(s.foot.w * 1.9, 0.03, s.foot.f - s.foot.b - 0.4, 0, low - 0.2, (s.foot.f + s.foot.b) / 2, TRIM));
  out.push(pebble(s.foot.w * 1.86, 0.3, 0.75, 0, belt - 0.13, dash + 0.1, TRIM), box(0.22, 0.13, 0.02, 0, belt + 0.03, dash - 0.24, ['#0a0c10']));
  s.seats.forEach((f, i) => {
    const wide = i ? [0] : [0.38, -0.38];
    for (const x of wide) {
      const w = i ? s.foot.w * 1.6 : 0.5;
      out.push(pebble(w, 0.18, 0.56, x, low + 0.06, f + 0.2, CLOTH), look(new THREE.BoxGeometry(w * 0.92, 0.6, 0.13, 1, 1, 1).rotateX(0.24).translate(x, low + 0.36, -(f - 0.13)), CLOTH));
      for (const h of i > 1 || c.eaves(f - 0.24) < low + 0.84 ? [] : i ? [0.42, -0.42] : [0]) out.push(pebble(0.27, 0.19, 0.11, x + h, Math.min(low + 0.75, c.eaves(f - 0.24) - 0.17), f - 0.24, CLOTH));
    }
  });
  const w = dash - 0.32, seat = s.seats[0];
  out.push(look(new THREE.TorusGeometry(0.175, 0.016, 5, 14).rotateX(-0.42).translate(0.38, belt + 0.0, -w), SHUT), pebble(0.12, 0.1, 0.05, 0.38, belt, w + 0.02, SHUT));
  out.push(pebble(0.13, 0.05, 0.03, 0, c.eaves(s.roof.f) - 0.04, s.roof.f + 0.06, SHUT));
  const shirt: Look = ['#8d99a6', DRIVER], face: Look = ['#a9795a', DRIVER], hair: Look = ['#17130f', DRIVER], y = low + 0.12, head = Math.min(y + 0.74, c.eaves(seat) - 0.08);
  out.push(look(new THREE.CapsuleGeometry(0.15, 0.3, 2, 8).scale(1.25, 1, 0.78).rotateX(0.2).translate(0.38, y + 0.32, -(seat + 0.03)), shirt), pebble(0.17, 0.24, 0.2, 0.38, head - 0.02, seat - 0.02, face), pebble(0.19, 0.17, 0.21, 0.38, head + 0.05, seat - 0.045, hair));
  for (const d of [1, -1]) out.push(limb([0.38 + d * 0.2, y + 0.5, seat + 0.02], [0.38 + d * 0.23, y + 0.26, seat + 0.24], 0.045, shirt), limb([0.38 + d * 0.23, y + 0.26, seat + 0.24], [0.38 + d * 0.13, belt + 0.04, w - 0.03], 0.034, face));
  return out;
}

/** Mirrors, handles, wipers and exhaust. */
function fittings(s: Spec, c: ReturnType<typeof cabin>) {
  const out: THREE.BufferGeometry[] = [], belt = deck(s, 0, s.W), m = s.panes[0][0] - 0.1;
  for (const d of [1, -1]) {
    out.push(pebble(0.2, 0.13, 0.13, d * (s.W + 0.075), belt + 0.105, m, PAINT, d * 0.12), pebble(0.17, 0.1, 0.02, d * (s.W + 0.078), belt + 0.105, m - 0.062, ['#aab6c0', DO.glass], d * 0.12), pebble(0.16, 0.035, 0.07, d * (s.W - 0.03), belt + 0.04, m, TRIM));
    if (s.handles) for (const f of s.doors.slice(1)) out.push(pebble(0.035, 0.028, 0.19, d * (s.W * 0.992 + 0.012), s.sill + (belt - s.sill) * 0.83, f + 0.17, PAINT));
  }
  const glass = c.list.filter((p) => p.end > 0), on = (i: number, t: number, sx: number) => { const p = c.at(glass[i], t, -0.012); return [p[0] * sx, p[1] + 0.006, p[2]]; };
  out.push(limb(on(4, 0.015, 1), on(1, 0.07, -1), 0.007, SHUT), limb(on(1, 0.015, 1), on(5, 0.07, -1), 0.007, SHUT));
  out.push(look(new THREE.CylinderGeometry(0.032, 0.032, 0.12, 10).rotateX(Math.PI / 2).translate(-s.W * 0.55, s.sill + 0.03, s.B - 0.07), RIM));
  out.push(box(0.34, 0.02, 0.03, 0, c.eaves(s.roof.b) + 0.035, s.roof.b + 0.02, REAR));
  return out;
}

/** The cabin from the inside, down to the floor. */
function lining(s: Spec, c: ReturnType<typeof cabin>, row: number) {
  const out = sheet(), dark: Look = ['#2a2c2f', LINING], cloth: Look = ['#8d8a84', LINING];
  out.net(c.list.map((p) => { const [x, y, f] = c.at(p, 0, 0.015); return [{ p: [x, s.sill + 0.06, f] }, { p: [x, y, f] }]; }), dark, true);
  out.net(c.list.map((p) => [0, 0.5, 1].map((t) => ({ p: c.at(p, t, 0.015), t: onCabin(row, p.u, t) }))), dark, true);
  out.net(c.list.map((p) => { const [x, y, f] = c.at(p, 1, 0.015); return [{ p: [x, y, f] }, { p: [0, y + 0.03, f] }]; }), cloth, true);
  return out.done();
}

/** Draws the skins of all cars: a picture, and next to it how much of the car's own paint shows (red), how smooth it is (green) and whether it lights up (blue). Clear parts are windows. */
export function skins() {
  // The buses have the upper half of the sheet
  const size = 2048, make = (k: number) => { const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = size * k; c.height = size * 2 * k; x.scale(k, k); return x; }, A = make(1), D = make(0.5);
  busSkins(A, D);
  const each = (go: (x: CanvasRenderingContext2D) => void) => { go(A); go(D); };
  each((x) => { x.translate(0, size); x.lineJoin = 'round'; x.lineCap = 'round'; });
  A.fillStyle = '#000'; A.fillRect(0, 0, size, size); D.fillStyle = 'rgb(255,255,0)'; D.fillRect(0, 0, size, size);
  type Way = (x: CanvasRenderingContext2D) => void;
  const grey = (v: number) => Math.round(v * 255), code = (paint: number, smooth: number, lamp = 0) => `rgb(${grey(paint)},${grey(smooth)},${grey(lamp)})`;
  const fill = (way: Way, colour: string, k: string) => { for (const [x, c] of [[A, colour], [D, k]] as const) { x.beginPath(); way(x); x.fillStyle = c; x.fill(); } };
  const line = (way: Way, w: number, colour: string, k: string) => { for (const [x, c] of [[A, colour], [D, k]] as const) { x.beginPath(); way(x); x.strokeStyle = c; x.lineWidth = w; x.stroke(); } };
  ORDER.forEach((name, row) => {
    const s = CARS[name], R = s.r + 0.055, corner = CORNER, wall = posts(s.F, -s.B, s.W, s.round[0], s.round[1], [], 0.3, corner), end = wall[wall.length - 1].u, first = wall[corner[0]];
    const X = (u: number) => (u / LONG) * size, Y = (y: number) => (1 - onWall(row, 0, y)[1]) * size, side = (f: number) => X(first.u + first.f - f), px = size / LONG, py = Math.abs(Y(1) - Y(0));
    const poly = (p: [number, number][], back = false): Way => (x) => { const q = p.map(([a, b]) => [X(back ? end - a : a), Y(b)]); const n = q.length; for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], z = q[(i + n - 1) % n], l = [a[0] + (z[0] - a[0]) * 0.22, a[1] + (z[1] - a[1]) * 0.22], r = [a[0] + (b[0] - a[0]) * 0.22, a[1] + (b[1] - a[1]) * 0.22]; if (i) x.lineTo(l[0], l[1]); else x.moveTo(l[0], l[1]); x.quadraticCurveTo(a[0], a[1], r[0], r[1]); void m; } x.closePath(); };
    const rect = (u0: number, y0: number, u1: number, y1: number, r = 0.02): Way => (x) => x.roundRect(X(Math.min(u0, u1)), Y(Math.max(y0, y1)), Math.abs(X(u1) - X(u0)), Math.abs(Y(y1) - Y(y0)), r * px);
    const path = (p: [number, number][]): Way => (x) => p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
    const gap = (p: [number, number][]) => { line(path(p), 7, '#000', code(0.86, 1)); line(path(p), 2.6, '#050607', code(0, 0.3)); };
    each((x) => { x.save(); x.beginPath(); x.rect(0, Y(LOW + TALL) , size, Y(LOW) - Y(LOW + TALL)); x.clip(); });
    const top = (f: number) => deck(s, f, s.W), black = code(0, 0.25), cut = s.sill + (s.clad ? 0.13 : 0.055);
    // Sill, and dark cladding round the wheels of the higher cars
    fill(rect(-0.1, 0, end + 0.1, cut, 0), '#141517', black);
    for (const a of s.axles) {
      if (s.clad) line((x) => x.ellipse(side(a), Y(s.r), (R + 0.025) * px, (R + 0.025) * py, 0, Math.PI, 2 * Math.PI), 0.085 * px, '#17181a', black);
      else line((x) => x.ellipse(side(a), Y(s.r), (R + 0.004) * px, (R + 0.004) * py, 0, Math.PI, 2 * Math.PI), 6, '#000', code(0.72, 0.9));
    }
    // Doors
    const [d0, d1, d2] = s.doors, foot = cut + 0.03, hub = s.axles[1];
    gap([[side(d0 - 0.04), Y(top(d0) + 0.05)], [side(d0), Y(top(d0) - 0.2)], [side(d0 - 0.02), Y(foot + 0.05)], [side(d0 - 0.06), Y(foot)], [side(d2 + 0.25), Y(foot)]]);
    gap([[side(d1), Y(top(d1) + 0.05)], [side(d1 + 0.01), Y(foot)]]);
    const bow: [number, number][] = [];
    for (let i = 0; i <= 10; i++) { const y = foot + (s.r + R + 0.05 - foot) * (i / 10), d = Math.sqrt(Math.max(0, (R + 0.07) ** 2 - (y - s.r) ** 2)); bow.push([side(Math.max(d2, hub + d)), Y(y)]); }
    gap([...bow, [side(d2), Y(top(d2) + 0.05)]]);
    if (s.handles) for (const f of [d1, d2]) fill((x) => x.ellipse(side(f + 0.17), Y(s.sill + (top(0) - s.sill) * 0.83), 0.085 * px, 0.026 * py, 0, 0, 7), '#000', code(0.55, 0.9));
    // Bumpers end at the wheels
    const lampEnd = s.lamp.reduce((a, b) => (b[0] > a[0] ? b : a)), rearEnd = s.rear.reduce((a, b) => (b[0] > a[0] ? b : a));
    gap([[X(lampEnd[0] - 0.05), Y(lampEnd[1] - 0.02)], [side(s.axles[0] + R * 0.8), Y(s.r + R * 0.62)]]);
    gap([[X(end - rearEnd[0] + 0.03), Y(rearEnd[1] - 0.05)], [side(s.axles[1] - R * 0.8), Y(s.r + R * 0.62)]]);
    // Front: grille with bars, a wide intake below it, fog lamps
    const [half, g0, g1] = s.grille, chrome = code(0, 0.93);
    fill(poly([[-half, g0 + 0.02], [-half - 0.03, g1], [half + 0.03, g1], [half, g0 + 0.02], [half - 0.08, g0 - 0.02], [-half + 0.08, g0 - 0.02]]), '#08090a', code(0, 0.5));
    for (let i = 1; i <= s.lines; i++) line(path([[-9, Y(g0 + ((g1 - g0) * i) / (s.lines + 1))], [X(half - 0.03), Y(g0 + ((g1 - g0) * i) / (s.lines + 1))]]), 2.4, '#5d6468', code(0, 0.8));
    line(path([[-9, Y(g1)], [X(half + 0.02), Y(g1)], [X(half + 0.01), Y((g0 + g1) / 2)], [X(half - 0.06), Y(g0 - 0.01)], [-9, Y(g0 - 0.015)]]), 4, '#b9c0c4', chrome);
    const low = s.sill + 0.1, high = Math.min(g0 - 0.09, s.sill + 0.24);
    fill(poly([[-0.62, low], [-0.56, high], [0.56, high], [0.62, low]]), '#0a0b0c', black);
    for (const k of [0.33, 0.66]) line(path([[-9, Y(low + (high - low) * k)], [X(0.55), Y(low + (high - low) * k)]]), 2, '#34393d', code(0, 0.6));
    fill(poly([[0.74, low + 0.02], [0.72, high + 0.02], [1.02, high + 0.07], [1.05, low + 0.04]]), '#0a0b0c', black);
    fill((x) => x.ellipse(X(0.86), Y((low + high) / 2 + 0.04), 0.045 * px, 0.045 * py, 0, 0, 7), '#cfd6da', code(0, 1, 0.25));
    // Head lamps: a dark housing with two lenses, a white strip and an amber end
    const within = (p: [number, number][], back: boolean, go: () => void) => { each((x) => { x.save(); x.beginPath(); poly(p, back)(x); x.clip(); }); go(); each((x) => x.restore()); };
    const L = s.lamp, l0 = L[0][0], l1 = lampEnd[0], mid = (u: number) => { const ys = L.filter(([a]) => Math.abs(a - u) < 0.3).map(([, b]) => b); return (Math.min(...ys) + Math.max(...ys)) / 2; };
    fill(poly(L), '#2a3036', code(0, 1, 0.1));
    within(L, false, () => {
      fill(rect(l0, 0, l1, 2, 0), '#59636b', code(0, 1, 0.12));
      for (const [k, r] of [[0.24, 0.056], [0.52, 0.05]] as const) {
        const u = l0 + (l1 - l0) * k, y = mid(u) + (k - 0.35) * 0.05;
        fill((x) => x.ellipse(X(u), Y(y), r * 1.5 * px, r * 1.35 * py, 0, 0, 7), '#16191c', code(0, 1)); fill((x) => x.ellipse(X(u), Y(y), r * px, r * py, 0, 0, 7), '#dfe8ee', code(0, 1, 1)); fill((x) => x.ellipse(X(u - 0.012), Y(y + 0.012), r * 0.5 * px, r * 0.5 * py, 0, 0, 7), '#ffffff', code(0, 1, 1));
      }
      fill(rect(l0 + (l1 - l0) * 0.8, 0, l1 + 0.1, 2, 0), '#c98a3c', code(0, 1, 0.1));
      line(poly(L), 9, '#f4f8fa', code(0, 1, 0.8));
    });
    line(poly(L), 2.4, '#0a0b0c', black);
    // Back: number plate recess under a bright strip, lamps, boot gap, reflectors
    const at = s.rear.map(([, y]) => y), r0 = Math.min(...at), r1 = Math.max(...at), E = (u: number) => X(end - u), bumper = s.sill + (top(-s.B) - s.sill) * 0.5;
    gap([[E(-0.1), Y(bumper)], [E(0.72), Y(bumper + 0.005)], [E(0.78), Y(bumper + 0.05)], [E(0.8), Y(top(-s.B) + 0.05)]]);
    fill(rect(end - 0.36, bumper + 0.03, end + 0.1, bumper + 0.21), '#000', code(0.55, 0.9));
    line(path([[E(0.4), Y(bumper + 0.225)], [E(-0.1), Y(bumper + 0.225)]]), 5, '#b9c0c4', chrome);
    fill(poly([[-0.6, 0.1], [-0.66, s.sill + 0.13], [0.66, s.sill + 0.13], [0.6, 0.1]], true), '#111214', black);
    fill(rect(end - 0.86, s.sill + 0.15, end - 0.66, s.sill + 0.185, 0.01), '#8f1512', code(0, 0.95, 0.25));
    fill(poly(s.rear, true), '#7e0f10', code(0, 1, 0.4));
    within(s.rear, true, () => {
      for (let i = 0; i < 9; i++) line(path([[0, Y(r0 + ((r1 - r0) * (i + 0.5)) / 9)], [size, Y(r0 + ((r1 - r0) * (i + 0.5)) / 9)]]), 1.4, '#a81a18', code(0, 1, 0.5));
      const m = (r0 + r1) / 2; fill(rect(end - s.rear[0][0] - 0.2, m - 0.022, end - s.rear[0][0] - 0.06, m + 0.022, 0.01), '#d9dee0', code(0, 1, 0.05));
      line(poly(s.rear, true), 11, '#c9201c', code(0, 1, 1));
    });
    line(poly(s.rear, true), 2.4, '#0a0b0c', black);
    each((x) => x.restore());
    // The cabin: black frames round clear windows
    const { foot: a } = s, posting = posts(a.f, a.b, a.w, a.cf, a.cb, [], 0.35, [9, 7]), fin = posting[posting.length - 1].u, start = posting[9], Yc = (t: number) => (1 - onCabin(row, 0, t)[1]) * size, along2 = (f: number) => X(start.u + start.f - f);
    const pane = (x0: number, x1: number, t0: number, t1: number, r: number, frame: number) => {
      const go = (x: CanvasRenderingContext2D, o: number, q: number) => { x.beginPath(); x.roundRect(x0 - o, Yc(t1) - o, x1 - x0 + 2 * o, Yc(t0) - Yc(t1) + 2 * o, q + o); };
      for (const [x, c1] of [[A, '#0b0c0d'], [D, code(0, 0.45)]] as const) { go(x, frame, r); x.fillStyle = c1; x.fill(); }
      go(A, 1, r); A.fillStyle = '#10161a'; A.fill(); go(D, 0, r); D.globalCompositeOperation = 'destination-out'; D.fill(); D.globalCompositeOperation = 'source-over';
    };
    const last = s.panes.length - 1, x0 = along2(s.panes[0][0]), x1 = along2(s.panes[last][1]);
    fill((x) => x.roundRect(x0 - 5, Yc(0.93), x1 - x0 + 10, Yc(-0.03) - Yc(0.93), 12), '#0b0c0d', code(0, 0.6));
    line(path([[x0 - 4, Yc(0.0)], [x1 + 4, Yc(0.0)]]), 4, '#aeb5b9', chrome);
    s.panes.forEach(([p, q], i) => pane(along2(p) + (i ? 2 : 3), along2(q) - (i === last ? 6 : 2), 0.05, 0.87, i === last ? 14 : 7, 0));
    pane(-40, X(start.u * 0.8), 0.05, 0.93, 12, 7);
    pane(X(fin - (fin - posting[posting.length - 8].u) * 0.76), size, 0.09, 0.88, 12, 7);
  });
  const as = (x: CanvasRenderingContext2D, colour: boolean) => { const t = new THREE.CanvasTexture(x.canvas); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.premultiplyAlpha = false; return t; };
  return { uSkin: as(A, true), uCode: as(D, false) };
}
export const isCar = (name: string): name is Car => name in CARS;

