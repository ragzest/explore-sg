import * as THREE from 'three';
import { U } from './materials';

/** Materials that mirror the sky. three.js would light every plain material too if the sky were set on the whole scene. */
const mirrors = new Set<THREE.MeshStandardMaterial>();
let sky: THREE.WebGLRenderTarget | null = null;
/** Kept, because a new one compiles its shaders again, and the picture waits for that. */
let kept: { renderer: THREE.WebGLRenderer; maker: THREE.PMREMGenerator; below: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> } | null = null;

/**
 * Lets a standard material reflect the sky: car paint, window glass, chrome, wet or polished stone. Matt light still comes
 * from the scene's own lamps, so the material is as bright as the plain ones beside it. Call it last, after grounded().
 */
export function shiny<T extends THREE.MeshStandardMaterial>(m: T, strength = 1): T {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('irradiance += getIBLIrradiance( geometryNormal );', ''));
  };
  m.customProgramCacheKey = () => `${key}|shiny`;
  m.envMapIntensity = strength;
  m.envMap = sky?.texture ?? null;
  mirrors.add(m);
  return m;
}

/** Photographs the sky for the materials above. Needed again only when the time of day has changed. */
export function mirrorSky(renderer: THREE.WebGLRenderer, dome: THREE.Mesh, ground: THREE.Color, early = false) {
  if (!mirrors.size && !early) return false;
  if (kept?.renderer !== renderer) kept = { renderer, maker: new THREE.PMREMGenerator(renderer), below: new THREE.Mesh(new THREE.SphereGeometry(0.9, 24, 8, 0, Math.PI * 2, Math.PI / 2 + 0.02, Math.PI / 2), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false })) };
  const { maker, below: down } = kept, scene = new THREE.Scene(), street = U.uStreet.value, up = new THREE.Mesh(dome.geometry, dome.material);
  // Streets and walls below the horizon, so that the underside of a car does not shine like the sky
  down.material.color.copy(ground).multiplyScalar(0.45);
  up.frustumCulled = false; up.renderOrder = -30;
  scene.add(up, down);
  U.uStreet.value = 1;
  const next = maker.fromScene(scene, 0.01, 0.1, 10);
  U.uStreet.value = street;
  for (const m of mirrors) m.envMap = next.texture;
  sky?.dispose(); sky = next;
  return true;
}
