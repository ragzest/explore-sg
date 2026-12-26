import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Batches, batched, fitting, roomy, type Held } from '../engine/batch';
import { pieces, type Mesh } from '../engine/geometry';

const material = batched(new THREE.MeshLambertMaterial());
const box = (x: number, detail = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1, detail, detail, detail), material); m.position.set(x, 0, 0); m.userData.own = true; return m; };
const shown = (b: THREE.BatchedMesh) => (b as unknown as { _instanceInfo: { active: boolean; visible: boolean }[] })._instanceInfo.filter((i) => i.active && i.visible).length;

describe('Batches', () => {
  it('draws many meshes as one, and leaves the others where they are', async () => {
    const all = new Batches(async () => {}), other = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial()), still = box(9);
    still.userData.batch = false;
    const group = new THREE.Group().add(box(1), box(2), other, still), held = await all.take(group);
    expect(held).toHaveLength(2); expect(group.children).toEqual([other, still]); expect(all.root.children).toHaveLength(1);
    const batch = all.root.children[0] as THREE.BatchedMesh;
    expect(shown(batch)).toBe(0);
    held.forEach((h) => h.show(true)); expect(shown(batch)).toBe(2);
  });

  it('tells a mesh when it comes and goes', async () => {
    const all = new Batches(async () => {}), m = box(0), heard: string[] = [];
    m.addEventListener('added', () => heard.push('added')); m.addEventListener('removed', () => heard.push('removed'));
    const [h] = await all.take(m);
    expect(Batches.empty(m)).toBe(true); expect(heard).toEqual([]);
    h.place(); h.remove(); h.remove();
    expect(heard).toEqual(['added', 'removed']);
  });

  it('uses freed places again, so a long ride does not fill the memory', async () => {
    const all = new Batches(async () => {});
    let held: Held[] = [], size = 0;
    for (let i = 0; i < 60; i++) {
      const next = await all.take(new THREE.Group().add(...Array.from({ length: 40 }, (_, k) => box(k, 1 + ((i + k) % 9)))));
      held.forEach((h) => h.remove()); held = next;
      const n = (all.root.children[0] as THREE.BatchedMesh).geometry.getAttribute('position').count;
      if (i === 15) size = n;
    }
    expect((all.root.children[0] as THREE.BatchedMesh).geometry.getAttribute('position').count).toBe(size);
  });

  it('keeps everything in place when the point that positions count from moves', async () => {
    const all = new Batches(async () => {}), at = new THREE.Matrix4();
    const [h] = await all.take(box(12345));
    h.show(true); all.follow(12000, -4000);
    const batch = all.root.children[0] as THREE.BatchedMesh;
    batch.getMatrixAt(0, at);
    expect(at.elements[12]).toBe(345); expect(at.elements[12] + batch.position.x).toBe(12345); expect(at.elements[14] + batch.position.z).toBe(0);
  });

  it('picks the place that wastes the least', () => {
    const slot = (vertices: number, indices = 9e9) => ({ geometry: 0, vertices, indices });
    expect(fitting([slot(4096), slot(1280), slot(1024)], 1000, 0)).toBe(2);
    expect(fitting([slot(4096)], 1000, 0)).toBe(-1); expect(fitting([slot(1024, 10)], 1000, 11)).toBe(-1);
    for (const n of [1, 257, 1000, 1025, 99999]) { expect(roomy(n)).toBeGreaterThanOrEqual(n); expect(roomy(n)).toBeLessThanOrEqual(Math.max(256, n * 1.25)); }
    expect(roomy(0)).toBe(0);
  });

  it('cuts a layer into squares without losing a corner', () => {
    const m = { position: new Float32Array([0, 0, 0, 9, 0, 0, 0, 0, 9, 600, 1, 0, 609, 1, 0, 600, 1, 9]), aKind: new Uint8Array([1, 2, 3, 4, 5, 6]), index: new Uint32Array([0, 1, 2, 3, 4, 5]) } as unknown as Mesh;
    const cut = pieces(m, 500) as unknown as { mesh: { position: Float32Array; aKind: Uint8Array; index: Uint32Array } }[];
    expect(cut.map((c) => [...c.mesh.aKind])).toEqual([[1, 2, 3], [4, 5, 6]]);
    expect([...cut[1].mesh.index]).toEqual([0, 1, 2]); expect(cut[1].mesh.position[0]).toBe(600);
  });
});
