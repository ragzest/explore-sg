import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { Foliage, GREENS } from './foliage';
import { dome, loft, localRing, M, mesh, middle, oriented, panes, Pile, resample, strut, v } from './landmark-kit';
import { Faces } from './sands';

type P = [number, number, number];

/** Compass direction and height of the ten fingers of the ArtScience Museum, read off photographs from the west and the north. */
const FINGERS = [[5, 60], [41, 50], [77, 42], [113, 36], [149, 33], [185, 32], [221, 31], [257, 31], [293, 30], [329, 25]];
/**
 * The ArtScience Museum: ten fingers cut from one bowl, the tallest 60 m and pointing north, on ten dark columns and a
 * white lattice. The low ones end in a window. Its place is mapped; the rest follows photographs, by eye.
 */
export function artscience(l: Landmark, g: THREE.Group) {
  const [cx, cz] = middle(localRing(l, 0)), BOWL = 50, FOOT = 10, DEG = Math.PI / 180, S = 16, C = 6, shell = new Faces(), glass = new Faces(), frame = new Pile(), seams: number[] = [];
  for (const [compass, high] of FINGERS) {
    const tall = high > 40, end = Math.acos(1 - (high - (tall ? 0 : 5.5) - FOOT) / BOWL), dir = compass * DEG;
    /** `t` 0 to 1 from the foot to the tip, `q` -1 to 1 across, `deep` metres in from the outer skin. */
    const at = (t: number, q: number, deep: number): P => {
      const e = 0.14 + (end - 0.14) * t, taper = Math.max(0, (t - 0.45) / 0.55), half = 18 * DEG * (1 - (tall ? 0.48 : 0.3) * taper ** 1.35), a = dir + q * half * (1 - deep * 0.012), r = BOWL + 0.9 * (1 - q * q) * Math.sin(Math.PI * t) - deep;
      const x = r * Math.sin(e), y = FOOT + BOWL - r * Math.cos(e);
      return [cx + Math.sin(a) * x, y, cz - Math.cos(a) * x];
    };
    const thick = (t: number) => (tall ? 9 - 6.2 * t : 9 - 3.5 * t) * Math.min(1, 0.25 + t * 3), out = (t: number): P => { const e = 0.14 + (end - 0.14) * t; return [Math.sin(dir) * Math.sin(e), -Math.cos(e), -Math.cos(dir) * Math.sin(e)]; }, back = (p: P): P => [-p[0], -p[1], -p[2]];
    for (let k = 0; k < S; k++) {
      const t0 = k / S, t1 = (k + 1) / S, d0 = thick(t0), d1 = thick(t1), n = out((t0 + t1) / 2);
      for (let c = 0; c < C; c++) {
        const q0 = (c / C) * 2 - 1, q1 = ((c + 1) / C) * 2 - 1, tint = ['#f7f6f1', '#f3f2ec', '#f9f8f4'][(k * 5 + c * 3 + compass) % 3];
        shell.quad(at(t0, q0, 0), at(t0, q1, 0), at(t1, q1, 0), at(t1, q0, 0), tint, n);
        // Inside the finger is a trough: lowest along the middle
        const dip = (q: number, d: number) => d * (0.55 + 0.45 * q * q);
        shell.quad(at(t0, q0, dip(q0, d0)), at(t0, q1, dip(q1, d0)), at(t1, q1, dip(q1, d1)), at(t1, q0, dip(q0, d1)), '#efeee8', back(n));
        const e0 = at(t1, q0, -0.03), e1 = at(t1, q1, -0.03); if (k < S - 1) seams.push(...e0, ...e1);
        if (c && k > 2 && c % 2 === 0) seams.push(...at(t0, q0, -0.03), ...e0);
      }
      for (const q of [-1, 1]) { const w: P = [Math.cos(dir) * q, 0, Math.sin(dir) * q]; shell.quad(at(t0, q, 0), at(t0, q, d0), at(t1, q, d1), at(t1, q, 0), '#e9e8e2', w); }
    }
    // The cut end: a white rim, and a window set back in the low fingers
    const d = thick(1), n: P = [Math.sin(dir) * Math.cos(end), Math.sin(end), -Math.cos(dir) * Math.cos(end)], w = tall ? 0.94 : 0.9, lip = tall ? 0.06 : 0.13;
    const rim = [at(1, -1, 0), at(1, 1, 0), at(1, 1, d), at(1, -1, d)], pane = [at(1, -w, d * lip), at(1, w, d * lip), at(1, w, d * (1 - lip)), at(1, -w, d * (1 - lip))].map((p) => [p[0] - n[0] * 0.7, p[1] - n[1] * 0.7, p[2] - n[2] * 0.7] as P), edge = [at(1, -w, d * lip), at(1, w, d * lip), at(1, w, d * (1 - lip)), at(1, -w, d * (1 - lip))];
    for (let i = 0; i < 4; i++) { const m = (i + 1) % 4; shell.quad(rim[i], rim[m], edge[m], edge[i], '#fbfaf6', n); shell.quad(edge[i], edge[m], pane[m], pane[i], '#d9d8d2', n); }
    const mix = (a: P, b: P, f: number) => a.map((v, i) => v + (b[i] - v) * f) as P, N = tall ? 1 : 7;
    for (let i = 0; i < N; i++) glass.quad(mix(pane[0], pane[1], i / N), mix(pane[0], pane[1], (i + 1) / N), mix(pane[3], pane[2], (i + 1) / N), mix(pane[3], pane[2], i / N), tall ? '#8d9490' : ['#5f877c', '#567d73', '#698f84'][i % 3], n);
    if (!tall) for (let i = 1; i < N; i++) seams.push(...mix(pane[0], pane[1], i / N), ...mix(pane[3], pane[2], i / N));
    // Dark columns lean out to carry the bowl
    const foot = (r: number, y: number) => v(cx + Math.sin(dir + 0.31) * r, y, cz - Math.cos(dir + 0.31) * r);
    frame.add(strut(foot(14.5, -1), foot(17, 13.4), 0.75, 8), '#434a4f');
    for (const s of [-0.314, 0.314]) frame.add(strut(v(cx + Math.sin(dir) * 9, 0, cz - Math.cos(dir) * 9), v(cx + Math.sin(dir + s) * 7.5, 11.2, cz - Math.cos(dir + s) * 7.5), 0.32, 5), '#eceae4');
  }
  // The dish between the fingers drains rain to a pool inside; under it, the lobby
  frame.lathe(cx, 0, cz, [[0, FOOT + 0.3], [9, FOOT + 1]], '#dedcd4', 30).lathe(cx, 0, cz, [[13, 19], [6, 15.4], [2.4, 14.6]], '#f1f0ea', 30).lathe(cx, 0, cz, [[5.4, 0], [5.4, FOOT + 0.8]], '#6b8a93', 24);
  g.add(shell.mesh(M.petal), glass.mesh(M.rooms), frame.mesh(), new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(seams, 3)), M.seam));
}

/**
 * Jewel Changi: a ring of coated glass that dips to an opening, a 40 m waterfall through it, and a forest on terraces.
 * The outline is mapped. The opening sits south of the middle, as published; how far, and the panel pattern, are by eye.
 */
export function jewel(l: Landmark, g: THREE.Group) {
  const N = 88, mapped = resample(oriented(localRing(l, 0)), N * 2), [cx, cz] = middle(mapped), OFF = 9, glass: number[] = [], lines: number[] = [];
  const steps = [...dome(l.height, 16, 0.62).slice(0, 15), [l.height * 0.985, 0.27], [l.height * 0.95, 0.2], [l.height * 0.88, 0.145], [l.height * 0.78, 0.1], [l.height * 0.66, 0.07]];
  // The outline takes in the ends of link bridges. The dome is the smooth oval between them: a median, then a mean, of how far out it is
  const spin = Math.atan2(mapped[0][1] - cz, mapped[0][0] - cx), out = Array.from({ length: N * 2 }, (_, i) => {
    const a = spin - (i / (N * 2)) * Math.PI * 2, gap = ([x, z]: [number, number]) => Math.cos(Math.atan2(z - cz, x - cx) - a), p = mapped.reduce((s, q) => (gap(q) > gap(s) ? q : s));
    return Math.hypot(p[0] - cx, p[1] - cz);
  }), near = (list: number[], i: number, w: number) => Array.from({ length: w * 2 + 1 }, (_, k) => list[(i + k - w + list.length) % list.length]);
  const calm = out.map((_, i) => near(out, i, 13).sort((p, q) => p - q)[13]), ring = calm.map((_, i): [number, number] => {
    const a = spin - (i / (N * 2)) * Math.PI * 2, d = near(calm, i, 9).reduce((s, q) => s + q / 19, 0);
    return [cx + Math.cos(a) * d, cz + Math.sin(a) * d];
  });
  // Every other row is shifted by half a panel, which makes the grid of triangles
  const at = (k: number, i: number): P => { const [y, s] = steps[k], [x, z] = ring[(((i * 2 + (k % 2)) % (N * 2)) + N * 2) % (N * 2)]; return [cx + (x - cx) * s, y + 0.15, cz + (z - cz) * s + (1 - s) * OFF]; };
  for (let k = 0; k + 1 < steps.length; k++) for (let i = 0; i < N; i++) {
    const o = k % 2, a = at(k, i), b = at(k, i + 1), c = at(k + 1, i + o), d = at(k + 1, i + o - 1);
    glass.push(...a, ...b, ...c, ...a, ...c, ...d); lines.push(...a, ...c, ...a, ...d);
    if (k) lines.push(...a, ...b);
  }
  const r = resample(ring, 72), inside = new Pile(), top = l.height * 0.66, z0 = cz + OFF;
  g.add(panes(glass), new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)), M.rib));
  // Terraces of forest: a planted wall, a path along its edge, and trees and shrubs on top
  const green = new Foliage(), step = (i: number, k: number): [number, number] => { const [x, z] = r[((i % 72) + 72) % 72]; return [cx + (x - cx) * k, cz + (z - cz) * k + (1 - k) * OFF]; };
  const TIERS = [[0.88, 7.5], [0.72, 13], [0.56, 8], [0.4, 3.5]];
  for (const [s, y] of TIERS) {
    inside.add(loft(r, [[0, s], [y, s], [y, s - 0.15]]), '#48563a').add(loft(r, [[y, s + 0.004], [y + 0.5, s + 0.004], [y + 0.5, s - 0.012], [y, s - 0.012]]), '#e2ddd0');
    green.wall(Array.from({ length: 37 }, (_, i) => step(i * 2, s + 0.003)), 0.2, y, 1, (i) => GREENS[(i * 5) % 6]);
  }
  inside.add(loft(r, [[0.1, 0.95], [0.25, 0.95]]), '#8f8b7d');
  for (let i = 0; i < 520; i++) {
    const [s, y] = TIERS[i % 4], [x, z] = step(Math.floor(((i * 0.6180339) % 1) * 72), s - 0.02 - ((i * 0.0737) % 0.11)), size = 1.6 + ((i * 0.61) % 1) * 2.4;
    if (i % 5) green.clump(x, y + size * 0.7, z, size, i, GREENS[i % 6]);
    else { inside.add(new THREE.CylinderGeometry(0.16, 0.24, 6, 5, 1, true).translate(x, y + 3, z), '#8a7a62'); green.palm(x, y + 6, z, 3.4, i, GREENS[i % 3], 7); }
  }
  g.add(mesh(inside.geometry(), M.flood), mesh(new THREE.CylinderGeometry(5.6, 4.2, top, 24, 4, true).translate(cx, top / 2, z0), M.fall), mesh(new THREE.CylinderGeometry(3.6, 6.8, 5, 20, 1, true).translate(cx, 2.5, z0), M.spray), green.mesh(), mesh(new THREE.CylinderGeometry(13, 13, 0.6, 28).translate(cx, 0.4, z0), M.pool));
}
