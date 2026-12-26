import * as THREE from 'three';
import { BUS_SHEET, busSkins } from './coach';
import { ABOVE, STRIP, truckSkins } from './truck';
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
  /** A roof of dark glass, bars along the roof, a back door that slides along a rail, and a load space without windows. */
  glazed?: boolean; rails?: boolean; slides?: boolean; goods?: boolean;
  /** Chrome round the windows and along the doors, and a tall grille with upright bars. */
  posh?: boolean;
  /** Colour of the seats. */
  cloth?: string;
}

const saloon: Spec = {
  F: 2.3, B: 2.3, W: 0.9, sill: 0.2, round: [0.6, 0.36], axles: [1.38, -1.34], r: 0.335,
  shoulder: [[2.3, 0.72], [2.17, 0.785], [1.85, 0.855], [1.4, 0.91], [1.05, 0.94], [0, 0.955], [-1, 0.98], [-1.6, 1.02], [-2.05, 1.05], [-2.3, 1.045]],
  nose: [[0, 0.11], [0.16, 0.02], [0.4, 0], [0.6, 0.02], [0.82, 0.075], [1, 0.17]], tail: [[0, 0.14], [0.2, 0.02], [0.42, 0], [0.6, 0.035], [0.93, 0.03], [1, 0.06]],
  foot: { f: 1.2, b: -1.94, w: 0.835, cf: 0.34, cb: 0.3 }, roof: { f: 0.28, b: -0.98, w: 0.625, cf: 0.14, cb: 0.14, h: 1.45 },
  panes: [[0.9, -0.3], [-0.35, -1.42]], doors: [0.92, -0.33, -1.3], seats: [-0.1, -0.96],
  lamp: [[0.5, 0.655], [0.5, 0.695], [0.86, 0.745], [1.36, 0.8], [1.42, 0.775], [1.16, 0.68], [0.8, 0.64]], rear: [[0.4, 0.81], [0.38, 0.915], [0.8, 0.96], [1.28, 0.985], [1.34, 0.94], [1.04, 0.8], [0.74, 0.765]],
  grille: [0.52, 0.45, 0.64], lines: 4, handles: true,
};
/** An electric saloon: closed nose, thin lamps, a glass roof that falls in one line to the tail, and one lamp across the back. */
const fast: Spec = {
  F: 2.32, B: 2.28, W: 0.92, sill: 0.19, round: [0.66, 0.42], axles: [1.42, -1.38], r: 0.345,
  shoulder: [[2.32, 0.66], [2.18, 0.735], [1.85, 0.82], [1.45, 0.88], [1.1, 0.91], [0, 0.93], [-1, 0.97], [-1.6, 1.02], [-2.05, 1.065], [-2.28, 1.07]],
  nose: [[0, 0.1], [0.16, 0.015], [0.4, 0], [0.62, 0.03], [0.84, 0.1], [1, 0.22]], tail: [[0, 0.16], [0.25, 0.03], [0.5, 0], [0.7, 0.03], [0.93, 0.02], [1, 0.05]],
  foot: { f: 1.34, b: -2.1, w: 0.85, cf: 0.4, cb: 0.34 }, roof: { f: 0.25, b: -0.82, w: 0.62, cf: 0.16, cb: 0.16, h: 1.43 },
  panes: [[1.0, -0.3], [-0.35, -1.5]], doors: [0.98, -0.33, -1.3], seats: [-0.08, -0.98],
  lamp: [[0.56, 0.665], [0.56, 0.69], [0.92, 0.735], [1.36, 0.775], [1.4, 0.75], [1.16, 0.685], [0.85, 0.655]], rear: [[-0.02, 0.905], [-0.02, 0.945], [0.8, 0.965], [1.32, 0.985], [1.38, 0.95], [1.08, 0.89], [0.72, 0.895]],
  grille: [0, 0, 0.6], lines: 0, handles: true, glazed: true,
};
/** A hybrid with a tall tailgate, the shape of most taxis by now. */
const lift: Spec = {
  F: 2.28, B: 2.26, W: 0.9, sill: 0.2, round: [0.62, 0.34], axles: [1.36, -1.34], r: 0.325,
  shoulder: [[2.28, 0.7], [2.15, 0.775], [1.85, 0.86], [1.45, 0.92], [1.15, 0.945], [0, 0.96], [-1, 1.0], [-1.6, 1.05], [-2.0, 1.1], [-2.26, 1.12]],
  nose: [[0, 0.1], [0.16, 0.02], [0.4, 0], [0.6, 0.025], [0.82, 0.09], [1, 0.19]], tail: [[0, 0.12], [0.2, 0.015], [0.42, 0], [0.6, 0.03], [0.93, 0.03], [1, 0.05]],
  foot: { f: 1.36, b: -2.17, w: 0.835, cf: 0.36, cb: 0.28 }, roof: { f: 0.26, b: -1.18, w: 0.62, cf: 0.14, cb: 0.14, h: 1.47 },
  panes: [[1.0, -0.3], [-0.35, -1.36], [-1.42, -1.72]], doors: [0.98, -0.33, -1.28], seats: [-0.06, -0.94],
  lamp: [[0.56, 0.64], [0.53, 0.69], [0.9, 0.755], [1.36, 0.84], [1.43, 0.81], [1.16, 0.68], [0.82, 0.62]], rear: [[0.62, 0.86], [0.56, 0.95], [0.8, 1.02], [1.22, 1.06], [1.29, 1.0], [1.08, 0.84], [0.84, 0.8]],
  grille: [0.5, 0.4, 0.55], lines: 3, handles: true,
};
const hatch: Spec = {
  F: 1.98, B: 1.95, W: 0.86, sill: 0.2, round: [0.52, 0.34], axles: [1.24, -1.25], r: 0.315,
  shoulder: [[1.98, 0.76], [1.86, 0.825], [1.55, 0.9], [1.2, 0.945], [0.95, 0.965], [0, 0.985], [-1, 1.02], [-1.6, 1.055], [-1.95, 1.06]],
  nose: [[0, 0.09], [0.16, 0.015], [0.4, 0], [0.6, 0.02], [0.85, 0.075], [1, 0.17]], tail: [[0, 0.11], [0.2, 0.01], [0.42, 0], [0.56, 0.035], [0.9, 0.06], [1, 0.08]],
  foot: { f: 1.14, b: -1.85, w: 0.795, cf: 0.32, cb: 0.22 }, roof: { f: 0.32, b: -1.5, w: 0.61, cf: 0.13, cb: 0.12, h: 1.5 },
  panes: [[0.86, -0.29], [-0.35, -1.26]], doors: [0.86, -0.32, -1.14], seats: [-0.08, -0.93],
  lamp: [[0.52, 0.665], [0.5, 0.735], [0.82, 0.8], [1.2, 0.865], [1.27, 0.83], [1.03, 0.69], [0.76, 0.65]], rear: [[0.56, 0.78], [0.54, 0.88], [0.62, 0.96], [1.04, 0.99], [1.12, 0.93], [1.0, 0.79], [0.8, 0.75]],
  grille: [0.5, 0.4, 0.56], lines: 3, handles: true,
};
const suv: Spec = {
  F: 2.25, B: 2.22, W: 0.92, sill: 0.27, round: [0.5, 0.36], axles: [1.34, -1.33], r: 0.365,
  shoulder: [[2.25, 0.93], [2.13, 0.99], [1.75, 1.045], [1.3, 1.08], [1.0, 1.095], [0, 1.11], [-1, 1.135], [-1.8, 1.17], [-2.22, 1.17]],
  nose: [[0, 0.12], [0.16, 0.015], [0.4, 0], [0.6, 0.015], [0.85, 0.045], [1, 0.13]], tail: [[0, 0.14], [0.2, 0.015], [0.42, 0], [0.55, 0.045], [0.9, 0.06], [1, 0.08]],
  foot: { f: 1.22, b: -2.09, w: 0.855, cf: 0.32, cb: 0.26 }, roof: { f: 0.42, b: -1.68, w: 0.665, cf: 0.14, cb: 0.13, h: 1.67 },
  panes: [[0.94, -0.26], [-0.32, -1.22], [-1.3, -1.76]], doors: [0.92, -0.29, -1.24], seats: [-0.03, -0.93],
  lamp: [[0.6, 0.83], [0.58, 0.885], [0.92, 0.93], [1.3, 0.965], [1.35, 0.93], [1.14, 0.835], [0.84, 0.81]], rear: [[0.42, 0.94], [0.42, 1.005], [0.8, 1.055], [1.24, 1.085], [1.29, 1.03], [1.06, 0.92], [0.78, 0.9]],
  grille: [0.56, 0.58, 0.88], lines: 5, clad: true, handles: true, rails: true,
};
/** An electric crossover, with a closed nose, a glass roof and a lamp across the back. */
const cross: Spec = {
  F: 2.24, B: 2.2, W: 0.925, sill: 0.25, round: [0.56, 0.4], axles: [1.36, -1.34], r: 0.365,
  shoulder: [[2.24, 0.86], [2.1, 0.935], [1.75, 1.0], [1.35, 1.035], [1.05, 1.05], [0, 1.06], [-1, 1.09], [-1.7, 1.14], [-2.2, 1.17]],
  nose: [[0, 0.11], [0.16, 0.015], [0.4, 0], [0.62, 0.02], [0.85, 0.075], [1, 0.19]], tail: [[0, 0.13], [0.2, 0.015], [0.45, 0], [0.62, 0.035], [0.92, 0.04], [1, 0.07]],
  foot: { f: 1.28, b: -2.1, w: 0.855, cf: 0.36, cb: 0.3 }, roof: { f: 0.34, b: -1.42, w: 0.65, cf: 0.16, cb: 0.15, h: 1.61 },
  panes: [[0.98, -0.28], [-0.34, -1.5]], doors: [0.95, -0.31, -1.26], seats: [-0.04, -0.94],
  lamp: [[0.5, 0.8], [0.5, 0.832], [0.9, 0.87], [1.36, 0.92], [1.41, 0.885], [1.14, 0.8], [0.84, 0.785]], rear: [[-0.02, 0.985], [-0.02, 1.035], [0.8, 1.06], [1.28, 1.08], [1.34, 1.03], [1.06, 0.955], [0.72, 0.975]],
  grille: [0, 0, 0.72], lines: 0, clad: true, handles: true, glazed: true, rails: true,
};
/** The tall people carrier with sliding doors that families and hire drivers like. */
const mpv: Spec = {
  F: 2.33, B: 2.33, W: 0.9, sill: 0.2, round: [0.44, 0.24], axles: [1.45, -1.4], r: 0.32,
  shoulder: [[2.33, 0.92], [2.22, 0.98], [2.0, 1.03], [1.65, 1.065], [1.2, 1.075], [0, 1.08], [-1, 1.085], [-2, 1.095], [-2.33, 1.09]],
  nose: [[0, 0.09], [0.16, 0.01], [0.4, 0], [0.6, 0.01], [0.85, 0.04], [1, 0.12]], tail: [[0, 0.09], [0.18, 0.01], [0.38, 0], [0.5, 0.03], [0.9, 0.04], [1, 0.05]],
  foot: { f: 1.74, b: -2.28, w: 0.855, cf: 0.36, cb: 0.18 }, roof: { f: 0.84, b: -2.12, w: 0.735, cf: 0.15, cb: 0.12, h: 1.84 },
  panes: [[1.36, 0.16], [0.09, -1.12], [-1.2, -2.06]], doors: [1.2, 0.12, -1.06], seats: [0.32, -0.65, -1.55],
  lamp: [[0.52, 0.8], [0.52, 0.86], [0.86, 0.9], [1.2, 0.95], [1.26, 0.9], [1.06, 0.8], [0.78, 0.775]], rear: [[0.74, 0.78], [0.72, 1.02], [0.76, 1.07], [1.0, 1.07], [1.05, 1.02], [1.0, 0.8], [0.88, 0.75]],
  grille: [0.6, 0.46, 0.84], lines: 6, handles: true, slides: true,
};
/** The square white van that tradesmen, schools and shops here run on: the driver sits over the front wheels, behind an almost upright nose. */
const van: Spec = {
  F: 2.36, B: 2.36, W: 0.88, sill: 0.24, round: [0.3, 0.12], axles: [1.36, -1.3], r: 0.33,
  shoulder: [[2.36, 1.02], [2.28, 1.06], [2.1, 1.1], [1.8, 1.12], [1, 1.12], [0, 1.12], [-1, 1.12], [-2, 1.12], [-2.36, 1.12]],
  nose: [[0, 0.05], [0.12, 0.005], [0.35, 0], [0.55, 0.01], [0.85, 0.045], [1, 0.09]], tail: [[0, 0.05], [0.12, 0.005], [0.3, 0], [0.5, 0.01], [0.9, 0.02], [1, 0.02]],
  foot: { f: 2.24, b: -2.34, w: 0.858, cf: 0.24, cb: 0.1 }, roof: { f: 1.46, b: -2.22, w: 0.745, cf: 0.14, cb: 0.09, h: 1.97 },
  panes: [[1.9, 0.8]], doors: [1.66, 0.72, -0.52], seats: [0.95],
  lamp: [[0.5, 0.74], [0.5, 0.92], [0.7, 0.95], [1.04, 0.985], [1.07, 0.93], [1.0, 0.76], [0.75, 0.72]], rear: [[0.75, 0.72], [0.75, 1.13], [0.79, 1.15], [0.93, 1.15], [0.96, 1.13], [0.96, 0.74], [0.93, 0.72]],
  grille: [0.47, 0.82, 0.93], lines: 2, slides: true, goods: true,
};
export const CARS = { saloon, hatch, suv, mpv, fast, lift, cross, van } as const;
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
const SIDE: [number, number][] = [[0, 0.935], [0.08, 0.97], [0.26, 0.992], [0.45, 0.978], [0.64, 0.974], [0.75, 0.986], [0.81, 1], [0.87, 0.985], [0.94, 0.967], [1, 0.942]];
const LEVELS = [0, 0.05, 0.1, 0.24, 0.42, 0.6, 0.75, 0.81, 0.87, 0.94, 1], FEW = [0, 0.1, 0.46, 0.81, 0.95, 1];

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
/** Height in pixels of the part of the sheet that the cars and lorries have, below the buses. */
const SHEET = ABOVE + STRIP;
/** Where a skin is on the whole sheet: up to 1 for cars, from 1 to 2 for buses. */
export const ON_SHEET = `vec2 onSheet = vec2(vSkin.x, vSkin.y > 1. ? (${SHEET}. + (vSkin.y - 1.) * ${BUS_SHEET}.) / ${SHEET + BUS_SHEET}. : vSkin.y * ${(SHEET / (SHEET + BUS_SHEET)).toFixed(6)});`;
const WALL = 0.7, LOW = 0.12, TALL = 1.12, HIGH = 384;
/** A strip of a picture with one car on it: which row, and how many metres and rows fit. `at` moves heights on the picture. */
export interface Strip { row: number; long: number; decal: [number, number]; at: (up: number) => number }
/** The eight cars and the strip for lorries are equally high. */
const ROWS = 9;
const shared = (row: number): Strip => ({ row, long: 6.7, decal: [6.02, 6.66], at: (up) => 1 - (row + 1 - up) / ROWS });
/** A picture for one car only. The shader reads the lower part of a sheet for cars, so the heights are stretched and the picture repeats. */
const SHARE = SHEET / (SHEET + BUS_SHEET);
export const ALONE: Strip = { row: 0, long: 7.8, decal: [7.1, 7.74], at: (up) => (up - 1 + SHARE) / SHARE };
const wallUp = (y: number) => ((y - LOW) / TALL) * WALL, cabinUp = (t: number) => 1 - (1 - (0.03 + t * 0.94)) * (1 - WALL);
const onWall = (o: Strip, u: number, y: number) => [u / o.long, o.at(wallUp(y))];
const onCabin = (o: Strip, u: number, t: number) => [u / o.long, o.at(cabinUp(t))];

/** Lettering on a panel, painted in the free space behind the strip of a car: the row, and from which height to which. */
const DECALS = { taxi: [5, 0.95, 1.14], door: [5, 0.16, 0.38], police: [5, 0.7, 0.9], policeDark: [5, 0.45, 0.65], ambulance: [1, 0.95, 1.1], chequers: [1, 0.6, 0.85] } as const;
/** A panel with lettering, readable from its side of the vehicle. */
export function decal(name: keyof typeof DECALS, w: number, h: number, x: number, y: number, f: number, side: 'left' | 'right' | 'front' | 'back', repeat = 1, lean = 0, own?: Strip) {
  const [row, low, high] = DECALS[name], o = own ?? shared(row), parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < repeat; k++) {
    const g = new THREE.PlaneGeometry(w / repeat, h).toNonIndexed().translate((k + 0.5) * (w / repeat) - w / 2, 0, 0), uv = g.getAttribute('uv'), skin = new Float32Array(uv.count * 2);
    for (let i = 0; i < uv.count; i++) skin.set(onWall(o, o.decal[0] + (o.decal[1] - o.decal[0]) * uv.getX(i), low + (high - low) * uv.getY(i)), i * 2);
    g.setAttribute('aSkin', new THREE.BufferAttribute(skin, 2));
    parts.push(look(g.rotateX(-lean).rotateY({ back: 0, right: Math.PI / 2, front: Math.PI, left: -Math.PI / 2 }[side]).translate(x, y, -f), PAINT));
  }
  return parts;
}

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
/** The body of a car without its wheels. A car with a picture of its own gets its dashboard and steering wheel elsewhere, see travel/garage.ts. */
export function carBody(what: Car | Spec, own?: Strip) {
  const s = typeof what === 'string' ? CARS[what] as Spec : what, row = own ?? shared(ORDER.indexOf(what as Car)), fine = detail.fine, out = sheet(), R = s.r + 0.055, turn = fine ? 12 : 5, corner: [number, number] = fine ? CORNER : [5, 4];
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
  for (const part of [wall.filter((p) => p.f >= deep[0] - (own ? 0.1 : 0.3)), wall.filter((p) => p.f <= deep[1] + 0.3)]) {
    const from = wall.indexOf(part[0]);
    out.net(part.map((p) => { const w = edge(s, p), end = side[wall.indexOf(p)][levels.length - 1].p; return across.map((k) => ({ p: [w * k, k === 1 ? end[1] : deck(s, p.f, w * k), end[2]] })); }), (i, j) => lid(from + i, j));
  }
  out.net(wall.map((p, i) => { const e = side[i][levels.length - 1].p; return [{ p: e }, { p: [Math.max(0, e[0] - 0.09), e[1] + 0.004, e[2]] }]; }).filter((_, i) => wall[i].f < deep[0] && wall[i].f > deep[1]), PAINT);
  // The cabin and its roof
  const c = cabin(s, { most: fine ? 0.35 : 1.2, corner: fine ? [9, 7] : [3, 3] }), up = fine ? [0, 0.15, 0.4, 0.65, 0.87, 1] : [0, 0.5, 1];
  const roof = fine ? [[0.985, 0.012], [0.955, 0.026], [0.88, 0.04], [0.6, 0.06], [0, 0.07]] : [[0.93, 0.03], [0, 0.06]];
  out.net(c.list.map((p) => up.map((t) => ({ p: c.at(p, t), t: onCabin(row, p.u, t) }))), PAINT);
  // A glass roof ends short of the frame around it
  const over = (i: number, j: number): Look => (s.glazed && j === roof.length && c.list[i].f < s.roof.f - 0.05 ? ['#0b0e11', DO.glass] : PAINT);
  out.net(c.list.map((p) => {
    const [x, f] = c.top(p), y = c.eaves(f), mid = (s.roof.f + s.roof.b) / 2;
    return [{ p: c.at(p, 1) }, ...roof.map(([k, h]) => ({ p: [x * k, y + h, p.end ? mid + (f - mid) * (1 - (1 - Math.max(k, 0.955)) * p.c) : f] }))];
  }), over);
  // Wheel wells and the floor
  for (const a of s.axles) {
    const rim = Array.from({ length: turn + 1 }, (_, i) => { const q = (i / turn) * Math.PI; return [a + R * Math.cos(q), s.r + R * Math.sin(q)]; });
    out.net(rim.map(([f, y]) => [s.W - 0.3, s.W * 0.985].map((x) => ({ p: [x, y, f] }))), WELL);
    out.net(rim.map(([f]) => [{ p: [s.W - 0.29, s.sill, f] }, { p: [s.W - 0.29, s.r + Math.sqrt(Math.max(0, R * R - (f - a) ** 2)), f] }]), WELL);
  }
  const parts = [out.done(), box(s.W * 1.2, 0.04, s.F + s.B - 0.4, 0, s.sill + 0.03, (s.F - s.B) / 2, WELL), box(s.W * 1.84, 0.04, s.axles[0] - s.axles[1] - R * 2, 0, s.sill + 0.03, (s.axles[0] + s.axles[1]) / 2, WELL)];
  // Windows are see-through, so what is behind them is drawn first: the seats, then the far side of the cabin
  if (fine) return [...inside(s, c, !own), lining(s, c, row), ...parts, ...fittings(s, c)];
  parts.push(...pair(0.25, 0.11, 0.09, s.W + 0.02, deck(s, 0, s.W) + 0.1, s.panes[0][0] - 0.12, PAINT));
  return parts;
}

/** Seats, dashboard, steering wheel and a driver, who only shows in a moving car. Drivers sit on the right here. */
function inside(s: Spec, c: ReturnType<typeof cabin>, dashboard: boolean) {
  const belt = deck(s, 0, s.W), dash = s.foot.f - 0.42, low = belt - 0.42, seats: Look = s.cloth ? [s.cloth] : CLOTH, out: THREE.BufferGeometry[] = [];
  out.push(box(s.foot.w * 1.9, 0.03, s.foot.f - s.foot.b - 0.4, 0, low - 0.2, (s.foot.f + s.foot.b) / 2, TRIM));
  if (dashboard) out.push(pebble(s.foot.w * 1.86, 0.3, 0.75, 0, belt - 0.13, dash + 0.1, TRIM), box(0.22, 0.13, 0.02, 0, belt + 0.03, dash - 0.24, ['#0a0c10']));
  s.seats.forEach((f, i) => {
    const wide = i ? [0] : [0.38, -0.38];
    for (const x of wide) {
      const w = i ? s.foot.w * 1.6 : 0.5;
      out.push(pebble(w, 0.18, 0.56, x, low + 0.06, f + 0.2, seats), look(new THREE.BoxGeometry(w * 0.92, 0.6, 0.13, 1, 1, 1).rotateX(0.24).translate(x, low + 0.36, -(f - 0.13)), seats));
      for (const h of i > 1 || c.eaves(f - 0.24) < low + 0.84 ? [] : i ? [0.42, -0.42] : [0]) out.push(pebble(0.27, 0.19, 0.11, x + h, Math.min(low + 0.75, c.eaves(f - 0.24) - 0.17), f - 0.24, seats));
    }
  });
  if (dashboard) out.push(pebble(0.13, 0.05, 0.09, -0.12, belt + 0.045, dash + 0.12, ['#d9dcdc']));
  const w = dash - 0.32, seat = s.seats[0];
  if (dashboard) out.push(look(new THREE.TorusGeometry(0.175, 0.016, 5, 14).rotateX(-0.42).translate(0.38, belt + 0.0, -w), SHUT), pebble(0.12, 0.1, 0.05, 0.38, belt, w + 0.02, SHUT));
  out.push(pebble(0.13, 0.05, 0.03, 0, c.eaves(s.roof.f) - 0.04, s.roof.f + 0.06, SHUT));
  const shirt: Look = ['#8d99a6', DRIVER], face: Look = ['#a9795a', DRIVER], hair: Look = ['#17130f', DRIVER], y = low + 0.12, head = Math.min(y + 0.74, c.eaves(seat) - 0.08);
  out.push(look(new THREE.CapsuleGeometry(0.15, 0.3, 2, 8).scale(1.25, 1, 0.78).rotateX(0.2).translate(0.38, y + 0.32, -(seat + 0.03)), shirt), pebble(0.17, 0.24, 0.2, 0.38, head - 0.02, seat - 0.02, face), pebble(0.19, 0.17, 0.21, 0.38, head + 0.05, seat - 0.045, hair));
  for (const d of [1, -1]) out.push(limb([0.38 + d * 0.2, y + 0.5, seat + 0.02], [0.38 + d * 0.23, y + 0.26, seat + 0.24], 0.045, shirt), limb([0.38 + d * 0.23, y + 0.26, seat + 0.24], [0.38 + d * 0.13, belt + 0.04, w - 0.03], 0.034, face));
  return out;
}

/** Where the driver sits: the steering wheel, the foot of the windscreen and the eyes, as metres to the right, up and forward. */
export function driver(s: Spec) {
  const c = cabin(s, { most: 1, corner: [3, 3] }), belt = deck(s, 0, s.W), dash = s.foot.f - 0.42, seat = s.seats[0];
  return { belt, dash, helm: [0.38, belt, dash - 0.32] as const, eye: [0.38, Math.min(belt + 0.34, c.eaves(seat) - 0.14), seat + 0.16] as const };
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
  if (s.lines) out.push(look(new THREE.CylinderGeometry(0.032, 0.032, 0.4, 10).rotateX(Math.PI / 2 - 0.06).translate(-s.W * 0.55, s.sill + 0.02, s.B - 0.24), RIM));
  const top = c.eaves(s.roof.b) + 0.035;
  out.push(box(0.34, 0.02, 0.03, 0, top, s.roof.b + 0.02, REAR));
  // A lip over the back window, an aerial, and bars along the roof
  if (s.foot.b - s.roof.b > -0.8 && !s.goods) out.push(pebble(s.roof.w * 1.75, 0.035, 0.2, 0, top + 0.012, s.roof.b - 0.02, PAINT));
  if (!s.goods) out.push(pebble(0.045, 0.1, 0.17, 0, top + 0.06, s.roof.b + 0.24, PAINT));
  if (s.rails) for (const d of [1, -1]) { const x = d * (s.roof.w - 0.045), f0 = s.roof.f - 0.32, f1 = s.roof.b + 0.2; out.push(limb([x, c.eaves(f0) + 0.065, f0], [x, c.eaves(f1) + 0.065, f1], 0.014, RIM), pebble(0.03, 0.06, 0.08, x, c.eaves(f0) + 0.045, f0, SHUT), pebble(0.03, 0.06, 0.08, x, c.eaves(f1) + 0.045, f1, SHUT)); }
  return out;
}

/** The cabin from the inside, down to the floor. */
function lining(s: Spec, c: ReturnType<typeof cabin>, row: Strip) {
  const out = sheet(), dark: Look = ['#2a2c2f', LINING], cloth: Look = ['#8d8a84', LINING];
  out.net(c.list.map((p) => { const [x, y, f] = c.at(p, 0, 0.015); return [{ p: [x, s.sill + 0.06, f] }, { p: [x, y, f] }]; }), dark, true);
  out.net(c.list.map((p) => [0, 0.5, 1].map((t) => ({ p: c.at(p, t, 0.015), t: onCabin(row, p.u, t) }))), dark, true);
  out.net(c.list.map((p) => { const [x, y, f] = c.at(p, 1, 0.015); return [{ p: [x, y, f] }, { p: [0, y + 0.03, f] }]; }), cloth, true);
  return out.done();
}

type Way = (x: CanvasRenderingContext2D) => void;
const SIZE = 2048;
const grey = (v: number) => Math.round(v * 255), code = (paint: number, smooth: number, lamp = 0) => `rgb(${grey(paint)},${grey(smooth)},${grey(lamp)})`;
/** Draws on both pictures at once: A has the colours, D how much of the car's own paint shows (red), how smooth it is (green) and whether it lights up (blue). */
function drawing(A: CanvasRenderingContext2D, D: CanvasRenderingContext2D, height: number) {
  const each = (go: Way) => { go(A); go(D); };
  each((x) => { x.lineJoin = 'round'; x.lineCap = 'round'; });
  A.fillStyle = '#000'; A.fillRect(0, 0, SIZE, height); D.fillStyle = 'rgb(255,255,0)'; D.fillRect(0, 0, SIZE, height);
  const fill = (way: Way, colour: string, k: string) => { for (const [x, c] of [[A, colour], [D, k]] as const) { x.beginPath(); way(x); x.fillStyle = c; x.fill(); } };
  const line = (way: Way, w: number, colour: string, k: string) => { for (const [x, c] of [[A, colour], [D, k]] as const) { x.beginPath(); way(x); x.strokeStyle = c; x.lineWidth = w; x.stroke(); } };
  return { A, D, each, fill, line };
}
type Pens = ReturnType<typeof drawing>;

/** Draws the lamps, grilles, gaps and window frames of one car on its strip. */
function drawCar(s: Spec, o: Strip, pens: Pens) {
  const { each, fill, line, A, D } = pens, size = SIZE, R = s.r + 0.055, corner = CORNER, wall = posts(s.F, -s.B, s.W, s.round[0], s.round[1], [], 0.3, corner), end = wall[wall.length - 1].u, first = wall[corner[0]];
  const X = (u: number) => (u / o.long) * size, Y = (y: number) => (o.row + 1 - wallUp(y)) * HIGH, side = (f: number) => X(first.u + first.f - f), px = size / o.long, py = Math.abs(Y(1) - Y(0));
  const poly = (p: [number, number][], back = false): Way => (x) => { const q = p.map(([a, b]) => [X(back ? end - a : a), Y(b)]); const n = q.length; for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], z = q[(i + n - 1) % n], l = [a[0] + (z[0] - a[0]) * 0.22, a[1] + (z[1] - a[1]) * 0.22], r = [a[0] + (b[0] - a[0]) * 0.22, a[1] + (b[1] - a[1]) * 0.22]; if (i) x.lineTo(l[0], l[1]); else x.moveTo(l[0], l[1]); x.quadraticCurveTo(a[0], a[1], r[0], r[1]); void m; } x.closePath(); };
  const rect = (u0: number, y0: number, u1: number, y1: number, r = 0.02): Way => (x) => x.roundRect(X(Math.min(u0, u1)), Y(Math.max(y0, y1)), Math.abs(X(u1) - X(u0)), Math.abs(Y(y1) - Y(y0)), r * px);
  const path = (p: [number, number][]): Way => (x) => p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
  const gap = (p: [number, number][]) => { line(path(p), 8, '#000', code(0.74, 1)); line(path(p), 3.2, '#040505', code(0, 0.3)); };
  each((x) => { x.save(); x.beginPath(); x.rect(0, Y(LOW + TALL), X(end) + 3, Y(LOW) - Y(LOW + TALL)); x.clip(); });
  const top = (f: number) => deck(s, f, s.W), black = code(0, 0.25), chrome = code(0, 0.93), cut = s.sill + (s.clad ? 0.13 : 0.055);
  // Sill, and dark cladding round the wheels of the higher cars
  fill(rect(-0.1, 0, end + 0.1, cut, 0), '#141517', black);
  for (const a of s.axles) {
    if (s.clad) line((x) => x.ellipse(side(a), Y(s.r), (R + 0.025) * px, (R + 0.025) * py, 0, Math.PI, 2 * Math.PI), 0.085 * px, '#17181a', black);
    else line((x) => x.ellipse(side(a), Y(s.r), (R + 0.004) * px, (R + 0.004) * py, 0, Math.PI, 2 * Math.PI), 6, '#000', code(0.72, 0.9));
  }
  const within = (p: [number, number][], back: boolean, go: () => void) => { each((x) => { x.save(); x.beginPath(); poly(p, back)(x); x.clip(); }); go(); each((x) => x.restore()); };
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
  if (s.slides) { gap([[side(d1 - 0.1), Y(top(d1) - 0.1)], [side(-s.B + 0.12), Y(top(d1) - 0.1)]]); line(path([[side(d1 - 0.1), Y(top(d1) - 0.107)], [side(-s.B + 0.12), Y(top(d1) - 0.107)]]), 3, '#0a0b0c', black); }
  if (s.posh) line(path([[side(s.axles[0] - R - 0.05), Y(cut + 0.1)], [side(s.axles[1] + R + 0.05), Y(cut + 0.1)]]), 5, '#aeb5b9', chrome);
  // The flap over the filler or the charging socket
  { const u = side(s.goods ? -1.95 : s.axles[1] - 0.12) , y = s.sill + (top(0) - s.sill) * (s.goods ? 0.62 : 0.86); gap([[u, Y(y)], [u + 0.15 * px, Y(y)], [u + 0.15 * px, Y(y - 0.13)], [u, Y(y - 0.13)], [u, Y(y)]]); }
  // Front: grille with bars, a wide intake below it, and vents under the lamps
  const [half, g0, g1] = s.grille, low = s.sill + 0.05;
  if (half) {
    const mouth: [number, number][] = [[-half + 0.05, g0], [-half - 0.02, (g0 + g1) / 2], [-half + 0.03, g1], [half - 0.03, g1], [half + 0.02, (g0 + g1) / 2], [half - 0.05, g0]];
    fill(poly(mouth), '#07080a', code(0, 0.45));
    within(mouth, false, () => {
      if (!s.posh) for (let i = 1; i <= s.lines; i++) line(path([[-9, Y(g0 + ((g1 - g0) * i) / (s.lines + 1))], [X(half + 0.1), Y(g0 + ((g1 - g0) * i) / (s.lines + 1))]]), 3, '#2c3135', code(0, 0.85));
      if (s.posh) for (let u = 0.03; u < half; u += 0.06) line(path([[X(u), Y(g0)], [X(u), Y(g1)]]), 5, '#aeb6ba', chrome);
      else if (s.lines > 3) for (let u = 0.055; u < half; u += 0.055) line(path([[X(u), Y(g0)], [X(u), Y(g1)]]), 1.6, '#1d2124', code(0, 0.7));
    });
    line(poly(mouth), s.posh ? 8 : 3.4, '#aeb6ba', chrome);
  }
  const high = Math.min(half ? g0 - 0.05 : 0.45, s.sill + 0.2);
  if (high > low + 0.05) {
    fill(poly([[-0.66, low], [-0.6, high], [0.6, high], [0.66, low]]), '#0a0b0c', black);
    for (const k of [0.33, 0.66]) line(path([[-9, Y(low + (high - low) * k)], [X(0.58), Y(low + (high - low) * k)]]), 2, '#2a2f33', code(0, 0.6));
  }
  // Vents at the corners with a fog lamp, as a dark hook
  if (!s.goods) { const v = Math.min(...s.lamp.map(([, y]) => y)) - 0.09; fill(poly([[0.92, low + 0.06], [0.9, low + 0.12], [1.08, v - 0.05], [1.13, v - 0.07], [1.1, low + 0.08]]), '#0c0d0f', black); fill(rect(0.92, low + 0.075, 1.0, low + 0.105, 0.01), '#cfd6da', code(0, 1, 0.25)); }
  if (s.clad || s.goods) fill(rect(-0.1, 0, 1.1, low + 0.03, 0), '#141517', black);
  // Head lamps: a dark housing with small square lenses under a bright line
  const L = s.lamp, l0 = L[0][0], l1 = lampEnd[0], edges = (u: number) => { let lo = 9, hi = 0; for (let i = 0; i < L.length; i++) { const [a, y] = L[i], [b, z] = L[(i + 1) % L.length]; if (a !== b && (a - u) * (b - u) <= 0) { const q = y + ((z - y) * (u - a)) / (b - a); lo = Math.min(lo, q); hi = Math.max(hi, q); } } return [lo, hi]; };
  fill(poly(L), '#12161a', code(0, 1, 0.05));
  within(L, false, () => {
    const list = Array.from({ length: 9 }, (_, i) => l0 + ((l1 - l0) * (i + 0.5)) / 9).map((u) => [u, ...edges(u)]).filter(([, lo, hi]) => hi > lo);
    for (const k of [1, 3, 5]) { const q = list[k]; if (!q) continue; const [u, lo, hi] = q, r = Math.min(0.034, (hi - lo) * 0.3), m = lo + (hi - lo) * 0.42; if (r < 0.012) continue; fill(rect(u - r * 1.35, m - r, u + r * 1.35, m + r, r * 0.5), '#7f8b93', code(0, 1, 0.9)); fill(rect(u - r * 0.85, m - r * 0.6, u + r * 0.85, m + r * 0.6, r * 0.4), '#e9f0f4', code(0, 1, 1)); }
    line(path(list.map(([u, , hi]) => [X(u), Y(hi)])), Math.min(9, 0.03 * px), '#eef4f7', code(0, 1, 0.8));
    if (s.goods) fill(rect(l1 - 0.16, 0, l1 + 0.1, 2, 0), '#c4762c', code(0, 1, 0.1));
  });
  line(poly(L), 2.4, '#0a0b0c', black);
  // Back: number plate recess under a bright strip, lamps, boot gap, reflectors
  const at = s.rear.map(([, y]) => y), r0 = Math.min(...at), r1 = Math.max(...at), E = (u: number) => X(end - u), bumper = s.sill + (top(-s.B) - s.sill) * (s.goods ? 0.28 : 0.44), wide = s.goods ? 0.7 : 0.72;
  gap([[E(-0.1), Y(bumper)], [E(wide), Y(bumper + 0.005)], [E(wide + 0.06), Y(bumper + 0.05)], [E(wide + 0.08), Y(top(-s.B) + 0.05)]]);
  fill(rect(end - 0.34, bumper + 0.035, end + 0.1, bumper + 0.205), '#000', code(0.4, 0.85));
  if (!s.goods) line(path([[E(0.38), Y(bumper + 0.22)], [E(-0.1), Y(bumper + 0.22)]]), 5, '#b9c0c4', chrome);
  fill(poly([[-0.62, 0.1], [-0.7, s.sill + 0.15], [0.7, s.sill + 0.15], [0.62, 0.1]], true), '#111214', black);
  fill(rect(end - 0.92, s.sill + 0.17, end - 0.74, s.sill + 0.2, 0.01), '#8f1512', code(0, 0.95, 0.25));
  // A black strip joins the lamps
  if (!s.goods && s.rear[0][0] > 0.2) fill(rect(end - s.rear[0][0] - 0.02, s.rear[1][1] - 0.045, end + 0.1, s.rear[1][1] - 0.005, 0), '#0a0b0c', code(0, 0.95));
  fill(poly(s.rear, true), '#4d0709', code(0, 1, 0.25));
  within(s.rear, true, () => {
    if (s.goods) { fill(rect(0, 0.88, size, 2, 0), '#9c1614', code(0, 1, 0.8)); fill(rect(0, 0.79, size, 0.88, 0), '#c4762c', code(0, 1, 0)); fill(rect(0, 0, size, 0.79, 0), '#d5dadc', code(0, 1, 0)); }
    else {
      const inner = s.rear[0][0]; // the white lamp for driving backwards sits at the inner end
      if (inner > 0) fill(rect(end - inner - 0.17, (r0 + r1) / 2 - 0.02, end - inner - 0.05, (r0 + r1) / 2 + 0.014, 0.01), '#b9c0c3', code(0, 1, 0.03));
      line(poly(s.rear, true), 0.05 * px, '#b5191a', code(0, 1, 1));
    }
    for (let u = 0.02; u < 1.4; u += 0.035) line(path([[E(u), Y(r0)], [E(u), Y(r1)]]), 1, '#3a0506', code(0, 1, 0.3));
  });
  line(poly(s.rear, true), 6, '#0a0b0c', code(0, 0.9));
  each((x) => x.restore());
  // The cabin: black frames round clear windows
  const { foot: a } = s, posting = posts(a.f, a.b, a.w, a.cf, a.cb, [], 0.35, [9, 7]), fin = posting[posting.length - 1].u, start = posting[9], Yc = (t: number) => (o.row + 1 - cabinUp(t)) * HIGH, along2 = (f: number) => X(start.u + start.f - f);
  const pane = (x0: number, x1: number, t0: number, t1: number, r: number, frame: number) => {
    const go = (x: CanvasRenderingContext2D, o: number, q: number) => { x.beginPath(); x.roundRect(x0 - o, Yc(t1) - o, x1 - x0 + 2 * o, Yc(t0) - Yc(t1) + 2 * o, q + o); };
    for (const [x, c1] of [[A, '#0b0c0d'], [D, code(0, 0.45)]] as const) { go(x, frame, r); x.fillStyle = c1; x.fill(); }
    go(A, 1, r); A.fillStyle = '#10161a'; A.fill(); go(D, 0, r); D.globalCompositeOperation = 'destination-out'; D.fill(); D.globalCompositeOperation = 'source-over';
  };
  if (s.slides) for (const [f, b] of [[s.doors[0], 0.02], [s.doors[1], 0], [s.doors[2], 0.02]]) gap([[along2(f), Yc(-0.05)], [along2(f - b), Yc(0.93)]]);
  if (s.goods) {
    // Pressed panels where a minibus has windows
    for (const [p, q] of [[0.6, -0.42], [-0.62, -2.12]]) for (const [w, k] of [[8, 0.8], [2.5, 0.6]] as const) line((x) => x.roundRect(along2(p), Yc(0.8), along2(q) - along2(p), Yc(0.08) - Yc(0.8), 18), w, '#000', code(k, 0.95));
    gap([[along2(s.doors[1]), Yc(0.93)], [along2(s.doors[2]), Yc(0.93)]]);
  }
  const last = s.panes.length - 1, x0 = along2(s.panes[0][0]), x1 = along2(s.panes[last][1]);
  fill((x) => x.roundRect(x0 - 5, Yc(0.93), x1 - x0 + 10, Yc(-0.03) - Yc(0.93), 12), '#0b0c0d', code(0, 0.6));
  if (s.posh) line((x) => x.roundRect(x0 - 5, Yc(0.93), x1 - x0 + 10, Yc(0) - Yc(0.93), 12), 5, '#aeb5b9', chrome);
  else if (!s.glazed && !s.goods) line(path([[x0 - 4, Yc(0.0)], [x1 + 4, Yc(0.0)]]), 4, '#aeb5b9', chrome);
  s.panes.forEach(([p, q], i) => pane(along2(p) + (i ? 2 : 3), along2(q) - (i === last ? 6 : 2), 0.05, 0.87, i === last ? 14 : 7, 0));
  pane(-40, X(start.u * 0.8), 0.05, 0.93, 12, 7);
  pane(X(fin - (fin - posting[posting.length - 8].u) * (s.goods ? 0.9 : 0.8)), size, 0.09, 0.88, 12, 7);
}
function drawDecal(name: keyof typeof DECALS, o: Strip, pens: Pens) {
  const { fill, A, D } = pens, [, low, high] = DECALS[name], X0 = (o.decal[0] / o.long) * SIZE, X1 = (o.decal[1] / o.long) * SIZE, Y0 = (o.row + 1 - wallUp(high)) * HIGH, Y1 = (o.row + 1 - wallUp(low)) * HIGH, w = X1 - X0, h = Y1 - Y0;
  const block = (x: number, y: number, a: number, b: number, colour: string, k: string) => fill((c) => c.rect(X0 + x, Y0 + y, a, b), colour, k);
  const text = (words: string, colour: string, high = 0.86) => { for (const [x, c] of [[A, colour], [D, code(0, 0.8)]] as const) { x.font = `800 ${h * high}px "Helvetica Neue", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = c; x.fillText(words, X0 + w / 2, Y0 + h * 0.54, w * 0.94); } };
  if (name === 'taxi') { block(-4, -4, w + 8, h + 8, '#06080a', code(0, 0.9)); text('TAXI', '#35d06a', 1.1); }
  else if (name === 'door') text('TAXI', '#f2f4f4', 1.1);
  else if (name === 'police') text('POLICE', '#1b2f7d');
  else if (name === 'policeDark') { block(-4, -4, w + 8, h + 8, '#1b2f7d', code(0, 0.9)); text('POLICE', '#f4f5f5'); }
  else if (name === 'ambulance') text('AMBULANCE', '#b01b1f', 1);
  else for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) block((i * w) / 4, (j * h) / 2, w / 4 + 0.5, h / 2 + 0.5, (i + j) % 2 ? '#c3d62c' : '#b81d20', code(0, 0.8));
}
const canvas = (w: number, h: number, kx: number, ky = kx) => { const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = w * kx; c.height = h * ky; x.scale(kx, ky); return x; };
const texture = (c: HTMLCanvasElement, colour: boolean) => { const t = new THREE.CanvasTexture(c); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.premultiplyAlpha = false; return t; };

/** Draws the skins of all vehicles in traffic. Clear parts are windows. */
export function skins() {
  // The buses have the upper part of the sheet
  const A = canvas(SIZE, BUS_SHEET + SHEET, 1), D = canvas(SIZE, BUS_SHEET + SHEET, 0.5);
  busSkins(A, D);
  for (const x of [A, D]) x.translate(0, BUS_SHEET);
  const pens = drawing(A, D, SHEET);
  ORDER.forEach((name, row) => drawCar(CARS[name], shared(row), pens));
  for (const name of Object.keys(DECALS) as (keyof typeof DECALS)[]) drawDecal(name, shared(DECALS[name][0]), pens);
  truckSkins(A, D, pens.fill, code);
  return { uSkin: texture(A.canvas, true), uCode: texture(D.canvas, false) };
}
/** Draws one car alone, `sharp` times finer than those in traffic. */
export function skin(s: Spec, sharp = 2) {
  const A = canvas(SIZE, HIGH, sharp, (sharp * 4) / 3), D = canvas(SIZE, HIGH, sharp / 2, (sharp * 2) / 3), pens = drawing(A, D, HIGH);
  drawCar(s, ALONE, pens); drawDecal('taxi', ALONE, pens); drawDecal('door', ALONE, pens);
  // Rolled up to where ALONE looks for it
  const [uSkin, uCode] = [A, D].map(({ canvas: c }, i) => {
    const r = document.createElement('canvas'), x = r.getContext('2d')!, down = c.height * (1 - SHARE);
    r.width = c.width; r.height = c.height; x.drawImage(c, 0, down); x.drawImage(c, 0, down - c.height);
    const t = texture(r, i === 0); t.wrapT = THREE.RepeatWrapping;
    return t;
  });
  return { uSkin, uCode };
}
export const isCar = (name: string): name is Car => name in CARS;

