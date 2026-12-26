import * as THREE from 'three';

/** Metres between two samples, and samples along the side of a tile. */
export const CELL = 10;

/** The highest point of everything built, on a grid: one square per tile of the map. */
export class Roofs {
  private grids = new Map<string, Float32Array>();
  readonly n: number;
  constructor(readonly size: number) { this.n = Math.ceil(size / CELL); }
  get count() { return this.grids.size; }
  has(tx: number, ty: number) { return this.grids.has(`${tx}_${ty}`); }
  /** Drops the tiles that are far off. */
  keep(tx: number, ty: number, reach: number) { for (const k of this.grids.keys()) { const [x, y] = k.split('_').map(Number); if (Math.abs(x - tx) > reach || Math.abs(y - ty) > reach) this.grids.delete(k); } }
  open(tx: number, ty: number) { this.grids.set(`${tx}_${ty}`, new Float32Array(this.n * this.n)); }

  /** Adds the triangles of a shape. `place` puts its points into the scene, where y is up and z runs south. */
  add(tx: number, ty: number, g: THREE.BufferGeometry, place: THREE.Matrix4) {
    const grid = this.grids.get(`${tx}_${ty}`);
    if (!grid) return;
    const p = g.getAttribute('position'), ix = g.index, n = this.n, x0 = tx * this.size, y1 = (ty + 1) * this.size, e = place.elements, count = ix ? ix.count : p.count;
    const at = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      at[i * 3] = (e[0] * x + e[4] * y + e[8] * z + e[12] - x0) / CELL; at[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; at[i * 3 + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14] + y1) / CELL;
    }
    const put = (i: number, j: number, h: number) => { if (i >= 0 && j >= 0 && i < n && j < n && grid[j * n + i] < h) grid[j * n + i] = h; };
    for (let k = 0; k < count; k += 3) {
      const a = (ix ? ix.getX(k) : k) * 3, b = (ix ? ix.getX(k + 1) : k + 1) * 3, c = (ix ? ix.getX(k + 2) : k + 2) * 3;
      const ax = at[a], az = at[a + 2], bx = at[b], bz = at[b + 2], cx = at[c], cz = at[c + 2], h = Math.max(at[a + 1], at[b + 1], at[c + 1]);
      // Small things fall between the samples, so every corner counts where it is
      put(Math.floor(ax), Math.floor(az), at[a + 1]); put(Math.floor(bx), Math.floor(bz), at[b + 1]); put(Math.floor(cx), Math.floor(cz), at[c + 1]);
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 0.02) continue; // a wall
      const i1 = Math.min(n - 1, Math.floor(Math.max(ax, bx, cx))), j1 = Math.min(n - 1, Math.floor(Math.max(az, bz, cz)));
      for (let j = Math.max(0, Math.floor(Math.min(az, bz, cz))); j <= j1; j++) for (let i = Math.max(0, Math.floor(Math.min(ax, bx, cx))); i <= i1; i++) {
        const x = i + 0.5, z = j + 0.5, u = ((bx - x) * (cz - z) - (cx - x) * (bz - z)) / area, v = ((cx - x) * (az - z) - (ax - x) * (cz - z)) / area;
        if (u >= -0.02 && v >= -0.02 && u + v <= 1.02 && grid[j * n + i] < h) grid[j * n + i] = h;
      }
    }
  }
  /** The highest roof within `reach` metres, above the sea, or 0. */
  top(x: number, y: number, reach: number) {
    let h = 0;
    const cx = x / CELL, cy = y / CELL, r = reach / CELL;
    for (let i = Math.floor(cx - r); i <= Math.floor(cx + r); i++) for (let j = Math.floor(cy - r); j <= Math.floor(cy + r); j++) {
      const tx = Math.floor((i * CELL) / this.size), ty = Math.floor((j * CELL) / this.size), g = this.grids.get(`${tx}_${ty}`);
      if (g) h = Math.max(h, g[(this.n - 1 - (j - ty * this.n)) * this.n + i - tx * this.n]);
    }
    return h;
  }
}
