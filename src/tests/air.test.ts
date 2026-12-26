import * as THREE from 'three';
import { expect, test } from 'vitest';
import { AIR } from '../engine/air';
import { puffs } from '../engine/sky';

test('three.js still has the lines that haze and smooth shadows replace', () => {
  expect(THREE.ShaderChunk.fog_fragment).toContain('exp( - vFogDepth * uAir.x )');
  expect(THREE.ShaderChunk.fog_pars_fragment).toContain('uniform vec2 uAir');
  expect(THREE.ShaderChunk.shadowmap_pars_fragment).toContain('TAP(2, 2)');
  // One shared value for every material, also after three.js has copied the uniforms
  expect(THREE.UniformsUtils.clone(THREE.ShaderLib.lambert.uniforms).uAir.value).toBe(AIR);
});

test('the noise for the clouds repeats without a seam', () => {
  const n = 64, p = puffs(n), at = (x: number, y: number, c: number) => p[(y * n + x) * 4 + c];
  let inside = 0, seam = 0;
  for (let y = 0; y < n; y++) { inside = Math.max(inside, Math.abs(at(31, y, 0) - at(32, y, 0))); seam = Math.max(seam, Math.abs(at(n - 1, y, 0) - at(0, y, 0))); }
  expect(seam).toBeLessThan(inside * 3 + 10);
});
