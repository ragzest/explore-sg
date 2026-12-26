import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ALONE, CARS, carBody, decal, driver, skin, type Spec } from '../city/traffic/car';
import { lacquerFor } from '../city/traffic/materials';
import { PAINT, TYRE, box as block, detail, look, pebble, rolls, type Look } from '../city/traffic/shapes';
import { CYCLES, cycleModel, cycleShape, type CycleId } from './cycles';
import { CHOPPERS, helicopterModel, helicopterShape, type HelicopterId } from './flight/helicopter';
import { bar, beam, box, fuse, mesh, paint, plate } from './parts';
import type { Model } from './types';

/**
 * The vehicles that a user can choose: the cars are here, the bicycles in cycles.ts. Each car is built by code when it is chosen, from the measurements below, with a picture for
 * its lamps, grille and gaps that nobody else needs to load. All designs are made up and carry no maker's badge.
 */
export type CarId = 'sedan' | 'comfort' | 'luxury' | 'suv' | 'ev' | 'taxi' | 'premium-taxi';
export interface Paint { name: string; hex: string }
interface Rim { spokes: number; /** width at the hub and the rim, and how far each leans, as parts of the wheel */ w: [number, number]; lean: number; pairs?: boolean; colour: string; cover?: boolean }
interface Design { spec: Spec; rim: Rim; dash: string; strip: string; tall: number; sign?: boolean; meter?: boolean; tablet?: boolean; colours: Paint[] }

/** A longer, lower family saloon with a wide mouth under slim lamps. */
const comfort: Spec = {
  F: 2.45, B: 2.45, W: 0.92, sill: 0.19, round: [0.64, 0.4], axles: [1.51, -1.32], r: 0.345, cloth: '#2b2c2e',
  shoulder: [[2.45, 0.69], [2.32, 0.76], [2.0, 0.84], [1.5, 0.895], [1.1, 0.925], [0, 0.945], [-1, 0.975], [-1.7, 1.02], [-2.2, 1.055], [-2.45, 1.05]],
  nose: [[0, 0.12], [0.16, 0.02], [0.4, 0], [0.6, 0.025], [0.82, 0.09], [1, 0.2]], tail: [[0, 0.15], [0.2, 0.02], [0.42, 0], [0.6, 0.04], [0.93, 0.025], [1, 0.05]],
  foot: { f: 1.27, b: -2.1, w: 0.85, cf: 0.36, cb: 0.32 }, roof: { f: 0.26, b: -1.02, w: 0.635, cf: 0.15, cb: 0.15, h: 1.445 },
  panes: [[0.95, -0.34], [-0.39, -1.45], [-1.5, -1.72]], doors: [0.96, -0.37, -1.36], seats: [-0.12, -1.04],
  lamp: [[0.6, 0.655], [0.6, 0.69], [0.95, 0.735], [1.42, 0.79], [1.5, 0.77], [1.2, 0.69], [0.88, 0.65]], rear: [[0.3, 0.86], [0.3, 0.92], [0.85, 0.96], [1.36, 0.985], [1.42, 0.945], [1.1, 0.85], [0.76, 0.835]],
  grille: [0.72, 0.3, 0.52], lines: 7, handles: true,
};
/** A long saloon to be driven in: upright chrome grille, much room for the back seats, bright trim. */
const luxury: Spec = {
  F: 2.6, B: 2.6, W: 0.955, sill: 0.19, round: [0.56, 0.42], axles: [1.73, -1.37], r: 0.36, cloth: '#7d5539', posh: true,
  shoulder: [[2.6, 0.83], [2.5, 0.885], [2.2, 0.935], [1.7, 0.975], [1.2, 1.0], [0, 1.01], [-1, 1.025], [-1.8, 1.04], [-2.35, 1.03], [-2.6, 0.995]],
  nose: [[0, 0.1], [0.16, 0.015], [0.4, 0], [0.62, 0.01], [0.85, 0.045], [1, 0.13]], tail: [[0, 0.14], [0.2, 0.02], [0.42, 0], [0.6, 0.025], [0.93, 0.05], [1, 0.1]],
  foot: { f: 1.24, b: -2.14, w: 0.885, cf: 0.36, cb: 0.34 }, roof: { f: 0.24, b: -1.24, w: 0.665, cf: 0.15, cb: 0.16, h: 1.495 },
  panes: [[0.93, -0.42], [-0.47, -1.62], [-1.67, -1.86]], doors: [0.94, -0.45, -1.52], seats: [-0.16, -1.24],
  lamp: [[0.6, 0.74], [0.57, 0.81], [0.92, 0.86], [1.32, 0.9], [1.4, 0.87], [1.16, 0.75], [0.86, 0.715]], rear: [[0.44, 0.83], [0.44, 0.9], [0.85, 0.935], [1.34, 0.955], [1.42, 0.915], [1.14, 0.81], [0.8, 0.795]],
  grille: [0.47, 0.42, 0.81], lines: 9, handles: true,
};
/** A square seven-seater on tall tyres. */
const tourer: Spec = {
  F: 2.42, B: 2.42, W: 0.965, sill: 0.33, round: [0.42, 0.3], axles: [1.47, -1.4], r: 0.395, cloth: '#3c3029',
  shoulder: [[2.42, 1.05], [2.32, 1.1], [1.95, 1.135], [1.4, 1.155], [1.0, 1.165], [0, 1.175], [-1, 1.185], [-1.9, 1.2], [-2.42, 1.19]],
  nose: [[0, 0.14], [0.16, 0.02], [0.4, 0], [0.6, 0.005], [0.85, 0.025], [1, 0.1]], tail: [[0, 0.15], [0.2, 0.015], [0.42, 0], [0.55, 0.03], [0.9, 0.035], [1, 0.05]],
  foot: { f: 1.24, b: -2.34, w: 0.9, cf: 0.3, cb: 0.22 }, roof: { f: 0.56, b: -2.1, w: 0.735, cf: 0.14, cb: 0.13, h: 1.8 },
  panes: [[0.98, -0.24], [-0.31, -1.3], [-1.4, -2.08]], doors: [0.96, -0.28, -1.26], seats: [0, -0.92, -1.7],
  lamp: [[0.64, 0.9], [0.64, 1.0], [0.92, 1.03], [1.22, 1.045], [1.26, 1.0], [1.12, 0.9], [0.86, 0.875]], rear: [[0.8, 0.86], [0.78, 1.11], [0.82, 1.15], [1.08, 1.155], [1.14, 1.11], [1.08, 0.88], [0.94, 0.83]],
  grille: [0.6, 0.66, 0.98], lines: 3, clad: true, handles: true, rails: true,
};
/** A tall lounge on wheels with sliding doors, the usual choice here for a driven trip to the airport. */
const lounge: Spec = {
  F: 2.48, B: 2.48, W: 0.925, sill: 0.19, round: [0.36, 0.2], axles: [1.58, -1.42], r: 0.355, cloth: '#8f7c62', posh: true,
  shoulder: [[2.48, 1.04], [2.4, 1.09], [2.15, 1.125], [1.75, 1.145], [1.2, 1.145], [0, 1.13], [-1, 1.13], [-2.1, 1.14], [-2.48, 1.13]],
  nose: [[0, 0.09], [0.16, 0.01], [0.4, 0], [0.6, 0.005], [0.85, 0.03], [1, 0.1]], tail: [[0, 0.09], [0.18, 0.01], [0.38, 0], [0.5, 0.02], [0.9, 0.03], [1, 0.04]],
  foot: { f: 1.92, b: -2.43, w: 0.88, cf: 0.34, cb: 0.16 }, roof: { f: 1.0, b: -2.28, w: 0.765, cf: 0.15, cb: 0.12, h: 1.92 },
  panes: [[1.52, 0.24], [0.16, -1.14], [-1.22, -2.22]], doors: [1.34, 0.2, -1.08], seats: [0.42, -0.74, -1.66],
  lamp: [[0.66, 0.8], [0.64, 0.95], [0.86, 0.99], [1.12, 1.01], [1.17, 0.95], [1.06, 0.78], [0.84, 0.75]], rear: [[0.78, 0.74], [0.75, 1.06], [0.8, 1.09], [1.02, 1.09], [1.07, 1.05], [1.04, 0.76], [0.92, 0.72]],
  grille: [0.6, 0.36, 0.97], lines: 11, handles: true, slides: true,
};

const black = { name: 'Black', hex: '#0d0e10' }, white = { name: 'White', hex: '#d9dbda' }, silver = { name: 'Silver', hex: '#a9adaf' }, grey = { name: 'Grey', hex: '#4c5054' }, red = { name: 'Red', hex: '#8e1512' }, blue = { name: 'Blue', hex: '#1d3f78' };
const DESIGNS: Record<CarId, Design> = {
  sedan: { spec: { ...CARS.saloon, cloth: '#3a3d41' }, tall: 1.48, rim: { spokes: 5, w: [0.13, 0.08], lean: 0.2, pairs: true, colour: '#a9adb0' }, dash: '#25282b', strip: '#80868a', colours: [red, white, silver, grey, blue, black] },
  comfort: { spec: comfort, tall: 1.47, rim: { spokes: 10, w: [0.11, 0.1], lean: 0.22, colour: '#8f9599' }, dash: '#1e2022', strip: '#8a9094', colours: [silver, { name: 'Pearl', hex: '#dcdad2' }, { name: 'Bronze', hex: '#5c4a3a' }, blue, grey, black] },
  luxury: { spec: luxury, tall: 1.52, rim: { spokes: 18, w: [0.05, 0.055], lean: 0, colour: '#b4b8ba' }, dash: '#241c17', strip: '#5a3520', colours: [black, { name: 'Midnight blue', hex: '#111c33' }, silver, { name: 'Champagne', hex: '#a8997f' }, { name: 'Dark red', hex: '#430d12' }, white] },
  suv: { spec: tourer, tall: 1.87, rim: { spokes: 6, w: [0.24, 0.17], lean: 0, colour: '#33373a' }, dash: '#26241f', strip: '#80868a', colours: [{ name: 'Forest green', hex: '#25392c' }, { name: 'Sand', hex: '#94876d' }, white, grey, { name: 'Orange', hex: '#b04a18' }, black] },
  ev: { spec: { ...CARS.fast, cloth: '#dedcd6' }, tall: 1.46, tablet: true, rim: { spokes: 5, w: [0.62, 0.8], lean: 0.12, colour: '#3a3e42', cover: true }, dash: '#34373a', strip: '#a1988a', colours: [white, { name: 'Electric blue', hex: '#1656a8' }, { name: 'Coral', hex: '#c9442f' }, grey, { name: 'Mint', hex: '#8fb8a4' }, black] },
  // The main colours of Singapore's taxi fleets
  taxi: { spec: { ...CARS.lift, cloth: '#45494e' }, tall: 1.5, sign: true, meter: true, rim: { spokes: 7, w: [0.34, 0.3], lean: 0, colour: '#9aa0a3', cover: true }, dash: '#2a2d30', strip: '#5f6569', colours: [{ name: 'Blue', hex: '#1766b5' }, { name: 'Yellow', hex: '#e9bd1f' }, { name: 'Red', hex: '#c9202b' }, { name: 'Maroon', hex: '#6d1f2c' }, { name: 'Green', hex: '#0f7a4c' }, white] },
  'premium-taxi': { spec: lounge, tall: 1.94, sign: true, meter: true, rim: { spokes: 9, w: [0.09, 0.11], lean: 0.1, pairs: true, colour: '#b4b8ba' }, dash: '#2b241e', strip: '#6b452b', colours: [black, { name: 'Pearl', hex: '#dcdad2' }, { name: 'Bronze', hex: '#4b3a2e' }, silver] },
};

/** Measurements in metres, for whoever moves the car or places a camera. Axles are metres ahead of the middle, the eye is in the model's own coordinates. */
export interface Size { length: number; width: number; height: number; wheelbase: number; axles: [front: number, back: number]; wheel: number; eye: [number, number, number]; colours: Paint[] }
const sizes = ({ spec: s, tall, colours }: Design): Size => { const { eye: [x, y, f] } = driver(s); return { length: s.F + s.B, width: s.W * 2, height: tall, wheelbase: s.axles[0] - s.axles[1], axles: s.axles, wheel: s.r, eye: [x, y, -f], colours }; };
export type VehicleId = CarId | CycleId | HelicopterId;
export const GARAGE = { ...Object.fromEntries((Object.keys(DESIGNS) as CarId[]).map((id) => [id, sizes(DESIGNS[id])])), ...CYCLES, ...CHOPPERS } as Record<VehicleId, Size>;
const isCycle = (id: VehicleId): id is CycleId => id in CYCLES;
const flies = (id: VehicleId): id is HelicopterId => id in CHOPPERS;

const HALF = 0.105;
/** One wheel, standing at the middle of the car and facing right. */
function wheel({ spec: s, rim }: Design) {
  const r = s.r, q = r * 0.74, put = (g: THREE.BufferGeometry, k: Look) => rolls(look(g.rotateY(Math.PI / 2).translate(HALF, r, 0), k), r, 0);
  const lathe = (p: [number, number][], k: Look) => put(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 40).rotateX(Math.PI / 2), k), alloy: Look = [rim.colour], dark: Look = ['#101112'], w = -2 * HALF;
  const out = [
    // Rounded shoulders and two grooves round the tread
    lathe([[q, w + 0.012], [r * 0.93, w], [r * 0.985, w + 0.018], [r, w + 0.04], [r, w * 0.68], [r - 0.008, w * 0.67], [r - 0.008, w * 0.62], [r, w * 0.61], [r, w * 0.39], [r - 0.008, w * 0.38], [r - 0.008, w * 0.33], [r, w * 0.32], [r, -0.04], [r * 0.985, -0.018], [r * 0.93, -0.002], [r * 0.84, 0.002], [q, -0.01]], TYRE),
    lathe([[q * 0.92, -0.12], [q * 0.945, -0.02], [q, -0.003], [q * 1.025, -0.012]], alloy), put(new THREE.CircleGeometry(q, 32).translate(0, 0, -0.1), dark),
    put(new THREE.RingGeometry(q * 0.22, q * 0.72, 28).translate(0, 0, -0.075), ['#5b6064']), put(new THREE.CircleGeometry(q * 0.17, 16).translate(0, 0, 0.004), ['#2b2f32']),
  ];
  if (rim.cover) out.push(put(new THREE.CircleGeometry(q * 0.95, 32).translate(0, 0, -0.022), ['#1b1d1f']));
  const spoke = (turn: number, lean: number) => {
    const g = new THREE.BoxGeometry(1, 1, 0.022, 1, 3).translate(0, 0.5, 0), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const up = p.getY(i); p.setXYZ(i, p.getX(i) * q * (rim.w[0] + (rim.w[1] - rim.w[0]) * up) + lean * up * up * q, q * (0.1 + 0.87 * up), p.getZ(i) - 0.016 * (1 - up) * up * 4 * 0.6); }
    g.computeVertexNormals();
    return put(g.rotateZ(turn), alloy);
  };
  for (let i = 0; i < rim.spokes; i++) for (const d of rim.pairs ? [1, -1] : [1]) out.push(spoke((i * 2 * Math.PI) / rim.spokes, d * rim.lean));
  for (let i = 0; i < 5; i++) { const a = (i * 2 * Math.PI) / 5 + 0.3; out.push(put(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 6).rotateX(Math.PI / 2).translate(Math.sin(a) * q * 0.13, Math.cos(a) * q * 0.13, 0.008), ['#6a7074'])); }
  // The brake calliper stays where it is
  const still = look(new THREE.BoxGeometry(q * 0.28, q * 0.6, 0.05).translate(q * 0.55, 0, -0.055).rotateY(Math.PI / 2).translate(HALF, r, 0), ['#4a4f53']);
  return mergeGeometries([...out, still]);
}

/** A side view, forward and up, pulled out across the car with soft edges. */
function run(points: [number, number][], width: number, bevel: number, x: number, k: Look) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([f, y]) => new THREE.Vector2(f, y))), { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 });
  return look(g.translate(0, 0, bevel - width / 2).rotateY(Math.PI / 2).translate(x, 0, 0), k);
}
/** The dashboard, console and door panels, seen from the driver's seat. */
function dashboard({ spec: s, dash: colour, strip, meter, tablet }: Design) {
  const { belt: y, dash: f } = driver(s), w = s.foot.w * 2 - 0.16, soft: Look = [colour], dark: Look = ['#0c0d0f'], bright: Look = [strip], seat: Look = [s.cloth ?? '#33363a'], out: THREE.BufferGeometry[] = [];
  // Under the windscreen the top narrows with the round corners of the cabin, and stays behind the slanted glass
  const { f: foot, cf } = s.foot, reach = (at: number) => { const c = Math.max(0, 1 - Math.max(0, foot - 0.13 - at) / cf); return w * Math.sqrt(Math.max(0.05, 1 - c ** 2.6)); }, edge = foot - 0.13 - cf;
  out.push(run([[edge, y + 0.04], [f - 0.13, y - 0.02], [f - 0.15, y - 0.09], [f - 0.09, y - 0.16], [f - 0.1, y - 0.3], [f + 0.02, y - 0.46], [edge, y - 0.46]], w, 0.02, 0, soft));
  for (let k = 0; k < 6; k++) { const a = edge + (cf * k) / 6, b = edge + (cf * (k + 1)) / 6; out.push(block(reach(b - 0.012), 0.1, b - a + 0.002, 0, y + 0.01, (a + b) / 2, soft)); }
  out.push(block(w * 0.98, 0.028, 0.012, 0, y - 0.128, f - 0.158, bright));
  // The hood over the instruments, or none where one large screen does it all
  if (!tablet) out.push(run([[f - 0.02, y + 0.01], [f - 0.02, y + 0.1], [f - 0.165, y + 0.132], [f - 0.17, y + 0.116], [f - 0.05, y + 0.06], [f - 0.05, y + 0.01]], 0.38, 0.008, 0.38, dark), block(0.35, 0.13, 0.03, 0.38, y + 0.025, f - 0.13, dark));
  else out.push(block(0.36, 0.21, 0.02, 0, y + 0.06, f - 0.215, dark), block(0.05, 0.12, 0.05, 0, y - 0.03, f - 0.18, dark));
  if (!tablet) out.push(block(0.28, 0.16, 0.022, 0, y + 0.06, f - 0.168, dark));
  for (const x of tablet ? [] : [-w / 2 + 0.12, -0.2, 0.17, w / 2 - 0.1]) { out.push(block(0.15, 0.06, 0.01, x, y - 0.085, f - 0.17, dark)); for (const d of [-0.014, 0, 0.014]) out.push(block(0.14, 0.004, 0.014, x, y - 0.085 + d, f - 0.173, ['#3c4145'])); }
  // Knobs for the air conditioning, console, gear lever, armrest
  if (!tablet) for (const x of [-0.08, 0, 0.08]) out.push(look(new THREE.CylinderGeometry(0.021, 0.023, 0.02, 14).rotateX(Math.PI / 2).translate(x, y - 0.2, -(f - 0.12)), bright));
  out.push(run([[f, y - 0.26], [f - 0.1, y - 0.28], [f - 0.4, y - 0.4], [f - 1.1, y - 0.4], [f - 1.1, y - 0.66], [f, y - 0.66]], 0.24, 0.015, 0, soft), pebble(0.05, 0.09, 0.05, 0, y - 0.31, f - 0.42, dark), pebble(0.2, 0.1, 0.36, 0, y - 0.36, f - 0.88, seat));
  for (const d of [1, -1]) {
    const x = d * (s.foot.w - 0.045), p = s.panes[0];
    out.push(block(0.05, 0.42, p[0] - p[1], x, y - 0.29, (p[0] + p[1]) / 2, soft), pebble(0.09, 0.07, 0.5, d * (s.foot.w - 0.08), y - 0.2, (p[0] + p[1]) / 2 - 0.1, seat), block(0.012, 0.03, 0.14, d * (s.foot.w - 0.075), y - 0.1, p[0] - 0.42, bright));
  }
  if (meter) out.push(block(0.17, 0.055, 0.06, -0.3, y + 0.07, f - 0.05, dark));
  return out;
}
const helms = ({ spec: s, tablet, strip }: Design) => {
  const g = new THREE.Group(), turn = new THREE.Group(), trim = paint('#1c1f21', { emissive: '#08090a' }), metal = paint(strip), { helm: [x, y, f], eye: [, up, at], dash } = driver(s);
  turn.add(mesh(new THREE.TorusGeometry(0.182, 0.0165, 12, 44), trim), mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.045, 24).rotateX(Math.PI / 2), trim, 0, 0, 0.004), bar({ x: -0.17, y: 0.004, z: 0 }, { x: 0.17, y: 0.004, z: 0 }, 0.016, trim), ...(tablet ? [] : [bar({ x: -0.02, y: -0.05, z: 0 }, { x: -0.035, y: -0.17, z: 0 }, 0.011, metal), bar({ x: 0.02, y: -0.05, z: 0 }, { x: 0.035, y: -0.17, z: 0 }, 0.011, metal)]));
  for (const d of [1, -1]) turn.add(box(0.045, 0.026, 0.014, metal, d * 0.1, 0.004, 0.018));
  g.add(fuse(turn), bar({ x: 0, y: 0, z: -0.01 }, { x: 0, y: -0.03, z: -0.28 }, 0.03, trim), bar({ x: 0, y: 0, z: -0.05 }, { x: 0.17, y: 0.02, z: -0.05 }, 0.007, trim), bar({ x: 0, y: 0, z: -0.05 }, { x: -0.17, y: 0.02, z: -0.05 }, 0.007, trim));
  // As a driver would set it: the top of the rim in line with the hood over the instruments, so the speed shows through the wheel
  const rim = up + (y + 0.112 - up) * (f + 0.07 - at) / (dash - 0.17 - at);
  g.position.set(x, rim - 0.168, -f); g.rotation.x = -0.4;
  return { g, turn };
};

/** The lit displays: speed and charge or fuel, a map screen, and the meter of a taxi. Only drawn again when the speed changes. */
function displays({ spec: s, meter, tablet }: Design) {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, W = 512, H = 512, { belt: y, dash: f } = driver(s);
  c.width = W; c.height = H;
  const font = (px: number, bold = 600) => { x.font = `${bold} ${px}px "Helvetica Neue", Arial, sans-serif`; };
  x.fillStyle = '#05080a'; x.fillRect(0, 0, W, H);
  // Map screen: water, streets and the way ahead, all made up
  x.save(); x.beginPath(); x.rect(0, 176, W, 272); x.clip(); x.fillStyle = '#16232b'; x.fillRect(0, 176, W, 272); x.fillStyle = '#17394b'; x.beginPath(); x.ellipse(430, 420, 190, 110, -0.4, 0, 7); x.fill();
  x.lineCap = 'round'; x.strokeStyle = '#33454f'; for (const [w, a, b, d, e] of [[7, -10, 250, 520, 210], [7, 90, 170, 150, 460], [5, 250, 170, 300, 460], [5, -10, 380, 330, 330], [4, 380, 170, 400, 330]]) { x.lineWidth = w; x.beginPath(); x.moveTo(a, b); x.lineTo(d, e); x.stroke(); }
  x.strokeStyle = '#3aa0ff'; x.lineWidth = 9; x.beginPath(); x.moveTo(275, 440); x.lineTo(263, 230); x.lineTo(512, 211); x.stroke(); x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(271, 352); x.lineTo(288, 392); x.lineTo(271, 382); x.lineTo(254, 392); x.fill(); x.restore();
  x.fillStyle = '#0a0f12cc'; x.fillRect(0, 176, 74, 272); for (let i = 0; i < 4; i++) { x.fillStyle = ['#4fae6b', '#c96b3a', '#5a78c9', '#8a9298'][i]; x.beginPath(); x.roundRect(20, 192 + i * 62, 36, 36, 9); x.fill(); }
  if (meter) { x.fillStyle = '#ff3b22'; font(48, 700); x.textAlign = 'right'; x.fillText('4.60', 300, 502); x.fillStyle = '#40d070'; font(30, 700); x.textAlign = 'left'; x.fillText('HIRED', 330, 496); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const face = (w: number, h: number, px: [number, number, number, number], at: [number, number, number], lean: number) => {
    const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (px[0] + px[2] * uv.getX(i)) / W, 1 - (px[1] + px[3] * (1 - uv.getY(i))) / H);
    return g.rotateX(lean).translate(at[0], at[1], -at[2]);
  };
  const faces = tablet ? [face(0.34, 0.19, [0, 176, W, 272], [0, y + 0.06, f - 0.2265], 0), face(0.13, 0.045, [0, 0, W, 176], [0.1, y + 0.135, f - 0.227], 0)] : [face(0.32, 0.105, [0, 0, W, 176], [0.38, y + 0.05, f - 0.176], -0.12), face(0.264, 0.143, [0, 176, W, 272], [0, y + 0.06, f - 0.1805], 0)];
  if (meter) faces.push(face(0.16, 0.045, [140, 450, 330, 62], [-0.3, y + 0.07, f - 0.0815], 0));
  let shown = -1;
  const show = (speed: number) => {
    const v = Math.round(Math.abs(speed) * 3.6);
    if (v === shown) return;
    shown = v;
    x.fillStyle = '#05080a'; x.fillRect(0, 0, W, 176); x.textAlign = 'center';
    for (const [cx, k, colour] of [[92, Math.min(1, v / 180), '#e8eef2'], [420, 0.72, '#4fd08a']] as const) {
      x.lineWidth = 9; x.strokeStyle = '#1d282f'; x.beginPath(); x.arc(cx, 96, 66, 2.4, 7.02); x.stroke(); x.strokeStyle = colour; x.beginPath(); x.arc(cx, 96, 66, 2.4, 2.4 + 4.62 * Math.max(0.01, k)); x.stroke();
    }
    x.fillStyle = '#f3f6f8'; font(92, 500); x.fillText(String(v), 256, 112); x.fillStyle = '#8b99a2'; font(26); x.fillText('km/h', 256, 148); font(24); x.fillText(tablet ? '72%' : 'F', 420, 104); x.fillText('P R N D', 92, 104);
    map.needsUpdate = true;
  };
  show(0);
  return { mesh: new THREE.Mesh(mergeGeometries(faces), new THREE.MeshBasicMaterial({ map })), map, show };
}

/** Two objects can wear one shape in another paint. */
const share = (g: THREE.BufferGeometry, most = 1) => {
  const own = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) own.setAttribute(name, a);
  const looks = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4), run = new THREE.InstancedBufferAttribute(new Float32Array(most), 1);
  own.setAttribute('aLook', looks); own.setAttribute('aRun', run); own.boundingSphere = g.boundingSphere;
  return { g: own, looks, run };
};
const drawn = (g: THREE.BufferGeometry, m: THREE.Material, most = 1) => {
  const s = share(g, most), o = new THREE.InstancedMesh(s.g, m, most);
  for (let i = 0; i < most; i++) o.setMatrixAt(i, new THREE.Matrix4());
  o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
  return { o, ...s };
};

/** The shapes of a car: its body with everything inside, and one wheel. */
export function shapes(id: CarId) {
  const d = DESIGNS[id], { spec: s } = d, top = d.tall + 0.06;
  detail.fine = true;
  const parts = [...dashboard(d), ...carBody(s, ALONE)];
  if (d.sign) {
    const small = s === lounge, w = small ? 0.42 : 0.72, f = s.roof.f - 0.62, shell: Look = small ? ['#15171a'] : PAINT;
    parts.push(pebble(w, 0.17, 0.2, 0, top, f, shell), block(w * 0.84, 0.12, 0.24, 0, top, f, ['#17191b']), ...[0.123, -0.123].flatMap((q, i) => decal('taxi', w * 0.7, 0.1, 0, top, f + q, i ? 'back' : 'front', 1, 0, ALONE)));
    if (!small) for (const e of [1, -1]) parts.push(...decal('door', 0.6, 0.19, e * (s.W + 0.005), 0.62, 0.32, e > 0 ? 'right' : 'left', 1, 0, ALONE));
  }
  const body = mergeGeometries(parts), wheels = wheel(d);
  detail.fine = false;
  return { body, wheels };
}
function build(id: CarId, sharp: number) {
  const { body, wheels } = shapes(id), s = DESIGNS[id].spec;
  const { uSkin, uCode } = skin(s, sharp), material = lacquerFor({ uSkin, uCode });
  return { body, wheels, material, dispose() { for (const o of [body, wheels, material, uSkin, uCode]) o.dispose(); } };
}

const tag = (s: Spec) => {
  const back = plate('SGX 1965 S', 0.52, 0.114), front = back.clone(), g = new THREE.Group(), bumper = s.sill + (s.shoulder[s.shoulder.length - 1][1] - s.sill) * 0.44;
  back.position.set(0, bumper + 0.12, s.B + 0.012); front.position.set(0, Math.max(0.36, s.sill + 0.16), -s.F - 0.014); front.rotation.y = Math.PI;
  g.add(back, front);
  return g;
};
function assemble(id: CarId, colour: string, sharp: number) {
  const d = DESIGNS[id], { spec: s } = d, made = build(id, sharp), root = new THREE.Group(), body = drawn(made.body, made.material), wheels = drawn(made.wheels, made.material, 4), helm = helms(d);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const roll = (steer: number, distance: number) => {
    for (let i = 0; i < 4; i++) {
      const right = i % 2 ? 1 : -1, front = i < 2;
      wheels.o.setMatrixAt(i, m.compose(at.set(right * (s.W - HALF - 0.012), 0, -s.axles[front ? 0 : 1]), q.setFromEuler(e.set(0, (front ? -steer : 0) + (right > 0 ? 0 : Math.PI), 0)), one));
      wheels.run.setX(i, right * distance);
    }
    wheels.o.instanceMatrix.needsUpdate = wheels.run.needsUpdate = true;
  };
  const paintwork = (hex: string) => { const c = new THREE.Color(hex); body.looks.setXYZ(0, c.r, c.g, c.b); body.looks.needsUpdate = true; };
  roll(0, 0); paintwork(colour);
  root.add(body.o, wheels.o, tag(s), helm.g);
  return { d, made, root, body, helm, roll, paintwork };
}

/** A vehicle on its own, facing -z on y = 0, for a card or a showroom. `userData.paint(hex)` changes its colour and `userData.dispose()` frees it. */
export function vehicleModel(id: VehicleId, colour = GARAGE[id].colours[0].hex, sharp = 1): THREE.Object3D {
  if (isCycle(id)) return cycleShape(id, colour);
  if (flies(id)) return helicopterShape(id, colour);
  const a = assemble(id, colour, sharp);
  a.root.userData.paint = a.paintwork; a.root.userData.dispose = a.made.dispose;
  return a.root;
}
/** A vehicle to travel in, for a travel mode. */
export const rideModel = (id: VehicleId, colour?: string): Model => (isCycle(id) ? cycleModel(id, colour) : flies(id) ? helicopterModel(id, colour ?? CHOPPERS[id].colours[0].hex) : carModel(id, colour));

/** One of the cars to drive, with steering, brake lamps and a view from the driver's seat. */
export function carModel(id: CarId, colour = GARAGE[id].colours[0].hex): Model {
  const { d, made, root, body, helm, roll, paintwork } = assemble(id, colour, 2), { spec: s } = d;
  // Seen from the driver's seat, on the right as in Singapore: the same car, without the driver
  const cockpit = new THREE.Group(), inner = drawn(made.body, made.material), wheel2 = helms(d), lit = displays(d), c = new THREE.Color(colour);
  inner.looks.setXYZW(0, c.r, c.g, c.b, -1);
  cockpit.add(inner.o, wheel2.g, lit.mesh);
  const light = beam(9, 24), light2 = light.clone();
  light.position.z -= s.F; light2.position.z -= s.F;
  root.add(light); cockpit.add(light2);
  root.userData.paint = (hex: string) => { paintwork(hex); c.set(hex); inner.looks.setXYZ(0, c.r, c.g, c.b); inner.looks.needsUpdate = true; };
  root.userData.dispose = () => { made.dispose(); lit.map.dispose(); };
  let turn = 0;
  return {
    root, cockpit,
    update(m, dt) {
      roll(m.steer, m.distance);
      turn += (m.steer * 5 - turn) * Math.min(1, dt * 9);
      helm.turn.rotation.z = wheel2.turn.rotation.z = -turn;
      body.looks.setW(0, m.braking ? 1 : 0); body.looks.needsUpdate = true;
      if (cockpit.visible) lit.show(m.speed);
      for (const l of [light, light2]) (l.material as THREE.MeshBasicMaterial).opacity = 0.55 * m.night;
    },
  };
}
