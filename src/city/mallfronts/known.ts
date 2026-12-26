import type { Builder } from '../build';
import { CELL, PLAIN } from '../sheet';

/**
 * Shapes that make well-known malls recognisable, over the outlines on the map. Judged from photographs on Wikimedia Commons, so
 * heights and sizes are estimates.
 */
export const ION = 10, TANGS = 11, TOWER = 12;           // p_kind, as in pipeline/city/mallfronts.py
export interface Known {
  kind: number; x: number; y: number;
  /** The outline around x, y, anticlockwise. */
  ring: (readonly [number, number])[];
  /** Top of the walls above the building's floor, and that floor above the ground at x, y. */
  top: number; lift: number;
}
type V2 = readonly [number, number];
type V3 = readonly [number, number, number];
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A round pipe from a to b that gets thinner on the way. */
export function pipe(b: Builder, p: V3, q: V3, r0: number, r1: number, sides = 6) {
  const d = unit(minus(q, p)), u = unit(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), v = cross(d, u);
  const at = (c: V3, r: number, i: number): V3 => { const k = (i / sides) * 2 * Math.PI, s = Math.sin(k) * r, t = Math.cos(k) * r; return [c[0] + u[0] * t + v[0] * s, c[1] + u[1] * t + v[1] * s, c[2] + u[2] * t + v[2] * s]; };
  for (let i = 0; i < sides; i++) b.quad(at(p, r0, i), at(p, r0, i + 1), at(q, r1, i + 1), at(q, r1, i), minus(at([0, 0, 0], 1, i + 0.5), [0, 0, 0]));
}
/** A flat bar that shows from above and below. */
function bar(b: Builder, p: V3, q: V3, wide: number) {
  const d = unit(minus(q, p)), s = unit(cross(d, [0, 0, 1])), w = wide / 2, n = unit(cross(s, d)), o: V3 = [s[0] * w, s[1] * w, s[2] * w];
  const c = [minus(p, o), minus(q, o), [q[0] + o[0], q[1] + o[1], q[2] + o[2]], [p[0] + o[0], p[1] + o[1], p[2] + o[2]]] as V3[];
  b.quad(c[0], c[1], c[2], c[3], n); b.quad(c[0], c[1], c[2], c[3], [-n[0], -n[1], -n[2]]);
}

/** ION's canopy hangs over the plaza at Orchard Road: from the roof of the mall out to the pavement, in curves between these points. */
const BACK: V2[] = [[-191, -6133], [-168, -6160], [-104, -6142]], EDGE: V2[] = [[-197, -6126], [-154, -6096], [-97, -6136]];
/** Feet of the columns that branch like trees, clear of the paths, the trees and the way down to the station. */
export const TREES: V2[] = [[-178, -6126.5], [-157, -6120.5], [-138, -6123.5], [-118, -6129]];
const curve = (l: V2[], t: number) => { const a = (1 - t) ** 2, c = 2 * t * (1 - t), e = t * t; return [l[0][0] * a + l[1][0] * c + l[2][0] * e, l[0][1] * a + l[1][1] * c + l[2][1] * e] as const; };
/** A point of the canopy: `t` along the road, `s` from the mall to the edge. */
export function canopy(t: number, s: number): V3 {
  const a = curve(BACK, t), e = curve(EDGE, t), hill = Math.sin(Math.PI * t) ** 0.8;
  return [a[0] + (e[0] - a[0]) * s, a[1] + (e[1] - a[1]) * s, 17.9 + hill * (2 + 5.5 * Math.sqrt(s)) + 1.2 * Math.sin(t * 9) * hill - 1.4 * s ** 6];
}

function ion(b: Builder, f: Known, lod: number) {
  b.at(-150, -6125);
  const n = lod ? 22 : 40, m = lod ? 4 : 9, up = f.lift, at = (i: number, k: number): V3 => { const p = canopy(i / n, k / m); return [p[0], p[1], p[2] + up]; };
  b.paint('#c4cacc');
  const w = lod ? 0.5 : 0.22;
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) { bar(b, at(i, k), at(i + 1, k + 1), w); bar(b, at(i + 1, k), at(i, k + 1), w); }
  // Glass near the mall, open lattice towards the edge
  b.paint('#93a5ab');
  for (let i = 0; i < n; i++) for (let k = 0; k < Math.round(m * 0.45); k++) {
    const c = [at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)] as const;
    b.quad(...c, [0, 0, 1]); b.quad(...(c.map((p) => [p[0], p[1], p[2] - 0.12] as const) as unknown as [V3, V3, V3, V3]), [0, 0, -1]);
  }
  b.paint('#dfe3e4');
  for (let i = 0; i < n; i++) pipe(b, at(i, m), at(i + 1, m), 0.45, 0.45, lod ? 4 : 6);
  // Columns with five branches
  for (const [x, y] of TREES) {
    let near: V2 = [0, 0], best = Infinity;
    for (let i = 0; i <= 40; i++) for (let k = 0; k <= 20; k++) { const p = canopy(i / 40, k / 20), d = Math.hypot(p[0] - x, p[1] - y); if (d < best) { best = d; near = [i / 40, k / 20]; } }
    const fork: V3 = [x, y, up + 9.5], sides = lod ? 5 : 10;
    b.paint('#cfd4d5'); pipe(b, [x, y, -0.4], fork, 1.05, 0.8, sides);
    for (const [dt, ds] of [[-0.11, 0.25], [0.11, 0.25], [-0.09, -0.35], [0.09, -0.35], [0, 0.42]]) {
      const p = canopy(Math.min(0.98, Math.max(0.02, near[0] + dt)), Math.min(0.97, Math.max(0.06, near[1] + ds)));
      const to: V3 = [p[0], p[1], p[2] + up], mid = mix(fork, to, 0.45), bent: V3 = [mid[0], mid[1], mid[2] + 1];
      pipe(b, fork, bent, 0.62, 0.45, sides - 2); pipe(b, bent, to, 0.45, 0.22, sides - 2);
    }
  }
}

/** The outline moved outwards, corner by corner. */
export function offset(ring: readonly V2[], out: number): V2[] {
  return ring.map((p, i) => {
    const a = ring[(i + ring.length - 1) % ring.length], c = ring[(i + 1) % ring.length], n = [[a, p], [p, c]].map(([s, e]) => { const l = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1; return [(e[1] - s[1]) / l, (s[0] - e[0]) / l]; });
    const x = n[0][0] + n[1][0], y = n[0][1] + n[1][1], k = Math.min(2, 2 / Math.max(0.4, x * x + y * y));
    return [p[0] + x * out * k, p[1] + y * out * k];
  });
}

/** A band around the outline, from one ring at one height to another. */
function band(b: Builder, f: Known, o0: number, z0: number, o1: number, z1: number, uv = PLAIN, step = 99) {
  const lo = offset(f.ring, o0), hi = offset(f.ring, o1), at = (p: V2, z: number): V3 => [f.x + p[0], f.y + p[1], z + f.lift], down = o0 > o1 === z0 > z1;
  lo.forEach((p, i) => {
    const j = (i + 1) % lo.length, long = Math.hypot(lo[j][0] - p[0], lo[j][1] - p[1]), n = Math.max(1, Math.round(long / step)), out: V3 = [(lo[j][1] - p[1]) / long, (p[0] - lo[j][0]) / long, 0];
    const flat = Math.abs(o0 - o1) > 0.01, face: V3 = flat ? unit([out[0] * Math.abs(z1 - z0) + 1e-4, out[1] * Math.abs(z1 - z0), Math.abs(o1 - o0) * (down ? -1 : 1)]) : out;
    for (let k = 0; k < n; k++) b.quad(mix(at(p, z0), at(lo[j], z0), k / n), mix(at(p, z0), at(lo[j], z0), (k + 1) / n), mix(at(hi[i], z1), at(hi[j], z1), (k + 1) / n), mix(at(hi[i], z1), at(hi[j], z1), k / n), face, uv);
  });
}

const TILE = '#2f6b52', RED = '#8f2f28';
/** Tangs: green tiled roofs that reach out over the walls, one under the roof and one over the shop fronts, with red beams under them. */
function tangs(b: Builder, f: Known, lod: number) {
  b.at(f.x, f.y);
  for (const [z, out, rise] of [[f.top - 0.7, 2.6, 3.4], [7.6, 1.9, 1.7]]) {
    const inner = z > 10 ? -3.4 : 0.05;
    b.paint(TILE); band(b, f, out, z, inner, z + rise, lod ? PLAIN : CELL.roof, 3.2);
    b.paint('#1f4a39'); band(b, f, out, z - 0.25, out, z + 0.12);
    b.paint(RED); band(b, f, out, z - 0.25, 0.02, z + 0.1);
    if (z > 10) { b.paint(TILE); band(b, f, inner - 0.6, z, inner, z + rise); b.paint('#d8b24a'); band(b, f, 0.12, z - 1.5, 0.12, z - 1.2); b.paint(RED); band(b, f, 0.1, z - 1.2, 0.1, z); }
  }
}

/** The hotel tower on top of it: white bands around every floor, and a tiled roof with corners that turn up and a red ball at its tip. */
function tower(b: Builder, f: Known, lod: number) {
  b.at(f.x, f.y);
  b.paint('#efede6');
  for (let z = 20.5; z < f.top - 2; z += 3.35) { band(b, f, 0.55, z, 0.55, z + 1.15); if (!lod) { band(b, f, 0.02, z + 1.15, 0.55, z + 1.15); band(b, f, 0.55, z, 0.02, z); } }
  const lo = offset(f.ring, 4.2), hi = offset(f.ring, 0.1), at = (p: V2, z: number): V3 => [f.x + p[0], f.y + p[1], z + f.lift], tip = f.top + 0.9;
  const turn = (i: number) => { const a = f.ring[(i + f.ring.length - 1) % f.ring.length], p = f.ring[i], c = f.ring[(i + 1) % f.ring.length]; return Math.max(0, ((p[0] - a[0]) * (c[1] - p[1]) - (p[1] - a[1]) * (c[0] - p[0])) / (Math.hypot(p[0] - a[0], p[1] - a[1]) * Math.hypot(c[0] - p[0], c[1] - p[1]) || 1)); };
  lo.forEach((p, i) => {
    const j = (i + 1) % lo.length, l = Math.hypot(lo[j][0] - p[0], lo[j][1] - p[1]) || 1, n: V3 = [(lo[j][1] - p[1]) / l, (p[0] - lo[j][0]) / l, 0], e0 = tip - 0.4 + 1.8 * turn(i), e1 = tip - 0.4 + 1.8 * turn(j);
    b.paint(TILE); b.quad(at(p, e0), at(lo[j], e1), at(hi[j], tip + 2.6), at(hi[i], tip + 2.6), unit([n[0], n[1], 1.6]));
    b.paint(RED); b.quad(at(p, e0 - 0.15), at(lo[j], e1 - 0.15), at(hi[j], tip - 1), at(hi[i], tip - 1), unit([n[0] * 0.2, n[1] * 0.2, -1]));
    b.quad(at(p, e0 - 0.35), at(lo[j], e1 - 0.35), at(lo[j], e1 + 0.05), at(p, e0 + 0.05), n);
  });
}

export function known(b: Builder, f: Known, lod: number) {
  if (f.kind === ION) ion(b, f, lod); else if (f.kind === TANGS) tangs(b, f, lod); else if (f.kind === TOWER) tower(b, f, lod);
}
/** What a rider would run into: the columns of ION. */
export const solids = (f: Known) => (f.kind === ION ? TREES.map(([x, y]) => ({ x, y, heading: 0, w: 1.8, l: 1.8, z0: 0, z1: 9 })) : []);
