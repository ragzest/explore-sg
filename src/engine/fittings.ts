import { STYLE, type Sections } from '../data/schema';
import { Buf, polygons, type Lay } from './geometry';
import { footing, kin, runs, styleOf, wallTone } from './solids';

/**
 * Things that stick out of private buildings: balconies, floor slabs, sunshades, fins and entrance canopies.
 * All are boxes, so one instanced model draws them. They follow the same bays as cityBays() and cityBay() in facades-city.ts,
 * so a balcony sits in front of the opening the wall shader paints. Keep the two in step.
 */
export interface Fittings {
  /** Per box: middle of its back edge (x, height, z), then ground level. */
  at: Float32Array;
  /** Per box: width along the wall, height, depth, and direction it sticks out in, radians clockwise from north. */
  size: Float32Array;
  /** Per box: colour in linear light, then building category. */
  tone: Uint8Array;
  /** Boxes sorted by 500 m block: where each of the nine starts, plus an end marker. */
  start: Uint32Array;
}
const CELLS = 3, CELL = 500, HALF = 750;
const grey = (v: number) => [v * 255, v * 255, v * 0.98 * 255], mix = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);
/** Added to the category of glass rails, which are drawn see-through. */
export const GLASS = 128;

/** How a condominium design divides its walls: bay width, bays per pattern, and which of them have a balcony. */
const CONDO: { bay: number; every: number; open: number[]; deep: number; solid?: boolean }[] = [
  { bay: 3.6, every: 4, open: [0], deep: 0.9, solid: true }, { bay: 3.9, every: 5, open: [0, 3], deep: 1.2 }, { bay: 4.4, every: 5, open: [0, 1, 2, 3], deep: 1.1 },
  { bay: 3, every: 4, open: [0], deep: 1 }, { bay: 4, every: 4, open: [], deep: 0 },
];

export function fittings(s: Sections, scale: number, lay?: Lay): Fittings {
  const { level } = footing(s, scale, lay), like = kin(s, scale), cells = Array.from({ length: CELLS * CELLS }, () => ({ at: new Buf(new Float32Array(256)), size: new Buf(new Float32Array(256)), tone: new Buf(new Uint8Array(256)) }));
  for (const { i, flat, ends } of polygons(s, 'b', scale)) {
    const style = styleOf(s, i), condo = style === STYLE.CONDO_TOWER || style === STYLE.CONDO_LOW, office = style === STYLE.OFFICE_GLASS || style === STYLE.OFFICE_GRID, mall = style === STYLE.MALL;
    if (!condo && !office && !mall) continue;
    const base = s.b_base[i] / 10, top = s.b_top[i] / 10, va = Math.floor(like[i] / 51.2), cat = s.b_cat[i], n = ends[0], hotel = cat === 13;
    if (top - base < 6) continue;
    const r = runs(flat, 0, n), tone = wallTone(s, i, like[i]), trim = mix(tone, grey(0.72), 0.6), metal = grey(0.5);
    const cx = Math.max(0, Math.min(CELLS - 1, Math.floor((flat[0] + HALF) / CELL))), cy = Math.max(0, Math.min(CELLS - 1, Math.floor((flat[1] + HALF) / CELL))), c = cells[cy * CELLS + cx];
    let entrance = -1, widest = 9;
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n, x0 = flat[j * 2], y0 = flat[j * 2 + 1], len = r.len[j], tx = (flat[k * 2] - x0) / len, ty = (flat[k * 2 + 1] - y0) / len, turn = Math.atan2(ty, -tx);
      /** A box whose middle is `u` metres along this edge and whose foot is `y` above the building's floor. */
      const put = (u: number, y: number, w: number, h: number, d: number, col: number[], glass = false, out = 0) => {
        c.at.push(x0 + tx * u + ty * out, y, -(y0 + ty * u - tx * out), level[i]);
        c.size.push(w, h, d, turn);
        c.tone.push(col[0], col[1], col[2], glass ? cat + GLASS : cat);
      };
      if (len > widest) { widest = len; entrance = j; }
      const L = r.span[j], from = r.u[j];
      if (condo) {
        const d = CONDO[va], gh = style === STYLE.CONDO_TOWER ? 4.2 : 0, fh = 3.2, bays = Math.max(1, Math.floor(L / d.bay + 0.5)), w = L / bays;
        if (L < 5 || bays < 2 || !d.open.length) continue;
        for (let b = Math.ceil(from / w - 0.5); (b + 0.5) * w < from + len && b < bays; b++) {
          if (!d.open.includes(b % d.every)) continue;
          const u = (b + 0.5) * w - from, joined = va === 2, wide = joined ? w : w - 0.2, slab = va === 2 ? mix(tone, grey(0.84), 0.8) : trim;
          for (let f = 0, y = gh; y + fh < top - 0.55; f++, y += fh) {
            if (y < base + 0.1 || (!gh && !f)) continue;
            put(u, y - 0.12, wide, 0.24, d.deep, slab);
            if (d.solid) { put(u, y + 0.12, wide, 0.9, 0.12, tone, false, d.deep - 0.12); }
            else put(u, y + 0.12, wide, 0.98, 0.05, grey(0.62), true, d.deep - 0.07);
          }
        }
      } else if (office && !hotel) {
        if (len < 4) continue;
        const glass = style === STYLE.OFFICE_GLASS, gh = glass ? (top > 60 ? 8 : 5.5) : 4.4, fh = glass ? 3.9 : 3.6;
        if (glass ? va === 1 : va === 0 || va === 4) { // a sunshade over every row of windows
          for (let y = gh; y + fh < top - 0.55; y += fh) if (y > base) put(len / 2, y + (glass ? fh - 0.12 : va ? 3 : 2.85), len, 0.12, glass ? 0.55 : va ? 0.8 : 0.45, glass ? metal : trim);
        } else if (glass ? va === 2 : va === 2) { // fins from top to bottom
          const bay = glass ? 2.4 : 2.2, bays = Math.max(1, Math.floor(L / bay + 0.5)), w = L / bays, y = Math.max(gh, base), h = top - (glass && top > 60 ? 4.5 : 1) - y;
          if (h > 3) for (let b = Math.ceil(from / w); b * w <= from + len && b <= bays; b++) put(b * w - from, y, glass ? 0.14 : 0.3, h, 0.4, glass ? metal : tone);
        }
      } else if (mall && !base && len > 10) put(len / 2, Math.min(5.4, top - 1.5), len - 0.4, 0.2, 2.2, metal); // a canopy along the shops, over their signs
    }
    if ((office || (condo && style === STYLE.CONDO_TOWER)) && !base && entrance >= 0) { // a porch over the way in, on the longest wall
      const j = entrance, k = (j + 1) % n, w = Math.min(12, widest * 0.5), tx = (flat[k * 2] - flat[j * 2]) / r.len[j], ty = (flat[k * 2 + 1] - flat[j * 2 + 1]) / r.len[j], x = (flat[j * 2] + flat[k * 2]) / 2, y = (flat[j * 2 + 1] + flat[k * 2 + 1]) / 2;
      const deep = hotel ? 6 : 3.2, high = office ? 4 : 3.5, turn = Math.atan2(ty, -tx);
      c.at.push(x, high, -y, level[i]); c.size.push(w, 0.35, deep, turn); c.tone.push(metal[0], metal[1], metal[2], cat);
      for (const e of [-1, 1]) { const q = e * (w / 2 - 0.5), o = deep - 0.6; c.at.push(x + tx * q + ty * o, -1, -(y + ty * q - tx * o), level[i]); c.size.push(0.3, high + 1, 0.3, turn); c.tone.push(metal[0], metal[1], metal[2], cat); }
    }
  }
  const start = new Uint32Array(cells.length + 1);
  cells.forEach((c, i) => { start[i + 1] = start[i] + c.at.n / 4; });
  const at = new Float32Array(start[cells.length] * 4), size = new Float32Array(at.length), tone = new Uint8Array(at.length);
  cells.forEach((c, i) => { at.set(c.at.done(), start[i] * 4); size.set(c.size.done(), start[i] * 4); tone.set(c.tone.done(), start[i] * 4); });
  return { at, size, tone, start };
}
