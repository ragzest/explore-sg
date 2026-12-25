import { Builder } from '../build';
import { skin } from '../hawkers/skin';
import { guest } from '../parked';
import { standing, touch } from '../traffic/standing';
import type { Open } from '../types';
import { CAR, carOf, yard, type Yard } from './yard';

/** Car porches, walls and gates in front of houses. The traffic part draws the cars. */
const PAUSE = 5;                    // milliseconds of work before the next frame may come in between

const open: Open = async (city) => {
  const material = await skin(), at = new Map<string, [number, number]>();
  return {
    rings: [30, 200],
    async block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y), key = `yards ${Math.floor(spots[0].x / 500)}_${Math.floor(spots[0].y / 500)}`, solids = [], cars = [];
      let since = performance.now();
      for (const p of spots) {
        const i = p.i, f: Yard = { x: p.x, y: p.y, heading: p.heading + (tile.p_turn[i] / 25600) * 2 * Math.PI, kind: p.kind, wide: tile.p_wide[i] / 10, deep: tile.p_deep[i] / 10, lift: tile.p_lift[i] / 20, drop: tile.p_drop[i] / 20 };
        solids.push(...yard(b, f, !lod));
        if (f.kind & CAR) { const c = carOf(f); cars.push(...[guest(c.x, c.y, c.heading, 0, 2.2, 5, true)].filter((g) => g !== null)); }
        if (performance.now() - since > PAUSE) { await new Promise((ok) => setTimeout(ok)); since = performance.now(); }
      }
      standing.set(key, cars); at.set(key, [spots[0].x, spots[0].y]);
      for (const [k, [x, y]] of at) if (Math.hypot(x - city.eye.x, y + city.eye.z) > 2500) { at.delete(k); standing.delete(k); }
      touch();
      const mesh = b.mesh(material);
      mesh.userData.solids.push(...solids);
      return mesh;
    },
  };
};
export default open;
