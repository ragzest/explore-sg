import * as THREE from 'three';
import { Foliage } from '../../engine/foliage';
import { Builder } from '../build';
import { sheet } from '../sheet';
import type { Open } from '../types';
import { floral, lattice } from './plaza';

/** Garden shelters, beach huts and lodges, palms and umbrellas. The kinds in pipeline/city/pavilions.py. What they look like is made up, see docs/city/pavilions.md. */
const SHELTER = 0, HUT = 1, CLOSED = 2, PALM = 3, SHADE = 4, LODGE = 5, TOWER = 6, LATTICE = 7, FLORAL = 8, STEP = 0.2, PLAIN = [0.001, 0.001, 0.001, 0.001] as const, FRONDS = ['#9db08a', '#8fa57c', '#a8ae84', '#86997a'];
type V3 = [number, number, number];
type V2 = [number, number];

/** Places things in the frame of one item: u to its right, v ahead, z up. */
function frame(x: number, y: number, turn: number) {
  const f = [Math.sin(turn), Math.cos(turn)], r = [f[1], -f[0]];
  return { at: (u: number, v: number, z: number): V3 => [x + r[0] * u + f[0] * v, y + r[1] * u + f[1] * v, z], way: (u: number, v: number, z: number): V3 => { const d = Math.hypot(u, v, z); return [(r[0] * u + f[0] * v) / d, (r[1] * u + f[1] * v) / d, z / d]; } };
}
type Frame = ReturnType<typeof frame>;

/** A hipped roof with its underside: half sizes at the eaves, and how far the ridge stays from the ends. */
function hip(b: Builder, { at, way }: Frame, hw: number, hl: number, z: number, rise: number, colour: string, under: string, thick = 0.12, lit = 0) {
  const ridge = Math.max(0, hl - hw), top = z + rise;
  b.paint(colour);
  for (const s of [-1, 1]) {
    b.quad(at(s * hw, -hl, z), at(s * hw, hl, z), at(0, ridge, top), at(0, -ridge, top), way(s * rise, 0, hw));
    b.tri(at(-hw, s * hl, z), at(hw, s * hl, z), at(0, s * ridge, top), way(0, s * rise, hl - ridge));
    b.quad(at(s * hw, -hl, z - thick), at(s * hw, hl, z - thick), at(s * hw, hl, z), at(s * hw, -hl, z), way(s, 0, 0));
    b.quad(at(-hw, s * hl, z - thick), at(hw, s * hl, z - thick), at(hw, s * hl, z), at(-hw, s * hl, z), way(0, s, 0));
  }
  b.paint(under, lit).quad(at(-hw, -hl, z - thick), at(hw, -hl, z - thick), at(hw, hl, z - thick), at(-hw, hl, z - thick), [0, 0, -1]);
}

/** An open shelter: slim posts, a deep roof and benches along the long sides. */
function shelter(b: Builder, x: number, y: number, turn: number, w: number, l: number, look: number, far: boolean) {
  const f = frame(x, y, turn), n = Math.max(1, Math.round(l / 5)), z = Math.min(3.4, 2.7 + w * 0.06);
  b.paint('#cfcabd').box(x, y, turn, w, l, -0.3, 0.12);
  b.paint(['#6d5a45', '#e2e0d8', '#59605f'][look]);
  for (const s of [-1, 1]) for (let k = 0; k <= n; k++) { const p = f.at(s * (w / 2 - 0.25), -l / 2 + 0.25 + (k * (l - 0.5)) / n, 0); b.post(p[0], p[1], turn, 0.16, 0.16, z); }
  hip(b, f, w / 2 + 0.6, l / 2 + 0.6, z + 0.1, Math.min(1.9, w * 0.28), ['#6f6a61', '#8b9189', '#75604a'][look], '#a98d6b', 0.12, 0.35);
  if (far) return;
  b.paint('#9a7650');
  if (w > 2.6) for (const s of [-1, 1]) for (let k = 0; k < n; k++) { const p = f.at(s * (w / 2 - 0.7), -l / 2 + ((k + 0.5) * l) / n, 0); b.box(p[0], p[1], turn, 0.45, (l / n) * 0.6, 0.45, 0.53, true); for (const e of [-0.22, 0.22]) { const q = f.at(s * (w / 2 - 0.7), -l / 2 + ((k + 0.5 + e) * l) / n, 0); b.box(q[0], q[1], turn, 0.35, 0.1, 0.1, 0.45); } }
}

/** A hut on the sand: thatch down low, a counter on the seaward half and stools. */
function hut(b: Builder, x: number, y: number, turn: number, w: number, l: number, look: number, far: boolean) {
  const f = frame(x, y, turn), n = Math.max(1, Math.round(l / 4)), z = 2.7;
  b.paint('#a88a62').box(x, y, turn, w, l, -0.3, 0.16);
  b.paint('#6e5138');
  for (const s of [-1, 1]) for (let k = 0; k <= n; k++) { const p = f.at(s * (w / 2 - 0.2), -l / 2 + 0.2 + (k * (l - 0.4)) / n, 0); b.post(p[0], p[1], turn, 0.18, 0.18, z); }
  hip(b, f, w / 2 + 0.8, l / 2 + 0.8, z + 0.05, w * 0.5, ['#a08a5e', '#94805a', '#ab9668'][look], '#8a7048', 0.35, 0.55);
  hip(b, f, w * 0.27, Math.max(w * 0.27, l / 2 - w * 0.25), z + w * 0.3 + 0.35, w * 0.27, ['#8d7850', '#857250', '#98845b'][look], '#6d5b3f', 0.2);
  // The bar takes the middle, with bottles on a shelf behind it
  const bl = Math.min(l * 0.6, 8), bw = Math.min(w * 0.45, 3);
  b.paint(['#8c5f3a', '#d9d2c0', '#3f7f86'][look]).box(x, y, turn, bw, bl, 0.16, 1.1);
  b.paint('#5a4230').box(x, y, turn, bw + 0.35, bl + 0.35, 1.1, 1.18, true);
  if (far) return;
  b.paint('#ffdf9c', 0.9); for (let k = 0; k < n; k++) { const p = f.at(0, -l / 2 + ((k + 0.5) * l) / n, 0); b.box(p[0], p[1], turn, 0.18, 0.18, 2.1, 2.3, true); }
  b.paint('#5a4230');
  if (w > bw + 2) for (let k = 0; k < Math.floor(bl / 1.1); k++) for (const s of [-1, 1]) { const p = f.at(s * (bw / 2 + 0.55), -bl / 2 + 0.6 + k * 1.1, 0); b.box(p[0], p[1], turn, 0.08, 0.08, 0.16, 0.72); b.box(p[0], p[1], turn, 0.34, 0.34, 0.72, 0.78, true); }
}

/** Washrooms: low plastered walls with a slatted band of air under a wide roof. */
function closed(b: Builder, x: number, y: number, turn: number, w: number, l: number) {
  const f = frame(x, y, turn);
  b.paint('#d8cfbc').post(x, y, turn, w - 0.3, l - 0.3, 2.3); b.paint('#5b4a39').box(x, y, turn, w - 0.5, l - 0.5, 2.3, 2.9);
  b.paint('#54483c'); for (const s of [-1, 1]) { const p = f.at(s * (w / 2 - 0.15), l / 5 * s, 0); b.panel(p[0], p[1], turn + (s * Math.PI) / 2, 0.02, 1.1, 0.02, 2.1, [0.001, 0.001, 0.001, 0.001]); }
  hip(b, f, w / 2 + 0.7, l / 2 + 0.7, 2.95, Math.min(1.8, w * 0.28), '#7d6a52', '#a98d6b');
}

/** An umbrella and two sunbeds with their feet towards the sea. */
function shade(b: Builder, x: number, y: number, turn: number, look: number, far: boolean) {
  const { at, way } = frame(x, y, turn), n = far ? 4 : 8, R = 1.45, Z = 2.05, rim = (k: number): V3 => at(Math.cos((k / n) * Math.PI * 2) * R, Math.sin((k / n) * Math.PI * 2) * R, Z);
  b.paint('#d9d2c0').post(x, y, turn, 0.07, 0.07, 2.5);
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI * 2, o = way(Math.cos(a) * 0.35, Math.sin(a) * 0.35, 0.94), tip = at(0, 0, 2.6);
    b.paint(k % 2 && look < 2 ? '#f3efe4' : ['#2f7f8c', '#c9573d', '#efe7d3', '#d8b25a'][look]).tri(rim(k), rim(k + 1), tip, o); b.tri(rim(k + 1), rim(k), tip, [-o[0], -o[1], -o[2]]);
  }
  for (const s of [-1, 1]) {
    const bed = (u: number, v: number, w: number, d: number, z0: number, z1: number) => { const p = at(s * 1.05 + u, v, 0); b.box(p[0], p[1], turn, w, d, z0, z1); };
    b.paint('#f1ece0'); bed(0, 0.35, 0.62, 1.25, far ? 0 : 0.26, 0.36);
    b.quad(at(s * 1.05 - 0.31, -0.28, 0.36), at(s * 1.05 + 0.31, -0.28, 0.36), at(s * 1.05 + 0.31, -0.9, 0.76), at(s * 1.05 - 0.31, -0.9, 0.76), way(0, 0.55, 0.83));
    b.quad(at(s * 1.05 - 0.31, -0.28, 0.28), at(s * 1.05 + 0.31, -0.28, 0.28), at(s * 1.05 + 0.31, -0.9, 0.7), at(s * 1.05 - 0.31, -0.9, 0.7), way(0, -0.55, -0.83));
    if (!far) { b.paint('#8a6a48'); for (const u of [-0.26, 0.26]) for (const v of [-0.2, 0.9]) bed(u, v, 0.06, 0.06, 0, 0.26); }
  }
}

const EAVES = 4.7, TOP = 5.2;     // of a lodge. Its name hangs between them, see LOW in pavilions.py
/** A restaurant or shop beside the sand: one floor, plaster and timber, glass doors, and a wide flat or thatched roof over a veranda. */
function lodge(b: Builder, ring: V2[], look: number, shops: boolean, far: boolean) {
  const [wall, timber, roof] = [['#e9e2d2', '#7a5b3e', '#a39a8a'], ['#d9c7a4', '#6b4f38', '#9c8259'], ['#cfd8d3', '#8a6b4a', '#7f8a88']][look];
  const n = ring.length, side = ring.map((a, i) => { const c = ring[(i + 1) % n], d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return { a, c, d, u: [(c[0] - a[0]) / d, (c[1] - a[1]) / d], o: [(c[1] - a[1]) / d, -(c[0] - a[0]) / d] }; });
  // The edge of the roof, further out than the wall. Sharp corners are cut short
  const out = (m: number): V2[] => ring.map((p, i) => { const e = side[(i + n - 1) % n].o, f = side[i].o, k = m / Math.max(0.45, 1 + e[0] * f[0] + e[1] * f[1]); return [p[0] + (e[0] + f[0]) * k, p[1] + (e[1] + f[1]) * k]; });
  const edge = out(1.1), inner = out(-0.5), faces = THREE.ShapeUtils.triangulateShape(ring.map(([x, y]) => new THREE.Vector2(x, y)), []);
  side.forEach(({ a, c, d, u, o }, i) => {
    const j = (i + 1) % n, h = Math.atan2(o[0], o[1]);
    b.paint(wall).skirt(a, c, EAVES, [o[0], o[1], 0]);
    b.paint(timber).quad([...edge[i], EAVES], [...edge[j], EAVES], [...edge[j], TOP], [...edge[i], TOP], [o[0], o[1], 0]);
    b.paint('#a5855f', 0.3).quad([...a, EAVES], [...c, EAVES], [...edge[j], EAVES], [...edge[i], EAVES], [0, 0, -1]);
    b.paint(roof).quad([...edge[i], TOP], [...edge[j], TOP], [...inner[j], TOP + 0.35], [...inner[i], TOP + 0.35], [o[0] * 0.3, o[1] * 0.3, 0.95]);
    if (shops || d < 3) return;
    const k = Math.max(1, Math.round(d / 3.4)), w = d / k;
    for (let q = 0; q < k; q++) {
      const s = (q + 0.5) * w, x = a[0] + u[0] * s, y = a[1] + u[1] * s, open = (q + i) % 4 !== 3;
      if (!open) continue;
      b.paint(timber).panel(x, y, h, 0.03, w - 0.5, 0.05, 2.75, PLAIN); b.paint('#33454a', 0.5).panel(x, y, h, 0.06, w - 0.8, 0.12, 2.6, PLAIN);
      if (!far) { b.paint(timber); for (const e of [-1, 1]) b.panel(x + (u[0] * e * (w - 0.8)) / 6, y + (u[1] * e * (w - 0.8)) / 6, h, 0.09, 0.07, 0.1, 2.6, PLAIN); }
    }
  });
  b.paint(roof); for (const t of faces) { const [p, q, r] = t.map((i): V3 => [...inner[i], TOP + 0.35]); b.tri(p, q, r, [0, 0, 1]); }
}

/** The bungy tower at Siloso: four lattice legs, a lift, a covered deck 47 metres up and the walkway that leaves it. */
function tower(b: Builder, x: number, y: number) {
  const H = 47, half = (z: number) => 4.6 - (z / H) * 1.8, STEEL = '#c9ced0', leg = (i: number, z: number): V3 => { const h = half(z); return [x + (i === 0 || i === 3 ? -h : h), y + (i < 2 ? -h : h), z]; };
  const rod = (a: V3, c: V3, r: number) => { const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], s = [-d[1], d[0]], m = Math.hypot(s[0], s[1]) || 1, e = m < 1e-3 ? [1, 0] : [s[0] / m, s[1] / m], g = [-e[1], e[0]]; const P = [[e[0], e[1]], [g[0], g[1]], [-e[0], -e[1]], [-g[0], -g[1]]], steep = Math.abs(d[2]) > m; P.forEach((p, k) => { const q = P[(k + 1) % 4], at = (o: V3, v: number[], w: number): V3 => (steep ? [o[0] + v[0] * r, o[1] + v[1] * r, o[2]] : [o[0] + (w % 2 ? 0 : v[0] * r), o[1] + (w % 2 ? 0 : v[1] * r), o[2] + (w === 1 ? r : w === 3 ? -r : 0)]), l = (k + 1) % 4, v: V3 = steep ? [p[0] + q[0], p[1] + q[1], 0] : [k === 0 || k === 3 ? e[0] : -e[0], k === 0 || k === 3 ? e[1] : -e[1], k < 2 ? 1 : -1], w = Math.hypot(...v); b.quad(at(a, p, k), at(a, q, l), at(c, q, l), at(c, p, k), [v[0] / w, v[1] / w, v[2] / w]); }); };
  const N = 9;
  for (let k = 0; k < N; k++) {
    const z0 = (k * H) / N, z1 = ((k + 1) * H) / N;
    b.paint(k % 2 ? '#c8453a' : STEEL); for (let i = 0; i < 4; i++) rod(leg(i, z0), leg(i, z1), 0.3);
    b.paint(STEEL); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; rod(leg(i, z1), leg(j, z1), 0.13); rod(k % 2 ? leg(i, z0) : leg(j, z0), k % 2 ? leg(j, z1) : leg(i, z1), 0.11); }
  }
  b.paint('#7f8a90').post(x, y, 0, 2.4, 2.4, H);
  // The deck, with a rail, a roof on posts and the board people jump from, on the side of the sea
  b.paint('#5b666b').box(x, y, 0, 9.4, 9.4, H, H + 0.4, true);
  b.paint('#dfe3e3'); for (const [dx, dy, w, d] of [[0, 4.6, 9.2, 0.08], [0, -4.6, 9.2, 0.08], [4.6, 0, 0.08, 9.2], [-4.6, 0, 0.08, 9.2]]) for (const z of [0.95, 1.5]) b.box(x + dx, y + dy, 0, w, d, H + z, H + z + 0.08);
  for (const i of [-1, 1]) for (const j of [-1, 1]) b.box(x + i * 4.3, y + j * 4.3, 0, 0.2, 0.2, H + 0.4, H + 3.6);
  b.paint('#c8453a').box(x, y, 0, 10.4, 10.4, H + 3.6, H + 3.95, true);
  b.paint('#5b666b').box(x - 2.4, y - 6, 0, 1.6, 3, H + 0.1, H + 0.35, true);
}

const open: Open = (city) => {
  let outlines: Promise<V2[][]> | undefined;
  return {
    rings: [260, 1600],
    async block(spots, tile, lod) {
      const rings = spots.some((s) => s.kind >= LODGE) ? await (outlines ??= city.load('lodges.bin').then((s) => { let o = 0; return Array.from(s.o_n, (n) => Array.from({ length: n }, (): V2 => [s.o_xy[o++], s.o_xy[o++]])); })) : [];
      const g = new THREE.Group(), b = new Builder(spots[0].x, spots[0].y), leaves = new Foliage(), far = lod > 0, one = spots.find((s) => s.kind === PALM);
      for (const s of spots) {
        const turn = s.heading, w = tile.p_w[s.i] * STEP, l = tile.p_l[s.i] * STEP, seed = Math.abs(Math.round(s.x * 7 + s.y * 13));
        b.at(s.x, s.y);
        if (s.kind === SHELTER) shelter(b, s.x, s.y, turn, w, l, seed % 3, far);
        else if (s.kind === HUT) hut(b, s.x, s.y, turn, w, l, seed % 3, far);
        else if (s.kind === CLOSED) closed(b, s.x, s.y, turn, w, l);
        else if (s.kind === SHADE) shade(b, s.x, s.y, turn, Math.abs(Math.round((s.x + s.y) / 40)) % 4, far);
        else if (s.kind === LATTICE) lattice(b, rings[tile.p_l[s.i]], far);
        else if (s.kind === FLORAL) floral(b, rings[tile.p_l[s.i]], far);
        else if (s.kind >= LODGE) { lodge(b, rings[tile.p_l[s.i]], seed % 3, tile.p_w[s.i] > 0, far); if (s.kind === TOWER) tower(b, s.x, s.y); }
        else if (s.kind === PALM) palm(b, leaves, s.x, s.y, turn, seed, city.ground(s.x, s.y) - city.ground(one!.x, one!.y), one!, far); // the crowns share one height above the ground, and a beach is flat enough for that
      }
      if (b.size) g.add(b.mesh(await sheet()));
      if (one) g.add(city.stand(leaves.mesh(), one.x, one.y));
      return g;
    },
  };
};
export default open;

/** A coconut palm: a grey stem that bends away from the wind, and a crown of painted fronds. */
function palm(b: Builder, leaves: Foliage, x: number, y: number, turn: number, seed: number, land: number, o: { x: number; y: number }, far: boolean) {
  const tall = 7.5 + (seed % 9) * 0.55, bend = 0.6 + (seed % 5) * 0.4, n = far ? 2 : 5, sides = far ? 3 : 6, dx = Math.sin(turn), dy = Math.cos(turn);
  const at = (t: number, k: number): V3 => { const r = 0.24 - 0.11 * t + (t === 0 ? 0.08 : 0), a = (k / sides) * Math.PI * 2, s = bend * t * t; return [x + dx * s + Math.cos(a) * r, y + dy * s + Math.sin(a) * r, t === 0 ? -0.4 : tall * t]; };
  b.paint(seed % 2 ? '#94877a' : '#857a6c');
  for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) { const a = ((k + 0.5) / sides) * Math.PI * 2; b.quad(at(i / n, k), at(i / n, k + 1), at((i + 1) / n, k + 1), at((i + 1) / n, k), [Math.cos(a), Math.sin(a), 0]); }
  leaves.palm(x + dx * bend - o.x, land + tall - 0.1, -(y + dy * bend - o.y), 3.6 + (seed % 4) * 0.3, turn, FRONDS[seed % FRONDS.length], far ? 9 : 14);
}
