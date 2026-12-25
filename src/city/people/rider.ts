import * as THREE from 'three';
import { loadContainer } from '../../data/container';
import type { Sections } from '../../data/schema';
import { BONES } from './gait';

export { BONES, PARENT } from './gait';

/** What each corner belongs to, as in pipeline/cast.py. */
export const PART = { FIXED: 0, TOP: 1, BOTTOM: 2, SKIN: 3, HAIR: 4, PHONE: 5, BAG: 6 } as const;

/** Where one level of detail of one person lies in a cast file. */
export interface Slice { corner: number; corners: number; index: number; indices: number }
export function slices(s: Sections): Slice[] {
  let c = 0, t = 0;
  return Array.from(s.c_n, (n, i) => { const out = { corner: c, corners: n, index: t, indices: s.c_tri[i] * 3 }; c += n; t += out.indices; return out; });
}
/** The corners of the triangles. Each number is stored as the step from the one before. */
export function corners(s: Sections, q: Slice) {
  const out = new Uint16Array(q.indices);
  for (let i = 0, n = 0; i < q.indices; i++) out[i] = n += s.c_index[q.index + i];
  return out;
}
export const jointsOf = (s: Sections, person: number) => BONES.map((_, b) => new THREE.Vector3().fromArray(s.c_joint, (person * BONES.length + b) * 3));

/** Smooth normals that ignore the seams of the picture. */
export function smooth(p: Float32Array, index: ArrayLike<number>) {
  const same = new Map<string, number>(), of = new Uint32Array(p.length / 3), sum: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < of.length; i++) {
    const k = `${Math.round(p[i * 3] * 5000)},${Math.round(p[i * 3 + 1] * 5000)},${Math.round(p[i * 3 + 2] * 5000)}`;
    let n = same.get(k);
    if (n === undefined) { n = same.size; same.set(k, n); sum.push(0, 0, 0); }
    of[i] = n;
  }
  for (let i = 0; i < index.length; i += 3) {
    a.fromArray(p, index[i] * 3); b.fromArray(p, index[i + 1] * 3).sub(a); c.fromArray(p, index[i + 2] * 3).sub(a); b.cross(c);
    for (let k = 0; k < 3; k++) { const n = of[index[i + k]] * 3; sum[n] += b.x; sum[n + 1] += b.y; sum[n + 2] += b.z; }
  }
  const out = new Float32Array(p.length);
  for (let i = 0; i < of.length; i++) a.fromArray(sum, of[i] * 3).normalize().toArray(out, i * 3);
  return out;
}
export const metres = (s: Sections, q: Slice) => Float32Array.from(s.c_xyz.subarray(q.corner * 3, (q.corner + q.corners) * 3) as Int16Array, (v) => v / 15000);
export const picture = async (s: Sections) => {
  const t = new THREE.Texture(await createImageBitmap(new Blob([s.webp as Uint8Array<ArrayBuffer>], { type: 'image/webp' })));
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; t.needsUpdate = true;
  return t;
};

export interface Figure {
  /** Metres, faces -z, stands on y = 0, arms 45 degrees out. Has uv, skinIndex, skinWeight and `part` (see PART). */
  geometry: THREE.BufferGeometry;
  /** Colours with folds and soft shade painted in. */
  map: THREE.Texture;
  /** Rest position of each of BONES. No bone is turned at rest. PARENT holds the parent of each. */
  joints: THREE.Vector3[];
}
/** The person who rides the bicycle and the scooter. `url` is the address of public/city/people/rider.bin. */
export async function loadRider(url: string): Promise<Figure> {
  const s = await loadContainer(url), [q] = slices(s), g = new THREE.BufferGeometry(), n = q.corners, p = metres(s, q), index = corners(s, q);
  const four = (v: ArrayLike<number>) => { const o = new Uint8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) o[i * 4 + k] = v[i * 3 + k]; return o; };
  const weight = four(s.c_weight);
  for (let i = 0; i < n; i++) weight[i * 4] = 255 - weight[i * 4 + 1] - weight[i * 4 + 2];
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(smooth(p, index), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(s.c_uv.subarray(0, n * 2) as Uint16Array, (v) => v / 16 / 1024), 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(four(s.c_bone), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
  g.setAttribute('part', new THREE.BufferAttribute(Float32Array.from(s.c_part.subarray(0, n) as Uint8Array), 1));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return { geometry: g, map: await picture(s), joints: jointsOf(s, 0) };
}
