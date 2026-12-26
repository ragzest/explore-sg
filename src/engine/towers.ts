import * as THREE from 'three';
import { Lit, type P3 } from './lit';
import { bar, faces, mesh, M, Pile, resample, type Ring, type V } from './landmark-kit';
import shapes from './shapes.json';

/**
 * Two groups of towers whose shape is not an outline pulled up: the six of Reflections at Keppel Bay, which bend twice on their
 * way up and carry slanting crowns, and The Hive at Nanyang Technological University, twelve stacks of round rooms that widen upwards.
 * Outlines, floors and the levels of the bridges are mapped; see docs/LANDMARKS.md for what is estimated.
 */
type Outline = { x: number; y: number; floors: number; ring: number[]; to: number[] };
const { reflections, hive: HIVE } = shapes.civic.towers as { reflections: { towers: Outline[]; x: number; y: number }; hive: { ring: number[]; x: number; y: number } };
const pairs = (a: number[]): Ring => Array.from({ length: a.length / 2 }, (_, i) => [a[i * 2], -a[i * 2 + 1]]);
const STOREY = 3.6;

export function keppel() {
  const l = new Lit(), GLASS = ['#7f9fb0', '#8eacba', '#7393a5'], SLAB = '#e9edec', dark = { hue: '#000000', power: 0 };
  /** Where the middle of a tower is at a share of its height: out at the waist, back above it, towards its partner at the top. */
  const sway = (t: Outline, k: number): [number, number] => { const s = Math.sin(k * Math.PI * 1.35) * 7 * (t.floors > 30 ? 1 : 0.6) + k * k * 4; return [t.to[0] * s, -t.to[1] * s]; };
  const high = (t: Outline) => t.floors * STOREY * 1.08;
  for (const [n, t] of reflections.towers.entries()) {
    const ring = resample(pairs(t.ring), 20), H = high(t), floors = t.floors, c = [t.x, -t.y];
    const [mx, mz] = ring.reduce((a, q) => [a[0] + q[0] / 20, a[1] + q[1] / 20], [0, 0]);
    // The crown slants: it is highest away from the partner
    const top = (q: number[]) => H + 5.5 - ((q[0] - mx) * t.to[0] - (q[1] - mz) * t.to[1]) * 0.42;
    const at = (q: number[], y: number): P3 => { const k = y / H, [sx, sz] = sway(t, k), wide = 1 - 0.1 * k + 0.05 * Math.sin(k * Math.PI); return [c[0] + mx + (q[0] - mx) * wide + sx, y, c[1] + mz + (q[1] - mz) * wide + sz]; };
    for (let f = 0; f < floors; f++) {
      const y0 = (f / floors) * H, y1 = ((f + 1) / floors) * H, sill = y0 + (y1 - y0) * 0.27;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], out: P3 = [-(b[1] - a[1]), 0, b[0] - a[0]], own = (f * 31 + i * 17 + n * 7 + ((f * i) % 5) * 3) % 10;
        l.quad([at(a, y0), at(b, y0), at(b, sill), at(a, sill)], out, SLAB, dark);
        l.quad([at(a, sill), at(b, sill), at(b, y1), at(a, y1)], out, GLASS[(f + i) % 3], own < 4 ? { hue: own % 2 ? '#ffd9a0' : '#fff0d0', power: 0.35 + own * 0.12 } : dark, 'glass');
      }
    }
    const roof = at([mx, mz], H);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], out: P3 = [-(b[1] - a[1]), 0, b[0] - a[0]], pa = at(a, H), pb = at(b, H), ya = top(a), yb = top(b);
      l.quad([pa, pb, roof, roof], [0, 1, 0], '#7d9168', dark);
      // Open steel frames stand above the roof garden
      l.rod([pa, [pa[0], ya, pa[2]]], 0.16, 0.16, SLAB); l.rod([[pa[0], ya, pa[2]], [pb[0], yb, pb[2]]], 0.22, 0.22, SLAB, () => ({ hue: '#cfe4ff', power: 0.6 }));
      l.rod([[pa[0], (pa[1] + ya) / 2, pa[2]], [pb[0], (pb[1] + yb) / 2, pb[2]]], 0.12, 0.12, SLAB);
      if (i % 2) l.quad([pa, pb, [pb[0], yb, pb[2]], [pa[0], ya, pa[2]]], out, '#a9c0c9', { hue: '#cfe4ff', power: 0.12 }, 'glass');
    }
  }
  // Garden bridges between the two towers of a pair, at the mapped floors
  for (let i = 0; i < reflections.towers.length; i += 2) {
    const [a, b] = [reflections.towers[i], reflections.towers[i + 1]];
    for (const f of [7, 14, 21]) {
      const y = f * STOREY * 1.08, d = Math.hypot(b.x - a.x, b.y - a.y), e = [(b.x - a.x) / d, -(b.y - a.y) / d], s = [-e[1] * 2.6, e[0] * 2.6];
      if (y > Math.min(high(a), high(b)) + 1) continue;
      const p = (t: Outline, k: number, side: number, h: number): P3 => { const [sx, sz] = sway(t, y / high(t)); return [t.x + sx + e[0] * k + s[0] * side, y + h, -t.y + sz + e[1] * k + s[1] * side]; };
      for (const side of [-1, 1]) {
        l.quad([p(a, 5, side, -0.7), p(b, -5, side, -0.7), p(b, -5, side, 0.9), p(a, 5, side, 0.9)], [s[0] * side, 0, s[1] * side], SLAB, { hue: '#ffe9c4', power: 0.12 });
        for (let k = 0; k < 5; k++) l.add(new THREE.IcosahedronGeometry(1.1, 0).translate(...p(a, 9 + (k * (d - 18)) / 4, side * 0.55, 1)), k % 2 ? '#56793f' : '#668c4a', () => dark);
      }
      l.quad([p(a, 5, -1, 0), p(b, -5, -1, 0), p(b, -5, 1, 0), p(a, 5, 1, 0)], [0, 1, 0], '#8b8f7a', dark).quad([p(a, 5, -1, -0.7), p(b, -5, -1, -0.7), p(b, -5, 1, -0.7), p(a, 5, 1, -0.7)], [0, -1, 0], '#cfd3d2', dark);
    }
  }
  const group = new THREE.Group();
  group.add(l.mesh());
  return { x: reflections.x, y: reflections.y, group };
}

/** Eight floors of round rooms with ribbed concrete parapets, and a slot of shade and glass between one floor and the next. */
export function hive() {
  const l = new Lit(), CLAY = ['#b9a794', '#b3a08c', '#beae9c', '#ad9b88'], H = 4.1, FLOORS = 8, ring = resample(pairs(HIVE.ring), 96), n = ring.length;
  const [mx, mz] = ring.reduce((a, q) => [a[0] + q[0] / n, a[1] + q[1] / n], [0, 0]);
  // Every floor stands out a little farther than the one below
  const at = (i: number, y: number, back = 0): P3 => {
    const q = ring[(i + n) % n], a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, k = 0.9 - (1 - Math.floor(y / H + 0.01) / (FLOORS - 1)) * 2.6 - back;
    return [q[0] - ((b[1] - a[1]) / d) * k, y, q[1] + ((b[0] - a[0]) / d) * k];
  };
  for (let f = 0; f < FLOORS; f++) {
    const y = f * H;
    for (let i = 0; i < n; i++) {
      const a = at(i, y + 0.05), b = at(i + 1, y + 0.05), out: P3 = [-(b[2] - a[2]), 0, b[0] - a[0]], up = (p: P3, h: number): P3 => [p[0], y + h, p[2]], c = at(i, y + 0.05, 1.5), d = at(i + 1, y + 0.05, 1.5);
      if (f) l.quad([a, b, up(b, 1.75), up(a, 1.75)], out, CLAY[(i * 5 + f * 3) % 4], { hue: '#ffcf90', power: 0.05 });
      if (f) l.quad([at(i, y + 0.05, 2.1), at(i + 1, y + 0.05, 2.1), b, a], [0, -1, 0], '#8c8072', { hue: '#ffd9a4', power: 0.3 });
      l.quad([up(a, 1.75), up(b, 1.75), up(d, 1.75), up(c, 1.75)], [0, 1, 0], '#a08f7d');
      l.quad([up(c, f ? 1.75 : 0), up(d, f ? 1.75 : 0), up(d, H), up(c, H)], out, '#5e6c70', { hue: '#ffe2b4', power: (i >> 2) % 3 ? 0.6 : 0.2 }, 'glass');
    }
  }
  const p = new Pile(), top: V[][] = [], y = FLOORS * H;
  const shape = new THREE.Shape(ring.map((_, i) => { const q = at(i, y - 0.1); return new THREE.Vector2(q[0], -q[2]); }));
  p.add(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y + 0.02, 0), '#a7a196');
  for (let i = 0; i < n; i++) { const a = at(i, y - 0.1), b = at(i + 1, y - 0.1); top.push([[a[0], y - 0.4, a[2]], [b[0], y - 0.4, b[2]], [b[0], y + 1, b[2]], [a[0], y + 1, a[2]]], [[b[0], y, b[2]], [a[0], y, a[2]], [a[0], y + 1, a[2]], [b[0], y + 1, b[2]]]); }
  faces(p, top, CLAY[0]);
  bar(p, new THREE.Vector3(mx - 5, y + 1.2, mz), new THREE.Vector3(mx + 5, y + 1.2, mz), 8, 2.2, '#8d8a84');
  const group = new THREE.Group();
  group.add(l.mesh(), mesh(p.geometry(), M.paint));
  return { x: HIVE.x, y: HIVE.y, group };
}
