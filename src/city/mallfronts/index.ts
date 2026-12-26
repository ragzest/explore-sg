import { Builder } from '../build';
import { sheet } from '../sheet';
import type { Open } from '../types';
import { front } from './front';
import { ION, known, solids, type Known } from './known';

/** The way into each mall: a glass front, a canopy, and screens with made-up advertisements. And the shapes of a few that everybody knows. */
const open: Open = async (city) => {
  const [material, shapes] = await Promise.all([sheet(), city.load('known.bin')]), rings = new Map<number, [number, number][]>();
  for (let i = 0, at = 0; i < shapes.k_kind.length; at += shapes.k_n[i++]) rings.set(shapes.k_kind[i], Array.from({ length: shapes.k_n[i] }, (_, k) => [shapes.k_xy[(at + k) * 2] / 40, shapes.k_xy[(at + k) * 2 + 1] / 40]));
  return {
    get rings() { return city.riding ? [60, 220, 600] : [150, 450, 1100]; },
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y), big: Known[] = [];
      for (const p of spots) {
        const top = tile.p_top[p.i] / 10, lift = tile.p_lift[p.i] / 20;
        if (p.kind >= ION) { big.push({ kind: p.kind, x: p.x, y: p.y, ring: rings.get(p.kind)!, top, lift }); known(b, big[big.length - 1], lod); }
        else front(b, {
          x: p.x, y: p.y, heading: p.heading + (tile.p_turn[p.i] / 25600) * 2 * Math.PI, design: p.kind, side: tile.p_side[p.i], lift, top,
          wide: tile.p_wide[p.i] / 10, deep: tile.p_deep[p.i] / 10, tall: tile.p_tall[p.i] / 10,
        }, lod);
      }
      const mesh = b.mesh(material, lod < 2);
      mesh.userData.solids.push(...big.flatMap(solids));
      return mesh;
    },
  };
};
export default open;
