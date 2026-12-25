import { Builder } from '../build';
import { CELL, sheet } from '../sheet';
import type { Open } from '../types';

/** EV charging points: two pedestals on a plinth with cables, and a sign above them. */
const open: Open = async () => {
  const material = await sheet();
  return {
    rings: [160, 500],
    block(spots, _tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y);
      for (const { x, y, heading } of spots) {
        const f = [Math.sin(heading), Math.cos(heading)], r = [f[1], -f[0]];
        b.at(x, y).paint('#aeaca5'); b.box(x, y, heading, 2.6, 0.7, 0, 0.12);
        for (const e of [-0.8, 0.8]) {
          const px = x + r[0] * e, py = y + r[1] * e;
          b.paint('#f0f2f1'); b.box(px, py, heading, 0.44, 0.28, 0.12, 1.55);
          if (lod) continue;
          b.paint('#12805a', 0.5); b.box(px, py, heading, 0.46, 0.3, 1.55, 1.66);
          b.paint('#ffffff', -0.35); b.panel(px, py, heading, 0.145, 0.34, 1.2, 1.4, CELL.screen);
          b.paint('#ffffff', 0.4); b.panel(px, py, heading, 0.145, 0.26, 0.42, 0.68, CELL.ev);
          b.paint('#46e08c', 1.2); b.box(px, py, heading, 0.45, 0.29, 1.06, 1.09, true);
          // Plug in its holder, and the loop of cable below it
          b.paint('#20272b'); b.box(px + f[0] * 0.2, py + f[1] * 0.2, heading, 0.1, 0.14, 0.78, 0.98);
          for (const s of [-1, 1]) b.box(px + r[0] * 0.14 * s + f[0] * 0.17, py + r[1] * 0.14 * s + f[1] * 0.17, heading, 0.035, 0.035, 0.36, 0.86, true);
          b.box(px + f[0] * 0.17, py + f[1] * 0.17, heading, 0.31, 0.035, 0.33, 0.37, true);
        }
        b.paint('#8d9597'); b.box(x, y, heading, 0.07, 0.07, 0.1, 2.75);
        b.paint('#8d9597'); b.box(x + f[0] * 0.05, y + f[1] * 0.05, heading, 0.66, 0.03, 2.08, 2.74, true);
        b.paint('#ffffff', 0.4); b.panel(x, y, heading, 0.08, 0.62, 2.1, 2.72, CELL.ev);
      }
      return b.mesh(material);
    },
  };
};
export default open;
