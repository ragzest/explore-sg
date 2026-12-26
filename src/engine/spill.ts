import { STYLE, type Sections } from '../data/schema';
import { polygons, type Lay } from './geometry';
import { boxOf, decksOf, isHDB, styleOf } from './solids';

/** Metres between two lights along a wall, and from the wall to them. */
const APART = 6.5, OUT = 1;

/**
 * How brightly the ground floor of a building shines onto the pavement at night, where 1 is the middle of a street lamp's pool.
 * Follows what facades.ts draws there: shops, lobbies with glass walls, or an open void deck. An estimate, nobody records this.
 */
export function shine(s: Sections, i: number, area: number): number {
  const style = styleOf(s, i), high = s.b_top[i] / 10, shops = !!s.b_ground?.[i];
  if (s.b_base[i]) return 0;
  if (isHDB(style)) return shops ? 0.75 : high > 12 ? 0.22 : 0;
  if (style === STYLE.CARPARK) return decksOf(s, i, area)?.shops ? 0.75 : 0;
  if (style === STYLE.SHOPHOUSE) return 0.5;
  if (style === STYLE.MALL || style === STYLE.HDB_SHOPS) return 0.85;
  if (style === STYLE.OFFICE_GLASS || style === STYLE.OFFICE_GRID) return high > 8 ? 0.6 : 0;
  return style === STYLE.CONDO_TOWER ? 0.35 : 0;
}

/** Lights in front of the walls of an outline (x east, y north, anticlockwise). Gives x, y pairs. */
export function along(flat: ArrayLike<number>, n: number, apart = APART): number[] {
  const out: number[] = [];
  let left = apart / 2;
  for (let j = 0; j < n; j++) {
    const k = (j + 1) % n, x = flat[j * 2], y = flat[j * 2 + 1], dx = flat[k * 2] - x, dy = flat[k * 2 + 1] - y, len = Math.hypot(dx, dy);
    for (; left < len; left += apart) out.push(x + (dx * left + dy * OUT) / len, y + (dy * left - dx * OUT) / len);
    left -= len;
  }
  return out;
}

/**
 * The lit ground floors of a tile, in the form that spills() in halos.ts takes: east, height of the ground, south, brightness.
 * (ox, oy) is the middle of the tile.
 */
export function spill(s: Sections, scale: number, ox: number, oy: number, lay: Lay): Float32Array {
  const out: number[] = [];
  for (const { i, flat, ends } of polygons(s, 'b', scale)) {
    const n = ends[0], b = boxOf(flat, n), power = shine(s, i, b.area);
    if (!power) continue;
    // Shophouses stand wall to wall, so only the two short sides are open
    const row = styleOf(s, i) === STYLE.SHOPHOUSE && b.d < 5, c = Math.cos(b.angle), e = Math.sin(b.angle);
    const at = row ? [1, -1].flatMap((k) => [b.x + c * k * (b.w + OUT), b.y + e * k * (b.w + OUT)]) : along(flat, n);
    for (let k = 0; k < at.length; k += 2) out.push(at[k] + ox, lay(at[k], at[k + 1]), -(at[k + 1] + oy), power);
  }
  return Float32Array.from(out);
}
