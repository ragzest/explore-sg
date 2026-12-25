import * as THREE from 'three';

interface Solids { position: Float32Array; index: Uint32Array; start: Uint32Array | number[]; aInfo: ArrayLike<number> }

/** Smallest and largest x and z of every building in a tile, so a short ray only looks at the few it can meet. */
export function bounds({ position: p, index, start }: Solids) {
  const n = start.length - 1, out = new Float32Array(n * 4);
  for (let b = 0; b < n; b++) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = start[b]; k < start[b + 1]; k++) { const v = index[k] * 3, x = p[v], z = p[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    out.set([x0, x1, z0, z1], b * 4);
  }
  return out;
}

const own = new THREE.Ray(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3();

/** Distance along a ray to the nearest wall or roof of a tile, up to `far`. `show` says which kinds of building are switched on. */
export function hitWall(ray: THREE.Ray, far: number, mesh: THREE.Object3D, s: Solids, box: Float32Array, show: ArrayLike<number>) {
  const up = mesh.scale.y || 1, p = s.position;
  own.origin.copy(ray.origin).sub(mesh.position);
  const { x, z } = own.origin, ex = x + ray.direction.x * far, ez = z + ray.direction.z * far;
  const x0 = Math.min(x, ex), x1 = Math.max(x, ex), z0 = Math.min(z, ez), z1 = Math.max(z, ez);
  own.direction.copy(ray.direction);
  let best = Infinity;
  for (let i = 0; i < box.length; i += 4) {
    if (box[i] > x1 || box[i + 1] < x0 || box[i + 2] > z1 || box[i + 3] < z0) continue;
    const from = s.start[i / 4], to = s.start[i / 4 + 1];
    if (to <= from || show[s.aInfo[s.index[from] * 4]] <= 0.5) continue;
    for (let k = from; k < to; k += 3) {
      a.fromArray(p, s.index[k] * 3); b.fromArray(p, s.index[k + 1] * 3); c.fromArray(p, s.index[k + 2] * 3);
      a.y *= up; b.y *= up; c.y *= up;
      if (own.intersectTriangle(a, b, c, true, hit)) best = Math.min(best, hit.distanceTo(own.origin));
    }
  }
  return best <= far ? best : Infinity;
}
