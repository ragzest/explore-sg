import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** What a surface does: plain colour, takes the vehicle's paint, front light, rear light, glass, a lit sign, or a flashing lamp. */
export const DO = { plain: 0, paint: 1, front: 2, rear: 3, glass: 4, sign: 5, flash: 6 } as const;
type Look = [colour: string, does?: number];
const PAINT: Look = ['#ffffff', DO.paint], GLASS: Look = ['#11171c', DO.glass], DARK: Look = ['#17191b'], TYRE: Look = ['#1b1c1d'], RIM: Look = ['#a9adb0'], FRONT: Look = ['#dfe6ea', DO.front], REAR: Look = ['#8f1512', DO.rear], PLATE: Look = ['#101113'];

function look(g: THREE.BufferGeometry, [colour, does = 0]: Look) {
  if (g.index) g = g.toNonIndexed();
  const n = g.getAttribute('position').count, c = new THREE.Color(colour), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aDo', new THREE.BufferAttribute(new Float32Array(n).fill(does), 1));
  return g;
}
/** A box, by its middle. `f` is metres forward. */
const box = (w: number, h: number, l: number, x: number, y: number, f: number, k: Look) => look(new THREE.BoxGeometry(w, h, l).translate(x, y, -f), k);
const pair = (w: number, h: number, l: number, x: number, y: number, f: number, k: Look) => [box(w, h, l, x, y, f, k), box(w, h, l, -x, y, f, k)];
function wheels(x: number, r: number, width: number, at: number[], arch = true) {
  return at.flatMap((f) => [1, -1].flatMap((s) => {
    const put = (g: THREE.BufferGeometry, out: number, k: Look) => look(g.rotateY((s * Math.PI) / 2).translate(s * out, r, -f), k);
    return [look(new THREE.CylinderGeometry(r, r, width, 14, 1, true).rotateZ(Math.PI / 2).translate(s * (x - width / 2), r, -f), TYRE), put(new THREE.RingGeometry(r * 0.62, r, 14, 1), x, TYRE), put(new THREE.CircleGeometry(r * 0.64, 10), x - 0.01, RIM),
      ...(arch ? [put(new THREE.CircleGeometry(r * 1.2, 14, 0, Math.PI), x - 0.02, DARK)] : [])];
  }));
}

/** A slice across a body: metres forward, bottom, waist and top heights, and half widths at the waist and top. */
interface Cut { f: number; low: number; waist: number; top: number; w: number; tw: number }
/** What fills the space above the waist up to the next slice. */
type Fill = 'metal' | 'side' | 'screen' | 'pillar';

/** A smooth body stretched over its slices, front to back or back to front. */
function body(cuts: Cut[], fills: Fill[], skirt: Look = DARK) {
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
  const g = new THREE.BufferGeometry(), n = pos.length / 3, col = new Float32Array(n * 3), does = new Float32Array(n), c = new THREE.Color();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  kind.forEach(([colour, d = 0], i) => { c.set(colour); for (let v = i * 3; v < i * 3 + 3; v++) { c.toArray(col, v * 3); does[v] = d; } });
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aDo', new THREE.BufferAttribute(does, 1));
  soften(g);
  return g;
}
/** Smooth shading, except across edges sharper than about 38 degrees or between two kinds of surface. */
function soften(g: THREE.BufferGeometry) {
  g.computeVertexNormals();
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), d = g.getAttribute('aDo'), at = new Map<string, number[]>(), out = new Float32Array(n.count * 3);
  const key = (i: number) => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)},${d.getX(i)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), l = at.get(k); if (l) l.push(i); else at.set(k, [i]); }
  for (let i = 0; i < p.count; i++) {
    let x = 0, y = 0, z = 0;
    for (const j of at.get(key(i))!) if (n.getX(i) * n.getX(j) + n.getY(i) * n.getY(j) + n.getZ(i) * n.getZ(j) > 0.78) { x += n.getX(j); y += n.getY(j); z += n.getZ(j); }
    const l = Math.hypot(x, y, z) || 1; out.set([x / l, y / l, z / l], i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

const cut = (f: number, low: number, waist: number, top: number, w: number, tw: number): Cut => ({ f, low, waist, top, w, tw });

function saloon(taxi: boolean) {
  const g = [body([
    cut(2.28, 0.32, 0.56, 0.64, 0.68, 0.6), cut(2.14, 0.22, 0.64, 0.74, 0.84, 0.72), cut(1.55, 0.2, 0.78, 0.88, 0.9, 0.78), cut(0.98, 0.2, 0.86, 0.96, 0.905, 0.78),
    cut(0.22, 0.2, 0.9, 1.42, 0.905, 0.62), cut(-0.36, 0.2, 0.91, 1.46, 0.905, 0.62), cut(-0.44, 0.2, 0.91, 1.46, 0.905, 0.62), cut(-1.02, 0.2, 0.92, 1.4, 0.9, 0.6), cut(-1.72, 0.22, 0.95, 1.03, 0.89, 0.7),
    cut(-2.16, 0.28, 0.9, 1.0, 0.84, 0.7), cut(-2.28, 0.36, 0.74, 0.82, 0.76, 0.64)],
  ['metal', 'metal', 'metal', 'screen', 'side', 'pillar', 'side', 'screen', 'metal', 'metal']), ...wheels(0.9, 0.32, 0.21, [1.38, -1.32]),
  ...pair(0.34, 0.13, 0.1, 0.62, 0.62, 2.17, FRONT), ...pair(0.34, 0.14, 0.08, 0.64, 0.78, -2.2, REAR), box(0.9, 0.16, 0.06, 0, 0.42, 2.27, DARK), box(0.5, 0.11, 0.04, 0, 0.56, 2.3, PLATE), box(0.5, 0.11, 0.04, 0, 0.6, -2.29, PLATE), ...pair(0.16, 0.12, 0.09, 0.98, 0.98, 0.72, PAINT)];
  if (taxi) g.push(box(0.62, 0.15, 0.2, 0, 1.55, -0.1, ['#f4f2ea', DO.sign]));
  return g;
}
const hatch = () => [body([
  cut(1.96, 0.32, 0.58, 0.68, 0.68, 0.58), cut(1.84, 0.22, 0.68, 0.78, 0.82, 0.7), cut(1.4, 0.2, 0.84, 0.93, 0.86, 0.74), cut(0.95, 0.2, 0.9, 1.0, 0.865, 0.74),
  cut(0.22, 0.2, 0.93, 1.47, 0.865, 0.6), cut(-0.38, 0.2, 0.94, 1.52, 0.865, 0.6), cut(-0.46, 0.2, 0.94, 1.52, 0.865, 0.6), cut(-1.2, 0.2, 0.97, 1.48, 0.86, 0.59), cut(-1.45, 0.2, 0.97, 1.44, 0.86, 0.58), cut(-1.86, 0.24, 0.98, 1.06, 0.82, 0.66), cut(-1.94, 0.34, 0.74, 0.82, 0.78, 0.66)],
['metal', 'metal', 'metal', 'screen', 'side', 'pillar', 'side', 'pillar', 'screen', 'metal']), ...wheels(0.86, 0.31, 0.2, [1.2, -1.22]),
...pair(0.3, 0.15, 0.1, 0.62, 0.68, 1.85, FRONT), ...pair(0.2, 0.26, 0.08, 0.7, 0.86, -1.88, REAR), box(0.86, 0.15, 0.06, 0, 0.42, 1.95, DARK), box(0.5, 0.11, 0.04, 0, 0.56, 1.98, PLATE), box(0.5, 0.11, 0.04, 0, 0.62, -1.95, PLATE), ...pair(0.15, 0.13, 0.09, 0.94, 1.02, 0.7, PAINT)];
const suv = () => [body([
  cut(2.24, 0.36, 0.7, 0.82, 0.74, 0.64), cut(2.12, 0.28, 0.82, 0.95, 0.88, 0.76), cut(1.6, 0.26, 0.96, 1.06, 0.92, 0.8), cut(1.02, 0.26, 1.02, 1.11, 0.925, 0.8),
  cut(0.36, 0.26, 1.05, 1.62, 0.925, 0.66), cut(-0.3, 0.26, 1.06, 1.68, 0.925, 0.66), cut(-0.38, 0.26, 1.06, 1.68, 0.925, 0.66), cut(-1.36, 0.26, 1.09, 1.66, 0.92, 0.65), cut(-1.7, 0.26, 1.1, 1.62, 0.92, 0.65), cut(-2.12, 0.3, 1.1, 1.2, 0.88, 0.72), cut(-2.22, 0.4, 0.84, 0.94, 0.84, 0.72)],
['metal', 'metal', 'metal', 'screen', 'side', 'pillar', 'side', 'pillar', 'screen', 'metal']), ...wheels(0.92, 0.36, 0.23, [1.36, -1.34]),
...pair(0.36, 0.13, 0.1, 0.64, 0.82, 2.13, FRONT), ...pair(0.22, 0.24, 0.08, 0.74, 0.98, -2.14, REAR), box(1.0, 0.24, 0.06, 0, 0.62, 2.23, DARK), box(0.5, 0.11, 0.04, 0, 0.5, 2.27, PLATE), box(0.5, 0.11, 0.04, 0, 0.72, -2.23, PLATE), ...pair(0.17, 0.15, 0.09, 1.01, 1.16, 0.78, PAINT)];
const van = () => [body([
  cut(2.36, 0.36, 0.84, 0.98, 0.78, 0.68), cut(2.26, 0.26, 0.98, 1.1, 0.88, 0.76), cut(2.08, 0.24, 1.06, 1.16, 0.9, 0.78), cut(1.4, 0.24, 1.1, 1.9, 0.9, 0.72), cut(0.66, 0.24, 1.1, 1.98, 0.9, 0.74), cut(0.6, 0.24, 1.1, 1.98, 0.9, 0.74), cut(-2.2, 0.26, 1.1, 1.97, 0.9, 0.74), cut(-2.36, 0.34, 1.08, 1.86, 0.88, 0.72)],
['metal', 'metal', 'screen', 'side', 'pillar', 'metal', 'metal']), ...wheels(0.9, 0.33, 0.21, [1.5, -1.3]),
...pair(0.28, 0.2, 0.1, 0.66, 0.9, 2.26, FRONT), ...pair(0.13, 0.42, 0.06, 0.78, 0.98, -2.36, REAR), box(1.2, 0.5, 0.04, 0, 1.5, -2.35, GLASS), box(1.0, 0.16, 0.06, 0, 0.5, 2.34, DARK), box(0.5, 0.11, 0.04, 0, 0.62, -2.38, PLATE), ...pair(0.16, 0.24, 0.1, 1.0, 1.24, 1.72, DARK)];
/** Blue and red lamps across the roof. */
const lamps = (y: number, f: number) => [box(1.1, 0.05, 0.26, 0, y - 0.05, f, DARK), box(0.5, 0.12, 0.24, -0.28, y + 0.03, f, ['#1c43d8', DO.flash]), box(0.5, 0.12, 0.24, 0.28, y + 0.03, f, ['#d3201c', DO.flash])];
/** Broad bands along both sides, just proud of the body. */
const band = (x: number, y: number, h: number, from: number, to: number, colour: string) => pair(0.02, h, to - from, x, y, (from + to) / 2, [colour]);
const police = () => [...saloon(false), ...lamps(1.53, -0.2), ...band(0.905, 0.7, 0.16, -1.9, 1.7, '#1d3f94'), ...band(0.905, 0.55, 0.07, -0.95, 1.0, '#c5222a')];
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
const courier = () => [...bike(), box(0.5, 0.5, 0.48, 0, 1.2, -0.72, PAINT), box(0.51, 0.04, 0.49, 0, 1.3, -0.72, ['#e9e9e6'])];
function bike() {
  const limb = (a: number[], b: number[], r: number, k: Look) => { const A = new THREE.Vector3(a[0], a[1], -a[2]), B = new THREE.Vector3(b[0], b[1], -b[2]), d = B.clone().sub(A); return look(new THREE.CylinderGeometry(r, r, d.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2), k); };
  const cloth: Look = ['#3a4148'], tee: Look = ['#ffffff', DO.paint], skin: Look = ['#a87855'];
  const out = [0.66, -0.64].flatMap((f) => [look(new THREE.TorusGeometry(0.25, 0.055, 6, 14).rotateY(Math.PI / 2).translate(0, 0.3, -f), TYRE), look(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 10).rotateZ(Math.PI / 2).translate(0, 0.3, -f), RIM)]);
  return [...out, box(0.26, 0.34, 0.62, 0, 0.52, -0.02, DARK), box(0.24, 0.2, 0.44, 0, 0.8, 0.14, DARK), box(0.26, 0.1, 0.7, 0, 0.8, -0.38, ['#101112']), box(0.3, 0.3, 0.1, 0, 0.86, 0.6, DARK), box(0.2, 0.14, 0.06, 0, 0.88, 0.66, FRONT), box(0.18, 0.08, 0.05, 0, 0.8, -0.76, REAR), box(0.36, 0.3, 0.34, 0, 1.06, -0.72, ['#222527']),
    limb([0, 0.34, 0.68], [0, 0.98, 0.46], 0.045, RIM), limb([-0.34, 1.02, 0.42], [0.34, 1.02, 0.42], 0.02, DARK),
    look(new THREE.CapsuleGeometry(0.17, 0.36, 3, 8).scale(1.1, 1, 0.8).rotateX(-0.2).translate(0, 1.16, 0.2), tee), look(new THREE.SphereGeometry(0.15, 10, 7).translate(0, 1.6, -0.0), ['#e8e8e6']), box(0.2, 0.1, 0.08, 0, 1.59, 0.12, GLASS),
    ...[1, -1].flatMap((s) => [limb([s * 0.12, 0.88, -0.2], [s * 0.2, 0.76, 0.24], 0.085, cloth), limb([s * 0.2, 0.76, 0.24], [s * 0.2, 0.34, 0.02], 0.065, cloth), limb([s * 0.2, 1.36, -0.12], [s * 0.3, 1.14, 0.1], 0.055, tee), limb([s * 0.3, 1.14, 0.1], [s * 0.32, 1.04, 0.38], 0.042, skin)])];
}

/** Front at -z, tyres on y = 0, middle of the wheels at the origin. */
export const MODELS = { hatch, saloon: () => saloon(false), suv, taxi: () => saloon(true), van, lorry, bus, bike, courier, single, crew, tipper, mixer, trailer, police, ambulance } as const;
export function model(name: keyof typeof MODELS) {
  const g = mergeGeometries(MODELS[name]());
  g.computeBoundingBox();
  return g;
}
