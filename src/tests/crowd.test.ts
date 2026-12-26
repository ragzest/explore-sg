import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Crowd } from '../engine/crowd';

const row = (from: number, n: number) => { const matrices = new Float32Array(n * 16), more = new Float32Array(n); for (let i = 0; i < n; i++) { new THREE.Matrix4().makeTranslation(from + i * 10, 5, 0).toArray(matrices, i * 16); more[i] = from + i * 10; } return { matrices, more }; };
const make = () => new Crowd({ near: new THREE.BoxGeometry(), far: new THREE.PlaneGeometry(), apart: 100, material: new THREE.MeshLambertMaterial(), reach: 500, shadow: true, more: ['aNo', 1] });
const at = (c: Crowd) => c.root.children.flatMap((o) => { const m = o as THREE.InstancedMesh, e = m.instanceMatrix.array; return Array.from({ length: m.count }, (_, i) => e[i * 16 + 12] + c.root.position.x); }).sort((a, b) => a - b);

describe('Crowd', () => {
  it('draws what is near in full, what is far plainly, and nothing out of reach', () => {
    const c = make(); c.add(row(12000, 200)); c.follow(new THREE.Vector3(12000, 0, 0), false);
    const [near, far] = c.root.children as THREE.InstancedMesh[];
    expect(near.count).toBe(13); expect(far.count).toBe(40); expect([near.castShadow, far.castShadow]).toEqual([true, false]);
    expect(at(c)[0]).toBe(12000); expect(at(c)).toHaveLength(53);
  });
  it('keeps each copy with its own numbers', () => {
    const c = make(); c.add(row(0, 30)); c.add(row(1000, 5)); c.follow(new THREE.Vector3(900, 0, 0), false);
    for (const o of c.root.children as THREE.InstancedMesh[]) for (let i = 0; i < o.count; i++) expect(o.geometry.getAttribute('aNo').getX(i)).toBe(o.instanceMatrix.array[i * 16 + 12] + c.root.position.x);
  });
  it('drops what belongs to a tile that is gone, and follows the camera', () => {
    const c = make(), eye = new THREE.Vector3(), gone = c.add(row(0, 10)); c.add(row(2000, 10));
    c.follow(eye, false); expect(c.size).toBe(10);
    gone(); c.follow(eye, false); expect(c.size).toBe(0);
    c.follow(eye.set(2000, 0, 0), false); expect(at(c)[0]).toBe(2000);
  });
});
