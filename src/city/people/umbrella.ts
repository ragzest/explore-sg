import * as THREE from 'three';
import { BONES, CLIPS, WIDTH } from './gait';

/** Its number among the parts of a body, after those of pipeline/cast.py. */
export const UMBRELLA = 7;
const RIBS = 8, WIDE = 0.49, DEEP = 0.17, OVER = 0.24;
const CHEST = BONES.indexOf('chest'), HAND = BONES.indexOf('hand.R');

/** Adds an open umbrella to a body. It hangs on the chest, at the place where the hand is in the clip `hold`, so that it stays upright while the arm moves. */
export function withUmbrella(g: THREE.BufferGeometry, data: Float32Array, joints: THREE.Vector3[]) {
  const bone = (b: number) => { const m = new THREE.Matrix4(), o = (CLIPS.walkHold.from * WIDTH + b * 3) * 4, e = (k: number) => data[o + k]; return m.set(e(0), e(1), e(2), e(3), e(4), e(5), e(6), e(7), e(8), e(9), e(10), e(11), 0, 0, 0, 1); };
  const at = g.getAttribute('position'), hand = joints[HAND], back = bone(CHEST).invert();
  let high = 0;
  for (let i = 0; i < at.count; i++) high = Math.max(high, at.getY(i));
  // Held in the fist, a little beyond the wrist, and leaning so that it covers the head
  const wrist = joints[BONES.indexOf('lowerArm.R')], fist = hand.clone().add(hand.clone().sub(wrist).setLength(0.07)).applyMatrix4(bone(HAND)), top = new THREE.Vector3(fist.x * 0.35, high + OVER, fist.z * 0.3);
  const up = top.clone().sub(fist).normalize(), a = new THREE.Vector3(1, 0, 0).addScaledVector(up, -up.x).normalize(), b = up.clone().cross(a);
  const p: number[] = [], n: number[] = [], rgb: number[] = [], index: number[] = [];
  const put = (v: THREE.Vector3, normal: THREE.Vector3, shade: number) => { const q = v.clone().applyMatrix4(back), d = normal.clone().transformDirection(back); p.push(q.x, q.y, q.z); n.push(d.x, d.y, d.z); rgb.push(shade, shade, shade); return p.length / 3 - 1; };
  const round = (r: number, h: number, k: number) => top.clone().addScaledVector(a, r * Math.cos((k / RIBS) * Math.PI * 2)).addScaledVector(b, r * Math.sin((k / RIBS) * Math.PI * 2)).addScaledVector(up, -h);
  // The cloth from above and, darker, from below
  for (const side of [1, -1]) {
    const shade = side > 0 ? 255 : 165, ring = [[WIDE * 0.55, DEEP * 0.26], [WIDE, DEEP]].map(([r, h]) => Array.from({ length: RIBS }, (_, k) => { const v = round(r, h, k), out = v.clone().sub(top).addScaledVector(up, h).normalize().multiplyScalar(r * 0.75).addScaledVector(up, WIDE * 0.8).normalize(); return put(v, out.multiplyScalar(side), shade); }));
    const tip = put(top, up.clone().multiplyScalar(side), shade), tri = (x: number, y: number, z: number) => (side > 0 ? index.push(x, y, z) : index.push(x, z, y));
    for (let k = 0; k < RIBS; k++) { const l = (k + 1) % RIBS; tri(tip, ring[0][k], ring[0][l]); tri(ring[0][k], ring[1][k], ring[1][l]); tri(ring[0][k], ring[1][l], ring[0][l]); }
  }
  // The stick, from below the fist to the tip
  const foot = fist.clone().addScaledVector(up, -0.09), stick = [0, 1, 2].map((k) => { const d = a.clone().multiplyScalar(Math.cos((k / 3) * Math.PI * 2)).addScaledVector(b, Math.sin((k / 3) * Math.PI * 2)); return [put(foot.clone().addScaledVector(d, 0.012), d, 40), put(top.clone().addScaledVector(up, 0.05).addScaledVector(d, 0.007), d, 40)]; });
  for (let k = 0; k < 3; k++) { const [x, y] = stick[k], [z, w] = stick[(k + 1) % 3]; index.push(x, z, w, x, w, y); }

  const old = at.count, more = p.length / 3, out = new THREE.BufferGeometry();
  const grow = (name: string, add: ArrayLike<number>) => {
    const o = g.getAttribute(name) as THREE.BufferAttribute, all = new (o.array.constructor as new (l: number) => Float32Array)(o.array.length + add.length);
    all.set(o.array as Float32Array); all.set(add, o.array.length); out.setAttribute(name, new THREE.BufferAttribute(all, o.itemSize, o.normalized));
  };
  const same = (...v: number[]) => Array.from({ length: more * v.length }, (_, i) => v[i % v.length]);
  grow('position', p); grow('normal', n); grow('aRgb', rgb); grow('uv', same(0, 0)); grow('aBone', same(CHEST, CHEST, CHEST)); grow('aWeight', same(255, 0, 0)); grow('aPart', same(UMBRELLA)); grow('aNear', same(0));
  out.setIndex(new THREE.BufferAttribute(Uint32Array.from([...(g.index!.array as Uint32Array), ...index.map((i) => i + old)]), 1));
  out.boundingBox = g.boundingBox; out.boundingSphere = g.boundingSphere;
  return out;
}
