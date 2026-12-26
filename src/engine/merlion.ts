import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { M, mesh, Pile, v } from './landmark-kit';
import shapes from './shapes.json';

/**
 * The Merlion at Merlion Park, at its true size: 8.6 m, facing east over the bay. The body is a scaled fish standing in
 * waves and the head a lion's. Sculpted by eye. Local axes: +x is the way it looks.
 */
const PLINTH = 1.2, WHITE = '#f6f4ee', SHADE = '#e2e0d8', DEEP = '#c4c4bd';
/** [height, radius, forward] up the body. */
const BODY = [[0.2, 1.75, -0.35], [1, 1.72, -0.3], [2, 1.6, -0.12], [3, 1.38, 0.05], [4, 1.2, 0.1], [5, 1.18, 0.02], [5.8, 1.2, 0], [6.6, 1, 0.05]];
const body = (y: number) => {
  const i = Math.max(1, BODY.findIndex((b) => b[0] >= y)), a = BODY[i - 1], b = BODY[i], f = (y - a[0]) / (b[0] - a[0]);
  return { r: a[1] + (b[1] - a[1]) * f, x: a[2] + (b[2] - a[2]) * f };
};
const ball = (rx: number, ry: number, rz: number, w = 8, h = 6) => new THREE.SphereGeometry(1, w, h).scale(rx, ry, rz);

/** The two small shops beside it. Outlines are mapped; one storey, and what they look like, are by eye. */
export function kiosks(l: Landmark, g: THREE.Group) {
  const p = new Pile();
  for (const flat of shapes.kiosks) {
    const at = Array.from({ length: flat.length / 2 }, (_, i) => new THREE.Vector2(flat[i * 2] - l.x, flat[i * 2 + 1] - l.y)), c = at.reduce((s, q) => s.addScaledVector(q, 1 / at.length), new THREE.Vector2());
    const slab = (k: number, from: number, to: number, color: string) => p.add(new THREE.ExtrudeGeometry(new THREE.Shape(at.map((q) => q.clone().sub(c).multiplyScalar(k).add(c))), { depth: to - from, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, from, 0), color);
    slab(1, -1, 0.25, '#cbc7bc'); slab(0.94, 0.25, 0.9, '#e6e1d5'); slab(0.9, 0.9, 2.7, '#5f7f8a'); slab(0.94, 2.7, 3.1, '#e6e1d5'); slab(1.16, 3.1, 3.4, '#f4f1e9');
  }
  g.add(p.mesh());
}

export function merlion(g: THREE.Group) {
  const p = new Pile(), S = 16, pts: number[] = [], ix: number[] = [];
  BODY.forEach(([y, r, x], k) => { for (let i = 0; i <= S; i++) { const a = (i / S) * Math.PI * 2; pts.push(x + Math.cos(a) * r, y, -Math.sin(a) * r * 0.94); if (k && i < S) { const o = (k - 1) * (S + 1) + i, n = o + S + 1; ix.push(o, o + 1, n + 1, o, n + 1, n); } } });
  const trunk = new THREE.BufferGeometry();
  trunk.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); trunk.setIndex(ix); trunk.computeVertexNormals();
  p.add(trunk, WHITE);
  // Scales, each row overlapping the one below
  for (let row = 0; row < 12; row++) {
    const y = 1 + row * 0.37, { r, x } = body(y), n = 16;
    for (let i = 0; i < n; i++) { const a = ((i + (row % 2) / 2) / n) * Math.PI * 2; p.add(ball(0.11, 0.3, (r * Math.PI) / n * 1.02, 6, 4).rotateZ(-0.24).translate(r + 0.02, 0, 0).rotateY(a).scale(1, 1, 0.95).translate(x, y, 0), row % 2 ? WHITE : SHADE); }
  }
  // Tail, curling up behind
  p.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(-0.8, 1.2, 0), v(-2.1, 0.95, 0.1), v(-2.95, 1.9, 0.15), v(-2.6, 3.1, 0.1)]), 14, 0.55, 9), WHITE);
  for (const [z, x, lean] of [[-0.35, -3.1, 0.6], [0.45, -2.1, -0.5], [0.05, -2.6, 0.05]]) p.add(ball(0.5, 1.15, 0.15).rotateZ(lean).translate(x, 3.85, z), SHADE);
  // Mane: locks that fall from the crown, over the back of the head and down the chest
  p.add(ball(1.3, 1.6, 1.3, 14, 10).translate(-0.2, 6.75, 0), SHADE);
  for (let i = 0, n = 130; i < n; i++) {
    const h = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, w = Math.sqrt(1 - h * h), dx = Math.cos(a) * w, dz = Math.sin(a) * w;
    if (dx > 0.42 && h > -0.45) continue; // the face
    p.add(ball(0.2, 0.46, 0.27, 6, 5).rotateZ(0.32 + 0.5 * Math.max(0, h)).rotateY(-a).translate(-0.2 + dx * 1.38, 6.75 + h * 1.68 - 0.08, dz * 1.36), i % 3 ? WHITE : SHADE);
  }
  p.add(ball(1.2, 1.2, 1.12, 14, 10).translate(0, 7.25, 0), WHITE);
  // Face
  p.add(ball(0.72, 0.42, 0.62, 12, 8).translate(1.25, 7.12, 0), WHITE).add(ball(0.55, 0.24, 0.48, 10, 6).translate(1.15, 6.28, 0), WHITE).add(ball(0.5, 0.4, 0.44, 8, 6).translate(1.08, 6.68, 0), '#77736c');
  p.add(ball(0.18, 0.16, 0.26).translate(1.9, 7.34, 0), DEEP).add(ball(0.55, 0.26, 0.2).rotateZ(-0.35).translate(1.3, 7.55, 0), WHITE);
  for (const s of [-1, 1]) {
    p.add(ball(0.34, 0.13, 0.3).rotateX(s * 0.35).translate(1.08, 7.98, s * 0.42), WHITE).add(ball(0.13, 0.14, 0.17).translate(1.2, 7.72, s * 0.42), WHITE).add(ball(0.05, 0.07, 0.08).translate(1.31, 7.72, s * 0.44), '#a9a69d');
    p.add(ball(0.42, 0.3, 0.26).translate(1.5, 6.98, s * 0.34), WHITE).add(ball(0.2, 0.34, 0.26).rotateX(s * 0.4).translate(0.35, 8.32, s * 0.82), SHADE);
    p.add(new THREE.ConeGeometry(0.07, 0.26, 5).rotateX(Math.PI).translate(1.6, 6.7, s * 0.24), WHITE);
  }
  // Waves at its feet
  for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 12; i++) p.add(ball(0.42, 0.62 - ring * 0.1, 0.62, 7, 5).rotateZ(-0.45).translate(1.75 + ring * 0.42, 0.75 - ring * 0.28, 0).rotateY(((i + ring / 2) / 12) * Math.PI * 2).translate(-0.35, 0, 0), ['#eef2f0', '#d3e2e4', '#b9d2d8'][ring]);
  p.lathe(-0.35, -PLINTH - 1.5, 0, [[3.4, 0], [3.4, PLINTH + 1.2], [3.15, PLINTH + 1.5], [0, PLINTH + 1.5]], '#d9d3c5', 28);
  const statue = mesh(p.geometry(), M.flood), start = v(1.6, 6.72, 0), REACH = 15, FALL = 8.4, LIFT = 6.5;
  const arc = (t: number, o: THREE.Vector3) => o.set(start.x + REACH * t, start.y + LIFT * t - (FALL + LIFT) * t * t, 0);
  // A thick jet that spreads as it falls
  const L = 24, Q = 9, tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => arc(i / 12, v(0, 0, 0)))), L, 1, Q), at0 = tube.attributes.position, mid = v(0, 0, 0), q = v(0, 0, 0);
  for (let i = 0; i <= L; i++) {
    mid.set(0, 0, 0);
    for (let k = 0; k < Q; k++) mid.addScaledVector(q.fromBufferAttribute(at0, i * (Q + 1) + k), 1 / Q);
    for (let k = 0; k <= Q; k++) { const o = i * (Q + 1) + k; q.fromBufferAttribute(at0, o).sub(mid).multiplyScalar((0.16 + 0.2 * (i / L)) * (1 + 0.14 * Math.sin(k * 2.7 + i))).add(mid); at0.setXYZ(o, q.x, q.y, q.z); }
  }
  tube.computeVertexNormals();
  const jet = mesh(tube, M.spray);
  // Drops that ride the jet and break into spray where it lands
  const N = 150, drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 5, 3), M.spray, N), m = new THREE.Matrix4(), at = v(0, 0, 0);
  drops.frustumCulled = false;
  const tick = (time: number) => {
    for (let i = 0; i < N; i++) {
      const f = (i * 0.618) % 1, side = Math.sin(i * 12.9), high = Math.sin(i * 7.7), landed = i % 3 === 0, t = (time * 0.75 + f) % 1;
      if (landed) { arc(1, at); at.x += side * t * 2.2; at.z = high * t * 2.2; at.y += 2.4 * t * (1 - t) * (1 + f); } else { arc(t, at); at.y += side * (0.2 + t * 0.7); at.z = high * (0.2 + t * 0.7); }
      const s = landed ? 0.09 * (1 - t) + 0.015 : 0.03 + 0.05 * t;
      drops.setMatrixAt(i, m.makeScale(s, s, s).setPosition(at));
    }
    drops.instanceMatrix.needsUpdate = true;
  };
  const all = new THREE.Group();
  all.add(statue, jet, drops); all.position.y = PLINTH;
  g.add(all); tick(0);
  return tick;
}
