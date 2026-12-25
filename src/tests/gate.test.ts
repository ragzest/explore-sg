import * as THREE from 'three';
import { expect, test } from 'vitest';
import { Gate } from '../engine/gate';
import { bounds, hitWall } from '../engine/walls-hit';

/** The parts of the renderer that the gate builds on. If three.js changes them, this has to be looked at again. */
function fake() {
  let done = false, drawn = 0;
  const programs: { getUniforms(): object; isReady(): boolean }[] = [];
  const r = {
    info: { programs },
    renderBufferDirect() { if (!programs.length) programs.push({ getUniforms: () => ({}), isReady: () => done }); programs[0].getUniforms(); drawn++; },
    render(scene: THREE.Scene) { (r.renderBufferDirect as (...a: unknown[]) => void)(null, scene); (r.renderBufferDirect as (...a: unknown[]) => void)(null, null); },
  };
  return { r: r as unknown as THREE.WebGLRenderer, finish() { done = true; }, get drawn() { return drawn; } };
}

test('what waits for a shader is left out, and comes back once it is compiled', () => {
  const f = fake(), gate = new Gate(f.r), scene = new THREE.Scene(), camera = new THREE.Camera();
  gate.render(scene, camera);
  expect([f.drawn, gate.waiting, gate.shadows]).toEqual([0, 2, 1]);
  f.finish(); gate.render(scene, camera);
  expect([f.drawn, gate.waiting, gate.shadows]).toEqual([2, 0, 0]);
});

test('pictures drawn outside the gate wait for their shader', () => {
  const f = fake(), gate = new Gate(f.r);
  f.r.render(new THREE.Scene(), new THREE.Camera());
  expect([f.drawn, gate.waiting]).toEqual([2, 0]);
});

test('three.js still draws and lists its shaders the way the gate expects', async () => {
  const { readFileSync } = await import('node:fs'), dir = 'node_modules/three/src/renderers/';
  const main = readFileSync(`${dir}WebGLRenderer.js`, 'utf8'), shadow = readFileSync(`${dir}webgl/WebGLShadowMap.js`, 'utf8'), list = readFileSync(`${dir}webgl/WebGLPrograms.js`, 'utf8');
  expect(main).toContain('_this.renderBufferDirect( camera, scene, geometry, material, object, group )');
  expect(shadow).toContain('renderer.renderBufferDirect( shadowCamera, null, geometry, depthMaterial, object, null )');
  expect(list).toContain('programs.push( program )');
  expect(main.indexOf('const p_uniforms = program.getUniforms()')).toBeLessThan(main.indexOf('state.useProgram( program.program )'));
});

test('a short ray finds the same wall as a full search', () => {
  const g = new THREE.BoxGeometry(10, 10, 10).toNonIndexed(), n = g.getAttribute('position').count, position = new Float32Array(n * 6);
  for (const [k, x] of [0, 40].entries()) for (let i = 0; i < n; i++) position.set([g.getAttribute('position').getX(i) + x, g.getAttribute('position').getY(i), g.getAttribute('position').getZ(i)], (k * n + i) * 3);
  const s = { position, index: Uint32Array.from({ length: n * 2 }, (_, i) => i), start: Uint32Array.from([0, n, n * 2]), aInfo: new Uint8Array(n * 8) };
  const mesh = new THREE.Object3D(), box = bounds(s), ray = new THREE.Ray(new THREE.Vector3(20, 1, 1), new THREE.Vector3(1, 0, 0));
  mesh.position.set(100, 0, 0); ray.origin.x += 100;
  expect(hitWall(ray, 20, mesh, s, box, [1])).toBeCloseTo(15);
  expect(hitWall(ray, 10, mesh, s, box, [1])).toBe(Infinity);
  expect(hitWall(ray, 20, mesh, s, box, [0])).toBe(Infinity);
});
