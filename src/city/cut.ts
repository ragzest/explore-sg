import type { Sections } from '../data/schema';
import { pointInRing, polygons } from '../engine/geometry';

/**
 * Takes out the buildings that a part draws itself. `at` is x, y, x, y... in the same units as the outlines after `scale`.
 * A building in several pieces goes as a whole.
 */
export function cut(s: Sections, scale: number, at: number[]): Sections {
  if (!at.length) return s;
  const gone = new Set<number>(), ids = s.b_id;
  for (const { i, flat, ends } of polygons(s, 'b', scale)) for (let k = 0; k < at.length; k += 2) if (pointInRing(flat, ends[0], at[k], at[k + 1])) { gone.add(ids ? ids[i] : i); break; }
  if (!gone.size) return s;
  const n = s.b_rings.length, out: Sections = { ...s }, keep: number[] = [], xy: number[] = [], counts: number[] = [];
  let c = 0, r = 0;
  for (let i = 0; i < n; i++) {
    const stay = !gone.has(ids ? ids[i] : i);
    if (stay) keep.push(i);
    for (let k = 0; k < s.b_rings[i]; k++) {
      const m = s.b_n[r++];
      if (stay) { counts.push(m); for (let j = 0; j < m * 2; j++) xy.push(s.b_xy[c + j]); }
      c += m * 2;
    }
  }
  const like = (a: Sections[string], v: number[]) => (a.constructor as unknown as { from(v: number[]): Sections[string] }).from(v);
  for (const [name, a] of Object.entries(s)) if (name.startsWith('b_') && a.length === n && name !== 'b_xy' && name !== 'b_n') out[name] = like(a, keep.map((i) => a[i]));
  out.b_xy = like(s.b_xy, xy); out.b_n = like(s.b_n, counts);
  return out;
}
