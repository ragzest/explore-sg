import * as THREE from 'three';
import { U } from '../../engine/materials';
import type { Open } from '../types';
import { crowns } from './crowns';

/** Grass, trees and soil on ground the map leaves blank. One picture, which the ground material in materials.ts reads. */
const open: Open = async ({ url }) => {
  // Leaf litter, for the floor of the forest
  new THREE.TextureLoader().load(new URL('./litter.webp', import.meta.url).href, (l) => { l.wrapS = l.wrapT = THREE.RepeatWrapping; l.anisotropy = 8; U.uLitter.value = l; });
  const c = new THREE.DataTexture(crowns(), 256, 256);
  c.wrapS = c.wrapT = THREE.RepeatWrapping; c.generateMipmaps = true; c.minFilter = THREE.LinearMipmapLinearFilter; c.magFilter = THREE.LinearFilter; c.anisotropy = 4; c.needsUpdate = true;
  U.uCrowns.value = c;
  const t = await new THREE.TextureLoader().loadAsync(url('cover.webp'));
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  U.uCover.value = t;
  return {};
};
export default open;
