import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Landmark } from '../data/schema';
import { localRing, M, mesh, oriented, type Ring } from './landmark-kit';

/**
 * Marina Bay Sands. Outlines of the three towers and the deck are mapped (OpenStreetMap); 55 hotel floors, 193 m to the
 * hull and the 66 m overhang are published. How each pair of slabs leans, the room grid and the roof garden are drawn by eye.
 */
export type P = [number, number, number];
const TOP = 193, FLOORS = 55, STEP = TOP / FLOORS, SLAB = 9.5, HALF = 11.5, BAYS = 12, DECK = 204;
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

function tower(ring: Ring, n: number, west: [number, number], body: Faces, rooms: Faces, lit: Faces) {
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
        (h < 0.42 && f > 1 ? lit : rooms).quad(at(s0, w0, y0), at(s1, w0, y0), at(s1, w1, y1), at(s0, w1, y1), side > 0 ? ['#7fa3b3', '#6f95a7', '#8db0bd'][Math.floor(h * 31) % 3] : ['#6a7f88', '#5d727c', '#77898f'][Math.floor(h * 31) % 3], out(side));
      }
      // Floor edge towards the bay; planted balcony towards the gardens
      const o = w1 + side * reach, low = y1 - 0.4, high = side > 0 ? y1 : y1 + 0.75;
      body.quad(at(a0, o, low), at(a1, o, low), at(a1, o, high), at(a0, o, high), '#eeece4', out(side));
      body.quad(at(a0, w1, low), at(a1, w1, low), at(a1, o, low), at(a0, o, low), '#c9c8c1', down);
      if (side < 0 && f < FLOORS - 1) for (let k = 0; k < 4; k++) if (hash(k, f, n + 9) < 0.72) { const s0 = a0 + ((a1 - a0) * (k + 0.06)) / 4, s1 = a0 + ((a1 - a0) * (k + 0.94)) / 4; body.quad(at(s0, o - 0.03, high - 0.3), at(s1, o - 0.03, high - 0.3), at(s1, o + 0.5, high + 0.35), at(s0, o + 0.5, high + 0.35), '#6f9f52', up); }
      else body.quad(at(a0, w1, high), at(a1, w1, high), at(a1, o, high), at(a0, o, high), '#eeece4', up);
    }
    const P = 9;
    for (let i = 0; i < P; i++) {
      const y0 = (i * TOP) / P, y1 = ((i + 1) * TOP) / P, w0 = face(y0), w1 = face(y1), i0 = w0 - side * SLAB, i1 = w1 - side * SLAB;
      for (let k = 0; k <= BAYS; k++) {
        const s = a0 + ((a1 - a0) * k) / BAYS, t = k % BAYS ? 0.14 : 0.45, r = side * (side > 0 ? 0.6 : 1.45);
        body.quad(at(s - t, w0 + r, y0), at(s + t, w0 + r, y0), at(s + t, w1 + r, y1), at(s - t, w1 + r, y1), '#e6e4dc', out(side));
        for (const q of [-1, 1]) body.quad(at(s + q * t, w0, y0), at(s + q * t, w0 + r, y0), at(s + q * t, w1 + r, y1), at(s + q * t, w1, y1), '#d6d5cd', end(q));
      }
      for (const [s, q] of [[a0, -1], [a1, 1]]) {
        body.quad(at(s, w0, y0), at(s, i0, y0), at(s, i1, y1), at(s, w1, y1), '#f1efe8', end(q));
        // The tall glass hall between the two slabs, set back from their ends
        if (side > 0) rooms.quad(at(s - q * 2, i0, y0), at(s - q * 2, garden(y0) + SLAB, y0), at(s - q * 2, garden(y1) + SLAB, y1), at(s - q * 2, i1, y1), i % 2 ? '#5f7f8c' : '#6a8a96', end(q));
        body.quad(at(s, i0, y0), at(s - q * 2, i0, y0), at(s - q * 2, i1, y1), at(s, i1, y1), '#b9bcb8', out(-side));
      }
    }
  }
  return at((a0 + a1) / 2, 0, 0);
}

export function sands(l: Landmark, g: THREE.Group) {
  const body = new Faces(), rooms = new Faces(), lit = new Faces(), pool = new Faces(), deck = strip(oriented(localRing(l, 3)));
  const feet = [0, 1, 2].map((i) => tower(oriented(localRing(l, i)), i, deck.west, body, rooms, lit)).map(([x, , z]) => deck.along(x, z));
  const N = 60, span = deck.to - deck.from, w: P = [deck.west[0], 0, deck.west[1]], e: P = [-w[0], 0, -w[2]], up: P = [0, 1, 0];
  // Closer together near the two rounded ends
  const t = Array.from({ length: N + 1 }, (_, i) => deck.from + 0.05 + (span - 0.1) * (0.5 - 0.5 * Math.cos((i / N) * Math.PI))), half = t.map(deck.half);
  const hull = (i: number) => { const h = half[i], d = Math.min(1, h / 15); return [[1, 1.1], [1, -1.6], [0.93, -4.4], [0.7, -8], [0.35, -10.3], [0, -10.8]].map(([s, y]) => [s * h, DECK + (y > 0 ? y : y * d)]); };
  for (let i = 0; i < N; i++) {
    const a = hull(i), b = hull(i + 1), color = ['#cfe0e4', '#f3f1ea', '#e9e7e0', '#dddcd5', '#d2d2cc'];
    for (let k = 0; k < 5; k++) for (const s of [1, -1]) {
      const out: P = [(s > 0 ? w : e)[0] * (5 - k), -k * 1.4, (s > 0 ? w : e)[2] * (5 - k)];
      (k ? body : lit).quad(deck.at(t[i], s * a[k][0], a[k][1]), deck.at(t[i + 1], s * b[k][0], b[k][1]), deck.at(t[i + 1], s * b[k + 1][0], b[k + 1][1]), deck.at(t[i], s * a[k + 1][0], a[k + 1][1]), color[k], out);
    }
    body.quad(deck.at(t[i], half[i], DECK), deck.at(t[i + 1], half[i + 1], DECK), deck.at(t[i + 1], -half[i + 1], DECK), deck.at(t[i], -half[i], DECK), '#c7a57c', up);
  }
  const patch = (to: Faces, t0: number, t1: number, s: (half: number) => [number, number], y: number, color: string) => {
    const n = Math.ceil((t1 - t0) / 8);
    for (let i = 0; i < n; i++) { const p = t0 + ((t1 - t0) * i) / n, q = t0 + ((t1 - t0) * (i + 1)) / n, a = s(deck.half(p)), b = s(deck.half(q)); to.quad(deck.at(p, a[0], y), deck.at(q, b[0], y), deck.at(q, b[1], y), deck.at(p, a[1], y), color, up); }
  };
  // The 150 m pool runs along the edge that faces the city
  patch(pool, feet[1] - 75, feet[1] + 75, (h) => [h - 0.6, h - 8.5], DECK + 0.75, '#ffffff');
  patch(body, feet[1] - 77, feet[1] + 77, (h) => [h - 8.4, h - 9.2], DECK + 0.85, '#efece2');
  patch(body, deck.from + 22, feet[2] + 24, (h) => [2 - h, 9 - h], DECK + 0.25, '#7fb05f');
  const box = (p: number, s: number, long: number, wide: number, tall: number, color: string) => {
    const c = (i: number, j: number, y: number) => deck.at(p + (i * long) / 2, s + (j * wide) / 2, DECK + y), n: P = [-w[2], 0, w[0]];
    for (const j of [1, -1]) body.quad(c(-1, j, 0), c(1, j, 0), c(1, j, tall), c(-1, j, tall), color, j > 0 ? w : e);
    for (const i of [1, -1]) body.quad(c(i, -1, 0), c(i, 1, 0), c(i, 1, tall), c(i, -1, tall), color, n[2] * (deck.at(p + 1, 0, 0)[2] - deck.at(p, 0, 0)[2]) * i > 0 ? n : [-n[0], 0, -n[2]]);
    body.quad(c(-1, -1, tall), c(1, -1, tall), c(1, 1, tall), c(-1, 1, tall), '#f4f2eb', up);
  };
  for (const f of feet) { box(f, -3, 26, 9, 3, '#8fa9b1'); box(f - 4, -3, 11, 7, 5.4, '#e4e1d8'); }
  for (let i = 0; i < 26; i++) box(feet[1] - 72 + i * 5.7, deck.half(feet[1]) - 11.5, 2, 1.6, 0.45, '#ffffff');
  const palms: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 44; i++) {
    const p = deck.from + 26 + ((feet[2] - deck.from) * i) / 44, [x, , z] = deck.at(p, (i % 2 ? 3.6 : 7.2) - deck.half(p), 0), h = 3.4 + hash(i, 1, 1) * 1.8;
    palms.push(new THREE.CylinderGeometry(0.12, 0.18, h, 4, 1, true).translate(x, DECK + h / 2, z), new THREE.ConeGeometry(1.9, 1.5, 6, 1, true).translate(x, DECK + h, z));
  }
  g.add(body.mesh(M.paint), rooms.mesh(M.paint), lit.mesh(M.rooms), pool.mesh(M.pool), mesh(mergeGeometries(palms), M.palm));
}
