import * as THREE from 'three';
import { bar, faces, type Pile, type V } from './landmark-kit';

/**
 * Henderson Waves and Alexandra Arch on the Southern Ridges. The part `walkways` draws what people walk on, with its railings;
 * this adds what makes them known. `path` holds the deck in steps of 3 m: metres east and north of the middle, and up.
 */
const WOOD = ['#8f7860', '#806a53', '#887159'], RIB = '#5c4d3e', STEEL = '#e4e6e4', PIER = '#c9c4b8';

/** Points of a deck with the direction across it, to the left of the way. */
function deck(path: number[]) {
  const n = path.length / 3, at = (i: number) => new THREE.Vector3(path[i * 3], path[i * 3 + 2], -path[i * 3 + 1]);
  return Array.from({ length: n }, (_, i) => {
    const d = at(Math.min(n - 1, i + 1)).sub(at(Math.max(0, i - 1))), l = Math.hypot(d.x, d.z);
    return { at: at(i), left: new THREE.Vector3(d.z / l, 0, -d.x / l) };
  });
}

/** Seven waves of timber on curved ribs, by turns a hood over the seats along one side and a belly under the deck. */
export function waves(p: Pile, path: number[]) {
  const d = deck(path), n = d.length - 1, WAVES = 7, HALF = 3.4;
  // Across and up, for a wave of height 1
  const hood = [[1, 0], [1.22, 0.3], [1.16, 0.62], [0.85, 0.88], [0.35, 1], [-0.2, 0.97]], belly = [[1, -0.05], [1.18, -0.42], [0.8, -0.86], [0, -1], [-0.8, -0.86], [-1.18, -0.42], [-1, -0.05]];
  const point = (i: number, o: number, up: number): V => { const q = d[i]; return [q.at.x + q.left.x * o, q.at.y + up, q.at.z + q.left.z * o]; };
  for (let i = 0; i < n; i++) {
    const boards: V[][] = [], sides: V[][] = [];
    // Boards on the deck, and its edge beams
    boards.push([point(i, -HALF, -0.04), point(i + 1, -HALF, -0.04), point(i + 1, HALF, -0.04), point(i, HALF, -0.04)].reverse());
    for (const s of [-1, 1]) sides.push([point(i, s * HALF, -0.5), point(i + 1, s * HALF, -0.5), point(i + 1, s * HALF, 0.02), point(i, s * HALF, 0.02)]);
    sides.push([point(i, -HALF, -0.5), point(i + 1, -HALF, -0.5), point(i + 1, HALF, -0.5), point(i, HALF, -0.5)]);
    faces(p, boards, WOOD[i % 3]); faces(p, sides, RIB);
    const a = (i / n) * WAVES, b = ((i + 1) / n) * WAVES, wave = Math.floor((a + b) / 2), up = wave % 2 === 0, shape = up ? hood : belly, tall = up ? 4.6 : 4;
    const h = (t: number) => Math.max(0.02, tall * Math.sin(Math.min(1, Math.max(0, t - wave)) * Math.PI) ** 0.8);
    // Four strips of slats between ribs, with a shade each, so that the gaps between boards can be read
    const M = 2, slats: V[][][] = [[], [], []];
    for (let k = 0; k + 1 < shape.length; k++) for (let m = 0; m < M; m++) {
      const s0 = m / M, s1 = (m + 0.86) / M, q = (s: number, h0: number, e: number): V => { const o = shape[k][0] + (shape[k + 1][0] - shape[k][0]) * s, u = shape[k][1] + (shape[k + 1][1] - shape[k][1]) * s; return point(e, o * HALF, u * h0 + 0.1); };
      slats[(k * M + m + i) % 3].push([q(s0, h(a), i), q(s0, h(b), i + 1), q(s1, h(b), i + 1), q(s1, h(a), i)]);
    }
    slats.forEach((q, j) => q.length && faces(p, q, WOOD[j]));
    for (let k = 0; k + 1 < shape.length; k++) if (h(a) > 0.3) bar(p, new THREE.Vector3(...point(i, shape[k][0] * HALF * 1.02, shape[k][1] * h(a) * 1.02 + 0.1)), new THREE.Vector3(...point(i, shape[k + 1][0] * HALF * 1.02, shape[k + 1][1] * h(a) * 1.02 + 0.1)), 0.14, 0.22, RIB);
    // A long seat in the shelter of the hood
    if (up && h(a) > 1.6 && h(b) > 1.6) faces(p, [[point(i, 1.7, 0.6), point(i + 1, 1.7, 0.6), point(i + 1, 3.1, 0.6), point(i, 3.1, 0.6)].reverse() as V[], [point(i, 1.7, 0.14), point(i + 1, 1.7, 0.14), point(i + 1, 1.7, 0.6), point(i, 1.7, 0.6)]], '#75604a');
  }
  // Steel piers under the ends of the bellies, down past the ground of the valley
  for (const k of [1, 2, 3, 4, 5, 6]) {
    const i = Math.round((k / WAVES) * n), q = d[i], foot = q.at.y - 24;
    for (const s of [-1, 1]) p.add(new THREE.CylinderGeometry(0.5, 0.62, 23.4, 10).translate(q.at.x + q.left.x * s * 1.9, foot + 11.8, q.at.z + q.left.z * s * 1.9), PIER);
    p.add(new THREE.BoxGeometry(1.1, 0.7, 6).rotateY(Math.atan2(q.left.x, q.left.z)).translate(q.at.x, q.at.y - 0.8, q.at.z), PIER);
  }
}

/** One steel arch from end to end, tilted over the deck, with cables down to its edge. */
export function alexandra(p: Pile, path: number[]) {
  const d = deck(path), n = d.length - 1, a = d[0], b = d[n], RISE = 14.5, N = 26;
  const along = b.at.clone().sub(a.at), mid = d[Math.round(n / 2)].at.clone(), chord = a.at.clone().add(b.at).multiplyScalar(0.5), lean = mid.sub(chord).setY(0).normalize();
  const arch = (t: number) => { const up = RISE * 4 * t * (1 - t); return a.at.clone().addScaledVector(along, t).addScaledVector(lean, -2.6 + up * Math.tan((20 * Math.PI) / 180)).add(new THREE.Vector3(0, up - 1.5 * (1 - Math.sin(t * Math.PI)), 0)); };
  p.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: N + 1 }, (_, i) => arch(i / N))), 48, 0.55, 10), STEEL);
  for (let k = 2; k <= N - 2; k++) {
    // Each cable goes to the nearest edge of the deck
    const top = arch(k / N), q = d[Math.round((k / N) * n)], side = Math.sign(top.clone().sub(q.at).dot(q.left)) || 1;
    bar(p, top, q.at.clone().addScaledVector(q.left, side * 1.95).add(new THREE.Vector3(0, -0.2, 0)), 0.07, 0.07, STEEL);
  }
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) bar(p, d[i].at.clone().addScaledVector(d[i].left, s * 1.95).add(new THREE.Vector3(0, -0.35, 0)), d[i + 1].at.clone().addScaledVector(d[i + 1].left, s * 1.95).add(new THREE.Vector3(0, -0.35, 0)), 0.3, 0.75, STEEL);
  for (const e of [a, b]) p.add(new THREE.BoxGeometry(3.2, 7.4, 3.2).translate(e.at.x - lean.x * 2.6, e.at.y - 4.6, e.at.z - lean.z * 2.6), PIER);
}
