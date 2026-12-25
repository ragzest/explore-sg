import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { dome, loft, localRing, M, mesh, middle, oriented, Pile, resample, strut, v } from './landmark-kit';

type P = [number, number, number];

/**
 * The ArtScience Museum: ten fingers round a dish, the tallest 60 m, each ending in a skylight, held up on ten columns
 * and a steel lattice. Its place is mapped. Which finger is how tall, and their curves, are by eye.
 */
export function artscience(l: Landmark, g: THREE.Group) {
  const [cx, cz] = middle(localRing(l, 0)), shell: number[] = [], ix: number[] = [], sky: number[] = [], frame = new Pile(), S = 14, C = 9;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3, H = 22 + 33 * (0.5 + 0.5 * Math.cos(a - 2.4)), R = 22 + H * 0.24, first = shell.length / 3, ca = Math.cos(a), sa = Math.sin(a);
    const put = (r: number, y: number, side: number): P => [cx + ca * r - sa * side, y, cz + sa * r + ca * side];
    let tip: P[] = [];
    for (let k = 0; k <= S; k++) {
      // Along the finger: out from the dish, then up. Across it: a rounded hull with a shallow trough on top
      const t = k / S, r = 4 + R * Math.sin(t * 1.42), y = 5 + H * t ** 1.75, lean = t * 1.25, w = 2.4 + 6.4 * Math.sin(Math.min(1, t * 1.1) * 1.75), th = 7.5 * (1 - t * 0.62), ring: P[] = [];
      for (let q = 0; q < C; q++) {
        const u = q / (C - 1), under = Math.sin(u * Math.PI) * th, s = -Math.cos(u * Math.PI) * w;
        ring.push(put(r + Math.sin(lean) * under, y - Math.cos(lean) * under, s));
      }
      ring.push(put(r - Math.sin(lean) * 0.2, y + Math.cos(lean) * 0.2 - 0.8, w * 0.4), put(r, y - 0.8, -w * 0.4));
      const n = ring.length;
      ring.forEach((p) => shell.push(...p));
      if (k) for (let q = 0; q < n; q++) { const o = first + (k - 1) * n, m = (q + 1) % n; ix.push(o + q, o + q + n, o + m, o + m, o + q + n, o + m + n); }
      tip = ring;
    }
    const mid = tip.reduce((p, q) => [p[0] + q[0] / tip.length, p[1] + q[1] / tip.length, p[2] + q[2] / tip.length] as P, [0, 0.35, 0] as P);
    tip.forEach((p, q) => sky.push(...p, ...tip[(q + 1) % tip.length], ...mid));
    frame.add(strut(v(...put(15, 0, 0)), v(...put(17, 5 + H * 0.24, 0)), 0.55, 8), '#d5d8d8');
    // The lattice under the dish
    for (const s of [-1, 1]) frame.add(strut(v(cx + ca * 11, 0, cz + sa * 11), v(cx + Math.cos(a + s * 0.314) * 8, 7, cz + Math.sin(a + s * 0.314) * 8), 0.28, 5), '#aeb7ba');
  }
  frame.add(new THREE.CylinderGeometry(9, 7.5, 3.4, 30).translate(cx, 6.6, cz), '#eceae2').add(new THREE.CylinderGeometry(7, 7, 6, 24).translate(cx, 3, cz), '#7f9aa4');
  const hull = new THREE.BufferGeometry(), glass = new THREE.BufferGeometry();
  hull.setAttribute('position', new THREE.Float32BufferAttribute(shell, 3)); hull.setIndex(ix); hull.computeVertexNormals();
  glass.setAttribute('position', new THREE.Float32BufferAttribute(sky, 3)); glass.computeVertexNormals();
  g.add(mesh(hull, M.petal), mesh(glass, M.skylight), frame.mesh());
}

/** Jewel Changi: a glass ring that dips to an opening, a 40 m waterfall through the middle, and a forest on terraces. The outline is mapped. */
export function jewel(l: Landmark, g: THREE.Group) {
  const N = 72, r = resample(oriented(localRing(l, 0)), N), steps = [...dome(l.height, 8, 0.62).slice(0, 7), [l.height * 0.94, 0.17], [l.height * 0.84, 0.1], [l.height * 0.68, 0.06]], [cx, cz] = middle(r), lines: number[] = [];
  const at = (k: number, i: number): P => { const [y, s] = steps[k], [x, z] = r[((i % N) + N) % N]; return [cx + (x - cx) * s * 1.003, y + 0.15, cz + (z - cz) * s * 1.003]; };
  // Triangles of steel, as on the real roof
  for (let k = 0; k + 1 < steps.length; k++) for (let i = 0; i < N; i++) if ((i + k) % 2 === 0) { lines.push(...at(k, i), ...at(k + 1, i + 1), ...at(k, i), ...at(k + 1, i - 1)); if (k) lines.push(...at(k, i), ...at(k, i + 2)); }
  const shell = mesh(loft(r, steps), M.veil), inside = new Pile(), top = l.height * 0.68;
  shell.castShadow = false; shell.renderOrder = 2;
  g.add(shell, new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)), M.rib));
  for (const [s, y] of [[0.86, 6], [0.7, 12], [0.55, 7], [0.4, 3]]) inside.add(loft(r, [[0, s], [y, s], [y, s - 0.13]]), '#d9d5ca');
  for (let i = 0; i < 340; i++) {
    const [s, y] = [[0.8, 6], [0.64, 12], [0.48, 7], [0.32, 3]][i % 4], [x, z] = r[Math.floor(((i * 0.6180339) % 1) * N)], k = s + ((i * 0.0737) % 0.1) - 0.05, size = 2.4 + ((i * 0.61) % 1) * 2.2;
    inside.add(new THREE.IcosahedronGeometry(size, 0).translate(cx + (x - cx) * k, y + size * 0.8, cz + (z - cz) * k), ['#4f8a3f', '#6aa04e', '#3d7238'][i % 3]);
  }
  g.add(inside.mesh(), mesh(new THREE.CylinderGeometry(5.4, 3.2, top, 20, 4, true).translate(cx, top / 2, cz), M.spray), mesh(new THREE.CylinderGeometry(13, 13, 0.6, 28).translate(cx, 0.4, cz), M.pool));
}
