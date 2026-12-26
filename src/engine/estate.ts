import { STYLE, type BuildingMeta, type Sections } from '../data/schema';
import { FLOOR, GROUND, ROOM, bayWidth, bold, lobbySide, opening, room, shift } from './facades-hdb';
import { CORAL, EDGE, FOLDED, GREENS, ash, mint, planAccent, planOf, planTone, seenBox, seenFrame, seenParts } from './seen';
import { Buf, pointInRing, polygons, type Lay } from './geometry';
import { boxOf, coresOf, deckAt, decksOf, footing, gardenOn, hdbTone, isHDB, liftSide, roundBox, runs, spotOf, streetTint, styleOf, towersOf } from './solids';

/**
 * What hangs on HDB blocks and stands under them, for people on the street: sunshades, air conditioners, pipes, laundry poles,
 * plants on the corridor, and void deck furniture. Everything on a wall is a box, told apart by PART. All of it is estimated:
 * the walls and floors are real, but nobody records whose washing is out.
 */
export const PART = { CONCRETE: 0, COOLER: 1, CLOTHES: 2, PIPE: 3, SCREEN: 4, LEAVES: 5, POT: 6, METAL: 7, LETTERS: 8, DRAIN: 9 } as const;
/** The last two are not drawn: the middle of the lift doors and of the letterboxes, for whoever stands in front of them. */
export const FURNITURE = { TABLE: 0, BENCH: 1, BICYCLES: 2, BOARD: 3, CAR: 4, PLANTS: 5, MACHINES: 6, CHAIRS: 7, LIFT: 8, LETTERS: 9 } as const;

export interface Estate {
  /** Middle of the back edge (scene x, height, scene z), then ground level. */
  at: Float32Array;
  /** Width along the wall, height, depth, and direction it sticks out in, radians clockwise from north. */
  size: Float32Array;
  /** Colour in linear light, then PART. */
  tone: Uint8Array;
  /** x, z, ground level, direction and kind of each piece of furniture. */
  stand: Float32Array;
  /** Boxes are sorted into squares. For each: middle x and z, first box, end of the large boxes, end of all of them. */
  cells: Float32Array;
  /** Middle x and z, half length and width, angle, ground level and height of each block. */
  blocks: Float32Array;
}
const CELL = 50;
/** The floor of a void deck reaches this far beyond the wall. A strip of concrete with a drain runs along it. In metres. */
const LIP = 0.25, STRIP = 0.5;
/** Higher up, small things cannot be told apart from the street. */
const TALL = 42;

export function estate(s: Sections, scale: number, meta: BuildingMeta[], ox: number, oy: number, lay?: Lay): Estate {
  let homes: { flat: number[]; n: number }[] | undefined;
  const { level } = footing(s, scale, lay), cells = new Map<string, { x: number; z: number; big: number[]; small: number[] }>(), stand: number[] = [], blocks: number[] = [];
  for (const { i, flat, ends } of polygons(s, 'b', scale)) {
    const style = styleOf(s, i), top = s.b_top[i] / 10, n = ends[0];
    if (style === STYLE.CARPARK) { park(i, flat, n, level[i]); continue; }
    if (!isHDB(style) || s.b_base[i] || top < 9) continue;
    const spot = spotOf(flat), seed = Math.floor(spot * 255.99), tint = streetTint(meta[s.b_id[i]], spot), type = s.b_flat?.[i] ?? 0, plan = planOf(meta[s.b_id[i]]), tone = plan ? planTone[plan - 1] : hdbTone(s, i, style, tint);
    const b = boxOf(flat, n), side = liftSide(flat, n, b.angle, seed), slab = b.w > b.d * 2.2, ax = Math.cos(b.angle), ay = Math.sin(b.angle), r = runs(flat, 0, n);
    const pale = tone.map((v) => v + (235 - v) * 0.35), land = level[i], bw = bayWidth(style);
    // Sunshades: teal on red and yellow blocks, amber on blue and green ones
    const shade = !bold(style, tint) ? pale : Math.floor(tint * 7.99) % 2 ? [190, 105, 22] : [10, 82, 102];
    blocks.push(b.x + ox, -(b.y + oy), b.w, b.d, b.angle, land, top);
    let salt = seed * 7919 + 17;
    const chance = () => { salt = Math.imul(salt ^ (salt >>> 15), 2246822519) + 0x9e3779b9; salt ^= salt >>> 13; return (salt >>> 0) / 4294967296; };
    const set = (big: boolean, px: number, py: number, y: number, wide: number, high: number, deep: number, turn: number, col: number[], part: number) => {
      const x = px + ox, z = -(py + oy), key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { x: (Math.floor(x / CELL) + 0.5) * CELL, z: (Math.floor(z / CELL) + 0.5) * CELL, big: [], small: [] }));
      (big ? c.big : c.small).push(x, y, z, land, wide, high, deep, turn, col[0], col[1], col[2], part);
    };
    const parts = plan ? seenParts(plan, r.len, r.dir, b.angle) : null;
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n, len = r.len[j], x0 = flat[j * 2], y0 = flat[j * 2 + 1], tx = (flat[k * 2] - x0) / len, ty = (flat[k * 2 + 1] - y0) / len;
      const along = tx * ax + ty * ay, L = r.span[j], from = r.u[j], turn = Math.atan2(ty, -tx);
      if (L < 1.4) continue;
      if (parts) { photographed(j, parts[j], x0, y0, tx, ty, len, L, from, turn); continue; }
      if (slab && Math.abs(along) < 0.35) { // rainwater pipes on the blank ends
        const high = Math.min(TALL, top - 0.8) - GROUND;
        if (L > 6 && high > 6) for (const f of [0.16, 0.84]) if (f * L > from && f * L < from + len) set(true, x0 + tx * (f * L - from), y0 + ty * (f * L - from), GROUND, 0.14, high, 0.16, turn, pale, PART.PIPE);
        continue;
      }
      const lifts = slab && Math.abs(along) > 0.8 && -along * side > 0, bays = Math.max(1, Math.floor(L / bw + 0.5)), w = L / bays, skip = shift(Math.fround(L), seed);
      const put = (big: boolean, u: number, y: number, wide: number, high: number, deep: number, col: number[], part: number, out = 0) => set(big, x0 + tx * u + ty * out, y0 + ty * u - tx * out, y, wide, high, deep, turn, col, part);
      const fits = (y: number) => y + FLOOR < top - 0.75;
      // A ledge at every floor of the oldest blocks
      if (style === 1 && !lifts) for (let y = GROUND; fits(y) && y < TALL; y += FLOOR) put(true, len / 2, y - 0.06, len, 0.12, 0.14, pale, PART.CONCRETE);
      for (let q = Math.ceil(from / w - 0.5); q < bays && (q + 0.5) * w < from + len; q++) {
        const u = (q + 0.5) * w - from, lobby = lifts ? lobbySide(style, q) : 2;
        if (lobby === 0) {
          for (let y = GROUND; fits(y) && y < TALL; y += FLOOR) {
            put(true, u, y + 1.04, w, 0.09, 0.1, pale, PART.CONCRETE);
            const c = chance();
            if (c < 0.22) { const at = u + (chance() - 0.5) * w * 0.5, g = 0.5 + chance() * 0.5; put(false, at, y + 1.12, 0.7, 0.16, 0.2, [150, 62, 32], PART.POT, -0.12); put(false, at, y + 1.26, 0.85, 0.3 + 0.3 * g, 0.4, [30 * g, 78 * g, 16], PART.LEAVES, -0.2); }
            else if (c < 0.33) { // washing on a pole under the ceiling, along the corridor
              const long = Math.min(w - 0.3, 2.3), high = 0.7 + chance() * 0.25, v = u - long / 2, hue = Math.floor(chance() * 255), way = Math.atan2(tx, ty);
              set(false, x0 + tx * v + ty * 0.06, y0 + ty * v - tx * 0.06, y + 2.34, 0.03, 0.03, long, way, [170, 150, 100], PART.METAL);
              set(false, x0 + tx * v + ty * 0.06, y0 + ty * v - tx * 0.06, y + 2.34 - high, 0.02, high, long, way, [hue, Math.floor(chance() * 255), 0], PART.CLOTHES);
            }
          }
          // Posts that carry the corridor
          if (q % 2 === 0) put(true, (q * w) - from, GROUND, 0.22, Math.max(0, Math.floor((top - 0.75 - GROUND) / FLOOR)) * FLOOR, 0.12, tone, PART.CONCRETE);
          continue;
        }
        if (lobby === 1) continue;
        const kind = room(type, q + skip), [x1, sill, x2, head] = opening(style, kind, w), next = room(type, q + skip + 1), wide = x2 - x1, floors = Math.max(0, Math.floor((top - 0.75 - GROUND) / FLOOR));
        if (kind === ROOM.YARD || kind === ROOM.BATH) { // soil pipes run down beside kitchens and bathrooms
          put(true, u + (q % 2 ? 1 : -1) * (w / 2 - 0.12), GROUND - 0.3, 0.11, floors * FLOOR + 0.6, 0.13, pale, PART.PIPE);
          if (style < 3) put(true, u + (q % 2 ? 1 : -1) * (w / 2 - 0.3), GROUND - 0.3, 0.07, floors * FLOOR + 0.6, 0.1, pale, PART.PIPE);
        }
        // Fins between homes: on old slabs, and as bold strips on the newest towers
        if (kind === next && (style === 1 || style === 4) && (q + 1) * w < from + len) put(true, (q + 1) * w - from, GROUND, style === 4 ? 0.2 : 0.14, floors * FLOOR, style === 4 ? 0.5 : 0.42, pale, PART.CONCRETE);
        for (let y = GROUND; fits(y) && y < TALL; y += FLOOR) {
          if (kind === ROOM.YARD) {
            if (style < 4 && chance() < 0.34 && !(s.b_ground?.[i] && y < GROUND + FLOOR)) { // washing on poles held in sockets under the yard, but not in front of the signs of shops
              const poles = 1 + Math.floor(chance() * 3);
              for (let p = 0; p < poles; p++) {
                const at = u + (p - (poles - 1) / 2) * 0.42, long = 1.9 + chance() * 0.5, h = 0.75 + chance() * 0.35, hue = Math.floor(chance() * 255);
                put(false, at, y + sill - 0.1, 0.035, 0.035, long + 0.1, [170, 150, 100], PART.METAL);
                put(false, at, y + sill - 0.09 - h, 0.02, h, long, [hue, Math.floor(chance() * 255), 0], PART.CLOTHES);
              }
            }
            if (style === 4) put(true, u, y + 0.05, w - 0.5, 1.0, 0.6, pale.map((v) => v * 0.62), PART.SCREEN); // coolers stand behind louvres
            continue;
          }
          if (kind === ROOM.BATH) continue;
          if (style < 3 || shade !== pale) put(true, u, y + head + 0.08, wide + 0.36, shade === pale ? 0.08 : 0.2, 0.48, shade, PART.CONCRETE);
          if (style === 3 && kind === ROOM.LIVING) put(true, u, y + sill - 0.14, wide + 0.3, 0.14, 0.4, pale, PART.CONCRETE);
          // Casement windows, some of them open
          const tall = head - sill - 0.44;
          if (style > 1 && tall > 0.7) for (const e of [-1, 1]) if (chance() < 0.2) put(false, u + e * (wide / 2 - 0.05), y + sill + 0.03, 0.035, tall, 0.5, [186, 189, 190], PART.METAL);
          if (style < 4 && kind === ROOM.BED && chance() < 0.72) {
            const at = u + (q % 2 ? 0.25 : -0.25);
            put(true, at, y + sill - 0.76, 1.0, 0.07, 0.48, pale, PART.CONCRETE);
            put(false, at, y + sill - 0.69, 0.82, 0.56, 0.36, [196, 197, 192], PART.COOLER, 0.06);
          }
        }
      }
    }
    if (!s.b_ground[i] && top > 12) { furnish(); if (lay) drains(lay); }

    /** What sticks out of a wall that is known from photos: ledges over the windows, painted frames, boxes under them, see seen.ts. */
    function photographed(j: number, part: number, x0: number, y0: number, tx: number, ty: number, len: number, L: number, from: number, turn: number) {
      const bays = Math.max(1, Math.floor(L / bw + 0.5)), w = L / bays, green = plan === GREENS, boxed = plan === FOLDED || plan === CORAL, accent = planAccent[plan - 1];
      const put = (big: boolean, u: number, y: number, wide: number, high: number, deep: number, col: number[], kind: number = PART.CONCRETE, out = 0) => set(big, x0 + tx * u + ty * out, y0 + ty * u - tx * out, y, wide, high, deep, turn, col, kind);
      for (let q = Math.ceil(from / w - 0.5); q < bays && (q + 0.5) * w < from + len; q++) {
        const u = (q + 0.5) * w - from, box = seenBox(plan, part, q, bays, w);
        if (!box) continue;
        const [x1, sill, x2, head] = box, wide = x2 - x1, mid = u - w / 2 + (x1 + x2) / 2;
        for (let f = 0, y = GROUND; y + FLOOR < top - 0.75 && y < TALL; f++, y += FLOOR) {
          const kind = green && part === EDGE.FRAMES ? seenFrame(f, q) : 0;
          if (kind) { // a box round the window, split like the paint behind it
            const strong = kind > 1 ? mint : accent, e = q % 2 ? 1 : -1, side = wide / 2 + 0.24;
            put(true, mid + e * side, y + 0.3, 0.2, 2.3, 0.42, strong); put(true, mid - e * side, y + 0.3, 0.2, 2.3, 0.42, ash);
            put(true, mid + e * wide * 0.2, y + head + 0.2, wide * 0.6, 0.2, 0.42, strong); put(true, mid - e * wide * 0.3, y + head + 0.2, wide * 0.4, 0.2, 0.42, ash);
            continue;
          }
          if (green) put(true, mid, y + head + 0.1, wide + (part === EDGE.CORNER ? 0.9 : 0.4), 0.1, 0.42, pale);
          if (green && part === EDGE.MIDDLE) for (const e of [-1, 1]) put(true, mid + e * (wide / 2 + 0.1), y + sill - 0.15, 0.12, head - sill + 0.3, 0.26, pale); // white fins on both sides
          if (boxed && part !== EDGE.SMALL) put(true, mid, y + 0.1, Math.min(len, 2.5), 0.78, 0.36, part === EDGE.FRAMES ? accent : pale);
          else if (part === EDGE.SMALL && chance() < 0.6) { put(true, u, y + sill - 0.76, 1, 0.07, 0.48, pale); put(false, u, y + sill - 0.69, 0.82, 0.56, 0.36, [196, 197, 192], PART.COOLER, 0.06); }
          if (part !== EDGE.SMALL) for (const e of [-1, 1]) if (chance() < 0.16) put(false, mid + e * (wide / 2 - 0.05), y + sill + 0.03, 0.035, head - sill - 0.44, 0.5, [186, 189, 190], PART.METAL);
        }
      }
      if (boxed && part === EDGE.BLANK && len > 0.8 && j % 2) put(true, len / 2, GROUND - 0.3, 0.12, Math.min(TALL, top - 0.8) - GROUND, 0.14, pale, PART.PIPE);
    }

    /** Rain runs off along the foot of the block. Each piece slopes with the ground, and its tone holds how far it rises, in centimetres, instead of a colour. */
    function drains(lay: Lay) {
      const bend = (j: number) => Math.sin(r.dir[(j + 1) % n] - r.dir[j]); // over 0 at an outer corner
      for (let j = 0; j < n; j++) {
        const len = r.len[j], x0 = flat[j * 2], y0 = flat[j * 2 + 1], tx = Math.cos(r.dir[j]), ty = Math.sin(r.dir[j]), a = bend((j + n - 1) % n), z = bend(j);
        // The strips of two walls meet at a corner without lying over each other
        const from = a > 0.5 ? -LIP : a < -0.5 ? LIP + STRIP : 0, to = len + (z > 0.5 ? LIP + STRIP : z < -0.5 ? -LIP : 0), many = Math.max(1, Math.round((to - from) / 4)), long = (to - from) / many;
        if (long < 0.3) continue;
        const px = (u: number) => x0 + tx * u + ty * (LIP + STRIP / 2), py = (u: number) => y0 + ty * u - tx * (LIP + STRIP / 2);
        for (let k = 0; k < many; k++) {
          const u = from + long * k, h0 = lay(px(u), py(u)), h1 = lay(px(u + long), py(u + long)), mid = u + long / 2;
          if (land + 0.1 < Math.max(h0, h1) || Math.abs(h1 - h0) > 1.2) continue; // the ground reaches the floor
          set(false, x0 + tx * mid + ty * LIP, y0 + ty * mid - tx * LIP, (h0 + h1) / 2 - land, long, 0.026 + (j % 3) * 0.004, STRIP, Math.atan2(ty, -tx), [128 + Math.round((h1 - h0) * 100), 0, 0], PART.DRAIN);
        }
      }
    }

    /** Void decks have stone tables, benches, bicycles and a notice board, kept clear of the lift cores that extrude() puts on the middle line. */
    function furnish() {
      const cores = Math.max(1, Math.round(b.w / 16)), { w: cw, d: cd, at } = coresOf(b, flat, n);
      // Letterboxes hang on the side of each core that has no lifts, see FACE.CORE in facades.ts
      const back = -ay * 0.83 - ax * 0.56 > 0 ? -1 : 1, bx = -ay * back, by = ax * back;
      if (cw > 2.8) for (const [x, y] of at) set(true, x + bx * cd, y + by * cd, 0.62, 2.4, 1.28, 0.36, Math.atan2(bx, by), [168, 172, 174], PART.LETTERS);
      // Drinks machines stand against the end of a core, beside the doorway to its stairs
      if (cw > 2.8 && cd > 2.5) for (const [x, y] of at) if (chance() < 0.3) {
        const e = chance() < 0.5 ? 1 : -1, p = e * (cw + 0.42), q = 1.62;
        stand.push(x + ax * p - ay * q + ox, -(y + ay * p + ax * q + oy), land + 0.14, Math.PI / 2 - b.angle + (e > 0 ? 0 : Math.PI), FURNITURE.MACHINES);
      }
      const room_ = (x: number, y: number, m: number) => [[m, 0], [-m, 0], [0, m], [0, -m]].every(([p, q]) => pointInRing(flat, n, x + p, y + q));
      if (cw > 2.8) for (const [x, y] of at) for (const [side, kind] of [[-1, FURNITURE.LIFT], [1, FURNITURE.LETTERS]] as const) {
        const u = x + bx * cd * side, v = y + by * cd * side;
        if (room_(u + bx * side, v + by * side, 1)) stand.push(u + ox, -(v + oy), land + 0.14, Math.atan2(-bx * side, -by * side), kind);
      }
      for (let q = 0; q < cores * 2; q++) {
        const p = ((q + 0.5) / (cores * 2) - 0.5) * 2 * b.w;
        for (const e of [-1, 1]) {
          const c = chance(), away = (chance() - 0.5) * 2 + e * Math.max(b.d * 0.45, 1.5), x = b.x + ax * p - ay * away, y = b.y + ay * p + ax * away;
          if (c > 0.84 || !room_(x, y, 1.5) || at.some(([u, v]) => Math.abs((x - u) * ax + (y - v) * ay) < cw + 1.4 && Math.abs((y - v) * ax - (x - u) * ay) < cd + 1.4)) continue;
          const kind = c < 0.24 ? FURNITURE.TABLE : c < 0.38 ? FURNITURE.BENCH : c < 0.51 ? FURNITURE.BICYCLES : c < 0.59 ? FURNITURE.BOARD : c < 0.73 ? FURNITURE.PLANTS : FURNITURE.CHAIRS;
          stand.push(x + ox, -(y + oy), land + 0.14, Math.PI / 2 - b.angle + (e > 0 ? 0 : Math.PI) + (kind === FURNITURE.TABLE ? chance() : 0), kind);
        }
      }
    }
  }

  /** Cars along the edge of every deck, nose in, where people outside can see them. How full it is, is a guess. */
  function park(i: number, flat: number[], n: number, land: number) {
    const b = boxOf(flat, n), decks = decksOf(s, i, b.area), towers = towersOf(b), c = Math.cos(b.angle), e = Math.sin(b.angle), [w, d] = roundBox(b).map((v) => v / 4);
    if (!decks || b.d < 7) return;
    let salt = Math.floor(spotOf(flat) * 1e6);
    const chance = () => { salt = Math.imul(salt ^ (salt >>> 15), 2246822519) + 0x9e3779b9; salt ^= salt >>> 13; return (salt >>> 0) / 4294967296; };
    // The lots are painted by the shader, in LOTS of facades.ts: 2.5 m wide along all four sides, clear of the corners
    if (gardenOn(s, i)) { // benches, tables and pots in the roof garden, clear of the blocks that stand through it
      homes ??= [...polygons(s, 'b', scale)].filter((p) => isHDB(styleOf(s, p.i))).map((p) => ({ flat: [...p.flat], n: p.ends[0] }));
      const z = land + deckAt(decks, decks.count) + 0.02, clear = (x: number, y: number) => [[2, 2], [-2, 2], [2, -2], [-2, -2]].every(([p, q]) => pointInRing(flat, n, x + p, y + q) && !homes!.some((h) => pointInRing(h.flat, h.n, x + p, y + q)));
      for (let p = 5 - b.w; p < b.w; p += 13) for (let q = 5 - b.d; q < b.d; q += 13) {
        const u = p + 7 * chance(), v = q + 7 * chance(), x = b.x + u * c - v * e, y = b.y + u * e + v * c, k = chance(), turn = chance() * 6.28;
        if (k < 0.6 && !towers.some(([g, h]) => Math.hypot(g - x, h - y) < 6) && clear(x, y)) stand.push(x + ox, -(y + oy), z, turn, k < 0.15 ? FURNITURE.TABLE : k < 0.33 ? FURNITURE.BENCH : FURNITURE.PLANTS);
      }
    }
    const last = gardenOn(s, i) ? decks.count - 1 : decks.count; // no cars in a roof garden
    for (let l = decks.shops ? 1 : 0; l <= last; l++) for (let j = 0; j < 4; j++) {
      const half = j % 2 ? d : w, out = j % 2 ? w : d, [tx, ty] = [[c, e], [-e, c], [-c, -e], [e, -c]][j];
      for (let u = 6.5; u < half * 2 - 6; u += 2.5) {
        const x = b.x + tx * (u - half) + ty * (out - 2.8), y = b.y + ty * (u - half) - tx * (out - 2.8), nose = 2.4;
        if (chance() > (l === decks.count ? 0.3 : 0.68) || ![-1, 1].every((g) => [-1, 1].every((h) => pointInRing(flat, n, x + ty * nose * g + tx * h, y - tx * nose * g + ty * h))) || towers.some(([p, q]) => Math.hypot(p - x, q - y) < 5.5)) continue;
        stand.push(x + ox, -(y + oy), land + deckAt(decks, l) + 0.02, Math.atan2(ty, -tx) + (chance() < 0.3 ? Math.PI : 0), FURNITURE.CAR);
      }
    }
  }
  const at = new Buf(new Float32Array(1 << 14)), size = new Buf(new Float32Array(1 << 14)), tone = new Buf(new Uint8Array(1 << 14)), index: number[] = [];
  for (const c of cells.values()) {
    const first = at.n / 4;
    let large = first;
    for (const list of [c.big, c.small]) {
      for (let k = 0; k < list.length; k += 12) { at.push(list[k], list[k + 1], list[k + 2], list[k + 3]); size.push(list[k + 4], list[k + 5], list[k + 6], list[k + 7]); tone.push(list[k + 8], list[k + 9], list[k + 10], list[k + 11]); }
      if (list === c.big) large = at.n / 4;
    }
    index.push(c.x, c.z, first, large, at.n / 4);
  }
  return { at: at.done(), size: size.done(), tone: tone.done(), stand: Float32Array.from(stand), cells: Float32Array.from(index), blocks: Float32Array.from(blocks) };
}
