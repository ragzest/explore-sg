import * as THREE from 'three';
import { patch } from '../../engine/materials';
import type { Guest } from '../people/guests';
import { FLAT, GLASS, PAINT, PLATFORM, type Batch } from './shape';

export interface Berth { code: string; no: number; x: number; y: number; heading: number; deep: number; /** Metres below the street. */ down: number }

/** Metres of platform at one berth, from the middle of the bus to its edge (both as in pipeline/berths.py), and its height. */
const LONG = 12.4, EDGE = 1.63, STEP = 0.15;
/** The front door, ahead of the middle of the bus. People queue behind it, and the way in from the waiting room faces it. */
const DOOR = 4.4, RAIL = 0.62;
const BENCH = [-4.6, -0.4], GLASSY = 3.3;

/** From metres ahead of the middle of the bus and metres past the edge of the platform, on the left, to the map. */
export function place(b: Berth, ahead: number, off: number) {
  const s = Math.sin(b.heading), c = Math.cos(b.heading), l = EDGE + off;
  return [b.x + s * ahead - c * l, b.y + c * ahead + s * l];
}

/** Platform, waiting room front, bench, queue rails and road paint of one berth, for the batch of the hall. */
export function build(b: Berth, out: Batch) {
  const at = (a: number, o: number, up: number) => { const [x, y] = place(b, a, o); return [x, up - b.down, -y]; };
  const quad = (p: number[][], a: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) { out.pos.push(...p[i]); out.at.push(...a[i]); } };
  const flat = (p: number[][], c: number[]) => { const a = [...c, FLAT]; quad(p, [a, a, a, a]); };
  /** A box between two corners, lit a little less on its sides. */
  const box = (a0: number, a1: number, o0: number, o1: number, z0: number, z1: number, c: number[]) => {
    const dim = (f: number) => c.map((v) => v * f), p = (a: number, o: number, z: number) => at(a, o, z);
    flat([p(a0, o0, z1), p(a1, o0, z1), p(a1, o1, z1), p(a0, o1, z1)], c);
    flat([p(a0, o0, z0), p(a1, o0, z0), p(a1, o0, z1), p(a0, o0, z1)], dim(0.85));
    flat([p(a1, o1, z0), p(a0, o1, z0), p(a0, o1, z1), p(a1, o1, z1)], dim(0.7));
    flat([p(a0, o1, z0), p(a0, o0, z0), p(a0, o0, z1), p(a0, o1, z1)], dim(0.75));
    flat([p(a1, o0, z0), p(a1, o1, z0), p(a1, o1, z1), p(a1, o0, z1)], dim(0.75));
  };
  const h = LONG / 2, wall = b.deep - 0.06;
  quad([at(-h, 0, STEP), at(h, 0, STEP), at(h, b.deep, STEP), at(-h, b.deep, STEP)], [[0, -h, b.deep, PLATFORM], [0, h, b.deep, PLATFORM], [b.deep, h, b.deep, PLATFORM], [b.deep, -h, b.deep, PLATFORM]]);
  // Kerb, and the ends of the platform
  const kerb = [0.62, 0.61, 0.57];
  flat([at(-h, 0, 0), at(h, 0, 0), at(h, 0, STEP), at(-h, 0, STEP)], kerb);
  flat([at(-h, b.deep, 0), at(-h, 0, 0), at(-h, 0, STEP), at(-h, b.deep, STEP)], kerb);
  flat([at(h, 0, 0), at(h, b.deep, 0), at(h, b.deep, STEP), at(h, 0, STEP)], kerb);
  quad([at(-h, wall, STEP), at(h, wall, STEP), at(h, wall, GLASSY), at(-h, wall, GLASSY)], [[0, -h - DOOR, 0, GLASS], [0, h - DOOR, 0, GLASS], [GLASSY - STEP, h - DOOR, 0, GLASS], [GLASSY - STEP, -h - DOOR, 0, GLASS]]);
  // The box that the bus stands in, seen from above: left out where the platform is
  quad([at(-h, -EDGE * 2, 0.015), at(h, -EDGE * 2, 0.015), at(h, -0.05, 0.015), at(-h, -0.05, 0.015)], [[0, -h, h, PAINT], [0, h, h, PAINT], [EDGE * 2 - 0.05, h, h, PAINT], [EDGE * 2 - 0.05, -h, h, PAINT]]);
  const steel = [0.4, 0.42, 0.43], bright = [0.56, 0.58, 0.59], seat = [0.16, 0.36, 0.42];
  // Rails of steel tube for the queues: one lane for the front door, and two behind it
  const from = 0.75, to = b.deep - 0.75;
  if (to - from >= 0.5) for (const a of [DOOR + RAIL, DOOR - RAIL, DOOR - RAIL * 3, DOOR - RAIL * 5]) {
    for (const z of [0.45, 0.78, 1.1]) box(a - 0.025, a + 0.025, from + 0.05, to - 0.05, z, z + 0.05, z > 1 ? bright : steel);
    for (const o of [from, (from + to) / 2, to]) box(a - 0.03, a + 0.03, o - 0.03, o + 0.03, STEP, o === (from + to) / 2 ? 1.1 : 1.08, bright);
  }
  // Coloured plates over the queue
  const [p0, p1] = plates(b.deep), up = ((p1 - p0) * PLATES) / W;
  box(PLATE_AT - 0.03, PLATE_AT + 0.03, p0, p1, 2.28, 2.28 + up, [0.09, 0.11, 0.12]);
  for (const o of [p0 + 0.2, p1 - 0.2]) box(PLATE_AT - 0.015, PLATE_AT + 0.015, o - 0.015, o + 0.015, 2.28 + up, 5.38, steel);
  const back = b.deep - 0.3;
  for (let k = 0; k < 6; k++) { const w = (BENCH[1] - BENCH[0]) / 6, a = BENCH[0] + w * k; box(a + 0.04, a + w - 0.04, back - 0.44, back, STEP + 0.38, STEP + 0.45, seat); }
  box(BENCH[0], BENCH[1], back - 0.26, back - 0.18, STEP + 0.3, STEP + 0.38, steel);
  for (const a of [BENCH[0] + 0.5, BENCH[1] - 0.5]) box(a - 0.04, a + 0.04, back - 0.26, back - 0.18, STEP, STEP + 0.3, steel);
  // Rods and frame of the sign over the platform
  for (const o of [0.45, 1.95]) box(SIGN_AT - 0.02, SIGN_AT + 0.02, o - 0.02, o + 0.02, 3.42, 5.38, steel);
  box(SIGN_AT - 0.05, SIGN_AT + 0.05, 0.18, 2.22, 2.88, 3.42, [0.08, 0.17, 0.21]);
}

const SIGN_AT = 6, PLATE_AT = DOOR + RAIL + 0.08, COLS = 4, ROWS = 8;
/** Pixels of the signs of one berth: the dark one above, the coloured plates below. */
const W = 384, SIGN = 102, PLATES = 62, CELL = SIGN + PLATES;
/** Metres of the plates over the queue, from the edge of the platform. */
const plates = (deep: number) => { const wide = Math.min(1.7, deep - 1), mid = deep / 2 + 0.1; return [mid - wide / 2, mid + wide / 2]; };

/** Signs of the berths of one interchange: over the platform for both ways, over the door, and plates over the queue. */
export function boards(list: Berth[]) {
  const pos: number[] = [], uv: number[] = [], high = CELL * ROWS;
  const put = (b: Berth, a: [number, number], z: [number, number], c: [number, number], top: number, tall: number) => {
    const n = (b.no - 1) % (COLS * ROWS), u = (n % COLS) / COLS, v = Math.floor(n / COLS) * CELL + top;
    for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const [x, y] = place(b, a[0] + (c[0] - a[0]) * i, a[1] + (c[1] - a[1]) * i);
      pos.push(x, z[j] - b.down, -y); uv.push(u + i / COLS, 1 - (v + tall * (1 - j)) / high);
    }
  };
  for (const b of list) {
    put(b, [SIGN_AT - 0.06, 2.2], [2.9, 3.4], [SIGN_AT - 0.06, 0.2], 0, SIGN);
    put(b, [SIGN_AT + 0.06, 0.2], [2.9, 3.4], [SIGN_AT + 0.06, 2.2], 0, SIGN);
    put(b, [DOOR - 1, b.deep - 0.08], [2.62, 3.12], [DOOR + 1, b.deep - 0.08], 0, SIGN);
    const [o0, o1] = plates(b.deep), z: [number, number] = [2.28, 2.28 + ((o1 - o0) * PLATES) / W];
    put(b, [PLATE_AT - 0.035, o1], z, [PLATE_AT - 0.035, o0], SIGN, PLATES);
    put(b, [PLATE_AT + 0.035, o0], z, [PLATE_AT + 0.035, o1], SIGN, PLATES);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
/** The signs as a picture. `services` are those that leave from each berth, in the order of the berths. */
export function numbers(services: string[][]) {
  const c = document.createElement('canvas'), x = (c.width = W * COLS, c.height = CELL * ROWS, c.getContext('2d')!), font = (weight: number, size: number) => { x.font = `${weight} ${size}px "Helvetica Neue", Arial, sans-serif`; };
  x.textBaseline = 'middle';
  for (let n = 0; n < COLS * ROWS; n++) {
    const l = (n % COLS) * W, t = Math.floor(n / COLS) * CELL, list = services[n] ?? [];
    x.fillStyle = '#15303c'; x.fillRect(l, t, W, CELL);
    x.fillStyle = '#e9eeec'; x.textAlign = 'center'; font(600, 21); x.fillText('Berth', l + 56, t + 20);
    x.strokeStyle = '#e9eeec'; x.lineWidth = 3; x.strokeRect(l + 16, t + 36, 80, 54); font(700, 42); x.fillText(`B${n + 1}`, l + 56, t + 65, 72);
    font(600, 21); x.fillText('Bus services', l + 246, t + 20);
    const rows = list.length > 4 ? 2 : 1, cols = Math.max(1, Math.ceil(Math.min(8, list.length) / rows));
    x.fillStyle = '#ffd24a'; font(700, rows > 1 ? 29 : 42);
    list.slice(0, 8).forEach((s, i) => x.fillText(s, l + 116 + (260 / cols) * ((i % cols) + 0.5), t + (rows > 1 ? 47 + 32 * Math.floor(i / cols) : 64), 260 / cols - 10));
    // One plate for each service, as they hang over the queues: green, blue and red in turn
    const m = Math.min(3, list.length) || 1;
    for (let i = 0; i < m; i++) {
      x.fillStyle = ['#17705a', '#1f4f9c', '#b3282d'][(n + i) % 3]; x.fillRect(l + (W / m) * i + (i ? 3 : 0), t + SIGN, W / m - (i ? 3 : 0), PLATES);
      x.fillStyle = '#fff'; font(700, 46); x.fillText(list[i] ?? `B${n + 1}`, l + (W / m) * (i + 0.5), t + SIGN + 33, W / m - 16);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return patch(new THREE.MeshBasicMaterial({ map, fog: false }), 'berth-sign', { vert: 'transformed.y += terra(position.xz).x * uLift;' });
}

/** Moves a queue up to the front door, `t` seconds after the bus stopped. Whoever is through it is gone. */
export function board(b: Berth, up: number, t: number): Guest[] {
  const walked = Math.max(0, t - 1.5) * 0.8, c = Math.cos(b.heading), s = Math.sin(b.heading);
  return queue(b, up).filter((g) => {
    if (g.pose) return true;
    const off = c * (b.x - g.x) + s * (g.y - b.y) - EDGE - walked;
    g.x += c * walked; g.y -= s * walked;
    if (walked) { g.speed = 0.8; g.heading = b.heading + Math.PI / 2; }
    return off > -0.1;
  });
}

const chance = (b: Berth, k: number) => { const v = Math.sin(b.x * 12.9898 + b.y * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
/** Who waits at a berth: a queue behind the door of the bus, and some on the bench. An estimate, always the same for the same berth. */
export function queue(b: Berth, up: number): Guest[] {
  const out: Guest[] = [], n = Math.floor(chance(b, 1) * 5);
  const add = (a: number, o: number, turn: number, pose?: 'sit') => { const [x, y] = place(b, a, o); out.push({ id: chance(b, 50 + out.length), x, y, up: up - b.down + STEP + 0.01, heading: b.heading + turn, speed: 0, pose }); };
  // They face the bus, which is on their right as it drives
  for (let k = 0; k < n && 0.95 + k * 0.62 < b.deep - 0.5; k++) add(DOOR + (chance(b, 10 + k) - 0.5) * 0.3, 0.95 + k * 0.62, Math.PI / 2 + (chance(b, 20 + k) - 0.5) * 0.7);
  for (let k = 0; k < 6; k++) if (chance(b, 30 + k) < 0.3) add(BENCH[0] + ((BENCH[1] - BENCH[0]) / 6) * (k + 0.5), b.deep - 0.52, Math.PI / 2, 'sit');
  return out;
}
