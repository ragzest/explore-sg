import * as THREE from 'three';
import type { Builder } from '../build';

/** Bayfront Plaza at Gardens by the Bay. The outlines are mapped and the size of the lattice is published; what they look like is by eye, see docs/city/pavilions.md. */
type V3 = [number, number, number];
type V2 = [number, number];
const TALL = 16;

/** The SG50 Lattice: a pale shell on five feet, open between them, made of triangles of perforated aluminium. */
export function lattice(b: Builder, ring: V2[], far: boolean) {
  const mx = ring.reduce((s, p) => s + p[0] / ring.length, 0), my = ring.reduce((s, p) => s + p[1] / ring.length, 0), reach = (p: V2) => Math.hypot(p[0] - mx, p[1] - my), n = ring.length;
  // The feet are the five tips of the star, at least a tenth of a turn apart
  const feet: number[] = [];
  for (const i of ring.map((_, k) => k).sort((p, q) => reach(ring[q]) - reach(ring[p]))) if (feet.length < 5 && feet.every((k) => { const a = Math.atan2(ring[i][1] - my, ring[i][0] - mx) - Math.atan2(ring[k][1] - my, ring[k][0] - mx); return Math.cos(a) < 0.8; })) feet.push(i);
  feet.sort((p, q) => p - q);
  const A = far ? 6 : 10, R = far ? 5 : 9, edge: { p: V2; arch: number }[] = [];
  feet.forEach((from, k) => {
    const to = feet[(k + 1) % feet.length], way: V2[] = [ring[from]]; for (let i = from; i !== to; i = (i + 1) % n) way.push(ring[(i + 1) % n]);
    const run = [0]; way.slice(1).forEach((p, i) => run.push(run[i] + Math.hypot(p[0] - way[i][0], p[1] - way[i][1])));
    for (let j = 0; j < A; j++) { const s = (j / A) * run[run.length - 1], i = Math.max(0, run.findIndex((r) => r > s) - 1), f = (s - run[i]) / (run[i + 1] - run[i] || 1); edge.push({ p: [way[i][0] + (way[i + 1][0] - way[i][0]) * f, way[i][1] + (way[i + 1][1] - way[i][1]) * f], arch: 6.5 * Math.sin((Math.PI * j) / A) ** 0.7 }); }
  });
  const N = edge.length, at = (i: number, r: number): V3 => {
    const h = r % 2 / 2, i0 = Math.floor(i + h) % N, i1 = (i0 + 1) % N, f = (i + h) % 1, s = 1 - r / R, e = edge[i0], g = edge[i1], x = e.p[0] + (g.p[0] - e.p[0]) * f, y = e.p[1] + (g.p[1] - e.p[1]) * f, a = e.arch + (g.arch - e.arch) * f;
    return [mx + (x - mx) * s, my + (y - my) * s, TALL * (1 - s ** 2.6) + a * s ** 3];
  };
  const tint = ['#dfe3e2', '#cfd6d6', '#e8eae7'], side = (p: V3, q: V3, r: V3) => { const e = q.map((v, i) => v - p[i]), f = r.map((v, i) => v - p[i]), m = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], d = (Math.hypot(...m) || 1) * (m[2] < 0 ? -1 : 1); return m.map((v) => v / d) as V3; };
  const panel = (p: V3, q: V3, r: V3, k: number) => {
    const o = side(p, q, r), back: V3 = [-o[0], -o[1], -o[2]], c = [0, 1, 2].map((i) => (p[i] + q[i] + r[i]) / 3), hole = 0.45 + 0.35 * (((k * 37) % 11) / 10), inner = [p, q, r].map((v) => v.map((w, i) => c[i] + (w - c[i]) * hole) as V3), outer = [p, q, r];
    b.paint(tint[k % 3]);
    for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; b.quad(outer[i], outer[j], inner[j], inner[i], o); b.quad(outer[i], outer[j], inner[j], inner[i], back); }
    // A smaller leaf fills some of the holes
    if (k % 3 === 0 && !far) { const l = inner.map((v) => v.map((w, i) => c[i] + (w - c[i]) * 0.6) as V3); b.paint('#c2cbcb').tri(l[0], l[1], l[2], o); b.tri(l[0], l[1], l[2], back); }
  };
  for (let r = 0; r < R; r++) for (let i = 0; i < N; i++) {
    const k = r * 53 + i * 7;
    if (r % 2) { panel(at(i, r), at(i + 1, r), at(i + 1, r + 1), k); if (r < R - 1) panel(at(i, r), at(i + 1, r + 1), at(i, r + 1), k + 4); }
    else { panel(at(i, r), at(i + 1, r), at(i, r + 1), k); if (r < R - 1) panel(at(i + 1, r), at(i + 1, r + 1), at(i, r + 1), k + 4); }
  }
  for (const i of feet) b.paint('#b9bfbe').box(ring[i][0], ring[i][1], 0, 1.3, 1.3, 0, 0.45);
}

/** Floral Fantasy and the hall beside it: one floor of dark glass behind slim fins, under a wide white roof with plants on top. */
export function floral(b: Builder, ring: V2[], far: boolean) {
  const HIGH = 5, TOP = 5.7, n = ring.length, side = ring.map((a, i) => { const c = ring[(i + 1) % n], d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return { a, c, d, u: [(c[0] - a[0]) / d, (c[1] - a[1]) / d], o: [(c[1] - a[1]) / d, -(c[0] - a[0]) / d] }; });
  const ringed = (m: number): V2[] => ring.map((p, i) => { const e = side[(i + n - 1) % n].o, f = side[i].o, k = m / Math.max(0.45, 1 + e[0] * f[0] + e[1] * f[1]); return [p[0] + (e[0] + f[0]) * k, p[1] + (e[1] + f[1]) * k]; }), edge = ringed(1.4), bed = ringed(-1.6);
  side.forEach(({ a, c, d, u, o }, i) => {
    const j = (i + 1) % n, out: V3 = [o[0], o[1], 0];
    b.paint('#5b7072', 0.4).skirt(a, c, HIGH, out);
    b.paint('#f0efe9').quad([...edge[i], HIGH], [...edge[j], HIGH], [...edge[j], TOP], [...edge[i], TOP], out);
    b.paint('#c9ab82', 0.35).quad([...a, HIGH], [...c, HIGH], [...edge[j], HIGH], [...edge[i], HIGH], [0, 0, -1]);
    b.paint('#e4e3dc').quad([...edge[i], TOP], [...edge[j], TOP], [...bed[j], TOP + 0.1], [...bed[i], TOP + 0.1], [0, 0, 1]);
    const k = Math.max(1, Math.round(d / (far ? 3 : 0.75)));
    b.paint('#a98a64'); for (let q = 0; q < k; q++) { const s = ((q + 0.5) * d) / k; const w = far ? 0.25 : 0.08, p = (e: number): V2 => [a[0] + u[0] * (s + e) + o[0] * 0.16, a[1] + u[1] * (s + e) + o[1] * 0.16]; if ((q + i * 3) % 13 > 1) b.skirt(p(-w), p(w), HIGH, out); }
  });
  b.paint('#75874f'); for (const t of THREE.ShapeUtils.triangulateShape(ring.map(([x, y]) => new THREE.Vector2(x, y)), [])) { const [p, q, r] = t.map((i): V3 => [...bed[i], TOP + 0.1]); b.tri(p, q, r, [0, 0, 1]); }
}
