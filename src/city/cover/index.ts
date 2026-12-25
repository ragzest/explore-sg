import * as THREE from 'three';
import { U } from '../../engine/materials';
import type { Open } from '../types';

/** Grass, trees and soil on ground the map leaves blank. One picture, which the ground material in materials.ts reads. */
const open: Open = async ({ url }) => {
  const t = await new THREE.TextureLoader().loadAsync(url('cover.webp'));
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  U.uCover.value = t;
  return {};
};
export default open;
