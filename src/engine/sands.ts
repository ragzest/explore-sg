import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { Foliage, GREENS } from './foliage';
import { Lit, Sparks, type Cell, type Shine } from './lit';
import { localRing, M, mesh, oriented, Pile, type Ring } from './landmark-kit';

/**
 * Marina Bay Sands. Outlines of the three towers and the deck are mapped (OpenStreetMap); 55 hotel floors, 193 m to the
 * hull and the 66 m overhang are published. How each pair of slabs leans, the room grid and the roof garden are drawn by eye.
 */
export type P = [number, number, number];
const TOP = 193, FLOORS = 55, STEP = TOP / FLOORS, SLAB = 9.5, HALF = 11.5, BAYS = 12, DECK = 204;
const ROOMS: Cell[] = ['room1', 'room2', 'room3', 'room4'];
export const hash = (a: number, b: number, c: number) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5; return s - Math.floor(s); };

/** Flat, coloured four-sided faces that always look the way they are told to. */
export class Faces {
  p: number[] = []; c: number[] = [];
  private tint = new THREE.Color();
  quad(a: P, b: P, c: P, d: P, color: string, out: P) {
    const e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
    const n = (e[1] * f[2] - e[2] * f[1]) * out[0] + (e[2] * f[0] - e[0] * f[2]) * out[1] + (e[0] * f[1] - e[1] * f[0]) * out[2];
    this.p.push(...(n > 0 ? [...a, ...b, ...c, ...a, ...c, ...d] : [...a, ...c, ...b, ...a, ...d, ...c]));
    this.tint.set(color);
    for (let i = 0; i < 6; i++) this.c.push(this.tint.r, this.tint.g, this.tint.b);
  }
  mesh(m: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return mesh(g, m);
  }
}

/** The mapped deck as a curved strip: where its middle is and how wide it is, all along its length from south to north. */
function strip(ring: Ring) {
  let south = ring[0], north = ring[0];
  for (const p of ring) { if (p[1] > south[1]) south = p; if (p[1] < north[1]) north = p; }
  const length = Math.hypot(north[0] - south[0], north[1] - south[1]), ux = (north[0] - south[0]) / length, uz = (north[1] - south[1]) / length;
  const west: [number, number] = [uz, -ux], q = ring.map(([x, z]) => [(x - south[0]) * ux + (z - south[1]) * uz, (x - south[0]) * west[0] + (z - south[1]) * west[1]]);
  const from = Math.min(...q.map((p) => p[0])), to = Math.max(...q.map((p) => p[0]));
  const cut = (t: number): [number, number] => {
    let lo = Infinity, hi = -Infinity;
    q.forEach((a, i) => { const b = q[(i + 1) % q.length]; if (a[0] === b[0] || (t - a[0]) * (t - b[0]) > 0) return; const s = a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]); lo = Math.min(lo, s); hi = Math.max(hi, s); });
    return [lo, hi];
  };
  /** A point `t` metres along and `s` metres west of the middle. */
  const at = (t: number, s: number, y: number): P => { const [lo, hi] = cut(t), m = (lo + hi) / 2 + s; return [south[0] + ux * t + west[0] * m, y, south[1] + uz * t + west[1] * m]; };
  return { from, to, west, at, half: (t: number) => { const [lo, hi] = cut(t); return (hi - lo) / 2; }, along: (x: number, z: number) => (x - south[0]) * ux + (z - south[1]) * uz };
}

function tower(ring: Ring, n: number, west: [number, number], body: Faces, rooms: Faces, shine: Lit) {
  // The long side runs with the deck, so its direction is square to the way west
  let ax = 0, az = 0, best = 0;
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l > best && Math.abs(dx * west[0] + dz * west[1]) < l * 0.4) { best = l; ax = dx / l; az = dz / l; } });
  if (az > 0) { ax = -ax; az = -az; }
  const wx = az, wz = -ax, a = ring.map(([x, z]) => x * ax + z * az), b = ring.map(([x, z]) => x * wx + z * wz);
  const a0 = Math.min(...a), a1 = Math.max(...a), b0 = Math.min(...b), b1 = Math.max(...b), mid = (b0 + b1) / 2, foot = Math.max(HALF + 1, (b1 - b0) / 2);
  const at = (s: number, w: number, y: number): P => [ax * s + wx * (mid + w), y, az * s + wz * (mid + w)];
  /** Outer face of each slab: the bay side leans a little, the garden side sweeps out like a sail. */
  const bay = (y: number) => HALF + (foot - HALF) * (1 - y / TOP) ** 1.3, garden = (y: number) => -HALF - (foot - HALF) * Math.max(0, 1 - y / 150) ** 2.1;
  const out = (s: number): P => [wx * s, 0, wz * s], end = (s: number): P => [ax * s, 0, az * s], up: P = [0, 1, 0], down: P = [0, -1, 0];
  for (const side of [1, -1]) {
    const face = side > 0 ? bay : garden, reach = side > 0 ? 0.55 : 1.5;
    for (let f = 0; f < FLOORS; f++) {
      const y0 = f * STEP, y1 = y0 + STEP, w0 = face(y0), w1 = face(y1);
      for (let k = 0; k < BAYS; k++) {
        const s0 = a0 + ((a1 - a0) * k) / BAYS, s1 = a0 + ((a1 - a0) * (k + 1)) / BAYS, h = hash(k, f, n * 2 + side);
        // About half of the rooms are lit after dark, more of them where a floor is busy, and no two quite alike
        const on = f > 1 && h < 0.4 + 0.24 * hash(f, n, 5 + side), k2 = h * 97 % 1, hue = k2 < (n === 2 ? 0.72 : 0.45) ? '#ffd98f' : k2 < 0.85 ? '#fff0d0' : '#e3ecff';
        shine.quad([at(s0, w0, y0), at(s1, w0, y0), at(s1, w1, y1), at(s0, w1, y1)], out(side), side > 0 ? ['#7fa3b3', '#6f95a7', '#8db0bd'][Math.floor(h * 31) % 3] : ['#6a7f88', '#5d727c', '#77898f'][Math.floor(h * 31) % 3], on ? { hue, power: 0.5 + 0.75 * (h * 53 % 1) } : { hue: '#30465a', power: 0.05 }, on ? ROOMS[Math.floor(h * 211) % 4] : 'glass');
      }
      // Floor edge towards the bay; planted balcony towards the gardens
      const o = w1 + side * reach, low = y1 - 0.4, high = side > 0 ? y1 : y1 + 0.75;
      body.quad(at(a0, o, low), at(a1, o, low), at(a1, o, high), at(a0, o, high), '#eeece4', out(side));
      body.quad(at(a0, w1, low), at(a1, w1, low), at(a1, o, low), at(a0, o, low), '#c9c8c1', down);
      if (side < 0 && f < FLOORS - 1) for (let k = 0; k < 3; k++) if (hash(k, f, n + 9) < 0.72) { const s0 = a0 + ((a1 - a0) * (k + 0.06)) / 3, s1 = a0 + ((a1 - a0) * (k + 0.94)) / 3; body.quad(at(s0, o - 0.03, high - 0.3), at(s1, o - 0.03, high - 0.3), at(s1, o + 0.5, high + 0.35), at(s0, o + 0.5, high + 0.35), '#6f9f52', up); }
      else body.quad(at(a0, w1, high), at(a1, w1, high), at(a1, o, high), at(a0, o, high), '#eeece4', up);
    }
    const P = 8;
    for (let i = 0; i < P; i++) {
      const y0 = (i * TOP) / P, y1 = ((i + 1) * TOP) / P, w0 = face(y0), w1 = face(y1), i0 = w0 - side * SLAB, i1 = w1 - side * SLAB;
      for (let k = 0; k <= BAYS; k++) {
        const s = a0 + ((a1 - a0) * k) / BAYS, t = k % BAYS ? 0.14 : 0.45, r = side * (side > 0 ? 0.6 : 1.45);
        body.quad(at(s - t, w0 + r, y0), at(s + t, w0 + r, y0), at(s + t, w1 + r, y1), at(s - t, w1 + r, y1), '#e6e4dc', out(side));
        for (const q of [-1, 1]) body.quad(at(s + q * t, w0, y0), at(s + q * t, w0 + r, y0), at(s + q * t, w1 + r, y1), at(s + q * t, w1, y1), '#d6d5cd', end(q));
      }
      for (const [s, q] of [[a0, -1], [a1, 1]]) {
        shine.quad([at(s, w0, y0), at(s, i0, y0), at(s, i1, y1), at(s, w1, y1)], end(q), '#f1efe8', { hue: '#8fb2ff', power: 0.1 + 0.12 * (i / P) });
        // The tall glass hall between the two slabs, set back from their ends
        if (side > 0) rooms.quad(at(s - q * 2, i0, y0), at(s - q * 2, garden(y0) + SLAB, y0), at(s - q * 2, garden(y1) + SLAB, y1), at(s - q * 2, i1, y1), i % 2 ? '#5f7f8c' : '#6a8a96', end(q));
        body.quad(at(s, i0, y0), at(s - q * 2, i0, y0), at(s - q * 2, i1, y1), at(s, i1, y1), '#b9bcb8', out(-side));
      }
    }
  }
  return at((a0 + a1) / 2, 0, 0);
}

export function sands(l: Landmark, g: THREE.Group) {
  const body = new Faces(), rooms = new Faces(), lit = new Faces(), pool = new Faces(), shine = new Lit(), lamps = new Sparks(), deck = strip(oriented(localRing(l, 3)));
  const feet = [0, 1, 2].map((i) => tower(oriented(localRing(l, i)), i, deck.west, body, rooms, shine)).map(([x, , z]) => deck.along(x, z));
  const N = 60, span = deck.to - deck.from, w: P = [deck.west[0], 0, deck.west[1]], e: P = [-w[0], 0, -w[2]], up: P = [0, 1, 0];
  // Closer together near the two rounded ends
  const t = Array.from({ length: N + 1 }, (_, i) => deck.from + 0.05 + (span - 0.1) * (0.5 - 0.5 * Math.cos((i / N) * Math.PI))), half = t.map(deck.half);
  const hull = (i: number) => { const h = half[i], d = Math.min(1, h / 15); return [[1, 1.1], [1, -1.6], [0.93, -4.4], [0.7, -8], [0.35, -10.3], [0, -10.8]].map(([s, y]) => [s * h, DECK + (y > 0 ? y : y * d)]); };
  for (let i = 0; i < N; i++) {
    const a = hull(i), b = hull(i + 1), color = ['#cfe0e4', '#f3f1ea', '#e9e7e0', '#dddcd5', '#d2d2cc'];
    for (let k = 0; k < 5; k++) for (const s of [1, -1]) {
      const out: P = [(s > 0 ? w : e)[0] * (5 - k), -k * 1.4, (s > 0 ? w : e)[2] * (5 - k)];
      // After dark the hull is washed in blue from below, and a warm line runs along its rail
      const wash: Shine = k ? { hue: '#3b66ff', power: [0, 0.07, 0.2, 0.4, 0.52][k] * (feet.some((f) => Math.abs(t[i] - f) < 26) ? 0.75 : 1.15) } : { hue: '#ffd79a', power: 0.32 };
      shine.quad([deck.at(t[i], s * a[k][0], a[k][1]), deck.at(t[i + 1], s * b[k][0], b[k][1]), deck.at(t[i + 1], s * b[k + 1][0], b[k + 1][1]), deck.at(t[i], s * a[k + 1][0], a[k + 1][1])], out, color[k], wash);
    }
    body.quad(deck.at(t[i], half[i], DECK), deck.at(t[i + 1], half[i + 1], DECK), deck.at(t[i + 1], -half[i + 1], DECK), deck.at(t[i], -half[i], DECK), i % 2 ? '#a5a29a' : '#9b988f', up);
  }
  const patch = (to: Faces, t0: number, t1: number, s: (half: number) => [number, number], y: number, color: string) => {
    const n = Math.ceil((t1 - t0) / 8);
    for (let i = 0; i < n; i++) { const p = t0 + ((t1 - t0) * i) / n, q = t0 + ((t1 - t0) * (i + 1)) / n, a = s(deck.half(p)), b = s(deck.half(q)); to.quad(deck.at(p, a[0], y), deck.at(q, b[0], y), deck.at(q, b[1], y), deck.at(p, a[1], y), color, up); }
  };
  // The 150 m pool, in three lengths, runs along the edge that faces the city. Beside it a timber deck
  patch(body, feet[0] - 14, feet[2] - 12, (h) => [h - 9, h - 19], DECK + 0.06, '#8d8171');
  patch(body, feet[2] + 27, deck.to - 6, (h) => [h - 1.2, 1.2 - h], DECK + 0.06, '#877b6b');
  for (const k of [-1, 0, 1]) patch(pool, feet[1] + k * 50 - 24.6, feet[1] + k * 50 + 24.6, (h) => [h - 0.6, h - 8.5], DECK + 0.75, '#ffffff');
  patch(body, feet[1] - 77, feet[1] + 77, (h) => [h - 0.6, h - 8.5], DECK + 0.7, '#e4e6e2');
  patch(body, feet[1] - 77, feet[1] + 77, (h) => [h - 8.4, h - 9.2], DECK + 0.85, '#efece2');
  const box = (p: number, s: number, long: number, wide: number, tall: number, color: string, base = 0, to = body, top = '#f4f2eb') => {
    const c = (i: number, j: number, y: number) => deck.at(p + (i * long) / 2, s + (j * wide) / 2, DECK + base + y), n: P = [-w[2], 0, w[0]];
    for (const j of [1, -1]) to.quad(c(-1, j, 0), c(1, j, 0), c(1, j, tall), c(-1, j, tall), color, j > 0 ? w : e);
    for (const i of [1, -1]) to.quad(c(i, -1, 0), c(i, 1, 0), c(i, 1, tall), c(i, -1, tall), color, n[2] * (deck.at(p + 1, 0, 0)[2] - deck.at(p, 0, 0)[2]) * i > 0 ? n : [-n[0], 0, -n[2]]);
    body.quad(c(-1, -1, tall), c(1, -1, tall), c(1, 1, tall), c(-1, 1, tall), top, up);
  };
  // Lift lobbies and restaurants over each tower: glass under a thin roof
  for (const f of feet) { box(f, -4, 27, 9, 3.3, '#7f9aa3', 0, lit); box(f, -4, 30, 12, 0.35, '#c9cbc7', 3.3, body, '#c2c5c2'); box(f - 4, -4, 12, 6, 1.7, '#cfccc3', 3.65, body, '#b9b6ae'); }
  // Garden: raised beds with bushes along the east side and down the middle, palms among them and along the pool
  const plants = new Foliage(), stems = new Pile();
  const green = (p: number, s: number, r: number, i: number) => { const [x, y, z] = deck.at(p, s, DECK + 0.75 + r * 0.5); plants.clump(x, y, z, r, i * 1.7, GREENS[i % GREENS.length], 2); };
  const palm = (p: number, s: number, i: number) => {
    const [x, , z] = deck.at(p, s, 0), h = 4.2 + hash(i, 1, 1) * 2.4;
    stems.add(new THREE.CylinderGeometry(0.11, 0.17, h, 4, 1, true).translate(x, DECK + h / 2, z), '#8a7a64'); plants.palm(x, DECK + h, z, 2.5, i, GREENS[i % GREENS.length], 7);
  };
  const near = (p: number, r: number) => feet.some((f) => Math.abs(p - f) < r);
  for (let p = deck.from + 18, i = 0; p < feet[2] + 26; p += 11, i++) {
    const h = deck.half(p); box(p, 3.4 - h, 9.4, 3.6, 0.7, '#dcd8cd', 0, body, '#5d6b41');
    for (let k = 0; k < 4; k++) green(p - 3.4 + k * 2.3, 3.4 - h + (hash(i, k, 4) - 0.5) * 1.6, 1.1 + hash(i, k, 5) * 0.6, i * 4 + k);
    palm(p + 1, 3.4 - h, i);
    if (near(p, 15)) { box(p, h - 2.2, 8, 2, 0.6, '#dcd8cd', 0, body, '#5d6b41'); for (let k = 0; k < 3; k++) green(p - 2.4 + k * 2.4, h - 2.2, 0.9, i + k); }
    if (near(p, 21)) continue;
    box(p, -3.6, 7, 4, 0.7, '#dcd8cd', 0, body, '#5d6b41');
    for (let k = 0; k < 3; k++) green(p - 2.2 + k * 2.2, -3.6 + (hash(i, k, 6) - 0.5) * 2, 1 + hash(i, k, 7) * 0.7, i * 3 + k);
    palm(p, -3.6, i + 40);
  }
  for (let i = 0; i < 19; i++) palm(feet[1] - 72 + i * 8, deck.half(feet[1] - 72 + i * 8) - 13.6, i + 90);
  // Sunbeds in pairs, every other pair under a parasol
  for (let i = 0; i < 25; i++) {
    const p = feet[1] - 71 + i * 5.9, s = deck.half(p) - 11.2;
    box(p, s, 2.2, 2, 0.4, '#f6f4ee');
    if (i % 2) { const [x, , z] = deck.at(p, s - 0.4, 0); stems.add(new THREE.ConeGeometry(1.7, 0.6, 6, 1, true).translate(x, DECK + 2.7, z), '#f1ede2').add(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 4, 1, true).translate(x, DECK + 1.3, z), '#d8d4c8'); }
  }
  // The viewing platform on the overhang: planted rings to sit on, and a kiosk
  for (let i = 0; i < 3; i++) { const p = feet[2] + 40 + i * 13, [x, , z] = deck.at(p, 0, 0); stems.add(new THREE.CylinderGeometry(2.1, 2.1, 0.6, 14).translate(x, DECK + 0.3, z), '#d2cec4'); for (let k = 0; k < 3; k++) green(p + Math.cos(k * 2.1) * 0.8, Math.sin(k * 2.1) * 0.8, 1, i + k); palm(p, 0, i + 130); }
  // Garden lamps along both edges
  for (let p = deck.from + 8, i = 0; p < deck.to - 4; p += 6.5, i++) for (const s of [1, -1]) if (hash(i, s, 8) < 0.8) lamps.add(deck.at(p, s * (deck.half(p) - (s > 0 ? 9.6 : 2.6)), DECK + 1.6 + hash(i, s, 9) * 2.2), { hue: '#ffd08a', power: 1 + hash(i, s, 3) }, 2.6);
  g.add(shine.mesh(), body.mesh(M.paint), rooms.mesh(M.paint), lit.mesh(M.rooms), pool.mesh(M.pool), plants.mesh(), stems.mesh(), lamps.points());
}
