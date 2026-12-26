import * as THREE from 'three';

/** Room in a batch: which stretch of its buffers, and how much fits. */
interface Slot { geometry: number; vertices: number; indices: number }
/** A mesh that now lives in a batch. `place` puts it in the city and `remove` frees its place for the next one. The mesh hears 'added' and 'removed', as it would in the scene. */
export interface Held { place(): void; show(on: boolean): void; remove(): void; readonly triangles: number }

/** Rounds up to a few sizes, so that a place that was freed fits what comes next. */
export const roomy = (n: number) => { if (n <= 256) return n ? 256 : 0; const p = 2 ** Math.floor(Math.log2(n)), q = p / 4; return Math.ceil(n / q) * q; };
/** The freed place that wastes the least, or -1. A place more than twice as big is kept for something bigger. */
export function fitting(free: readonly Slot[], vertices: number, indices: number) {
  let best = -1, waste = Infinity;
  free.forEach((s, i) => { if (s.vertices >= vertices && s.indices >= indices && s.vertices <= Math.max(512, vertices * 2) && s.vertices - vertices < waste) { best = i; waste = s.vertices - vertices; } });
  return best;
}

/** Everything that shares a material, drawn with one call. What is out of view is still skipped, piece by piece. */
class Batch {
  readonly mesh: THREE.BatchedMesh;
  private free: Slot[] = [];
  private at = new Map<number, THREE.Matrix4>();
  private vertices: number; private indices: number; private usedV = 0; private usedI = 0; private count = 64;
  private m4 = new THREE.Matrix4();

  constructor(like: THREE.Mesh, material: THREE.Material) {
    const g = like.geometry, v = g.getAttribute('position').count, i = g.index?.count ?? 0;
    this.vertices = Math.max(1 << 16, roomy(v) * 4); this.indices = i ? Math.max(1 << 17, roomy(i) * 4) : 0;
    const m = (this.mesh = new THREE.BatchedMesh(this.count, this.vertices, this.indices, material));
    m.sortObjects = false; m.frustumCulled = false; m.matrixAutoUpdate = false;
    m.renderOrder = like.renderOrder; m.castShadow = like.castShadow; m.receiveShadow = like.receiveShadow; m.customDepthMaterial = like.customDepthMaterial;
    this.add(like).remove(); // three.js makes a different shader for a batch that is still empty
  }
  /** Positions are kept from a point near the camera, because a graphics card rounds large numbers. */
  origin(x: number, z: number) {
    const p = this.mesh.position;
    if (p.x === x && p.z === z) return;
    p.set(x, 0, z); this.mesh.updateMatrix(); this.mesh.updateMatrixWorld(true);
    for (const [id, m] of this.at) this.place(id, m);
  }
  private place(id: number, world: THREE.Matrix4) {
    const m = this.m4.copy(world), p = this.mesh.position;
    m.elements[12] -= p.x; m.elements[14] -= p.z;
    this.mesh.setMatrixAt(id, m);
  }
  add(o: THREE.Mesh): Held {
    const g = o.geometry, nv = g.getAttribute('position').count, ni = g.index?.count ?? 0, k = fitting(this.free, nv, ni);
    let slot: Slot;
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (!o.frustumCulled) g.boundingSphere!.radius = 1e9;
    if (k >= 0) { slot = this.free.splice(k, 1)[0]; this.mesh.setGeometryAt(slot.geometry, g); }
    else {
      const v = roomy(nv), i = roomy(ni);
      if (this.usedV + v > this.vertices || this.usedI + i > this.indices) {
        this.vertices = Math.max(this.vertices * 1.5, this.usedV + v * 2); this.indices = ni ? Math.max(this.indices * 1.5, this.usedI + i * 2) : 0;
        this.mesh.setGeometrySize(this.vertices, this.indices);
      }
      slot = { geometry: this.mesh.addGeometry(g, v, i), vertices: v, indices: i };
      this.usedV += v; this.usedI += i;
    }
    if (this.mesh.instanceCount >= this.count) this.mesh.setInstanceCount((this.count *= 2));
    const id = this.mesh.addInstance(slot.geometry), world = o.matrixWorld.clone();
    this.at.set(id, world); this.place(id, world);
    let gone = false, placed = false;
    return {
      triangles: (ni || nv) / 3,
      place: () => { placed = true; o.dispatchEvent({ type: 'added' }); },
      show: (on) => { if (!gone) this.mesh.setVisibleAt(id, on); },
      remove: () => { if (gone) return; gone = true; this.mesh.deleteInstance(id); this.at.delete(id); this.free.push(slot); if (placed) o.dispatchEvent({ type: 'removed' }); },
    };
  }
}

/** Marks a material whose meshes may go into a batch. */
export const batched = <T extends THREE.Material>(m: T): T => { m.userData.batch = true; return m; };

/**
 * Puts meshes that stay as they are into batches. A material takes part with `userData.batch = true`, and its shader must come
 * from patch(). A mesh that moves, or that its part switches on and off, stays out with `userData.batch = false`.
 */
export class Batches {
  readonly root = new THREE.Group();
  private all = new Map<string, { batch: Batch; ready: Promise<void> }>();
  private x = 0; private z = 0;

  constructor(private ready: (o: THREE.Object3D) => Promise<void>) { this.root.name = 'batches'; }
  /** Call with the camera's position. */
  follow(x: number, z: number) {
    if (Math.abs(x - this.x) < 3000 && Math.abs(z - this.z) < 3000) return;
    this.x = Math.round(x / 1000) * 1000; this.z = Math.round(z / 1000) * 1000;
    for (const { batch } of this.all.values()) batch.origin(this.x, this.z);
  }
  static takes(o: THREE.Object3D): o is THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
    return o.type === 'Mesh' && o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && !(o instanceof THREE.BatchedMesh) && !Array.isArray(o.material) && o.material.userData.batch === true && o.userData.batch !== false && o.visible && !o.children.length && o.geometry.getAttribute('position').count > 0;
  }
  /** Nothing is left to draw after take(). */
  static empty(o: THREE.Object3D) { return o.userData.batched === true || (o.type === 'Group' && !o.children.length); }
  /** Moves every mesh of `o` that can be batched out of it. They stay hidden until `show(true)`. */
  async take(o: THREE.Object3D): Promise<Held[]> {
    const list: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = [];
    o.updateMatrixWorld(true);
    o.traverse((c) => { if (Batches.takes(c)) list.push(c); });
    const into = list.map((c) => {
      const g = c.geometry, layout = Object.entries(g.attributes).map(([k, a]) => `${k}${a.itemSize}${a.normalized}${a.array.constructor.name}`).join();
      const key = [c.material.uuid, c.renderOrder, c.castShadow, c.receiveShadow, c.customDepthMaterial?.uuid, !!g.index, layout].join('|');
      let b = this.all.get(key);
      if (!b) {
        const batch = new Batch(c, c.material);
        batch.origin(this.x, this.z);
        this.all.set(key, (b = { batch, ready: this.ready(batch.mesh).then(() => { this.root.add(batch.mesh); }) }));
      }
      return b;
    });
    await Promise.all(into.map((b) => b.ready));
    return list.map((c, i) => {
      const held = into[i].batch.add(c);
      held.show(false);
      c.removeFromParent();
      c.userData.batched = true;
      if (c.userData.own) c.geometry.dispose();
      return held;
    });
  }
}
