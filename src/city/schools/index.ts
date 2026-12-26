import { Builder } from '../build';
import { sheet } from '../sheet';
import type { Open } from '../types';
import { item } from './gate';

/** Gates of schools: the wall with the name, the guard post and the flagpoles. The names part writes the name. */
const open: Open = async (city) => {
  const material = await sheet();
  return {
    get rings() { return city.riding ? [60, 260] : [150, 450]; },
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y);
      for (const p of spots) item(b, { x: p.x, y: p.y, heading: p.heading + (tile.p_turn[p.i] / 25600) * 2 * Math.PI, kind: p.kind, wide: tile.p_wide[p.i] / 10, tone: tile.p_tone[p.i] }, lod);
      return b.mesh(material, lod === 0);
    },
  };
};
export default open;
