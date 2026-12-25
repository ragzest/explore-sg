import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { grounded, scatter } from '../kit';
import type { Open, Spot } from '../types';

/**
 * Tanks of oil depots, factories and water works. Every model is 1 m in radius and 1 m tall, and each copy is stretched
 * to the mapped width and the estimated height.
 */
const FLOATING = 0, CONE = 1, SILO = 2, COOLING = 3, WATER = 4;

function tint(g: THREE.BufferGeometry, k: (y: number, nx: number) => number) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill(k(p.getY(i), n.getY(i)), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const drum = (r0: number, r1: number, y0: number, y1: number, seg: number, shade: number, open = true) =>
  tint(new THREE.CylinderGeometry(r1, r0, y1 - y0, seg, 1, open).translate(0, (y0 + y1) / 2, 0), () => shade);
const disc = (r: number, y: number, seg: number, shade: number) => tint(new THREE.CircleGeometry(r, seg).rotateX(-Math.PI / 2).translate(0, y, 0), () => shade);
/** Rows of welded plates, each a touch lighter or darker than the next. */
const plates = (seg: number) => [0, 1, 2, 3, 4].map((i) => drum(1, 1, i / 5, (i + 1) / 5, seg, i % 2 ? 0.93 : 1));
/** The stair that climbs round the outside. */
function stair() {
  const out: THREE.BufferGeometry[] = [], n = 14;
  for (let i = 0; i < n; i++) out.push(tint(new THREE.BoxGeometry(0.05, 0.035, 0.11).translate(0, (i + 0.7) / n, 1.025).rotateY(i * 0.1), () => 0.5));
  return out;
}
/** The inside of an open tank, seen from above. */
function inside(seg: number, depth: number) {
  const g = new THREE.CylinderGeometry(0.985, 0.985, depth, seg, 1, true).translate(0, 1 - depth / 2, 0), ix = g.index!.array;
  for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  const n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), 0, -n.getZ(i));
  return tint(g, () => 0.72);
}
const near = [
  mergeGeometries([...plates(32), drum(1.035, 1.035, 0.9, 0.925, 32, 0.6), inside(32, 0.3), disc(0.985, 0.7, 32, 0.62), disc(0.12, 0.705, 8, 0.45), ...stair()]),
  mergeGeometries([...plates(28), drum(1.012, 1.012, 0.985, 1, 28, 0.7), tint(new THREE.ConeGeometry(1.012, 0.09, 28, 1, true).translate(0, 1.045, 0), () => 0.9), drum(0.05, 0.05, 1, 1.13, 8, 0.6, false), ...stair()]),
  mergeGeometries([...plates(20), tint(new THREE.ConeGeometry(1, 0.1, 20, 1, true).translate(0, 1.05, 0), () => 0.85), tint(new THREE.BoxGeometry(0.12, 1.08, 0.12).translate(0, 0.54, 1.05), () => 0.55), tint(new THREE.BoxGeometry(0.5, 0.05, 0.5).translate(0, 1.12, 0), () => 0.55)]),
  mergeGeometries([drum(1, 0.74, 0, 0.7, 24, 1), drum(0.74, 0.8, 0.7, 1, 24, 0.95), disc(0.79, 0.985, 24, 0.25)]),
  mergeGeometries([drum(1, 1, 0, 0.94, 32, 1), drum(1.015, 1.015, 0.94, 1, 32, 0.85), disc(1.015, 1, 32, 0.88), ...stair()]),
].map((g) => g!);
const far = mergeGeometries([drum(1, 1, 0, 1, 12, 1), disc(1, 1, 12, 0.85)])!;
const steel = grounded(new THREE.MeshLambertMaterial({ vertexColors: true }));

const PAINT = ['#f1f0ea', '#e6e6e1', '#dcdedc', '#f0ebdc', '#cfd5d6', '#e2dccb'].map((c) => new THREE.Color(c)), CEMENT = new THREE.Color('#cdc9bf');
/** One depot paints its tanks alike, so the colour goes by a 300 m square. */
const colour = (s: Spot) => (s.kind === SILO || s.kind === COOLING || s.kind === WATER ? CEMENT : PAINT[Math.abs(Math.floor(s.x / 300) * 7 + Math.floor(s.y / 300) * 13) % PAINT.length]);

const open: Open = () => ({
  rings: [700, 2800],
  block(spots, tile, lod) {
    const g = new THREE.Group(), m4 = new THREE.Matrix4(), at = new THREE.Vector3(), q = new THREE.Quaternion(), k = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const add = (model: THREE.BufferGeometry, list: Spot[]) => {
      if (!list.length) return;
      const m = scatter(model, steel, list, { colour });
      list.forEach((s, i) => {
        const r = tile.wide[s.i] / 20;
        m.setMatrixAt(i, m4.compose(at.set(s.x, 0, -s.y), q.setFromAxisAngle(up, (s.x * 0.37 + s.y * 0.11) % 6.28), k.set(r, tile.tall[s.i] / 10, r)));
      });
      m.computeBoundingSphere();
      m.boundingSphere!.radius += 800; // the ground is added in the shader
      g.add(m);
    };
    if (lod) add(far, spots);
    else for (const kind of [FLOATING, CONE, SILO, COOLING, WATER]) add(near[kind], spots.filter((s) => s.kind === kind));
    return g;
  },
});
export default open;
