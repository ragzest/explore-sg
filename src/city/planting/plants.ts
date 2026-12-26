import * as THREE from 'three';
import { CELL, random } from '../trees/leaves';
import { Builder } from '../trees/species';

/**
 * The plants of Singapore's roadsides, estates and gardens. Every model is one clump, a metre high and about a metre and a half
 * wide, on the patch of bare soil that gardeners keep around it. What grows where is an estimate, see docs/city/planting.md.
 */
export const PLANTS = ['shrub', 'hedge', 'ixora', 'bougainvillea', 'heliconia', 'nest', 'cordyline', 'lily', 'golden', 'fern'] as const;
export type Plant = (typeof PLANTS)[number];

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), C = (r: number, g = r, b = r) => new THREE.Color(r, g, b);
type Mix = [cell: number, share: number, colour?: THREE.Color][];

/** Dark soil with an uneven edge, level with the lawn. It also takes the place of the shadow under the leaves. */
function soil(b: Builder, r: () => number, wide = 0.72) {
  const n = 9, mid = b.put(V(0, 0.03, 0), V(0, 1, 0), 0.5, 0.5, CELL.BARK, C(0.09, 0.065, 0.045), 0), rim: number[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, d = wide * (0.85 + 0.3 * r()); rim.push(b.put(V(Math.cos(a) * d, 0.012, Math.sin(a) * d), V(0, 1, 0), 0.5 + 0.45 * Math.cos(a), 0.5 + 0.45 * Math.sin(a), CELL.BARK, C(0.21, 0.15, 0.1), 0)); }
  for (let i = 0; i < n; i++) b.i.push(mid, rim[(i + 1) % n], rim[i]);
}
/** Leaves all over a mound that reaches down to the soil. */
function mound(b: Builder, r: () => number, n: number, mix: Mix, o: { wide?: number; card?: number; lift?: number } = {}) {
  const { wide = 0.7, card = 0.42, lift = 0.35 } = o;
  for (let i = 0; i < n; i++) {
    const y = 1 - (i + 0.5) / n, q = Math.sqrt(1 - y * y), a = i * 2.39996 + r(), out = V(Math.cos(a) * q, y, Math.sin(a) * q), d = 0.8 + 0.24 * r();
    let u = r(), [cell, , colour] = mix[0];
    for (const [c, share, tone] of mix) { cell = c; colour = tone; if ((u -= share) < 0) break; }
    const at = V(out.x * wide * d, Math.max(card * 0.28, out.y * (1 - card * 0.3) * d), out.z * wide * d), v = 0.42 + 0.6 * y + 0.14 * r();
    b.card(at, out.clone().add(V((r() - 0.5) * 0.9, lift, (r() - 0.5) * 0.9)).normalize(), out.clone().add(V(0, 0.55, 0)).normalize(), card * (0.85 + 0.4 * r()), r() * 6.28, cell, colour ? colour.clone().multiplyScalar(v) : C(v));
  }
}
/** Round flower heads just outside a mound, more of them on top. */
function heads(b: Builder, r: () => number, n: number, colour: THREE.Color, wide: number, size: number) {
  for (let i = 0; i < n; i++) {
    const y = 0.25 + 0.75 * Math.sqrt(r()), q = Math.sqrt(1 - y * y), a = i * 2.39996 + r(), out = V(Math.cos(a) * q, y, Math.sin(a) * q);
    b.card(V(out.x * wide * 1.02, out.y * 0.97, out.z * wide * 1.02), out, out.clone().add(V(0, 0.4, 0)).normalize(), size * (0.75 + 0.5 * r()), r() * 6.28, CELL.BLOOM, colour.clone().multiplyScalar(0.7 + 0.45 * y));
  }
}
/** One arching leaf. `rise` is its angle at the foot and `bend` how far it comes down, both in radians. */
function leaf(b: Builder, from: THREE.Vector3, a: number, rise: number, bend: number, long: number, wide: number, colour: THREE.Color, steps: number, cell: number = CELL.BLADE) {
  const out = V(Math.cos(a), 0, Math.sin(a)), side = V(-out.z, 0, out.x), at = from.clone(), rows: number[][] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps, w = rise - bend * t, up = V(-out.x * Math.sin(w), Math.cos(w), -out.z * Math.sin(w)).add(V(0, 0.35, 0)), c = colour.clone().multiplyScalar(0.55 + 0.5 * t);
    rows.push([-1, 0, 1].map((h) => b.put(at.clone().addScaledVector(side, h * wide).add(V(0, h ? wide * 0.3 : 0, 0)), up.clone().addScaledVector(side, -h * 0.35).normalize(), t, (h + 1) / 2, cell, c, 1)));
    at.addScaledVector(out, (Math.cos(w) * long) / steps).add(V(0, (Math.sin(w) * long) / steps, 0));
  }
  for (let s = 0; s < steps; s++) for (let h = 0; h < 2; h++) { const [p, q] = [rows[s], rows[s + 1]]; b.i.push(p[h], p[h + 1], q[h], q[h], p[h + 1], q[h + 1]); }
}

const GREEN = C(0.34, 0.62, 0.3), LIME = C(0.62, 0.9, 0.36), WINE = C(0.78, 0.13, 0.27), ROSE = C(1.35, 0.32, 0.5), SCARLET = C(1.1, 0.13, 0.035), WHITE = C(0.95, 0.95, 0.9);

/** `detail` 1 is for beside the path, 0 for across the road. */
export function plant(kind: Plant, detail: 0 | 1): THREE.BufferGeometry {
  const b = new Builder(), r = random(PLANTS.indexOf(kind) * 31 + 5), many = (near: number, far: number) => (detail ? near : far), steps = many(4, 2);
  if (kind !== 'hedge') soil(b, r);
  switch (kind) {
    case 'shrub': mound(b, r, many(74, 20), [[CELL.GLOSSY, 0.6], [CELL.BROAD, 0.4]], { card: many(0.44, 0.8) }); break;
    case 'golden': mound(b, r, many(74, 20), [[CELL.LIGHT, 1, C(1.75, 1.42, 0.5)]], { card: many(0.4, 0.8) }); break;
    case 'ixora':
      mound(b, r, many(56, 16), [[CELL.GLOSSY, 1]], { card: many(0.42, 0.8) });
      heads(b, r, many(30, 9), SCARLET, 0.72, many(0.2, 0.32));
      break;
    case 'bougainvillea':
      mound(b, r, many(64, 18), [[CELL.PINK, 0.68, C(1, 0.32, 0.72)], [CELL.LIGHT, 0.32]], { wide: 0.78, card: many(0.46, 0.85), lift: 0.6 });
      // Long shoots lean out of the bush
      if (detail) for (let i = 0; i < 9; i++) { const a = i * 2.4 + r(), h = 0.75 + 0.3 * r(); for (let k = 0; k < 3; k++) b.card(V(Math.cos(a) * (0.55 + k * 0.16), h - k * k * 0.05, Math.sin(a) * (0.55 + k * 0.16)), V(Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5).normalize(), V(0, 1, 0), 0.26, r() * 6.28, CELL.PINK, C(1.05, 0.34, 0.76)); }
      break;
    case 'heliconia':
      for (let i = 0, n = many(24, 10); i < n; i++) {
        const a = i * 2.39996, d = 0.5 * Math.sqrt((i + 0.5) / n), foot = V(Math.cos(a) * d, 0, Math.sin(a) * d), high = 0.12 + 0.36 * r();
        if (detail) b.tube([foot, foot.clone().add(V(0, high, 0))], [0.016, 0.012], 3, C(0.32, 0.5, 0.2));
        leaf(b, foot.clone().add(V(0, high, 0)), a + (r() - 0.5), 1.42 - 0.35 * r(), 0.8 + 0.5 * r(), 0.55 + 0.12 * r(), 0.095, GREEN.clone().multiplyScalar(0.9 + 0.35 * r()), steps);
      }
      // Red and yellow bracts stand among the leaves
      for (let i = 0, n = many(8, 4); i < n; i++) {
        const a = i * 2.4 + 0.7, foot = V(Math.cos(a) * 0.42, 0.5 + 0.2 * r(), Math.sin(a) * 0.42);
        for (let k = 0; k < many(4, 2); k++) leaf(b, foot.clone().add(V(0, k * 0.07, 0)), a + (k % 2) * 3.14, 0.5, -0.3, 0.13, 0.03, k % 2 ? C(1.6, 0.6, 0.08) : C(1.35, 0.13, 0.06), 1);
      }
      break;
    case 'nest':
      for (let i = 0, n = many(26, 11); i < n; i++) { const t = i / n; leaf(b, V(0, 0.05, 0), i * 2.39996, 1.38 - 1.05 * t, 0.75 + 0.5 * t, 0.98 - 0.14 * r(), 0.1, LIME.clone().multiplyScalar(0.72 + 0.3 * r()), steps); }
      break;
    case 'cordyline':
      for (let k = 0, m = many(6, 3); k < m; k++) {
        const w = k * 2.4, foot = V(Math.cos(w) * 0.4, 0, Math.sin(w) * 0.4), top = foot.clone().add(V(0, 0.22 + 0.3 * r(), 0));
        b.tube([foot, top], [0.02, 0.016], 3, C(0.4, 0.33, 0.26));
        for (let i = 0, n = many(12, 7); i < n; i++) leaf(b, top.clone().add(V(0, -0.1 * (i / n), 0)), i * 2.39996 + k, 1.4 - 1.1 * (i / n), 0.8, 0.46, 0.05, (i % 4 === 0 ? ROSE : WINE).clone().multiplyScalar(0.8 + 0.4 * r()), many(2, 1));
      }
      break;
    case 'lily':
      for (let i = 0, n = many(38, 16); i < n; i++) { const a = i * 2.39996, d = 0.36 * Math.sqrt(r()); leaf(b, V(Math.cos(a) * d, 0, Math.sin(a) * d), a, 1.45 - 0.5 * r(), 1.3 + 0.5 * r(), 0.75 + 0.2 * r(), many(0.032, 0.06), GREEN.clone().multiplyScalar(1 + 0.35 * r()), steps); }
      for (let i = 0; i < many(7, 4); i++) { const a = i * 2.4, at = V(Math.cos(a) * 0.4, 0.62 + 0.15 * r(), Math.sin(a) * 0.4); if (detail) b.tube([V(at.x * 0.5, 0, at.z * 0.5), at], [0.009, 0.007], 3, C(0.35, 0.5, 0.2)); b.card(at, V(at.x, 0.8, at.z).normalize(), V(0, 1, 0), 0.2, r() * 6, CELL.BLOOM, WHITE); }
      break;
    case 'fern':
      for (let i = 0, n = many(18, 8); i < n; i++) leaf(b, V(0, 0.03, 0), i * 2.39996, 1.3 - 0.75 * (i / n), 1.35, 0.95 + 0.2 * r(), 0.2, C(0.95 + 0.25 * r()), steps, CELL.FROND);
      break;
    case 'hedge': {
      // Two trimmed metres, a metre high, running along x: flat faces of small leaves over a dark core
      const n = many(96, 30), card = many(0.42, 0.85), w = 0.38;
      for (let i = 0; i < n; i++) {
        const face = i % 5, x = (r() - 0.5) * 2, up = face < 2, y = up ? 0.96 : card * 0.3 + (0.92 - card * 0.3) * r(), side = face % 2 ? 1 : -1;
        const out = up ? V(0, 1, 0) : V(0, 0.12, side).normalize(), at = up ? V(x, y, (r() - 0.5) * 2 * w) : V(x, y, side * w);
        b.card(at, out.clone().add(V((r() - 0.5) * 0.6, (r() - 0.5) * 0.4, (r() - 0.5) * 0.6)).normalize(), out.clone().add(V(0, 0.35, 0)).normalize(), card * (0.85 + 0.35 * r()), r() * 6.28, i % 3 ? CELL.BROAD : CELL.GLOSSY, C(up ? 1.2 : 0.5 + 0.55 * y));
      }
      for (const e of [-1, 1]) for (let i = 0; i < many(7, 2); i++) b.card(V(e * 0.98, 0.2 + 0.7 * r(), (r() - 0.5) * 2 * w), V(e, 0.2, 0).normalize(), V(e, 0.35, 0).normalize(), card, r() * 6, CELL.BROAD, C(0.8));
    }
  }
  return b.done();
}

/** Kinds written by pipeline/city/planting.py that stand by themselves. */
const SHRUB = 1, HEDGE = 2, FLOWER = 3;
/** Side in metres of a patch that gardeners fill with one kind of plant. */
export const PATCH = 14;
const pick = (u: number, list: [Plant, number][]) => { for (const [p, share] of list) if ((u -= share) < 0) return p; return list[0][0]; };
const hash = (x: number, y: number, k: number) => { const v = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
/** What grows at a spot. Neighbours share a kind, as in the beds that NParks and town councils plant. `wild` is the undergrowth of a forest. */
export function kindOf(x: number, y: number, kind: number, wild: boolean): Plant {
  if (kind === HEDGE) return 'hedge';
  const own = hash(x, y, 1), patch = hash(Math.floor(x / PATCH), Math.floor(y / PATCH), 2), u = own < 0.12 ? hash(x, y, 3) : patch;
  if (wild) return pick(own, [['fern', 0.5], ['shrub', 0.3], ['nest', 0.2]]);
  if (kind === FLOWER) return pick(u, [['bougainvillea', 0.55], ['ixora', 0.45]]);
  if (kind === SHRUB) return pick(u, [['shrub', 0.3], ['golden', 0.15], ['ixora', 0.12], ['heliconia', 0.14], ['lily', 0.12], ['cordyline', 0.1], ['nest', 0.07]]);
  return 'fern';
}
