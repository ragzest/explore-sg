import * as THREE from 'three';

/** Copies that arrived together, such as the lamp posts of one tile. Matrices are in scene coordinates. */
export interface Group { matrices: Float32Array; more?: Float32Array }
export interface Look {
  near: THREE.BufferGeometry;
  /** A plain version from `apart` metres on, without a shadow. */
  far?: THREE.BufferGeometry; apart?: number;
  material: THREE.Material; reach: number; order?: number; shadow?: boolean; night?: boolean;
  /** One more list of numbers for each copy: its name in the shader and how many. */
  more?: [name: string, size: number];
}
const STEP = 30;

/** Many copies of one model across all tiles, in one draw call, or two with a plain version for far away. */
export class Crowd {
  readonly root = new THREE.Group();
  private groups = new Set<Group>();
  private meshes: THREE.InstancedMesh[] = [];
  private x = Infinity; private y = 0; private z = Infinity; private stale = true;

  constructor(private look: Look) {}
  add(g: Group) { this.groups.add(g); this.stale = true; return () => { this.groups.delete(g); this.stale = true; }; }
  get size() { let n = 0; for (const m of this.meshes) n += m.count; return n; }

  /** Sorts the copies into near, far and out of reach, whenever the camera has moved a little. */
  follow(eye: THREE.Vector3, night: boolean) {
    this.root.visible = !this.look.night || night;
    if (!this.root.visible || (!this.stale && Math.hypot(eye.x - this.x, eye.y - this.y, eye.z - this.z) < STEP)) return;
    this.stale = false; this.x = eye.x; this.y = eye.y; this.z = eye.z;
    const { near, far, apart = 0, reach, more } = this.look, last = reach + STEP, split = far ? apart + STEP : Infinity, picked: [Group, number][][] = [[], []];
    for (const g of this.groups) for (let i = 0; i < g.matrices.length / 16; i++) {
      const d = Math.hypot(g.matrices[i * 16 + 12] - eye.x, g.matrices[i * 16 + 14] - eye.z, eye.y);
      if (d < last) picked[d < split ? 0 : 1].push([g, i]);
    }
    // Positions count from here, because a graphics card rounds large numbers
    const ox = Math.round(eye.x / 500) * 500, oz = Math.round(eye.z / 500) * 500;
    this.root.position.set(ox, 0, oz);
    picked.forEach((list, k) => {
      let m = this.meshes[k];
      if (!list.length) { if (m) { m.count = 0; m.visible = false; } return; }
      if (!m || m.instanceMatrix.count < list.length) { if (m) this.drop(m); m = this.meshes[k] = this.make(k ? far! : near, Math.ceil(list.length * 1.4), !!this.look.shadow && !k); }
      const at = m.instanceMatrix.array as Float32Array, extra = more && (m.geometry.getAttribute(more[0]) as THREE.InstancedBufferAttribute);
      list.forEach(([g, i], j) => {
        at.set(g.matrices.subarray(i * 16, i * 16 + 16), j * 16); at[j * 16 + 12] -= ox; at[j * 16 + 14] -= oz;
        if (extra) (extra.array as Float32Array).set(g.more!.subarray(i * more![1], (i + 1) * more![1]), j * more![1]);
      });
      m.count = list.length; m.visible = true;
      for (const a of extra ? [m.instanceMatrix, extra] : [m.instanceMatrix]) { a.clearUpdateRanges(); a.addUpdateRange(0, list.length * a.itemSize); a.needsUpdate = true; }
    });
  }
  private make(model: THREE.BufferGeometry, most: number, shadow: boolean) {
    let g = model;
    if (this.look.more) {
      // The same corners, with a list of its own
      g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(model.attributes)) g.setAttribute(k, a);
      g.setIndex(model.index);
      g.setAttribute(this.look.more[0], new THREE.InstancedBufferAttribute(new Float32Array(most * this.look.more[1]), this.look.more[1]));
    }
    const m = new THREE.InstancedMesh(g, this.look.material, most);
    m.renderOrder = this.look.order ?? 0; m.castShadow = shadow; m.receiveShadow = false; m.frustumCulled = false;
    this.root.add(m);
    return m;
  }
  private drop(m: THREE.InstancedMesh) { this.root.remove(m); m.dispose(); }
}
