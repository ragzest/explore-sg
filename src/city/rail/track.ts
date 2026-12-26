import * as THREE from 'three';
import type { Sections } from '../../data/schema';
import { FACE } from './material';

/** Bits of k_flag, set by pipeline/city/rail.py */
const OPEN_L = 1, OPEN_R = 2, BRIDGE = 4, LIGHT = 8, BEAM = 16, QUIET = 32;
export const CELL = 3000;

class Build {
  p: number[] = []; at: number[] = []; side: number[] = []; n = 0;
  /** Faces only for far away, for any distance, and only for close by. In the index they follow each other in this order. */
  private far: number[] = []; private both: number[] = []; private near: number[] = [];
  add(x: number, h: number, y: number, a: number[], s: number[]) { this.p.push(x, h, -y); this.at.push(...a); this.side.push(...s); return this.n++; }
  quad(a: number, b: number, c: number, d: number, to: 'far' | 'both' | 'near' = 'both') { this[to].push(a, b, c, c, b, d); }
  mesh(material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('aAt', new THREE.Float32BufferAttribute(this.at, 4));
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(this.side, 4));
    // Flat shading works out its own normals. This only keeps the shader supplied
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n * 3).fill(127), 3, true));
    g.setIndex([...this.far, ...this.both, ...this.near]);
    g.userData = { near: [this.far.length, this.both.length + this.near.length], far: [0, this.far.length + this.both.length] };
    g.setDrawRange(this.far.length, Infinity);
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 900;  // the ground is added in the shader, stretched by up to five times
    return new THREE.Mesh(g, material);
  }
}

/** One face of the cross-section, from one edge to the other: metres across and metres from the rail. */
type Strip = [x0: number, y0: number, x1: number, y1: number, face: number, small?: boolean];

/** The cross-section of a track seen along its way: `l` and `r` metres to the edges of its share of the deck. */
export function section(l: number, r: number, lift: number, flag: number): Strip[] {
  const out: Strip[] = [], light = !!(flag & LIGHT);
  if (flag & BEAM) return [[-0.4, 0, 0.4, 0, 0], [0.4, 0, 0.4, -1.5, 0], [0.4, -1.5, -0.4, -1.5, 0], [-0.4, -1.5, -0.4, 0, 0]];
  const sides: [number, number, boolean][] = [[-1, l, !!(flag & OPEN_L)], [1, r, !!(flag & OPEN_R)]];
  if (flag & BRIDGE && lift > 0.7) {
    const top = light ? -0.3 : -0.45, bottom = top - Math.min(light ? 1.5 : 2.1, Math.max(0.5, lift * 0.3)), wall = light ? 0.75 : 0.95;
    const inner = sides.map(([s, w, open]) => s * (open ? w - 0.22 : w)), foot = sides.map(([s, w, open]) => s * (open ? w - (light ? 1.2 : 1.5) : w));
    out.push([inner[0], top, inner[1], top, light ? FACE.GUIDEWAY : FACE.SLAB], [foot[1], bottom, foot[0], bottom, 0]);
    for (const [s, w, open] of sides) if (open) {
      const web = w - (light ? 0.9 : 1.1);
      out.push([s * (w - 0.22), top, s * (w - 0.22), wall, 0, true], [s * (w - 0.22), wall, s * w, wall, 0, true], [s * w, wall, s * w, top - 0.35, 0],
        [s * w, top - 0.35, s * web, top - 0.55, 0, true], [s * web, top - 0.55, s * (w - (light ? 1.2 : 1.5)), bottom, 0]);
      // A noise barrier that leans in over the track at its top
      if (flag & QUIET) out.push([s * (w - 0.1), wall, s * (w - 0.1), wall + 1.7, FACE.PANEL], [s * (w - 0.1), wall + 1.7, s * (w - 0.55), wall + 2.3, FACE.PANEL, true]);
      else out.push([s * (w - 0.1), wall, s * (w - 0.1), wall + (light ? 0.4 : 0.5), FACE.RAILING, true]);
    }
    return out;
  }
  if (lift < 0.05) {
    // Down a ramp to a tunnel. The strip itself lies on the ground, and the shader draws what is below
    out.push([-l, 0.06 - lift, r, 0.06 - lift, FACE.TROUGH]);
    for (const [s, w, open] of sides) if (open) out.push([s * w, -lift, s * w, 1.1 - lift, 0], [s * w, 1.1 - lift, s * (w + 0.3), 1.1 - lift, 0], [s * (w + 0.3), 1.1 - lift, s * (w + 0.3), -0.3 - lift, 0]);
    return out;
  }
  const bed = sides.map(([s, w, open]) => s * (open ? Math.max(1.6, w - 1) : w));
  out.push([bed[0], -0.2, bed[1], -0.2, light ? FACE.GUIDEWAY : FACE.BALLAST]);
  for (const [s, w, open] of sides) if (open) {
    const b = Math.max(1.6, w - 1), low = Math.min(0.6, lift);
    out.push([s * b, -0.2, s * w, -low, light ? 0 : FACE.BALLAST]);
    // An embankment under grass, or a wall where it would grow too wide
    if (lift > 0.7) out.push([s * w, -low, s * (w + (lift < 4.5 ? (lift - low) * 1.5 : 0.3)), -lift - 0.4, lift < 4.5 ? FACE.GRASS : 0]);
  }
  return out;
}

/** Decks, embankments, ramps and piers of the whole network, in squares of 3 km. */
export function buildTrack(s: Sections, material: THREE.Material) {
  const cells = new Map<string, Build>(), cell = (x: number, y: number) => {
    const k = `${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`;
    let b = cells.get(k);
    if (!b) cells.set(k, (b = new Build()));
    return b;
  };
  const X = (i: number) => s.k_xy[i * 2] / 10, Y = (i: number) => s.k_xy[i * 2 + 1] / 10;
  let from = 0;
  for (const n of s.k_n) {
    const end = from + n - 1, keep = [from];
    // Leave out points on a straight and even stretch
    for (let i = from + 1; i < end; i++) {
      const a = keep[keep.length - 1], b = i + 1, dx = X(b) - X(a), dy = Y(b) - Y(a), l = Math.hypot(dx, dy) || 1, t = ((X(i) - X(a)) * dx + (Y(i) - Y(a)) * dy) / l / l;
      const off = Math.abs((X(i) - X(a)) * dy - (Y(i) - Y(a)) * dx) / l, bump = Math.abs(s.k_lift[i] - s.k_lift[a] * (1 - t) - s.k_lift[b] * t);
      if (l > 45 || off > 0.05 || bump > 5 || s.k_flag[i] !== s.k_flag[a] || Math.abs(s.k_left[i] - s.k_left[a]) > 1 || Math.abs(s.k_right[i] - s.k_right[a]) > 1) keep.push(i);
    }
    keep.push(end);
    let along = 0;
    for (let k = 0; k + 1 < keep.length; k++) {
      const i = keep[k], j = keep[k + 1], build = cell((X(i) + X(j)) / 2, (Y(i) + Y(j)) / 2), len = Math.hypot(X(j) - X(i), Y(j) - Y(i));
      const rim = (q: number, u: number) => {
        // One shape for both ends of a piece, or its faces would not match up
        const a = Math.max(from, q - 1), b = Math.min(end, q + 1), dx = X(b) - X(a), dy = Y(b) - Y(a), dl = Math.hypot(dx, dy) || 1, nx = dy / dl, ny = -dx / dl;
        const l = s.k_left[q] / 20, r = s.k_right[q] / 20, lift = s.k_lift[q] / 100, f = s.k_flag[i], mid = (s.k_lift[i] + s.k_lift[j]) / 200;
        const low = f & BRIDGE ? mid > 0.7 : mid >= 0.05, own = f & BRIDGE ? (low ? Math.max(lift, 0.71) : Math.min(lift, 0.7)) : low ? Math.max(lift, 0.05) : Math.min(lift, 0.049);
        // The embankment changes to a wall for a whole piece at a time as well
        const shape = section(l, r, !(f & BRIDGE) && own > 0.05 ? (mid < 0.7 ? Math.min(own, 0.7) : mid < 4.5 ? Math.min(Math.max(own, 0.701), 4.49) : Math.max(own, 4.5)) : own, f);
        const side = [f & OPEN_R ? r : 2 * r + 2.9, f & OPEN_L ? l : 2 * l + 2.9, nx, -ny];
        return shape.map(([x0, y0, x1, y1, face, small]) => [
          build.add(X(q) + nx * x0, lift + y0, Y(q) + ny * x0, [x0, u, face, face === FACE.TROUGH ? -lift : face === FACE.RAILING ? 0 : y0], side),
          build.add(X(q) + nx * x1, lift + y1, Y(q) + ny * x1, [x1, u, face, face === FACE.TROUGH ? -lift : face === FACE.RAILING ? 1 : y1], side), small ? 1 : 0]);
      };
      const a = rim(i, along), b = rim(j, along + len);
      for (let q = 0; q < Math.min(a.length, b.length); q++) build.quad(a[q][0], a[q][1], b[q][0], b[q][1], a[q][2] ? 'near' : 'both');
      along += len;
    }
    from += n;
  }
  for (let i = 0; i < s.q_lift.length; i++) pier(cell(s.q_xy[i * 2] / 10, s.q_xy[i * 2 + 1] / 10), s.q_xy[i * 2] / 10, s.q_xy[i * 2 + 1] / 10, (s.q_dir[i] / 128) * Math.PI, s.q_lift[i] / 100, s.q_wide[i] / 10, !!s.q_light[i]);
  const root = new THREE.Group();
  for (const [k, b] of cells) { const m = b.mesh(material); m.userData.cell = k.split('_').map(Number); m.castShadow = m.receiveShadow = true; root.add(m); }
  return root;
}

/** A column that widens into the crosshead below the deck. */
function pier(b: Build, x: number, y: number, heading: number, lift: number, wide: number, light: boolean) {
  const sx = Math.cos(heading), sy = -Math.sin(heading), fx = Math.sin(heading), fy = Math.cos(heading);
  const cap = lift - (light ? 1.75 : 2.5), w = light ? 0.65 : 0.95, d = light ? 0.6 : 0.85, top = Math.max(w, wide / 2 - (light ? 1.2 : 1.6));
  const rings: [number, number, number][] = [[w, d, -0.05], [w, d, Math.max(0.5, cap - 1.7)], [top, d * 1.05, cap - 0.3], [top, d * 1.05, cap + 0.05]];
  // Eight sides: a rectangle with its corners cut
  const shape = (hw: number, hd: number) => { const c = Math.min(hw, hd) * 0.4; return [[-hw + c, -hd], [hw - c, -hd], [hw, -hd + c], [hw, hd - c], [hw - c, hd], [-hw + c, hd], [-hw, hd - c], [-hw, -hd + c]]; };
  const ids = rings.map(([hw, hd, h]) => shape(hw, hd).map(([u, v]) => b.add(x + sx * u + fx * v, h, y + sy * u + fy * v, [u, 4, 0, 0], [1, 1, 1, 0])));
  for (let k = 0; k < 3; k++) for (let i = 0; i < 8; i++) b.quad(ids[k][i], ids[k][(i + 1) % 8], ids[k + 1][i], ids[k + 1][(i + 1) % 8], 'near');
  // The drain pipe down one side
  const pipe = [[-0.1, 0], [0, 0.16], [0.1, 0]].map(([u, v]) => [-0.05, cap - 1.7].map((h) => b.add(x + sx * u + fx * (d + v), h, y + sy * u + fy * (d + v), [u, 4, FACE.PIPE, 0], [1, 1, 1, 0])));
  for (const i of [0, 1]) b.quad(pipe[i][0], pipe[i + 1][0], pipe[i][1], pipe[i + 1][1], 'near');
  for (let k = 0; k < 2; k++) for (let i = 0; i < 8; i += 2) b.quad(ids[k][i], ids[k][(i + 2) % 8], ids[k + 1][i], ids[k + 1][(i + 2) % 8], 'far');
}
/** Leaves out the inside of parapets and simplifies the piers in a square that is far away. */
export function detail(m: THREE.Mesh, near: boolean) { const [from, count] = m.geometry.userData[near ? 'near' : 'far'] as [number, number]; m.geometry.setDrawRange(from, count); }
