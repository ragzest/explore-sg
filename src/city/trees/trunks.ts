import type { Solid } from '../../travel/solids';
import { SIZES } from './species';

/** Trees of one square, five numbers each: x, z, height, crown radius, shape plus a steady random part. */
export interface Block { x0: number; x1: number; z0: number; z1: number; t: Float32Array }

/** The trunks within `reach` metres of a point, as things a rider cannot pass. */
export function trunks(blocks: Iterable<Block>, x: number, y: number, reach: number) {
  const out: Solid[] = [];
  for (const { x0, x1, z0, z1, t } of blocks) {
    if (x < x0 - reach || x > x1 + reach || -y < z0 - reach || -y > z1 + reach) continue;
    for (let i = 0; i < t.length; i += 5) {
      if (Math.abs(t[i] - x) > reach || Math.abs(t[i + 1] + y) > reach) continue;
      const kind = SIZES[Math.floor(t[i + 4])], w = 2 * kind.trunk * (t[i + 3] / kind.r);
      out.push({ x: t[i], y: -t[i + 1], heading: 0, w, l: w, z0: 0, z1: 3 });
    }
  }
  return out;
}
