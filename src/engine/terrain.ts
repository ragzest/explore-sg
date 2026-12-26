import type { Sections } from '../data/schema';

/** Cells per side of a block the pipeline may mark as flat. Keep in step with settle() in pipeline/terrain.py */
const BLOCK = 4;
/** Longest straight, in metres, that a road or track may run without checking the ground below it. */
export const FOLLOW = 45;

/** Ground height on a regular grid. Node (0, 0) is the north-west corner; x is east and y is north, in scene metres. */
export class Terrain {
  readonly x0: number; readonly y1: number; readonly step: number; readonly w: number; readonly h: number;
  readonly z: Float32Array;
  readonly max: number;
  private flat: ArrayLike<number>;
  private bw: number; private bh: number;

  constructor(s: Sections) {
    [this.x0, this.y1, this.step, this.w, this.h] = s.grid;
    this.z = new Float32Array(this.w * this.h);
    let max = 0;
    for (let r = 0, i = 0; r < this.h; r++) for (let c = 0, v = 0; c < this.w; c++, i++) { v += s.h_delta[i]; this.z[i] = v / 10; if (v > max) max = v; }
    this.max = max / 10;
    this.flat = s.flat;
    this.bw = Math.floor((this.w - 1) / BLOCK); this.bh = Math.floor((this.h - 1) / BLOCK);
  }

  /** Metres above sea level, bilinear, 0 outside the grid. */
  at(x: number, y: number) { return this.node((x - this.x0) / this.step, (this.y1 - y) / this.step); }
  private node(u: number, v: number) {
    if (!(u >= 0 && v >= 0 && u <= this.w - 1 && v <= this.h - 1)) return 0;
    const c = Math.min(Math.floor(u), this.w - 2), r = Math.min(Math.floor(v), this.h - 2), f = u - c, g = v - r, i = r * this.w + c, z = this.z;
    return (z[i] * (1 - f) + z[i + 1] * f) * (1 - g) + (z[i + this.w] * (1 - f) + z[i + this.w + 1] * f) * g;
  }
  private isFlat(bc: number, br: number) { return bc >= 0 && br >= 0 && bc < this.bw && br < this.bh && this.flat[br * this.bw + bc] === 1; }

  /**
   * Cuts a polygon, given as convex parts, along the grid so it can bend with the ground.
   * Emits convex pieces as flat x, y, height triples. Cells that end up fully covered come out as one piece.
   */
  drape(parts: Iterable<number[]>, emit: (piece: number[]) => void) {
    const open = new Map<number, { c: number; r: number; n: number; area: number; pieces: number[][] }>();
    const out = (p: number[]) => {
      const q: number[] = [];
      for (let i = 0; i < p.length; i += 2) q.push(this.x0 + p[i] * this.step, this.y1 - p[i + 1] * this.step, this.node(p[i], p[i + 1]));
      emit(q);
    };
    const add = (p: number[], c: number, r: number, n: number) => {
      if (c < 0 || r < 0 || (c + 1) * n > this.w - 1 || (r + 1) * n > this.h - 1) { out(p); return; }
      const key = (r * n * this.w + c * n) * 2 + (n > 1 ? 1 : 0);
      let k = open.get(key);
      if (!k) open.set(key, (k = { c, r, n, area: 0, pieces: [] }));
      k.area += Math.abs(area(p)); k.pieces.push(p);
    };
    for (const poly of parts) {
      const g: number[] = [];
      for (let i = 0; i < poly.length; i += 2) g.push((poly[i] - this.x0) / this.step, (this.y1 - poly[i + 1]) / this.step);
      cells(g, BLOCK, this.w - 1, this.h - 1, (p, bc, br) => {
        if (this.isFlat(bc, br)) add(p, bc, br, BLOCK); else cells(p, 1, this.w - 1, this.h - 1, (q, c, r) => add(q, c, r, 1));
      });
    }
    for (const { c, r, n, area: a, pieces } of open.values()) {
      // More than the whole cell means that the parts overlap, so they may well leave a corner free
      if (Math.abs(a - n * n) < n * n * 1e-6) out([c * n, (r + 1) * n, (c + 1) * n, (r + 1) * n, (c + 1) * n, r * n, c * n, r * n]);
      else pieces.forEach(out);
    }
  }

  /** The bare surface, used only for its depth: it hides whatever stands behind a hill. */
  surface() {
    const position: number[] = [], index: number[] = [], ids = new Int32Array(this.w * this.h).fill(-1);
    const id = (c: number, r: number) => {
      const i = r * this.w + c;
      if (ids[i] < 0) { ids[i] = position.length / 3; position.push(this.x0 + c * this.step, this.z[i], r * this.step - this.y1); }
      return ids[i];
    };
    const quad = (c: number, r: number, n: number) => {
      const z = this.z, i = r * this.w + c, j = i + n * this.w;
      if (!z[i] && !z[i + n] && !z[j] && !z[j + n]) return;
      const a = id(c, r), b = id(c + n, r), d = id(c, r + n), e = id(c + n, r + n);
      // Of the two ways to fold a cell that is not even, the lower one: whatever is laid over the ground then never dips below this
      if (z[i + n] + z[j] <= z[i] + z[j + n]) index.push(a, d, b, b, d, e); else index.push(a, d, e, a, e, b);
    };
    for (let r = 0; r < this.h - 1; r += BLOCK) for (let c = 0; c < this.w - 1; c += BLOCK) {
      if (this.isFlat(c / BLOCK, r / BLOCK)) { quad(c, r, BLOCK); continue; }
      for (let i = r; i < Math.min(r + BLOCK, this.h - 1); i++) for (let j = c; j < Math.min(c + BLOCK, this.w - 1); j++) quad(j, i, 1);
    }
    return { position: Float32Array.from(position), index: Uint32Array.from(index) };
  }

  /** Height, slope east and slope south at every node, ready to upload as an RGBA texture. */
  texels(half: (v: number) => number) {
    const { w, h, z, step } = this, out = new Uint16Array(w * h * 4);
    for (let r = 0, i = 0; r < h; r++) for (let c = 0; c < w; c++, i++) {
      const e = z[i + (c < w - 1 ? 1 : 0)], q = z[i - (c ? 1 : 0)], s = z[i + (r < h - 1 ? w : 0)], n = z[i - (r ? w : 0)];
      if (!(z[i] || e || q || s || n)) continue;
      out[i * 4] = half(z[i]); out[i * 4 + 1] = half((e - q) / (2 * step)); out[i * 4 + 2] = half((s - n) / (2 * step));
    }
    return out;
  }
}

function area(p: number[]) {
  let a = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1];
  return a / 2;
}
/** Splits a convex polygon at multiples of `n` on both axes. Whatever lies beyond the grid stays in one piece. */
function cells(p: number[], n: number, w: number, h: number, emit: (p: number[], c: number, r: number) => void) {
  strips(p, 0, n, w, (q, c) => strips(q, 1, n, h, (s, r) => emit(s, c, r)));
}
function strips(p: number[], axis: 0 | 1, n: number, end: number, emit: (p: number[], k: number) => void) {
  let lo = Infinity, hi = -Infinity;
  for (let i = axis; i < p.length; i += 2) { if (p[i] < lo) lo = p[i]; if (p[i] > hi) hi = p[i]; }
  const last = Math.ceil(end / n);
  let k = Math.max(-1, Math.min(last, Math.floor(lo / n + 1e-9))), rest = p;
  while (k < last && (k + 1) * n < hi - 1e-7) {
    const [a, b] = split(rest, axis, (k + 1) * n);
    if (a.length >= 6) emit(a, k);
    if (b.length < 6) return;
    rest = b; k++;
  }
  emit(rest, k);
}
function split(p: number[], axis: 0 | 1, at: number): [number[], number[]] {
  const a: number[] = [], b: number[] = [], m = p.length;
  for (let i = 0; i < m; i += 2) {
    const j = (i + 2) % m, d = p[i + axis] - at, e = p[j + axis] - at;
    if (d <= 0) a.push(p[i], p[i + 1]);
    if (d >= 0) b.push(p[i], p[i + 1]);
    if ((d < 0 && e > 0) || (d > 0 && e < 0)) {
      const t = d / (d - e), x = axis ? p[i] + (p[j] - p[i]) * t : at, y = axis ? at : p[i + 1] + (p[j + 1] - p[i + 1]) * t;
      a.push(x, y); b.push(x, y);
    }
  }
  return [a, b];
}
