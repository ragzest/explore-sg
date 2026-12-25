import { Builder, built } from '../build';
import { beam, on, spanOf } from '../span';
import type { Open } from '../types';

/** Covered walkways: a flat metal roof on pairs of posts, along the mapped line. One edge colour for each part of a town. */
const EDGE = ['#5f8f86', '#8a5a44', '#476f9c', '#9b8f7a', '#6d7d56', '#a3564a'];
const WIDE = 2.7, UNDER = 2.55, TOP = 2.75, APART = 3.6;

const open: Open = () => {
  const material = built();
  return {
    rings: [170, 1100],
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y), h = WIDE / 2;
      const edge = EDGE[Math.abs(Math.floor(spots[0].x / 1500) * 7 + Math.floor(spots[0].y / 1500) * 3) % EDGE.length];
      for (const spot of spots) {
        const s = spanOf(spot, tile), q = (t: number, o: number, z: number) => on(s, t, o, z);
        b.paint('#d9dcd8'); b.quad(q(0, -h, TOP), q(1, -h, TOP), q(1, h, TOP), q(0, h, TOP), [0, 0, 1], undefined, true);
        b.paint(edge); beam(b, s, -h, h, UNDER, TOP, { top: false, under: false });
        if (lod) continue;
        for (const [t, k] of [[0, -1], [1, 1]] as const) b.quad(q(t, -h, UNDER), q(t, h, UNDER), q(t, h, TOP), q(t, -h, TOP), [s.dir[0] * k, s.dir[1] * k, 0], undefined, true);
        b.paint('#e9e8e1', 0.75); b.quad(q(0, -h, UNDER), q(1, -h, UNDER), q(1, h, UNDER), q(0, h, UNDER), [0, 0, -1], undefined, true);
        if (spot.kind) continue; // over a car park lane: no posts, no paving
        b.paint('#aaa59a', 0.3); b.quad(q(0, -1.05, 0.05), q(1, -1.05, 0.05), q(1, 1.05, 0.05), q(0, 1.05, 0.05), [0, 0, 1], undefined, true);
        const off = tile.p_off[spot.i]; // a bit for each post that would stand on a road, from linkways.py
        const n = Math.max(1, Math.round((s.half * 2) / APART)), turn = Math.atan2(s.dir[0], s.dir[1]);
        for (let k = 0; k < n; k++) {
          b.paint('#b9bfbd');
          for (const o of [-1, 1]) { if ((off >> (2 * k + (o + 1) / 2)) & 1) continue; const [x, y] = q((k + 0.5) / n, o * (h - 0.32), 0); b.at(x, y); b.box(x, y, turn, 0.13, 0.13, 0, UNDER); }
          const [x, y] = q((k + 0.5) / n, 0, 0);
          b.at(x, y); b.box(x, y, turn, WIDE - 0.4, 0.1, UNDER - 0.16, UNDER, true);
        }
      }
      return b.mesh(material);
    },
  };
};
export default open;
