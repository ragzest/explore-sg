import { Builder } from '../build';
import { sheet } from '../sheet';
import type { Open } from '../types';
import { DEEP, SHORT, entrance } from './entrance';

/** Steps, ramps and short paths where people walk into void decks, placed by pipeline/city/doorsteps.py. */
const open: Open = async () => {
  const material = await sheet();
  return {
    rings: [70, 200],
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y);
      for (const s of spots) {
        b.at(s.x, s.y);
        entrance(b, { ...s, heading: (tile.p_turn[s.i] / 65536) * Math.PI * 2 }, lod === 0, s.kind === 2 ? SHORT : DEEP, tile.p_rise[s.i] / 100, tile.p_steps[s.i], tile.p_path[s.i] / 20, tile.p_ramp[s.i] / 20);
      }
      return b.size ? b.mesh(material) : null;
    },
  };
};
export default open;
