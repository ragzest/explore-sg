import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Landmark } from '../data/schema';
import { merlion } from '../engine/merlion';
import { sands } from '../engine/sands';

const list: Landmark[] = JSON.parse(readFileSync('public/data/index.json', 'utf8')).landmarks;
function measure(build: (g: THREE.Group) => unknown) {
  const g = new THREE.Group(); let triangles = 0, first: THREE.Mesh | undefined;
  build(g);
  g.traverse((o) => { if (o instanceof THREE.Mesh) { first ??= o; const q = o.geometry as THREE.BufferGeometry; triangles += (q.index?.count ?? q.attributes.position.count) / 3 * (o instanceof THREE.InstancedMesh ? o.count : 1); expect(q.attributes.position.array.every(Number.isFinite)).toBe(true); } });
  return { triangles, box: new THREE.Box3().setFromObject(first!) };
}
describe('close-up landmarks', () => {
  it('Marina Bay Sands stays inside its mapped outlines and the budget', () => {
    const l = list.find((q) => q.id === 'mbs')!, { triangles, box } = measure((g) => sands(l, g));
    const x = l.shapes.flatMap((s) => s.ring.filter((_, i) => i % 2 === 0)), y = l.shapes.flatMap((s) => s.ring.filter((_, i) => i % 2 === 1));
    expect(triangles).toBeLessThan(20000);
    expect(box.max.y).toBeGreaterThan(204); expect(box.max.y).toBeLessThan(210);
    expect(box.min.x + l.x).toBeGreaterThan(Math.min(...x) - 3); expect(box.max.x + l.x).toBeLessThan(Math.max(...x) + 3);
    expect(-box.max.z + l.y).toBeGreaterThan(Math.min(...y) - 3); expect(-box.min.z + l.y).toBeLessThan(Math.max(...y) + 3);
  });
  it('the Merlion is 8.6 m tall, plinth aside', () => {
    const { triangles, box } = measure(merlion);
    expect(triangles).toBeLessThan(20000);
    expect(box.max.y).toBeGreaterThan(8.4); expect(box.max.y).toBeLessThan(8.8);
  });
});
