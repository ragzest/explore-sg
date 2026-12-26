import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patch } from '../engine/materials';
import { CELL, PLAIN } from '../city/sheet';
import type { Uv } from '../city/build';
import type { BusStop } from '../data/bus';

/**
 * What stands at a bus stop. The road is towards -x, buses drive towards +z, and the middle of the roof is at the origin.
 * LTA keeps 1.8 m free between bollards and seats, and makes the panels behind the seats keep the rain out. The other
 * measures and the colours are estimates.
 */
/** Metres of roof along the kerb, by size. Must match pipeline/shelters.py. */
export const LONG = [0, 4.4, 7.8, 11.4];
export const DEEP = 2.8, NARROW = 1.9;
/** Top of the paving. */
export const FLOOR = 0.12;
export const SEAT = 1.0;
const APART = 1.5, BOLLARDS = -1.12, APRON = 0.3; // paving in front of the roof
const STEEL = '#50565b', DARK = '#33393c', EDGE = '#454b50', BLUE = '#1c6d94', TILE = '#a5d8ae', RAIL = '#aab1b2';
/** Where the posts and screens behind the seats stand. */
const BACK = 1.28;
/** The board with the name of the road on the roof: its middle from front to back, its height above the underside of the roof, its width and height. */
const NAME = [-0.22, 0.32, 2.2, 0.31] as const;

/** Where the seats are along the kerb. One bench for each length of roof that is left beside the panels. */
export const seats = (size: number) => (size === 1 ? [-0.6] : size === 2 ? [-1.95, 0.75] : [-3.9, -1.2, 1.5]);
/** The gap between two bollards that is nearest to a place along the kerb. */
export const gap = (z: number, size: number) => { const n = Math.floor(LONG[size] / 2 / APART); return THREE.MathUtils.clamp(Math.round(z / APART), -n, n) * APART; };
/**
 * Where the pole with the numbers of the services stands: past the end of the roof that buses reach last. `post` is 1 where a
 * covered walkway leaves room at the other end only, and 2 where there is one at both ends, so that the pole has to be low.
 */
export const pole = (size: number, post = 0) => (size > 0 ? { x: -1.1, z: (LONG[size] / 2 + 0.45) * (post === 1 ? -1 : 1), tall: post < 2 ? 1 : size === 3 ? 0.92 : 0.75 } : { x: 0, z: 0, tall: 1 });

type Look = { uv?: Uv; glow?: number; /** How much of the light glass stops: 1 for everything else. */ solid?: number };
class Kit {
  private parts: THREE.BufferGeometry[] = []; private glass: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, colour: string, { uv = PLAIN, glow = 0, solid = 1 }: Look = {}) {
    if (g.index) g = g.toNonIndexed();
    const c = new THREE.Color(colour), n = g.getAttribute('position').count, col = new Float32Array(n * 4), t = g.getAttribute('uv');
    for (let i = 0; i < n; i++) { c.toArray(col, i * 4); col[i * 4 + 3] = solid; t.setXY(i, uv[0] + (uv[2] - uv[0]) * t.getX(i), uv[1] + (uv[3] - uv[1]) * t.getY(i)); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n).fill(glow), 1));
    (solid < 1 ? this.glass : this.parts).push(g);
    return this;
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, colour: string, look?: Look) { return this.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour, look); }
  tube(r: number, h: number, x: number, y: number, z: number, colour: string, look?: Look, sides = 10) { return this.add(new THREE.CylinderGeometry(r, r, h, sides).translate(x, y, z), colour, look); }
  /** A picture that faces the way `turn` points: 0 towards +z, -π/2 towards the road. */
  picture(w: number, h: number, x: number, y: number, z: number, turn: number, uv: Uv, glow: number) { return this.add(new THREE.PlaneGeometry(w, h).rotateY(turn).translate(x, y, z), '#ffffff', { uv, glow }); }
  /** Glass comes last, so that it does not hide the rest. */
  done() { return mergeGeometries([...this.parts, ...this.glass]); }
}

/** Height of the underside of the roof. It rises towards the road. */
const RISE = 0.12, TILT = Math.atan(RISE), under = (x: number) => 2.72 - x * RISE;

/** The usual roof: a straight slab of metal sheets in a dark frame, on beams that get thinner towards the road. The board with the name of the road stands on the end that buses reach first. */
function roof(k: Kit, long: number, beams: number[]) {
  const slab = (w: number, h: number, d: number, x: number, up: number, z: number, colour: string, look?: Look) => k.add(new THREE.BoxGeometry(w, h, d).rotateZ(-TILT).translate(x, under(x) + up, z), colour, look);
  slab(DEEP - 0.08, 0.03, long, 0, 0.02, 0, '#e6e4da', { glow: 0.42 }); slab(DEEP - 0.02, 0.05, long, 0, 0.12, 0, '#a7b0b9');
  for (const s of [-1, 1]) { slab(0.07, 0.17, long + 0.08, s * DEEP / 2, 0.06, 0, EDGE); slab(DEEP + 0.07, 0.17, 0.07, 0, 0.06, s * long / 2, EDGE); }
  for (let z = -long / 2 + 1.1; z < long / 2 - 0.5; z += 1.1) slab(DEEP - 0.1, 0.03, 0.035, 0, 0.15, z, '#8b949d');
  beams.forEach((z, i) => {
    const g = new THREE.BoxGeometry(2.62, 1, 0.07, 2).translate(0.05, 0, z), p = g.getAttribute('position');
    for (let j = 0; j < p.count; j++) { const x = p.getX(j); p.setY(j, under(x) - (p.getY(j) > 0 ? 0 : THREE.MathUtils.mapLinear(x, -1.26, 1.36, 0.07, 0.36))); }
    g.computeVertexNormals();
    k.add(g, EDGE);
    const next = beams[i + 1];
    if (next === undefined) return;
    slab(DEEP - 0.12, 0.07, 0.05, 0, -0.03, (z + next) / 2, EDGE); slab(1.15, 0.05, 0.07, -0.25, -0.13, z + 0.08, '#ffffff', { glow: 1.1 });
  });
  const [x, up, w, h] = NAME;
  slab(w + 0.1, h + 0.06, 0.06, x, up, -long / 2, '#1c4552');
}

/** The roof of the older kind: arched ribs of steel with sheets of plastic between them. */
function arch(k: Kit, long: number) {
  const N = 7, top: number[] = [], low: number[] = [], h = DEEP / 2;
  for (let i = 0; i <= N; i++) { const x = -h + (DEEP * i) / N, y = 2.95 - (x + 0.1) ** 2 * 0.24; top.push(x, y + 0.11); low.push(x, y); }
  const sheet = (line: number[], up: boolean, colour: string, look: Look) => {
    const p: number[] = [], uv: number[] = [];
    for (let i = 0; i < N; i++) {
      const [x0, y0, x1, y1] = line.slice(i * 2, i * 2 + 4), a = [x0, y0, -long / 2], b = [x1, y1, -long / 2], c = [x1, y1, long / 2], d = [x0, y0, long / 2];
      p.push(...(up ? [...a, ...c, ...b, ...a, ...d, ...c] : [...a, ...b, ...c, ...a, ...c, ...d]));
      uv.push(...(up ? [0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1] : [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    k.add(g, colour, look);
  };
  sheet(top, true, '#4aa39f', {}); sheet(low, false, '#a9d6d2', { glow: 0.25 });
  for (let z = -long / 2; z <= long / 2 + 0.01; z += long / Math.round(long / 1.3)) for (let i = 0; i < N; i++) {
    const [x0, y0, x1, y1] = low.slice(i * 2, i * 2 + 4);
    k.add(new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0) + 0.02, 0.2, 0.06).rotateZ(Math.atan2(y1 - y0, x1 - x0)).translate((x0 + x1) / 2, (y0 + y1) / 2 + 0.045, z), '#58777a');
  }
  for (const x of [-h, h]) k.box(0.06, 0.1, long + 0.06, x, 2.95 - (x + 0.1) ** 2 * 0.24 + 0.04, 0, '#58777a');
}

/** A covered stop. `old` ones, as in many HDB estates, have an arched turquoise roof on posts with yellow feet. The others follow the user's photos of Buangkok Drive: a straight roof on posts behind the seats, frosted rain screens, dark paving with a yellow edge, and bollards. Long ones have a lit panel. */
export function shelter(size: number, old = false) {
  const k = new Kit(), L = LONG[size], end = L / 2, bays = old ? size : size * 2, front = -DEEP / 2 - APRON;
  k.box(DEEP + APRON, FLOOR, L + 1.4, -APRON / 2, FLOOR / 2, 0, old ? '#b9b5ab' : '#6a6c6c', { glow: 0.3 });
  // Slabs, a little apart
  if (old) for (let z = -end - 0.7 + 1.2; z < end + 0.6; z += 1.2) k.box(DEEP + APRON - 0.02, 0.004, 0.018, -APRON / 2, FLOOR + 0.002, z, '#8d897f');
  else k.box(0.2, 0.008, L + 1.4, front + 0.1, FLOOR + 0.004, 0, '#dba632');
  const span = (L - 0.7) / bays, posts = Array.from({ length: bays + 1 }, (_, i) => -end + 0.35 + i * span);
  if (old) arch(k, L); else roof(k, L, posts);
  for (const z of posts) k.box(0.13, 2.42, 0.12, BACK, FLOOR + 1.21, z, STEEL);
  for (let i = 0; i < bays; i++) {
    // Rain screens of frosted glass in a frame
    const z = posts[i] + span / 2, w = span - 0.12;
    k.box(0.02, 1.86, w, BACK, FLOOR + 1.07, z, old ? '#93a7a8' : '#b9c8c2', { solid: old ? 0.38 : 0.72 });
    for (const y of [0.13, 2.01]) k.box(0.05, 0.05, w, BACK, FLOOR + y, z, STEEL);
    k.box(0.05, 1.86, 0.04, BACK, FLOOR + 1.07, z, STEEL);
    if (old) k.box(0.12, 0.05, Math.min(1.5, w), -0.15, 2.85, z, '#ffffff', { glow: 1.1 });
  }
  for (const z of seats(size)) {
    // Steel seats with arm rests, so that three people sit side by side
    k.box(0.36, 0.05, 1.86, SEAT, FLOOR + 0.43, z, '#a3a7a9', { glow: 0.12 });
    for (const d of [-0.93, -0.31, 0.31, 0.93]) { k.box(0.28, 0.025, 0.025, SEAT, FLOOR + 0.66, z + d, RAIL); for (const e of [-0.13, 0.13]) k.box(0.025, 0.22, 0.025, SEAT + e, FLOOR + 0.55, z + d, RAIL); }
    for (const d of [-0.62, 0.62]) k.tube(0.055, 0.42, SEAT, FLOOR + 0.21, z + d, '#7f8486', {}, 8);
  }
  // Street map, and notices where there is room, over the rain screen
  const board = (z: number, uv: Uv) => k.box(0.05, 1.12, 1.3, 1.17, FLOOR + 1.42, z, DARK).picture(1.2, 1.02, 1.14, FLOOR + 1.42, z, -Math.PI / 2, uv, 0.5);
  board(size === 1 ? 1.15 : size === 2 ? 2.55 : 3.4, CELL.map);
  if (size > 1) board(seats(size)[0], CELL.notices);
  // A lit panel across the end that buses reach first. Flowers, because real advertisements are not ours to copy
  if (size > 2 || (old && size > 1)) {
    const z = -end + 0.32;
    k.box(1.24, 1.9, 0.16, 0.38, FLOOR + 1.12, z, DARK).box(1.3, 0.1, 0.24, 0.38, FLOOR + 0.12, z, DARK);
    const [l, b, r, t] = CELL.blooms;
    for (const o of [-1, 1]) k.picture(1.12, 1.72, 0.38, FLOOR + 1.14, z + o * 0.085, o > 0 ? 0 : Math.PI, [l, b, l + (r - l) * 0.33, t], 0.95);
  }
  const bin = end + 0.35;
  k.tube(0.21, 0.82, 0.9, FLOOR + 0.41, -bin, '#3e6b4b').tube(0.225, 0.06, 0.9, FLOOR + 0.85, -bin, '#22282a').box(0.3, 0.12, 0.02, 0.9, FLOOR + 0.68, -bin + 0.215, '#15191b');
  let nth = 0;
  for (let z = -Math.floor(end / APART) * APART - APART / 2; z < end + 0.6; z += APART, nth++) if (Math.abs(z) < end + 0.6) {
    if (old) {
      // Every other one carries the roof
      k.add(new THREE.CylinderGeometry(0.1, 0.16, 0.62, 10).translate(BOLLARDS, FLOOR + 0.31, z), '#e5b02c').tube(0.07, nth % 2 ? 2.45 : 0.28, BOLLARDS, FLOOR + (nth % 2 ? 1.5 : 0.75), z, nth % 2 ? '#8f989a' : '#e5b02c');
      continue;
    }
    k.tube(0.085, 0.92, BOLLARDS, FLOOR + 0.46, z, '#52585b').tube(0.09, 0.26, BOLLARDS, FLOOR + 0.76, z, '#f09a26', { glow: 0.35 });
    k.add(new THREE.SphereGeometry(0.085, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2).translate(BOLLARDS, FLOOR + 0.92, z), '#95958f');
    // The black arrows on the band point at the road, for drivers
    for (const e of [-1, 1]) for (const s of [-1, 1]) k.add(new THREE.BoxGeometry(0.14, 0.055, 0.02).rotateZ(s * 0.85).translate(BOLLARDS - 0.005, FLOOR + 0.76 + s * 0.052, z + e * 0.083), '#17191a');
  }
  // Studs to feel with the feet where the front door opens
  if (old) k.box(0.3, 0.012, 1.2, -DEEP / 2 - 0.05, FLOOR + 0.006, 0, '#d9ab2c');
  return k.done();
}

/** Metres from the ground to the middle of the name board of an interchange. */
const FASCIA = 3.36;
/** Where buses start at an open interchange: a high flat roof on posts with a name board, and steel rails with a gap at each door in place of bollards. */
export function platform(size: number) {
  const k = new Kit(), L = LONG[size], end = L / 2, h = DEEP / 2, NAVY = '#15303c';
  k.box(DEEP + APRON, FLOOR, L + 1.4, -APRON / 2, FLOOR / 2, 0, '#aaa79f', { glow: 0.3 });
  for (let z = -end - 0.7 + 0.6; z < end + 0.6; z += 0.6) k.box(DEEP + APRON - 0.5, 0.004, 0.012, 0.1, FLOOR + 0.002, z, '#85827a');
  // A yellow edge, and studs for the blind along it
  k.box(0.12, 0.012, L + 1.4, -h - APRON + 0.06, FLOOR + 0.006, 0, '#d9ab2c').box(0.28, 0.012, L + 1.4, -h - 0.06, FLOOR + 0.006, 0, '#c79a35');
  k.box(DEEP, 0.05, L, 0, FASCIA - 0.17, 0, '#eceeea', { glow: 0.42 }).box(DEEP - 0.1, 0.12, L - 0.1, 0, FASCIA + 0.2, 0, '#9aa0a1');
  for (const s of [-1, 1]) k.box(0.08, 0.46, L + 0.08, s * h, FASCIA, 0, NAVY).box(DEEP, 0.46, 0.08, 0, FASCIA, s * end, NAVY);
  for (let z = -end + 1.2; z < end - 0.6; z += 1.2) k.box(DEEP - 0.2, 0.012, 0.03, 0, FASCIA - 0.2, z, '#b9bfbc', { glow: 0.2 });
  for (let i = 0; i < size; i++) k.box(0.16, 0.05, 1.5, -0.3, FASCIA - 0.22, -end + (L / size) * (i + 0.5), '#ffffff', { glow: 1.1 });
  const span = (L - 0.7) / size, tall = FASCIA - 0.2 - FLOOR;
  for (let i = 0; i <= size; i++) k.tube(0.09, tall, 1.2, FLOOR + tall / 2, -end + 0.35 + i * span, '#d6d8d3', {}, 12);
  for (let i = 0; i < size; i++) {
    const z = -end + 0.35 + (i + 0.5) * span, w = span - 0.22;
    k.box(0.02, 1.7, w, 1.24, FLOOR + 1.1, z, '#93a7a8', { solid: 0.38 });
    for (const y of [0.24, 1.96]) k.box(0.06, 0.06, w, 1.24, FLOOR + y, z, STEEL);
  }
  for (const z of seats(size)) {
    k.box(0.38, 0.05, 1.86, SEAT, FLOOR + 0.43, z, '#3b7f86', { glow: 0.12 });
    for (const d of [-0.62, 0.62]) k.box(0.1, 0.42, 0.06, SEAT, FLOOR + 0.21, z + d, DARK);
  }
  const board = (z: number, uv: Uv) => k.box(0.05, 1.12, 1.3, 1.17, FLOOR + 1.42, z, DARK).picture(1.2, 1.02, 1.14, FLOOR + 1.42, z, -Math.PI / 2, uv, 0.5);
  board(size === 2 ? 2.55 : 3.4, CELL.map); board(seats(size)[0], CELL.notices);
  k.tube(0.21, 0.82, 0.9, FLOOR + 0.41, -end - 0.35, '#3e6b4b').tube(0.225, 0.06, 0.9, FLOOR + 0.85, -end - 0.35, '#22282a');
  // Hoops of steel tube. People walk between them, see gap()
  let nth = 0;
  for (let z = -Math.floor(end / APART) * APART - APART / 2; z < end + 0.6; z += APART, nth++) if (Math.abs(z) < end + 0.1) {
    for (const s of [-1, 1]) k.tube(0.025, 0.98, BOLLARDS, FLOOR + 0.49, z + s * 0.36, RAIL, { glow: 0.1 }, 8);
    for (const y of [0.35, 0.66, 0.98]) k.add(new THREE.CylinderGeometry(0.025, 0.025, 0.74, 8).rotateX(Math.PI / 2).translate(BOLLARDS, FLOOR + y, z), RAIL, { glow: 0.1 });
    if (nth % 3 === 1) k.tube(0.09, tall, BOLLARDS, FLOOR + tall / 2, z, '#d6d8d3', {}, 12).tube(0.094, 0.3, BOLLARDS, FLOOR + 1.4, z, '#d9ab2c', {}, 12);
  }
  return k.done();
}
/** The full name on the board of an interchange or a bus terminal, or nothing for any other stop. LTA shortens the names. */
const WORDS: Record<string, string> = { Bt: 'Bukit', Int: 'Bus Interchange', Ter: 'Bus Terminal', Nth: 'North', Sth: 'South', Ctrl: 'Central', Pk: 'Park', Pl: 'Place', Temp: 'Temporary', Upp: 'Upper', Lor: 'Lorong', Stn: 'Station', Jln: 'Jalan' };
export const fullName = (name: string) => (/ (Int|Ter)$/.test(name) && !/^(Opp|Bef|Aft) | (Ferry|Cargo|Marine) /.test(name) ? name.replace(' Bus Ter', ' Ter').split(' ').map((w) => WORDS[w] ?? w).join(' ') : '');

/** Far away: the slab, the roof and what is behind it, one metre long, stretched to size. */
export function distant() {
  const k = new Kit(), h = DEEP / 2;
  k.box(DEEP, FLOOR, 1.1, 0, FLOOR / 2, 0, '#6a6c6c').add(new THREE.BoxGeometry(DEEP, 0.13, 1).rotateZ(-TILT).translate(0, 2.78, 0), '#a7b0b9', { glow: 0.2 }).box(0.07, 0.17, 1, -h, under(-h) + 0.05, 0, EDGE);
  k.box(0.02, 1.86, 0.93, BACK, FLOOR + 1.07, 0, '#b9c8c2', { solid: 0.72 }).box(0.38, 0.08, 0.7, SEAT, FLOOR + 0.42, 0, STEEL);
  for (const z of [-0.45, 0, 0.45]) k.box(0.12, 2.5, 0.016, BACK, FLOOR + 1.25, z, STEEL);
  return k.done();
}

/** Metres of the plates on the pole and on the slab: middle across from its foot, middle above the ground, width and height. */
const PLATE = { icon: [0, 3.17, 0.42, 0.42], flag: [0.36, 2.88, 0.58, 0.25], times: [0, 1.42, 0.34, 0.84] } as const;
/** Metres of one row of services below the flag. */
const ROW = 0.115;
/** How the services stand on their tiles. */
const grid = (n: number) => { const cols = n > 24 ? 5 : n > 15 ? 4 : 3; return { cols, rows: Math.max(2, Math.ceil(n / cols)) }; };
/** Busy stops have a slab with the same things below each other. */
const SLAB = { icon: [0.08, 2.5, 0.42, 0.42], flag: [0.08, 2.16, 0.5, 0.21], times: [0.08, 0.98, 0.4, 0.86] } as const;
export function slab() {
  const k = new Kit(), [x] = SLAB.icon, [, ty, tw, th] = SLAB.times;
  for (const s of [-1, 1]) k.box(0.06, 2.78, 0.13, x + s * 0.31, 1.39, 0, STEEL);
  return k.box(0.56, 1.32, 0.1, x, 2.1, 0, BLUE).box(0.56, 1.02, 0.1, x, ty, 0, STEEL).box(tw, th, 0.106, x, ty, 0, '#e9ebe2', { glow: 0.5 }).box(0.74, 0.05, 0.15, x, 2.79, 0, DARK).box(0.8, 0.03, 0.24, x, FLOOR + 0.015, 0, DARK).done();
}
/** The pole: a blue plate with a bus on top, a flag with the number, name and services of the stop, and the times lower down. */
export function mast() {
  const k = new Kit().tube(0.045, 3.0, 0, 1.5, 0, STEEL, {}, 8).tube(0.11, 0.04, 0, FLOOR + 0.02, 0, DARK, {}, 8), [ix, iy, iw, ih] = PLATE.icon, [fx, fy, fw, fh] = PLATE.flag, [tx, ty, tw, th] = PLATE.times;
  k.box(iw, ih, 0.03, ix, iy, 0, BLUE).box(fw, fh, 0.03, fx, fy, 0, BLUE).box(fw, ROW * 2, 0.03, fx, fy - fh / 2 - ROW, 0, TILE);
  return k.box(tw + 0.08, th + 0.08, 0.1, tx, ty, 0, STEEL).done();
}

/** One material for all of it. `map` is the picture sheet that street furniture uses. */
export const paint = (map: THREE.Texture | null) => patch(new THREE.MeshLambertMaterial({ vertexColors: true, map, transparent: true }), 'shelter', {
  vertPars: 'attribute float aGlow; varying float vGlow, vDown;', vert: 'vGlow = aGlow; vDown = max(0., -normal.y);',
  fragPars: 'varying float vGlow, vDown; uniform float uNight;', fragEnd: 'outgoingLight += diffuseColor.rgb * (vGlow * uNight + vDown * .22 * (1. - uNight));',
});

const W = 512, COLS = 4;
/**
 * Names and services of the stops near by, on one picture and in one mesh: the plates on the pole, read from both ways along
 * the pavement, so that people see it from under the roof as well.
 */
export class Boards {
  readonly mesh: THREE.Mesh;
  private x: CanvasRenderingContext2D; private map: THREE.CanvasTexture;
  private slots: (number | undefined)[];
  private p = new THREE.BufferAttribute(new Float32Array(0), 3); private uv = new THREE.BufferAttribute(new Float32Array(0), 2);

  constructor(readonly most: number) {
    const c = document.createElement('canvas'), n = most * 12 * 6;
    c.width = W * COLS; c.height = W * Math.ceil(most / COLS);
    this.x = c.getContext('2d')!;
    this.map = new THREE.CanvasTexture(c); this.map.colorSpace = THREE.SRGBColorSpace; this.map.anisotropy = 4;
    this.slots = Array(most).fill(undefined);
    this.p = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.uv = new THREE.BufferAttribute(new Float32Array(n * 2), 2);
    const g = new THREE.BufferGeometry().setAttribute('position', this.p).setAttribute('uv', this.uv);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.map, color: '#e4e4e0' }));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
  }

  private draw(slot: number, stop: BusStop, services: string[], roof?: string) {
    const { x } = this, l = (slot % COLS) * W, t = Math.floor(slot / COLS) * W, font = (weight: number, size: number) => { x.font = `${weight} ${size}px "Helvetica Neue", Arial, sans-serif`; };
    x.save(); x.translate(l, t);
    // The flag: number and name of the stop, and its services on green tiles
    x.fillStyle = BLUE; x.fillRect(0, 0, 296, 440); x.fillStyle = '#e4e8d6'; x.fillRect(0, 80, 296, 46); x.fillStyle = TILE; x.fillRect(0, 132, 296, 308);
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; font(700, 58); x.fillText(stop.code, 148, 43); x.fillStyle = '#1b2f33'; font(600, 31); x.fillText(stop.name, 148, 105, 280);
    const { cols, rows } = grid(services.length), high = 308 / rows, wide = 296 / cols;
    x.strokeStyle = '#d9f0dc'; x.lineWidth = 3; x.beginPath();
    for (let i = 1; i < cols; i++) { x.moveTo(wide * i, 132); x.lineTo(wide * i, 440); }
    for (let i = 1; i < rows; i++) { x.moveTo(0, 132 + high * i); x.lineTo(296, 132 + high * i); }
    x.stroke(); x.fillStyle = '#14322b';
    // The tiles are as wide as the plate, so digits are drawn as tall as the row will be shown
    const size = Math.min(ROW * 0.78 * (296 / PLATE.flag[2]), wide * 0.5), stretch = high / (ROW * (296 / PLATE.flag[2]));
    font(700, size);
    services.forEach((s, i) => { x.save(); x.translate(wide * ((i % cols) + 0.5), 132 + high * (Math.floor(i / cols) + 0.54)); x.scale(1, stretch); x.fillText(s, 0, 0, wide - 8); x.restore(); });
    // A bus from the front
    const round = (c: string, a: number, b: number, w: number, h: number, r: number) => { x.fillStyle = c; x.beginPath(); x.roundRect(a, b, w, h, r); x.fill(); };
    x.fillStyle = BLUE; x.fillRect(304, 0, 136, 136); round('#fff', 332, 20, 80, 88, 12); round(BLUE, 341, 40, 62, 34, 5); round(BLUE, 350, 27, 44, 7, 3);
    for (const a of [340, 392]) { round('#fff', a - 2, 100, 16, 18, 4); round(BLUE, a, 84, 12, 9, 4); }
    round('#fff', 321, 44, 7, 24, 3); round('#fff', 416, 44, 7, 24, 3);
    // Times of the services, too small to read from where one stands
    x.fillStyle = '#f3f4ec'; x.fillRect(304, 144, 128, 296); x.fillStyle = BLUE; x.fillRect(304, 144, 128, 24);
    services.slice(0, 14).forEach((s, i) => { x.fillStyle = '#23383c'; x.textAlign = 'left'; font(700, 15); x.fillText(s, 310, 182 + i * 18, 36); x.fillStyle = '#87949a'; for (let k = 0; k < 4; k++) x.fillRect(350 + k * 20, 178 + i * 18, 15, 7); });
    const full = fullName(stop.name);
    if (full) { x.fillStyle = '#15303c'; x.fillRect(0, 440, W, 72); x.fillStyle = '#f4f6f2'; x.textAlign = 'center'; font(600, 40); x.fillText(full, W / 2, 478, W - 24); }
    else if (roof !== undefined) {
      // The board on the roof: the road, and the number of the stop on it where it is known
      x.fillStyle = '#1c4552'; x.fillRect(0, 440, W, 72); x.fillStyle = '#eef0ec'; font(600, 50); x.textAlign = 'right'; x.fillText(roof, W - 14, 479);
      x.textAlign = 'left'; x.fillText(stop.road, 14, 479, W - 28 - (roof ? x.measureText(roof).width + 24 : 0));
    }
    x.restore();
    this.map.needsUpdate = true;
  }

  /** Shows these stops, nearest first. Only those that were not shown before are drawn anew. */
  show(near: { stop: BusStop; m: THREE.Matrix4; size: number; post: number; roof?: string }[], serve: (id: number) => string[]) {
    const list = near.slice(0, this.most), v = new THREE.Vector3(), H = W * Math.ceil(this.most / COLS), ids = new Set(list.map((s) => s.stop.id));
    let n = 0;
    for (const { stop, m, size, post, roof } of list) {
      let slot = this.slots.indexOf(stop.id);
      if (slot < 0) { slot = this.slots.findIndex((id) => id === undefined || !ids.has(id)); this.slots[slot] = stop.id; this.draw(slot, stop, serve(stop.id), roof); }
      const l = (slot % COLS) * W, t = Math.floor(slot / COLS) * W, at = pole(size, post);
      // Corner at the bottom left as seen from the front, the way to its right, and the part of the picture
      const face = (x: number, y: number, z: number, dx: number, dz: number, w: number, h: number, px: number, py: number, pw: number, ph: number, rise = 0) => {
        for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
          v.set(x + dx * w * a, y + h * b + rise * a, z + dz * w * a).applyMatrix4(m);
          this.p.setXYZ(n, v.x, v.y, v.z); this.uv.setXY(n++, (l + px + pw * a) / (W * COLS), 1 - (t + py + ph * (1 - b)) / H);
        }
      };
      if (size > 1 && fullName(stop.name)) {
        // The name along the front and at both ends of the roof
        const e = LONG[size] / 2 + 0.045, f = DEEP / 2 + 0.045;
        face(-f, FASCIA - 0.215, -1.53, 0, 1, 3.06, 0.43, 0, 441, W, 70);
        for (const s of [-1, 1]) face(-s * 1.3, FASCIA - 0.183, s * e, s, 0, 2.6, 0.366, 0, 441, W, 70);
      }
      else if (roof !== undefined) {
        const [a, up, w, h] = NAME, r = a + w / 2;
        face(r, under(r) + up - h / 2, -LONG[size] / 2 - 0.032, -1, 0, w, h, 1, 441, W - 2, 70, RISE * w);
      }
      const { x, z, tall } = at;
      const { rows } = grid(serve(stop.id).length), plate = size === 3 ? SLAB : PLATE, [fx, fy, fw, fh] = plate.flag, row = size === 3 ? Math.min(0.1, 0.58 / rows) : ROW, tiles = [fx, fy - fh / 2 - (row * rows) / 2, fw, row * rows] as const, out = size === 3 ? 0.052 : 0.018;
      for (const [[a, b, w, h], o, px, py, pw, ph] of [[plate.icon, out, 304, 0, 136, 136], [plate.flag, out, 0, 0, 296, 132], [tiles, out, 0, 132, 296, 308], [plate.times, 0.056, 304, 144, 128, 296]] as const) {
        face(x + a - w / 2, (b - h / 2) * tall, z + o, 1, 0, w, h * tall, px + 1, py + 1, pw - 2, ph - 2);
        face(x + a + w / 2, (b - h / 2) * tall, z - o, -1, 0, w, h * tall, px + 1, py + 1, pw - 2, ph - 2);
      }
    }
    this.mesh.visible = n > 0; this.mesh.geometry.setDrawRange(0, n);
    this.p.needsUpdate = this.uv.needsUpdate = true;
  }
}
