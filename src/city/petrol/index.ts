import earcut from 'earcut';
import { Builder } from '../build';
import { BRANDS, CELL, PLAIN, sheet } from '../sheet';
import { guest } from '../parked';
import { standing, touch, type Standing } from '../traffic/standing';
import type { Sections } from '../../data/schema';
import type { Open } from '../types';

/** Petrol stations: the mapped canopy raised on columns, with pumps, a price sign and a forecourt. */
/** Share of the places at the pumps with a car in them. A guess. */
const BUSY = 0.45, BESIDE = 1.8;
const UNDER = 4.9, TOP = 5.95, UNIT = 0.025;

const open: Open = async (city) => {
  const [s, material] = await Promise.all([city.load('sites.bin'), sheet()]);
  const start = (n: ArrayLike<number>, each: number) => { const o = [0]; for (let i = 0; i < n.length; i++) o.push(o[i] + n[i] * each); return o; };
  const cAt = start(s.c_n, 1), uAt = start(s.u_n, 1), fAt = start(s.f_n, 3), pAt = start(s.u_n, 1), parked = new Map<string, [number, number]>();

  return {
    rings: [260, 1500],
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y), key = `petrol ${Math.floor(spots[0].x / 500)}_${Math.floor(spots[0].y / 500)}`, cars: Standing[] = [];
      for (const spot of spots) {
        const i = tile.p_ref[spot.i], [, fascia, stripe, , pump] = BRANDS[spot.kind], name = CELL.brand(spot.kind);
        const point = (a: Sections[string], k: number): [number, number] => [spot.x + a[k * 2] * UNIT, spot.y + a[k * 2 + 1] * UNIT];
        const face = spot.heading, along = face + Math.PI / 2;
        const ring = Array.from({ length: s.c_n[i] }, (_, k) => point(s.c_xy, cAt[i] + k)), flat = ring.flat();
        // ---- canopy: a level slab, lit from below at night
        b.at(spot.x, spot.y);
        ring.forEach((p, k) => {
          const q = ring[(k + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (l < 0.05) return;
          const n = [(q[1] - p[1]) / l, (p[0] - q[0]) / l], wall = (z0: number, z1: number) => b.quad([...p, z0], [...q, z0], [...q, z1], [...p, z1], [n[0], n[1], 0]);
          b.paint(stripe, 0.9); wall(UNDER, UNDER + 0.24);
          b.paint(fascia, 0.55); wall(UNDER + 0.24, TOP);
          // The name, on the sides that can be read from the road
          const looks = Math.atan2(n[0], n[1]), turn = Math.abs(Math.cos(looks - face)), front = Math.cos(looks - face) > 0.7;
          if (l > 6 && (front || turn < 0.7)) { b.paint('#ffffff', 0.8); b.panel((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, looks, 0.05, Math.min(l - 1, 3.4), UNDER + 0.26, TOP - 0.02, name); }
        });
        const caps = earcut(flat);
        for (let k = 0; k < caps.length; k += 3) {
          const [p, q, r] = [ring[caps[k]], ring[caps[k + 1]], ring[caps[k + 2]]];
          b.paint('#c9ccca'); b.tri([...p, TOP - 0.15], [...q, TOP - 0.15], [...r, TOP - 0.15], [0, 0, 1]);
          b.paint('#f3f3ee', 0.62); b.tri([...p, UNDER], [...q, UNDER], [...r, UNDER], [0, 0, -1]);
        }
        // ---- pumps, each island with a column that holds the canopy
        const n = s.u_n[i], side = [Math.sin(along), Math.cos(along)], out = [Math.sin(face), Math.cos(face)];
        for (let k = 0; k < n; k++) {
          const [x, y] = point(s.u_xy, uAt[i] + k), go = (l: number, f: number): [number, number] => [x + side[0] * l + out[0] * f, y + side[1] * l + out[1] * f];
          b.at(spot.x, spot.y).paint('#e8e9e6', 0.25); b.post(x, y, face, 0.42, 0.42, UNDER);
          for (const [j, o] of [1, -1].entries()) {
            const [u, v] = go(0, o * BESIDE), r = Math.sin(u * 12.9898 + v * 78.233) * 43758.5453;
            if ((s.u_car[pAt[i] + k] >> j) & 1 && r - Math.floor(r) < BUSY) { const c = guest(u, v, along, 0, 2, 5, true); if (c) cars.push(c); }
          }
          if (lod) continue;
          // Lamps set into the canopy, two on each side of the island
          b.paint('#fffdf4', -1.2);
          for (const l of [-1.7, 1.7]) for (const f of [-2, 2]) { const [u, v] = go(l, f), q = (a: number, c: number): [number, number, number] => [u + side[0] * a + out[0] * c, v + side[1] * a + out[1] * c, UNDER - 0.02]; b.quad(q(-0.45, -0.45), q(0.45, -0.45), q(0.45, 0.45), q(-0.45, 0.45), [0, 0, -1]); }
          b.at(x, y).paint('#b9b7b0'); b.box(x, y, face, 5, 1.15, 0, 0.2);
          b.paint('#e9b31c'); for (const o of [0, Math.PI]) b.panel(x, y, face + o, 0.58, 5, 0.1, 0.2, PLAIN);
          b.paint(stripe, 0.2); b.box(x, y, face, 0.48, 0.48, 0.2, 1.3);
          // Banners on the column, above the pumps
          b.paint('#ffffff', 0.3); for (const o of [0, Math.PI]) b.panel(x, y, face + o, 0.24, 0.5, 2.75, 4.75, CELL.banner((k + spot.i) % 4));
          // Pump number on the column, an extinguisher, and a bucket with a squeegee
          b.paint('#f4f5f3', 0.4); for (const o of [0, Math.PI]) b.panel(x, y, face + o, 0.25, 0.4, 2.3, 2.7, PLAIN);
          b.paint(stripe, 0.4); for (const o of [0, Math.PI]) for (let j = 0; j <= Math.min(k, 7) % 4; j++) b.panel(x + side[0] * (j - 1) * 0.09, y + side[1] * (j - 1) * 0.09, face + o, 0.26, 0.05, 2.38, 2.62, PLAIN);
          if (k % 2 === 0) { const [u, v] = go(0.42, 0.2); b.paint('#c8281e'); b.box(u, v, face, 0.17, 0.17, 0.2, 0.75); b.paint('#1d2225'); b.box(u, v, face, 0.07, 0.07, 0.75, 0.86); }
          else { const [u, v] = go(-0.44, -0.2); b.paint('#2f6fb0'); b.box(u, v, face, 0.26, 0.26, 0.2, 0.5); b.paint('#d8dcda'); b.box(u, v, face, 0.03, 0.03, 0.5, 0.95); }
          for (const e of [-1.35, 1.35]) {
            const [px, py] = go(e, 0);
            b.paint('#d9dcdb', 0.2); b.box(px, py, face, 1.05, 0.62, 0.2, 2.05);
            b.paint(pump, 0.5); b.box(px, py, face, 1.09, 0.68, 2.05, 2.36, true);
            for (const o of [0, Math.PI]) {
              const w = o ? -1 : 1;
              b.paint('#ffffff', 0.35); b.panel(px, py, face + o, 0.32, 1.01, 0.22, 2.05, CELL.pump);
              // Nozzles in their holsters, each with a hose that hangs in a loop
              for (let h = 0; h < 4; h++) {
                const l = (h - 1.5) * 0.226 * -w, [u, v] = go(e + l, w * 0.4);
                b.paint(['#2d8c4a', '#d9a21f', '#b9322a', '#22282b'][h]); b.box(u, v, face, 0.07, 0.14, 0.72, 0.9, true);
                b.paint('#15191b');
                let last: [number, number, number] | null = null;
                for (let t = 0; t <= 4; t++) {
                  const c = t / 4, [hx, hy] = go(e + l * (1 + c * 0.3), w * (0.44 + Math.sin(c * Math.PI) * 0.12 - c * 0.08)), at: [number, number, number] = [hx, hy, 0.78 - Math.sin(c * Math.PI * 0.72) * 0.36 + c * 1.05];
                  if (last) { const g = last, r = [side[0] * 0.018, side[1] * 0.018]; b.quad([g[0] - r[0], g[1] - r[1], g[2]], [g[0] + r[0], g[1] + r[1], g[2]], [at[0] + r[0], at[1] + r[1], at[2]], [at[0] - r[0], at[1] - r[1], at[2]], [out[0] * w, out[1] * w, 0]); }
                  last = at;
                }
              }
            }
          }
          // Hoops that keep cars off the pumps
          for (const e of [-2.3, 2.3]) { b.paint('#e9b31c'); for (const f of [-0.4, 0.4]) { const [u, v] = go(e, f); b.box(u, v, face, 0.1, 0.1, 0.2, 0.95); } const [u, v] = go(e, 0); b.box(u, v, face, 0.1, 0.9, 0.86, 0.96, true); }
          // Joints in the concrete, and a grating along the lane
          for (const f of [-2.4, 2.4]) for (let l = -4; l < 4; l += 2) { const w = f > 0 ? 0.12 : 0.02; b.paint(f > 0 ? '#4b4f50' : '#77766f'); b.quad([...go(l, f - w), 0.085], [...go(l + 2, f - w), 0.085], [...go(l + 2, f + w), 0.085], [...go(l, f + w), 0.085], [0, 0, 1], undefined, true); }
        }
        // ---- price sign, across the traffic
        if (s.g_dir[i]) {
          const [x, y] = point(s.g_xy, i);
          // Name, fuels and services in one slim stack, on a black foot in a kerbed bed
          b.at(x, y).paint('#a9a69d'); b.box(x, y, along, 2.1, 0.8, 0, 0.18);
          b.paint('#24292c'); b.box(x, y, along, 1.7, 0.34, 0.18, 1.1);
          b.paint(spot.kind === 2 ? '#1d3246' : stripe, 0.25); b.box(x, y, along, 1.86, 0.36, 1.1, 6.9, true);
          b.paint('#ffffff', 0.9); for (const o of [0, Math.PI]) b.panel(x, y, along + o, 0.19, 1.8, 1.4, 6.8, CELL.totem(spot.kind));
        }
        // ---- shop at the back: lit shelves behind glass, and what stands outside such shops
        if (s.h_dir[i]) {
          const [x, y] = point(s.h_xy, i), v = [Math.sin(face), Math.cos(face)], u = [v[1], -v[0]], go = (r: number, f: number): [number, number] => [x + u[0] * r + v[0] * f, y + u[1] * r + v[1] * f];
          b.at(x, y).paint('#e6e5df'); b.box(x, y, face, 13, 6, 0, 3.7);
          b.paint('#ffffff', lod ? 0.9 : -0.45); b.panel(x, y, face, 3.02, 11.6, 0.12, 2.9, CELL.shop);
          b.paint(fascia, 0.6); b.box(...go(0, 3.4), face, 13.2, 1.1, 2.95, 3.65, true);
          b.paint('#ffffff', 0.8); b.panel(...go(0, 3.4), face, 0.57, 2.6, 3, 3.6, name);
          if (!lod) {
            b.paint(stripe, 0.4); b.panel(...go(0, 3.4), face, 0.56, 13.2, 2.95, 3.03, PLAIN);
            b.paint('#c9cbc6'); b.box(...go(3.5, -1), face, 1.6, 1, 3.7, 4.6); b.box(...go(1.2, -1.2), face, 1, 0.8, 3.7, 4.4); b.paint('#50585b'); b.panel(...go(3.5, -1), face, 0.51, 1.3, 3.85, 4.45, PLAIN);
            b.paint('#a9aca8'); for (const o of [Math.PI / 2, -Math.PI / 2]) b.panel(x, y, face + o, 6.53, 0.12, 0, 3.7, PLAIN);
            // Ice chest, gas bottles in a cage, air for tyres
            b.paint('#eef2f3'); b.box(...go(-4.6, 3.55), face, 1.5, 0.75, 0.08, 1.02); b.paint('#3f8fbf', 0.2); b.panel(...go(-4.6, 3.55), face, 0.385, 1.2, 0.3, 0.8, PLAIN);
            for (let k = 0; k < 4; k++) { b.paint(k % 2 ? '#8f979a' : '#c8372d'); b.box(...go(4.1 + k * 0.42, 3.45), face, 0.32, 0.32, 0.08, 0.82); }
            b.paint('#6c7579'); for (let k = 0; k <= 4; k++) b.box(...go(3.88 + k * 0.42, 3.68), face, 0.03, 0.03, 0.05, 1.05); for (const z of [0.35, 1.05]) b.box(...go(4.72, 3.68), face, 1.72, 0.03, z, z + 0.03);
            b.paint('#d8392e', 0.3); b.box(...go(6.1, 3.7), face, 0.45, 0.35, 0, 1.45); b.paint('#f4f5f3', 0.3); b.panel(...go(6.1, 3.7), face, 0.185, 0.32, 0.95, 1.3, PLAIN);
          }
        }
        // ---- forecourt: concrete that follows the ground
        b.paint('#a3a29c', 0.34);
        for (let k = fAt[i]; k < fAt[i + 1]; k += 3) { const [p, q, r] = [0, 1, 2].map((o) => point(s.f_xy, k + o)); b.tri([...p, 0.07], [...q, 0.07], [...r, 0.07], [0, 0, 1], undefined, true); }
      }
      standing.set(key, cars); parked.set(key, [spots[0].x, spots[0].y]);
      for (const [k, [x, y]] of parked) if (Math.hypot(x - city.eye.x, y + city.eye.z) > 2500) { parked.delete(k); standing.delete(k); }
      touch();
      return b.mesh(material);
    },
  };
};
export default open;
