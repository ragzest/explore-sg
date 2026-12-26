import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { Foliage, GREENS } from './foliage';
import { rod } from './gardens';
import { dome, loft, localRing, M, mesh, middle, oriented, Pile, resample, v, type Ring } from './landmark-kit';
import { Faces, hash, type P } from './sands';

/**
 * The big shells: the two cooled conservatories at Gardens by the Bay, Esplanade and the National Stadium. Outlines are
 * mapped, and each shell rises from its own. Ribs, sunshades, roof panels and what grows inside are by eye.
 */
class Shell {
  readonly ring: Ring; readonly cx: number; readonly cz: number; readonly steps: number[][];
  constructor(l: Landmark, i: number, readonly h: number, readonly squash: number, n = 64) {
    this.ring = resample(oriented(localRing(l, i)), n); [this.cx, this.cz] = middle(this.ring); this.steps = dome(h, 11, squash);
  }
  skin(m: THREE.Material) { return mesh(loft(this.ring, this.steps), m); }
  height(s: number) { return this.h * Math.sqrt(Math.max(0, 1 - Math.min(1, s) ** (2 / this.squash))); }
  /** A point on the shell: `t` 0 to 1 round the outline, `s` 1 at the foot and 0 at the top. */
  at(t: number, s: number, up = 0) {
    const f = (((t % 1) + 1) % 1) * this.ring.length, i = Math.floor(f), a = this.ring[i % this.ring.length], b = this.ring[(i + 1) % this.ring.length], q = f - i;
    return v(this.cx + (a[0] + (b[0] - a[0]) * q - this.cx) * s, this.height(s) + up, this.cz + (a[1] + (b[1] - a[1]) * q - this.cz) * s);
  }
  /** How far out a spot is, 1 at the outline. */
  out(x: number, z: number) {
    const dx = x - this.cx, dz = z - this.cz, n = this.ring.length;
    for (let i = 0; i < n; i++) {
      const a = this.ring[i], b = this.ring[(i + 1) % n], ax = a[0] - this.cx, az = a[1] - this.cz, ex = b[0] - a[0], ez = b[1] - a[1], c = dx * ez - dz * ex;
      if (!c) continue;
      const k = (ax * ez - az * ex) / c, q = (ax * dz - az * dx) / c;
      if (k > 0 && q >= 0 && q <= 1) return 1 / k;
    }
    return 0;
  }
  normal(p: THREE.Vector3) {
    const e = 0.8, y = (x: number, z: number) => this.height(this.out(x, z));
    return v((y(p.x - e, p.z) - y(p.x + e, p.z)) / (2 * e), 1, (y(p.x, p.z - e) - y(p.x, p.z + e)) / (2 * e)).normalize();
  }
}

/** Crossing glazing bars over a shell. */
function net(shell: Shell, across: number, rows: number) {
  const p: number[] = [], put = (a: THREE.Vector3, b: THREE.Vector3) => p.push(a.x, a.y, a.z, b.x, b.y, b.z);
  for (let k = 0; k < rows; k++) for (let i = 0; i < across; i++) {
    const s0 = Math.cos((k / rows) * 1.5) ** shell.squash, s1 = Math.cos(((k + 1) / rows) * 1.5) ** shell.squash, o = (k % 2) / 2;
    put(shell.at((i + o) / across, s0, 0.15), shell.at((i + o + 0.5) / across, s1, 0.15)); put(shell.at((i + o) / across, s0, 0.15), shell.at((i + o - 0.5) / across, s1, 0.15));
  }
  return new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), M.rib);
}

/** Glass over a grid of steel, held from outside by arched ribs. */
function conservatory(l: Landmark, g: THREE.Group, squash: number, ribs: number) {
  const shell = new Shell(l, 0, l.height, squash), steel = new Pile(), glass = shell.skin(M.veil);
  for (let i = 0; i < ribs; i++) steel.add(rod(Array.from({ length: 9 }, (_, k) => { const s = Math.cos((k / 8) * 1.5) ** squash; return shell.at(i / ribs, s, 1.6 * (1 - s * 0.6)); }), 0.42, false, 4), '#f6f5f0');
  glass.castShadow = false; glass.renderOrder = 2;
  g.add(glass, net(shell, 36, 10), steel.mesh());
  return shell;
}
const tree = (p: Pile, f: Foliage, x: number, y: number, z: number, r: number, i: number, palm = false) => {
  p.add(new THREE.CylinderGeometry(r * 0.07, r * 0.13, r * 1.9, 5, 1, true).translate(x, y + r * 0.95, z), '#86735c');
  if (palm) f.palm(x, y + r * 1.9, z, r * 1.25, i, GREENS[i % 6]); else f.clump(x, y + r * 1.9, z, r, i, GREENS[i % 6]);
};
const BLOOMS = ['#ff9cc0', '#ffd877', '#ffffff', '#e2a0ff', '#ffab6e'];

export function flowerdome(l: Landmark, g: THREE.Group) {
  const shell = conservatory(l, g, 0.62, 26), inside = new Pile(), plants = new Foliage();
  inside.add(loft(shell.ring, [[0.4, 0.97], [0.5, 0.97]]), '#b9c79a').add(loft(shell.ring, [[0.5, 0.62], [3.2, 0.58]]), '#d8cfbb').add(loft(shell.ring, [[0.5, 0.36], [1.6, 0.34]]), '#8fae66');
  for (let i = 0; i < 90; i++) { const s = 0.4 + 0.5 * hash(i, 1, 5), q = shell.at(hash(i, 2, 5), s), y = s < 0.6 ? 3 : 0.5; tree(inside, plants, q.x, y, q.z, 1.8 + 2.2 * hash(i, 3, 5), i, i % 4 === 0); }
  // The flower field in the middle
  for (let i = 0; i < 190; i++) { const q = shell.at(hash(i, 4, 5), 0.04 + 0.3 * hash(i, 5, 5)); plants.clump(q.x, 2, q.z, 1.3, i, BLOOMS[i % 5], 2); }
  g.add(plants.mesh());
  g.add(inside.mesh());
}

/** The mountain inside is 35 m tall, with a waterfall and a walk that winds down it. */
export function cloudforest(l: Landmark, g: THREE.Group) {
  const shell = conservatory(l, g, 0.72, 22), inside = new Pile(), plants = new Foliage(), H = 35, { cx, cz } = shell, rad = (y: number) => 19 - 10 * (y / H) ** 1.4 + Math.sin(y * 0.5) * 0.8;
  inside.add(loft(shell.ring, [[0.4, 0.97], [0.5, 0.97]]), '#a9bd8c').lathe(cx, 0, cz, [...Array.from({ length: 9 }, (_, i) => [rad((i / 8) * H) - 0.8, (i / 8) * H]), [0, H + 0.6]], '#4c7a40', 18);
  plants.drum(cx, cz, Array.from({ length: 9 }, (_, i) => [rad((i / 8) * H), (i / 8) * H]), 18, (i, k) => GREENS[(i * 5 + k * 3) % 6]);
  for (let i = 0; i < 210; i++) { const y = hash(i, 1, 6) * H, a = i * 2.39996, r = rad(y), k = 1.3 + 1.4 * hash(i, 2, 6), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (i % 9 === 4) plants.palm(x, y, z, k * 1.6, i, GREENS[i % 6], 7); else plants.clump(x, y, z, k, i, hash(i, 3, 6) < 0.12 ? BLOOMS[0] : GREENS[i % 6]); }
  for (const [y, w] of [[27, 5], [17, 6.5], [9, 7]]) {
    const ring = Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2, r = rad(y) + w * (0.55 + 0.45 * Math.sin(a * 2 + y)); return v(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r); });
    inside.add(rod(ring, 0.7, true, 4), '#f1efe8');
  }
  for (let i = 0; i < 36; i++) { const q = shell.at(hash(i, 4, 6), 0.72 + 0.16 * hash(i, 5, 6)); tree(inside, plants, q.x, 0.5, q.z, 1.8 + 1.8 * hash(i, 6, 6), i, i % 3 === 0); }
  // The fall drops clear of the rock on the side of the entrance
  const fall = new THREE.CylinderGeometry(0.9, 2.1, H - 3, 9, 1, true).translate(cx + rad(H) + 6, (H - 3) / 2, cz);
  g.add(inside.mesh(), mesh(fall, M.fall), plants.mesh(), mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.3, 20).translate(cx + rad(H) + 6, 0.8, cz), M.pool));
}

/** Two glass shells under thousands of folded aluminium sunshades. Far fewer are drawn here than were built. */
export function esplanade(l: Landmark, g: THREE.Group) {
  const spikes: number[] = [], base = new Pile();
  for (let i = 0; i < 2; i++) {
    const shell = new Shell(l, i, l.height * 0.95, 0.62, 56), ROWS = 14;
    g.add(shell.skin(M.dusk));
    base.add(loft(shell.ring, [[-2, 1.04], [4.2, 1.04], [4.6, 0.98]], true), '#ddd7ca');
    const levels = [...Array.from({ length: ROWS - 1 }, (_, k) => Math.cos(((k + 1) / ROWS) * 1.53) ** shell.squash), 0.2, 0.1];
    for (const [k, s] of levels.entries()) {
      const n = Math.max(6, Math.round(46 * s));
      for (let j = 0; j < n; j++) {
        const t = (j + (k % 2) / 2) / n, p = shell.at(t, s), w = 0.52 / n, dv = 0.074, a = shell.at(t - w, s), b = shell.at(t + w, s), low = shell.at(t, Math.min(1, s + dv * (1.3 - s))), up = shell.at(t, Math.max(0, s - dv * (1.3 - s))), o = shell.normal(p);
        // A folded beak: open below, closed towards the sun, more so on the steep sides
        const tip = low.clone().lerp(p, 0.4).addScaledVector(o, 2.1 + 1.6 * s);
        for (const [q, r] of [[a, tip], [tip, b]]) spikes.push(up.x, up.y, up.z, q.x, q.y, q.z, r.x, r.y, r.z);
      }
    }
  }
  const shades = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(spikes, 3));
  shades.computeVertexNormals();
  g.add(mesh(shades, M.shade), base.mesh());
}

/** A white dome 310 m across. Its roof slides open over the pitch, which is drawn running towards the city. */
export function stadium(l: Landmark, g: THREE.Group) {
  const shell = new Shell(l, 0, l.height, 0.62, 80), steel = new Pile(), T = 0.72, along = [Math.cos(T), -Math.sin(T)], side = [Math.sin(T), Math.cos(T)];
  const on = (p: number, q: number, up: number) => { const x = shell.cx + along[0] * p + side[0] * q, z = shell.cz + along[1] * p + side[1] * q; return v(x, shell.height(shell.out(x, z)) + up, z); };
  g.add(shell.skin(M.white));
  // Arches across the pitch
  for (let p = -135; p <= 135; p += 15) {
    let reach = 160;
    while (reach > 5 && shell.out(...[on(p, reach, 0)].map((c) => [c.x, c.z])[0] as [number, number]) > 0.985) reach -= 2;
    steel.add(rod(Array.from({ length: 17 }, (_, i) => on(p, reach * Math.sin(((i / 16) * 2 - 1) * 1.45) / Math.sin(1.45), 0.7)), 0.75, false, 4), '#d9dcdb');
  }
  // Two sliding halves of pale, see-through panels
  const panel: number[] = [], P = 104, Q = 38;
  for (const s of [-1, 1]) for (let i = 0; i < 20; i++) for (let j = 0; j < 5; j++) {
    const c = (a: number, b: number) => on(-P + ((a / 20) * 2 * P), s * (3 + (b / 5) * Q), 1.8), [a, b, d, e] = [c(i, j), c(i + 1, j), c(i + 1, j + 1), c(i, j + 1)];
    for (const t of s > 0 ? [a, d, b, a, e, d] : [a, b, d, a, d, e]) panel.push(t.x, t.y, t.z);
  }
  const roof = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(panel, 3));
  roof.computeVertexNormals();
  for (const q of [-41.5, 41.5]) steel.add(rod(Array.from({ length: 15 }, (_, i) => on(-P - 6 + (i / 14) * 2 * (P + 6), q, 1.6)), 1, false, 4), '#c9cdcd');
  // Louvres round the foot, where air and light come in
  for (const s of [0.995, 0.985, 0.972]) steel.add(rod(Array.from({ length: 80 }, (_, i) => shell.at(i / 80, s, 0.4)), 0.4, true), '#aeb5b6');
  // A dark ring of glass and fins at the foot, and the joints between the metal panels
  const joints: number[] = [], foot = new Faces(), F = 200;
  for (let i = 0; i < F; i++) {
    const a = shell.at(i / F, 1), b = shell.at((i + 1) / F, 1), n: P = [a.x - shell.cx, 0, a.z - shell.cz], k = 1.006, at = (p: THREE.Vector3, y: number, q = k): P => [shell.cx + (p.x - shell.cx) * q, y, shell.cz + (p.z - shell.cz) * q];
    foot.quad(at(a, -2), at(b, -2), at(b, 7.5), at(a, 7.5), i % 10 < 2 ? '#39454b' : '#66757c', n);
    foot.quad(at(a, 7.5, 1.016), at(b, 7.5, 1.016), at(b, 8.3, 1.016), at(a, 8.3, 1.016), '#eef0ed', n); foot.quad(at(a, 7.5, 1.016), at(b, 7.5, 1.016), at(b, 7.5), at(a, 7.5), '#b9bdbb', [0, -1, 0]); foot.quad(at(a, 8.3, 1.016), at(b, 8.3, 1.016), at(b, 8.3, 0.985), at(a, 8.3, 0.985), '#eef0ed', [0, 1, 0]);
    const f = at(a, 0, 1.012), c = 1 / Math.hypot(n[0], n[2]), t: P = [-n[2] * c * 0.18, 0, n[0] * c * 0.18], g2 = at(a, 0);
    foot.quad([g2[0], -2, g2[2]], [f[0], -2, f[2]], [f[0], 7.5, f[2]], [g2[0], 7.5, g2[2]], '#dfe2df', t); foot.quad([g2[0], -2, g2[2]], [f[0], -2, f[2]], [f[0], 7.5, f[2]], [g2[0], 7.5, g2[2]], '#dfe2df', [-t[0], 0, -t[2]]);
  }
  for (let i = 0; i < 120; i++) for (let k = 0; k < 11; k++) {
    const s = (q: number) => Math.cos((q / 11) * 1.3 + 0.12) ** shell.squash, a = shell.at(i / 120, s(k), 0.12), b = shell.at(i / 120, s(k + 1), 0.12), c = shell.at((i + 1) / 120, s(k), 0.12);
    if (k < 6 || i % 2 === 0) joints.push(a.x, a.y, a.z, b.x, b.y, b.z);
    joints.push(a.x, a.y, a.z, c.x, c.y, c.z);
  }
  g.add(mesh(roof, M.pillow), steel.mesh(), foot.mesh(M.paint), new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(joints, 3)), M.seam));
}
