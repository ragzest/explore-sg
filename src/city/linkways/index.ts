import { Builder } from '../build';
import { CELL, sheet } from '../sheet';
import { beam, on, spanOf, strip } from '../span';
import type { Open } from '../types';

/** Covered walkways: a flat metal roof on pairs of posts, along the mapped line. One edge colour for each part of a town. */
const EDGE = ['#5f8f86', '#8a5a44', '#476f9c', '#9b8f7a', '#6d7d56', '#a3564a'];
const WIDE = 2.7, UNDER = 2.55, TOP = 2.75, APART = 3.6;

const open: Open = async () => {
  const material = await sheet();
  return {
    rings: [90, 170, 750],
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y), h = WIDE / 2;
      const edge = EDGE[Math.abs(Math.floor(spots[0].x / 1500) * 7 + Math.floor(spots[0].y / 1500) * 3) % EDGE.length];
      for (const spot of spots) {
        const s = spanOf(spot, tile), q = (t: number, o: number, z: number) => on(s, t, o, z);
        b.paint('#d9dcd8'); if (lod) b.quad(q(0, -h, TOP), q(1, -h, TOP), q(1, h, TOP), q(0, h, TOP), [0, 0, 1], undefined, true); else strip(b, s, -h, h, TOP, CELL.roof, 4);
        b.paint(edge); beam(b, s, -h, h, UNDER, TOP, { top: false, under: false });
        if (lod === 2) continue;
        for (const [t, k] of [[0, -1], [1, 1]] as const) b.quad(q(t, -h, UNDER), q(t, h, UNDER), q(t, h, TOP), q(t, -h, TOP), [s.dir[0] * k, s.dir[1] * k, 0], undefined, true);
        b.paint('#e9e8e1', 0.5); b.quad(q(0, -h, UNDER), q(1, -h, UNDER), q(1, h, UNDER), q(0, h, UNDER), [0, 0, -1], undefined, true);
        if (spot.kind) continue; // over a car park lane: no posts, no paving
        b.paint('#c9c4b8', 0.3); strip(b, s, -1.05, 1.05, 0.05, CELL.floor, 8);
        // A gutter under each edge, and lamps down the middle
        if (!lod) { b.paint('#aeb5b3'); for (const o of [-1, 1]) beam(b, s, o * (h - 0.09) - 0.05, o * (h - 0.09) + 0.05, UNDER - 0.09, UNDER, { top: false, under: false }); }
        const off = tile.p_off[spot.i]; // a bit for each post that would stand on a road, from linkways.py
        const n = Math.max(1, Math.round((s.half * 2) / APART)), turn = Math.atan2(s.dir[0], s.dir[1]);
        for (let k = 0; k < n; k++) {
          b.paint('#b9bfbd');
          for (const o of [-1, 1]) { if ((off >> (2 * k + (o + 1) / 2)) & 1) continue; const [x, y] = q((k + 0.5) / n, o * (h - 0.32), 0); b.at(x, y); b.box(x, y, turn, 0.12, 0.12, 0, UNDER); if (lod) continue; b.paint('#a7a399'); b.box(x, y, turn, 0.26, 0.26, 0, 0.16); b.paint('#b9bfbd'); }
          if (lod) continue;
          const [x, y] = q((k + 0.5) / n, 0, 0);
          b.at(x, y); b.box(x, y, turn, WIDE - 0.4, 0.1, UNDER - 0.16, UNDER, true);
          if (k % 2 === 0) { const [u, v] = q((k + 0.95) / n, 0, 0); b.at(u, v).paint('#f6f5ec', 1.8); { const [dx, dy] = s.dir, c = (l: number, o: number): [number, number, number] => [u + dx * l - dy * o, v + dy * l + dx * o, UNDER - 0.02]; b.quad(c(-0.6, -0.07), c(0.6, -0.07), c(0.6, 0.07), c(-0.6, 0.07), [0, 0, -1]); } }
        }
      }
      return b.mesh(material);
    },
  };
};
export default open;
