import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DARK, DO, FRONT, GLASS, PAINT, PLATE, REAR, RIM, TYRE, box, detail, limb, look, pair, pebble, rolls, solid, wheels, type Look } from './shapes';
import { CARS, carBody, type Car } from './car';
export { DO };

/** A slice across a body: metres forward, bottom, waist and top heights, and half widths at the waist and top. */
interface Cut { f: number; low: number; waist: number; top: number; w: number; tw: number }
/** What fills the space above the waist up to the next slice. */
type Fill = 'metal' | 'side' | 'screen' | 'pillar';

/** A smooth body stretched over its slices, front to back or back to front. */
function body(cuts: Cut[], fills: Fill[], skirt: Look = DARK) {
  if (detail.fine) return shell(cuts, fills, skirt);
  const ring = (c: Cut) => { const edge = Math.min(0.07, (c.top - c.waist) * 0.3); return [[0, c.low], [c.w * 0.93, c.low], [c.w * 0.985, c.low + 0.13], [c.w, (c.low + c.waist) / 2 + 0.06], [c.w * 0.97, c.waist], [c.tw, c.top - edge], [c.tw * 0.88, c.top], [0, c.top + 0.025]] as const; };
  const pos: number[] = [], kind: Look[] = [];
  const tri = (a: number[], b: number[], c: number[], k: Look, mid: number[]) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...n) < 1e-7) return;
    const out = n[0] * (a[0] + b[0] + c[0] - 3 * mid[0]) + n[1] * (a[1] + b[1] + c[1] - 3 * mid[1]) + n[2] * (a[2] + b[2] + c[2] - 3 * mid[2]) > 0;
    pos.push(...a, ...(out ? b : c), ...(out ? c : b)); kind.push(k);
  };
  for (const s of [1, -1]) {
    const at = (c: Cut) => ring(c).map(([x, y]) => [x * s, y, -c.f]);
    cuts.slice(1).forEach((c, i) => {
      const A = at(cuts[i]), B = at(c), mid = [0, (c.low + c.waist) / 2, -(c.f + cuts[i].f) / 2], fill = fills[i];
      for (let j = 0; j < 7; j++) {
        const k = j < 2 ? skirt : j < 4 ? PAINT : fill === 'metal' || fill === 'pillar' ? PAINT : j === 4 ? GLASS : fill === 'screen' ? GLASS : PAINT;
        tri(A[j], A[j + 1], B[j], k, mid); tri(A[j + 1], B[j + 1], B[j], k, mid);
      }
    });
    for (const [c, d] of [[cuts[0], 1], [cuts[cuts.length - 1], -1]] as const) {
      const P = at(c), front = (d > 0) === (cuts[0].f > cuts[cuts.length - 1].f), inside = [0, c.waist * 0.7, -c.f + (front ? 1 : -1)];
      for (let j = 0; j < 7; j++) {
        const k = j < 2 ? skirt : PAINT, m0 = [0, P[j][1], -c.f], m1 = [0, P[j + 1][1], -c.f];
        tri(m0, P[j], P[j + 1], k, inside); tri(m0, P[j + 1], m1, k, inside);
      }
    }
  }
  return solid(pos, kind);
}
/** Catmull-Rom through four values. */
const curve = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
/** The same body with rounded sections and bows, for close up. */
function shell(cuts: Cut[], fills: Fill[], skirt: Look) {
  // More slices, following a smooth curve through the given ones
  const rows: Cut[] = [], kinds: Fill[] = [], keys = ['f', 'low', 'waist', 'top', 'w', 'tw'] as const;
  cuts.slice(1).forEach((c, i) => {
    const b = cuts[i], a = cuts[i - 1] ?? b, d = cuts[i + 2] ?? c, n = fills[i] === 'pillar' ? 1 : Math.max(2, Math.round(Math.abs(c.f - b.f) / 0.16));
    for (let k = 0; k < n; k++) { const t = k / n; rows.push(Object.fromEntries(keys.map((q) => [q, q === 'f' ? b.f + (c.f - b.f) * t : curve(a[q], b[q], c[q], d[q], t) * 0.6 + (b[q] + (c[q] - b[q]) * t) * 0.4])) as unknown as Cut); kinds.push(fills[i]); }
  });
  rows.push(cuts[cuts.length - 1]);
  // The section, from the middle of the floor round to the middle of the roof
  const ring = (c: Cut) => {
    const { low, waist, top, w, tw } = c, tall = top - waist, r = Math.min(0.13, tall * 0.55), mid = (low + waist) / 2 + 0.04, p: [number, number][] = [[0, low], [w * 0.9, low], [w * 0.975, low + 0.07], [w * 0.988, low + 0.16]];
    for (const [k, y] of [[0.998, mid - 0.06], [1.004, mid], [1, mid + 0.07], [0.99, waist - 0.05]]) p.push([w * k, y]);
    p.push([w * 0.966, waist], [w * 0.945, waist + Math.min(0.015, tall * 0.1)]);
    // Glass leans in to the roof rail, then the roof curves over
    const ex = w * 0.945, e = top - r;
    p.push([ex + (tw + 0.01 - ex) * 0.5 + 0.012 * Math.min(1, tall * 3), waist + (e - waist) * 0.5]);
    p.push([tw + 0.01, e]);
    for (const t of [0.3, 0.6, 0.9]) p.push([tw - r * 0.9 * (1 - Math.cos(t * Math.PI / 2)), e + r * Math.sin(t * Math.PI / 2)]);
    p.push([tw * 0.5, top + 0.018], [0, top + 0.025]);
    return p;
  };
  const pos: number[] = [], kind: Look[] = [], WAIST = 9, RAIL = 11;
  const tri = (a: number[], b: number[], c: number[], k: Look, out: number[]) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...n) < 1e-9) return;
    const ok = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] > 0;
    pos.push(...a, ...(ok ? b : c), ...(ok ? c : b)); kind.push(k);
  };
  for (const s of [1, -1]) {
    const at = (c: Cut) => ring(c).map(([x, y]) => [x * s, y, -c.f]);
    rows.slice(1).forEach((c, i) => {
      const A = at(rows[i]), B = at(c), fill = kinds[i];
      for (let j = 0; j < A.length - 1; j++) {
        const y = (A[j][1] + B[j + 1][1]) / 2, x = (A[j][0] + B[j + 1][0]) / 2, out = [x, y - (c.low + c.waist) / 2, 0];
        const glass = fill === 'side' ? j >= WAIST && j < RAIL : fill === 'screen' && j > RAIL; // the pillars run up beside the screens
        const k = j < 2 ? skirt : glass ? GLASS : PAINT;
        tri(A[j], A[j + 1], B[j], k, out); tri(A[j + 1], B[j + 1], B[j], k, out);
      }
    });
    for (const [c, front] of [[rows[0], 1], [rows[rows.length - 1], -1]] as const) {
      const P = at(c), out = [0, 0, -front];
      for (let j = 0; j < P.length - 1; j++) { const k = j < 2 ? skirt : PAINT, m0 = [0, P[j][1], -c.f], m1 = [0, P[j + 1][1], -c.f]; tri(m0, P[j], P[j + 1], k, out); tri(m0, P[j + 1], m1, k, out); }
    }
  }
  return solid(pos, kind);
}

const cut = (f: number, low: number, waist: number, top: number, w: number, tw: number): Cut => ({ f, low, waist, top, w, tw });

const car = (name: Car) => () => [...carBody(name), ...wheels(CARS[name].W - 0.02, CARS[name].r, 0.22, CARS[name].axles, false)];
const saloon = car('saloon');
/** The same saloon with a lit sign on its roof. */
const taxi = () => [...saloon(), box(0.62, 0.15, 0.2, 0, 1.56, -0.3, ['#f4f2ea', DO.sign]), box(0.5, 0.03, 0.16, 0, 1.485, -0.3, DARK)];
const van = () => [body([
  cut(2.36, 0.36, 0.84, 0.98, 0.78, 0.68), cut(2.26, 0.26, 0.98, 1.1, 0.88, 0.76), cut(2.08, 0.24, 1.06, 1.16, 0.9, 0.78), cut(1.4, 0.24, 1.1, 1.9, 0.9, 0.72), cut(0.66, 0.24, 1.1, 1.98, 0.9, 0.74), cut(0.6, 0.24, 1.1, 1.98, 0.9, 0.74), cut(-2.2, 0.26, 1.1, 1.97, 0.9, 0.74), cut(-2.36, 0.34, 1.08, 1.86, 0.88, 0.72)],
['metal', 'metal', 'screen', 'side', 'pillar', 'metal', 'metal']), ...wheels(0.9, 0.33, 0.21, [1.5, -1.3]),
...pair(0.28, 0.2, 0.1, 0.66, 0.9, 2.26, FRONT), ...pair(0.13, 0.42, 0.06, 0.78, 0.98, -2.36, REAR), box(1.2, 0.5, 0.04, 0, 1.5, -2.35, GLASS), box(1.0, 0.16, 0.06, 0, 0.5, 2.34, DARK), box(0.5, 0.11, 0.04, 0, 0.62, -2.38, PLATE), ...pair(0.16, 0.24, 0.1, 1.0, 1.24, 1.72, DARK)];
/** Blue and red lamps across the roof. */
const lamps = (y: number, f: number) => [box(1.1, 0.05, 0.26, 0, y - 0.05, f, DARK), box(0.5, 0.12, 0.24, -0.28, y + 0.03, f, ['#1c43d8', DO.flash]), box(0.5, 0.12, 0.24, 0.28, y + 0.03, f, ['#d3201c', DO.flash])];
/** Broad bands along both sides, just proud of the body. */
const band = (x: number, y: number, h: number, from: number, to: number, colour: string) => pair(0.02, h, to - from, x, y, (from + to) / 2, [colour]);
const police = () => [...saloon(), ...lamps(1.56, -0.3), ...band(0.905, 0.7, 0.16, -1.9, 1.7, '#1d3f94'), ...band(0.905, 0.55, 0.07, -0.95, 1.0, '#c5222a')];
const ambulance = () => [...van(), ...lamps(2.06, 1.1), box(1.5, 0.32, 3.0, 0, 2.08, -0.7, PAINT), ...band(0.905, 0.86, 0.26, -2.2, 1.0, '#c5222a'), ...band(0.905, 0.64, 0.1, -0.9, 1.0, '#e9c21f'), ...pair(0.02, 0.5, 0.16, 0.86, 1.5, -0.8, ['#c5222a']), ...pair(0.021, 0.16, 0.5, 0.86, 1.5, -0.8, ['#c5222a'])];

/** Cab, chassis and wheels of a working lorry, with its load bed behind. `back` is where the frame ends. */
function truck(front: number, back: number, axles: number[], w = 1.15) {
  const f = front;
  return [body([
    cut(f, 0.55, 1.5, 1.66, w * 0.95, w * 0.86), cut(f - 0.08, 0.5, 1.55, 1.7, w, w * 0.9), cut(f - 0.34, 0.5, 1.6, 2.66, w, w * 0.88), cut(f - 1.35, 0.5, 1.6, 2.72, w, w * 0.88), cut(f - 1.8, 0.5, 1.6, 2.7, w, w * 0.88)],
  ['metal', 'screen', 'side', 'metal']), ...wheels(w, 0.5, 0.32, axles, false), box(0.9, 0.3, f - 0.9 - back, 0, 0.85, (f - 0.9 + back) / 2, DARK), box(w * 1.9, 0.5, 0.06, 0, 0.85, f + 0.01, DARK),
  ...pair(0.34, 0.2, 0.07, w * 0.72, 0.9, f + 0.03, FRONT), ...pair(0.3, 0.16, 0.06, w * 0.8, 0.95, back - 0.01, REAR), ...pair(0.16, 0.5, 0.12, w + 0.17, 2.1, f - 0.3, DARK), box(0.5, 0.11, 0.04, 0, 0.62, back - 0.02, PLATE)];
}
function mixer() {
  const drum = new THREE.LatheGeometry([[0, -2.5], [0.55, -2.5], [0.72, -2.1], [1.18, -0.6], [1.18, 0.5], [0.85, 1.7], [0, 1.9]].map(([r, y]) => new THREE.Vector2(r, y)), 14).rotateX(-Math.PI / 2 + 0.2);
  const stripe = new THREE.CylinderGeometry(1.2, 1.2, 0.3, 14, 1, true).rotateX(-Math.PI / 2 + 0.2);
  return [...truck(4.1, -3.9, [3.1, -1.7, -3.0]), look(drum.translate(0, 2.55, 0.75), ['#e8e7e2']), look(stripe.translate(0, 2.55, 0.78), PAINT), box(1.4, 0.7, 0.4, 0, 1.5, 1.5, DARK), box(1.5, 1.3, 0.3, 0, 1.6, -2.7, DARK), box(0.7, 0.9, 0.7, 0, 3.4, -3.5, ['#8a8d8e']), box(0.35, 0.1, 1.3, 0, 1.9, -4.0, ['#8a8d8e'])];
}
const tipper = () => [...truck(4, -3.7, [3.0, -1.6, -2.9]), box(2.34, 0.16, 5.6, 0, 1.15, -0.95, DARK), ...pair(0.08, 1.35, 5.6, 1.15, 1.85, -0.95, PAINT), box(2.3, 1.35, 0.08, 0, 1.85, -3.72, PAINT), box(2.3, 1.7, 0.08, 0, 2.02, 1.82, PAINT), box(2.2, 0.9, 5.5, 0, 1.85, -0.95, ['#7d6749']), ...[-3, -1.6, -0.2, 1.2].flatMap((f) => pair(0.06, 1.35, 0.12, 1.21, 1.85, f, PAINT))];
const trailer = () => [...truck(7, -6.6, [6, 3.4, -4, -5.2]), box(2.3, 0.2, 9.6, 0, 1.2, -1.8, DARK), box(2.44, 2.59, 9.6, 0, 2.62, -1.85, ['#ffffff', DO.paint]), ...Array.from({ length: 12 }, (_, i) => pair(0.03, 2.3, 0.3, 1.225, 2.62, -6.2 + i * 0.79, PAINT)).flat(), box(0.05, 2.4, 0.04, 0, 2.62, -6.67, DARK)];
/** An open lorry with a canopy, taking people to work. */
const crew = () => [body([
  cut(3.1, 0.42, 1.18, 1.32, 0.88, 0.8), cut(3.0, 0.4, 1.24, 1.36, 0.94, 0.86), cut(2.6, 0.4, 1.26, 2.12, 0.95, 0.82), cut(1.75, 0.4, 1.26, 2.16, 0.95, 0.82), cut(1.5, 0.4, 1.26, 2.14, 0.95, 0.82)],
['metal', 'screen', 'side', 'metal']), ...wheels(0.93, 0.4, 0.26, [2.2, -1.5], false), box(0.7, 0.22, 4.7, 0, 0.68, -0.85, DARK), box(2.02, 0.14, 4.5, 0, 0.98, -0.86, ['#74777a']),
...pair(0.06, 0.45, 4.5, 0.99, 1.26, -0.86, PAINT), box(2.0, 0.45, 0.06, 0, 1.26, -3.1, PAINT), box(2.06, 0.06, 4.5, 0, 2.62, -0.86, ['#3d6d9b']), ...[1.3, -0.1, -1.6, -3.05].flatMap((f) => pair(0.05, 1.2, 0.05, 0.97, 2.02, f, RIM)), ...pair(0.04, 0.04, 4.4, 0.98, 1.85, -0.86, RIM),
...[0.7, -0.1, -0.9, -1.7, -2.5].flatMap((f, i) => [1, -1].flatMap((s) => [box(0.34, 0.55, 0.36, s * 0.66, 1.6, f, [['#d8e04a', '#e88a2e', '#4b6f94'][(i + (s > 0 ? 1 : 0)) % 3]]), look(new THREE.SphereGeometry(0.13, 7, 5).translate(s * 0.62, 2.02, -f), ['#8a5a3c'])])),
...pair(0.26, 0.16, 0.08, 0.68, 0.84, 3.07, FRONT), ...pair(0.24, 0.14, 0.06, 0.8, 0.78, -3.12, REAR), box(1.3, 0.2, 0.05, 0, 0.6, 3.08, DARK), ...pair(0.14, 0.34, 0.1, 1.08, 1.6, 2.6, DARK)];
const lorry = () => [body([
  cut(3.1, 0.42, 1.18, 1.32, 0.88, 0.8), cut(3.0, 0.4, 1.24, 1.36, 0.94, 0.86), cut(2.6, 0.4, 1.26, 2.12, 0.95, 0.82), cut(1.75, 0.4, 1.26, 2.16, 0.95, 0.82), cut(1.5, 0.4, 1.26, 2.14, 0.95, 0.82)],
['metal', 'screen', 'side', 'metal']), ...wheels(0.93, 0.4, 0.26, [2.2, -1.5], false),
box(0.7, 0.22, 4.7, 0, 0.68, -0.85, DARK), box(2.02, 0.14, 4.5, 0, 0.98, -0.86, ['#74777a']), box(2.02, 2.0, 4.46, 0, 2.05, -0.86, ['#d7d8d4']),
...pair(0.02, 1.9, 0.06, 1.015, 2.05, -0.1, ['#a9aba8']), ...pair(0.02, 1.9, 0.06, 1.015, 2.05, -1.6, ['#a9aba8']), box(0.05, 1.86, 0.03, 0, 2.05, -3.1, ['#8b8d8b']),
...pair(0.26, 0.16, 0.08, 0.68, 0.84, 3.07, FRONT), ...pair(0.24, 0.14, 0.06, 0.8, 0.78, -3.12, REAR), box(1.3, 0.2, 0.05, 0, 0.6, 3.08, DARK), box(0.5, 0.11, 0.04, 0, 0.62, -3.12, PLATE), ...pair(0.14, 0.34, 0.1, 1.08, 1.6, 2.6, DARK)];
const bus = () => [
  look(new THREE.BoxGeometry(2.5, 3.9, 11.9).translate(0, 2.3, 0), PAINT), box(2.54, 0.95, 11.2, 0, 1.75, -0.1, GLASS), box(2.54, 0.85, 11.6, 0, 3.4, 0, GLASS), box(2.36, 1.75, 0.06, 0, 1.85, 5.95, GLASS), box(2.36, 1.0, 0.06, 0, 3.45, 5.95, GLASS), box(1.7, 0.3, 0.08, 0, 2.86, 5.97, ['#f0a531', DO.sign]),
  box(2.52, 0.24, 11.92, 0, 0.45, 0, DARK), box(2.2, 0.9, 0.06, 0, 1.2, -5.95, ['#23272a']), box(2.1, 0.8, 0.06, 0, 3.4, -5.95, GLASS), ...pair(0.34, 0.2, 0.08, 0.95, 0.78, 5.96, FRONT), ...pair(0.2, 0.5, 0.08, 1.08, 1.0, -5.96, REAR),
  ...wheels(1.27, 0.48, 0.3, [3.3, -2.6]), ...[-4.2, -2.1, 0, 2.1, 4.2].flatMap((f) => pair(0.02, 2.6, 0.1, 1.275, 2.6, f, PAINT)), ...pair(0.1, 0.5, 0.2, 1.38, 2.5, 5.95, DARK)];
const single = () => [
  look(new THREE.BoxGeometry(2.5, 2.7, 11.9).translate(0, 1.7, 0), PAINT), box(2.54, 1.05, 11.3, 0, 1.95, -0.1, GLASS), box(2.36, 1.6, 0.06, 0, 1.75, 5.95, GLASS), box(1.7, 0.28, 0.08, 0, 2.75, 5.97, ['#f0a531', DO.sign]), box(2.0, 0.3, 4, 0, 3.12, -1.5, ['#c9ccc9']),
  box(2.52, 0.24, 11.92, 0, 0.45, 0, DARK), box(2.1, 0.9, 0.06, 0, 2.0, -5.95, GLASS), ...pair(0.34, 0.2, 0.08, 0.95, 0.78, 5.96, FRONT), ...pair(0.2, 0.5, 0.08, 1.08, 1.0, -5.96, REAR),
  ...wheels(1.27, 0.48, 0.3, [3.3, -2.6]), ...[-4.2, -2.1, 0, 2.1, 4.2].flatMap((f) => pair(0.02, 1.1, 0.1, 1.275, 1.95, f, PAINT)), ...pair(0.1, 0.5, 0.2, 1.38, 2.3, 5.95, DARK)];
/** A delivery rider: the same motorcycle, with a big insulated box in the colour of the rider's shirt. */
const courier = () => [...bike(), ...rider(), box(0.5, 0.5, 0.48, 0, 1.2, -0.72, PAINT), box(0.51, 0.04, 0.49, 0, 1.3, -0.72, ['#e9e9e6'])];
const cloth: Look = ['#3a4148'], tee: Look = ['#ffffff', DO.paint], skin: Look = ['#a87855'];
/** A small motorcycle of the kind most people ride here: step-through frame, painted tank and tail, box on the rack. */
function bike() {
  const hoop = (f: number) => [look(new THREE.TorusGeometry(0.25, 0.05, detail.fine ? 8 : 4, detail.fine ? 24 : 12).rotateY(Math.PI / 2).translate(0, 0.3, -f), TYRE), ...(detail.fine ? [look(new THREE.TorusGeometry(0.2, 0.014, 5, 18).rotateY(Math.PI / 2).translate(0, 0.3, -f), RIM), look(new THREE.CylinderGeometry(0.05, 0.05, 0.11, 8).rotateZ(Math.PI / 2).translate(0, 0.3, -f), RIM),
    ...[0, 1, 2, 3, 4].map((k) => look(new THREE.BoxGeometry(0.02, 0.2, 0.035).translate(0, 0.1, 0).rotateX((k * 2 * Math.PI) / 5).translate(0, 0.3, -f), RIM))] : [look(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 8).rotateZ(Math.PI / 2).translate(0, 0.3, -f), RIM)])].map((g) => rolls(g, 0.3, f));
  const sides = [1, -1];
  return [...hoop(0.64), ...hoop(-0.62), pebble(0.2, 0.26, 0.38, 0, 0.44, 0.02, ['#4a4d50']), pebble(0.17, 0.24, 0.5, 0, 0.74, 0.22, PAINT), pebble(0.2, 0.17, 0.62, 0, 0.7, -0.4, PAINT), pebble(0.25, 0.1, 0.66, 0, 0.82, -0.26, ['#141516']),
    pebble(0.26, 0.24, 0.16, 0, 0.92, 0.5, PAINT), pebble(0.16, 0.12, 0.09, 0, 0.92, 0.58, FRONT), pebble(0.12, 0.05, 0.3, 0, 0.6, 0.64, PAINT), pebble(0.15, 0.08, 0.06, 0, 0.72, -0.73, REAR), box(0.17, 0.12, 0.02, 0, 0.58, -0.78, PLATE),
    ...sides.flatMap((s) => [limb([s * 0.08, 0.3, 0.66], [s * 0.08, 0.86, 0.46], 0.022, RIM), limb([s * 0.09, 0.3, -0.62], [s * 0.1, 0.66, -0.46], 0.018, DARK), limb([0, 0.98, 0.44], [s * 0.33, 1.02, 0.36], 0.016, DARK), ...(detail.fine ? [limb([s * 0.25, 1.01, 0.38], [s * 0.3, 1.2, 0.42], 0.007, DARK), pebble(0.1, 0.07, 0.03, s * 0.32, 1.22, 0.42, DARK)] : [])]),
    limb([0, 0.42, 0.5], [0, 0.74, -0.1], 0.035, DARK), limb([0.13, 0.36, -0.05], [0.15, 0.42, -0.72], 0.04, RIM), box(0.24, 0.02, 0.3, 0, 0.84, -0.7, DARK), pebble(0.38, 0.3, 0.34, 0, 1.01, -0.72, ['#1d1f21'])];
}
function rider() {
  return [look(new THREE.CapsuleGeometry(0.17, 0.36, detail.fine ? 4 : 2, detail.fine ? 12 : 7).scale(1.1, 1, 0.8).rotateX(-0.2).translate(0, 1.16, 0.2), tee), look(new THREE.SphereGeometry(0.15, 10, 7).translate(0, 1.6, -0.0), ['#e8e8e6']), box(0.2, 0.1, 0.08, 0, 1.59, 0.12, GLASS),
    ...[1, -1].flatMap((s) => [limb([s * 0.12, 0.88, -0.2], [s * 0.2, 0.76, 0.24], 0.085, cloth), limb([s * 0.2, 0.76, 0.24], [s * 0.2, 0.34, 0.02], 0.065, cloth), limb([s * 0.2, 1.36, -0.12], [s * 0.3, 1.14, 0.1], 0.055, tee), limb([s * 0.3, 1.14, 0.1], [s * 0.32, 1.04, 0.38], 0.042, skin)])];
}

/** Front at -z, tyres on y = 0, middle of the wheels at the origin. */
export const MODELS = { hatch: car('hatch'), saloon, suv: car('suv'), mpv: car('mpv'), taxi, van, lorry, bus, bike: () => [...bike(), ...rider()], parked: bike, courier, single, crew, tipper, mixer, trailer, police, ambulance } as const;
export function model(name: keyof typeof MODELS, close = false) {
  detail.fine = close;
  const g = mergeGeometries(MODELS[name]());
  detail.fine = false;
  g.computeBoundingBox();
  return g;
}
/** Any car from far away, 1 m wide and long. */
export const block = () => mergeGeometries([box(1, 0.55, 1, 0, 0.55, 0, PAINT), box(0.86, 0.42, 0.5, 0, 1.02, -0.06, GLASS), box(0.8, 0.05, 0.4, 0, 1.25, -0.06, PAINT), box(0.94, 0.28, 0.9, 0, 0.16, 0, DARK)]);
