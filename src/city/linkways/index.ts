import { Builder, type Uv } from '../build';
import { CELL, sheet } from '../sheet';
import { beam, on, spanOf, strip, type Span } from '../span';
import type { Open } from '../types';

/**
 * Covered walkways along the mapped line, of the two kinds seen all over Singapore. Between the blocks of an estate, an
 * arched metal roof on round posts with painted feet, over brick-red stamped concrete. Beside a public road, a flat white
 * roof with ribs on steel posts, over a grey path. pipeline/city/linkways.py says which. One trim colour for each part of a town.
 */
const TRIM = ['#5f8f86', '#8a5a44', '#476f9c', '#9b8f7a', '#6d7d56', '#a3564a'], FEET = ['#d9ae35', '#d9ae35', '#7c8f9c', '#a8553f'];
const WIDE = 2.7, UNDER = 2.55, TOP = 2.75, APART = 3.6, RISE = 0.42, h = WIDE / 2;
/** Height of the arch over its edge, `o` metres from the middle. */
const arch = (o: number) => RISE * (1 - (o / h) ** 2);

/** The arch in `n` flat pieces, its ribs running across the path. `up` is 1 for the top and -1 for the underside. */
function vault(b: Builder, s: Span, z: number, n: number, up: 1 | -1, uv?: Uv) {
  const m = uv ? Math.max(1, Math.ceil((s.half * 2) / 4 - 0.05)) : 1, r = uv && uv[0] + (uv[2] - uv[0]) * Math.min(1, (s.half * 2) / m / 4);
  for (let i = 0; i < n; i++) {
    const o0 = -h + (WIDE * i) / n, o1 = o0 + WIDE / n, lean = (arch(o0) - arch(o1)) / (WIDE / n) * up, z0 = z + arch(o0), z1 = z + arch(o1);
    const v0 = uv && uv[1] + ((uv[3] - uv[1]) * i) / n, v1 = uv && uv[1] + ((uv[3] - uv[1]) * (i + 1)) / n, l = Math.hypot(lean, 1);
    for (let k = 0; k < m; k++) b.quad(on(s, k / m, o0, z0), on(s, (k + 1) / m, o0, z0), on(s, (k + 1) / m, o1, z1), on(s, k / m, o1, z1), [(-s.dir[1] * lean) / l, (s.dir[0] * lean) / l, up / l], uv && [uv[0], v0!, r!, v1!], true);
  }
}

const open: Open = async () => {
  const material = await sheet();
  return {
    rings: [90, 170, 750],
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y);
      const town = Math.abs(Math.floor(spots[0].x / 1500) * 7 + Math.floor(spots[0].y / 1500) * 3), trim = TRIM[town % TRIM.length], foot = FEET[town % FEET.length];
      for (const spot of spots) {
        const s = spanOf(spot, tile), q = (t: number, o: number, z: number) => on(s, t, o, z), flat = tile.p_look[spot.i] === 1, turn = Math.atan2(s.dir[0], s.dir[1]);
        // ---- roof
        b.paint(flat ? '#e3e5e2' : '#cfd4d1');
        if (flat) { if (lod) b.quad(q(0, -h, TOP), q(1, -h, TOP), q(1, h, TOP), q(0, h, TOP), [0, 0, 1], undefined, true); else strip(b, s, -h, h, TOP, CELL.roof, 4); }
        else vault(b, s, UNDER + 0.05, [6, 4, 2][lod], 1, lod ? undefined : CELL.roof);
        b.paint(flat ? '#eceeeb' : trim); beam(b, s, -h, h, flat ? UNDER : UNDER - 0.06, flat ? TOP : UNDER + 0.06, { top: false, under: false });
        if (lod === 2) continue;
        b.paint('#e9e8e1', 0.5);
        if (flat) {
          b.quad(q(0, -h, UNDER), q(1, -h, UNDER), q(1, h, UNDER), q(0, h, UNDER), [0, 0, -1], undefined, true);
          b.paint('#eceeeb'); for (const [t, k] of [[0, -1], [1, 1]] as const) b.quad(q(t, -h, UNDER), q(t, h, UNDER), q(t, h, TOP), q(t, -h, TOP), [s.dir[0] * k, s.dir[1] * k, 0], undefined, true);
        } else vault(b, s, UNDER, lod ? 4 : 6, -1);
        // Over a car park lane there are no posts and no paving
        if (spot.kind) continue;
        b.paint('#ffffff', 0.25); strip(b, s, -1.05, 1.05, 0.05, flat ? CELL.path : CELL.stamped, 8);
        if (!lod && flat) { b.paint('#c3c9c7'); for (const o of [-1, 1]) beam(b, s, o * (h - 0.09) - 0.05, o * (h - 0.09) + 0.05, UNDER - 0.09, UNDER, { top: false, under: false }); }
        // ---- posts in pairs
        const off = tile.p_off[spot.i]; // a bit for each post that would stand on a road, from linkways.py
        const n = Math.max(1, Math.round((s.half * 2) / APART));
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n, steel = flat ? '#8b9496' : '#d5d3ca';
          for (const o of [-1, 1]) {
            if ((off >> (2 * k + (o + 1) / 2)) & 1) continue;
            const [x, y] = q(t, o * (h - 0.32), 0);
            b.at(x, y).paint(steel);
            if (flat || lod) b.box(x, y, turn, flat ? 0.1 : 0.16, flat ? 0.16 : 0.16, 0, flat ? UNDER : UNDER + 0.2);
            else b.column(x, y, 0.09, 0, UNDER + 0.2, 8);
            if (lod) continue;
            if (flat) { b.paint('#a7a399'); b.box(x, y, turn, 0.24, 0.3, 0.05, 0.075); continue; }
            b.paint(foot); b.box(x, y, turn, 0.36, 0.36, 0, 0.16); b.box(x, y, turn, 0.26, 0.26, 0.16, 0.28);
          }
          if (lod) continue;
          const [x, y] = q(t, 0, 0), [dx, dy] = s.dir, c = (l: number, o: number, z: number): [number, number, number] => [x + dx * l - dy * o, y + dy * l + dx * o, z];
          b.at(x, y).paint(flat ? '#dfe2df' : trim);
          if (flat) {
            // A deeper rib over the posts, and lighter ones between
            b.box(x, y, turn, WIDE - 0.3, 0.1, UNDER - 0.17, UNDER, true);
            for (const l of [-1.2, 1.2]) { const p = c(l, 0, 0); b.box(p[0], p[1], turn, WIDE - 0.3, 0.05, UNDER - 0.07, UNDER, true); }
          } else for (let i = 0; i < 6; i++) {
            // A bent tube under the arch
            const o0 = -h + 0.06 + ((WIDE - 0.12) * i) / 6, o1 = o0 + (WIDE - 0.12) / 6, z0 = UNDER + arch(o0), z1 = UNDER + arch(o1);
            for (const l of [-0.04, 0.04]) b.quad(c(l, o0, z0 - 0.1), c(l, o1, z1 - 0.1), c(l, o1, z1), c(l, o0, z0), [dx * Math.sign(l), dy * Math.sign(l), 0]);
            b.quad(c(-0.04, o0, z0 - 0.1), c(0.04, o0, z0 - 0.1), c(0.04, o1, z1 - 0.1), c(-0.04, o1, z1 - 0.1), [0, 0, -1]);
          }
          // Lamps, every second pair
          if (k % 2 === 0) { const e = flat ? 0.6 : 0.3, z = flat ? UNDER - 0.02 : UNDER + RISE - 0.12; b.paint('#f6f5ec', 1.8); b.quad(c(e + 0.6, -0.07, z), c(e + 1.8, -0.07, z), c(e + 1.8, 0.07, z), c(e + 0.6, 0.07, z), [0, 0, -1]); }
        }
        // Beside a road, cyclists are told to get off where a longer stretch begins
        if (!lod && flat && s.half > 7 && (Math.round(s.x) + Math.round(s.y)) % 3 === 0) {
          const [x, y] = q(0.02, 0, 0); b.at(x, y).paint('#ffffff', 0.4);
          for (const o of [0, Math.PI]) b.panel(x, y, turn + o, 0.012, 0.76, UNDER - 0.4, UNDER - 0.02, CELL.dismount);
        }
      }
      return b.mesh(material);
    },
  };
};
export default open;
