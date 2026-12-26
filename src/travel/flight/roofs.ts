import * as THREE from 'three';

/** Metres between two samples. */
export const CELL = 10;
/** Triangles between two looks at the clock. */
const BITE = 1500;

interface Job { g: THREE.BufferGeometry; m: THREE.Matrix4; at: number }

/**
 * The highest point of everything built, on a grid. Shapes wait in a queue and are drawn into it a little in every frame, so that
 * a whole district may arrive at once without a pause. Squares that were flown over are kept: each takes 45 KB.
 */
export class Roofs {
  /** Tenths of a metre above the sea, by square of the map. */
  private grids = new Map<string, Uint16Array>(); private jobs: Job[] = []; private open = new Set<string>();
  readonly n: number;
  constructor(readonly size: number) { this.n = Math.ceil(size / CELL); }
  get count() { return this.open.size; }
  get waiting() { return this.jobs.length; }
  has(tx: number, ty: number) { return this.open.has(`${tx}_${ty}`); }
  /** Notes that a square was seen to. */
  mark(tx: number, ty: number) { this.open.add(`${tx}_${ty}`); }

  /** Adds the triangles of a shape. `place` puts its points into the scene, where y is up and z runs south. */
  add(g: THREE.BufferGeometry, place: THREE.Matrix4) { if (g.getAttribute('position')) this.jobs.push({ g, m: place, at: 0 }); }
  /** Goes on with the queue for so many milliseconds. */
  work(ms = Infinity) {
    const end = performance.now() + ms;
    while (this.jobs.length) { if (this.bite(this.jobs[0])) this.jobs.shift(); if (performance.now() > end) return; }
  }

  private grid?: Uint16Array; private gx = NaN; private gy = NaN;
  /** Raises one sample, given in cells from the origin, x east and y north. */
  private put(i: number, j: number, h: number) {
    const n = this.n, tx = Math.floor(i / n), ty = Math.floor(j / n);
    if (tx !== this.gx || ty !== this.gy) { const k = `${tx}_${ty}`; let g = this.grids.get(k); if (!g) this.grids.set(k, (g = new Uint16Array(n * n))); this.grid = g; this.gx = tx; this.gy = ty; }
    const at = (j - ty * n) * n + i - tx * n, v = Math.ceil(h * 10);
    if (this.grid![at] < v) this.grid![at] = v;
  }
  private bite(o: Job) {
    const p = o.g.getAttribute('position'), ix = o.g.index, e = o.m.elements, count = ix ? ix.count : p.count, stop = Math.min(count, o.at + BITE * 3), X = [0, 0, 0], Y = [0, 0, 0], H = [0, 0, 0];
    for (let k = o.at; k < stop; k += 3) {
      for (let q = 0; q < 3; q++) {
        const v = ix ? ix.getX(k + q) : k + q, x = p.getX(v), y = p.getY(v), z = p.getZ(v);
        X[q] = (e[0] * x + e[4] * y + e[8] * z + e[12]) / CELL; H[q] = e[1] * x + e[5] * y + e[9] * z + e[13]; Y[q] = -(e[2] * x + e[6] * y + e[10] * z + e[14]) / CELL;
      }
      const h = Math.max(H[0], H[1], H[2]);
      if (!(h > 0)) continue;
      // Small things fall between the samples, so every corner counts where it is
      for (let q = 0; q < 3; q++) if (H[q] > 0) this.put(Math.floor(X[q]), Math.floor(Y[q]), H[q]);
      // And so does every step along a beam, which may be long and thinner than a sample
      for (let q = 0; q < 3; q++) {
        const w = (q + 1) % 3, l = Math.min(400, Math.ceil(Math.max(Math.abs(X[w] - X[q]), Math.abs(Y[w] - Y[q]))));
        for (let t = 1; t < l; t++) { const f = t / l, z = H[q] + (H[w] - H[q]) * f; if (z > 0) this.put(Math.floor(X[q] + (X[w] - X[q]) * f), Math.floor(Y[q] + (Y[w] - Y[q]) * f), z); }
      }
      const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
      if (Math.abs(area) < 0.02) continue; // a wall
      const i0 = Math.floor(Math.min(X[0], X[1], X[2])), i1 = Math.floor(Math.max(X[0], X[1], X[2])), j0 = Math.floor(Math.min(Y[0], Y[1], Y[2])), j1 = Math.floor(Math.max(Y[0], Y[1], Y[2]));
      if ((i1 - i0) * (j1 - j0) > 40000) continue; // no roof is 2 km wide
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = i + 0.5, y = j + 0.5, u = ((X[1] - x) * (Y[2] - y) - (X[2] - x) * (Y[1] - y)) / area, v = ((X[2] - x) * (Y[0] - y) - (X[0] - x) * (Y[2] - y)) / area;
        if (u >= -0.02 && v >= -0.02 && u + v <= 1.02) this.put(i, j, h);
      }
    }
    o.at = stop;
    return stop >= count;
  }
  /** The highest roof within `reach` metres, above the sea, or 0. */
  top(x: number, y: number, reach: number) {
    let h = 0;
    const n = this.n, cx = x / CELL, cy = y / CELL, r = reach / CELL;
    for (let i = Math.floor(cx - r); i <= Math.floor(cx + r); i++) for (let j = Math.floor(cy - r); j <= Math.floor(cy + r); j++) {
      const tx = Math.floor(i / n), ty = Math.floor(j / n), g = this.grids.get(`${tx}_${ty}`);
      if (g) h = Math.max(h, g[(j - ty * n) * n + i - tx * n]);
    }
    return h / 10;
  }
}
