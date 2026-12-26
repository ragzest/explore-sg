import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { bush, M, mesh, panes, Pile, type Ring } from './landmark-kit';
import { Faces, hash, type P } from './sands';
import shapes from './shapes.json';

/**
 * What stands between Marina Bay Sands and the water: The Shoppes, three halls under stepped roofs, the Crystal Pavilion and
 * Apple's dome. Outlines and heights are mapped, and so is the way the roofs slope. The arched glass roof, window bars and
 * facets are by eye. The dome is 30 m across and 17 m high with 10 ribs, as published by its architects.
 */
const { arcade, oculus, front, halls, steps, crystal, apple } = shapes.sands;
const ROOFS = ['#b4bbbb', '#bcc3c3', '#adb4b5'];
const WALL = 12.6, ROOF = 15, HALL = 24, UP: P = [0, 1, 0];
/** Roofs fall away from the bay, towards 110 degrees. */
const FALL = [Math.sin((110 * Math.PI) / 180), -Math.cos((110 * Math.PI) / 180)];

/** A wall of glass panes along each side of a ring. Rings run anticlockwise seen from above. */
export const glazing = (body: Faces, lit: Faces, ring: Ring, base: number, top: number, floors: number, pane: number, tints: string[], share: number) => ring.forEach((a, i) => {
  const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz), n = Math.max(1, Math.round(d / pane)), out: P = [-dz / d, 0, dx / d], tall = (top - base) / floors;
  for (let k = 0; k < n; k++) for (let f = 0; f < floors; f++) {
    const at = (q: number, y: number): P => [a[0] + (dx * q) / n, y, a[1] + (dz * q) / n], y = base + f * tall, h = hash(i * 7 + k, f, ring.length);
    (h < share ? lit : body).quad(at(k, y), at(k + 1, y), at(k + 1, y + tall), at(k, y + tall), tints[Math.floor(h * 97) % tints.length], out);
    const e0 = at(k, y), e1 = at(k + 1, y), up = (q: P, h_: number): P => [q[0] + out[0] * 0.16, q[1] + h_, q[2] + out[2] * 0.16];
    if (f) body.quad(up(e0, -0.2), up(e1, -0.2), up(e1, 0.2), up(e0, 0.2), '#f1f0ea', out);
    if (f === 0) { const p = at(k, 0), w = 0.12; body.quad([p[0] - (dx / d) * w + out[0] * 0.2, base, p[2] - (dz / d) * w + out[2] * 0.2], [p[0] + (dx / d) * w + out[0] * 0.2, base, p[2] + (dz / d) * w + out[2] * 0.2], [p[0] + (dx / d) * w + out[0] * 0.2, top, p[2] + (dz / d) * w + out[2] * 0.2], [p[0] - (dx / d) * w + out[0] * 0.2, top, p[2] - (dz / d) * w + out[2] * 0.2], '#f1f0ea', out); }
  }
});

/** How much higher the promenade is than the ground under the middle of the hotel. */
export const shoreline = (rise: (x: number, y: number) => number) => rise(front[Math.floor(front.length / 4) * 2], front[Math.floor(front.length / 4) * 2 + 1]);

/** `rise` is how much higher the ground is somewhere than under the middle of the hotel. */
export function shoppes(l: Landmark, g: THREE.Group, rise: (x: number, y: number) => number = () => 0) {
  const solid = new Pile(), body = new Faces(), lit = new Faces(), veil: number[] = [], facets: number[] = [], bars: number[] = [];
  const local = (f: number[]): Ring => Array.from({ length: f.length / 2 }, (_, i) => [f[i * 2] - l.x, -(f[i * 2 + 1] - l.y)]);
  const slab = (ring: Ring, from: number, to: number, color: string, hole?: Ring) => {
    const s = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    if (hole) s.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))));
    solid.add(new THREE.ExtrudeGeometry(s, { depth: to - from, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, from, 0), color);
  };
  const glazed = (ring: Ring, base: number, top: number, floors: number, pane: number, tints: string[], share: number) => glazing(body, lit, ring, base, top, floors, pane, tints, share);
  // ---- the arcade: glass walls, and a glass vault along the bay
  const street = local(arcade), eye = local(oculus);
  glazed(street, 0, WALL, 3, 4.5, ['#8fb7c2', '#7ea9b6', '#a1c4cc'], 0.72);
  slab(street, WALL, ROOF - 1, '#bdc2c0', eye); slab(street, -5, 0.3, '#cbc7bc', eye);
  const line = new THREE.CatmullRomCurve3(local(front).map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'), N = Math.round(line.getLength() / 6), K = 9, DEEP = 34, p = line.getSpacedPoints(N);
  const arch = p.map((_, i) => {
    // Follow the bay loosely, so small steps in the outline do not kink the roof
    const a = p[Math.max(0, i - 5)], b = p[Math.min(N, i + 5)], d = Math.hypot(b.x - a.x, b.z - a.z), inx = -(b.z - a.z) / d, inz = (b.x - a.x) / d, c = [0, 0];
    for (let q = -4; q <= 4; q++) { const s = p[Math.min(N, Math.max(0, i + q))]; c[0] += s.x / 9; c[1] += s.z / 9; }
    return Array.from({ length: K + 1 }, (_, k): P => { const t = k / K, w = t * DEEP - 2.5; return [c[0] + inx * w, ROOF - 1.4 + 7.4 * Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.92)) ** 0.8, c[1] + inz * w]; });
  });
  for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) {
    const [a, b, c, d] = [arch[i][k], arch[i + 1][k], arch[i + 1][k + 1], arch[i][k + 1]];
    veil.push(...a, ...b, ...c, ...a, ...c, ...d); bars.push(...a, ...b, ...a, ...d);
    if (i % 3 === 0) { const e = a.map((v, q) => v + (b[q] - v) * 0.12) as P, f = d.map((v, q) => v + (c[q] - v) * 0.12) as P; body.quad([a[0], a[1] + 0.12, a[2]], [e[0], e[1] + 0.12, e[2]], [f[0], f[1] + 0.12, f[2]], [d[0], d[1] + 0.12, d[2]], '#f4f3ee', UP); }
  }
  // The round pool that drains rain into the arcade
  const ex = eye.reduce((s, q) => s + q[0] / eye.length, 0), ez = eye.reduce((s, q) => s + q[1] / eye.length, 0);
  solid.add(new THREE.TorusGeometry(11.4, 0.6, 6, 40).rotateX(Math.PI / 2).translate(ex, ROOF - 0.6, ez), '#dfe5e4');
  const bowl = new THREE.LatheGeometry([[1.2, -5], [6, -2.6], [11, -0.8]].map(([r, y]) => new THREE.Vector2(r, y)), 30).translate(ex, ROOF - 0.4, ez);

  // ---- the halls
  for (const h of halls) { const r = local(h); slab(r, -5, 0.3, '#cbc7bc'); slab(r, HALL - 1.4, HALL, '#b9bfbf'); }
  for (const [k, { h, ring }] of steps.entries()) {
    const r = local(ring), far = r.map(([x, z]) => x * FALL[0] + z * FALL[1]), a = Math.min(...far), b = Math.max(...far), top = r.map((_, i) => h - ((far[i] - a) / (b - a)) * (h - HALL - 0.8));
    const tri = THREE.ShapeUtils.triangulateShape(r.map(([x, z]) => new THREE.Vector2(x, z)), []), roof: number[] = [];
    for (const t of tri) { const [i, j, k] = t, w = (r[j][0] - r[i][0]) * (r[k][1] - r[i][1]) - (r[k][0] - r[i][0]) * (r[j][1] - r[i][1]); for (const q of w > 0 ? [i, k, j] : [i, j, k]) roof.push(r[q][0], top[q], r[q][1]); }
    solid.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(roof, 3)), ROOFS[k % 3]);
    r.forEach((q, i) => { const j = (i + 1) % r.length, s = r[j], d = Math.hypot(s[0] - q[0], s[1] - q[1]); body.quad([q[0], HALL - 0.2, q[1]], [s[0], HALL - 0.2, s[1]], [s[0], top[j], s[1]], [q[0], top[i], q[1]], '#8fa8b0', [-(s[1] - q[1]) / d, 0, (s[0] - q[0]) / d]); });
  }

  // ---- the Crystal Pavilion: leaning facets of glass
  const gem = local(crystal), gx = gem.reduce((s, q) => s + q[0] / gem.length, 0), gz = gem.reduce((s, q) => s + q[1] / gem.length, 0), G = gem.length;
  const tier = (s: number, y: (i: number) => number, dx: number) => gem.map(([x, z], i): P => [gx + (x - gx) * s + dx, y(i), gz + (z - gz) * s]);
  const tiers = [tier(1, () => -1, 0), tier(1.05, (i) => 5 + hash(i, 1, 1) * 3, 0.6), tier(0.62, (i) => 10 + hash(i, 2, 1) * 4, -1.5)], peak: P = [gx - 2, 13.4, gz];
  /** One flat facet, cut into small panes. */
  const facet = (a: P, b: P, c: P, cut = 5) => {
    const at = (i: number, j: number) => a.map((v, q) => v + ((b[q] - v) * i + (c[q] - v) * j) / cut) as P;
    for (let i = 0; i < cut; i++) for (let j = 0; i + j < cut; j++) {
      const [p, q, r] = [at(i, j), at(i + 1, j), at(i, j + 1)];
      facets.push(...p, ...q, ...r); bars.push(...p, ...q, ...p, ...r, ...q, ...r);
      if (i + j < cut - 1) facets.push(...q, ...at(i + 1, j + 1), ...r);
    }
  };
  for (let i = 0; i < G; i++) {
    const j = (i + 1) % G;
    for (let k = 0; k < 2; k++) { const [a, b, c, d] = [tiers[k][i], tiers[k][j], tiers[k + 1][j], tiers[k + 1][i]]; facet(a, b, c); facet(a, c, d); }
    facet(tiers[2][i], tiers[2][j], peak);
  }
  slab(gem, -1.5, 0.3, '#3c464b'); slab(tier(0.9, () => 0, 0).map((q): [number, number] => [q[0], q[2]]), 4.2, 4.6, '#7c7468'); // the ground, and one floor above it

  // ---- Apple's dome, sitting in the water
  const [ax, az] = [apple[0] - l.x, l.y - apple[1]], R = 15, MID = 2;
  solid.add(new THREE.CylinderGeometry(15.4, 15.4, 1.8, 48).translate(ax, 0.1, az), '#22282b').add(new THREE.CylinderGeometry(13.4, 13.4, 0.3, 40).translate(ax, 1.2, az), '#e9e4d8');
  for (let i = 0; i < 10; i++) { const t = (i / 10) * Math.PI * 2; solid.add(bush(1.6, i).translate(ax + Math.cos(t) * 10, 4.6, az + Math.sin(t) * 10), '#5f9147').add(new THREE.CylinderGeometry(0.16, 0.2, 3.4, 5).translate(ax + Math.cos(t) * 10, 2.8, az + Math.sin(t) * 10), '#7a6a55'); }
  const on = (t: number, e: number): P => [ax + Math.cos(t) * Math.cos(e) * R, MID + Math.sin(e) * R, az + Math.sin(t) * Math.cos(e) * R], E = 11, T = 40;
  for (let i = 0; i < T; i++) for (let k = 0; k < E; k++) {
    const [t0, t1] = [i, i + 1].map((q) => (q / T) * Math.PI * 2), [e0, e1] = [k, k + 1].map((q) => (q / E) * (Math.PI / 2 - 0.06)), a = on(t0, e0), b = on(t1, e0), c = on(t1, e1), d = on(t0, e1);
    veil.push(...a, ...c, ...b, ...a, ...d, ...c); bars.push(...a, ...b);
    if (i % 4 === 0) { const w = 0.03; body.quad(on(t0 - w, e0), on(t0 + w, e0), on(t0 + w, e1), on(t0 - w, e1), '#eef0ee', [a[0] - ax, a[1] - MID, a[2] - az]); }
  }
  solid.add(new THREE.CylinderGeometry(1.6, 1.6, 0.3, 16).translate(ax, MID + R, az), '#eef0ee');

  // Everything was built on one level. Set the pavilions down on the water and the rest on the promenade
  const shore = shoreline(rise), pier = [[ax, az, 1.2 + rise(apple[0], apple[1])], [gx, gz, 1.7 + rise(gx + l.x, l.y - gz)]];
  const settle = (a: number[] | THREE.TypedArray) => { for (let i = 0; i < a.length; i += 3) a[i + 1] += pier.find(([x, z]) => Math.hypot(a[i] - x, a[i + 2] - z) < 40)?.[2] ?? shore; };
  const base = solid.geometry();
  for (const a of [base.attributes.position.array, bowl.attributes.position.array, body.p, lit.p, veil, facets, bars]) settle(a);
  const glass = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(veil, 3));
  glass.computeVertexNormals();
  const skin = mesh(glass, M.vault); skin.castShadow = false; skin.renderOrder = 2;
  g.add(mesh(base, M.paint), body.mesh(M.paint), lit.mesh(M.rooms), mesh(bowl, M.pool), skin, panes(facets), new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(bars, 3)), M.rib));
}
