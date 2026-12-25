import * as THREE from 'three';
import { raised } from '../engine/materials';
import type { Spot } from './types';

export { shiny } from '../engine/reflect';

const depth = raised(new THREE.MeshDepthMaterial());
const UP = new THREE.Vector3(0, 1, 0);

/** Makes a material follow the ground. Create each material once, at the top of the module, never per block. */
export const grounded = raised;

/**
 * Many copies of one model, standing on the ground. The model faces -z, stands on y = 0 and is in metres.
 * The material must come from grounded().
 */
export function scatter(model: THREE.BufferGeometry, material: THREE.Material, spots: Spot[], o: { shadow?: boolean; scale?(s: Spot): number; colour?(s: Spot): THREE.Color } = {}) {
  const m = new THREE.InstancedMesh(model, material, spots.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), k = new THREE.Vector3();
  spots.forEach((s, i) => {
    m.setMatrixAt(i, m4.compose(p.set(s.x, 0, -s.y), q.setFromAxisAngle(UP, -s.heading), k.setScalar(o.scale?.(s) ?? 1)));
    if (o.colour) m.setColorAt(i, o.colour(s));
  });
  m.computeBoundingSphere();
  m.boundingSphere!.radius += 800; // the ground is added in the shader, stretched by up to five times
  m.customDepthMaterial = depth;
  m.castShadow = o.shadow ?? true; m.receiveShadow = true;
  return m;
}
