import * as THREE from 'three';
import { bar, box, fuse, loft, mesh, metal, paint, tube } from '../parts';
import { shiny } from '../../engine/reflect';
import type { Air, Model, Motion } from '../types';
import type { Airframe } from './physics';
import type { Frame } from './pilot';
import { line, shell, wider, type Patch, type Piece, type Station } from './shell';

/**
 * The helicopters. They are built by code from the measurements below, stand on their skids at y = 0 with the rotor over the
 * middle and the nose towards -z, and carry no maker's badge: each is a made-up design of a common kind.
 */
export type HelicopterId = 'tourer' | 'bubble' | 'twin';
export interface Coat { name: string; hex: string }
interface Design {
  body: Station[]; square: number; windows: { at: Patch; side?: 1 | -1 }[]; doors: [Patch[0], Patch[0]][]; stripes: Patch[];
  /** Metres: height of the rotor, its radius, width of a blade, and how many. */
  rotor: { y: number; r: number; w: number; n: number; /** Turns a minute. */ rpm: number };
  tail: { x: number; y: number; z: number; r: number; n: number; fan?: boolean };
  cowl?: Station[]; lattice?: boolean; exhausts: [number, number, number][];
  skid: { x: number; z0: number; z1: number; belly: number; cross: [number, number] };
  seats: [x: number, y: number, z: number, who?: 'pilot' | 'guest'][]; panel: { z: number; y: number; w: number };
  /** Second colour, and the cloth of the seats. */
  trim: string; cloth: string;
  eye: [number, number, number]; length: number; height: number; width: number;
  air: Airframe; view: Pick<Frame, 'back' | 'mid' | 'tilt'>; colours: Coat[]; floor: number;
}

const white = { name: 'White', hex: '#dfe2e1' }, red = { name: 'Red', hex: '#a3161a' }, navy = { name: 'Navy', hex: '#15294d' }, yellow = { name: 'Yellow', hex: '#e0a312' }, black = { name: 'Black', hex: '#141619' }, silver = { name: 'Silver', hex: '#a3a9ad' }, sky = { name: 'Sky blue', hex: '#2f7fb8' }, green = { name: 'Green', hex: '#1f5a43' };

const DESIGNS: Record<HelicopterId, Design> = {
  // A light single with a round glass nose, five seats and a slim tail: what most sightseeing flights use
  tourer: {
    square: 0.84, trim: '#e6e8e6', cloth: '#5a3a28', length: 12.6, height: 3.3, width: 2.2, floor: 0.72,
    body: [[-3.08, 0.0, 1.06, 1.04, 1.05], [-3.02, 0.24, 1.28, 0.86, 1.06], [-2.82, 0.5, 1.56, 0.72, 1.09], [-2.42, 0.75, 1.93, 0.61, 1.16], [-1.9, 0.91, 2.25, 0.55, 1.24], [-1.25, 0.99, 2.46, 0.52, 1.3], [-0.4, 1.0, 2.54, 0.52, 1.34], [0.45, 0.96, 2.53, 0.55, 1.38], [1.05, 0.83, 2.45, 0.66, 1.47], [1.65, 0.6, 2.3, 0.9, 1.58], [2.3, 0.38, 2.14, 1.2, 1.67], [3.1, 0.26, 2.06, 1.42, 1.74], [4.6, 0.21, 2.04, 1.56, 1.8], [6.4, 0.165, 2.06, 1.68, 1.87], [7.35, 0.13, 2.08, 1.74, 1.91], [7.62, 0.02, 1.96, 1.88, 1.92]],
    windows: [
      { at: [[-3.01, 0.36], [-2.93, 0.05], [-1.62, 0.05], [-1.42, 0.42], [-1.66, 0.94], [-2.72, 1.14], [-2.96, 0.95]] },
      { at: [[-2.9, 1.42], [-2.5, 1.27], [-2.12, 1.34], [-2.2, 1.68], [-2.62, 1.74]] },
      { at: [[-1.42, 0.98], [-1.27, 0.5], [-0.5, 0.47], [-0.44, 0.96], [-0.52, 1.06], [-1.34, 1.08]] },
      { at: [[-0.32, 0.47], [0.5, 0.5], [0.62, 0.86], [0.5, 1.02], [-0.32, 1.05]] },
      { at: [[-1.28, 0.1], [-0.72, 0.1], [-0.74, 0.34], [-1.18, 0.34]] },
    ],
    doors: [[[-1.52, 1.02], [-1.34, 0.42]], [[-1.34, 0.42], [-0.38, 0.4]], [[-0.38, 0.4], [-0.38, 1.62]], [[-0.38, 1.62], [-1.4, 1.62]], [[-1.4, 1.62], [-1.52, 1.02]], [[-0.38, 0.4], [0.72, 0.43]], [[0.72, 0.43], [0.78, 1.58]], [[0.78, 1.58], [-0.38, 1.62]]],
    stripes: [[[-2.5, 1.2], [-1.2, 1.2], [-1.2, 1.32], [-2.4, 1.3]], [[-1.2, 1.2], [1.0, 1.16], [1.0, 1.38], [-1.2, 1.32]], [[1.0, 1.16], [2.6, 0.7], [3.1, 0.95], [1.0, 1.38]], [[2.6, 0.7], [4.6, -0.1], [5.5, -0.1], [3.1, 0.95]], [[-3.1, 1.86], [1.4, 1.72], [2.4, 2.1], [-3.1, 2.1]]],
    rotor: { y: 3.18, r: 5.35, w: 0.34, n: 3, rpm: 390 }, tail: { x: 0.36, y: 2.1, z: 7.02, r: 0.93, n: 2 },
    cowl: [[-1.15, 0.0, 2.44, 2.4, 2.42], [-1.08, 0.24, 2.6, 2.4, 2.46], [-0.8, 0.42, 2.76, 2.4, 2.5], [-0.2, 0.5, 2.88, 2.4, 2.54], [0.7, 0.52, 2.9, 2.35, 2.52], [1.5, 0.44, 2.74, 2.2, 2.42], [2.2, 0.27, 2.46, 2.05, 2.25], [2.62, 0.05, 2.26, 2.06, 2.14]],
    exhausts: [[0, 2.62, 1.95]], skid: { x: 1.08, z0: -2.15, z1: 1.35, belly: 0.6, cross: [-1.15, 0.62] },
    seats: [[0.46, 0.98, -1.0, 'pilot'], [-0.46, 0.98, -1.0, 'guest'], [0.6, 0.98, 0.12, 'guest'], [0, 0.98, 0.12], [-0.6, 0.98, 0.12, 'guest']], panel: { z: -2.05, y: 1.33, w: 0.86 },
    eye: [0.46, 1.86, -1.16], air: { speed: 68, back: 14, aside: 17, climb: 9, sink: 7.5, push: 5.2, turn: 1.0, pull: 6, nimble: 1, reach: 5.4 }, view: { back: 19, mid: 1.8, tilt: 0.17 },
    colours: [red, white, navy, yellow, sky, black],
  },
  // An old hand: a glass ball in front, an open frame behind, and all of the engine to be seen
  bubble: {
    square: 1, trim: '#26292c', cloth: '#6b1f1c', length: 11.4, height: 2.95, width: 2.3, floor: 0.78, lattice: true,
    body: [[-2.62, 0.0, 1.32, 1.3, 1.31], [-2.56, 0.28, 1.6, 1.02, 1.31], [-2.32, 0.56, 1.9, 0.82, 1.33], [-1.9, 0.76, 2.13, 0.69, 1.35], [-1.4, 0.85, 2.25, 0.64, 1.36], [-0.95, 0.83, 2.23, 0.64, 1.36], [-0.6, 0.76, 2.14, 0.67, 1.36], [-0.44, 0.6, 2.0, 0.74, 1.36], [-0.4, 0.02, 1.4, 1.3, 1.35]],
    windows: [{ at: [[-2.63, -0.1], [-2.63, 1.3], [-2.2, 1.42], [-1.62, 1.36], [-1.42, 0.98], [-1.42, -0.1]] }, { at: [[-1.36, 0.1], [-0.7, 0.1], [-0.68, 0.94], [-0.8, 1.2], [-1.26, 1.24], [-1.36, 0.98]] }],
    doors: [[[-1.39, 0.02], [-1.39, 1.6]], [[-0.62, 0.02], [-0.62, 1.6]], [[-1.39, 1.6], [-0.62, 1.6]]], stripes: [[[-2.7, 1.8], [-0.4, 1.8], [-0.4, 2.1], [-2.7, 2.1]]],
    rotor: { y: 2.86, r: 5.05, w: 0.29, n: 2, rpm: 340 }, tail: { x: 0.24, y: 1.98, z: 6.05, r: 0.86, n: 2 }, exhausts: [],
    skid: { x: 1.12, z0: -1.95, z1: 1.05, belly: 0.74, cross: [-1.2, 0.5] }, seats: [[0.38, 0.98, -0.95, 'pilot'], [-0.38, 0.98, -0.95, 'guest']], panel: { z: -1.98, y: 1.2, w: 0.42 },
    eye: [0.38, 1.84, -1.12], air: { speed: 46, back: 12, aside: 15, climb: 7, sink: 6.5, push: 4.4, turn: 1.25, pull: 5.2, nimble: 1.25, reach: 5.1 }, view: { back: 16.5, mid: 1.6, tilt: 0.2 },
    colours: [yellow, red, silver, sky, green, white],
  },
  // A larger twin with a fan inside its tail, as used for rescue and offshore flights
  twin: {
    square: 0.74, trim: '#e4e6e4', cloth: '#30363b', length: 13.4, height: 3.8, width: 2.5, floor: 0.82,
    body: [[-3.75, 0.0, 1.16, 1.14, 1.15], [-3.68, 0.28, 1.38, 0.95, 1.16], [-3.4, 0.56, 1.64, 0.8, 1.2], [-2.9, 0.82, 2.05, 0.68, 1.28], [-2.3, 1.0, 2.46, 0.62, 1.38], [-1.6, 1.09, 2.7, 0.6, 1.44], [-0.4, 1.11, 2.76, 0.6, 1.46], [0.9, 1.1, 2.76, 0.62, 1.48], [1.6, 0.98, 2.68, 0.76, 1.58], [2.3, 0.66, 2.5, 1.12, 1.78], [3.0, 0.38, 2.34, 1.5, 1.92], [4.4, 0.27, 2.3, 1.72, 2.0], [6.0, 0.22, 2.32, 1.8, 2.06], [6.9, 0.17, 2.36, 1.84, 2.1], [7.4, 0.12, 2.36, 1.9, 2.12], [7.6, 0.02, 2.16, 2.08, 2.12]],
    windows: [
      { at: [[-3.65, 0.34], [-3.56, 0.05], [-2.1, 0.05], [-1.92, 0.4], [-2.16, 0.92], [-3.3, 1.1], [-3.6, 0.95]] }, { at: [[-3.42, 1.4], [-3.0, 1.26], [-2.62, 1.32], [-2.7, 1.64], [-3.14, 1.7]] },
      { at: [[-1.92, 0.96], [-1.76, 0.5], [-1.06, 0.47], [-1.02, 0.98], [-1.12, 1.05], [-1.84, 1.06]] }, { at: [[-0.86, 0.47], [0.0, 0.47], [0.0, 1.03], [-0.86, 1.04]] }, { at: [[0.12, 0.47], [0.98, 0.49], [1.12, 0.86], [1.0, 1.0], [0.12, 1.03]] },
      { at: [[-1.72, 0.1], [-1.16, 0.1], [-1.18, 0.33], [-1.64, 0.33]] },
    ],
    doors: [[[-2.0, 1.02], [-1.82, 0.42]], [[-1.82, 0.42], [-0.96, 0.4]], [[-0.96, 0.4], [-0.96, 1.66]], [[-0.96, 1.66], [-1.86, 1.66]], [[-1.86, 1.66], [-2.0, 1.02]], [[-0.96, 0.4], [1.24, 0.42]], [[1.24, 0.42], [1.24, 1.62]], [[1.24, 1.62], [-0.96, 1.66]]],
    stripes: [[[-3.2, 1.18], [-1.4, 1.14], [-1.4, 1.22], [-3.1, 1.24]], [[-1.4, 1.14], [1.6, 1.12], [1.6, 1.22], [-1.4, 1.22]], [[-1.4, 1.27], [1.6, 1.27], [2.6, 1.0], [2.4, 1.6], [-1.4, 1.6]], [[-3.0, 1.29], [-1.4, 1.27], [-1.4, 1.6], [-2.4, 1.5]], [[2.55, 1.02], [6.2, 0.62], [6.2, 0.9], [2.5, 1.35]], [[-3.8, 1.88], [1.4, 1.78], [2.4, 2.1], [-3.8, 2.1]]],
    rotor: { y: 3.58, r: 5.7, w: 0.36, n: 4, rpm: 380 }, tail: { x: 0, y: 2.5, z: 7.55, r: 0.56, n: 10, fan: true },
    cowl: [[-1.5, 0.0, 2.7, 2.62, 2.66], [-1.4, 0.38, 2.86, 2.6, 2.68], [-1.0, 0.62, 3.05, 2.58, 2.74], [-0.2, 0.76, 3.18, 2.56, 2.78], [0.9, 0.78, 3.18, 2.5, 2.76], [1.8, 0.66, 3.0, 2.4, 2.66], [2.5, 0.42, 2.72, 2.24, 2.48], [3.0, 0.08, 2.46, 2.24, 2.36]],
    exhausts: [[0.4, 2.84, 2.2], [-0.4, 2.84, 2.2]], skid: { x: 1.16, z0: -2.35, z1: 1.55, belly: 0.68, cross: [-1.35, 0.8] },
    seats: [[0.5, 1.1, -1.5, 'pilot'], [-0.5, 1.1, -1.5, 'guest'], [0.68, 1.1, -0.2, 'guest'], [0, 1.1, -0.2], [-0.68, 1.1, -0.2], [0.68, 1.1, 0.8], [0, 1.1, 0.8], [-0.68, 1.1, 0.8, 'guest']], panel: { z: -2.62, y: 1.46, w: 1.0 },
    eye: [0.5, 2.0, -1.68], air: { speed: 74, back: 14, aside: 16, climb: 11, sink: 8, push: 5, turn: 0.85, pull: 6, nimble: 0.82, reach: 5.8 }, view: { back: 21, mid: 2.1, tilt: 0.17 },
    colours: [navy, white, red, yellow, silver, green],
  },
};
export const HELICOPTERS = Object.keys(DESIGNS) as HelicopterId[];
/** The frame and the seat of each, for whoever flies it. */
export const airframe = (id: HelicopterId) => ({ air: DESIGNS[id].air, view: { eye: DESIGNS[id].eye, ...DESIGNS[id].view } satisfies Frame });
/** Measurements in the form that the garage keeps for all vehicles. */
export const CHOPPERS = Object.fromEntries(HELICOPTERS.map((id) => { const d = DESIGNS[id]; return [id, { length: d.length, width: d.width, height: d.height, wheelbase: 2.4, axles: [1.2, -1.2] as [number, number], wheel: 0, eye: d.eye, colours: d.colours }]; })) as Record<HelicopterId, { length: number; width: number; height: number; wheelbase: number; axles: [number, number]; wheel: number; eye: [number, number, number]; colours: Coat[] }>;

/** Paint as on aircraft: it shines, but does not turn pale against a bright sky. */
const lacquered = (color: string) => shiny(new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.08 }), 0.42);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Streaks of turning blades, brighter towards the tips, for a disc that turns too fast for the eye. */
function smear(blades: number) {
  const c = document.createElement('canvas'), n = 256;
  c.width = c.height = n;
  const x = c.getContext('2d')!, img = x.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = (i - n / 2 + 0.5) / (n / 2), v = (j - n / 2 + 0.5) / (n / 2), r = Math.hypot(u, v), a = Math.atan2(v, u), k = ((a / (Math.PI * 2)) * blades + 4) % 1;
    // Each blade trails off behind itself
    const s = 0.2 + 0.8 * Math.max(0, 1 - Math.min(k, 1 - k) * 3.2) ** 2, edge = Math.max(0, Math.min(1, (0.995 - r) * 14)) * Math.min(1, r * 9);
    img.data.set([255, 255, 255, 255 * edge * (0.1 + 0.42 * s)], (j * n + i) * 4);
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}
const smears = new Map<number, THREE.Texture>();
const disc = (r: number, blades: number, cone: number) => {
  let map = smears.get(blades);
  if (!map) smears.set(blades, (map = smear(blades)));
  const g = new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, (Math.hypot(p.getX(i), p.getZ(i)) / r) ** 1.4 * cone);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, color: '#23282c', transparent: true, depthWrite: false, opacity: 0, side: THREE.DoubleSide, forceSinglePass: true }));
};

/** Somebody with a headset, sitting. `y` is the top of the seat. */
function person(g: THREE.Group, x: number, y: number, z: number, pilot: boolean, k: number) {
  const skin = paint(['#c58f6b', '#8a5a3c', '#e0b290', '#a9724c'][k % 4]), shirt = paint(pilot ? '#e4e6e6' : ['#39597a', '#8b3f36', '#5c7a4a', '#c79a3c'][k % 4]), legs = paint(pilot ? '#1e232b' : '#3a3f47'), dark = paint('#1a1c1f'), hair = paint(['#17120f', '#241a14', '#100e0d'][k % 3]);
  const ring = (yy: number, w: number, d: number, zz: number) => Array.from({ length: 12 }, (_, i) => { const a = (-i / 12) * Math.PI * 2; return [x + Math.cos(a) * w, yy, zz + Math.sin(a) * d] as [number, number, number]; });
  g.add(loft([ring(y, 0.17, 0.13, z + 0.02), ring(y + 0.2, 0.16, 0.115, z + 0.05), ring(y + 0.42, 0.2, 0.12, z + 0.08), ring(y + 0.52, 0.17, 0.09, z + 0.08), ring(y + 0.57, 0.065, 0.06, z + 0.07)], shirt, { closed: true }));
  g.add(mesh(new THREE.SphereGeometry(0.105, 14, 12), skin, x, y + 0.72, z + 0.04), mesh(new THREE.SphereGeometry(0.113, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, x, y + 0.735, z + 0.055, 0.35), bar(V(x, y + 0.55, z + 0.065), V(x, y + 0.64, z + 0.05), 0.05, skin));
  for (const s of [1, -1]) {
    g.add(mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.035, 12).rotateZ(Math.PI / 2), dark, x + s * 0.115, y + 0.715, z + 0.045));
    const hand = pilot ? (s > 0 ? V(x + 0.05, y + 0.2, z - 0.34) : V(x - 0.3, y + 0.1, z - 0.2)) : V(x + s * 0.09, y + 0.12, z - 0.24), elbow = V(x + s * 0.25, y + 0.2, z - 0.02);
    g.add(bar(V(x + s * 0.19, y + 0.48, z + 0.08), elbow, 0.05, shirt, 0.042), bar(elbow, hand, 0.04, pilot ? shirt : skin, 0.032), mesh(new THREE.SphereGeometry(0.042, 10, 8), skin, hand.x, hand.y, hand.z));
    const knee = V(x + s * 0.13, y + 0.12, z - 0.42);
    g.add(bar(V(x + s * 0.09, y + 0.07, z), knee, 0.078, legs, 0.06), bar(knee, V(x + s * 0.12, y - 0.27, z - 0.58), 0.055, legs, 0.045), box(0.09, 0.07, 0.24, dark, x + s * 0.12, y - 0.26, z - 0.62));
  }
  g.add(tube([[x - 0.115, y + 0.73, z + 0.045], [x, y + 0.85, z + 0.05], [x + 0.115, y + 0.73, z + 0.045]], 0.011, dark, 12), bar(V(x - 0.115, y + 0.69, z + 0.02), V(x - 0.04, y + 0.655, z - 0.085), 0.005, dark));
}

/** The instruments: two screens drawn as in a modern cockpit. Redrawn a few times a second while somebody sits there. */
function screens(d: Design) {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, map = new THREE.CanvasTexture(c);
  c.width = 768; c.height = 320;
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const font = (s: number) => { x.font = `600 ${s}px "Bricolage Grotesque Variable", Arial, sans-serif`; };
  const show = (m: Motion, a: Air, pitch: number, roll: number) => {
    x.fillStyle = '#07090b'; x.fillRect(0, 0, 768, 320);
    // Attitude, with the speed on the left and the height on the right
    x.save(); x.beginPath(); x.rect(8, 8, 368, 304); x.clip(); x.translate(192, 150); x.rotate(roll);
    const y = pitch * 260;
    x.fillStyle = '#2873b8'; x.fillRect(-400, -500, 800, 500 + y); x.fillStyle = '#6b4a2b'; x.fillRect(-400, y, 800, 500); x.fillStyle = '#fff'; x.fillRect(-400, y - 1.5, 800, 3);
    for (const k of [-20, -10, 10, 20]) { const w = k % 20 ? 34 : 52, q = y - (k * Math.PI * 260) / 180; x.fillRect(-w, q - 1, w * 2, 2); }
    x.restore();
    x.strokeStyle = '#ffd23c'; x.lineWidth = 6; x.beginPath(); x.moveTo(126, 150); x.lineTo(170, 150); x.lineTo(192, 166); x.lineTo(214, 150); x.lineTo(258, 150); x.stroke();
    const tape = (left: number, v: number, unit: string) => { x.fillStyle = 'rgba(5,8,12,.62)'; x.fillRect(left, 8, 76, 304); x.fillStyle = '#000'; x.fillRect(left, 126, 76, 48); x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(left, 126, 76, 48); x.fillStyle = '#fff'; x.textAlign = 'center'; font(32); x.fillText(String(Math.round(v)), left + 38, 161); font(17); x.fillText(unit, left + 38, 34); };
    tape(8, m.speed * 3.6, 'km/h'); tape(300, a.altitude, 'm');
    // Compass rose
    x.save(); x.translate(572, 160); x.strokeStyle = '#9fb2bf'; x.lineWidth = 2; x.beginPath(); x.arc(0, 0, 126, 0, 7); x.stroke(); x.save(); x.rotate(-a.heading);
    x.textAlign = 'center'; for (let k = 0; k < 36; k++) { x.fillStyle = '#cfdbe3'; x.fillRect(-1, -126, 2, k % 3 ? 9 : 17); if (k % 9 === 0) { font(26); x.fillStyle = k ? '#fff' : '#ff6a4d'; x.fillText('NESW'[k / 9], 0, -84); } x.rotate(Math.PI / 18); }
    x.restore(); x.fillStyle = '#ffd23c'; x.beginPath(); x.moveTo(0, -24); x.lineTo(13, 20); x.lineTo(0, 11); x.lineTo(-13, 20); x.fill(); x.fillStyle = '#7fe07a'; font(20); x.textAlign = 'left'; x.fillText(`N ${Math.round(a.rotor * 100)}%`, -186, -122); x.fillText(`TQ ${Math.round(a.pull * 62)}%`, 108, -122); x.fillStyle = '#7fc8ff'; x.fillText(`${a.climb >= 0 ? '+' : '−'}${Math.abs(a.climb).toFixed(1)} m/s`, 96, 142); x.restore();
    map.needsUpdate = true;
  };
  const g = new THREE.PlaneGeometry(d.panel.w * 0.9, (d.panel.w * 0.9 * 320) / 768);
  return { map, show, face: new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, toneMapped: false })) };
}

/** Seats, panel, sticks and people. */
function cabin(d: Design, people: boolean) {
  const g = new THREE.Group(), cloth = paint(d.cloth, { shininess: 12 }), dark = paint('#25282b', { shininess: 12 }), grey = paint('#4b5054'), carpet = paint('#33373a', { shininess: 4 });
  const z0 = d.body[2][0] + 0.2, z1 = Math.max(...d.seats.map((s) => s[2])) + 0.5, w = d.skid.x * 1.5;
  g.add(box(w, 0.05, z1 - z0 - 0.5, carpet, 0, d.floor - 0.02, (z0 + z1) / 2 + 0.25));
  d.seats.forEach(([x, y, z, who], i) => {
    g.add(box(0.46, 0.13, 0.48, cloth, x, y - 0.06, z - 0.02), mesh(new THREE.BoxGeometry(0.46, 0.66, 0.12, 1, 1, 1), cloth, x, y + 0.31, z + 0.27, 0.14), mesh(new THREE.BoxGeometry(0.26, 0.16, 0.09), cloth, x, y + 0.74, z + 0.34, 0.14), box(0.4, y - d.floor - 0.1, 0.36, dark, x, (y + d.floor) / 2 - 0.06, z));
    for (const s of [1, -1]) g.add(box(0.03, 0.5, 0.012, dark, x + s * 0.11, y + 0.32, z + 0.175));
    if (who && people) person(g, x, y, z + 0.05, who === 'pilot', i);
    // Cyclic between the knees, collective by the left hand, pedals
    if (i < 2) g.add(tube([[x, d.floor, z - 0.42], [x, y - 0.02, z - 0.44], [x + 0.03, y + 0.16, z - 0.35], [x + 0.05, y + 0.24, z - 0.34]], 0.014, dark, 12), mesh(new THREE.CylinderGeometry(0.02, 0.018, 0.12, 10), dark, x + 0.05, y + 0.27, z - 0.34), bar(V(x - 0.3, y - 0.12, z + 0.1), V(x - 0.3, y + 0.1, z - 0.25), 0.016, dark), box(0.08, 0.1, 0.02, grey, x - 0.1, d.floor + 0.12, z - 0.86), box(0.08, 0.1, 0.02, grey, x + 0.1, d.floor + 0.12, z - 0.86));
  });
  const { z, y, w: pw } = d.panel, h = (pw * 0.9 * 320) / 768;
  g.add(mesh(new THREE.BoxGeometry(pw, h + 0.07, 0.09), dark, 0, y - h / 2, z, -0.24), mesh(new THREE.BoxGeometry(pw + 0.08, 0.025, 0.2), dark, 0, y + 0.055, z + 0.015), box(0.2, y - h - d.floor, 0.26, dark, 0, (y - h + d.floor) / 2, z + 0.02));
  return g;
}

/** Everything that does not turn, with the lacquer apart so that it can change colour. */
function assemble(id: HelicopterId, colour: string) {
  const d = DESIGNS[id], root = new THREE.Group(), still = new THREE.Group();
  const lacquer = lacquered(colour), trim = lacquered(d.trim), seal = paint('#0c0d0e', { shininess: 30 }), dark = paint('#1a1c1e', { shininess: 25 }), steel = metal('#8b9196', 0.35), lined = paint('#8f9498', { shininess: 8 });
  const glass = shiny(new THREE.MeshStandardMaterial({ color: '#10181c', roughness: 0.04, metalness: 0.35, transparent: true, opacity: 0.4, depthWrite: false }));
  const openings: Piece[] = d.windows.map((w) => ({ kind: 'glass', ...w }));
  const skin = shell(d.body, [...openings, ...d.windows.map((w) => ({ ...w, kind: 'seal', at: wider(w.at, 0.022) })), ...(d.lattice ? [] : [{ kind: 'seal', at: [[-9, -0.1], [d.body[5][0], -0.1], [d.body[5][0], 0.015], [-9, 0.015]] as Patch }]), ...d.doors.map(([a, b]) => ({ kind: 'seal', at: line(a, b) })), ...d.stripes.map((at) => ({ kind: 'trim', at }))], { square: d.square });
  const add = (kind: string, m: THREE.Material) => { const g = skin.get(kind); if (g) still.add(new THREE.Mesh(g, m)); };
  add('hull', lacquer); add('trim', trim); add('seal', seal);
  // The inside of the same skin, with the same holes
  const inside = shell(d.body.filter((s) => s[0] < 1.7), openings, { square: d.square, inward: 0.035, flip: true, along: 46, round: 16 }).get('hull')!;
  still.add(new THREE.Mesh(inside, lined));
  const panes = new THREE.Mesh(skin.get('glass')!, glass);
  if (d.cowl) {
    const z = d.cowl[2][0], back = d.cowl[d.cowl.length - 1][0];
    const cowl = shell(d.cowl, [{ kind: 'seal', at: [[z + 0.1, 0.55], [z + 0.55, 0.5], [z + 0.6, 1.0], [z + 0.12, 1.0]] }, ...[0, 1, 2, 3, 4].map((i) => ({ kind: 'seal', at: line([back - 2.2 + i * 0.13, 0.62], [back - 2.12 + i * 0.13, 1.0], 0.045) })), { kind: 'trim', at: [[z - 1, -0.1], [back - 0.7, -0.1], [back - 1.1, 0.4], [z + 0.7, 0.36]] as Patch }], { along: 40, round: 14, square: 0.8 });
    for (const [k, m] of [['hull', lacquer], ['seal', seal], ['trim', trim]] as const) if (cowl.get(k)) still.add(new THREE.Mesh(cowl.get(k)!, m));
  }
  for (const [x, y, z] of d.exhausts) still.add(bar(V(x, y - 0.06, z - 0.5), V(x * 1.25, y + 0.05, z + 0.32), 0.13, steel, 0.15), mesh(new THREE.CircleGeometry(0.135, 16), dark, x * 1.255, y + 0.052, z + 0.325, -0.12));
  // ---- skids: two runners, turned up in front, on two bent tubes
  const s = d.skid;
  for (const q of [1, -1]) {
    still.add(tube([[q * s.x, 0.34, s.z0 - 0.42], [q * s.x, 0.14, s.z0 - 0.2], [q * s.x, 0.055, s.z0 + 0.1], [q * s.x, 0.05, s.z0 + 0.6], [q * s.x, 0.05, s.z1]], 0.045, dark, 40), mesh(new THREE.BoxGeometry(0.16, 0.02, 0.5), dark, q * (s.x - 0.05), 0.42, s.cross[0] - 0.05));
    still.add(bar(V(q * (s.x - 0.05), 0.42, s.cross[0]), V(q * s.x, 0.08, s.cross[0]), 0.018, dark));
  }
  for (const z of s.cross) still.add(tube([[s.x, 0.07, z], [s.x * 0.94, 0.34, z], [s.x * 0.62, s.belly, z], [0, s.belly + 0.04, z], [-s.x * 0.62, s.belly, z], [-s.x * 0.94, 0.34, z], [-s.x, 0.07, z]], 0.038, dark, 40));
  // ---- mast
  const r = d.rotor;
  still.add(bar(V(0, r.y - 0.75, 0), V(0, r.y + 0.05, 0), 0.075, steel), mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.05, 24), dark, 0, r.y - 0.34, 0));
  const t = d.tail;
  if (d.lattice) {
    // ---- an open frame of tubes, the engine behind the cabin, and a tank on either side
    const n = 9, z0 = 0.35, z1 = t.z - 0.15, at = (i: number, c: number) => { const k = i / n, w = 0.34 * (1 - k) + 0.05, a = (c * Math.PI * 2) / 3; return V(Math.sin(a) * w, 1.45 + 0.42 * k + Math.cos(a) * w * 1.1, z0 + (z1 - z0) * k); };
    for (let c = 0; c < 3; c++) { still.add(bar(at(0, c), at(n, c), 0.022, lacquer, 0.018)); for (let i = 0; i < n; i++) still.add(bar(at(i, c), at(i + 1, c + 1), 0.011, lacquer), bar(at(i, c), at(i, c + 1), 0.011, lacquer)); }
    still.add(bar(V(0, 1.9, 0.2), V(0, t.y, t.z - 0.05), 0.022, steel));
    for (const q of [1, -1]) {
      still.add(mesh(new THREE.CapsuleGeometry(0.27, 0.62, 6, 20).rotateX(Math.PI / 2), lacquer, q * 0.62, 2.12, 0.18), box(0.02, 0.56, 0.03, trim, q * 0.62, 2.12, 0.05), box(0.02, 0.56, 0.03, trim, q * 0.62, 2.12, 0.35));
      for (let i = 0; i < 3; i++) { const z = -0.12 + i * 0.26; still.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 14).rotateZ(Math.PI / 2), steel, q * 0.36, 1.12, z)); for (let k = 0; k < 5; k++) still.add(mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.012, 14).rotateZ(Math.PI / 2), steel, q * (0.25 + k * 0.05), 1.12, z)); }
      still.add(tube([[q * 0.4, 1.0, -0.15], [q * 0.44, 0.86, 0.2], [q * 0.4, 0.84, 0.75], [q * 0.4, 0.88, 1.05]], 0.05, steel, 20), bar(V(q * 0.5, 0.7, -0.5), V(q * 0.3, 1.8, 0.35), 0.022, lacquer), bar(V(q * 0.5, 0.7, 0.5), V(q * 0.3, 1.45, 0.35), 0.022, lacquer), bar(V(q * 0.2, 2.1, -0.45), V(q * 0.05, r.y - 0.4, 0), 0.02, steel));
      still.add(bar(V(q * 0.45, 0.74, -0.6), V(q * 0.45, 0.74, 0.7), 0.026, lacquer));
    }
    still.add(mesh(new THREE.BoxGeometry(0.44, 0.5, 0.85), dark, 0, 1.06, 0.15), mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.6, 20), steel, 0, 1.6, 0.05), box(1.5, 0.03, 0.4, lacquer, 0, 1.72, 4.6), tube([[0, 1.62, t.z - 0.3], [0, 0.95, t.z - 0.1], [0, 0.75, t.z + 0.35], [0, 1.0, t.z + 0.85]], 0.018, steel, 16));
    still.add(box(0.05, 0.05, 0.3, steel, t.x / 2, t.y, t.z), bar(V(0, t.y, t.z), V(t.x, t.y, t.z), 0.05, steel));
  } else {
    // ---- fins
    const fin = (p: [number, number][], thick: number, m: THREE.Material) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([z, y]) => new THREE.Vector2(z, y))), { depth: thick * 0.4, bevelEnabled: true, bevelThickness: thick * 0.3, bevelSize: thick * 0.45, bevelSegments: 2 }); return new THREE.Mesh(g.translate(0, 0, -thick * 0.2).rotateY(-Math.PI / 2), m); };
    if (t.fan) {
      const ring = new THREE.Shape(); ring.moveTo(-0.95, -0.42); ring.lineTo(-0.5, -0.72); ring.lineTo(0.1, -0.86); ring.lineTo(0.55, -0.5); ring.lineTo(0.72, 0.15); ring.lineTo(1.05, 1.2); ring.lineTo(0.62, 1.24); ring.lineTo(0.05, 0.72); ring.lineTo(-0.55, 0.4); ring.lineTo(-1.1, -0.1);
      const hole = new THREE.Path(); hole.absarc(0, 0, t.r + 0.03, 0, Math.PI * 2, true); ring.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(ring, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 3, curveSegments: 28 }).translate(0, 0, -0.09).rotateY(-Math.PI / 2);
      const sh = mesh(g, lacquer, 0, t.y - 0.18, t.z);
      still.add(sh); for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5 + 0.2; still.add(bar(V(-0.08, t.y - 0.18 + Math.cos(a) * 0.1, t.z + Math.sin(a) * 0.1), V(-0.08, t.y - 0.18 + Math.cos(a) * (t.r + 0.04), t.z + Math.sin(a) * (t.r + 0.04)), 0.022, dark)); }
    } else {
      const z = t.z;
      still.add(fin([[z - 0.35, 2.02], [z + 0.25, 3.12], [z + 0.62, 3.12], [z + 0.5, 2.02]], 0.07, lacquer), fin([[z - 0.2, 1.8], [z + 0.42, 1.8], [z + 0.62, 1.12], [z + 0.36, 1.1]], 0.06, trim));
      still.add(bar(V(0, t.y, t.z), V(t.x - 0.02, t.y, t.z), 0.07, dark), tube([[0, 1.3, z + 0.3], [0, 1.06, z + 0.36], [0, 0.98, z + 0.66]], 0.016, steel, 10));
      still.add(mesh(new THREE.BoxGeometry(0.1, 0.02, 3.6), steel, 0, 2.12, 4.6));
    }
    const wing = new THREE.CapsuleGeometry(0.035, 2.3, 4, 12).rotateZ(Math.PI / 2); wing.scale(1, 1, 5.2);
    still.add(mesh(wing, t.fan ? lacquer : trim, 0, t.fan ? 2.08 : 1.86, t.z - 1.55));
    for (const q of [1, -1]) if (t.fan) still.add(mesh(new THREE.BoxGeometry(0.03, 0.62, 0.42), trim, q * 1.18, 2.12, t.z - 1.5));
  }
  still.add(cabin(d, true));
  root.add(still);
  fuse(still, [lacquer]);
  panes.renderOrder = 1; root.add(panes);
  still.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  return { d, root, lacquer, glass, panes, skin, openings, lined };
}

/** The main rotor and the one at the tail: blades that can be seen while they are slow, and a shimmer when they are not. */
function rotors(d: Design) {
  const top = new THREE.Group(), end = new THREE.Group(), dark = paint('#2b2f33', { shininess: 30 }), tip = paint('#d8b320'), steel = metal('#777d82', 0.35), r = d.rotor, t = d.tail;
  const blades = new THREE.Group(), hub = new THREE.Group();
  for (let i = 0; i < r.n; i++) {
    const b = new THREE.Group(), g = new THREE.BoxGeometry(r.r - 0.75, 0.035, r.w, 12, 1, 2).translate((r.r - 0.75) / 2 + 0.75, 0, 0), p = g.getAttribute('position');
    // At rest a blade hangs down towards its end, twists a little, and is thinner behind
    for (let k = 0; k < p.count; k++) { const x = p.getX(k), u = x / r.r, z = p.getZ(k); p.setXYZ(k, x, p.getY(k) * (z > 0 ? 0.35 : 1) + z * (0.14 - 0.16 * u), z * (u > 0.96 ? 0.72 : 1)); }
    g.computeVertexNormals();
    b.add(new THREE.Mesh(g, dark), mesh(new THREE.BoxGeometry(0.16, 0.042, r.w * 0.9), tip, r.r - 0.34, -0.005, 0), mesh(new THREE.BoxGeometry(0.62, 0.075, 0.13), steel, 0.5, 0, 0));
    b.rotation.y = (i * Math.PI * 2) / r.n; blades.add(b);
  }
  hub.add(mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.12, 20), steel), mesh(new THREE.SphereGeometry(0.17, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0, 0.05, 0));
  for (let i = 0; i < r.n; i++) { const a = (i * Math.PI * 2) / r.n + 0.22; hub.add(bar(V(Math.cos(a) * 0.19, -0.3, -Math.sin(a) * 0.19), V(Math.cos(a) * 0.24, -0.02, -Math.sin(a) * 0.24), 0.014, steel)); }
  if (d.lattice) hub.add(bar(V(0, 0.02, -0.95), V(0, 0.02, 0.95), 0.016, steel), mesh(new THREE.SphereGeometry(0.06, 10, 8), steel, 0, 0.02, 0.95), mesh(new THREE.SphereGeometry(0.06, 10, 8), steel, 0, 0.02, -0.95));
  fuse(blades); fuse(hub);
  const spinTop = new THREE.Group(), haze = disc(r.r, r.n, 0.34);
  spinTop.add(blades, hub); top.add(spinTop, haze); top.position.y = r.y;
  const small = new THREE.Group();
  for (let i = 0; i < t.n; i++) { const b = new THREE.Group(); b.add(mesh(new THREE.BoxGeometry(0.02, t.r - 0.1, t.fan ? 0.07 : 0.17), t.fan ? steel : dark, 0, t.r / 2 + 0.05, 0, 0, 0.25)); if (!t.fan) b.add(mesh(new THREE.BoxGeometry(0.022, 0.09, 0.172), tip, 0, t.r - 0.09, 0, 0, 0.25)); b.rotation.x = (i * Math.PI * 2) / t.n; small.add(b); }
  small.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 14).rotateZ(Math.PI / 2), steel)); fuse(small);
  const mist = disc(t.r, t.fan ? 5 : t.n, 0); mist.rotation.z = Math.PI / 2;
  end.add(small, mist); end.position.set(t.x, t.fan ? t.y - 0.18 : t.y, t.z);
  let a = 0, seen = 0;
  return {
    top, end, haze,
    turn(rotor: number, pull: number, dt: number) {
      // The eye sees slow beats in a fast rotor, so the shimmer turns much slower than the blades would
      const fast = THREE.MathUtils.smoothstep(rotor, 0.22, 0.62), rate = (rotor * r.rpm * Math.PI * 2) / 60;
      a += rate * dt; seen += (1 - fast) * rate * dt * 0.35 + fast * dt * 7.5;
      spinTop.rotation.y = a; haze.rotation.y = seen; small.rotation.x = a * 5.2; mist.rotation.x = -seen * 1.7;
      blades.visible = fast < 0.97; small.visible = fast < 0.97 || !!t.fan;
      (haze.material as THREE.MeshBasicMaterial).opacity = fast * 0.62; (mist.material as THREE.MeshBasicMaterial).opacity = fast * (t.fan ? 0.4 : 0.6);
      haze.visible = mist.visible = fast > 0.01;
      // Pulling hard bends the blades up into a cone, and at rest they droop
      haze.scale.y = 0.25 + 0.75 * pull; blades.rotation.set(0, 0, 0);
      for (const b of blades.children) if (!(b as THREE.Mesh).isMesh) b.rotation.z = 0;
      blades.position.y = -0.1 * (1 - Math.min(1, rotor * 1.6));
    },
  };
}

/** A lamp that can be seen from afar: a soft round light that always faces the camera. */
let flare: THREE.Texture | undefined;
function lamp(colour: string, size: number, x: number, y: number, z: number) {
  if (!flare) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, k = g.createRadialGradient(32, 32, 0, 32, 32, 32); k.addColorStop(0, 'rgba(255,255,255,1)'); k.addColorStop(0.12, 'rgba(255,255,255,.9)'); k.addColorStop(0.3, 'rgba(255,255,255,.22)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(0, 0, 64, 64); flare = new THREE.CanvasTexture(c); }
  const o = mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: flare, color: colour, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }), x, y, z), at = new THREE.Vector3(), turn = new THREE.Quaternion(), scale = new THREE.Vector3();
  o.onBeforeRender = (_r, _s, cam) => { o.matrixWorld.decompose(at, turn, scale); o.matrixWorld.compose(at, cam.getWorldQuaternion(turn), scale); };
  o.renderOrder = 2;
  return o;
}

/** A helicopter on its own, for a card or a showroom. `userData.paint(hex)` changes its colour. */
export function helicopterShape(id: HelicopterId, colour: string) {
  const { d, root, lacquer } = assemble(id, colour), r = rotors(d);
  r.turn(0, 0, 0); root.add(r.top, r.end);
  root.userData.paint = (hex: string) => lacquer.color.set(hex);
  root.userData.dispose = () => root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  return root;
}

/** The one the user flies. */
export function helicopterModel(id: HelicopterId, colour: string): Model {
  const { d, root, lacquer, openings } = assemble(id, colour), craft = new THREE.Group(), r = rotors(d), t = d.tail;
  // `craft` shivers inside `root`, which Travel puts into the scene
  craft.add(...root.children, r.top, r.end); root.add(craft);
  const side = d.tail.fan ? [1.2, 2.1, t.z - 1.5] : d.lattice ? [0.62, 2.42, 0.2] : [1.02, 1.34, -0.4];
  const lamps = { red: lamp('#ff2a1c', 0.9, -side[0], side[1], side[2]), green: lamp('#22ff7a', 0.9, side[0], side[1], side[2]), white: lamp('#ffffff', 0.8, 0, t.y - 0.3, t.z + 0.6), beacon: lamp('#ff3020', 1.8, 0, d.skid.belly - 0.08, 0.2), strobe: lamp('#ffffff', 2, 0, d.lattice ? 2.1 : t.y + 1.05, t.z + 0.35), nose: lamp('#fff3d6', 1.5, 0, d.body[3][3] + 0.02, d.body[3][0]) };
  craft.add(...Object.values(lamps));
  // ---- from the seat: the same cabin without its pilot, and the skin from inside
  const cockpit = new THREE.Group(), room = new THREE.Group(), dark = paint('#7d8387', { shininess: 8, emissive: '#1d2022' }), seal = paint('#0c0d0e', { shininess: 30 }), lit = screens(d), roof = rotors(d);
  room.add(new THREE.Mesh(shell(d.body.filter((s) => s[0] < 1.7), [...openings, ...openings.map((w) => ({ ...w, kind: 'seal', at: wider(w.at, 0.03) }))], { square: d.square, inward: 0.03, flip: true, along: 60, round: 20 }).get('hull')!, dark));
  const rim = shell(d.body.filter((s) => s[0] < 1.7), [...openings, ...openings.map((w) => ({ ...w, kind: 'seal', at: wider(w.at, 0.03) }))], { square: d.square, inward: 0.03, flip: true, along: 60, round: 20 }).get('seal'); if (rim) room.add(new THREE.Mesh(rim, seal));
  room.add(cabin({ ...d, seats: d.seats.map(([x, y, z, who], i) => (i ? [x, y, z, i === 1 ? who : undefined] : [x, y, z])) }, true));
  // A compass on the windscreen frame, and a map pocket
  room.add(mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 14), seal, 0, d.panel.y + 0.13, d.panel.z + 0.02));
  fuse(room);
  lit.face.position.set(0, d.panel.y - (d.panel.w * 0.9 * 320) / 768 / 2, d.panel.z + 0.052); lit.face.rotation.x = -0.24;
  roof.top.children[0].visible = false; roof.top.position.y = d.rotor.y;
  cockpit.add(room, lit.face, roof.top);
  root.userData.paint = (hex: string) => lacquer.color.set(hex);
  root.userData.dispose = () => { for (const o of [root, cockpit]) o.traverse((q) => { if (q instanceof THREE.Mesh) q.geometry.dispose(); }); lit.map.dispose(); };
  let next = 0;
  return {
    root, cockpit,
    update(m, dt) {
      const a = m.air; if (!a) return;
      r.turn(a.rotor, a.pull, dt);
      if (cockpit.visible) { roof.turn(a.rotor, a.pull, dt); roof.top.children[0].visible = a.rotor < 0.6; if (m.time > next) { next = m.time + 0.08; lit.show(m, a, root.parent?.rotation.x ?? 0, -cockpit.rotation.z); } }
      // The whole craft trembles with its engine, more when it works hard
      const k = a.rotor * (0.55 + 0.45 * a.pull) * 0.0045;
      craft.position.set(Math.sin(m.time * 71) * k * 0.6, Math.sin(m.time * 83 + 1) * k, 0); craft.rotation.z = Math.sin(m.time * 59) * k * 0.35;
      const on = a.rotor > 0.05 ? 1 : 0, dim = on * (0.32 + 0.68 * m.night), flash = (m.time % 1.15) < 0.055 || Math.abs((m.time % 1.15) - 0.16) < 0.03 ? 1 : 0, pulse = Math.max(0, Math.sin(m.time * 3.6)) ** 6;
      const put = (o: THREE.Mesh, v: number) => { (o.material as THREE.MeshBasicMaterial).opacity = v; o.visible = v > 0.01; };
      put(lamps.red, dim); put(lamps.green, dim); put(lamps.white, dim); put(lamps.beacon, on * pulse * (0.45 + 0.55 * m.night)); put(lamps.strobe, on * flash * (0.3 + 0.7 * m.night)); put(lamps.nose, on * m.night * 0.9);
    },
  };
}
