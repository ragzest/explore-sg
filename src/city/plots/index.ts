import { Builder } from '../build';
import { sheet } from '../sheet';
import { spanOf } from '../span';
import type { Open } from '../types';
import { plot } from './wall';

/** Garden walls and gates of large houses, along the edge of their plots. */
const PAUSE = 5;                    // milliseconds of work before the next frame may come in between

const open: Open = async () => {
  const material = await sheet();
  return {
    rings: [25, 110, 240],
    async block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y), solids = [];
      let since = performance.now();
      for (const p of spots) {
        const s = plot(b, spanOf(p, tile), p.kind, tile.p_own[p.i], lod);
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
