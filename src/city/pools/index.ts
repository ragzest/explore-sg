import { Builder } from '../build';
import { sheet } from '../sheet';
import type { Open } from '../types';
import { DECK, EDGE, LANE, deck, rim, thing } from './pool';

/** What surrounds the water of swimming pools. */
const UNIT = 0.025, PAUSE = 5;      // milliseconds of work before the next frame may come in between

const open: Open = (city) => {
  let outlines: Promise<{ xy: ArrayLike<number>; start: Uint32Array; n: ArrayLike<number> }> | undefined;
  return {
    // From the street, fences and buildings hide whatever is farther away
    get rings() { return city.riding ? [80, 220] : [200, 900]; },
    async block(spots, tile, lod) {
      const o = await (outlines ??= city.load('outlines.bin').then((s) => { const start = new Uint32Array(s.f_n.length); for (let i = 1; i < start.length; i++) start[i] = start[i - 1] + s.f_n[i - 1]; return { xy: s.f_xy, start, n: s.f_n }; }));
      const material = await sheet(), b = new Builder(spots[0].x, spots[0].y);
      let since = performance.now();
      for (const s of spots) {
        if (performance.now() - since > PAUSE) { await new Promise((go) => setTimeout(go)); since = performance.now(); }
        const first = tile.c_a[s.i], look = tile.c_look[s.i];
        if (s.kind === DECK || s.kind === EDGE) {
          const rings = Array.from({ length: tile.c_n[s.i] }, (_, r) => Array.from({ length: o.n[first + r] }, (_, k): [number, number] => { const at = (o.start[first + r] + k) * 2; return [s.x + o.xy[at] * UNIT, s.y + o.xy[at + 1] * UNIT]; }));
          (s.kind === DECK ? deck : rim)(b, rings, look, lod > 0);
        } else thing(b, s.kind, s.x, s.y, (tile.c_dir[s.i] / 65536) * Math.PI * 2, look, s.kind === LANE ? first / 10 : 0, lod > 0);
      }
      return b.size ? b.mesh(material, lod === 0) : null;
    },
  };
};
export default open;
