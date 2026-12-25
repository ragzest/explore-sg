import earcut from 'earcut';
import { AREA, AREA_ORDER, type BuildingMeta, type Sections } from '../data/schema';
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

export interface Solids extends Mesh {
  normal: Int8Array; aInfo: Uint8Array; aWall: Float32Array;
  /** First index of each solid, plus an end marker. */
  start: Uint32Array;
}

/** Ground height at a point, in the same local coordinates as the footprints. */
export type Lay = (x: number, y: number) => number;

/** Where each solid stands: ground level for its walls, and the lowest ground its foundation must reach. */
function footing(s: Sections, scale: number, lay: Lay | undefined, pick?: (i: number) => boolean, dx = 0, dy = 0) {
  const n = s.b_rings.length, level = new Float32Array(n), low = new Float32Array(n);
  if (!lay) return { level, low };
  // Parts of one building share a level, so towers stay on their podium
  const key = (i: number) => (s.b_id ? s.b_id[i] : i), all = new Map<number, { sum: number; n: number; max: number; top: number }>();
  for (const { i, flat, ends } of polygons(s, 'b', scale)) {
    if (pick && !pick(i)) continue;
    let g = all.get(key(i));
    if (!g) all.set(key(i), (g = { sum: 0, n: 0, max: 0, top: 0 }));
    low[i] = Infinity;
    for (let k = 0; k < ends[0]; k++) {
      const h = lay(flat[k * 2] - dx, flat[k * 2 + 1] - dy);
      g.sum += h; g.n++; g.max = Math.max(g.max, h); low[i] = Math.min(low[i], h);
    }
    g.top = Math.max(g.top, s.b_top[i] / 10);
  }
  for (let i = 0; i < n; i++) { const g = all.get(key(i)); if (g) level[i] = Math.max(g.sum / g.n, g.max + 1.5 - g.top); }
  return { level, low };
}

/**
 * Extrudes footprints. Scene axes: x east, y up, z south, so a footprint (x, north) maps to (x, -north).
 * aInfo = category, year - 1900, storeys, height source. aWall = metres along wall, roof height, tint, ground height.
 */
export function extrude(s: Sections, scale: number, detail: boolean, meta: BuildingMeta[] = [], pick?: (i: number) => boolean, dx = 0, dy = 0, lay?: Lay): Solids {
  const cap = detail ? 1 << 16 : 1 << 12;
  const P = new Buf(new Float32Array(cap * 3)), N = new Buf(new Int8Array(cap * 4)), I = new Buf(new Uint8Array(cap * 4));
  const W = new Buf(new Float32Array(cap * 4)), X = new Buf(new Uint32Array(cap * 6)), S = new Buf(new Uint32Array(1024));
  let v = 0;
  const { b_base, b_top, b_cat, b_year, b_levels, b_src, b_id } = s, { level, low } = footing(s, scale, lay, pick, dx, dy);
  for (const { i, flat, holes, ends } of polygons(s, 'b', scale)) {
    if (pick && !pick(i)) continue;
    S.push(X.n);
    if (dx || dy) for (let k = 0; k < flat.length; k += 2) { flat[k] -= dx; flat[k + 1] -= dy; }
    const land = level[i], height = b_top[i] / 10, top = land + height, cat = b_cat[i];
    const base = lay && !b_base[i] ? Math.min(low[i], land) - 1 : land + b_base[i] / 10;
    const m = b_id ? meta[b_id[i]] : undefined;
    // Neighbouring blocks on one street share an accent, as real precincts do
    const tint = m?.s ? (hash(m.s) % 997) / 997 : ((Math.abs(flat[0] * 12.9898 + flat[1] * 78.233) * 43.7585) % 1);
    const vert = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number) => {
      P.push(x, y, z); N.push(nx * 127, ny * 127, nz * 127, 0); I.push(cat, b_year[i], b_levels[i], b_src[i]); W.push(u, height, tint, land);
      return v++;
    };
    let from = 0, u = 0;
    for (const end of ends) {
      for (let j = from; j < end; j++) {
        const k = j + 1 === end ? from : j + 1;
        const x0 = flat[j * 2], z0 = -flat[j * 2 + 1], x1 = flat[k * 2], z1 = -flat[k * 2 + 1];
        const len = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / len, nz = (x1 - x0) / len;
        const a = vert(x0, base, z0, nx, 0, nz, u); vert(x1, base, z1, nx, 0, nz, u + len);
        vert(x1, top, z1, nx, 0, nz, u + len); vert(x0, top, z0, nx, 0, nz, u);
        X.push(a, a + 1, a + 2, a, a + 2, a + 3);
        u += len;
      }
      from = end;
    }
    const n = ends[0];
    if (detail && cat === 5 && ends.length === 1 && n <= 10 && pitched(flat, n, top, vert, X)) continue;
    const a = v;
    for (let j = 0; j < flat.length / 2; j++) vert(flat[j * 2], top, -flat[j * 2 + 1], 0, 1, 0, 0);
    const tri = earcut(flat, holes);
    for (let t = 0; t < tri.length; t += 3) {
      const [p, q, r] = [tri[t], tri[t + 1], tri[t + 2]];
      const area = (flat[q * 2] - flat[p * 2]) * (flat[r * 2 + 1] - flat[p * 2 + 1]) - (flat[r * 2] - flat[p * 2]) * (flat[q * 2 + 1] - flat[p * 2 + 1]);
      if (area > 0) X.push(a + p, a + q, a + r); else X.push(a + p, a + r, a + q);
    }
    // Stylised lift-motor rooms and water tanks on taller flats
    if (detail && (cat === 1 || cat === 4) && height - b_base[i] / 10 > 18) roofBoxes(flat, n, top, vert, X, tint);
  }
  S.push(X.n);
  return { position: P.done(), normal: N.done(), aInfo: I.done(), aWall: W.done(), index: X.done(), start: S.done() };
}

type Vert = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number) => number;

function centroid(flat: number[], n: number): [number, number] {
  let A = 0, x = 0, y = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, c = flat[i * 2] * flat[j * 2 + 1] - flat[j * 2] * flat[i * 2 + 1];
    A += c; x += (flat[i * 2] + flat[j * 2]) * c; y += (flat[i * 2 + 1] + flat[j * 2 + 1]) * c;
  }
  return A ? [x / (3 * A), y / (3 * A)] : [flat[0], flat[1]];
}

/** Hip roof for small star-shaped footprints. Returns false when the shape does not suit one. */
function pitched(flat: number[], n: number, top: number, vert: Vert, X: { push(...v: number[]): void }) {
  const [cx, cy] = centroid(flat, n);
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const t = (flat[i * 2] - cx) * (flat[j * 2 + 1] - cy) - (flat[j * 2] - cx) * (flat[i * 2 + 1] - cy);
    if (t <= 0.2) return false;
    area += t / 2;
  }
  if (area > 420) return false;
  const rise = Math.min(4, Math.sqrt(area) * 0.24);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x0 = flat[i * 2], y0 = flat[i * 2 + 1], x1 = flat[j * 2], y1 = flat[j * 2 + 1];
    const ax = x1 - x0, ay = y1 - y0, l = Math.hypot(ax, ay), d = (ax * (cy - y0) - ay * (cx - x0)) / l;
    const h = Math.hypot(rise, d), nx = (ay / l) * (rise / h), nz = (ax / l) * (rise / h), ny = d / h;
    const a = vert(x0, top, -y0, nx, ny, nz, 0); vert(x1, top, -y1, nx, ny, nz, 0); vert(cx, top + rise, -cy, nx, ny, nz, 0);
    X.push(a, a + 1, a + 2);
  }
  return true;
}

function roofBoxes(flat: number[], n: number, top: number, vert: Vert, X: { push(...v: number[]): void }, tint: number) {
  const { angle } = longestEdge(flat, n), c = Math.cos(angle), s = Math.sin(angle);
  const [cx, cy] = centroid(flat, n);
  const step = 13 + tint * 8;
  for (const k of [-1, 0, 1]) {
    const x = cx + c * k * step, y = cy + s * k * step, w = 3.2, d = 2.1, h = k ? 2.6 : 3.8;
    const corners = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([p, q]) => [x + p * c - q * s, y + p * s + q * c]);
    if (!corners.every(([a, b]) => pointInRing(flat, n, a, b))) continue;
    for (let i = 0; i < 4; i++) {
      const [x0, y0] = corners[i], [x1, y1] = corners[(i + 1) % 4], l = Math.hypot(x1 - x0, y1 - y0);
      const nx = (y1 - y0) / l, nz = (x1 - x0) / l;
      const a = vert(x0, top, -y0, nx, 0.02, nz, 0); vert(x1, top, -y1, nx, 0.02, nz, 0); vert(x1, top + h, -y1, nx, 0.02, nz, 0); vert(x0, top + h, -y0, nx, 0.02, nz, 0);
      X.push(a, a + 1, a + 2, a, a + 2, a + 3);
    }
    const a = v4(corners, top + h, vert);
    X.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }
}
const v4 = (c: number[][], y: number, vert: Vert) => {
  const a = vert(c[0][0], y, -c[0][1], 0, 1, 0, 0);
  for (let i = 1; i < 4; i++) vert(c[i][0], y, -c[i][1], 0, 1, 0, 0);
  return a;
};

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
    const a = index[t] * 3, key = `${Math.floor(P[a] / size)},${Math.floor(P[a + 2] / size)}`;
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

/** Block numbers painted on the two narrow end walls, the way HDB does it. */
export function blockNumbers(s: Sections, scale: number, meta: BuildingMeta[], lay?: Lay): Mesh {
  const { level } = footing(s, scale, lay);
  const P = new Buf(new Float32Array(3 << 10)), U = new Buf(new Float32Array(2 << 10)), X = new Buf(new Uint32Array(6 << 10));
  let v = 0;
  for (const { i, flat, ends } of polygons(s, 'b', scale)) {
    const text = meta[s.b_id[i]]?.b, top = s.b_top[i] / 10;
    if (!text || s.b_cat[i] !== 1 || top < 14) continue;
    const n = ends[0], { angle } = longestEdge(flat, n), dx = Math.cos(angle), dy = Math.sin(angle);
    const size = Math.min(5.5, top * 0.12), adv = size * 0.62, need = adv * text.length + 1;
    for (const dir of [1, -1]) {
      let best = -1, score = -Infinity;
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n, ex = flat[k * 2] - flat[j * 2], ey = flat[k * 2 + 1] - flat[j * 2 + 1], l = Math.hypot(ex, ey);
        if (l < need || ((ey / l) * dx - (ex / l) * dy) * dir < 0.8) continue;
        const reach = (((flat[j * 2] + flat[k * 2]) / 2) * dx + ((flat[j * 2 + 1] + flat[k * 2 + 1]) / 2) * dy) * dir;
        if (reach > score) { score = reach; best = j; }
      }
      if (best < 0) continue;
      const k = (best + 1) % n, x0 = flat[best * 2], y0 = flat[best * 2 + 1];
      const ex = flat[k * 2] - x0, ey = flat[k * 2 + 1] - y0, l = Math.hypot(ex, ey), tx = ex / l, ty = ey / l;
      const off = (l - adv * text.length) / 2, y1 = level[i] + top - 2.2, yb = y1 - size;
      for (let c = 0; c < text.length; c++) {
        const g = GLYPHS.indexOf(text[c]);
        if (g < 0) continue;
        const a = off + c * adv, b = a + adv, ox = ty * 0.25, oy = -tx * 0.25;
        const xa = x0 + tx * a + ox, ya = y0 + ty * a + oy, xb = x0 + tx * b + ox, yb2 = y0 + ty * b + oy;
        P.push(xa, yb, -ya, xb, yb, -yb2, xb, y1, -yb2, xa, y1, -ya);
        const u0 = g / GLYPHS.length, u1 = (g + 1) / GLYPHS.length;
        U.push(u0, 0, u1, 0, u1, 1, u0, 1);
        X.push(v, v + 1, v + 2, v, v + 2, v + 3);
        v += 4;
      }
    }
  }
  return { position: P.done(), uv: U.done(), index: X.done() };
}
export const GLYPHS = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
