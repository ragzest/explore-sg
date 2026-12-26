import earcut from 'earcut';
import type { Sections } from '../data/schema';
import { offset, type LaneSet } from '../city/traffic/lanes';
import type { Decks } from './decks';
import { Buf, dense, type Lay, type Mesh } from './geometry';
import type { Terrain } from './terrain';

/** Units per metre in public/data/streets. Keep in step with pipeline/streets.py */
const SCALE = 1 / 40;
/** Kinds of street ground. Order follows pipeline/streets.py, where the road is 4 and a red cycling path 5. */
export const STREET = { PATH: 0, PAVEMENT: 1, VERGE: 2, ISLAND: 3, ROAD: 4, CYCLE: 5 } as const;

interface Paint { /** Metres painted, then metres from one dash to the next. */ dash?: [number, number]; wide: number; tint?: number; twin?: boolean; zig?: boolean }
const WHITE = 0, YELLOW = 1, RED = 2;
/** LTA's marking types, in the numbering of pipeline/streets.py. Widths and dashes are the ones LTA lists. */
const PAINT: Record<number, Paint> = {
  1: { wide: 0.15 }, 2: { wide: 0.3 }, 3: { wide: 0.2 }, 4: { wide: 0.1, dash: [2, 6] }, 5: { wide: 0.1, dash: [4, 6] }, 6: { wide: 0.1, dash: [2, 12] },
  7: { wide: 0.1, dash: [1, 2] }, 8: { wide: 0.2, dash: [1, 2] }, 9: { wide: 0.1, dash: [1, 4] }, 10: { wide: 0.15, dash: [2.75, 5.5] }, 11: { wide: 0.2, dash: [0.2, 0.5] },
  12: { wide: 0.1, dash: [1, 2], twin: true }, 13: { wide: 0.1, twin: true }, 14: { wide: 0.1, zig: true },
  15: { wide: 0.1, tint: YELLOW, twin: true }, 16: { wide: 0.15, tint: YELLOW }, 17: { wide: 0.15, tint: YELLOW }, 18: { wide: 0.3, tint: YELLOW },
  19: { wide: 0.1, tint: YELLOW, dash: [1, 2] }, 20: { wide: 0.3, tint: YELLOW, dash: [1, 2] }, 21: { wide: 0.15, tint: YELLOW }, 22: { wide: 0.1, tint: YELLOW, zig: true },
  23: { wide: 0.1, tint: YELLOW, zig: true, twin: true }, 24: { wide: 0.25, dash: [2, 6] }, 25: { wide: 0.2, dash: [4, 6] }, 26: { wide: 0.15, tint: RED }, 27: { wide: 0.4, dash: [0.4, 0.8] }, 28: { wide: 0.6, tint: YELLOW, dash: [0.4, 0.8] },
  /** Tactile tiles at a crossing, 30 cm each, from pipeline/crossings.py. */
  29: { wide: 0.6, tint: YELLOW, dash: [0.285, 0.3] },
};

const flip = (shape: number[][]) => shape.map((t) => t.map((v, i) => (i % 2 ? v : -v)));
const box = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0, x1, y0, x1, y1], [x0, y0, x1, y1, x0, y1]];
// Arrows as triangles in metres, x to the right and y ahead
const AHEAD = [...box(-0.08, -2, 0.08, 0.8), [-0.32, 0.8, 0.32, 0.8, 0, 2]];
const RIGHT = [...box(-0.08, -2, 0.08, 0.5), ...box(-0.08, 0.5, 0.42, 0.8), [0.42, 0.05, 0.95, 0.65, 0.42, 1.25]];
const BEND = [...box(0.08, -0.7, 0.42, -0.4), [0.42, -1.15, 0.95, -0.55, 0.42, 0.05]];
const MERGE = [[-0.5, -2, -0.3, -2, 0.35, 0.9], [-0.5, -2, 0.35, 0.9, 0.15, 0.9], [-0.1, 0.75, 0.7, 0.75, 0.55, 2]];
const ring = (x: number, y: number, out: number, inn: number) => Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6, b = a + Math.PI / 6, p = (r: number, t: number) => [x + r * Math.cos(t), y + r * Math.sin(t)];
  return [[...p(inn, a), ...p(out, a), ...p(out, b)], [...p(inn, a), ...p(out, b), ...p(inn, b)]];
}).flat();
const bar = (x0: number, y0: number, x1: number, y1: number, w = 0.03) => {
  const l = Math.hypot(x1 - x0, y1 - y0), nx = (-(y1 - y0) / l) * w, ny = ((x1 - x0) / l) * w;
  return [[x0 - nx, y0 - ny, x1 - nx, y1 - ny, x1 + nx, y1 + ny], [x0 - nx, y0 - ny, x1 + nx, y1 + ny, x0 + nx, y0 + ny]];
};
// A bicycle seen from its side, 1.3 m long, as it is painted on cycling paths
const BICYCLE = [...ring(-0.4, -0.25, 0.27, 0.21), ...ring(0.4, -0.25, 0.27, 0.21), ...bar(-0.4, -0.25, -0.05, -0.25), ...bar(-0.4, -0.25, -0.17, 0.12), ...bar(-0.05, -0.25, -0.2, 0.25),
  ...bar(-0.05, -0.25, 0.27, 0.12), ...bar(-0.17, 0.12, 0.27, 0.12), ...bar(0.4, -0.25, 0.24, 0.3), ...bar(0.24, 0.3, 0.4, 0.33), ...bar(-0.32, 0.25, -0.1, 0.25, 0.04)];
/** Order follows ARROWS in pipeline/streets.py: A to L, then the bicycle. */
const ARROWS = [
  RIGHT, [...AHEAD, ...flip(BEND)], [...AHEAD, ...BEND], AHEAD, flip(RIGHT), [...RIGHT, ...flip(RIGHT)], flip(MERGE), MERGE,
  [...AHEAD, ...BEND, ...flip(BEND)], [...AHEAD, ...BEND], [...AHEAD, ...BEND], RIGHT, BICYCLE,
];

/** The lanes of a tile: its edges as in data/nav, and where traffic drives on them. */
export interface Used { nav: Sections; lanes: LaneSet[] }

/** Street surfaces of one tile. Everything is relative to the tile centre (ox, oy); heights are metres above the sea. */
export function buildStreets(s: Sections, land: Terrain, decks: Decks, ox: number, oy: number, used?: Used) {
  const lay: Lay = (x, y) => land.at(x + ox, y + oy), detail = new Marks(), high = new Marks();
  if (used) wear(used, edges(s), lay, detail, high, land, decks, ox, oy); // first, so that everything else is drawn over it
  channels(s, lay, detail);
  return { ground: surfaces(s, land, ox, oy), kerbs: kerbs(s, lay), detail: detail.done(), ...markings(s, lay, land, decks, ox, oy, high) };
}

function surfaces(s: Sections, land: Terrain, ox: number, oy: number): Mesh {
  const P = new Buf(new Float32Array(3 << 14)), K = new Buf(new Uint8Array(1 << 14));
  const X = [2, 3, 1, 0, 5, 4].map((kind) => ({ kind, x: new Buf(new Uint32Array(3 << 12)) })); // painted in this order
  let v = 0;
  for (const name of ['p', 'a']) {
    const xy = s[`${name}_xy`], counts = s[`${name}_n`], rings = s[`${name}_rings`];
    let c = 0, r = 0;
    for (let i = 0; i < rings.length; i++) {
      const flat: number[] = [], holes: number[] = [], kind = name === 'a' ? STREET.ROAD : s.p_kind[i], out = X.find((q) => q.kind === kind)!.x;
      for (let k = 0; k < rings[i]; k++) {
        if (k) holes.push(flat.length / 2);
        for (let n = counts[r++] * 2; n > 0; n--) flat.push(xy[c++] * SCALE);
      }
      const tri = earcut(flat, holes), parts: number[][] = [];
      for (let t = 0; t < tri.length; t += 3) {
        const p = tri[t] * 2, q = tri[t + 1] * 2, w = tri[t + 2] * 2;
        const area = (flat[q] - flat[p]) * (flat[w + 1] - flat[p + 1]) - (flat[w] - flat[p]) * (flat[q + 1] - flat[p + 1]);
        if (!area) continue;
        const [a, b] = area < 0 ? [w, q] : [q, w];
        parts.push([flat[p] + ox, flat[p + 1] + oy, flat[a] + ox, flat[a + 1] + oy, flat[b] + ox, flat[b + 1] + oy]);
      }
      land.drape(parts, (g) => {
        for (let j = 0; j < g.length; j += 3) { P.push(g[j] - ox, g[j + 2], oy - g[j + 1]); K.push(kind); if (j > 3 && (g[j - 3] - g[0]) * (g[j + 1] - g[1]) - (g[j] - g[0]) * (g[j - 2] - g[1]) > 3e-3) out.push(v, v + j / 3 - 1, v + j / 3); } // slivers thinner than rounding are left out
        v += g.length / 3;
      });
    }
  }
  const index = new Uint32Array(X.reduce((n, q) => n + q.x.n, 0));
  let at = 0;
  for (const { x } of X) { index.set(x.done(), at); at += x.n; }
  return { position: P.done(), aKind: K.done(), index };
}

/** Unit normals to the left of a line at each point, stretched to keep corners square. */
function sides(xy: ArrayLike<number>, closed = false) {
  const n = xy.length / 2, out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const p = i ? i - 1 : closed ? n - 2 : 0, q = i < n - 1 ? i + 1 : closed ? 1 : n - 1;
    let ax = xy[i * 2] - xy[p * 2], ay = xy[i * 2 + 1] - xy[p * 2 + 1], bx = xy[q * 2] - xy[i * 2], by = xy[q * 2 + 1] - xy[i * 2 + 1];
    const a = Math.hypot(ax, ay), b = Math.hypot(bx, by);
    if (a) { ax /= a; ay /= a; }
    if (b) { bx /= b; by /= b; }
    if (!a) { ax = bx; ay = by; }
    if (!b) { bx = ax; by = ay; }
    const mx = -(ay + by), my = ax + bx, l = Math.hypot(mx, my) || 1, k = 1 / Math.max(0.6, (mx * -ay + my * ax) / l);
    out[i * 2] = (mx / l) * k; out[i * 2 + 1] = (my / l) * k;
  }
  return out;
}

/** True for each kerb segment that LTA paints black and white: round islands and medians, and in tight bends. Where the paint really is, is not recorded. */
function painted(lines: { xy: ArrayLike<number>; shut: boolean }[]) {
  const CELL = 10, STEP = 6, grid = new Map<number, number[]>(), key = (x: number, y: number) => Math.floor(x / CELL) * 4096 + Math.floor(y / CELL);
  const each = (xy: ArrayLike<number>, go: (x: number, y: number, dx: number, dy: number, l: number, k: number) => void) => {
    for (let k = 2; k < xy.length; k += 2) {
      const dx = xy[k] - xy[k - 2], dy = xy[k + 1] - xy[k - 1], l = Math.hypot(dx, dy);
      if (l) go(xy[k - 2], xy[k - 1], dx / l, dy / l, l, k / 2);
    }
  };
  for (const { xy } of lines) each(xy, (x, y, dx, dy, l) => {
    for (let n = Math.ceil(l / STEP), i = 0; i < n; i++) {
      const t = ((i + 0.5) * l) / n, px = x + dx * t, py = y + dy * t, c = key(px, py), at = grid.get(c);
      if (at) at.push(px, py, dx, dy); else grid.set(c, [px, py, dx, dy]);
    }
  });
  /** The road is on the left of a kerb, so a median has another kerb close by on the right that runs the other way. */
  const median = (x: number, y: number, dx: number, dy: number) => {
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
      const at = grid.get(key(x + i * CELL, y + j * CELL));
      if (at) for (let k = 0; k < at.length; k += 4) {
        const ex = at[k] - x, ey = at[k + 1] - y, right = ex * dy - ey * dx;
        if (dx * at[k + 2] + dy * at[k + 3] < -0.8 && right > 0.3 && right < 7 && Math.abs(ex * dx + ey * dy) < 4) return true;
      }
    }
    return false;
  };
  return lines.map(({ xy, shut }) => {
    const out = new Uint8Array(xy.length / 2), long: number[] = [0], way: number[] = [0];
    let round = 0, last = NaN;
    each(xy, (_x, _y, dx, dy, l, k) => {
      const a = Math.atan2(dy, dx), turn = Number.isNaN(last) ? 0 : Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last)));
      last = a; round += l; long[k] = l; way[k] = turn;
    });
    if (shut && round < 160) return out.fill(1);
    // A bend is where the line turns by 1 rad in less than 30 m, or both ends of a short piece turn
    each(xy, (x, y, dx, dy, l, k) => { out[k] = +((l < 8 && ((way[k] || 0) + (way[k + 1] || 0)) / 2 > l / 30) || median(x + (dx * l) / 2, y + (dy * l) / 2, dx, dy)); });
    // Paint does not stop for a single short piece
    for (let k = 2; k < out.length - 1; k++) if (!out[k] && out[k - 1] && out[k + 1] && long[k] < 8) out[k] = 1;
    return out;
  });
}

/** A raised kerbstone along the edge of the road: the face towards the traffic, the top, and the back. */
function kerbs(s: Sections, lay: Lay): Mesh {
  const P = new Buf(new Float32Array(3 << 15)), N = new Buf(new Int8Array(4 << 15)), R = new Buf(new Float32Array(1 << 15)), X = new Buf(new Uint32Array(6 << 15));
  const HIGH = 0.13, WIDE = 0.2, lines: { xy: ArrayLike<number>; shut: boolean }[] = [];
  let c = 0, v = 0;
  for (let i = 0; i < s.k_n.length; i++) {
    const raw: number[] = [];
    for (let k = s.k_n[i] * 2; k > 0; k--) raw.push(s.k_xy[c++] * SCALE);
    const m = raw.length;
    lines.push({ xy: dense(raw, 30), shut: raw[0] === raw[m - 2] && raw[1] === raw[m - 1] });
  }
  const paint = painted(lines);
  lines.forEach(({ xy, shut }, i) => {
    const n = sides(xy, shut), on = paint[i], last = xy.length / 2 - 1;
    let run = 0;
    for (let k = 0; k <= last; k++) {
      const x = xy[k * 2], y = xy[k * 2 + 1], nx = n[k * 2], ny = n[k * 2 + 1], bx = x - nx * WIDE, by = y - ny * WIDE, z = lay(x, y), l = Math.hypot(nx, ny) || 1;
      const u = (nx / l) * 120, w = (-ny / l) * 120;
      if (k) run += Math.hypot(x - xy[k * 2 - 2], y - xy[k * 2 - 1]);
      const ring = (tint: number) => {
        P.push(x, z - 0.05, -y, x, z + HIGH, -y, x, z + HIGH, -y, bx, z + HIGH, -by, bx, z + HIGH, -by, bx, z - 0.05, -by);
        N.push(u, 20, w, 0, u, 40, w, 0, 0, 127, 0, 0, 0, 127, 0, 0, -u, 20, -w, 0, -u, 20, -w, 0);
        const r = tint ? run : -1;
        R.push(r, r, r, r, r, r);
        v += 6;
      };
      ring(on[k || 1]);
      if (k) for (const e of [0, 2, 4]) X.push(v + e - 12, v + e - 6, v + e - 11, v + e - 11, v + e - 6, v + e - 5);
      if (k && k < last && on[k] !== on[k + 1]) ring(on[k + 1]);
    }
  });
  return { position: P.done(), normal: N.done(), aRun: R.done(), index: X.done() };
}

/** The concrete channel along each kerb, with a grating every so often. Where the gratings really are is not recorded. */
function channels(s: Sections, lay: Lay, out: Marks) {
  const WIDE = 0.32, BARS = 9;
  let c = 0;
  for (let i = 0; i < s.k_n.length; i++) {
    const raw: number[] = [];
    for (let k = s.k_n[i] * 2; k > 0; k--) raw.push(s.k_xy[c++] * SCALE);
    const m = raw.length, xy = dense(raw, 30), n = sides(xy, raw[0] === raw[m - 2] && raw[1] === raw[m - 1]);
    let long = 0;
    for (let k = 2; k < xy.length; k += 2) long += Math.hypot(xy[k] - xy[k - 2], xy[k + 1] - xy[k - 1]);
    if (long < 12) continue;
    const mid = Float32Array.from(xy, (q, k) => q + (n[k] * WIDE) / 2), z = Array.from({ length: mid.length / 2 }, (_, k) => lay(mid[k * 2], mid[k * 2 + 1]));
    out.line(mid, z, WIDE / 2, undefined, 4);
    let at = 0, next = 6 + (Math.abs(raw[0] * 7 + raw[1] * 3) % 8);
    for (let k = 2; k < mid.length; k += 2) {
      const dx = mid[k] - mid[k - 2], dy = mid[k + 1] - mid[k - 1], l = Math.hypot(dx, dy);
      for (; l > 2.4 && next < at + l - 1.2; next += 18) {
        const t = (next - at) / l;
        if (t * l < 1.2) continue;
        const x = mid[k - 2] + dx * t, y = mid[k - 1] + dy * t, ex = dx / l, ey = dy / l, h = lay(x, y);
        const bar = (a: number, b: number, w: number, tint: number) => { const p = [a, -w, b, -w, b, w, a, w]; out.shape(p.map((_, j) => (j % 2 ? y + p[j - 1] * ey + p[j] * ex : x + p[j] * ex - p[j + 1] * ey)), [h, h, h, h], tint); };
        bar(-0.48, 0.48, 0.17, 5);
        for (let j = 0; j < BARS; j++) { const u = -0.42 + (j * 0.84) / (BARS - 1); bar(u - 0.028, u + 0.028, 0.13, 3); }
      }
      at += l;
    }
  }
}

/** How far a strip may reach to either side of the line from (ax, ay) to (bx, by) before it meets a kerb. */
type Reach = (ax: number, ay: number, bx: number, by: number, most: number) => [left: number, right: number];
function edges(s: Sections): Reach {
  const CELL = 6, cells = new Map<number, number[]>(), key = (i: number, j: number) => (i + 512) * 1024 + j + 512;
  for (let i = 0, c = 0; i < s.k_n.length; i++) {
    const raw: number[] = [];
    for (let k = s.k_n[i] * 2; k > 0; k--) raw.push(s.k_xy[c++] * SCALE);
    const xy = dense(raw, 2);
    for (let k = 0; k < xy.length; k += 2) { const q = key(Math.floor(xy[k] / CELL), Math.floor(xy[k + 1] / CELL)), l = cells.get(q); if (l) l.push(xy[k], xy[k + 1]); else cells.set(q, [xy[k], xy[k + 1]]); }
  }
  return (ax, ay, bx, by, most) => {
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, out: [number, number] = [most, most];
    for (let i = Math.floor((Math.min(ax, bx) - most) / CELL); i <= Math.floor((Math.max(ax, bx) + most) / CELL); i++) for (let j = Math.floor((Math.min(ay, by) - most) / CELL); j <= Math.floor((Math.max(ay, by) + most) / CELL); j++) {
      const p = cells.get(key(i, j));
      if (p) for (let k = 0; k < p.length; k += 2) {
        const x = p[k] - ax, y = p[k + 1] - ay, along = x * ux + y * uy, side = ux * y - uy * x;
        if (along < -1 || along > l + 1) continue;
        if (side > 0) out[0] = Math.min(out[0], side); else out[1] = Math.min(out[1], -side);
      }
    }
    return out;
  };
}

/** What traffic leaves on the asphalt: a strip along every lane that the shader fills with tyre tracks, oil, patches and cracks. */
function wear({ nav, lanes }: Used, reach: Reach, lay: Lay, low: Marks, high: Marks, land: Terrain, decks: Decks, ox: number, oy: number) {
  const CAR = 1, BRIDGE = 16, HALF = 1.5, STEP = 8, at: Lay = (x, y) => land.at(x, y);
  for (let i = 0, c = 0; i < nav.e_n.length; i++) {
    const n = nav.e_n[i], p = Float32Array.from(nav.e_xy.subarray(c, (c += n * 2)) as ArrayLike<number>, (v) => v / 10), flags = nav.e_flags[i], level = nav.e_level[i] - 5, set = lanes[i];
    if (!set || !(flags & CAR) || level < 0) continue;
    const d = [0], up = level > 0 || (flags & BRIDGE) > 0;
    for (let k = 1; k < n; k++) d.push(d[k - 1] + Math.hypot(p[k * 2] - p[k * 2 - 2], p[k * 2 + 1] - p[k * 2 - 1]));
    const long = d[n - 1], m = Math.max(2, Math.ceil(long / STEP) + 1);
    if (long < 4) continue;
    for (const way of [1, -1]) for (let l = (way > 0 ? set.ahead : set.back).length - 1; l >= 0; l--) {
      const xy: number[] = [];
      for (let k = 0, j = 1; k < m; k++) {
        const s = (long * k) / (m - 1);
        while (j < n - 1 && d[j] < s) j++;
        const t = (s - d[j - 1]) / (d[j] - d[j - 1] || 1), dx = p[j * 2] - p[j * 2 - 2], dy = p[j * 2 + 1] - p[j * 2 - 1], q = Math.hypot(dx, dy) || 1, o = offset(set, way, l, way > 0 ? s : long - s, long);
        xy.push(p[j * 2 - 2] + dx * t - (dy / q) * o, p[j * 2 - 1] + dy * t + (dx / q) * o);
      }
      // The road may run up an embankment on the way: a new strip where it leaves the ground
      const side = sides(xy), seed = (i * 7 + l * 3 + way) % 97, deck = Array.from({ length: m }, (_, k) => {
        const a = Math.max(0, k - 1) * 2, b = Math.min(m - 1, k + 1) * 2;
        return decks.top(xy[k * 2] + ox, xy[k * 2 + 1] + oy, xy[b] - xy[a], xy[b + 1] - xy[a + 1], up ? Math.max(1, level) : 0, at);
      });
      const wide = new Float32Array(m * 2).fill(HALF);
      for (let k = 1; k < m; k++) {
        const free = reach(xy[k * 2 - 2], xy[k * 2 - 1], xy[k * 2], xy[k * 2 + 1], HALF);
        for (const j of [k - 1, k]) for (const e of [0, 1]) wide[j * 2 + e] = Math.min(wide[j * 2 + e], Math.max(0.05, free[e]));
      }
      for (let from = 0, k = 1; k <= m; k++) {
        const raised = deck[from] !== null;
        if (k < m && (deck[k] !== null) === raised) continue;
        const z: number[] = [];
        for (let j = from; j < k; j++) for (const e of [HALF, -HALF]) z.push(deck[j] ?? lay(xy[j * 2] + side[j * 2] * e, xy[j * 2 + 1] + side[j * 2 + 1] * e));
        if (k - from > 1 && (raised || !up)) (raised ? high : low).strip(xy.slice(from * 2, k * 2), z, side.subarray(from * 2, k * 2), wide.subarray(from * 2, k * 2), seed + 128 * Math.floor((long * (k - 1 - from)) / (m - 1)), 6);
        from = k;
      }
    }
  }
}

class Marks {
  P = new Buf(new Float32Array(3 << 14)); O = new Buf(new Float32Array(2 << 14)); M = new Buf(new Float32Array(4 << 14)); X = new Buf(new Uint32Array(6 << 13));
  v = 0;
  /** aRoad = metres along, half width with its side as the sign, packed dash, tint. The width is finished in the shader. */
  line(xy: ArrayLike<number>, z: ArrayLike<number>, half: number, dash: [number, number] | undefined, tint: number) {
    const n = sides(xy, xy.length > 6 && xy[0] === xy[xy.length - 2] && xy[1] === xy[xy.length - 1]), code = dash ? Math.round(dash[0] * 20) + Math.round(dash[1] * 20) * 256 : 0;
    let u = 0;
    for (let i = 0; i < xy.length / 2; i++) {
      if (i) u += Math.hypot(xy[i * 2] - xy[i * 2 - 2], xy[i * 2 + 1] - xy[i * 2 - 1]);
      for (const side of [1, -1]) {
        this.P.push(xy[i * 2], z[i], -xy[i * 2 + 1]);
        this.O.push(n[i * 2] * side, -n[i * 2 + 1] * side);
        this.M.push(u, half * side, code, tint);
      }
      if (i) this.X.push(this.v - 2, this.v - 1, this.v, this.v, this.v - 1, this.v + 1);
      this.v += 2;
    }
  }
  /** A strip with a height and a width for each side, and `code` where a line has its dash. */
  strip(xy: ArrayLike<number>, z: number[], n: Float32Array, half: Float32Array, code: number, tint: number) {
    for (let i = 0, u = 0; i < xy.length / 2; i++) {
      if (i) u += Math.hypot(xy[i * 2] - xy[i * 2 - 2], xy[i * 2 + 1] - xy[i * 2 - 1]);
      for (const side of [1, -1]) {
        this.P.push(xy[i * 2], z[i * 2 + (side < 0 ? 1 : 0)], -xy[i * 2 + 1]);
        this.O.push(n[i * 2] * side, -n[i * 2 + 1] * side);
        this.M.push(u, half[i * 2 + (side < 0 ? 1 : 0)] * side, code, tint);
      }
      if (i) this.X.push(this.v - 2, this.v - 1, this.v, this.v, this.v - 1, this.v + 1);
      this.v += 2;
    }
  }
  /** A shape with fixed corners, such as an arrow. */
  shape(p: number[], z: number[], tint: number) {
    for (let i = 0; i < z.length; i++) { this.P.push(p[i * 2], z[i], -p[i * 2 + 1]); this.O.push(0, 0); this.M.push(0, 1, 0, tint); }
    for (let i = 2; i < z.length; i++) this.X.push(this.v, this.v + i - 1, this.v + i);
    this.v += z.length;
  }
  done(): Mesh { return { position: this.P.done(), aOff: this.O.done(), aRoad: this.M.done(), index: this.X.done() }; }
}

/** A line that swings from side to side in even steps of about 90 cm, whatever points the surveyed line has. */
export function zigzag(raw: number[]) {
  const d = [0], n = raw.length / 2;
  for (let k = 1; k < n; k++) d.push(d[k - 1] + Math.hypot(raw[k * 2] - raw[k * 2 - 2], raw[k * 2 + 1] - raw[k * 2 - 1]));
  const long = d[n - 1], many = Math.max(2, Math.round(long / 0.9)), at = (s: number) => {
    let j = 1;
    while (j < n - 1 && d[j] < s) j++;
    const t = Math.max(0, Math.min(1, (s - d[j - 1]) / (d[j] - d[j - 1] || 1)));
    return [raw[j * 2 - 2] + (raw[j * 2] - raw[j * 2 - 2]) * t, raw[j * 2 - 1] + (raw[j * 2 + 1] - raw[j * 2 - 1]) * t];
  };
  // The mean over 3 m to both sides takes out any swing that is in the survey itself
  const even: number[] = [];
  for (let k = 0; k <= many; k++) {
    const s = (long * k) / many, r = Math.min(3, s, long - s);
    let x = 0, y = 0;
    for (let q = -6; q <= 6; q++) { const p = at(s + (r * q) / 6); x += p[0] / 13; y += p[1] / 13; }
    even.push(x, y);
  }
  const side = sides(even);
  return Float32Array.from(even, (q, k) => q + side[k] * ((k >> 1) % 2 ? 0.17 : -0.17));
}

function markings(s: Sections, lay: Lay, land: Terrain, decks: Decks, ox: number, oy: number, high: Marks) {
  const low = new Marks(), at: Lay = (x, y) => land.at(x, y);
  const top = (x: number, y: number, dx: number, dy: number) => {
    // Along the road or across it, before any other deck there, which may be a bridge overhead
    for (const [ex, ey, level] of [[dx, dy, 1], [dx, dy], [-dy, dx, 1], [-dy, dx], [0, 0]]) { const h = decks.top(x + ox, y + oy, ex, ey, level, at); if (h !== null) return h; }
    return null;
  };
  let c = 0;
  for (let i = 0; i < s.m_n.length; i++) {
    const raw: number[] = [], p = PAINT[s.m_style[i]], up = s.m_up[i] === 1;
    for (let k = s.m_n[i] * 2; k > 0; k--) raw.push(s.m_xy[c++] * SCALE);
    if (!p) continue;
    let xy = dense(raw, up ? 10 : 30);
    if (p.zig) xy = zigzag(raw);
    const z: number[] = [], m = xy.length / 2;
    let lost = false;
    for (let k = 0; k < m; k++) {
      const x = xy[k * 2], y = xy[k * 2 + 1], a = Math.max(0, k - 1) * 2, b = Math.min(m - 1, k + 1) * 2;
      const h: number | null = up ? top(x, y, xy[b] - xy[a], xy[b + 1] - xy[a + 1]) : lay(x, y);
      if (h === null || (up && k && Math.abs(h - z[k - 1]) > 0.3 + 0.12 * Math.hypot(x - xy[k * 2 - 2], y - xy[k * 2 - 1]))) lost = true; // off the deck, or half on another one
      z.push(h ?? 0);
    }
    if (lost) continue;
    const out = up ? high : low;
    if (!p.twin) { out.line(xy, z, p.wide / 2, p.dash, p.tint ?? WHITE); continue; }
    const n = sides(xy);
    for (const side of p.zig ? [0.15, -0.15] : [0.1, -0.1]) out.line(Float32Array.from(xy, (q, k) => q + n[k] * side), z, p.wide / 2, p.dash, p.tint ?? WHITE);
  }
  for (let i = 0; i < s.g_turn.length; i++) {
    const x = s.g_xy[i * 2] * SCALE, y = s.g_xy[i * 2 + 1] * SCALE, a = s.g_turn[i] / 1000, sin = Math.sin(a), cos = Math.cos(a), up = s.g_up[i] === 1;
    const base = up ? top(x, y, sin, cos) : 0;
    if (base === null) continue;
    for (const t of ARROWS[s.g_type[i]] ?? AHEAD) {
      const p: number[] = [], z: number[] = [];
      for (let k = 0; k < 6; k += 2) { const px = x + t[k] * cos + t[k + 1] * sin, py = y - t[k] * sin + t[k + 1] * cos; p.push(px, py); z.push(up ? base : lay(px, py)); }
      (up ? high : low).shape(p, z, WHITE);
    }
  }
  for (let i = 0; i < s.z_xy.length; i += 8) {
    const p = Array.from(s.z_xy.slice(i, i + 8) as ArrayLike<number>, (q) => q * SCALE);
    low.shape(p, [0, 2, 4, 6].map((k) => lay(p[k], p[k + 1])), WHITE);
  }
  return { marks: low.done(), deckMarks: high.done() };
}
export type StreetData = ReturnType<typeof buildStreets>;
