import type { Builder, Uv } from '../build';
import { CELL } from '../sheet';
import { cross, sub, tiled, unit, type P3 } from './surface';

/**
 * A block of the condominium: four floors with peach walls and white bays, and a steep roof of red tiles with a pyramid behind each
 * gable. Its outline is mapped, the rest is read off photographs. u runs along the building, v across, z up from its ground.
 */
export interface Home { x: number; y: number; /** Direction of the long side, clockwise from north. */ heading: number; long: number; wide: number; /** How much higher the land is where it is highest. */ up: number }
const PEACH = '#dcb18f', PALE = '#e8c6a6', WHITE = '#f1ede6', TILE = '#cd6c5e', RIDGE = '#b9553f', FRAME = '#1d4a45', GLASS = '#3a5a60', DARK = '#2b2a2c', SLAB = '#d8a27c', RAIL = '#5a4038';
const AWNINGS = ['#6d1f2c', '#2a2527', '#7c2734', '#3a3032'];
const FLOOR = 3.1, FLOORS = 4, BAY = 9.4, OUT = 0.35, EAVES = FLOORS * FLOOR + 0.35, PITCH = 0.84;
/** The rows of tiles in the shared picture are 5 cm of a wall. On a roof they stand for courses of 34 cm. */
const ROOF: Uv = CELL.tiles;

export function condo(b: Builder, h: Home, lod: number) {
  const s = Math.sin(h.heading), c = Math.cos(h.heading), L = h.long / 2, W = h.wide / 2, near = lod === 0;
  b.at(h.x, h.y);
  const p = (u: number, v: number, z: number): P3 => [h.x + s * u + c * v, h.y + c * u - s * v, z + h.up], d = (u: number, v: number, z: number): P3 => [s * u + c * v, c * u - s * v, z];
  let seed = Math.abs(Math.round(h.x * 7 + h.y * 3)) % 9973 + 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const face = (...q: P3[]) => { const n = unit(cross(sub(q[1], q[0]), sub(q[2], q[0]))); return n[2] < 0 ? ([-n[0], -n[1], -n[2]] as P3) : n; };
  const slope = (...q: P3[]) => { const n = face(...q); if (lod < 2) tiled(b, q, n, ROOF, 5.2, 10.8); else for (let k = 2; k < q.length; k++) b.tri(q[0], q[k - 1], q[k], n); };

  // ---- walls, a base that follows the land, and one white bay under each gable
  const m = Math.max(2, Math.round(h.long / 25)), step = h.long / m, mids = Array.from({ length: m }, (_, i) => -L + step * (i + 0.5));
  const side = (a: [number, number], e: [number, number], n: P3, col: string, z0: number, z1: number) => {
    const q = p(...a, 0), r = p(...e, 0);
    b.paint(col);
    if (z0 <= 0) { b.skirt([q[0], q[1]], [r[0], r[1]], 0.4 + h.up, n); z0 = 0.4; }
    b.quad(p(...a, z0), p(...e, z0), p(...e, z1), p(...a, z1), n);
  };
  const iu = L - OUT, iv = W - OUT, bay = Math.min(BAY, step * 0.45) / 2;
  for (const k of [-1, 1]) {
    side([-iu, k * iv], [iu, k * iv], d(0, k, 0), PEACH, 0, EAVES);
    side([k * iu, -iv], [k * iu, iv], d(k, 0, 0), PEACH, 0, EAVES);
    for (const u of mids) {
      side([u - bay, k * W], [u + bay, k * W], d(0, k, 0), WHITE, 0, EAVES);
      for (const e of [-1, 1]) side([u + e * bay, k * iv], [u + e * bay, k * W], d(e, 0, 0), WHITE, 0, EAVES);
    }
  }
  // Bands between the floors
  if (lod < 2) for (let f = 1; f < FLOORS; f++) for (const k of [-1, 1]) {
    const z = f * FLOOR, strip = (a: P3, e: P3, n: P3, out: P3, col: string) => { b.paint(col); const o = (q: P3, up: number): P3 => [q[0] + out[0], q[1] + out[1], q[2] + up]; b.quad(o(a, 0), o(e, 0), o(e, 0.22), o(a, 0.22), n); b.quad(o(a, 0.22), o(e, 0.22), [e[0], e[1], e[2] + 0.22], [a[0], a[1], a[2] + 0.22], [0, 0, 1]); };
    strip(p(-iu, k * iv, z), p(iu, k * iv, z), d(0, k, 0), d(0, k * 0.08, 0), SLAB);
    strip(p(k * iu, -iv, z), p(k * iu, iv, z), d(k, 0, 0), d(k * 0.08, 0, 0), SLAB);
  }

  // ---- windows. `on` puts something flat on a wall: a along it, z up, `out` in front of it
  type Wall = (a: number, z: number, out: number) => P3;
  const on = (w: Wall, n: P3, a0: number, a1: number, z0: number, z1: number, out: number, col: string, shine = 0) => { b.paint(col, shine); b.quad(w(a0, z0, out), w(a1, z0, out), w(a1, z1, out), w(a0, z1, out), n); };
  const window = (w: Wall, n: P3, a: number, wide: number, z0: number, z1: number) => {
    const lit = rnd() < 0.3 ? 0.5 : 0;
    on(w, n, a - wide / 2, a + wide / 2, z0, z1, 0.03, FRAME);
    if (lod > 1) return;
    const panes = Math.max(1, Math.round(wide / 0.75)), pw = (wide - 0.08) / panes;
    for (let i = 0; i < panes; i++) on(w, n, a - wide / 2 + 0.08 + i * pw, a - wide / 2 + (i + 1) * pw, z0 + 0.08, z1 - 0.08, 0.05, rnd() < 0.35 ? '#b9b4a4' : GLASS, lit);
    if (near) { on(w, n, a - wide / 2 - 0.12, a + wide / 2 + 0.12, z0 - 0.12, z0, 0.1, PALE); on(w, n, a - wide / 2 - 0.12, a + wide / 2 + 0.12, z1, z1 + 0.14, 0.08, PALE); }
  };
  /** Glass doors in the shade of a balcony, its rail, and now and then an awning. */
  const balcony = (w: Wall, n: P3, a: number, wide: number, z: number) => {
    on(w, n, a - wide / 2, a + wide / 2, z + 0.25, z + 2.75, 0.03, DARK);
    if (lod > 1) return;
    for (let i = 0; i < 4; i++) on(w, n, a - wide / 2 + 0.25 + i * (wide - 0.4) / 4, a - wide / 2 + 0.1 + (i + 1) * (wide - 0.4) / 4, z + 0.3, z + 2.45, 0.05, i % 2 ? GLASS : '#36525a', rnd() < 0.3 ? 0.45 : 0);
    const lip = (z0: number, z1: number, col: string) => { on(w, n, a - wide / 2 - 0.1, a + wide / 2 + 0.1, z0, z1, 0.32, col); b.quad(w(a - wide / 2 - 0.1, z1, 0), w(a + wide / 2 + 0.1, z1, 0), w(a + wide / 2 + 0.1, z1, 0.32), w(a - wide / 2 - 0.1, z1, 0.32), [0, 0, 1]); b.quad(w(a - wide / 2 - 0.1, z0, 0), w(a + wide / 2 + 0.1, z0, 0), w(a + wide / 2 + 0.1, z0, 0.32), w(a - wide / 2 - 0.1, z0, 0.32), [0, 0, -1]); };
    lip(z, z + 0.24, WHITE); lip(z + 1.12, z + 1.18, RAIL);
    if (near) for (let i = 0; i <= wide / 0.16; i++) on(w, n, a - wide / 2 + i * 0.16, a - wide / 2 + i * 0.16 + 0.035, z + 0.24, z + 1.12, 0.3, RAIL);
    if (rnd() < 0.45) { const x0 = a - wide / 2, x1 = a + wide / 2, q: [P3, P3, P3, P3] = [w(x0, z + 2.05, 1.05), w(x1, z + 2.05, 1.05), w(x1, z + 2.75, 0.05), w(x0, z + 2.75, 0.05)], up = face(...q); b.paint(AWNINGS[Math.floor(rnd() * 4)]); b.quad(...q, up); b.quad(...q, [-up[0], -up[1], -up[2]]); }
  };
  for (const k of [-1, 1]) {
    const n = d(0, k, 0), wall: Wall = (a, z, out) => p(a, k * (iv + out), z), bayWall: Wall = (a, z, out) => p(a, k * (W + out), z);
    for (const u of mids) for (let f = 0; f < FLOORS; f++) {
      const z = f * FLOOR;
      for (const e of [-1, 1]) if (f === FLOORS - 1 || rnd() < 0.2) balcony(bayWall, n, u + e * bay * 0.48, bay * 0.78, z); else window(bayWall, n, u + e * bay * 0.48, bay * 0.6, z + 0.75, z + 2.45);
      const gap = step / 2 - bay;
      for (const e of [-1, 1]) for (const [at, wide] of [[0.24, 1.6], [0.62, 1.05], [0.87, 1.05]]) window(wall, n, u + e * (bay + gap * at), wide, z + (wide > 1.5 ? 0.6 : 1), z + 2.4);
    }
    const nu = d(k, 0, 0), end: Wall = (a, z, out) => p(k * (iu + out), a, z);
    for (let f = 0; f < FLOORS; f++) for (const a of [-0.8, -0.56, -0.3, 0.3, 0.56, 0.8]) window(end, nu, a * iv, 1.3, f * FLOOR + 0.95, f * FLOOR + 2.4);
  }

  // ---- roofs of tiles along the walls under the top floor, open where the bays stand
  const T = 3 * FLOOR + 0.1;
  if (lod < 2) {
    const lean = (a: P3, e: P3, n: P3, s0: P3, s1: P3) => { // from the wall down and out, with a dark underside
      const lo = (q: P3, t: P3): P3 => [q[0] + n[0] * 0.95 + t[0], q[1] + n[1] * 0.95 + t[1], q[2] - 0.62], q: P3[] = [lo(a, s0), lo(e, s1), e, a];
      b.paint(TILE); slope(...q); const up = face(...q); b.paint('#a9543f'); b.quad(q[0], q[1], q[2], q[3], [-up[0], -up[1], -up[2]]);
    };
    const O: P3 = [0, 0, 0];
    for (const k of [-1, 1]) {
      const n = d(0, k, 0);
      for (let i = 0; i <= m; i++) { const a = i ? mids[i - 1] + bay : -iu, e = i < m ? mids[i] - bay : iu; lean(p(a, k * iv, T), p(e, k * iv, T), n, i ? O : d(-0.95, 0, 0), i < m ? O : d(0.95, 0, 0)); }
      lean(p(k * iu, -iv, T), p(k * iu, iv, T), d(k, 0, 0), d(0, -0.95, 0), d(0, 0.95, 0));
    }
  }

  // ---- the roof: a hipped one over the whole block, a pyramid behind each gable, and the gables
  const E = 1.05, low = EAVES - 0.35, R = low + (W + E) * PITCH * 0.44, top = low + 8, hip = (W + E) * 0.95;
  b.paint(TILE);
  for (const k of [-1, 1]) {
    slope(p(-L - E, k * (W + E), low), p(L + E, k * (W + E), low), p(L + E - hip, 0, R), p(-L - E + hip, 0, R));
    slope(p(k * (L + E), -W - E, low), p(k * (L + E), W + E, low), p(k * (L + E - hip), 0, R));
  }
  b.paint('#cfa07e'); b.quad(p(-L - E, -W - E, low), p(L + E, -W - E, low), p(L + E, W + E, low), p(-L - E, W + E, low), [0, 0, -1]); // under the eaves
  const half = Math.min(step * 0.44, W * 0.74);
  for (const u of mids) for (const k of [-1, 1]) {
    const v0 = k * (W + E * 0.6), v1 = k * Math.max(0.2, W + E * 0.6 - half * 2), v = (v0 + v1) / 2, foot = low + 0.35, tip = p(u, v, top + 0.4);
    const q = [p(u - half, v0, foot), p(u + half, v0, foot), p(u + half, v1, foot), p(u - half, v1, foot)];
    b.paint(TILE); q.forEach((a, i) => slope(a, q[(i + 1) % 4], tip));
    // The gable: a peach triangle in front of the pyramid, under its own little roof that runs back into it
    const g = Math.min(bay * 1.06, half * 0.8), z0 = EAVES - 0.1, z1 = z0 + g * 1.02, f = k * (W + 0.75), back = k * (W - half * 0.75), n = d(0, k, 0);
    b.paint(PEACH); b.tri(p(u - g, f, z0), p(u + g, f, z0), p(u, f, z1), n);
    b.quad(p(u - g, k * (W - 0.5), z0), p(u + g, k * (W - 0.5), z0), p(u + g, f, z0), p(u - g, f, z0), [0, 0, -1]);
    for (const e of [-1, 1]) {
      const rim = k * (W + 1.15), a = p(u + e * (g + 0.55), rim, z0 - 0.42), r = p(u, rim, z1 + 0.14), r1 = p(u, back, z1 + 0.14), a1 = p(u + e * (g + 0.55), back, z0 - 0.42);
      b.paint(TILE); slope(a, a1, r1, r);
      const up = face(a, a1, r1, r); b.paint('#d9a480'); b.quad(a, r, r1, a1, [-up[0], -up[1], -up[2]]);
      b.paint(RIDGE); b.quad(p(u + e * (g + 0.55), rim, z0 - 0.42), r, p(u, rim, z1 - 0.2), p(u + e * (g + 0.55), rim, z0 - 0.74), n);
    }
    if (lod < 2) {
      const w: Wall = (a, z, out) => p(u + a, f + k * out, z);
      // Two windows with slanting heads, and a white lattice over them
      for (const e of [-1, 1]) {
        const x0 = e * 0.22, x1 = e * g * 0.74, s0 = z0 + 0.35, hi = z0 + g * 0.62, lo2 = z0 + g * 0.26;
        b.paint(FRAME, 0); b.quad(w(x0, s0, 0.03), w(x1, s0, 0.03), w(x1, lo2, 0.03), w(x0, hi, 0.03), n);
        for (let i = 0; i < 3; i++) { const t0 = (i + 0.06) / 3, t1 = (i + 0.94) / 3, x = (t: number) => x0 + (x1 - x0) * t, y = (t: number) => hi + (lo2 - hi) * t - 0.08; b.paint(i === 1 ? '#3f6069' : GLASS, rnd() < 0.3 ? 0.4 : 0); b.quad(w(x(t0), s0 + 0.07, 0.05), w(x(t1), s0 + 0.07, 0.05), w(x(t1), y(t1), 0.05), w(x(t0), y(t0), 0.05), n); }
      }
      const cz = z0 + g * 0.68, r = g * 0.2, dia = (r0: number, out: number, col: string) => { b.paint(col); b.quad(w(0, cz - r0, out), w(r0, cz, out), w(0, cz + r0, out), w(-r0, cz, out), n); };
      dia(r, 0.05, WHITE); if (near) for (const [i, j] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { b.paint('#dcae88'); const q0 = r * 0.36, x = i * r * 0.46, z = cz + j * r * 0.46; b.quad(w(x, z - q0, 0.07), w(x + q0, z, 0.07), w(x, z + q0, 0.07), w(x - q0, z, 0.07), n); } else dia(r * 0.7, 0.07, '#e6c6a8');
    }
  }
  // Ridge tiles, and small chimneys in the valleys
  if (lod < 2) {
    b.paint(RIDGE); b.box(...(p(0, 0, 0).slice(0, 2) as [number, number]), h.heading, 0.4, h.long + 2 * E - 2 * hip, R - 0.15 + h.up, R + 0.14 + h.up);
    for (let i = 0; i < m; i++) for (const k of [-1, 1]) for (const e of [-1, 1]) {
      if (Math.abs(mids[i] + e * step * 0.42) > L - W) continue; // the roof slopes down to the ends there
      const [x, y] = p(mids[i] + e * step * 0.42, k * W * 0.42, 0), z = low + (W * 0.58 + E) * PITCH * 0.44;
      b.paint(PALE); b.box(x, y, h.heading, 0.9, 0.9, z - 0.8 + h.up, z + 1.3 + h.up);
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, t]): P3 => { const o = p(mids[i] + e * step * 0.42 + a * 0.65, k * W * 0.42 + t * 0.65, z + 1.3); return o; }), tip: P3 = [x, y, z + 2.1 + h.up];
      b.paint(TILE); q.forEach((a, j) => b.tri(a, q[(j + 1) % 4], tip, face(a, q[(j + 1) % 4], tip)));
    }
    // Porches over the doors
    for (const k of [-1, 1]) {
      const u = mids[Math.floor(m / 2)], z = 2.9, w = 2.6, o = k * (W + 2.4), q = [p(u - w, k * W, z), p(u + w, k * W, z), p(u + w, o, z), p(u - w, o, z)], ridge = [p(u - w * 0.45, k * W, z + 1.3), p(u + w * 0.45, k * W, z + 1.3)];
      b.paint(TILE); slope(q[3], q[2], ridge[1], ridge[0]); slope(q[2], q[1], ridge[1]); slope(q[0], q[3], ridge[0]);
      b.paint('#d9a480'); b.quad(q[0], q[1], q[2], q[3], [0, 0, -1]);
      b.paint(PALE); for (const e of [-1, 1]) { const [x, y] = p(u + e * (w - 0.45), k * (W + 2), 0); b.post(x, y, h.heading, 0.4, 0.4, z + h.up); }
    }
  }
}
