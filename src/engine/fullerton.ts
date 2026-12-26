import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { localRing, middle, oriented } from './landmark-kit';
import { Lit, Sparks, type Cell, type Shine } from './lit';
import { Lettering } from './lettering';
import { hash, type P } from './sands';

/**
 * The Fullerton Hotel, the old General Post Office of 1928: grey granite, giant Doric columns over a rusticated ground floor.
 * Outline and heights (25 m, with a 30 m block and a 36 m turret behind) are mapped; how the front is divided is by eye.
 */
const FOOT = 6.4, HEAD = 19.4, TOP = 25, BAY = 4.6, STONE = '#b9b6ad', PALE = '#c6c3ba', SHADE = '#8f8d86', PANES = ['#46545b', '#3c4a52', '#52626a'], ROOMS: Cell[] = ['room1', 'room2', 'room3'];

/** Gold light from lamps on the ledges, which fades upwards. Seen on photographs from across the bay. */
const wash = (y: number): Shine => ({ hue: '#ffb050', power: y < 5.9 ? 0.16 : y < HEAD ? 0.06 + 0.6 * Math.exp(-(y - FOOT) / 3.6) : y < 21.2 ? 0.2 : y < TOP + 0.4 ? 0.08 + 0.7 * Math.exp(-(y - 21.2) / 1.3) : y < 30.7 ? 0.02 + 0.3 * Math.exp(-(y - TOP) / 1.6) : 0.04 });
/** Collects stone and windows with the light that falls on them. */
class Stone {
  constructor(readonly lit = new Lit()) {}
  add(g: THREE.BufferGeometry, color: string) { this.lit.add(g, color, wash); return this; }
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: string) { return this.add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color); }
  lathe(x: number, y: number, z: number, pts: number[][], color: string, sides: number) { return this.add(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), sides).translate(x, y, z), color); }
  quad(a: P, b: P, c: P, d: P, color: string, out: P) { this.lit.quad([a, b, c, d], out, color, [a, b, c, d].map((p) => wash(p[1]))); }
}

export function fullerton(l: Landmark, g: THREE.Group) {
  const ring = oriented(localRing(l, 0)), stone = new Stone(), face = stone, name = new Lettering(), lamps = new Sparks(), [cx, cz] = middle(ring);
  const slab = (from: number, to: number, color: string, scale = 1, dx = 0, dz = 0) => stone.add(new THREE.ExtrudeGeometry(new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(cx + dx + (x - cx) * scale, -(cz + dz + (z - cz) * scale)))), { depth: to - from, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, from, 0), color);
  slab(-1.5, TOP, STONE); slab(TOP, 30, PALE, 0.72); slab(30, 30.6, SHADE, 0.735);
  stone.box(cx - 3, 30, cz, 14, 6, 14, PALE).box(cx - 3, 36, cz, 15.2, 0.6, 15.2, SHADE).add(new THREE.CylinderGeometry(0.08, 0.14, 9, 5).translate(cx - 3, 41, cz), '#e8e6df');
  let best = 0, front: { m: P; out: P } | undefined;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / d, uz = (b[1] - a[1]) / d, out: P = [-uz, 0, ux];
    const at = (s: number, o: number, y: number): P => [a[0] + ux * s + out[0] * o, y, a[1] + uz * s + out[2] * o];
    /** A band that stands `o` metres proud of the wall, closed on top and below, long enough to meet its neighbour. */
    const band = (y0: number, y1: number, o: number, color: string) => {
      face.quad(at(-o * 0.4, o, y0), at(d + o * 0.4, o, y0), at(d + o * 0.4, o, y1), at(-o * 0.4, o, y1), color, out);
      face.quad(at(-o * 0.4, 0, y1), at(d + o * 0.4, 0, y1), at(d + o * 0.4, o, y1), at(-o * 0.4, o, y1), PALE, [0, 1, 0]); face.quad(at(-o * 0.4, 0, y0), at(d + o * 0.4, 0, y0), at(d + o * 0.4, o, y0), at(-o * 0.4, o, y0), SHADE, [0, -1, 0]);
    };
    /** A window in a stone frame. */
    const pane = (s: number, y: number, w: number, h: number, seed: number) => {
      const r = hash(i, Math.round(s * 10), seed);
      face.quad(at(s - w / 2 - 0.22, 0.04, y - 0.3), at(s + w / 2 + 0.22, 0.04, y - 0.3), at(s + w / 2 + 0.22, 0.04, y + h + 0.2), at(s - w / 2 - 0.22, 0.04, y + h + 0.2), PALE, out);
      stone.lit.quad([at(s - w / 2, 0.07, y), at(s + w / 2, 0.07, y), at(s + w / 2, 0.07, y + h), at(s - w / 2, 0.07, y + h)], out, PANES[Math.floor(r * 31) % 3], r < 0.62 ? { hue: '#ffd08a', power: 0.5 + 0.6 * r } : { hue: '#3a4048', power: 0.06 }, r < 0.62 ? ROOMS[Math.floor(r * 97) % 3] : 'glass');
      face.quad(at(s - 0.05, 0.1, y), at(s + 0.05, 0.1, y), at(s + 0.05, 0.1, y + h), at(s - 0.05, 0.1, y + h), '#2f393e', out);
    };
    // Courses of the ground floor, the ledge the columns stand on, the beam they carry and the cornice
    for (let k = 0; k < 5; k++) band(k * 1.18 - (k ? 0 : 1.5), k * 1.18 + 1.1, 0.35, k % 2 ? '#b3b0a7' : STONE);
    band(5.9, FOOT, 1.15, PALE); band(HEAD, HEAD + 1.9, 0.95, STONE); band(HEAD + 1.9, HEAD + 2.6, 1.6, PALE); band(TOP - 0.5, TOP + 0.3, 0.35, PALE);
    const n = Math.max(1, Math.round(d / BAY)), step = d / n;
    if (d > 7 || n > 1) for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * step, w = Math.min(2.1, step * 0.45);
      face.quad(at(s - w / 2, 0.37, 0.2), at(s + w / 2, 0.37, 0.2), at(s + w / 2, 0.37, 4.7), at(s - w / 2, 0.37, 4.7), '#6f6d66', out);
      stone.lit.quad([at(s - w / 2 + 0.2, 0.4, 0.4), at(s + w / 2 - 0.2, 0.4, 0.4), at(s + w / 2 - 0.2, 0.4, 4.5), at(s - w / 2 + 0.2, 0.4, 4.5)], out, PANES[k % 3], { hue: '#ffd08a', power: 0.9 }, 'glass');
      lamps.add(at(s, 0.9, FOOT + 0.7), { hue: '#ffc062', power: 1.2 }, 1.5); lamps.add(at(s, 1.2, HEAD + 3), { hue: '#ffb44a', power: 1.3 }, 1.8);
      for (const [y, h] of [[7, 3], [11.2, 2.8], [15.2, 2.6]]) pane(s, y, w, h, y);
      pane(s, 22.6, 1.5, 1.4, 5);
    }
    if (d > 7) for (let k = 0; k <= n; k++) {
      const s = Math.min(d - 0.75, Math.max(0.75, k * step)), [x, , z] = at(s, 0.35, 0);
      stone.lathe(x, FOOT, z, [[0.95, 0], [0.95, 0.35], [0.74, 0.5], [0.72, 5], [0.6, HEAD - FOOT - 0.9], [0.92, HEAD - FOOT - 0.5], [0.92, HEAD - FOOT]], PALE, 10);
    }
    // The name goes on the side towards the bay
    if (d * Math.max(0, out[0]) > best) { best = d * out[0]; front = { m: at(d / 2, 1, HEAD + 0.95), out }; }
  });
  if (front) name.add('THE FULLERTON HOTEL', front.m, [front.out[0], front.out[2]], 1, '#6b5a34');
  // And again in yellow light on the roof
  if (front) stone.lit.sign('fullerton', [front.m[0] - front.out[0] * 9, 32.4, front.m[2] - front.out[2] * 9], [front.out[0], front.out[2]], 2.6, 1.3);
  g.add(stone.lit.mesh(), lamps.points(), name.mesh());
}
