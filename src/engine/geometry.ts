import earcut from 'earcut';
import { AREA, AREA_ORDER, type Sections } from '../data/schema';
import type { Terrain } from './terrain';

export interface Mesh {
  position: Float32Array;
  index: Uint32Array;
  [attr: string]: Float32Array | Uint32Array | Int8Array | Uint8Array;
}

/** Growable typed array, to avoid millions of boxed numbers. */
export class Buf<T extends Float32Array | Uint32Array | Int8Array | Uint8Array> {
  n = 0;
  constructor(public a: T) {}
  push(...v: number[]) {
    if (this.n + v.length > this.a.length) {
      const b = new (this.a.constructor as new (n: number) => T)(this.a.length * 2 + v.length);
      b.set(this.a as never);
      this.a = b;
    }
    for (let i = 0; i < v.length; i++) this.a[this.n++] = v[i];
  }
  done() { return this.a.slice(0, this.n) as T; }
}

/** Walks the packed rings of polygon `i` in order. */
export function* polygons(s: Sections, p: string, scale: number) {
  const xy = s[`${p}_xy`], counts = s[`${p}_n`], rings = s[`${p}_rings`];
  let c = 0, r = 0;
  for (let i = 0; i < rings.length; i++) {
    const flat: number[] = [], holes: number[] = [], ends: number[] = [];
    for (let k = 0; k < rings[i]; k++) {
      if (k) holes.push(flat.length / 2);
      const n = counts[r++];
      for (let j = 0; j < n * 2; j++) flat.push(xy[c++] * scale);
      ends.push(flat.length / 2);
    }
    yield { i, flat, holes, ends };
  }
}

/** Longest edge direction, used to line up roofs and rooftop details. */
export function longestEdge(flat: number[], n: number) {
  let best = 0, angle = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, dx = flat[j * 2] - flat[i * 2], dy = flat[j * 2 + 1] - flat[i * 2 + 1], d = dx * dx + dy * dy;
    if (d > best) { best = d; angle = Math.atan2(dy, dx); }
  }
  return { length: Math.sqrt(best), angle };
}

export function pointInRing(flat: number[], n: number, x: number, y: number) {
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = flat[i * 2], yi = flat[i * 2 + 1], xj = flat[j * 2], yj = flat[j * 2 + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Ground height at a point, in the same local coordinates as the footprints. */
export type Lay = (x: number, y: number) => number;

/** Ground polygons in painter's order, bent over the terrain when there is one. (ox, oy) is the local origin. */
export function ground(s: Sections, scale: number, terrain?: Terrain, ox = 0, oy = 0): Mesh {
  const P = new Buf(new Float32Array(3 << 12)), K = new Buf(new Uint8Array(1 << 12)), byKind = new Map<number, Buf<Uint32Array>>();
  let v = 0;
  for (const { i, flat, holes } of polygons(s, 'a', scale)) {
    const kind = s.a_kind[i];
    let X = byKind.get(kind);
    if (!X) byKind.set(kind, (X = new Buf(new Uint32Array(1 << 10))));
    const tri = earcut(flat, holes);
    if (terrain && kind !== AREA.FAR) {
      const parts: number[][] = [];
      for (let t = 0; t < tri.length; t += 3) {
        let [p, q, r] = [tri[t] * 2, tri[t + 1] * 2, tri[t + 2] * 2];
        const area = (flat[q] - flat[p]) * (flat[r + 1] - flat[p + 1]) - (flat[r] - flat[p]) * (flat[q + 1] - flat[p + 1]);
        if (!area) continue;
        if (area < 0) [q, r] = [r, q];
        parts.push([flat[p] + ox, flat[p + 1] + oy, flat[q] + ox, flat[q + 1] + oy, flat[r] + ox, flat[r + 1] + oy]);
      }
      terrain.drape(parts, (c) => {
        for (let j = 0; j < c.length; j += 3) { P.push(c[j] - ox, c[j + 2], oy - c[j + 1]); K.push(kind); if (j > 3) X!.push(v, v + j / 3 - 1, v + j / 3); }
        v += c.length / 3;
      });
      continue;
    }
    for (let j = 0; j < flat.length; j += 2) { P.push(flat[j], 0, -flat[j + 1]); K.push(kind); }
    for (let t = 0; t < tri.length; t += 3) {
      const [p, q, r] = [tri[t], tri[t + 1], tri[t + 2]];
      const area = (flat[q * 2] - flat[p * 2]) * (flat[r * 2 + 1] - flat[p * 2 + 1]) - (flat[r * 2] - flat[p * 2]) * (flat[q * 2 + 1] - flat[p * 2 + 1]);
      if (area > 0) X.push(v + p, v + q, v + r); else X.push(v + p, v + r, v + q);
    }
    v += flat.length / 2;
  }
  const parts = AREA_ORDER.flatMap((k) => (byKind.has(k) ? [byKind.get(k)!.done()] : []));
  const index = new Uint32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { index.set(p, o); o += p.length; }
  return { position: P.done(), aKind: K.done(), index };
}

export interface Chunk { index: Uint32Array; centre: [number, number, number]; radius: number }
/** Sorts triangles into squares, keeping their order, so the parts out of view can be skipped. */
export function chunks(m: { position: Float32Array; index: Uint32Array }, size: number): Chunk[] {
  const { position: P, index } = m, all = new Map<string, { X: Buf<Uint32Array>; lo: number[]; hi: number[] }>();
  for (let t = 0; t < index.length; t += 3) {
    // By the middle, not a corner: a corner on the border of a square would send water to one square and the land under it
    // to the next, and land that is drawn later covers the water
    const mid = (d: number) => Math.floor((P[index[t] * 3 + d] + P[index[t + 1] * 3 + d] + P[index[t + 2] * 3 + d]) / 3 / size), key = `${mid(0)},${mid(2)}`;
    let c = all.get(key);
    if (!c) all.set(key, (c = { X: new Buf(new Uint32Array(1 << 10)), lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }));
    for (let k = 0; k < 3; k++) {
      c.X.push(index[t + k]);
      for (let d = 0; d < 3; d++) { const v = P[index[t + k] * 3 + d]; if (v < c.lo[d]) c.lo[d] = v; if (v > c.hi[d]) c.hi[d] = v; }
    }
  }
  return [...all.values()].map(({ X, lo, hi }) => ({
    index: X.done(), centre: [(lo[0] + hi[0]) / 2, 0, (lo[2] + hi[2]) / 2],
    radius: Math.hypot((hi[0] - lo[0]) / 2, (hi[2] - lo[2]) / 2, hi[1]),
  }));
}

/** The same squares, each with corners of its own, for a batch. */
export interface Piece { mesh: Mesh; centre: [number, number, number]; radius: number }
export function pieces(m: Mesh, size: number): Piece[] {
  if (!m.index.length) return [];
  const all = Object.entries(m).filter(([k]) => k !== 'index') as [string, Float32Array][], corners = m.position.length / 3, now = new Int32Array(corners).fill(-1);
  return chunks(m, size).map(({ index, centre, radius }) => {
    const used: number[] = [], at = index.map((v) => { if (now[v] < 0) { now[v] = used.length; used.push(v); } return now[v]; });
    const mesh = { index: at } as Mesh;
    for (const [k, a] of all) {
      const n = a.length / corners, out = new (a.constructor as Float32ArrayConstructor)(used.length * n);
      used.forEach((v, i) => { for (let j = 0; j < n; j++) out[i * n + j] = a[v * n + j]; });
      (mesh as unknown as Record<string, unknown>)[k] = out;
    }
    for (const v of used) now[v] = -1;
    return { mesh, centre, radius };
  });
}

export interface Line { xy: ArrayLike<number>; cls: number; half: number; y?: number; closed?: boolean }

/** Adds points along long straights, so a ribbon can follow the ground. */
export function dense(xy: ArrayLike<number>, step: number): ArrayLike<number> {
  const out = [xy[0], xy[1]];
  for (let i = 2; i < xy.length; i += 2) {
    const x = xy[i - 2], y = xy[i - 1], dx = xy[i] - x, dy = xy[i + 1] - y, n = Math.ceil(Math.hypot(dx, dy) / step);
    for (let k = 1; k < n; k++) out.push(x + (dx * k) / n, y + (dy * k) / n);
    out.push(xy[i], xy[i + 1]);
  }
  return out;
}

/** Ribbons whose width is finished in the shader, so far roads never drop below a pixel or so. */
export function ribbons(lines: Line[], step = Infinity): Mesh {
  const P = new Buf(new Float32Array(3 << 12)), O = new Buf(new Float32Array(2 << 12)), R = new Buf(new Float32Array(4 << 12)), X = new Buf(new Uint32Array(6 << 12));
  let v = 0;
  for (const { xy: raw, cls, half, y = 0, closed } of lines) {
    const xy = step < Infinity ? dense(raw, step) : raw;
    const n = xy.length / 2;
    let u = 0;
    for (let i = 0; i < n; i++) {
      const x = xy[i * 2], z = -xy[i * 2 + 1];
      const p = i ? i - 1 : closed ? n - 2 : -1, q = i < n - 1 ? i + 1 : closed ? 1 : -1;
      let ax = 0, az = 0, bx = 0, bz = 0;
      if (p >= 0) { ax = x - xy[p * 2]; az = z + xy[p * 2 + 1]; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l; if (i) u += l; }
      if (q >= 0) { bx = xy[q * 2] - x; bz = -xy[q * 2 + 1] - z; const l = Math.hypot(bx, bz) || 1; bx /= l; bz /= l; }
      if (p < 0) { ax = bx; az = bz; }
      if (q < 0) { bx = ax; bz = az; }
      let mx = -(az + bz), mz = ax + bx;
      const l = Math.hypot(mx, mz) || 1;
      mx /= l; mz /= l;
      const k = 1 / Math.max(0.5, mx * -az + mz * ax);
      // Square caps close the gaps where separate road segments meet
      const c = closed ? 0 : p < 0 ? -0.4 : q < 0 ? 0.4 : 0;
      const ex = x + ax * half * c, ez = z + az * half * c;
      P.push(ex, y, ez, ex, y, ez);
      O.push(mx * k, mz * k, -mx * k, -mz * k);
      R.push(cls, half, u, 1, cls, half, u, -1);
      if (i) X.push(v - 2, v, v - 1, v - 1, v, v + 1);
      v += 2;
    }
  }
  return { position: P.done(), aOff: O.done(), aRoad: R.done(), index: X.done() };
}

export function packedLines(s: Sections, p: string, scale: number, read: (i: number) => { cls: number; half: number; y?: number }): Line[] {
  const xy = s[`${p}_xy`], counts = s[`${p}_n`], out: Line[] = [];
  let c = 0;
  for (let i = 0; i < counts.length; i++) {
    const pts = new Float32Array(counts[i] * 2);
    for (let j = 0; j < pts.length; j++) pts[j] = xy[c++] * scale;
    out.push({ xy: pts, ...read(i) });
  }
  return out;
}

/**
 * Puts the largest buildings first, so that from far away the first part of the triangles is enough: the rest is smaller than a pixel
 * or two. `sizes` is the width or height of each in metres, whichever is more, largest first, and `ends` where its triangles end.
 */
export function largestFirst({ position: P, index, start }: { position: Float32Array; index: Uint32Array; start: Uint32Array }) {
  const n = Math.max(0, start.length - 1), size = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = 0;
    for (let k = start[i]; k < start[i + 1]; k++) {
      const v = index[k] * 3, x = P[v], z = P[v + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; if (P[v + 1] > top) top = P[v + 1];
    }
    size[i] = start[i + 1] > start[i] ? Math.max(Math.hypot(x1 - x0, z1 - z0), top) : 0;
  }
  const order = Array.from(size.keys()).sort((a, b) => size[b] - size[a]), out = new Uint32Array(index.length), sizes = new Float32Array(n), ends = new Uint32Array(n);
  let at = 0;
  order.forEach((i, j) => { out.set(index.subarray(start[i], start[i + 1]), at); at += start[i + 1] - start[i]; sizes[j] = size[i]; ends[j] = at; });
  return { index: out, sizes, ends };
}
/** How many corners of the index to draw for everything of at least `least` metres. */
export function upTo({ sizes, ends }: { sizes: Float32Array; ends: Uint32Array }, least: number) {
  let lo = 0, hi = sizes.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sizes[mid] >= least) lo = mid + 1; else hi = mid; }
  return lo ? ends[lo - 1] : 0;
}
