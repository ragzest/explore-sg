import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bar, beam, box, fuse, gloss, glow, grain, loft, mesh, metal as alloyed, mudguard, paint, plate, tube } from './parts';
import { ride } from './rider';
import type { Model } from './types';

/**
 * The bicycles that a user can choose: each has its own frame, wheels, handlebar and riding position, and carries no maker's
 * badge. Points are metres up and back from the middle between the axles, those of the fork are metres back from the front axle.
 */
export type CycleId = 'city' | 'road' | 'mountain' | 'ebike';
export interface Paint { name: string; hex: string }
type Spot = [up: number, back: number];
interface Design {
  /** Wheel radius, half the width of the tyre, how deep the rim is and the number of spokes. */
  r: number; tyre: number; rim: number; spokes: number; knobs?: boolean; hub?: number;
  /** Half the distance between the axles. */
  axle: number; crank: Spot; arm: number;
  /** Where the seat post enters the frame, the top of the saddle, and both ends of the steering tube. */
  seat: Spot; saddle: Spot; head: [top: Spot, low: Spot];
  /** The middle of the handlebar, and where the right hand holds it. */
  bars: Spot; grip: [x: number, up: number, back: number]; knuckles: [x: number, y: number, z: number];
  /** How far spine, chest and neck bend forward at rest, and how much more at speed. */
  bend: [number, number, number]; eager: number;
  tube: number; tall: number; width: number; colours: Paint[];
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), at = ([y, z]: Spot, x = 0) => V(x, y, z);

const DESIGNS: Record<CycleId, Design> = {
  city: {
    r: 0.34, tyre: 0.02, rim: 0.026, spokes: 28, axle: 0.53, crank: [0.29, 0.06], arm: 0.165, seat: [0.76, 0.17], saddle: [0.9, 0.25], head: [[0.8, 0.19], [0.645, 0.155]],
    bars: [0.98, 0.19], grip: [0.245, 0.98, 0.203], knuckles: [-0.1, -0.5, -1], bend: [0.3, 0.2, 0.12], eager: 0.1, tube: 0.021, tall: 1.05, width: 0.62,
    colours: [{ name: 'Teal', hex: '#13716c' }, { name: 'Cream', hex: '#d8cfb4' }, { name: 'Red', hex: '#a12419' }, { name: 'Sky blue', hex: '#4f8fb0' }, { name: 'Black', hex: '#15171a' }],
  },
  road: {
    r: 0.336, tyre: 0.0135, rim: 0.05, spokes: 20, axle: 0.495, crank: [0.272, 0.085], arm: 0.17, seat: [0.755, 0.215], saddle: [0.915, 0.265], head: [[0.815, 0.135], [0.69, 0.095]],
    bars: [0.905, 0.075], grip: [0.205, 0.935, -0.015], knuckles: [-0.05, -0.18, -1], bend: [0.5, 0.3, 0.1], eager: 0.12, tube: 0.024, tall: 0.95, width: 0.5,
    colours: [{ name: 'Racing red', hex: '#b3161a' }, { name: 'Matt black', hex: '#1a1c1f' }, { name: 'White', hex: '#e2e4e4' }, { name: 'Lime', hex: '#8fbf1f' }, { name: 'Navy', hex: '#152a52' }],
  },
  mountain: {
    r: 0.365, tyre: 0.03, rim: 0.018, spokes: 32, knobs: true, axle: 0.585, crank: [0.315, 0.1], arm: 0.17, seat: [0.69, 0.225], saddle: [0.925, 0.29], head: [[0.86, 0.225], [0.745, 0.18]],
    bars: [1.0, 0.235], grip: [0.315, 1.005, 0.262], knuckles: [-0.08, -0.45, -1], bend: [0.36, 0.22, 0.12], eager: 0.08, tube: 0.026, tall: 1.05, width: 0.76,
    colours: [{ name: 'Orange', hex: '#cf4f12' }, { name: 'Moss', hex: '#4c5b2c' }, { name: 'Slate', hex: '#3c4a56' }, { name: 'Yellow', hex: '#d8a818' }, { name: 'Black', hex: '#17191b' }],
  },
  ebike: {
    r: 0.262, tyre: 0.027, rim: 0.02, spokes: 28, hub: 0.075, axle: 0.52, crank: [0.27, 0.075], arm: 0.15, seat: [0.6, 0.2], saddle: [0.87, 0.265], head: [[0.79, 0.2], [0.6, 0.145]],
    bars: [0.99, 0.225], grip: [0.255, 0.99, 0.25], knuckles: [-0.1, -0.5, -1], bend: [0.22, 0.16, 0.1], eager: 0.05, tube: 0.034, tall: 1.06, width: 0.64,
    colours: [{ name: 'White', hex: '#d9dbda' }, { name: 'Black', hex: '#17191b' }, { name: 'Red', hex: '#b01e1e' }, { name: 'Blue', hex: '#1c56a0' }, { name: 'Mint', hex: '#86b8a2' }],
  },
};
/** Measurements in metres, in the same form as those of the cars in garage.ts. */
export const CYCLES = Object.fromEntries(Object.entries(DESIGNS).map(([id, d]) => {
  const low = d.bend[0] + d.bend[1];
  return [id, { length: 2 * (d.axle + d.r), width: d.width, height: d.tall, wheelbase: d.axle * 2, axles: [d.axle, -d.axle] as [number, number], wheel: d.r, eye: [0, d.saddle[0] + 0.66 - (low - 0.5) * 0.28, d.saddle[1] - 0.16 - (low - 0.5) * 0.45] as [number, number, number], colours: d.colours }];
})) as Record<CycleId, { length: number; width: number; height: number; wheelbase: number; axles: [front: number, back: number]; wheel: number; eye: [number, number, number]; colours: Paint[] }>;

const rounded = (w: number, h: number, l: number, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, soft = Math.min(w, h, l) * 0.3) => mesh(new RoundedBoxGeometry(w, h, l, 3, soft), m, x, y, z, rx);
const across = (r: number, w: number, n = 20) => new THREE.CylinderGeometry(r, r, w, n).rotateZ(Math.PI / 2);

function wheel(d: Design, rear = false) {
  const { r: R, tyre: t } = d, g = new THREE.Group(), rim = alloyed('#2a2e32'), steel = alloyed('#b9c0c5'), rubber = paint('#17191b', { side: THREE.DoubleSide }), bed = R - t * 2.1, inner = bed - d.rim;
  const lathe = (p: [number, number][]) => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 56).rotateZ(Math.PI / 2);
  g.add(mesh(lathe([[bed, -t * 0.63], [R - t * 1.58, -t], [R - t * 0.63, -t * 0.95], [R - t * 0.1, -t * 0.47], [R, 0], [R - t * 0.1, t * 0.47], [R - t * 0.63, t * 0.95], [R - t * 1.58, t], [bed, t * 0.63]]), rubber), mesh(lathe([[bed + 0.003, -t * 0.7], [bed - d.rim * 0.4, -t * 0.66], [inner, 0], [bed - d.rim * 0.4, t * 0.66], [bed + 0.003, t * 0.7]]), rim), mesh(across(0.018, 0.09, 16), steel));
  if (d.knobs) {
    const list: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 60; i++) for (const s of i % 2 ? [-0.62, 0.62] : [0.02, -0.02]) list.push(new THREE.BoxGeometry(t * (i % 2 ? 0.5 : 0.72), 0.009, R * 0.055).translate(s * t, R - (i % 2 ? t * 0.33 : 0.003), 0).rotateX((i * Math.PI) / 30));
    g.add(new THREE.Mesh(mergeGeometries(list), rubber));
  }
  // Crossed spokes, drawn as one mesh of thin lines of metal
  const spokes: THREE.BufferGeometry[] = [], hub = rear && d.hub ? d.hub : 0.024;
  for (let i = 0; i < d.spokes; i++) {
    const s = i % 2 ? 1 : -1, a = (i / d.spokes) * Math.PI * 2, b = a + (i % 4 < 2 ? 0.75 : -0.75), p = V(s * 0.032, Math.cos(b) * hub, Math.sin(b) * hub), q = V(0, Math.cos(a) * (inner + 0.004), Math.sin(a) * (inner + 0.004));
    const o = bar(p, q, 0.0016, steel); o.updateMatrix(); spokes.push(o.geometry.applyMatrix4(o.matrix));
  }
  g.add(new THREE.Mesh(mergeGeometries(spokes), steel));
  for (const s of [1, -1]) g.add(mesh(across(hub + 0.003, 0.004), steel, s * 0.032));
  if (rear && d.hub) g.add(mesh(across(d.hub, 0.062, 32), rim), mesh(across(d.hub * 0.7, 0.074, 28), rim)); // the motor
  // Brake disc on the left, sprockets on the right
  g.add(mesh(new THREE.RingGeometry(0.052, 0.078, 36).rotateY(-Math.PI / 2), alloyed('#c5cbd0'), -0.044), mesh(new THREE.TorusGeometry(0.078, 0.0012, 4, 36).rotateY(Math.PI / 2), steel, -0.044));
  if (rear) for (let i = 0; i < 6; i++) g.add(mesh(across((d.knobs ? 0.07 : 0.046) - i * (d.knobs ? 0.008 : 0.005), 0.0025, 24), steel, 0.034 + i * 0.0036));
  return g;
}

/** The handlebar with grips, brake levers, cables, and what is fixed to it. The middle of the bar is the origin. */
function bars(id: CycleId, d: Design) {
  const g = new THREE.Group(), metal = alloyed('#24282c'), grip = grain('#1a1c1e', 14, 3), steel = alloyed('#b9c0c5');
  const cable = (p: [number, number, number][]) => tube(p, 0.003, metal);
  const lamp = (y: number, z: number) => g.add(mesh(new THREE.CylinderGeometry(0.024, 0.021, 0.055, 18).rotateX(Math.PI / 2), metal, 0, y, z), mesh(new THREE.CircleGeometry(0.02, 18), glow('#fff6dc'), 0, y, z - 0.029, 0, Math.PI));
  if (id === 'road') {
    const tape = grain('#141516', 12, 4), side = (s: number): [number, number, number][] => [[s * 0.03, 0, 0], [s * 0.16, 0, 0], [s * 0.198, 0.002, -0.02], [s * 0.205, -0.004, -0.075], [s * 0.208, -0.045, -0.1], [s * 0.213, -0.105, -0.075], [s * 0.218, -0.13, -0.025], [s * 0.22, -0.132, 0.035]];
    g.add(bar(V(-0.05, 0, 0), V(0.05, 0, 0), 0.0155, metal), bar(V(0, -0.004, 0.004), V(0, -0.012, 0.09), 0.0165, metal));
    for (const s of [1, -1]) {
      g.add(tube(side(s), 0.0165, tape, 40), mesh(across(0.018, 0.006), metal, s * 0.22, -0.132, 0.034, 0, Math.PI / 2));
      // Rubber hoods over the brake levers, where the hands rest
      g.add(rounded(0.033, 0.036, 0.085, tape, s * 0.206, 0.014, -0.1, 0.16, 0.014), rounded(0.028, 0.045, 0.028, tape, s * 0.206, 0.036, -0.14, 0.3, 0.012), tube([[s * 0.206, 0.02, -0.15], [s * 0.207, -0.04, -0.158], [s * 0.212, -0.1, -0.13]], 0.0065, metal), cable([[s * 0.2, 0.0, -0.05], [s * 0.1, -0.03, -0.06], [s * 0.02, -0.14, 0.0]]));
    }
    g.add(rounded(0.05, 0.012, 0.075, metal, 0, 0.012, -0.055, 0.12), mesh(new THREE.PlaneGeometry(0.042, 0.062).rotateX(-Math.PI / 2), glow('#9fb8ae'), 0, 0.019, -0.055, 0.12)); // cycling computer
    lamp(-0.03, -0.03);
    return g;
  }
  if (id === 'mountain') {
    g.add(tube([[-0.37, 0.006, 0.03], [-0.2, 0.004, 0.006], [-0.06, 0, 0], [0.06, 0, 0], [0.2, 0.004, 0.006], [0.37, 0.006, 0.03]], 0.0125, metal, 36), rounded(0.05, 0.045, 0.06, metal, 0, -0.004, 0.012));
    for (const s of [1, -1]) {
      g.add(bar(V(s * 0.25, 0.005, 0.0145), V(s * 0.372, 0.006, 0.03), 0.0172, grip), mesh(across(0.0185, 0.01), alloyed('#9a3a14'), s * 0.249, 0.005, 0.0143), rounded(0.034, 0.024, 0.032, metal, s * 0.215, -0.004, -0.008));
      g.add(tube([[s * 0.215, -0.008, -0.016], [s * 0.25, -0.014, -0.036], [s * 0.315, -0.02, -0.026]], 0.0055, metal), cable([[s * 0.2, -0.005, -0.014], [s * 0.11, 0.004, -0.09], [s * 0.04, -0.1, -0.09], [s * 0.05, -0.3, -0.06]]));
    }
    g.add(rounded(0.03, 0.02, 0.026, metal, 0.18, -0.018, 0.01)); // gear shifter
    lamp(0.018, -0.045);
    return g;
  }
  const e = id === 'ebike', w = e ? 0.31 : 0.3, back = e ? 0.035 : 0.022;
  g.add(tube([[-w, 0, back], [-0.17, 0, 0], [0, -0.004, -0.012], [0.17, 0, 0], [w, 0, back]], 0.0125, metal, 32), bar(V(0, -0.012, -0.012), V(0, -0.05, e ? 0.02 : 0.055), 0.017, metal), mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.05, 20), metal, 0, -0.06, e ? 0.022 : 0.06, 0.36));
  for (const s of [1, -1]) {
    g.add(bar(V(s * (w - 0.12), 0, back * 0.1), V(s * w, 0, back), 0.0175, grip), mesh(across(0.0195, 0.008, 16), metal, s * (w + 0.002), 0, back), box(0.03, 0.022, 0.03, metal, s * 0.155, -0.006, -0.012));
    g.add(tube([[s * 0.155, -0.01, -0.02], [s * 0.19, -0.016, -0.045], [s * 0.27, -0.022, -0.038]], 0.0052, metal), cable([[s * 0.15, -0.005, -0.02], [s * 0.09, 0, -0.085], [s * 0.03, -0.1, -0.075], [s * 0.02, -0.28, -0.01]]));
  }
  g.add(mesh(new THREE.SphereGeometry(0.024, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), e ? steel : alloyed('#d9b45a'), -0.115, 0.014, 0));
  g.add(rounded(e ? 0.09 : 0.06, 0.014, e ? 0.06 : 0.045, metal, e ? 0 : 0.075, 0.02, 0), mesh(new THREE.PlaneGeometry(e ? 0.074 : 0.046, e ? 0.042 : 0.032).rotateX(-Math.PI / 2), glow(e ? '#a9d6c4' : '#9fb8ae'), e ? 0 : 0.075, 0.0277, 0));
  return g;
}

/** A basket of steel wire. */
function basket(m: THREE.Material, w: number, h: number, l: number) {
  const g = new THREE.Group(), list: THREE.BufferGeometry[] = [], ring = (y: number, k: number, r: number) => { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => V((a * w * k) / 2, y, (b * l * k) / 2)); c.forEach((p, i) => put(p, c[(i + 1) % 4], r)); };
  const put = (a: THREE.Vector3, b: THREE.Vector3, r: number) => { const o = bar(a, b, r, m); o.updateMatrix(); list.push(o.geometry.applyMatrix4(o.matrix)); };
  ring(h, 1, 0.005); ring(h * 0.66, 0.95, 0.0022); ring(h * 0.33, 0.89, 0.0022); ring(0, 0.84, 0.004);
  for (let i = 0; i <= 8; i++) { const u = i / 8 - 0.5; for (const s of [1, -1]) { put(V(u * w, h, (s * l) / 2), V(u * w * 0.84, 0, s * l * 0.42), 0.0022); put(V((s * w) / 2, h, u * l), V(s * w * 0.42, 0, u * l * 0.84), 0.0022); } put(V(u * w * 0.84, 0, -l * 0.42), V(u * w * 0.84, 0, l * 0.42), 0.0022); }
  g.add(new THREE.Mesh(mergeGeometries(list), m));
  return g;
}

/** Fork legs and what is fixed to them, metres back from the front axle. */
function fork(g: THREE.Group, id: CycleId, d: Design, frame: THREE.Material, dark: THREE.Material) {
  const { r: R } = d, [[y1, z1], [y0, z0]] = d.head, metal = alloyed('#2a2f33'), steel = alloyed('#aab1b6'), over = (z: number) => R + Math.sqrt(R * R - z * z) + 0.026; // just clear of the tyre
  if (id === 'mountain') {
    // Suspension: bright tubes that slide into thick lower legs, joined by an arch over the tyre
    const lean = (y: number) => 0.0 + ((y - R) / (y0 - R)) * z0 * 0.92;
    for (const s of [1, -1]) g.add(bar(V(s * 0.062, R - 0.015, -0.004), V(s * 0.062, R + 0.24, lean(R + 0.24)), 0.0215, dark), bar(V(s * 0.062, R + 0.2, lean(R + 0.2)), V(s * 0.062, y0 - 0.015, lean(y0 - 0.015)), 0.016, alloyed('#b98a3c', 0.2)), mesh(across(0.017, 0.02), metal, s * 0.075, R, 0));
    g.add(rounded(0.155, 0.04, 0.052, dark, 0, y0 - 0.02, z0 * 0.93, -0.35, 0.012), tube([[-0.062, R + 0.235, lean(R + 0.235) - 0.012], [-0.045, over(0.04) - 0.004, 0.036], [0, over(0.04) + 0.012, 0.036], [0.045, over(0.04) - 0.004, 0.036], [0.062, R + 0.235, lean(R + 0.235) - 0.012]], 0.011, dark, 20));
  } else {
    const wide = id === 'road' ? 0.034 : 0.05, thick = id === 'road' ? 0.0115 : id === 'ebike' ? 0.0145 : 0.0105;
    for (const s of [1, -1]) g.add(tube([[s * wide, R, 0], [s * wide, R + 0.08, 0.012], [s * wide * 0.86, y0 - (y0 - R) * 0.18, z0 * 0.82], [s * 0.016, y0, z0]], thick, frame), mesh(across(0.011, 0.016), steel, s * (wide + 0.01), R, 0));
    g.add(rounded(wide * 1.75, 0.034, 0.045, frame, 0, over(z0 * 0.86) + 0.006, z0 * 0.86, -0.3, 0.012));
    if (id !== 'road') { const guard = mudguard(R + 0.018, d.tyre * 2.75, -0.55, 1.75, id === 'ebike' ? frame : dark, 0.004); guard.position.y = R; g.add(guard); }
  }
  const [by, bz] = d.bars, slope = (z1 - z0) / (y1 - y0), top = Math.max(y1 + 0.03, by - (id === 'city' ? 0.055 : 0.02));
  if (id === 'road') g.add(bar(V(0, y1, z1), V(0, by - 0.005, z1 + (by - y1) * slope), 0.0175, metal), bar(V(0, by - 0.012, bz + 0.09), V(0, by - 0.012, z1 + (by - y1) * slope), 0.017, metal));
  else if (id === 'mountain') g.add(bar(V(0, y1, z1), V(0, by - 0.02, z1 + (by - y1) * slope), 0.0185, metal), bar(V(0, by - 0.012, z1 + (by - y1) * slope * 0.8), V(0, by - 0.004, bz + 0.012), 0.017, metal));
  else g.add(bar(V(0, y1 - 0.02, z1 - 0.005), V(0, top, id === 'city' ? bz + 0.057 : bz + 0.022), 0.0145, metal));
  if (id === 'city' || id === 'ebike') {
    const b = basket(id === 'city' ? alloyed('#8d9396') : dark, 0.32, 0.2, 0.24); b.position.set(0, by - 0.23, bz - 0.235); g.add(b);
    for (const s of [1, -1]) g.add(bar(V(s * 0.055, R + 0.01, 0), V(s * 0.1, by - 0.228, bz - 0.24), 0.0035, steel));
    g.add(bar(V(0, y1 - 0.005, z1), V(0, by - 0.2, bz - 0.11), 0.007, metal), mesh(new THREE.CylinderGeometry(0.03, 0.024, 0.05, 20).rotateX(Math.PI / 2), metal, 0, by - 0.26, bz - 0.33), mesh(new THREE.CircleGeometry(0.026, 20), glow('#fff6dc'), 0, by - 0.26, bz - 0.356, 0, Math.PI));
  }
}

/** Everything that keeps its place: frame, saddle, chain, guards, rack, battery. */
function chassis(g: THREE.Group, id: CycleId, d: Design, frame: THREE.Material, dark: THREE.Material) {
  const metal = alloyed('#2a2f33'), steel = alloyed('#aab1b6'), { r: R, axle: A, tube: T } = d, front = (p: Spot): Spot => [p[0], p[1] - A], crank = at(d.crank), top = at(front(d.head[0])), low = at(front(d.head[1])), seat = at(d.seat), post = at(d.saddle);
  const near = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k), wide = Math.max(0.055, d.tyre + 0.036);
  g.add(bar(near(low, top, -0.12), near(low, top, 1.1), T * 1.12, frame), mesh(across(0.027, 0.086), frame, 0, crank.y, crank.z));
  if (id === 'ebike') {
    // A low frame to step through, with one thick bent tube
    g.add(tube([[0, low.y + 0.06, low.z + 0.02], [0, low.y - 0.09, low.z + 0.1], [0, 0.37, -0.12], [0, crank.y + 0.02, crank.z - 0.02]], 0.037, frame, 36), bar(crank, seat, T * 0.74, frame), rounded(0.075, 0.09, 0.2, dark, 0, crank.y + 0.17, crank.z + 0.115, 0.28, 0.02));
  } else {
    g.add(bar(crank, seat, T * 0.8, frame), bar(crank.clone().add(V(0, 0.012, -0.015)), near(low, top, 0.16), T, frame, T * 1.1), bar(near(crank, seat, id === 'mountain' ? 0.9 : 0.93), near(low, top, 0.84), T * (id === 'road' ? 0.72 : 0.8), frame));
  }
  g.add(bar(near(crank, seat, 0.95), post.clone().sub(V(0, 0.04, 0)), 0.0135, metal), mesh(new THREE.CylinderGeometry(T * 0.98, T * 0.98, 0.025, 18), metal, 0, seat.y, seat.z, 0.24));
  // Thin stays from the back axle to the seat post and the cranks
  const meet = near(crank, seat, id === 'ebike' ? 0.96 : id === 'road' ? 0.72 : 0.93), clear = R + d.tyre + 0.02;
  for (const s of [1, -1]) {
    const mid = near(V(0, R, A), meet, 0.55);
    g.add(tube([[s * wide, R, A], [s * wide * 0.92, mid.y, mid.z], [s * 0.02, meet.y, meet.z]], id === 'road' ? 0.0068 : 0.0088, frame), tube([[s * wide, R, A], [s * wide * 0.92, (R * 2 + crank.y) / 3, A - (A - crank.z) * 0.42], [s * 0.03, crank.y, crank.z + 0.025]], id === 'road' ? 0.0085 : 0.0105, frame), mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.012, 6).rotateZ(Math.PI / 2), steel, s * (wide + 0.007), R, A));
  }
  // Saddle: narrow nose, wide back, a dip in the middle
  const slim = id === 'road' ? 0.86 : id === 'ebike' ? 1.35 : id === 'city' ? 1.12 : 1, fat = id === 'ebike' ? 1.6 : 1, sz = d.saddle[1] - 0.25, sy = d.saddle[0] - 0.9;
  const rings = [[0.09, 0.012, 0.888], [0.1, 0.02, 0.892], [0.16, 0.024, 0.893], [0.22, 0.038, 0.89], [0.28, 0.064, 0.893], [0.325, 0.074, 0.9], [0.35, 0.062, 0.898], [0.358, 0.04, 0.89]].map(([z, w, y]) => Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2, c = Math.cos(a), k = Math.sin(a); return [c * w * slim, y + sy + (k > 0 ? k * 0.012 : k * 0.035 * fat), z + sz] as [number, number, number]; }));
  const hide = id === 'city' ? paint('#5a3a24', { shininess: 60 }) : dark;
  g.add(loft(rings.reverse(), hide, { closed: true }));
  for (const s of [1, -1]) g.add(tube([[s * 0.02, 0.868 + sy, 0.12 + sz], [s * 0.02, 0.86 + sy, 0.2 + sz], [s * 0.03, 0.872 + sy, 0.3 + sz]], 0.0035, steel));
  // Chain, seen as two runs between ring and sprocket
  const ring = id === 'mountain' ? 0.066 : id === 'road' ? 0.098 : 0.084;
  g.add(bar(V(0.05, crank.y + ring + 0.002, crank.z + 0.01), V(0.046, R + 0.04, A), 0.0035, dark), bar(V(0.05, crank.y - ring - 0.002, crank.z + 0.01), V(0.046, R - 0.04, A), 0.0035, dark));
  if (id !== 'city') g.add(rounded(0.016, 0.075, 0.028, metal, 0.052, R - 0.075, A + 0.012, -0.2), mesh(across(0.014, 0.006), metal, 0.052, R - 0.055, A + 0.008), mesh(across(0.014, 0.006), metal, 0.052, R - 0.1, A - 0.002)); // derailleur
  else g.add(rounded(0.012, 0.075, 0.5, dark, 0.066, (crank.y + R) / 2 + 0.05, (crank.z + A) / 2 - 0.02, 0.1, 0.005)); // chain guard
  if (id === 'road' || id === 'mountain') {
    const m = near(crank, near(low, top, 0.16), 0.5), lean = Math.atan2(low.z - crank.z, low.y - crank.y), bottle = new THREE.Group();
    bottle.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.15, 20), gloss(id === 'road' ? '#e4e7e8' : '#3b4147')), mesh(new THREE.CylinderGeometry(0.018, 0.033, 0.03, 20), dark, 0, 0.09), mesh(new THREE.CylinderGeometry(0.0365, 0.0365, 0.012, 20), metal, 0, -0.03));
    const off = V(0, -Math.sin(lean), Math.cos(lean)).multiplyScalar(T + 0.041); bottle.position.copy(m).add(off); bottle.rotation.x = lean; g.add(bottle);
  }
  const lampAt = (y: number, z: number, w = 0.03) => g.add(rounded(w + 0.01, 0.055, 0.022, dark, 0, y, z), rounded(w, 0.042, 0.01, glow('#ff3b26'), 0, y, z + 0.012));
  if (id === 'city' || id === 'ebike') {
    const guard = mudguard(clear - 0.004, d.tyre * 2.9, -1.0, 1.6, id === 'ebike' ? frame : dark, 0.004); guard.position.set(0, R, A); g.add(guard);
    // Rack over the back wheel, with legs down to the axle
    const y = clear + R + 0.055, z0 = A - 0.2, z1 = A + 0.23;
    for (const s of [1, -1]) g.add(bar(V(s * 0.062, y, z0), V(s * 0.062, y, z1), 0.006, metal), bar(V(s * wide, R + 0.012, A), V(s * 0.062, y, A - 0.05), 0.005, metal), bar(V(s * wide, R + 0.012, A), V(s * 0.062, y, A + 0.12), 0.005, metal), bar(V(s * 0.062, y, z0), V(s * 0.02, y - 0.01, d.seat[1] + 0.03), 0.005, metal));
    for (let i = 0; i < 5; i++) g.add(bar(V(-0.062, y, z0 + ((z1 - z0) * i) / 4), V(0.062, y, z0 + ((z1 - z0) * i) / 4), 0.005, metal));
    lampAt(y - 0.03, z1 + 0.012, 0.05);
    if (id === 'ebike') {
      g.add(rounded(0.13, 0.065, 0.34, dark, 0, y + 0.034, A, 0, 0.02), mesh(across(0.012, 0.004), glow('#58d68a'), 0.0665, y + 0.04, A - 0.1));
      const tag = plate('AX 1965', 0.17, 0.075, '#15171a', '#eceded'); tag.position.set(0, y - 0.1, z1 + 0.014); g.add(tag);
      g.add(mesh(new THREE.CircleGeometry(0.018, 16).rotateY(Math.PI / 2), paint('#e8761e'), 0.0195, 0.47, d.seat[1] - 0.045)); // the seal of approval
    }
    g.add(bar(V(-0.05, crank.y - 0.01, crank.z + 0.05), V(-0.1, 0.09, A - 0.12), 0.008, metal)); // stand, folded back
  } else lampAt(d.seat[0] + 0.07, d.seat[1] + 0.045);
}

function assemble(id: CycleId, colour: string) {
  const d = DESIGNS[id], root = new THREE.Group(), fixed = new THREE.Group(), frame = gloss(colour), metal = alloyed('#2a2f33'), dark = paint('#1a1d1f', { shininess: 45 }), steel = alloyed('#aab1b6');
  chassis(fixed, id, d, frame, dark);
  const back = wheel(d, true); back.position.set(0, d.r, d.axle);
  // Everything that turns with the bars
  const turning = new THREE.Group(), steer = new THREE.Group(), front = wheel(d), top = bars(id, d);
  turning.position.z = -d.axle; front.position.y = d.r; top.position.set(0, ...d.bars); steer.add(top); fork(steer, id, d, frame, dark); turning.add(front, steer);
  // Chainring and cranks
  const chainset = new THREE.Group(), ring = id === 'mountain' ? 0.064 : id === 'road' ? 0.096 : 0.082, C = d.arm;
  chainset.position.copy(at(d.crank));
  chainset.add(mesh(new THREE.TorusGeometry(ring, 0.0045, 6, 40).rotateY(Math.PI / 2), steel, 0.05), bar(V(0.078, 0, 0), V(0.082, C, 0), 0.0125, metal, 0.009), bar(V(-0.078, 0, 0), V(-0.082, -C, 0), 0.0125, metal, 0.009), mesh(across(0.012, 0.16, 14), metal));
  if (id === 'road') chainset.add(mesh(new THREE.TorusGeometry(ring * 0.72, 0.004, 6, 36).rotateY(Math.PI / 2), metal, 0.044));
  for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5; chainset.add(bar(V(0.05, 0, 0), V(0.05, Math.cos(a) * ring, Math.sin(a) * ring), 0.006, metal)); }
  // Pedals stay level while the cranks go round
  const pedals = [1, -1].map((s) => { const p = fuse(new THREE.Group().add(rounded(id === 'road' ? 0.07 : 0.095, 0.018, id === 'mountain' ? 0.095 : 0.075, metal, 0, 0, 0, 0, 0.006), box(0.08, 0.006, 0.008, steel, 0, 0.011, 0.026), box(0.08, 0.006, 0.008, steel, 0, 0.011, -0.026))); p.position.set(s * 0.13, d.crank[0] + s * C, d.crank[1]); root.add(p); return { s, p }; });
  fuse(fixed); fuse(steer); fuse(front); fuse(back); fuse(chainset);
  root.add(fixed, turning, back, chainset);
  root.traverse((o) => { o.castShadow = true; });
  // The frame shares its lacquer with other parts, so a new colour goes on wherever the old one was
  const was = new THREE.Color(colour), now = new THREE.Color();
  root.userData.paint = (hex: string) => {
    now.set(hex);
    root.traverse((o) => {
      const c = (o as THREE.Mesh).geometry?.attributes.color;
      if (!c || !((o as THREE.Mesh).material as THREE.MeshPhysicalMaterial).clearcoat) return;
      for (let i = 0; i < c.count; i++) if (Math.abs(c.getX(i) - was.r) + Math.abs(c.getY(i) - was.g) + Math.abs(c.getZ(i) - was.b) < 1e-4) c.setXYZ(i, now.r, now.g, now.b);
      c.needsUpdate = true;
    });
    was.copy(now);
  };
  root.userData.dispose = () => root.traverse((o) => { const it = o as THREE.Mesh; if (it.isMesh) { it.geometry.dispose(); (it.material as THREE.Material).dispose(); } });
  return { d, root, front, back, turning, chainset, pedals };
}

/** A bicycle on its own, facing -z on y = 0, without a rider. */
export const cycleShape = (id: CycleId, colour = DESIGNS[id].colours[0].hex): THREE.Object3D => assemble(id, colour).root;

/** A bicycle to ride. */
export function cycleModel(id: CycleId, colour = DESIGNS[id].colours[0].hex): Model {
  const { d, root, front, back, turning, chainset, pedals } = assemble(id, colour), [cy, cz] = d.crank;
  const light = beam(3.4, 11, '#fff1cf'); light.position.z -= 0.6; root.add(light);
  const rider = ride(root);
  let pedal = 0.6, effort = 0, still = 1;
  const hips = V(0, 0, 0), grip = V(0, 0, 0), ball = V(0, 0, 0);
  return {
    root,
    update(m, dt) {
      const v = Math.abs(m.speed), soft = Math.min(1, dt * 4);
      front.rotation.x = back.rotation.x = -m.distance / d.r;
      turning.rotation.y = -m.steer * 1.4;
      (light.material as THREE.MeshBasicMaterial).opacity = 0.45 * m.night;
      effort += ((m.throttle && v > 0.1 ? 1 : 0) - effort) * soft;
      still += ((v < 0.2 ? 1 : 0) - still) * soft;
      pedal -= Math.min(v * 1.05, 9.5) * effort * dt;
      // Coasting: the cranks settle level, as riders do
      const level = Math.PI / 2 + Math.round((pedal - Math.PI / 2) / Math.PI) * Math.PI;
      pedal += (level - pedal) * Math.min(1, dt * 2) * (1 - effort) * (1 - still);
      chainset.rotation.x = pedal;
      const spots = pedals.map(({ s, p }) => { const a = pedal + (s > 0 ? 0 : Math.PI); p.position.y = cy + Math.cos(a) * d.arm; p.position.z = cz + Math.sin(a) * d.arm; return p.position; });
      const r = rider.now; if (!r) return;
      // Hips rock over the pedals, the back works a little against them, and drops lower at speed
      const rock = Math.sin(pedal) * effort, low = Math.min(1, v / 8) * d.eager, wait = still, [b0, b1, b2] = d.bend;
      hips.set(rock * 0.012 + 0.05 * wait, d.saddle[0] + 0.085 - 0.03 * wait, d.saddle[1] - 0.09 * wait);
      r.trunk(hips, [b0 + low, b1 + low * 0.5, b2], m, dt, rock * 0.03 - 0.07 * wait);
      pedals.forEach(({ s }, i) => {
        const a = pedal + (s > 0 ? 0 : Math.PI), side = s > 0 ? '.R' : '.L';
        // The heel comes up at the back of the turn and drops while pressing down
        const heel = 0.2 + Math.sin(a) * 0.2, down = s > 0 ? wait : 0;
        ball.copy(spots[i]).setX(s * 0.125); ball.y += 0.004;
        if (down) ball.lerp(grip.set(0.27, 0.004, 0.02), down);
        r.step(side, ball, heel * (1 - down) + 0.25 * down, 0.08 + 0.12 * down, V(s * 0.05 + down * 0.15, 0.3, -1), down);
      });
      const a = turning.rotation.y, [gx, gy, gz] = d.grip, [kx, ky, kz] = d.knuckles;
      for (const s of [-1, 1]) {
        const x = s * gx;
        r.hold(s < 0 ? '.L' : '.R', grip.set(x * Math.cos(a) + gz * Math.sin(a), gy, -d.axle + gz * Math.cos(a) - x * Math.sin(a)), V(s * kx, ky, kz));
      }
      r.eyes(m.view === 'first');
    },
  };
}
