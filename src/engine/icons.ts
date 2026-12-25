import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { bush, dome, loft, localRing, M, mesh, middle, oriented, panes, Pile, resample, strut, v } from './landmark-kit';

type P = [number, number, number];

/**
 * The ArtScience Museum: ten fingers round a dish, the tallest 60 m, each ending in a skylight, held up on ten columns
 * and a steel lattice. Its place is mapped. That they rise from the north-east to the south is read from satellite heights;
 * the height of each one, and their curves, are by eye.
 */
export function artscience(l: Landmark, g: THREE.Group) {
  const [cx, cz] = middle(localRing(l, 0)), shell: number[] = [], ix: number[] = [], sky: number[] = [], frame = new Pile(), S = 14, C = 9, SOUTH = 1.56;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3, tall = (0.5 + 0.5 * Math.cos(a - SOUTH)) ** 1.25, H = 19 + 36 * tall, R = 23 + H * 0.26, wide = 0.88 + 0.24 * tall, first = shell.length / 3, ca = Math.cos(a), sa = Math.sin(a);
    const put = (r: number, y: number, side: number): P => [cx + ca * r - sa * side, y, cz + sa * r + ca * side];
    let tip: P[] = [];
    for (let k = 0; k <= S; k++) {
      // Along the finger: out from the dish, then up. Across it: a rounded hull with a shallow trough on top
      const t = k / S, r = 4 + R * Math.sin(t * 1.42), y = 5 + H * t ** 1.75, lean = t * 1.25, w = (2.4 + 6.4 * Math.sin(Math.min(1, t * 1.1) * 1.75)) * wide, th = 7.5 * (1 - t * 0.62), ring: P[] = [];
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
  for (const [s, y] of [[0.86, 6], [0.7, 12], [0.55, 7], [0.4, 3]]) inside.add(loft(r, [[0, s], [y, s], [y, s - 0.13]]), '#8f9a86');
  for (let i = 0; i < 120; i++) {
    const [s, y] = [[0.8, 6], [0.64, 12], [0.48, 7], [0.32, 3]][i % 4], [x, z] = r[Math.floor(((i * 0.6180339) % 1) * 72)], k = s + ((i * 0.0737) % 0.1) - 0.05, size = 3 + ((i * 0.61) % 1) * 2.6;
    inside.add(bush(size, i).translate(cx + (x - cx) * k, y + size * 0.6, cz + (z - cz) * k), ['#4f8a3f', '#6aa04e', '#3d7238'][i % 3]);
  }
  g.add(mesh(inside.geometry(), M.flood), mesh(new THREE.CylinderGeometry(5.4, 3.2, top, 20, 4, true).translate(cx, top / 2, z0), M.spray), mesh(new THREE.CylinderGeometry(13, 13, 0.6, 28).translate(cx, 0.4, z0), M.pool));
}
