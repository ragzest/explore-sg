import type { Sections } from '../../data/schema';
import { TILE, UNIT } from '../blocks';
import { PLANTER, RIM, planterOf } from '../everyday/planter';
import type { City } from '../types';
import type { Part } from './parts';

/** Leaves on the planters show this far, in metres, and sink into the plain green block of the part `everyday` over the last stretch. */
export const REACH = 65, SINK = 20;
/** One plant in a planter: place, turn, and its size to both sides, upwards and to the front. */
export interface Potted { x: number; z: number; lift: number; turn: number; wide: number; high: number; deep: number; bloom: boolean; seed: number }

/** A clipped hedge, or three flowering shrubs in a row. The long side lies across the heading. */
export function potted(x: number, y: number, heading: number): Potted[] {
  const { high, bloom, own } = planterOf(x, y), c = Math.cos(heading), f = Math.sin(heading);
  const put = (side: number, wide: number, tall: number, deep: number, turn: number, seed: number) => ({ x: x + c * side, z: -(y - f * side), lift: RIM, turn, wide, high: tall, deep, bloom, seed });
  if (!bloom) return [put(0, 0.74, high - RIM, 0.62, heading, own)];
  return [-0.5, 0, 0.5].map((side, i) => put(side, 0.42, (high - RIM) * (i === 1 ? 1.08 : 0.96), 0.42, own * 6.28 + i * 2.1, (own + i * 0.37) % 1));
}

export function pottedIn(s: Sections, tx: number, ty: number): Potted[] {
  const out: Potted[] = [];
  for (let i = 0; i < s.p_kind.length; i++) if (s.p_kind[i] === PLANTER) out.push(...potted(s.p_xy[i * 2] * UNIT + (tx + 0.5) * TILE, s.p_xy[i * 2 + 1] * UNIT + (ty + 0.5) * TILE, (s.p_dir[i] / 256) * Math.PI * 2));
  return out;
}

/** The planters of the tiles around the camera. `ready` is called when more of them have arrived. */
export function planters(city: City, part: Part, ready: () => void) {
  const tiles = new Map<string, Potted[]>();
  return {
    /** All that stand within reach of a place, in scene metres. */
    near(x: number, z: number, high: number): Potted[] {
      if (high > REACH * 2) { tiles.clear(); return []; }
      const want = new Set<string>();
      for (const a of [-REACH, REACH]) for (const b of [-REACH, REACH]) want.add(`${Math.floor((x + a) / TILE)}_${Math.floor((-z + b) / TILE)}`);
      for (const key of [...tiles.keys()]) if (!want.has(key)) tiles.delete(key);
      for (const key of want) if (!tiles.has(key)) {
        const mine: Potted[] = [];
        tiles.set(key, mine);
        const [tx, ty] = key.split('_').map(Number);
        void part('everyday', key).then((s) => { if (s && tiles.get(key) === mine) { tiles.set(key, pottedIn(s, tx, ty)); ready(); } });
      }
      return [...tiles.values()].flatMap((all) => all.filter((p) => Math.abs(p.x - x) < REACH && Math.abs(p.z - z) < REACH));
    },
  };
}
