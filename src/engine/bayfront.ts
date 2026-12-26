import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { M, Pile, type Ring } from './landmark-kit';
import { Lettering } from './lettering';
import { Faces, type P } from './sands';
import { glazing, shoreline } from './shoppes';
import shapes from './shapes.json';

/**
 * Marina Bay Sands from Bayfront Avenue: the hotel's glass halls between the towers, and on the other side of the road the
 * louvred back of The Shoppes, with canopies over the doors. Outlines are mapped; louvres, canopies and where the names hang are by eye.
 */
const { atria, halls, steps } = shapes.sands;
const UP: P = [0, 1, 0], DOWN: P = [0, -1, 0], LOBBY = [17, 14];

/** Parallel lines across an outline, `gap` metres apart, running towards `angle`: the joints of a metal roof. */
export function hatch(ring: Ring, angle: number, gap: number) {
  const c = Math.cos(angle), s = Math.sin(angle), q = ring.map(([x, z]) => [x * c + z * s, z * c - x * s]), out: [number, number, number, number][] = [];
  for (let w = Math.ceil(Math.min(...q.map((p) => p[1])) / gap) * gap; w < Math.max(...q.map((p) => p[1])); w += gap) {
    const hit: number[] = [];
    q.forEach((a, i) => { const b = q[(i + 1) % q.length]; if ((a[1] <= w) !== (b[1] <= w)) hit.push(a[0] + ((b[0] - a[0]) * (w - a[1])) / (b[1] - a[1])); });
    hit.sort((a, b) => a - b);
    for (let i = 0; i + 1 < hit.length; i += 2) out.push([hit[i] * c - w * s, hit[i] * s + w * c, hit[i + 1] * c - w * s, hit[i + 1] * s + w * c]);
  }
  return out;
}

export function bayfront(l: Landmark, g: THREE.Group, rise: (x: number, y: number) => number = () => 0) {
  const shore = shoreline(rise), top = 22.7 + shore;
  const body = new Faces(), lit = new Faces(), solid = new Pile(), names = new Lettering(), seams: number[] = [];
  const local = (f: number[]): Ring => Array.from({ length: f.length / 2 }, (_, i) => [f[i * 2] - l.x, -(f[i * 2 + 1] - l.y)]);
  /** A thin canopy on a wall from a to b, `deep` metres out over the pavement, hung from rods. */
  const canopy = (a: P, b: P, out: P, y: number, deep: number) => {
    const q = (p: P, d: number, h: number): P => [p[0] + out[0] * d, h, p[2] + out[2] * d], long = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(long / 6)), along: P = [(b[0] - a[0]) / long, 0, (b[2] - a[2]) / long];
    body.quad(q(a, 0, y + 0.5), q(b, 0, y + 0.5), q(b, deep, y + 0.25), q(a, deep, y + 0.25), '#d8dad6', UP);
    body.quad(q(a, 0, y), q(b, 0, y), q(b, deep, y), q(a, deep, y), '#c9b698', DOWN);
    body.quad(q(a, deep, y), q(b, deep, y), q(b, deep, y + 0.25), q(a, deep, y + 0.25), '#f3f2ec', out);
    for (const [p, s] of [[a, -1], [b, 1]] as const) body.quad(q(p, 0, y), q(p, deep, y), q(p, deep, y + 0.25), q(p, 0, y + 0.5), '#e6e5df', [along[0] * s, 0, along[2] * s]);
    for (let i = 0; i <= n; i++) { const p: P = [a[0] + ((b[0] - a[0]) * i) / n, 0, a[2] + ((b[2] - a[2]) * i) / n]; seams.push(...q(p, 0, y + 3), ...q(p, deep * 0.85, y + 0.3)); }
  };
  const sides = (r: Ring) => r.map((a, i) => { const b = r[(i + 1) % r.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a: [a[0], 0, a[1]] as P, b: [b[0], 0, b[1]] as P, d, out: [-(b[1] - a[1]) / d, 0, (b[0] - a[0]) / d] as P }; });
  const roof = (r: Ring, y: (x: number, z: number) => number, angle: number, gap: number) => { for (const [x0, z0, x1, z1] of hatch(r, angle, gap)) seams.push(x0, y(x0, z0) + 0.06, z0, x1, y(x1, z1) + 0.06, z1); };

  // ---- the hotel's halls
  atria.forEach((f, k) => {
    const r = local(f), high = LOBBY[k];
    glazing(body, lit, r, -0.5, high, 4, 4.2, ['#93b5bd', '#84a8b2', '#a5c2c8'], 0.85);
    const s = new THREE.Shape(r.map(([x, z]) => new THREE.Vector2(x, -z)));
    solid.add(new THREE.ExtrudeGeometry(s, { depth: 0.7, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, high, 0), '#dfe1dd');
    roof(r, () => high + 0.7, 0.4, 3);
    // The doors are on the avenue, under a deep canopy that carries the hotel's name
    const face = sides(r).filter((q) => q.out[0] < -0.6).sort((p, q) => q.d - p.d)[0], m: P = [(face.a[0] + face.b[0]) / 2, 5.95, (face.a[2] + face.b[2]) / 2];
    canopy(face.a, face.b, face.out, 5, 4.5);
    names.add('MARINA BAY SANDS', [m[0] + face.out[0] * 4.4, m[1] + 0.2, m[2] + face.out[2] * 4.4], [face.out[0], face.out[2]], 1.3, '#39454a');
  });

  // ---- the back of The Shoppes: bands of metal louvres over a glazed ground floor
  let shop: ReturnType<typeof sides>[number] | undefined, stage = shop, ds = 1e9, dt = 1e9;
  for (const h of halls) glazing(body, lit, local(h), -3, 6, 2, 5, ['#8ba3aa', '#9cb1b6', '#7f979f'], 0.6);
  for (const h of halls) for (const q of sides(local(h))) {
    const band = (top - 6) / 11;
    for (let k = 0; k < 11; k++) {
      const y = 6 + k * band, lean = 0.32;
      const at = (p: P, d: number, e: number): P => [p[0] + q.out[0] * d, e, p[2] + q.out[2] * d];
      body.quad(at(q.a, 0.05 + lean, y), at(q.b, 0.05 + lean, y), at(q.b, 0.05, y + band), at(q.a, 0.05, y + band), k % 2 ? '#c3c8c8' : '#cbd0cf', q.out);
      body.quad(at(q.a, 0, y), at(q.b, 0, y), at(q.b, 0.05 + lean, y), at(q.a, 0.05 + lean, y), '#6f7879', DOWN);
    }
    const m = [(q.a[0] + q.b[0]) / 2, (q.a[2] + q.b[2]) / 2], street = q.out[0] * -m[0] + q.out[2] * -m[1] > 0 && Math.hypot(...m) < 170;
    if (!street || q.d < 9) continue;
    canopy(q.a, q.b, q.out, 5.4, 3);
    const s = Math.hypot(m[0] + l.x - 2945, l.y - m[1] + 8475) - q.d * 0.3, t = Math.hypot(m[0] + l.x - 3025, l.y - m[1] + 8300) - q.d * 0.3;
    if (s < ds) { ds = s; shop = q; } if (t < dt) { dt = t; stage = q; }
  }
  for (const [q, n] of [[shop, 'THE SHOPPES'], [stage, 'THEATRE']] as const) if (q) names.add(n, [(q.a[0] + q.b[0]) / 2 + q.out[0] * 0.6, 14, (q.a[2] + q.b[2]) / 2 + q.out[2] * 0.6], [q.out[0], q.out[2]], 2.2, '#ffffff');

  // Joints in the metal roofs, running down the slope
  for (const { h, ring } of steps) {
    const r = local(ring), t = (110 * Math.PI) / 180, f = [Math.sin(t), -Math.cos(t)], far = r.map(([x, z]) => x * f[0] + z * f[1]), a = Math.min(...far), b = Math.max(...far);
    roof(r, (x, z) => h + shore - ((x * f[0] + z * f[1] - a) / (b - a)) * (h - 24.8), Math.atan2(f[1], f[0]), 3);
  }
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(seams, 3)), M.seam);
  g.add(body.mesh(M.paint), lit.mesh(M.rooms), solid.mesh(), names.mesh(), lines);
}
