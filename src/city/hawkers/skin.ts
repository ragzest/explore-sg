import * as THREE from 'three';
import { picture } from '../../engine/picture';
import { built } from '../build';

let made: Promise<THREE.Material> | undefined;
/** The material of hawker centres and of what stands outside shops: one picture, loaded once. */
export const skin = () => (made ??= picture(new URL('./atlas.webp', import.meta.url).href).then((atlas) => {
  atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8;
  return built(atlas);
}));
