import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Landmark } from '../data/schema';
import { bayfront } from '../engine/bayfront';
import { civic } from '../engine/civic';
import { cloudforest, esplanade, flowerdome, stadium } from '../engine/domes';
import { flyer } from '../engine/flyer';
import { fullerton } from '../engine/fullerton';
import { showing, supertrees } from '../engine/gardens';
import { artscience, jewel } from '../engine/icons';
import { merlion } from '../engine/merlion';
import { sands } from '../engine/sands';
import { shoppes } from '../engine/shoppes';
import { skyline } from '../engine/skyline';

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
  it.each([['flyer', flyer], ['artscience', artscience], ['jewel', jewel], ['mbs', shoppes], ['mbs', bayfront], ['fullerton', fullerton], ['flowerdome', flowerdome], ['cloudforest', cloudforest], ['esplanade', esplanade], ['stadium', stadium]] as const)('%s fits the budget', (id, build) => {
    const l = list.find((q) => q.id === id)!, { triangles } = measure((g) => build(l, g));
    expect(triangles).toBeGreaterThan(1000); expect(triangles).toBeLessThan(20000);
  });
  it('the Supertrees are as tall as mapped, and share one budget for all eighteen', () => {
    const l = list.find((q) => q.id === 'supertrees')!, { triangles, box } = measure((g) => supertrees(l, g, () => 0));
    expect(triangles).toBeGreaterThan(1000); expect(triangles).toBeLessThan(100000);
    expect(box.max.x + l.x).toBeGreaterThan(3631); expect(l.y - box.min.z).toBeGreaterThan(-8352); // as far as the Golden and the Silver Garden
    expect(box.max.y).toBeGreaterThan(49); expect(box.max.y).toBeLessThan(52);
  });
  it('the light show comes on and goes off by itself, without a jump', () => {
    const steps = Array.from({ length: 2400 }, (_, i) => showing(i / 10));
    expect(Math.min(...steps)).toBe(0); expect(Math.max(...steps)).toBe(1);
    steps.slice(1).forEach((v, i) => expect(Math.abs(v - steps[i])).toBeLessThan(0.03));
  });
  it('the lights of the skyline sit on the towers and fit the budget', () => {
    const { triangles, box } = measure((g) => g.add(skyline(() => 3)));
    expect(triangles).toBeGreaterThan(1000); expect(triangles).toBeLessThan(20000);
    expect(box.max.y).toBeGreaterThan(280); expect(box.max.y).toBeLessThan(296); expect(box.min.y).toBeGreaterThan(-3);
  });
  it('the ArtScience Museum is highest in the north, 60 m, and low towards the bay', () => {
    const l = list.find((q) => q.id === 'artscience')!, g = new THREE.Group();
    artscience(l, g);
    const p = (g.children[0] as THREE.Mesh).geometry.attributes.position, box = new THREE.Box3().setFromObject(g.children[0]), mid = box.getCenter(new THREE.Vector3());
    let north = 0, west = 0;
    for (let i = 0; i < p.count; i++) { if (p.getZ(i) < mid.z - 25) north = Math.max(north, p.getY(i)); if (p.getX(i) < mid.x - 25) west = Math.max(west, p.getY(i)); }
    expect(north).toBeGreaterThan(57); expect(north).toBeLessThan(62);
    expect(west).toBeLessThan(36);
  });
  it('the Flyer turns where it is mapped, 165 m to the top', () => {
    const l = list.find((q) => q.id === 'flyer')!, g = new THREE.Group();
    flyer(l, g); g.updateMatrixWorld(true);
    const all = new THREE.Box3().setFromObject(g), ring = l.shapes[0].ring, x = ring.filter((_, i) => i % 2 === 0);
    expect(all.max.y).toBeGreaterThan(163); expect(all.max.y).toBeLessThan(167);
    expect(Math.abs(all.max.x + l.x - Math.max(...x))).toBeLessThan(12);
  });
  it('memorials and river bridges are as tall as published, and within the budget', () => {
    const top: Record<string, number> = {};
    for (const { id, group } of civic()) {
      const { triangles, box } = measure((g) => g.add(group));
      expect(triangles).toBeGreaterThan(200); expect(triangles).toBeLessThan(20000);
      top[id] = box.max.y;
    }
    expect(Object.keys(top).sort()).toEqual(['alexandra', 'anderson', 'canopies', 'cavenagh', 'cenotaph', 'chijmes', 'civilian', 'elgin', 'hawpar', 'hive', 'keppel', 'longhall', 'pagoda', 'quay', 'rainbow', 'shepherd', 'stoneboat', 'terraces', 'thianhock', 'waves']);
    expect(top.chijmes).toBeGreaterThan(34); expect(top.chijmes).toBeLessThan(38);
    expect(top.civilian).toBeCloseTo(68, 0); expect(top.keppel).toBeGreaterThan(160); expect(top.keppel).toBeLessThan(175); expect(top.cenotaph).toBeGreaterThan(17.5); expect(top.cenotaph).toBeLessThan(18.8);
  });
});
