import * as THREE from 'three';
import { Builder } from '../build';
import { guest, paint } from '../parked';
import { sheet } from '../sheet';
import { standing, touch, type Standing } from '../traffic/standing';
import type { Open, Spot } from '../types';
import { BAY, BAYS, LONG, SKIP, baysOf, yard, type Yard } from './yard';

/** Loading bays, containers, pallets and skips beside factories. The traffic part draws the lorries. */
const PAUSE = 5;                    // milliseconds of work before the next frame may come in between

const open: Open = async (city) => {
  const material = await sheet(), at = new Map<string, [number, number]>();
  return {
    // From the street, buildings and trees hide whatever is farther away
    get rings() { return city.riding ? [45, 200] : [150, 300]; },
    async block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y), key = `yards of works ${Math.floor(spots[0].x / 500)}_${Math.floor(spots[0].y / 500)}`;
      const bays: (Spot & { way: number; wide: number; long: number })[] = [], lorries: Standing[] = [], solids = [];
      let since = performance.now();
      for (const p of spots) {
        const f: Yard = { x: p.x, y: p.y, heading: p.heading + (tile.p_turn[p.i] / 25600) * 2 * Math.PI, kind: p.kind, n: tile.p_n[p.i], high: tile.p_high[p.i] };
        yard(b, f, lod);
        if (f.kind === BAYS) for (const s of baysOf(f)) { bays.push({ ...p, ...s, way: f.heading, wide: BAY - 0.2, long: LONG }); lorries.push(...[guest(s.x, s.y, f.heading, 2, BAY - 0.2, LONG)].filter((g) => g !== null)); }
        if (f.kind === SKIP) solids.push({ x: f.x, y: f.y, heading: f.heading, w: 3.4, l: 1.7, z0: 0, z1: 1.35 });
        if (performance.now() - since > PAUSE) { await new Promise((ok) => setTimeout(ok)); since = performance.now(); }
      }
      standing.set(key, lorries); at.set(key, [spots[0].x, spots[0].y]);
      for (const [k, [x, y]] of at) if (Math.hypot(x - city.eye.x, y + city.eye.z) > 2500) { at.delete(k); standing.delete(k); }
      touch();
      const mesh = b.mesh(material, lod === 0);
      mesh.userData.solids.push(...solids);
      return bays.length && !(lod && city.riding) ? new THREE.Group().add(mesh, paint(bays)) : mesh;
    },
  };
};
export default open;
