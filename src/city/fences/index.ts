import { Builder } from '../build';
import { sheet } from '../sheet';
import { spanOf } from '../span';
import type { Open } from '../types';
import { fence } from './fence';

/** Fences, walls, hedges and lift gates where they are mapped. */
const PAUSE = 5;                    // milliseconds of work before the next frame may come in between

const open: Open = async () => {
  const material = await sheet();
  return {
    rings: [25, 120, 320],
    async block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y), solids = [];
      let since = performance.now();
      for (const p of spots) {
        const s = fence(b, spanOf(p, tile), p.kind, tile.p_high[p.i] / 20, tile.p_own[p.i], lod);
        if (s) solids.push(s);
        if (performance.now() - since > PAUSE) { await new Promise((ok) => setTimeout(ok)); since = performance.now(); }
      }
      const mesh = b.mesh(material, lod < 2);
      mesh.userData.solids.push(...solids);
      return mesh;
    },
  };
};
export default open;
