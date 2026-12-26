import * as THREE from 'three';
import { CELL, random } from './leaves';

/** Shapes in the order of pipeline/city/trees.py. */
export const SHAPES = ['rain', 'angsana', 'flame', 'broad', 'pink', 'palm', 'forest', 'mangrove', 'small', 'conifer', 'fig'] as const;
type Crown = 'umbrella' | 'dome' | 'column' | 'palm';
interface Kind {
  /** Height and crown radius the model is built at. Real trees are stretched from there. */
  h: number; r: number;
  /** Share of the height that is bare trunk, and trunk radius at the foot in metres. */
  bole: number; trunk: number;
  crown: Crown; lobes: number; cells: [number, number][]; cards: number; card: number; bark: string;
  /** Thickness of a lobe against its width. */
  flat?: number; roots?: 'stilts' | 'aerial' | 'buttress'; limbs?: number;
}
export const KINDS: Record<(typeof SHAPES)[number], Kind> = {
  rain: { h: 18, r: 11, bole: 0.24, trunk: 0.62, crown: 'umbrella', lobes: 26, cells: [[CELL.FINE, 1]], cards: 620, card: 2.7, bark: '#c9c1b0', flat: 0.42, limbs: 7 },
  angsana: { h: 17, r: 7.5, bole: 0.26, trunk: 0.5, crown: 'dome', lobes: 20, cells: [[CELL.DROOP, 1]], cards: 520, card: 2.4, bark: '#cdc3ad', flat: 0.85, limbs: 6 },
  flame: { h: 13, r: 5.6, bole: 0.3, trunk: 0.3, crown: 'umbrella', lobes: 17, cells: [[CELL.FINE, 0.74], [CELL.YELLOW, 0.26]], cards: 420, card: 2, bark: '#d3cab8', flat: 0.6, limbs: 5 },
  broad: { h: 13, r: 4.6, bole: 0.27, trunk: 0.3, crown: 'dome', lobes: 17, cells: [[CELL.BROAD, 1]], cards: 440, card: 1.8, bark: '#bdb4a4', flat: 0.9, limbs: 5 },
  pink: { h: 8.5, r: 3, bole: 0.3, trunk: 0.16, crown: 'dome', lobes: 12, cells: [[CELL.LIGHT, 0.72], [CELL.PINK, 0.28]], cards: 280, card: 1.35, bark: '#d2c9b9', flat: 0.7, limbs: 5 },
  palm: { h: 10, r: 2.8, bole: 0.78, trunk: 0.2, crown: 'palm', lobes: 0, cells: [[CELL.FROND, 1]], cards: 17, card: 3.1, bark: '#dcd6c8' },
  forest: { h: 28, r: 7, bole: 0.42, trunk: 0.5, crown: 'dome', lobes: 20, cells: [[CELL.FOREST, 1]], cards: 480, card: 2.7, bark: '#cfc8b8', flat: 0.7, limbs: 6, roots: 'buttress' },
  mangrove: { h: 8, r: 3.4, bole: 0.26, trunk: 0.13, crown: 'dome', lobes: 12, cells: [[CELL.MANGROVE, 1]], cards: 280, card: 1.5, bark: '#ab9c8a', flat: 0.7, limbs: 4, roots: 'stilts' },
  small: { h: 5, r: 2.2, bole: 0.24, trunk: 0.09, crown: 'dome', lobes: 10, cells: [[CELL.GLOSSY, 0.55], [CELL.LIGHT, 0.45]], cards: 220, card: 1.05, bark: '#c0b5a2', flat: 0.85, limbs: 4 },
  conifer: { h: 15, r: 2.7, bole: 0.14, trunk: 0.22, crown: 'column', lobes: 18, cells: [[CELL.NEEDLE, 1]], cards: 360, card: 1.7, bark: '#ab9a86', flat: 0.7, limbs: 0 },
  fig: { h: 17, r: 9, bole: 0.2, trunk: 0.8, crown: 'dome', lobes: 24, cells: [[CELL.GLOSSY, 1]], cards: 600, card: 2.4, bark: '#cbc3b5', flat: 0.75, limbs: 8, roots: 'aerial' },
};
export const SIZES = SHAPES.map((s) => KINDS[s]);

const MOSS = new THREE.Color('#7d8059');
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

/** Collects triangles. `aLeaf` is 0 on wood and 1 on leaves; colour carries the shade inside the crown. */
export class Builder {
  p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; f: number[] = []; i: number[] = [];
  put(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, cell: number, c: THREE.Color, leaf: number) {
    // Half a pixel in, so that neighbours on the sheet never show
    const s = (k: number) => 0.004 + 0.992 * k;
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c.r, c.g, c.b); this.f.push(leaf);
    this.uv.push(((cell % 4) + s(u)) / 4, (Math.floor(cell / 4) + s(v)) / 4);
    return this.f.length - 1;
  }
  /** `fine` bends the tube smoothly, in steps short enough for the bark to keep its scale. */
  tube(path: THREE.Vector3[], radii: number[], sides: number, c: THREE.Color, fine = 0, cell: number = CELL.BARK) {
    const rows: number[][] = [];
    if (fine) {
      const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal'), n = Math.max(path.length - 1, Math.min(16, Math.ceil(curve.getLength() / fine)));
      const at = path.map((p) => p.distanceTo(path[0])), end = at[at.length - 1] || 1, old = radii;
      path = curve.getSpacedPoints(n);
      radii = path.map((p) => { const d = Math.min(p.distanceTo(path[0]), end), k = Math.max(1, at.findIndex((v) => v >= d - 1e-4)); return old[k - 1] + ((old[k] - old[k - 1]) * (d - at[k - 1])) / Math.max(1e-6, at[k] - at[k - 1]); });
    }
    path.forEach((p, k) => {
      const t = (path[k + 1] ?? p).clone().sub(path[k - 1] ?? p).normalize(), a = Math.abs(t.y) > 0.9 ? V(1, 0, 0) : UP.clone(), x = a.cross(t).normalize(), y = t.clone().cross(x);
      rows.push(Array.from({ length: sides + 1 }, (_, s) => {
        const w = (s / sides) * Math.PI * 2, d = x.clone().multiplyScalar(Math.cos(w)).addScaledVector(y, Math.sin(w));
        // Trunks are never quite round
        const swell = fine ? 1 + 0.07 * Math.sin(w * 3 + k * 0.7) + 0.04 * Math.sin(w * 5 - k * 1.3) : 1;
        // Pale crusts of lichen, damp dark streaks, and moss near the ground, as on most trunks in this climate
        const spot = Math.sin(w * 2 + p.y * 1.9 + p.x) * Math.sin(w * 3 - p.y * 2.7 + 1.3), low = Math.max(0, 1 - Math.max(0, p.y) / 1.6);
        const skin = fine ? c.clone().multiplyScalar(0.92 + 0.26 * spot).lerp(MOSS, 0.42 * low * (0.6 + 0.4 * Math.sin(w + 1))) : c;
        return this.put(p.clone().addScaledVector(d, radii[k] * swell), d, s / sides, k % 2, cell, skin, 0);
      }));
    });
    for (let k = 0; k < rows.length - 1; k++) for (let s = 0; s < sides; s++) { const [a, b] = [rows[k], rows[k + 1]]; this.i.push(a[s], a[s + 1], b[s], b[s], a[s + 1], b[s + 1]); }
  }
  card(at: THREE.Vector3, face: THREE.Vector3, normal: THREE.Vector3, size: number, spin: number, cell: number, c: THREE.Color) {
    const x = (Math.abs(face.y) > 0.95 ? V(1, 0, 0) : UP.clone()).cross(face).normalize(), y = face.clone().cross(x), cs = Math.cos(spin), sn = Math.sin(spin);
    const a = x.clone().multiplyScalar(cs).addScaledVector(y, sn).multiplyScalar(size / 2), b = y.multiplyScalar(cs).addScaledVector(x, -sn).multiplyScalar(size / 2);
    const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => this.put(at.clone().addScaledVector(a, s).addScaledVector(b, t), normal, (s + 1) / 2, (1 - t) / 2, cell, c, 1));
    this.i.push(v[0], v[1], v[2], v[0], v[2], v[3]);
  }
  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.f, 1));
    g.setIndex(this.i);
    return g;
  }
}

/** Builds a tree. `detail` 1 is for standing next to, 0 for across the road: the same tree with fewer, larger pieces. */
export function model(k: Kind, detail: 0 | 1, seed: number) {
  const b = new Builder(), r = random(seed), wood = new THREE.Color(k.bark), sides = detail ? 12 : 5, fine = detail ? 1.1 : 0, foot = k.h * k.bole;
  if (k.crown === 'palm') return palm(b, k, detail, r, wood);
  const mid = V(0, (foot + k.h) / 2 * 0.98, 0), half = (k.h - foot) / 2, flat = k.flat ?? 0.8;
  // Lobes are the clumps of leaves at the ends of the limbs
  const lobes: { at: THREE.Vector3; r: number }[] = [];
  for (let i = 0; i < k.lobes; i++) {
    const t = (i + 0.5) / k.lobes, a = i * 2.39996 + r() * 0.5;
    if (k.crown === 'umbrella') {
      const q = Math.sqrt(t) * 0.8, size = k.r * (0.33 - 0.09 * t) * (0.85 + 0.3 * r());
      lobes.push({ at: V(Math.cos(a) * q * k.r, k.h - size * flat - (k.h - foot) * (0.44 * q * q + 0.1 * r()), Math.sin(a) * q * k.r), r: size });
    } else if (k.crown === 'column') {
      const y = foot + (k.h - foot) * (0.08 + 0.88 * t), w = k.r * (1 - 0.82 * t) * (0.55 + 0.15 * r());
      lobes.push({ at: V(Math.cos(a) * w * 0.75, y, Math.sin(a) * w * 0.75), r: Math.max(0.5, k.r * (0.52 - 0.3 * t)) });
    } else {
      const y = 1 - 1.62 * t, q = Math.sqrt(Math.max(0, 1 - y * y)), in_ = 0.6 + 0.14 * r(), size = k.r * (0.4 - 0.06 * r());
      lobes.push({ at: V(Math.cos(a) * q * k.r * in_, mid.y + y * half * (0.74 + 0.1 * r()), Math.sin(a) * q * k.r * in_), r: size });
    }
  }
  // Trunk, limbs to the outer lobes, and twigs from the limbs to the rest
  const lean = V((r() - 0.5) * k.r * 0.12, 0, (r() - 0.5) * k.r * 0.12), fork = V(lean.x, foot, lean.z), stop = k.crown === 'column' ? V(0, k.h * 0.93, 0) : V(lean.x * 1.5, foot + (k.h - foot) * 0.42, lean.z * 1.5);
  const flare = k.roots === 'buttress' ? 2.3 : 1.45;
  b.tube([V(0, -0.4, 0), V(0, k.h * 0.035, 0), V(lean.x * 0.4, foot * 0.5, lean.z * 0.4), fork, stop], [k.trunk * flare, k.trunk * 1.08, k.trunk * 0.88, k.trunk * 0.8, k.trunk * (k.crown === 'column' ? 0.12 : 0.3)], sides, wood, fine);
  const outer = lobes.map((l, i) => ({ l, i })).sort((p, q) => Math.hypot(q.l.at.x, q.l.at.z) - Math.hypot(p.l.at.x, p.l.at.z));
  const limbs: THREE.Vector3[] = [], many = k.limbs ?? 0;
  for (let i = 0; i < many; i++) {
    const a = (i / many) * Math.PI * 2 + r() * 0.5, near = outer.slice(0, Math.ceil(lobes.length * 0.7)).reduce((p, q) => (Math.cos(Math.atan2(q.l.at.z, q.l.at.x) - a) > Math.cos(Math.atan2(p.l.at.z, p.l.at.x) - a) ? q : p));
    const from = fork.clone().lerp(stop, 0.12 + 0.3 * r()), to = near.l.at.clone(), elbow = from.clone().lerp(to, 0.45).add(V(0, (to.y - from.y) * (k.crown === 'umbrella' ? 0.2 : 0.05), 0));
    b.tube([from, elbow, to], [k.trunk * 0.5, k.trunk * 0.32, k.trunk * 0.1], detail ? 7 : 3, wood, fine * 1.3);
    limbs.push(elbow);
  }
  if (detail && limbs.length) for (const { l } of outer) {
    const from = limbs.reduce((p, q) => (q.distanceTo(l.at) < p.distanceTo(l.at) ? q : p));
    b.tube([from, from.clone().lerp(l.at, 0.55).add(V(0, l.r * 0.15, 0)), l.at], [k.trunk * 0.24, k.trunk * 0.15, k.trunk * 0.05], 5, wood);
    // Twigs fan out inside each clump of leaves, and show through the gaps
    for (let i = 0; i < 5; i++) {
      const a = i * 1.2566 + l.at.x, start = from.clone().lerp(l.at, 0.72);
      b.tube([start, l.at.clone().add(V(Math.cos(a) * l.r * 0.72, l.r * flat * (0.1 + 0.12 * (i % 3)), Math.sin(a) * l.r * 0.72))], [k.trunk * 0.08, 0.012], 3, wood);
    }
  }
  if (k.roots === 'stilts') for (let i = 0; i < (detail ? 11 : 6); i++) {
    const a = i * 2.4 + r(), d = k.r * (0.2 + 0.25 * r()), top = foot * (0.55 + 0.6 * r());
    b.tube([V(0, top, 0), V(Math.cos(a) * d * 0.7, top * 0.72, Math.sin(a) * d * 0.7), V(Math.cos(a) * d, -0.3, Math.sin(a) * d)], [0.07, 0.06, 0.05], 3, wood);
  }
  if (k.roots === 'aerial') for (let i = 0; i < (detail ? 12 : 5); i++) {
    const a = i * 2.4 + r(), d = k.trunk * (0.7 + 3.4 * r() * r()), top = foot + (k.h - foot) * 0.18;
    b.tube([V(Math.cos(a) * d * 1.1, top, Math.sin(a) * d * 1.1), V(Math.cos(a) * d, -0.3, Math.sin(a) * d)], [0.09, 0.13], 4, wood);
  }
  const total = lobes.reduce((n, l) => n + l.r * l.r, 0), cards = Math.round(k.cards * (detail ? 2.6 : 0.42)), size = k.card * (detail ? 0.66 : 1.4);
  for (const l of lobes) for (let i = 0, n = Math.round((cards * l.r * l.r) / total); i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n * 0.93, q = Math.sqrt(1 - y * y), a = i * 2.39996 + r() * 1.2, out = V(Math.cos(a) * q, y, Math.sin(a) * q), depth = 0.62 + 0.42 * r();
    const at = l.at.clone().add(V(out.x * l.r * depth, out.y * l.r * flat * depth, out.z * l.r * depth));
    // Leaves face outwards and up, loosely. The light they catch follows the shape of the whole crown
    const face = out.clone().add(V((r() - 0.5) * 1.5, (r() - 0.5) * 1.1 + 0.35, (r() - 0.5) * 1.5)).normalize();
    const whole = V((at.x - mid.x) / k.r, (at.y - mid.y) / half, (at.z - mid.z) / k.r), normal = whole.clone().multiplyScalar(0.75).addScaledVector(out, 0.7).add(V(0, 0.25, 0)).normalize();
    const shade = THREE.MathUtils.clamp(0.34 + 0.42 * Math.min(1, whole.length()) + 0.2 * out.y + 0.16 * whole.y, 0.3, 1.02) * (0.9 + 0.2 * r());
    let u = r(), cell = k.cells[0][0];
    for (const [c, share] of k.cells) { cell = c; if ((u -= share) < 0) break; }
    if (cell === CELL.YELLOW && whole.y < 0.1) cell = CELL.FINE; // this tree flowers on top
    b.card(at, face, normal, size * (0.8 + 0.4 * r()), cell === CELL.NEEDLE || cell === CELL.DROOP ? (r() - 0.5) * 0.9 : r() * 6.28, cell, new THREE.Color(shade, shade, shade));
  }
  return b.done();
}

function palm(b: Builder, k: Kind, detail: 0 | 1, r: () => number, wood: THREE.Color) {
  const top = k.h * k.bole, lean = V((r() - 0.5) * 0.8, top, (r() - 0.5) * 0.8), green = new THREE.Color('#7f9a55');
  b.tube([V(0, -0.3, 0), V(0, 0.4, 0), V(lean.x * 0.35, top * 0.5, lean.z * 0.35), lean], [k.trunk * 1.5, k.trunk * 1.1, k.trunk, k.trunk * 0.72], detail ? 12 : 5, wood, detail ? 1.2 : 0, CELL.RINGS);
  b.tube([lean, lean.clone().add(V(0, k.h * 0.1, 0))], [k.trunk * 0.85, k.trunk * 0.4], detail ? 7 : 4, green);
  const crown = lean.clone().add(V(0, k.h * 0.09, 0)), n = detail ? 26 : 12, steps = detail ? 8 : 3;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + r() * 0.3, t = i / n, rise = 1.25 - 1.55 * t + 0.2 * r(), out = V(Math.cos(a), 0, Math.sin(a)), side = V(-out.z, 0, out.x), long = k.card * (0.92 + 0.16 * r()), wide = long * 0.34;
    const rows: number[][] = [];
    for (let s = 0; s <= steps; s++) {
      const q = s / steps, w = rise - 1.75 * q, at = crown.clone();
      for (let j = 0; j < s; j++) { const e = rise - (1.75 * (j + 0.5)) / steps; at.add(out.clone().multiplyScalar((Math.cos(e) * long) / steps)).add(V(0, (Math.sin(e) * long) / steps, 0)); }
      const normal = V(-out.x * Math.sin(w), Math.max(0.2, Math.cos(w)), -out.z * Math.sin(w)).addScaledVector(out, 0.3).normalize(), c = new THREE.Color().setScalar(0.68 + 0.34 * q - 0.18 * t);
      // The two halves of the leaf hang from its rib
      rows.push([-1, 0, 1].map((h) => b.put(at.clone().addScaledVector(side, (h * wide) / 1).add(V(0, h ? -wide * 0.42 : 0, 0)), normal.clone().addScaledVector(side, h * 0.45).normalize(), q, (h + 1) / 2, CELL.FROND, c, 1)));
    }
    for (let s = 0; s < steps; s++) for (let h = 0; h < 2; h++) { const [p, q] = [rows[s], rows[s + 1]]; b.i.push(p[h], p[h + 1], q[h], q[h], p[h + 1], q[h + 1]); }
  }
  return b.done();
}
