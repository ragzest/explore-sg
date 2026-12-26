import * as THREE from 'three';

/** A section through a body: where along it (nose at -z), half its width, its top, its bottom, and the height at which it is widest. */
export type Station = [z: number, half: number, top: number, bottom: number, waist: number];
/** Corners in turn of a convex patch, as metres along the body and how far round: 0 at the top, 1 at the widest, 2 below. */
export type Patch = [z: number, round: number][];
/** What a patch is made of. Earlier ones cover later ones. */
export interface Piece { kind: string; at: Patch; /** On one side only: 1 right, -1 left. */ side?: 1 | -1 }

/** z, round, then place and direction in space. */
type P = number[];
const cross = (a: Patch[0], b: Patch[0], z: number, r: number) => (b[0] - a[0]) * (r - a[1]) - (b[1] - a[1]) * (z - a[0]);

/** Cuts a convex polygon by a convex patch, into what lies in it and what is left outside. */
export function cut(poly: P[], patch: Patch) {
  const area = patch.reduce((s, a, i) => { const b = patch[(i + 1) % patch.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0), ring = area < 0 ? [...patch].reverse() : patch, outside: P[][] = [];
  let rest = poly;
  for (let i = 0; i < ring.length && rest.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], ins: P[] = [], out: P[] = [];
    for (let k = 0; k < rest.length; k++) {
      const p = rest[k], q = rest[(k + 1) % rest.length], u = cross(a, b, p[0], p[1]), v = cross(a, b, q[0], q[1]);
      if (u >= 0) ins.push(p); if (u <= 0) out.push(p);
      if ((u > 0 && v < 0) || (u < 0 && v > 0)) { const t = u / (u - v), m = p.map((c, j) => c + (q[j] - c) * t); ins.push(m); out.push(m); }
    }
    if (out.length > 2) outside.push(out);
    rest = ins.length > 2 ? ins : [];
  }
  return { inside: rest, outside };
}

/**
 * A smooth body through its stations, painted and glazed by patches that are cut into it exactly, so that a window has a crisp
 * edge without a picture. `sharp` is how square the sections are: 1 is an ellipse. Returns one shape for each kind of patch, and 'hull' for the rest.
 */
export function shell(stations: Station[], pieces: Piece[], { square = 0.82, along = 84, round = 22, inward = 0, flip = false } = {}) {
  const curve = (k: number) => new THREE.CatmullRomCurve3(stations.map((s) => new THREE.Vector3(s[k], 0, 0)), false, 'catmullrom', 0.5), lines = [0, 1, 2, 3, 4].map(curve);
  const point = (u: number, r: number) => {
    const [z, w, top, bottom, waist] = lines.map((l) => l.getPoint(Math.max(0, Math.min(1, u))).x), a = (r * Math.PI) / 2, s = Math.abs(Math.sin(a)) ** square, c = Math.cos(a), k = Math.abs(c) ** square;
    return new THREE.Vector3(Math.max(0.001, w) * s, c >= 0 ? waist + (top - waist) * k : waist - (waist - bottom) * k, z);
  };
  // More rows near the nose, where it curves most
  const us = Array.from({ length: along + 1 }, (_, i) => { const t = i / along; return t * (0.55 + 0.45 * t); }), grid: P[][] = [];
  const e = 1e-3;
  for (const u of us) {
    const row: P[] = [];
    for (let j = 0; j <= round; j++) {
      const r = (j / round) * 2, p = point(u, r), ru = Math.max(e, Math.min(2 - e, r)), uu = Math.max(e, Math.min(1 - e, u));
      const n = point(uu + e, ru).sub(point(uu - e, ru)).cross(point(uu, ru + e).sub(point(uu, ru - e))).normalize();
      if (j === 0 || j === round) { n.x = 0; n.normalize(); }
      row.push([p.z, r, p.x - n.x * inward, p.y - n.y * inward, p.z - n.z * inward, n.x, n.y, n.z]);
    }
    grid.push(row);
  }
  // The direction must point out of the body, whichever way the patches run
  const probe = grid[Math.floor(along / 2)][Math.floor(round / 2)], sign = probe[5] < 0 ? -1 : 1, out = new Map<string, number[]>();
  const emit = (kind: string, poly: P[], side: 1 | -1) => {
    let list = out.get(kind);
    if (!list) out.set(kind, (list = []));
    const put = (p: P) => { const f = flip ? -sign : sign; list!.push(p[2] * side, p[3], p[4], p[5] * f * side, p[6] * f, p[7] * f); };
    for (let i = 1; i + 1 < poly.length; i++) if ((side > 0) !== flip) { put(poly[0]); put(poly[i + 1]); put(poly[i]); } else { put(poly[0]); put(poly[i]); put(poly[i + 1]); }
  };
  const boxes = pieces.map((p) => { const z = p.at.map((q) => q[0]), r = p.at.map((q) => q[1]); return [Math.min(...z), Math.max(...z), Math.min(...r), Math.max(...r)]; });
  for (const side of [1, -1] as const) for (let i = 0; i < along; i++) for (let j = 0; j < round; j++) {
    let parts: P[][] = [[grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]]];
    const z0 = Math.min(grid[i][j][0], grid[i + 1][j][0]), z1 = Math.max(grid[i][j][0], grid[i + 1][j][0]), r0 = grid[i][j][1], r1 = grid[i][j + 1][1];
    pieces.forEach((piece, k) => {
      const b = boxes[k];
      if ((piece.side && piece.side !== side) || b[0] > z1 || b[1] < z0 || b[2] > r1 || b[3] < r0) return;
      const next: P[][] = [];
      for (const poly of parts) { const { inside, outside } = cut(poly, piece.at); if (inside.length) { emit(piece.kind, inside, side); next.push(...outside); } else next.push(poly); }
      parts = next;
    });
    for (const poly of parts) emit('hull', poly, side);
  }
  return new Map([...out].map(([kind, a]) => {
    const g = new THREE.BufferGeometry(), n = a.length / 6, pos = new Float32Array(n * 3), dir = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { pos[i * 3 + k] = a[i * 6 + k]; dir[i * 3 + k] = a[i * 6 + 3 + k]; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(dir, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    return [kind, g] as const;
  }));
}

/** The same patch, wider all round, for the seal of a window. */
export function wider(p: Patch, by: number, height = 1): Patch {
  const cz = p.reduce((s, q) => s + q[0], 0) / p.length, cr = p.reduce((s, q) => s + q[1], 0) / p.length;
  return p.map(([z, r]) => { const l = Math.hypot(z - cz, (r - cr) * height) || 1; return [z + ((z - cz) / l) * by * 1.35, r + ((r - cr) / l) * by * 1.35]; });
}
/** A thin line between two points of the surface. */
export const line = (a: Patch[0], b: Patch[0], w = 0.014, height = 1): Patch => { const dz = b[0] - a[0], dr = (b[1] - a[1]) * height, l = Math.hypot(dz, dr) || 1, x = (-dr / l) * w * 0.5, y = ((dz / l) * w * 0.5) / height; return [[a[0] + x, a[1] + y], [b[0] + x, b[1] + y], [b[0] - x, b[1] - y], [a[0] - x, a[1] - y]]; };
