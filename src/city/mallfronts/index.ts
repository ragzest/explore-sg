import { Builder } from '../build';
import { sheet } from '../sheet';
import type { Open } from '../types';
import { front } from './front';

/** The way into each mall: a glass front, a canopy, and screens with made-up advertisements. */
const open: Open = async (city) => {
  const material = await sheet();
  return {
    get rings() { return city.riding ? [60, 220, 600] : [150, 450, 1100]; },
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y);
      for (const p of spots) front(b, {
        x: p.x, y: p.y, heading: p.heading + (tile.p_turn[p.i] / 25600) * 2 * Math.PI, design: p.kind, side: tile.p_side[p.i], lift: tile.p_lift[p.i] / 20,
        wide: tile.p_wide[p.i] / 10, deep: tile.p_deep[p.i] / 10, tall: tile.p_tall[p.i] / 10, top: tile.p_top[p.i] / 10,
      }, lod);
      return b.mesh(material, lod < 2);
    },
  };
};
export default open;
