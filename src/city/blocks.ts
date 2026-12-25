import type { Sections } from '../data/schema';
import type { Spot } from './types';

export const TILE = 1500, BLOCK = 500, UNIT = 0.025;
/** Horizontal distance from a point to a block, 0 inside it. */
export const gap = (bx: number, by: number, x: number, y: number) =>
  Math.hypot(Math.max(bx * BLOCK - x, 0, x - (bx + 1) * BLOCK), Math.max(by * BLOCK - y, 0, y - (by + 1) * BLOCK));

/** Blocks within reach of a point, nearest first, each with the ring it falls in. */
export function wanted(x: number, y: number, up: number, rings: number[]) {
  const reach = rings[rings.length - 1], out: { bx: number; by: number; lod: number; d: number }[] = [];
  if (up >= reach) return out;
  for (let bx = Math.floor((x - reach) / BLOCK); bx <= Math.floor((x + reach) / BLOCK); bx++) for (let by = Math.floor((y - reach) / BLOCK); by <= Math.floor((y + reach) / BLOCK); by++) {
    const d = Math.hypot(gap(bx, by, x, y), up), lod = rings.findIndex((r) => d < r);
    if (lod >= 0) out.push({ bx, by, lod, d });
  }
  return out.sort((a, b) => a.d - b.d);
}

/** Unpacks a tile of items and sorts them into its nine blocks. */
export function unpack(s: Sections, tx: number, ty: number) {
  const out = new Map<string, Spot[]>(), xy = s.p_xy, cx = (tx + 0.5) * TILE, cy = (ty + 0.5) * TILE;
  for (let i = 0; i < xy.length / 2; i++) {
    const x = cx + xy[i * 2] * UNIT, y = cy + xy[i * 2 + 1] * UNIT, k = `${Math.floor(x / BLOCK)}_${Math.floor(y / BLOCK)}`;
    let l = out.get(k);
    if (!l) out.set(k, (l = []));
    l.push({ x, y, heading: s.p_dir ? (s.p_dir[i] / 256) * Math.PI * 2 : 0, kind: s.p_kind?.[i] ?? 0, i });
  }
  return out;
}
