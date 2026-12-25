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
const STEEL = '#767f82', DARK = '#3d484c', EDGE = '#2f5c4c';

/** Where the seats are along the kerb. One bench for each length of roof that is left beside the panels. */
export const seats = (size: number) => (size === 1 ? [-0.6] : size === 2 ? [-1.95, 0.75] : [-3.9, -1.2, 1.5]);
/** The gap between two bollards that is nearest to a place along the kerb. */
export const gap = (z: number, size: number) => { const n = Math.floor(LONG[size] / 2 / APART); return THREE.MathUtils.clamp(Math.round(z / APART), -n, n) * APART; };
/** Where the pole with the numbers of the services stands: past the end of the roof that buses reach last. */
export const pole = (size: number) => (size > 0 ? { x: -1.1, z: LONG[size] / 2 + 0.45 } : { x: 0, z: 0 });

type Look = { uv?: Uv; glow?: number };
class Kit {
  private parts: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, colour: string, { uv = PLAIN, glow = 0 }: Look = {}) {
    if (g.index) g = g.toNonIndexed();
    const c = new THREE.Color(colour), n = g.getAttribute('position').count, col = new Float32Array(n * 3), t = g.getAttribute('uv');
    for (let i = 0; i < n; i++) { c.toArray(col, i * 3); t.setXY(i, uv[0] + (uv[2] - uv[0]) * t.getX(i), uv[1] + (uv[3] - uv[1]) * t.getY(i)); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n).fill(glow), 1));
    this.parts.push(g);
    return this;
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, colour: string, look?: Look) { return this.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour, look); }
  tube(r: number, h: number, x: number, y: number, z: number, colour: string, look?: Look, sides = 10) { return this.add(new THREE.CylinderGeometry(r, r, h, sides).translate(x, y, z), colour, look); }
  /** A picture that faces the way `turn` points: 0 towards +z, -π/2 towards the road. */
  picture(w: number, h: number, x: number, y: number, z: number, turn: number, uv: Uv, glow: number) { return this.add(new THREE.PlaneGeometry(w, h).rotateY(turn).translate(x, y, z), '#ffffff', { uv, glow }); }
  done() { return mergeGeometries(this.parts); }
}

/** Height of the underside of the roof. It rises towards the road. */
const under = (x: number) => 2.72 - x * 0.09;

/** The roof as a slab that curves down at the back, with its underside, edges and ends. */
function roof(k: Kit, long: number) {
  const N = 7, top: number[] = [], low: number[] = [], h = DEEP / 2;
  for (let i = 0; i <= N; i++) { const x = -h + (DEEP * i) / N, y = under(x) - Math.max(0, x - 0.5) ** 2 * 0.22; top.push(x, y + 0.11); low.push(x, y); }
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
  sheet(top, true, '#c3c9c6', {});
  sheet(low, false, '#eceeea', { glow: 0.42 });
  // The board along the front that carries the name, a gutter behind, and both ends
  k.box(0.07, 0.3, long + 0.08, -h - 0.02, under(-h) + 0.03, 0, EDGE);
  k.box(0.12, 0.13, long + 0.04, h + 0.03, under(h) - 0.12, 0, DARK);
  for (const s of [-1, 1]) {
    const p: number[] = [], z = s * (long / 2 + 0.03);
    for (let i = 0; i < N; i++) {
      const [x0, y0, x1, y1] = low.slice(i * 2, i * 2 + 4), a = [x0, y0 - 0.04, z], b = [x1, y1 - 0.04, z], c = [x1, y1 + 0.14, z], d = [x0, y0 + 0.14, z];
      p.push(...(s > 0 ? [...a, ...b, ...c, ...a, ...c, ...d] : [...a, ...c, ...b, ...a, ...d, ...c]));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2));
    g.computeVertexNormals();
    k.add(g, EDGE);
  }
}

/** A covered stop: curved roof on posts behind the seats, rain screens, a street map, a lit panel, a bin and safety bollards. */
export function shelter(size: number) {
  const k = new Kit(), L = LONG[size], end = L / 2, bays = size === 1 ? 1 : size;
  k.box(DEEP + APRON, FLOOR, L + 1.4, -APRON / 2, FLOOR / 2, 0, '#b9b5ab', { glow: 0.3 });
  // Slabs, a little apart
  for (let z = -end - 0.7 + 1.2; z < end + 0.6; z += 1.2) k.box(DEEP + APRON - 0.02, 0.004, 0.018, -APRON / 2, FLOOR + 0.002, z, '#8d897f');
  roof(k, L);
  const span = (L - 0.7) / bays;
  for (let i = 0; i <= bays; i++) {
    const z = -end + 0.35 + i * span;
    k.box(0.12, 2.39, 0.14, 1.22, FLOOR + 1.195, z, STEEL);
    k.add(new THREE.BoxGeometry(2.45, 0.13, 0.08).rotateZ(-0.09).translate(-0.05, under(-0.05) - 0.16, z), STEEL);
    k.box(0.24, 0.03, 0.26, 1.22, FLOOR + 0.015, z, DARK);
  }
  for (let i = 0; i < bays; i++) {
    const z = -end + 0.35 + (i + 0.5) * span, w = span - 0.22;
    // Rain screens: a solid lower part to lean on, and a pale one above it
    k.box(0.035, 0.75, w, 1.24, FLOOR + 0.68, z, '#8f9b9b').box(0.03, 0.78, w, 1.24, FLOOR + 1.5, z, '#c9d5d6', { glow: 0.15 });
    for (const y of [0.28, 1.08, 1.92]) k.box(0.06, 0.05, w, 1.24, FLOOR + y, z, STEEL);
    k.box(0.12, 0.05, Math.min(1.5, w), -0.15, under(-0.15) - 0.05, z, '#ffffff', { glow: 1.1 });
  }
  for (const z of seats(size)) {
    // Steel seats with arm rests, so that three people sit side by side
    k.box(0.38, 0.05, 1.86, SEAT, FLOOR + 0.43, z, '#a9b0b1', { glow: 0.12 }).box(0.03, 0.09, 1.86, SEAT - 0.18, FLOOR + 0.4, z, STEEL);
    for (const d of [-0.93, -0.31, 0.31, 0.93]) { k.box(0.3, 0.035, 0.035, SEAT, FLOOR + 0.66, z + d, DARK); k.box(0.03, 0.22, 0.03, SEAT - 0.13, FLOOR + 0.55, z + d, DARK); }
    for (const d of [-0.62, 0.62]) k.box(0.1, 0.42, 0.06, SEAT, FLOOR + 0.21, z + d, DARK);
  }
  // Street map, and notices where there is room, over the rain screen
  const board = (z: number, uv: Uv) => k.box(0.05, 1.12, 1.3, 1.17, FLOOR + 1.42, z, DARK).picture(1.2, 1.02, 1.14, FLOOR + 1.42, z, -Math.PI / 2, uv, 0.5);
  board(size === 1 ? 1.15 : size === 2 ? 2.55 : 3.4, CELL.map);
  if (size > 1) board(seats(size)[0], CELL.notices);
  // A lit panel across the end that buses reach first. Flowers, because real advertisements are not ours to copy
  if (size > 1) {
    const z = -end + 0.32;
    k.box(1.24, 1.9, 0.16, 0.38, FLOOR + 1.12, z, DARK).box(1.3, 0.1, 0.24, 0.38, FLOOR + 0.12, z, DARK);
    const [l, b, r, t] = CELL.blooms;
    for (const o of [-1, 1]) k.picture(1.12, 1.72, 0.38, FLOOR + 1.14, z + o * 0.085, o > 0 ? 0 : Math.PI, [l, b, l + (r - l) * 0.33, t], 0.95);
  }
  const bin = end + 0.35;
  k.tube(0.21, 0.82, 0.9, FLOOR + 0.41, -bin, '#3e6b4b').tube(0.225, 0.06, 0.9, FLOOR + 0.85, -bin, '#22282a').box(0.3, 0.12, 0.02, 0.9, FLOOR + 0.68, -bin + 0.215, '#15191b');
  for (let z = -Math.floor(end / APART) * APART - APART / 2; z < end + 0.6; z += APART) if (Math.abs(z) < end + 0.6) {
    k.tube(0.1, 0.92, BOLLARDS, FLOOR + 0.46, z, '#a2a7a5').tube(0.104, 0.12, BOLLARDS, FLOOR + 0.74, z, '#e3b41f', { glow: 0.25 }).tube(0.12, 0.03, BOLLARDS, FLOOR + 0.015, z, DARK);
  }
  // Studs to feel with the feet where the front door opens
  k.box(0.3, 0.012, 1.2, -DEEP / 2 - 0.05, FLOOR + 0.006, 0, '#d9ab2c');
  return k.done();
}

/** Far away: the slab, the roof and what is behind it, one metre long, stretched to size. */
export function distant() {
  const k = new Kit(), h = DEEP / 2;
  k.box(DEEP, FLOOR, 1.1, 0, FLOOR / 2, 0, '#b9b5ab').add(new THREE.BoxGeometry(DEEP, 0.13, 1).rotateZ(-0.09).translate(0, 2.77, 0), '#d5d9d6', { glow: 0.3 }).box(0.07, 0.3, 1, -h, under(-h) + 0.03, 0, EDGE);
  k.box(0.08, 1.7, 0.93, 1.24, FLOOR + 1.1, 0, '#a9b5b5', { glow: 0.2 }).box(0.38, 0.08, 0.7, SEAT, FLOOR + 0.42, 0, STEEL);
  for (const z of [-0.45, 0, 0.45]) k.box(0.12, 2.5, 0.016, 1.22, FLOOR + 1.25, z, STEEL);
  return k.done();
}

/** The pole and the frame of its board. */
export function mast() {
  return new Kit().tube(0.045, 3.1, 0, 1.55, 0, STEEL).tube(0.11, 0.04, 0, FLOOR + 0.02, 0, DARK).box(0.72, 1.02, 0.045, 0.4, 2.42, 0, DARK).done();
}

/** One material for all of it. `map` is the picture sheet that street furniture uses. */
export const paint = (map: THREE.Texture | null) => patch(new THREE.MeshLambertMaterial({ vertexColors: true, map }), 'shelter', {
  vertPars: 'attribute float aGlow; varying float vGlow, vDown;', vert: 'vGlow = aGlow; vDown = max(0., -normal.y);',
  fragPars: 'varying float vGlow, vDown; uniform float uNight;', fragEnd: 'outgoingLight += diffuseColor.rgb * (vGlow * uNight + vDown * .22 * (1. - uNight));',
});

const W = 512, COLS = 4;
/**
 * Names and services of the stops near by, on one picture and in one mesh: the board on the pole, read from both ways along
 * the pavement, and the name on the edge of the roof.
 */
export class Boards {
  readonly mesh: THREE.Mesh;
  private x: CanvasRenderingContext2D; private map: THREE.CanvasTexture;
  private slots: (number | undefined)[];
  private p = new THREE.BufferAttribute(new Float32Array(0), 3); private uv = new THREE.BufferAttribute(new Float32Array(0), 2);

  constructor(readonly most: number) {
    const c = document.createElement('canvas'), n = most * 3 * 6;
    c.width = W * COLS; c.height = W * Math.ceil(most / COLS);
    this.x = c.getContext('2d')!;
    this.map = new THREE.CanvasTexture(c); this.map.colorSpace = THREE.SRGBColorSpace; this.map.anisotropy = 4;
    this.slots = Array(most).fill(undefined);
    this.p = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.uv = new THREE.BufferAttribute(new Float32Array(n * 2), 2);
    const g = new THREE.BufferGeometry().setAttribute('position', this.p).setAttribute('uv', this.uv);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.map, color: '#e4e4e0' }));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
  }

  private draw(slot: number, stop: BusStop, services: string[]) {
    const { x } = this, l = (slot % COLS) * W, t = Math.floor(slot / COLS) * W, font = (weight: number, size: number) => { x.font = `${weight} ${size}px "Helvetica Neue", Arial, sans-serif`; };
    x.save(); x.translate(l, t);
    x.fillStyle = '#f7f7f2'; x.fillRect(0, 0, 308, 440); x.fillStyle = '#1d5b2e'; x.fillRect(0, 0, 308, 112);
    x.fillStyle = '#fff'; x.textAlign = 'left'; x.textBaseline = 'middle';
    font(700, 32); x.fillText(stop.name, 14, 36, 280); font(600, 30); x.fillText(stop.code, 14, 82);
    const cols = services.length > 15 ? 4 : 3, high = Math.min(60, 316 / Math.ceil(services.length / cols));
    x.fillStyle = '#17262c'; x.textAlign = 'center'; font(700, Math.min(cols === 4 ? 30 : 39, high * 0.8));
    services.forEach((s, i) => x.fillText(s, (308 / cols) * ((i % cols) + 0.5), 122 + high * (Math.floor(i / cols) + 0.5), 308 / cols - 8));
    // The strip on the roof: name, then the code
    x.fillStyle = '#1d4a3c'; x.fillRect(0, 448, W, 64); x.fillStyle = '#fff'; x.textAlign = 'left'; font(700, 40); x.fillText(stop.name, 14, 482, 366);
    x.textAlign = 'right'; font(600, 38); x.fillText(stop.code, W - 14, 482);
    x.restore();
    this.map.needsUpdate = true;
  }

  /** Shows these stops, nearest first. Only those that were not shown before are drawn anew. */
  show(near: { stop: BusStop; m: THREE.Matrix4; size: number }[], serve: (id: number) => string[]) {
    const list = near.slice(0, this.most), v = new THREE.Vector3(), H = W * Math.ceil(this.most / COLS), ids = new Set(list.map((s) => s.stop.id));
    let n = 0;
    for (const { stop, m, size } of list) {
      let slot = this.slots.indexOf(stop.id);
      if (slot < 0) { slot = this.slots.findIndex((id) => id === undefined || !ids.has(id)); this.slots[slot] = stop.id; this.draw(slot, stop, serve(stop.id)); }
      const l = (slot % COLS) * W, t = Math.floor(slot / COLS) * W, at = pole(size);
      // Corner at the bottom left as seen from the front, the way to its right, and the part of the picture
      const face = (x: number, y: number, z: number, dx: number, dz: number, w: number, h: number, px: number, py: number, pw: number, ph: number) => {
        for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
          v.set(x + dx * w * a, y + h * b, z + dz * w * a).applyMatrix4(m);
          this.p.setXYZ(n, v.x, v.y, v.z); this.uv.setXY(n++, (l + px + pw * a) / (W * COLS), 1 - (t + py + ph * (1 - b)) / H);
        }
      };
      const { x, z } = at;
      face(x + 0.07, 1.95, z + 0.03, 1, 0, 0.66, 0.94, 1, 1, 306, 438);
      face(x + 0.73, 1.95, z - 0.03, -1, 0, 0.66, 0.94, 1, 1, 306, 438);
      if (size > 0) face(-DEEP / 2 - 0.06, under(-DEEP / 2) - 0.1, -1.05, 0, 1, 2.1, 0.262, 1, 449, W - 2, 62);
    }
    this.mesh.visible = n > 0; this.mesh.geometry.setDrawRange(0, n);
    this.p.needsUpdate = this.uv.needsUpdate = true;
  }
}
