import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DARK, DO, FRONT, GLASS, PAINT, PLATE, REAR, RIM, TYRE, box, detail, limb, look, pair, pebble, rolls, solid, wheels, type Look } from './shapes';
import { CARS, carBody, decal, type Car } from './car';
import { cityBus } from './coach';
import { axle, frame, heavyWheels, hull } from './heavy';
import { cab, lettering } from './truck';
export { DO };

/** Something on each side of a vehicle. */
const both = (go: (side: 'left' | 'right', s: number) => THREE.BufferGeometry[]) => [...go('right', 1), ...go('left', -1)];
const car = (name: Car) => () => [...carBody(name), ...wheels(CARS[name].W - 0.02, CARS[name].r, 0.22, CARS[name].axles, false)];
const saloon = car('saloon');
/** A hybrid with a lit sign on its roof. */
const taxi = () => [...car('lift')(), pebble(0.72, 0.2, 0.2, 0, 1.6, -0.42, PAINT), box(0.6, 0.15, 0.24, 0, 1.6, -0.42, DARK), ...[-0.297, -0.543].flatMap((f, i) => decal('taxi', 0.5, 0.125, 0, 1.6, f, i ? 'back' : 'front')), ...both((side, s) => decal('door', 0.6, 0.19, s * 0.905, 0.62, 0.32, side))];
const van = car('van');
/** Blue and red lamps across the roof. */
const lamps = (y: number, f: number) => [box(1.1, 0.05, 0.26, 0, y - 0.05, f, DARK), box(0.5, 0.12, 0.24, -0.28, y + 0.03, f, ['#1c43d8', DO.flash]), box(0.5, 0.12, 0.24, 0.28, y + 0.03, f, ['#d3201c', DO.flash])];
/** Broad bands along both sides, just proud of the body. */
const band = (x: number, y: number, h: number, from: number, to: number, colour: string) => pair(0.02, h, to - from, x, y, (from + to) / 2, [colour]);
const police = () => [...saloon(), ...lamps(1.555, -0.3), ...band(0.905, 0.66, 0.2, -0.9, 0.96, '#1b2f7d'), ...band(0.905, 0.52, 0.05, -0.9, 0.96, '#c5222a'), ...both((side, s) => decal('policeDark', 0.62, 0.19, s * 0.918, 0.66, 0.1, side)), ...decal('police', 0.5, 0.12, -0.42, 0.97, -2.3, 'back')];
const ambulance = () => [...van(), ...lamps(2.045, 1.0), box(1.24, 0.1, 2.9, 0, 2.06, -0.75, PAINT), ...lamps(2.08, -2.05), ...both((side, s) => [...decal('chequers', 3.6, 0.3, s * 0.889, 0.82, -0.55, side, 6), ...decal('ambulance', 1.3, 0.2, s * 0.862, 1.44, -1.37, side, 1, 0.13)]), ...decal('ambulance', 0.9, 0.14, 0, 0.98, -2.365, 'back')];

/** Cab, chassis and wheels of a working lorry, with its load bed behind. `back` is where the frame ends. */
function truck(front: number, back: number, axles: number[], rails: [number, number][], colour = PAINT) {
  return [...cab(front, true, colour), ...heavyWheels(1.2, 0.5, 0.3, axles, 1.16), ...axles.flatMap((f) => axle(1.2, 0.5, f, 0.82)), ...frame(front - 1.7, back, 1.15, 0.92, axles[0] - 1.5, rails)];
}
const STEEL: Look = ['#8a8d8e'];
function mixer() {
  const n = detail.fine ? 22 : 9, drum = new THREE.LatheGeometry([[0, -2.75], [0.5, -2.75], [0.62, -2.4], [1.15, -0.7], [1.18, -0.2], [1.18, 0.5], [1.05, 1.1], [0.75, 1.75], [0, 1.9]].map(([r, y]) => new THREE.Vector2(r, y)), n), tilt = (g: THREE.BufferGeometry) => g.rotateX(-Math.PI / 2 + 0.2).translate(0, 2.55, 0.75);
  // Two spiral bands in the paint of the lorry show that the drum turns
  const bands = [0, Math.PI].map((from) => { const pos: number[] = [], m = n; for (let i = 0; i < m; i++) { const p = (k: number, up: number) => { const t = k / m, y = -2.0 + 2.6 * t + up, r = 0.012 + (y < -0.7 ? 0.62 + ((y + 2.4) / 1.7) * 0.53 : y < 0.5 ? 1.17 : 1.18), a = from + t * Math.PI * 1.5; return [r * Math.sin(a), y, r * Math.cos(a)]; }; const [a, b, c, d] = [p(i, 0), p(i + 1, 0), p(i + 1, 0.3), p(i, 0.3)]; pos.push(...a, ...b, ...c, ...a, ...c, ...d); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); return look(tilt(g), PAINT); });
  return [...truck(4.1, -3.9, [3.1, -1.7, -3.0], [[1.7, -1.0]]), look(tilt(drum), ['#e8e7e2']), ...bands, look(new THREE.CylinderGeometry(0.34, 0.34, 1.7, n).rotateZ(Math.PI / 2).translate(0, 1.75, -1.75), ['#d8dad6']), box(1.5, 1.3, 0.16, 0, 1.65, -2.75, DARK), ...pair(0.1, 2.5, 0.12, 0.7, 2.2, -3.2, STEEL), ...pair(0.34, 0.07, 0.07, 0.56, 3.42, -3.26, STEEL), box(1.76, 0.1, 0.14, 0, 1.03, -3.24, DARK), box(1.76, 0.05, 0.05, 0, 1.6, -3.31, STEEL), box(0.9, 0.46, 0.34, 0, 1.22, 1.75, DARK),
    look(new THREE.CylinderGeometry(0.62, 0.3, 0.7, n, 1, true).translate(0, 3.55, 3.55), STEEL), look(new THREE.CylinderGeometry(0.24, 0.2, 1.3, 10, 1, true).rotateX(-0.9).translate(0, 1.95, 4.1), STEEL), ...(detail.fine ? [0, 1, 2, 3, 4] : []).map((i) => box(0.42, 0.03, 0.05, 0.86, 1.3 + i * 0.4, -3.35, STEEL)), ...pair(0.03, 2.1, 0.03, 0.86, 2.2, -3.35, STEEL)];
}
/** A refuse lorry: a smooth body with the hopper and its lifting arms at the back. */
const compactor = () => [...truck(4, -3.3, [3.0, -1.6, -2.9], [[1.6, -0.9]]), hull({ F: 1.9, B: -2.95, W: 1.17, rf: 0.12, rb: 0.05, y: [0.98, 1.15, 2.7, 3.02, 3.12], along: detail.fine ? [0.6, -0.9, -2.0] : [], inward: [[0.98, 0.1], [1.15, 0], [2.7, 0], [3.02, 0.12], [3.12, 0.3]], skin: () => PAINT }),
  ...pair(0.05, 0.1, 4.5, 1.17, 1.24, -0.5, ['#c9ccca']), ...(detail.fine ? pair(0.03, 0.03, 4.4, 1.18, 2.62, -0.5, DARK) : []), ...pair(0.09, 1.9, 0.85, 1.12, 1.95, -3.3, DARK), box(2.2, 0.8, 0.8, 0, 2.55, -3.3, ['#33383b']), box(2.16, 0.5, 0.95, 0, 1.1, -3.3, ['#26292b']), box(2.0, 0.9, 0.1, 0, 1.75, -2.98, ['#0c0d0e']), ...pair(0.08, 0.08, 1.0, 0.95, 1.38, -3.55, ['#c5a51f']), ...tails(-3.8),
  ...(detail.fine ? [...[0, 1, 2, 3, 4].map((i) => box(0.3, 0.03, 0.04, -0.7, 1.4 + i * 0.32, -3.74, STEEL)), ...[-0.85, -0.55].map((x) => box(0.035, 1.6, 0.04, x, 2.0, -3.72, STEEL))] : []), box(0.22, 0.12, 0.16, 0, 3.02, -3.2, ['#e08a1c', DO.flash])];
const tipper = () => [...truck(4, -3.7, [3.0, -1.6, -2.9], [[1.6, -0.9]]), box(2.34, 0.16, 5.6, 0, 1.15, -0.95, DARK), ...pair(0.08, 1.35, 5.6, 1.15, 1.85, -0.95, PAINT), box(2.3, 1.35, 0.08, 0, 1.85, -3.72, PAINT), box(2.3, 1.7, 0.08, 0, 2.02, 1.82, PAINT), box(2.3, 0.08, 0.7, 0, 2.86, 2.1, PAINT),
  ...pair(0.13, 0.09, 5.65, 1.16, 2.52, -0.95, PAINT), box(2.2, 0.9, 5.5, 0, 1.85, -0.95, ['#6f5b41']), ...(detail.fine ? [[0.5, 0.5], [-1.2, -0.35], [-2.6, 0.3]].map(([f, x]) => look(new THREE.SphereGeometry(1, 14, 8).scale(0.95, 0.42, 1.1).translate(x * 0.4, 2.2, -f), ['#7d6749'])) : []), ...(detail.fine ? [-3.6, -2.7, -1.8, -0.9, 0, 0.9, 1.7] : [-2.7, -0.9, 0.9]).flatMap((f) => pair(0.07, 1.3, 0.1, 1.22, 1.84, f, PAINT)), ...pair(0.05, 0.08, 0.05, 1.1, 1.22, -3.8, STEEL)];
/** A tractor with a 20 or 40 foot container: ribbed steel, corner castings and doors with their locking bars. */
const trailer = () => {
  const L = 9.6, mid = -1.85, ribs = detail.fine ? 34 : 6, end = mid - L / 2;
  return [...truck(7, 1.6, [6, 3.4], [], ['#c4c7c7']), ...heavyWheels(1.17, 0.5, 0.3, [-4, -5.2], 0, true), ...[-4, -5.2].flatMap((f) => axle(1.17, 0.5, f, 1.0)), box(0.9, 0.33, L, 0, 1.165, mid, DARK), ...tails(-6.67), box(2.44, 2.59, L, 0, 2.62, mid, ['#ffffff', DO.paint]),
    ...Array.from({ length: ribs }, (_, i) => pair(0.03, 2.3, (L - 0.4) / ribs / 2, 1.225, 2.62, end + 0.2 + ((i + 0.5) * (L - 0.4)) / ribs, PAINT)).flat(), ...(detail.fine ? [end + 0.09, mid + L / 2 - 0.09] : []).flatMap((f) => [1.4, 3.84].flatMap((y) => pair(0.05, 0.13, 0.18, 1.215, y, f, PAINT))),
    ...(detail.fine ? [-0.9, -0.35, 0.35, 0.9] : []).flatMap((x) => [box(0.035, 2.4, 0.04, x, 2.62, end - 0.03, STEEL), box(0.2, 0.03, 0.03, x + 0.08, 2.3, end - 0.05, STEEL)]), box(0.02, 2.45, 0.02, 0, 2.62, end - 0.005, DARK), ...pair(0.09, 0.75, 0.09, 0.95, 0.62, 1.0, DARK), box(2.0, 0.1, 0.08, 0, 0.62, end + 0.05, ['#d9d9d4']),
    // Crossbar behind the lamps, brackets of the bumper, and the beam that carries the legs
    box(2.36, 0.17, 0.08, 0, 1.06, end + 0.03, DARK), ...pair(0.08, 0.4, 0.07, 0.42, 0.82, end + 0.05, DARK), box(1.98, 0.12, 0.12, 0, 0.98, 1.0, DARK)];
};
const tails = (f: number) => [...pair(0.42, 0.14, 0.05, 0.9, 1.06, f, REAR), box(0.5, 0.11, 0.03, 0, 1.06, f, PLATE)];
/** The light lorry under both kinds of load. */
const light = () => [...cab(3.1, false), ...heavyWheels(1.0, 0.4, 0.24, [2.2, -1.5], 1.14), ...[2.2, -1.5].flatMap((f) => axle(1.0, 0.4, f, 0.64)), box(0.85, 0.11, 4.4, 0, 0.88, -0.86, DARK), ...frame(1.4, -3.12, 1.0, 0.74, 0.75, [[-0.0, -0.95]]), box(2.02, 0.12, 4.5, 0, 0.98, -0.86, ['#74777a'])];
/** An open lorry with a canopy, taking people to work. */
const crew = () => [...light(), ...[1, -1].map((s) => box(0.36, 0.24, 4.2, s * 0.68, 1.15, -0.86, ['#6d7073'])), ...pair(0.05, 0.45, 4.5, 0.99, 1.26, -0.86, PAINT), box(2.0, 0.45, 0.05, 0, 1.26, -3.1, PAINT), box(2.0, 0.5, 0.05, 0, 1.3, 1.36, PAINT), box(2.1, 0.05, 4.6, 0, 2.62, -0.86, ['#3d6d9b']), ...pair(0.03, 0.2, 4.6, 1.05, 2.52, -0.86, ['#36608a']), ...[1.3, -0.1, -1.6, -3.05].flatMap((f) => pair(0.05, 1.5, 0.05, 0.97, 1.86, f, RIM)), ...pair(0.04, 0.04, 4.4, 0.98, 1.85, -0.86, RIM), ...(detail.fine ? pair(0.04, 0.04, 4.4, 0.98, 1.62, -0.86, RIM) : []),
  ...[0.7, -0.1, -0.9, -1.7, -2.5].flatMap((f, i) => [1, -1].flatMap((s) => { const k = (i + (s > 0 ? 1 : 0)) % 3; if (!detail.fine) return [box(0.3, 0.6, 0.3, s * 0.7, 1.5, f, [['#c8d43f', '#e07f28', '#4b6f94'][k]]), box(0.24, 0.3, 0.24, s * 0.68, 1.95, f, [['#d8b020', '#ecebe6', '#d8b020'][k]])]; return [look(new THREE.CapsuleGeometry(0.15, 0.3, 2, 10).translate(s * 0.7, 1.55, -f), [['#c8d43f', '#e07f28', '#4b6f94'][k]]), limb([s * 0.7, 1.3, f], [s * 0.35, 1.32, f], 0.09, cloth), look(new THREE.SphereGeometry(0.12, 12, 8).translate(s * 0.68, 1.97, -f), ['#8a5a3c']), look(new THREE.SphereGeometry(0.145, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(s * 0.68, 1.99, -f), [['#f0c419', '#ecebe6', '#f0c419'][k]])]; }))];
const lorry = () => [...light(), box(2.04, 2.0, 4.46, 0, 2.05, -0.86, ['#dcddd9']), ...[1.05, 3.04].flatMap((y) => pair(0.05, 0.07, 4.5, 1.01, y, -0.86, STEEL)), ...[1.36, -3.08].flatMap((f) => pair(0.06, 2.02, 0.06, 1.0, 2.05, f, STEEL)), ...(detail.fine ? [0.6, -0.15, -0.9, -1.65, -2.4] : [-0.1, -1.6]).flatMap((f) => pair(0.02, 1.9, 0.05, 1.025, 2.05, f, ['#b9bbb8'])),
  box(0.03, 1.86, 0.03, 0, 2.05, -3.1, ['#8b8d8b']), ...pair(0.03, 1.86, 0.04, 0.42, 2.05, -3.11, STEEL), ...pair(0.24, 0.03, 0.05, 0.5, 1.6, -3.12, STEEL), ...both((side, s) => [lettering('names', 3.1, 0.31, s * 1.042, 2.45, -0.86, side)])];
const bus = () => cityBus(2);
const single = () => cityBus(1);
/** A delivery rider: a scooter, with a big insulated box in the colour of the rider's shirt. */
const courier = () => [...scooter(), ...rider(), box(0.5, 0.5, 0.48, 0, 1.15, -0.76, PAINT), box(0.51, 0.04, 0.49, 0, 1.25, -0.76, ['#e9e9e6'])];
const cloth: Look = ['#3a4148'], tee: Look = ['#ffffff', DO.paint], skin: Look = ['#a87855'];
/** A big scooter with a step-through floor, as many ride here now, with a box on its rack. */
function scooter() {
  const r = 0.27, sides = [1, -1], fine = detail.fine, plastic: Look = ['#1a1c1e'];
  const wheel = (f: number) => [look(new THREE.TorusGeometry(r - 0.062, 0.062, fine ? 8 : 3, fine ? 22 : 9).rotateY(Math.PI / 2).translate(0, r, -f), TYRE), look(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.05, fine ? 14 : 7).rotateZ(Math.PI / 2).translate(0, r, -f), DARK),
    ...(fine ? [...[0, 1, 2, 3, 4].map((k) => look(new THREE.BoxGeometry(0.07, 0.17, 0.03).translate(0, 0.09, 0).rotateX((k * 2 * Math.PI) / 5).translate(0, r, -f), RIM)), look(new THREE.TorusGeometry(r * 0.56, 0.02, 5, 18).rotateY(Math.PI / 2).translate(0, r, -f), RIM), look(new THREE.RingGeometry(0.05, 0.1, 14).rotateY(Math.PI / 2).translate(0.052, r, -f), ['#777c80'])] : [])].map((g) => rolls(g, r, f));
  // Rings from the ground up: height, metres back, half width, half depth
  return [...wheel(0.66), ...wheel(-0.63),
    // Nose, leg shield and floor
    loft([[0.4, -0.42, 0.12, 0.1], [0.6, -0.5, 0.19, 0.13], [0.8, -0.52, 0.2, 0.14], [0.95, -0.47, 0.15, 0.12], [1.03, -0.42, 0.1, 0.07]], PAINT), loft([[0.36, -0.32, 0.15, 0.06], [0.7, -0.36, 0.17, 0.07], [0.98, -0.36, 0.13, 0.06]], plastic), pebble(0.36, 0.1, 0.56, 0, 0.33, 0.08, plastic), ...(fine ? [pebble(0.17, 0.14, 0.4, 0, 0.47, 0.1, PAINT)] : []),
    // Body below the seat and the tail
    loft([[0.34, 0.2, 0.13, 0.22], [0.5, 0.26, 0.17, 0.3], [0.66, 0.34, 0.17, 0.42], [0.76, 0.4, 0.14, 0.44]], PAINT), pebble(0.27, 0.13, 0.42, 0, 0.8, -0.12, plastic), pebble(0.25, 0.14, 0.38, 0, 0.84, -0.46, plastic),
    // Lamps, screen, mudguards
    ...sides.flatMap((s) => [pebble(0.13, 0.065, 0.1, s * 0.085, 0.86, 0.6, FRONT, -s * 0.5), pebble(0.09, 0.05, 0.05, s * 0.07, 0.75, -0.86, REAR, s * 0.4)]), look(new THREE.CylinderGeometry(0.17, 0.2, 0.34, fine ? 12 : 5, 1, true, Math.PI * 0.68, Math.PI * 0.64).rotateX(0.5).translate(0, 1.1, -0.35), GLASS), pebble(0.13, 0.05, 0.44, 0, 0.55, 0.68, PAINT), ...(fine ? [pebble(0.13, 0.05, 0.34, 0, 0.55, -0.72, plastic), pebble(0.12, 0.2, 0.46, -0.11, 0.34, -0.42, ['#54585b'] as Look), pebble(0.2, 0.1, 0.22, 0, 0.74, -0.76, PAINT)] : []),
    ...sides.flatMap((s) => [limb([s * 0.075, r, 0.66], [s * 0.075, 0.7, 0.54], 0.02, RIM), limb([s * 0.1, r, -0.63], [s * 0.12, 0.66, -0.52], 0.02, ['#a5762c']), limb([0, 1.0, 0.42], [s * 0.33, 1.03, 0.36], 0.018, DARK), ...(fine ? [limb([s * 0.24, 1.02, 0.38], [s * 0.33, 1.2, 0.44], 0.007, DARK), pebble(0.13, 0.08, 0.03, s * 0.35, 1.22, 0.44, DARK)] : [])]),
    limb([0.13, 0.34, -0.2], [0.17, 0.4, -0.5], 0.026, RIM), limb([0.17, 0.4, -0.48], [0.18, 0.46, -0.86], 0.052, ['#6d7276']),
    limb([0, 0.66, -0.78], [0, 0.5, -0.92], 0.025, DARK), box(0.2, 0.155, 0.012, 0, 0.54, -0.918, DARK), lettering('plates', 0.19, 0.145, 0, 0.54, -0.932, 'back', -0.2), box(0.2, 0.02, 0.26, 0, 0.88, -0.74, DARK)];
}
/** What is carried on the rack: a rounded lockable box with a red reflector. */
const crate = () => [!detail.fine ? pebble(0.42, 0.34, 0.38, 0, 1.05, -0.8, ['#1b1d1f']) : loft([[0.89, 0.8, 0.17, 0.15], [0.97, 0.8, 0.2, 0.185], [1.07, 0.8, 0.205, 0.19], [1.16, 0.79, 0.19, 0.175], [1.21, 0.78, 0.12, 0.11], [1.215, 0.78, 0.01, 0.01]], ['#1b1d1f']), pebble(0.26, 0.05, 0.04, 0, 1.08, -0.98, REAR)];
/** A small motorcycle of the kind most people ride here: step-through frame, painted tank and tail, box on the rack. */
function bike() {
  const hoop = (f: number) => [look(new THREE.TorusGeometry(0.25, 0.05, detail.fine ? 8 : 4, detail.fine ? 24 : 12).rotateY(Math.PI / 2).translate(0, 0.3, -f), TYRE), ...(detail.fine ? [look(new THREE.TorusGeometry(0.2, 0.014, 5, 18).rotateY(Math.PI / 2).translate(0, 0.3, -f), RIM), look(new THREE.CylinderGeometry(0.05, 0.05, 0.11, 8).rotateZ(Math.PI / 2).translate(0, 0.3, -f), RIM),
    ...[0, 1, 2, 3, 4].map((k) => look(new THREE.BoxGeometry(0.02, 0.2, 0.035).translate(0, 0.1, 0).rotateX((k * 2 * Math.PI) / 5).translate(0, 0.3, -f), RIM))] : [look(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 8).rotateZ(Math.PI / 2).translate(0, 0.3, -f), RIM)])].map((g) => rolls(g, 0.3, f));
  const sides = [1, -1];
  return [...hoop(0.64), ...hoop(-0.62), pebble(0.2, 0.26, 0.38, 0, 0.44, 0.02, ['#4a4d50']), pebble(0.17, 0.24, 0.5, 0, 0.74, 0.22, PAINT), pebble(0.2, 0.17, 0.62, 0, 0.7, -0.4, PAINT), pebble(0.25, 0.1, 0.66, 0, 0.82, -0.26, ['#141516']),
    pebble(0.26, 0.24, 0.16, 0, 0.92, 0.5, PAINT), pebble(0.16, 0.12, 0.09, 0, 0.92, 0.58, FRONT), pebble(0.12, 0.05, 0.3, 0, 0.6, 0.64, PAINT), pebble(0.15, 0.08, 0.06, 0, 0.72, -0.73, REAR), lettering('plates', 0.19, 0.145, 0, 0.56, -0.795, 'back', -0.2), box(0.2, 0.155, 0.012, 0, 0.56, -0.782, DARK),
    ...sides.flatMap((s) => [limb([s * 0.08, 0.3, 0.66], [s * 0.08, 0.86, 0.46], 0.022, RIM), limb([s * 0.09, 0.3, -0.62], [s * 0.1, 0.66, -0.46], 0.018, DARK), limb([0, 0.98, 0.44], [s * 0.33, 1.02, 0.36], 0.016, DARK), ...(detail.fine ? [limb([s * 0.25, 1.01, 0.38], [s * 0.3, 1.2, 0.42], 0.007, DARK), pebble(0.1, 0.07, 0.03, s * 0.32, 1.22, 0.42, DARK)] : [])]),
    limb([0, 0.42, 0.5], [0, 0.74, -0.1], 0.035, DARK), limb([0.13, 0.36, -0.05], [0.15, 0.42, -0.72], 0.04, RIM), box(0.24, 0.02, 0.3, 0, 0.84, -0.7, DARK), pebble(0.38, 0.3, 0.34, 0, 1.01, -0.72, ['#1d1f21'])];
}
/** A body through ellipses: [height, metres back, half width, half depth], from the bottom up. */
function loft(rings: number[][], k: Look) {
  const n = detail.fine ? 14 : 6, pos: number[] = [], kind: Look[] = [], at = ([y, z, w, d]: number[], i: number) => { const a = (i / n) * Math.PI * 2; return [w * Math.sin(a), y, z + d * Math.cos(a)]; };
  for (let r = 1; r < rings.length; r++) for (let i = 0; i < n; i++) {
    const a = at(rings[r - 1], i), b = at(rings[r - 1], i + 1), c = at(rings[r], i + 1), d = at(rings[r], i);
    pos.push(...a, ...b, ...c, ...a, ...c, ...d); kind.push(k, k);
  }
  return solid(pos, kind);
}
/** An arm or a leg that gets thinner towards its end. */
const taper = (a: number[], b: number[], ra: number, rb: number, k: Look) => { const A = new THREE.Vector3(a[0], a[1], -a[2]), B = new THREE.Vector3(b[0], b[1], -b[2]), d = B.clone().sub(A); return look(new THREE.CylinderGeometry(rb, ra, d.length() + (detail.fine ? 0 : rb), detail.fine ? 10 : 5, 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2), k); };
const ball = (r: number, x: number, y: number, f: number, k: Look) => (detail.fine ? [look(new THREE.SphereGeometry(r, 10, 7).translate(x, y, -f), k)] : []);
/** Leans slightly forward, knees at the tank, in a full helmet with a dark visor. */
function rider() {
  const shoe: Look = ['#1d1b1a'], glove: Look = ['#25272a'], shell: Look = ['#e8e8e6'], fine = detail.fine;
  const helmet = new THREE.SphereGeometry(0.142, fine ? 18 : 9, fine ? 12 : 6).scale(0.94, 1.02, 1.1).translate(0, 1.585, -0.02), visor = new THREE.SphereGeometry(0.147, fine ? 14 : 6, fine ? 5 : 2, Math.PI * 1.13, Math.PI * 0.74, Math.PI * 0.37, Math.PI * 0.24).scale(0.94, 1.02, 1.1).translate(0, 1.585, -0.02);
  return [loft([[0.84, 0.28, 0.15, 0.13], [0.95, 0.27, 0.165, 0.125], [1.1, 0.22, 0.15, 0.11], [1.28, 0.15, 0.185, 0.12], [1.4, 0.11, 0.2, 0.105], [1.45, 0.08, 0.15, 0.08], [1.48, 0.06, 0.06, 0.06]], tee), look(helmet, shell), look(visor, GLASS),
    ...(fine ? [pebble(0.17, 0.09, 0.1, 0, 1.51, 0.12, shell), box(0.12, 0.012, 0.01, 0, 1.52, 0.172, DARK), look(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 10).translate(0, 1.49, 0.04), skin), loft([[1.21, 0.182, 0.178, 0.118], [1.25, 0.166, 0.184, 0.122]], ['#d9dfd2']), loft([[0.835, 0.28, 0.156, 0.136], [0.875, 0.278, 0.161, 0.134]], ['#17191b'])] : []),
    ...[1, -1].flatMap((s) => [taper([s * 0.1, 0.89, -0.22], [s * 0.2, 0.79, 0.2], 0.095, 0.068, cloth), taper([s * 0.2, 0.79, 0.2], [s * 0.19, 0.37, 0.0], 0.066, 0.045, cloth), ...ball(0.069, s * 0.2, 0.79, 0.2, cloth),
      pebble(0.1, 0.1, 0.27, s * 0.195, 0.325, 0.05, shoe), taper([s * 0.185, 1.38, -0.11], [s * 0.285, 1.16, 0.06], 0.062, 0.05, tee), ...ball(0.066, s * 0.18, 1.385, -0.11, tee), ...ball(0.05, s * 0.285, 1.16, 0.06, tee),
      taper([s * 0.285, 1.16, 0.06], [s * 0.31, 1.05, 0.31], 0.045, 0.034, skin), pebble(0.085, 0.075, 0.11, s * 0.315, 1.035, 0.36, glove)])];
}

/** Front at -z, tyres on y = 0, middle of the wheels at the origin. */
export const MODELS = { hatch: car('hatch'), saloon, fast: car('fast'), suv: car('suv'), cross: car('cross'), mpv: car('mpv'), taxi, van, lorry, bus, bike: () => [...bike(), ...rider()], scooter: () => [...scooter(), ...crate(), ...rider()], parked: bike, stood: () => [...scooter(), ...crate()], courier, single, crew, tipper, compactor, mixer, trailer, police, ambulance } as const;
export function model(name: keyof typeof MODELS, close = false) {
  detail.fine = close;
  const g = mergeGeometries(MODELS[name]());
  detail.fine = false;
  g.computeBoundingBox();
  return g;
}
/** Any car from far away, 1 m wide and long. */
export const block = () => mergeGeometries([box(1, 0.55, 1, 0, 0.55, 0, PAINT), box(0.86, 0.42, 0.5, 0, 1.02, -0.06, GLASS), box(0.8, 0.05, 0.4, 0, 1.25, -0.06, PAINT), box(0.94, 0.28, 0.9, 0, 0.16, 0, DARK)]);
