import earcut from 'earcut';
import { STYLE, type BuildingMeta, type Sections } from '../data/schema';
import { EDGE, FINS, GREENS, SEEN, planOf, planTone, planTrim, seenParts } from './seen';
import { Buf, hash, longestEdge, pointInRing, polygons, type Lay, type Mesh } from './geometry';

/** What a face is, so the shader knows how to paint it. Keep in step with facades.ts. */
export const FACE = { SIDE: 0, FRONT: 1, END: 2, PARTY: 3, ROOF: 9, TILES: 10, SOLAR: 11, PLANT: 12, CONCRETE: 13, SOFFIT: 14, FLOOR: 15, CORE: 16, METAL: 17, PARKING: 18, GARDEN: 19 } as const;

export interface Solids extends Mesh {
  normal: Int8Array; aInfo: Uint8Array; aWall: Float32Array; aSpan: Float32Array; aStyle: Uint8Array; aTone: Uint8Array;
  /** First index of each solid, plus an end marker. */
  start: Uint32Array;
}

/** Wall colours seen on real blocks of each style. A mapped colour always wins over these. */
const HDB = ['#f7f5f0', '#f3eee3', '#f1f1ee', '#f8f6f1', '#f2e8d6', '#eceeec', '#f5ebde', '#e9eef0'];
const CONDO = ['#f7f6f3', '#ebe6dc', '#d3d3d0', '#efd6c4', '#f7f6f3', '#c4c9cc', '#f0dfbf', '#dfdcd6', '#e0bda6', '#b9b4ab', '#f5f3ee', '#d4dcd2', '#e8d6cf', '#aea89f', '#f3ead2', '#c9d5dd'];
const HOUSES = ['#f8f5ec', '#f3e8d2', '#f7f6f2', '#f5e2b8', '#e4ddd0', '#f8efe0', '#eed3b4', '#d3dbdc', '#f1f0ec', '#dbe3d0', '#f3cfb6', '#fbf7ea'];
const SHOPS = ['#f2d8a0', '#a9d0c4', '#f0b9a0', '#9ec4de', '#f6efdf', '#d5e0b0', '#e7a7a3', '#cdb9dc', '#f4c37d', '#8fbcb0', '#f7e6b5', '#e58f7b'];
const GLASS = ['#6b93ab', '#54748f', '#8aa5b0', '#48627c', '#a3b4bd', '#5f8a94', '#97958c', '#3f5a78', '#7d9db8', '#b4a58e', '#5b5f63', '#7a6a58'];
const OFFICES = ['#e4e0d8', '#c9b7a4', '#c6c4bf', '#eceae4', '#cbb193', '#a3a6a8', '#e9eaea', '#b08d78', '#8f8a84', '#b4bdc3', '#d8d8d4'];
const SHEDS = ['#d9dcdb', '#c6cdd0', '#e2dfd6', '#b7c4cb', '#cfd3cb', '#dcd3c2'];
const TONES: string[][] = [
  ['#e8e2d7', '#ddd6ca', '#e4e2dc', '#d9d0c2'], HDB, HDB, HDB, ['#fafaf7', '#f5f3ee', '#eff0f0', '#f6efe5', '#ebeae6'], ['#dcd8cf', '#e6e2d9', '#d2d0ca'], CONDO, CONDO,
  HOUSES, HOUSES, SHOPS, GLASS, OFFICES, ['#e6e2da', '#d8d3c9', '#cfd2d2', '#efece6'], SHEDS, ['#e2ddd2', '#d3d4d0', '#e9e4d8', '#c9ced0'],
  ['#f0e6d2', '#ecdcc0', '#e9e6dd', '#f1ddc8', '#e0e3dc'], ['#f5f2ea', '#efe9dc', '#f1e6d2'], ['#efe8da', '#e6ddcc', '#e9e4da'], ['#e9ebea', '#dfe3e3'], ['#d9dbd8', '#c9cfcd'],
];
const TILES = ['#a5573f', '#b4674a', '#94503c', '#8a4a3a', '#a86a50', '#7a5a4c', '#6b6460'];
const linear = (c: number) => Math.round(255 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
const parse = (h: string) => [1, 3, 5].map((k) => linear(parseInt(h.slice(k, k + 2), 16) / 255));
const TONE_RGB = TONES.map((l) => l.map(parse)), TILE_RGB = TILES.map(parse);
/** Mapped colours are often a pure web colour, so pull them towards what paint and tiles look like in daylight. */
const from565 = (c: number) => {
  const v = [(c >> 11) / 31, ((c >> 5) & 63) / 63, (c & 31) / 31], hi = Math.max(...v), lo = Math.min(...v), mid = (hi + lo) / 2;
  const k = hi - lo > 0.4 ? 0.4 / (hi - lo) : 1, m = Math.min(0.88, Math.max(0.22, mid > 0.45 && hi - lo > 0.5 ? mid - 0.05 : mid));
  return v.map((x) => linear(Math.min(0.95, Math.max(0.1, m + (x - mid) * k))));
};
/** A roof tagged plain red is a clay roof, and those differ from house to house: mostly the clay's own colour, a little of the tag. */
const weathered = (c: number, clay: number[]) => {
  const tag = from565(c), r = (c >> 11) / 31, g = ((c >> 5) & 63) / 63, b = (c & 31) / 31;
  return r - Math.max(g, b) > 0.45 ? tag.map((v, k) => Math.round(v * 0.15 + clay[k] * 0.85)) : tag;
};
/** Roof ids for solids that are all roof, shared with pipeline/styles.py. */
const DOME = 7, ONION = 8, SPIRE = 9;
/** Profiles as [share of the footprint, share of the height]. */
const DOME_CURVE = [[1, 0], [0.98, 0.2], [0.9, 0.44], [0.76, 0.65], [0.56, 0.83], [0.3, 0.95], [0, 1]];
const ONION_CURVE = [[0.9, 0], [1.08, 0.1], [1.14, 0.24], [1.06, 0.38], [0.84, 0.52], [0.52, 0.64], [0.24, 0.74], [0.1, 0.82], [0.05, 0.9], [0, 1]];
const GOLD = parse('#d8a93f');
const GREY = parse('#c9c7c1');
const DUCT = parse('#aeb4b6');
const CLAY = parse('#a5573f'), BRICK = parse('#8f4a38'), TERRACOTTA = parse('#bd6740');
/** Under the eaves of a precinct pavilion, in metres. */
const EAVES = 3.3;
/**
 * Precinct pavilions that HDB finished before 2005 have hipped roofs of clay tiles on posts with a brick foot, as in photographs of Ang Mo Kio.
 * Which ones exist, and where, is on record. That all of them look like this is an estimate. Roofs in category 12 are bus stops and the like.
 */
const pavilion = (s: Sections, i: number) => styleOf(s, i) === STYLE.CANOPY && s.b_cat[i] !== 12 && !s.b_base[i] && s.b_year[i] > 0 && s.b_year[i] < 105;

const DECK = 3.25;        // underside of the first floor over a void deck
const TURN = 0.3;         // walls bending less than this read as one curved wall

/** These follow the street, door by door, or have no floor of their own. */
const STREET = new Set<number>([STYLE.SHOPHOUSE, STYLE.TANK, STYLE.CANOPY]);

/** Where each solid stands: ground level for its walls, and the lowest ground its foundation must reach. */
export function footing(s: Sections, scale: number, lay: Lay | undefined, pick?: (i: number) => boolean, dx = 0, dy = 0) {
  const n = s.b_rings.length, level = new Float32Array(n), low = new Float32Array(n);
  if (!lay) return { level, low };
  // Parts of one building share a level, so towers stay on their podium
  const key = (i: number) => (s.b_id ? s.b_id[i] : i), all = new Map<number, { sum: number; n: number; max: number; top: number; deck: boolean; street: boolean }>();
  for (const { i, flat, ends } of polygons(s, 'b', scale)) {
    if (pick && !pick(i)) continue;
    let g = all.get(key(i));
    if (!g) all.set(key(i), (g = { sum: 0, n: 0, max: 0, top: 0, deck: false, street: false }));
    low[i] = Infinity;
    for (let k = 0; k < ends[0]; k++) {
      const h = lay(flat[k * 2] - dx, flat[k * 2 + 1] - dy);
      g.sum += h; g.n++; g.max = Math.max(g.max, h); low[i] = Math.min(low[i], h);
    }
    g.top = Math.max(g.top, s.b_top[i] / 10);
    const st = styleOf(s, i); if (isHDB(st) || st === STYLE.CARPARK) g.deck = true; if (STREET.has(st)) g.street = true;
  }
  // The ground floor stands on a plinth, level with the higher side of a slope. Otherwise the hill would run through it.
  // On steep land other buildings than HDB blocks dig in: how they really meet the slope is not known
  for (let i = 0; i < n; i++) { const g = all.get(key(i)); if (g) level[i] = Math.max(g.sum / g.n, g.max + 1.5 - g.top, g.deck ? g.max - 0.3 : g.street ? -Infinity : Math.min(g.max - 0.3, g.sum / g.n + 3)); }
  return { level, low };
}

/** Distance along the wall for each edge of a ring, restarting at every real corner. `head` is the edge that the wall starts with. */
export function runs(flat: number[], from: number, end: number) {
  const n = end - from, len = new Float64Array(n), dir = new Float64Array(n), u = new Float64Array(n), span = new Float64Array(n), head = new Uint16Array(n);
  for (let j = 0; j < n; j++) {
    const a = from + j, b = from + ((j + 1) % n), x = flat[b * 2] - flat[a * 2], y = flat[b * 2 + 1] - flat[a * 2 + 1];
    len[j] = Math.hypot(x, y) || 1e-3; dir[j] = Math.atan2(y, x);
  }
  const corner = (j: number) => Math.abs(Math.atan2(Math.sin(dir[j] - dir[(j + n - 1) % n]), Math.cos(dir[j] - dir[(j + n - 1) % n]))) > TURN;
  let first = 0;
  while (first < n && !corner(first)) first++;
  first %= n;
  for (let k = 0; k < n;) {
    const run = [];
    let at = 0;
    do { const j = (first + k) % n; run.push(j); u[j] = at; at += len[j]; k++; } while (k < n && !corner((first + k) % n));
    for (const j of run) { span[j] = at; head[j] = run[0]; }
  }
  return { len, dir, u, span, head };
}

/** The outline's own box: centre, half sizes and direction of its longest wall, and how much of the box it fills. */
export function boxOf(flat: number[], n: number) {
  const { angle } = longestEdge(flat, n), c = Math.cos(angle), s = Math.sin(angle);
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, area = 0;
  for (let i = 0; i < n; i++) {
    const x = flat[i * 2], y = flat[i * 2 + 1], j = (i + 1) % n, a = x * c + y * s, b = y * c - x * s;
    a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
    area += (x * flat[j * 2 + 1] - flat[j * 2] * y) / 2;
  }
  let w = (a1 - a0) / 2, d = (b1 - b0) / 2, ang = angle;
  const m = (a0 + a1) / 2, k = (b0 + b1) / 2, x = m * c - k * s, y = m * s + k * c;
  if (d > w) { [w, d] = [d, w]; ang += Math.PI / 2; }
  return { x, y, w, d, angle: ang, area: Math.abs(area), fill: Math.abs(area) / (4 * w * d || 1) };
}

/**
 * Which long side of a slab block has the lifts and corridors: 1 is the left of its length, -1 the right. Nobody publishes this,
 * but corridors run straight while bedrooms and service yards step in and out, so the side with fewer corners is the better guess.
 */
export function liftSide(flat: number[], n: number, angle: number, seed: number) {
  const ax = Math.cos(angle), ay = Math.sin(angle);
  let more = 0;
  for (let j = 0; j < n; j++) {
    const k = (j + 1) % n, dx = flat[k * 2] - flat[j * 2], dy = flat[k * 2 + 1] - flat[j * 2 + 1], l = Math.hypot(dx, dy) || 1, along = (dx * ax + dy * ay) / l;
    if (Math.abs(along) > 0.8) more += along > 0 ? -1 : 1;   // an edge that runs along the length has its outside on the right
  }
  return more > 0 ? -1 : more < 0 ? 1 : seed % 2 ? 1 : -1;
}

/** The outline moved inwards by `d`, with sharp corners kept from shooting off. */
export function inset(flat: number[], n: number, d: number) {
  const out: number[] = [];
  for (let j = 0; j < n; j++) {
    const p = (j + n - 1) % n, q = (j + 1) % n;
    const ax = flat[j * 2] - flat[p * 2], ay = flat[j * 2 + 1] - flat[p * 2 + 1], bx = flat[q * 2] - flat[j * 2], by = flat[q * 2 + 1] - flat[j * 2 + 1];
    const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1, mx = -ay / la - by / lb, my = ax / la + bx / lb;
    const k = d / Math.max(0.35, 1 + (ax * bx + ay * by) / (la * lb));
    out.push(flat[j * 2] + mx * k, flat[j * 2 + 1] + my * k);
  }
  return out;
}

/** The style a solid is drawn in. A tower that is part of a mall is not itself a mall: it has offices, rooms or flats. */
/** A low pyramid roof on the ground, as OpenStreetMap maps the large pavilions of estates and schools. It needs posts or walls under it. */
const tent = (s: Sections, i: number) => s.b_roof?.[i] === SPIRE && !s.b_base[i] && s.b_top[i] < 100;
export const styleOf = (s: Sections, i: number): number => { const st = s.b_style?.[i] ?? 0; return (st === STYLE.PLAIN || st === STYLE.SCHOOL || st === STYLE.HOUSE) && tent(s, i) ? STYLE.CANOPY : st === STYLE.MALL && s.b_top[i] > 450 ? STYLE.OFFICE_GLASS : st; };
/** Styles that choose between the designs in facades-city.ts. */
const SHARED: number[] = [STYLE.CONDO_TOWER, STYLE.CONDO_LOW, STYLE.OFFICE_GLASS, STYLE.OFFICE_GRID, STYLE.MALL, STYLE.FACTORY];

/**
 * A number for each solid that neighbours of the same kind share, so the towers of one condominium get one design and one colour.
 * Nothing on record says which towers belong together: this goes by distance and height. It must give the same answer
 * for the coarse outlines of the whole island as for the detailed ones, or buildings change as they come closer.
 */
export function kin(s: Sections, scale: number, dx = 0, dy = 0) {
  const out = new Uint8Array(s.b_rings.length), heads = new Map<number, { x: number; y: number; top: number; v: number }[]>();
  for (const { i, flat, ends } of polygons(s, 'b', scale)) {
    const { x, y } = boxOf(flat, ends[0]), style = styleOf(s, i), top = s.b_top[i], home = style === STYLE.CONDO_TOWER || style === STYLE.CONDO_LOW;
    const reach = home ? 120 : style === STYLE.FACTORY ? 60 : 30;
    // Everything else picks its own colour: a row of shophouses changes from door to door
    if (!SHARED.includes(style)) { out[i] = hash(`${Math.round((x - dx) / 3)},${Math.round((y - dy) / 3)},${top}`) % 256; continue; }
    if (s.b_ground?.[i]) { out[i] = s.b_ground[i]; continue; } // a design known from photographs, see LOOKS in pipeline/malls.py
    let l = heads.get(style);
    if (!l) heads.set(style, (l = []));
    let h = l.find((o) => Math.hypot(o.x - x, o.y - y) < reach && (!home || Math.abs(o.top - top) < 0.25 * o.top));
    if (!h) l.push((h = { x, y, top, v: hash(`${Math.round((x - dx) / 20)},${Math.round((y - dy) / 20)},${top}`) % 256 }));
    out[i] = h.v;
  }
  return out;
}

/**
 * How the row runs in which each shophouse or terrace house stands: 1 if its neighbours touch the long sides of its outline, -1 if they
 * touch the ends, 0 if there are none or both do. The ridge of the roof follows the row, so that tiles and not a gable face the street.
 */
export function rowsOf(s: Sections, scale: number) {
  const out = new Int8Array(s.b_rings.length), list: { i: number; n: number; flat: number[] }[] = [];
  const cell = (x: number, y: number) => `${Math.floor(x / 25)},${Math.floor(y / 25)}`, near = new Map<string, number[]>();
  for (const { i, flat, ends } of polygons(s, 'b', scale)) {
    const st = styleOf(s, i);
    if (st !== STYLE.SHOPHOUSE && st !== STYLE.HOUSE_ROW) continue;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < ends[0]; k++) { x0 = Math.min(x0, flat[k * 2]); x1 = Math.max(x1, flat[k * 2]); y0 = Math.min(y0, flat[k * 2 + 1]); y1 = Math.max(y1, flat[k * 2 + 1]); }
    for (let x = Math.floor(x0 / 25); x <= Math.floor(x1 / 25); x++) for (let y = Math.floor(y0 / 25); y <= Math.floor(y1 / 25); y++) {
      const key = `${x},${y}`;
      if (!near.has(key)) near.set(key, []);
      near.get(key)!.push(list.length);
    }
    list.push({ i, n: ends[0], flat });
  }
  list.forEach(({ i, n, flat }, own) => {
    const b = boxOf(flat, n), c = Math.cos(b.angle), e = Math.sin(b.angle);
    const taken = (p: number, q: number) => {
      const x = b.x + p * c - q * e, y = b.y + p * e + q * c;
      return (near.get(cell(x, y)) ?? []).some((k) => k !== own && pointInRing(list[k].flat, list[k].n, x, y)) ? 1 : 0;
    };
    out[i] = Math.sign(taken(0, b.d + 0.8) + taken(0, -b.d - 0.8) - taken(b.w + 0.8, 0) - taken(-b.w - 0.8, 0));
  });
  return out;
}

/** Neighbouring blocks on one street share a colour scheme, as real precincts do. */
export const streetTint = (m: BuildingMeta | undefined, spot: number) => (planOf(m) ? 0.5 : m?.s ? SEEN[m.s] ?? (hash(m.s) % 997) / 997 : spot);
export const hdbTone = (s: Sections, i: number, style: number, tint: number) => {
  if (s.b_wall?.[i]) return from565(s.b_wall[i]);
  const l = TONE_RGB[style];
  return l[Math.floor(((tint * 7.3) % 1) * l.length * 0.9999)];
};
/** A number from 0 to 1 that is this building's own. */
export const spotOf = (flat: number[]) => (Math.abs(flat[0] * 12.9898 + flat[1] * 78.233) * 43.7585) % 1;

/** Colour of a private building's walls: mapped if there is one, or picked for its whole estate. */
export const wallTone = (s: Sections, i: number, shared: number) => {
  if (s.b_wall?.[i]) return from565(s.b_wall[i]);
  const l = TONE_RGB[styleOf(s, i)];
  return l[Math.floor(((shared * 0.618) % 1) * l.length * 0.9999)];
};

const H = STYLE;
export interface Decks { count: number; pitch: number; shops: number }
/**
 * Car parks with open decks: how many above the ground, the roof included, and the metres between them. Heights come from the storeys on record.
 * Where the register has shops or a market on the ground floor, that floor is closed and `shops` metres high.
 */
export const decksOf = (s: Sections, i: number, area: number): Decks | null => {
  const height = s.b_top[i] / 10, shops = s.b_ground?.[i] && height > 6.4 ? 3.6 : 0, count = Math.max(1, Math.round((height - 1.2 - shops) / 2.9));
  return styleOf(s, i) === H.CARPARK && !s.b_base[i] && height > 3.6 && area > 250 ? { count: count + (shops ? 1 : 0), pitch: (height - 1.1 - shops) / count, shops } : null;
};
/** A car park under a whole precinct, with a garden on its roof. pipeline/precinct.py marks it in the field that holds the flat type of a block. */
export const gardenOn = (s: Sections, i: number) => styleOf(s, i) === H.CARPARK && s.b_flat?.[i] === 7;
/** Height of a deck above the ground floor. */
export const deckAt = (d: Decks, l: number) => (l ? (d.shops || d.pitch) + (l - 1) * d.pitch : 0);
/** Stair and lift towers of a car park, along its middle line. */
export const towersOf = (b: { x: number; y: number; w: number; angle: number }) => [-0.7, 0.7].map((f) => [b.x + Math.cos(b.angle) * b.w * f, b.y + Math.sin(b.angle) * b.w * f]);
/** A straight ramp up the middle of a car park: half its length and width, or nothing where cars could not turn at both ends. */
export const rampOf = (b: { x: number; y: number; w: number; d: number; angle: number }, flat: number[], n: number, pitch: number) => {
  const long = Math.min(pitch * 4, b.w * 0.7 - 8), wide = 3, c = Math.cos(b.angle), e = Math.sin(b.angle);
  if (long < pitch * 3) return null;      // steeper than 1 in 6
  const clear = [-1, -0.5, 0, 0.5, 1].every((f) => [-1, 1].every((g) => { const p = f * (long + 5), q = g * (wide + 9); return pointInRing(flat, n, b.x + p * c - q * e, b.y + p * e + q * c); }));
  return clear ? { long, wide } : null;
};
/** Half the length and width of a building in steps of 25 cm, the way the shader gets them for floors and ceilings. */
export const roundBox = (b: { w: number; d: number }) => [Math.min(511, Math.round(b.w * 4)), Math.min(255, Math.round(b.d * 4))];
/** Metres from one row of solar panels on an HDB roof to the next. The shader draws their seams at the same distance, see FACE.SOLAR in facades.ts. */
const SOLAR_ROW = 2.6;
const SHIFTS = [0, 5, -5].flatMap((f) => [0, 0.35, -0.35, 0.6, -0.6].map((g) => [f, g]));
/** Lift and stair cores in a void deck, along its middle line, with half their length and width. */
export const coresOf = (b: { x: number; y: number; w: number; d: number; angle: number }, flat: number[], n: number) => {
  const count = Math.max(1, Math.round(b.w / 16)), w = Math.min(3.4, b.w * 0.3), d = Math.min(2.6, b.d * 0.42), c = Math.cos(b.angle), e = Math.sin(b.angle);
  const fits = (x: number, y: number) => [[w, d], [-w, d], [w, -d], [-w, -d], [0, 0]].every(([g, h]) => pointInRing(flat, n, x + g * c - h * e, y + g * e + h * c));
  const at: number[][] = [];
  // Blocks bend and step back, so the middle line can lie outside: look to both sides of it, and a little farther along
  for (let q = 0; q < count; q++) for (const [f, g] of SHIFTS) {
    const p = ((q + 0.5) / count - 0.5) * 2 * b.w + f, h = g * b.d, x = b.x + c * p - e * h, y = b.y + e * p + c * h;
    if (fits(x, y) && at.every(([v, z]) => Math.hypot(v - x, z - y) > 2 * w + 3)) { at.push([x, y]); break; }
  }
  return { w, d, at };
};
/** Columns under one edge of a building on stilts, just inside it: at least `apart` metres from all in `posts`, to which it adds them. Walls step in and out every few metres, but one column carries a step. */
export function columns(a: readonly number[], b: readonly number[], len: number, gap: number, apart: number, posts: number[][]) {
  const from = posts.length, c = Math.max(1, Math.round(len / gap)), dx = b[0] - a[0], dy = b[1] - a[1];
  if (len > 1.6) for (let q = 0; q < c; q++) {
    const f = (q + 0.08) / c, x = a[0] + dx * f - (dy / len) * 0.45, y = a[1] + dy * f + (dx / len) * 0.45;
    if (!posts.some(([p, o]) => Math.hypot(p - x, o - y) < apart)) posts.push([x, y]);
  }
  return posts.slice(from);
}
export const isHDB = (st: number) => st >= H.HDB_SLAB && st <= H.HDB_TOWER;

/**
 * Turns footprints into buildings. Scene axes: x east, y up, z south, so a footprint (x, north) maps to (x, -north).
 * aInfo = category, year - 1900, storeys, height source. aWall = metres along the wall, height, tint, ground height.
 * aSpan = length of the wall, height where the solid starts. aStyle = style, face, shared design (see kin) or what the ground floor is (HDB blocks add four times their flat type), seed. aTone = colour, number of the wall.
 */
export function extrude(s: Sections, scale: number, detail: boolean, meta: BuildingMeta[] = [], pick?: (i: number) => boolean, dx = 0, dy = 0, lay?: Lay): Solids {
  const cap = detail ? 1 << 17 : 1 << 12;
  const P = new Buf(new Float32Array(cap * 3)), N = new Buf(new Int8Array(cap * 4)), I = new Buf(new Uint8Array(cap * 4)), W = new Buf(new Float32Array(cap * 4));
  const A = new Buf(new Float32Array(cap * 2)), Y = new Buf(new Uint8Array(cap * 4)), T = new Buf(new Uint8Array(cap * 4)), X = new Buf(new Uint32Array(cap * 6)), S = new Buf(new Uint32Array(1024));
  let v = 0;
  const { b_base, b_top, b_cat, b_year, b_levels, b_src, b_id, b_ground, b_roof, b_roofc } = s, { level, low } = footing(s, scale, lay, pick, dx, dy), like = kin(s, scale, dx, dy), rows = rowsOf(s, scale);
  for (const { i, flat, holes, ends } of polygons(s, 'b', scale)) {
    if (pick && !pick(i)) continue;
    S.push(X.n);
    if (dx || dy) for (let k = 0; k < flat.length; k += 2) { flat[k] -= dx; flat[k + 1] -= dy; }
    const domed = (styleOf(s, i) === STYLE.CANOPY || tent(s, i)) && (s.b_roof?.[i] ?? 0) >= DOME && !b_base[i], tiled = !domed && pavilion(s, i), land = level[i], height = tiled || domed ? Math.min(EAVES, b_top[i] / 10) : b_top[i] / 10, top = land + height, cat = b_cat[i], style = styleOf(s, i), n = ends[0];
    const foot = lay && !b_base[i] ? Math.min(low[i], land) - 1 : land + b_base[i] / 10;
    const m = b_id ? meta[b_id[i]] : undefined, spot = spotOf(flat);
    // The blocks of one school share its colour, so it goes by a square of 350 m rather than by the street
    const tint = style === STYLE.SCHOOL ? spotOf([Math.round((flat[0] + dx) / 350) + 0.5, Math.round((flat[1] + dy) / 350) + 0.25]) : streetTint(m, spot), plan = isHDB(style) ? planOf(m) : 0, seed = Math.floor(spot * 255.99);
    const pickTone = (l: number[][], r: number) => l[Math.floor(r * l.length * 0.9999)];
    const tone = plan ? planTone[plan - 1] : isHDB(style) ? hdbTone(s, i, style, tint) : wallTone(s, i, like[i]);
    const tiles = b_roofc?.[i] ? weathered(b_roofc[i], pickTone(TILE_RGB, spot)) : pickTone(TILE_RGB, spot);
    let face: number = FACE.SIDE, ink = tone, span = 1, wall = 0, mark = plan ? plan * 10 : tint;
    const vert = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, h = height) => {
      P.push(x, y, z); N.push(nx * 127, ny * 127, nz * 127, 0); I.push(cat, b_year[i], b_levels[i], b_src[i]); W.push(u, h, mark, land);
      A.push(span, b_base[i] / 10); Y.push(style, face, SHARED.includes(style) ? like[i] : (b_ground?.[i] ?? 0) + (isHDB(style) ? 4 * (s.b_flat?.[i] ?? 0) : 0), seed); T.push(ink[0], ink[1], ink[2], wall);
      return v++;
    };
    /** A flat four-cornered face. Corners run anticlockwise seen from outside, as (east, north, up). */
    const quad = (c: number[][], u = [0, 0, 0, 0]) => {
      const [a, b, , d] = c, p = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const e = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], l = Math.hypot(e[0], e[1], e[2]) || 1;
      const k = v;
      c.forEach((w, j) => vert(w[0], w[2], -w[1], e[0] / l, e[2] / l, -e[1] / l, u[j]));
      X.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    /** A box standing at (x, y), turned by `angle`, from height z0 to z1. A lid of -1 leaves the top out, for columns that end in a ceiling. */
    const box = (x: number, y: number, w: number, d: number, angle: number, z0: number, z1: number, side: number, lid = side, under = false) => {
      const c = Math.cos(angle), e = Math.sin(angle), at = (p: number, q: number) => [x + p * c - q * e, y + p * e + q * c];
      const r = [at(-w, -d), at(w, -d), at(w, d), at(-w, d)];
      face = side;
      for (let j = 0; j < 4; j++) {
        const a = r[j], b = r[(j + 1) % 4], l = j % 2 ? 2 * d : 2 * w;
        span = l;
        quad([[...a, z0], [...b, z0], [...b, z1], [...a, z1]], [0, l, l, 0]);
      }
      if (lid >= 0) { face = lid; quad(r.map((a) => [...a, z1])); }
      if (under) quad([...r].reverse().map((a) => [...a, z0]));
      return r;
    };
    const cap3 = (pts: number[], hole: number[], y: number, up = true) => {
      const k = v, tri = earcut(pts, hole), was = span, inside = face === FACE.SOFFIT || face === FACE.FLOOR || face === FACE.PARKING || face === FACE.GARDEN || face === FACE.SOLAR || (isHDB(style) && face === FACE.ROOF);
      // Beams, tiles and painted lots line up with the building, so floors and ceilings carry their place in it: metres from the middle, along and across
      const o = inside ? boxOf(flat, n) : null, c = o ? Math.cos(o.angle) : 0, e = o ? Math.sin(o.angle) : 0, size = o ? roundBox(o) : [0, 0];
      for (let j = 0; j < pts.length / 2; j++) {
        const x = pts[j * 2], z = pts[j * 2 + 1], p = o ? x - o.x : 0, q = o ? z - o.y : 0;
        if (o) span = q * c - p * e;
        vert(x, y, -z, 0, up ? 1 : -1, 0, p * c + q * e, o ? -1 - size[0] - 512 * size[1] : height);
      }
      span = was;
      for (let t = 0; t < tri.length; t += 3) {
        const [p, q, r] = [tri[t], tri[t + 1], tri[t + 2]];
        const area = (pts[q * 2] - pts[p * 2]) * (pts[r * 2 + 1] - pts[p * 2 + 1]) - (pts[r * 2] - pts[p * 2]) * (pts[q * 2 + 1] - pts[p * 2 + 1]);
        if (area > 0 === up) X.push(k + p, k + q, k + r); else X.push(k + p, k + r, k + q);
      }
    };

    const roofed = b_roof?.[i] ?? 0;
    if (roofed >= DOME && !domed) { bulb(roofed, foot, top); continue; }
    const b = boxOf(flat, n), tall = height - b_base[i] / 10;
    const open = detail && !b_base[i] && ((isHDB(style) && !b_ground?.[i] && height > 12) || (style === H.CANOPY && height < 45 && b.area > (tiled || domed ? 6 : 2)));
    const rise = open ? (style === H.CANOPY ? Math.max(2.2, height - (height > 9 ? 0.8 : 0.35)) : DECK) : 0, base = open ? land + rise : foot;
    // Whatever goes less than half a metre into the ground shows through it, so posts of canopies end at the lowest ground
    const stand = style === H.CANOPY ? Math.min(low[i], land) : land; // and the columns of void decks at their floor
    // The corridor side of a slab faces one way, and which way is not on record
    const flip = isHDB(style) ? liftSide(flat, n, b.angle, seed) : seed % 2 ? 1 : -1, ax = Math.cos(b.angle), ay = Math.sin(b.angle), slab = b.w > b.d * 2.2;

    const decks = detail ? decksOf(s, i, b.area) : null;
    if (decks) { parking(decks); continue; }

    // ---- walls
    const parts = plan ? seenParts(plan, runs(flat, 0, n).len, runs(flat, 0, n).dir, b.angle) : null;
    const posts: number[][] = [];
    let from = 0;
    for (const end of ends) {
      const r = runs(flat, from, end);
      for (let j = from; j < end; j++) {
        const k = j + 1 === end ? from : j + 1, e = j - from;
        const x0 = flat[j * 2], z0 = -flat[j * 2 + 1], x1 = flat[k * 2], z1 = -flat[k * 2 + 1], len = r.len[e];
        const nx = -(z1 - z0) / len, nz = (x1 - x0) / len, along = Math.abs(Math.cos(r.dir[e] - b.angle)), u = r.u[e];
        face = from ? FACE.SIDE : slab && along > 0.8 ? ((-nz * ax - nx * ay) * flip > 0 ? FACE.FRONT : FACE.SIDE) : slab && along < 0.35 ? FACE.END : FACE.SIDE;
        if (style === H.SHOPHOUSE || style === H.HOUSE_ROW) face = b.d < 4.6 && b.w > b.d * 1.5 && along > 0.8 ? FACE.PARTY : FACE.SIDE;
        ink = tone; span = r.span[e]; wall = r.head[e] % 256; if (parts) mark = plan * 10 + (from ? 0 : parts[e]);
        const a = vert(x0, base, z0, nx, 0, nz, u); vert(x1, base, z1, nx, 0, nz, u + len);
        vert(x1, top, z1, nx, 0, nz, u + len); vert(x0, top, z0, nx, 0, nz, u);
        X.push(a, a + 1, a + 2, a, a + 2, a + 3);
        if (open && !from) {   // columns, set just inside the edge
          const high = style === H.CANOPY && height > 9, gap = high ? 9 : style === H.CANOPY ? 5 : 6.2, thin = high ? 0.4 : tiled || domed ? 0.15 : style === H.CANOPY ? 0.09 : 0.22;
          for (const [px, py] of columns([x0, -z0], [x1, -z1], len, gap, style === H.CANOPY ? 0 : 3.8, posts)) {
            box(px, py, style === H.CANOPY ? thin : 0.45, thin, r.dir[e], stand, base, FACE.CONCRETE, -1);
            if (tiled) { ink = BRICK; box(px, py, 0.26, 0.26, r.dir[e], stand, land + 0.9, FACE.CONCRETE); ink = tone; }
          }
        }
      }
      from = end;
    }
    if (parts) mark = plan * 10;
    // The underside of a part that starts in mid-air, such as the head of a control tower
    if (detail && b_base[i] > 30) { ink = tone; face = FACE.SOFFIT; cap3(flat, holes, foot, false); }
    if (open) {
      ink = tone; face = FACE.SOFFIT;
      cap3(flat, holes, base, false);
      if (tiled || domed) {
        face = FACE.FLOOR; cap3(flat, holes, land + 0.05); face = FACE.CONCRETE;
        for (let j = 0; j < n; j++) { const k = (j + 1) % n, a = [flat[j * 2], flat[j * 2 + 1]], b = [flat[k * 2], flat[k * 2 + 1]]; quad([[...a, stand], [...b, stand], [...b, land + 0.05], [...a, land + 0.05]]); }
      }
      if (style !== H.CANOPY) {
        // Floor slab, then the lift and stair cores that hold the letterboxes
        const lip = inset(flat, n, -0.25), floor = land + 0.14;
        face = FACE.FLOOR;
        cap3(lip, [], floor);
        face = FACE.CONCRETE;
        // Its edge ends at the ground, piece by piece: what goes less than half a metre into it shows through the grass
        const down = (x: number, y: number) => (lay ? Math.min(lay(x, y), floor) - 0.02 : foot);
        for (let j = 0; j < n; j++) {
          const k = (j + 1) % n, x0 = lip[j * 2], y0 = lip[j * 2 + 1], x1 = lip[k * 2] - x0, y1 = lip[k * 2 + 1] - y0, many = lay ? Math.max(1, Math.round(Math.hypot(x1, y1) / 5)) : 1;
          for (let q = 0; q < many; q++) {
            const [ax, ay, bx, by] = [x0 + (x1 * q) / many, y0 + (y1 * q) / many, x0 + (x1 * (q + 1)) / many, y0 + (y1 * (q + 1)) / many];
            quad([[ax, ay, down(ax, ay)], [bx, by, down(bx, by)], [bx, by, floor], [ax, ay, floor]]);
          }
        }
        const cores = coresOf(b, flat, n);
        for (const [x, y] of cores.at) box(x, y, cores.w, cores.d, b.angle, floor, base, FACE.CORE);
      }
    }

    /** Open decks on columns, with a parapet round each. */
    function parking(decks: Decks) {
      const garden = gardenOn(s, i);
      const { count, pitch, shops } = decks, LIP = 1.1, BEAM = 0.45, bottom = land + (shops && deckAt(decks, 1)), ring = (z: number, start: number, end: number, k: number, lower: number, back: boolean) => {
        const j = k + 1 === end ? start : k + 1, a = [flat[k * 2], flat[k * 2 + 1]], c = [flat[j * 2], flat[j * 2 + 1]], len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
        const ix = (-(c[1] - a[1]) / len) * 0.18, iy = ((c[0] - a[0]) / len) * 0.18, d = [c[0] + ix, c[1] + iy], e = [a[0] + ix, a[1] + iy], u = [0, len, len, 0];
        // A negative length tells the shader how high the deck is behind this parapet
        const was = span; span = land - z; quad([[...a, z - lower], [...c, z - lower], [...c, z + LIP], [...a, z + LIP]], u); span = was;
        if (!back) return;
        quad([[...a, z + LIP], [...c, z + LIP], [...d, z + LIP], [...e, z + LIP]], u);
        quad([[...d, z], [...e, z], [...e, z + LIP], [...d, z + LIP]], u);
      };
      // Every deck above the ground is open over the ramps, which lie one above the other
      const ramp = holes.length || garden ? null : rampOf(b, flat, n, pitch), at = (p: number, q: number, z: number) => [b.x + p * ax - q * ay, b.y + p * ay + q * ax, z];
      const { long, wide } = ramp ?? { long: 0, wide: 0 }, well = ramp ? [...flat, ...[[-long, -wide], [-long, wide], [long, wide], [long, -wide]].flatMap(([p, q]) => at(p, q, 0).slice(0, 2))] : flat, gaps = ramp ? [n] : holes;
      for (let l = shops ? 1 : 0; l <= count; l++) {
        const z = land + deckAt(decks, l) + (l ? 0 : 0.08);
        ink = tone; face = l < count ? FACE.FLOOR : garden ? FACE.GARDEN : FACE.PARKING;
        const open = l > (shops ? 1 : 0); // the lowest deck is whole, for the ramp starts on it
        cap3(open ? well : flat, open ? gaps : holes, z);
        if (ramp && l < count) {
          const up = land + deckAt(decks, l + 1), a = -long, c = long, w = wide - 0.02, t = 0.25;
          quad([at(a, -w, z), at(c, -w, up), at(c, w, up), at(a, w, z)]);
          face = FACE.SOFFIT; quad([at(a, w, z - t), at(c, w, up - t), at(c, -w, up - t), at(a, -w, z - t)]);
          face = FACE.CONCRETE;
          quad([at(a, -w, z - t), at(c, -w, up - t), at(c, -w, up), at(a, -w, z)]);
          quad([at(c, w, up - t), at(a, w, z - t), at(a, w, z), at(c, w, up)]);
        }
        if (!l) continue;
        if (ramp && open) {
          for (const g of [-1, 1]) { const [x, y] = at(0, g * (wide + 0.1), 0); box(x, y, long, 0.1, b.angle, z - 0.25, z + 1, FACE.CONCRETE); }
          if (l === count) { const [x, y] = at(-long - 0.1, 0, 0); box(x, y, 0.1, wide + 0.2, b.angle, z - 0.25, z + 1, FACE.CONCRETE); }
        }
        if (l > 1 || !shops) { face = FACE.SOFFIT; cap3(well, gaps, z - 0.25, false); }
        face = FACE.CONCRETE;
        let start = 0;
        for (const end of ends) { for (let k = start; k < end; k++) ring(z, start, end, k, shops && l === 1 ? 0 : BEAM, true); start = end; }
      }
      // Shops all round, as facades.ts paints them on any other wall
      if (shops) {
        ink = tone; face = FACE.SIDE;
        let start = 0;
        for (const end of ends) {
          const q = runs(flat, start, end);
          for (let k = start; k < end; k++) {
            const j = k + 1 === end ? start : k + 1, e = k - start, a = [flat[k * 2], flat[k * 2 + 1]], c = [flat[j * 2], flat[j * 2 + 1]], u = q.u[e];
            span = q.span[e]; wall = q.head[e] % 256;
            // The signs reach up to the deck, so no beam hangs over them
            quad([[...a, foot], [...c, foot], [...c, bottom], [...a, bottom]], [u, u + q.len[e], u + q.len[e], u]);
          }
          start = end;
        }
        span = 1; wall = 0;
      }
      // Plinth
      ink = tone; face = FACE.CONCRETE;
      if (!shops) for (let k = 0; k < n; k++) { const j = (k + 1) % n; quad([[flat[k * 2], flat[k * 2 + 1], foot], [flat[j * 2], flat[j * 2 + 1], foot], [flat[j * 2], flat[j * 2 + 1], land + 0.08], [flat[k * 2], flat[k * 2 + 1], land + 0.08]]); }
      const roof = land + deckAt(decks, count), r = runs(flat, 0, n), inside = (x: number, y: number, m: number) => [[m, m], [-m, m], [m, -m], [-m, -m]].every(([p, q]) => pointInRing(flat, n, x + p, y + q));
      // Columns stand behind the parapet, and in rows between the lanes
      for (let k = 0; k < n; k++) {
        const j = (k + 1) % n, len = r.len[k], c = Math.max(1, Math.round(len / 7.6));
        if (len < 3) continue;
        for (let q = 0; q < c; q++) {
          const f = q / c, dx = (flat[j * 2] - flat[k * 2]) / len, dy = (flat[j * 2 + 1] - flat[k * 2 + 1]) / len, a = f * len + 0.5;
          box(flat[k * 2] + dx * a - dy * 0.42, flat[k * 2 + 1] + dy * a + dx * 0.42, 0.22, 0.22, r.dir[k], bottom, roof - 0.2, FACE.CONCRETE, -1);
        }
      }
      for (let q = 1; q * 16 < b.d * 2; q++) for (let p = 4; p < b.w * 2; p += 7.6) {
        const g = p - b.w, h = q * 16 - b.d, x = b.x + g * ax - h * ay, y = b.y + g * ay + h * ax;
        if (inside(x, y, 1) && !(ramp && Math.abs(g) < long + 0.5 && Math.abs(h) < wide + 0.6)) box(x, y, 0.3, 0.3, b.angle, bottom, roof - 0.2, FACE.CONCRETE, -1);
      }
      for (const [x, y] of towersOf(b)) if (inside(x, y, 3)) box(x, y, 3, 2.2, b.angle, land, roof + 2.9, FACE.CONCRETE, FACE.ROOF);
    }

    /** A solid that is all roof: a dome, an onion dome or a spire, turned from its own footprint. */
    function bulb(kind: number, foot: number, top: number) {
      let cx = 0, cy = 0;
      for (let j = 0; j < n; j++) { cx += flat[j * 2] / n; cy += flat[j * 2 + 1] / n; }
      const steps = kind === SPIRE ? [[1.04, 0], [0, 1]] : kind === ONION ? ONION_CURVE : DOME_CURVE, rise = top - foot;
      const every = n > 40 ? 2 : 1, m = Math.floor(n / every), at = (j: number, [r, z]: number[]) => [cx + (flat[(j % m) * every * 2] - cx) * r, cy + (flat[(j % m) * every * 2 + 1] - cy) * r, foot + rise * z];
      ink = b_roofc?.[i] || kind === SPIRE ? tiles : kind === ONION ? GOLD : tone;
      face = kind === SPIRE ? FACE.CONCRETE : FACE.CORE;
      for (let k = 0; k + 1 < steps.length; k++) for (let j = 0; j < m; j++) quad([at(j, steps[k]), at(j + 1, steps[k]), at(j + 1, steps[k + 1]), at(j, steps[k + 1])]);
    }

    // ---- roof
    const hint = b_roof?.[i] ?? 0, homely = style === H.HOUSE || style === H.HOUSE_ROW || style === H.SHOPHOUSE;
    if (domed) { bulb(hint, top, land + Math.max(EAVES + (hint === SPIRE ? Math.min(3.2, Math.max(1.2, b.d * 0.3)) : 1.5), b_top[i] / 10)); continue; }
    const wantsPitch = tiled ? b.d < 14 : hint >= 2 && hint <= 4 ? b.area < 2600 && b.d < 16 : hint !== 1 && homely && b.area < 700 && b.d < 14;
    if (wantsPitch && ends.length === 1 && b.fill > 0.72) {
      const row = style === H.SHOPHOUSE || style === H.HOUSE_ROW, narrow = row && (rows[i] ? rows[i] > 0 : b.d < 4.6 && b.w > b.d * 1.5);
      // The ridge follows the street: across a narrow unit, along anything else
      const ang = narrow ? b.angle + Math.PI / 2 : b.angle, w = narrow ? b.d : b.w, d = narrow ? b.w : b.d;
      const hip = tiled || hint === 3 || hint === 4 || (!hint && !row), slope = d > 9 ? 0.36 : 0.48, over = 0.5, side = row ? 0.02 : over;
      // A deep house in a row has a roof over the front, an air well and a roof over each block behind it, not one great gable
      const parts = row && !hip ? Math.max(1, Math.round(d / 5.5)) : 1, part = d / parts;
      const h = Math.min(tiled ? 2.8 : 6.5, part * (parts > 1 ? 0.48 : slope)), drop = over * h / part, c = Math.cos(ang), e = Math.sin(ang), at = (p: number, q: number, z: number) => [b.x + p * c - q * e, b.y + p * e + q * c, z];
      const r = hip ? Math.max(0, w - d) : w + side, ew = w + (hip ? over : side), ed = d + over, lo = top - drop, hi = top + h;
      const l = 2 * ew;
      for (let k = 0; k < parts; k++) {
        const mid = -d + part * (2 * k + 1), q0 = k ? mid - part : -ed, q1 = k < parts - 1 ? mid + part : ed, z0 = k ? top : lo, z1 = k < parts - 1 ? top : lo;
        ink = tiled ? TERRACOTTA : tiles; face = FACE.TILES; span = l;
        quad([at(-ew, q0, z0), at(ew, q0, z0), at(r, mid, hi), at(-r, mid, hi)], [0, l, l, 0]);
        quad([at(ew, q1, z1), at(-ew, q1, z1), at(-r, mid, hi), at(r, mid, hi)], [0, l, l, 0]);
        if (!hip) { ink = tone; face = FACE.CONCRETE; }
        const run = q1 - q0;
        quad([at(ew, q0, z0), at(ew, q1, z1), at(r, mid, hi), at(r, mid, hi)], [0, run, mid - q0, mid - q0]);
        quad([at(-ew, q1, z1), at(-ew, q0, z0), at(-r, mid, hi), at(-r, mid, hi)], [0, run, q1 - mid, q1 - mid]);
      }
      ink = tone; face = FACE.SOFFIT;
      quad([at(-ew, ed, lo), at(ew, ed, lo), at(ew, -ed, lo), at(-ew, -ed, lo)]);
      continue;
    }
    ink = tone; span = 1;
    face = style === H.CARPARK ? (gardenOn(s, i) ? FACE.GARDEN : FACE.PARKING) : style === H.SHED || style === H.CANOPY || style === H.TANK ? FACE.METAL : FACE.ROOF;
    if (b_roofc?.[i]) ink = tiles;
    const edge = detail && ends.length === 1 && face !== FACE.METAL && height > 6 && b.d > 3 ? (style === H.CARPARK ? 1.1 : 0.9) : 0;
    if (!edge) { cap3(flat, holes, top); }
    else {
      // A parapet: the walls rise past the roof, and have a top and an inner face
      const thick = inset(flat, n, 0.3), roof = top - edge, lid = face;
      cap3(thick, [], roof);
      face = FACE.CONCRETE; ink = tone;
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n, a = [flat[j * 2], flat[j * 2 + 1]], c = [flat[k * 2], flat[k * 2 + 1]], d = [thick[k * 2], thick[k * 2 + 1]], e = [thick[j * 2], thick[j * 2 + 1]];
        quad([[...a, top], [...c, top], [...d, top], [...e, top]]);
        quad([[...d, roof], [...e, roof], [...e, top], [...d, top]]);
      }
      furnish(roof, lid);
    }
    if (detail && style === H.SHED && !holes.length && !hint && b.area > 900) furnish(top, FACE.METAL);

    /** A small hipped roof of clay tiles. */
    function hat(x: number, y: number, w: number, d: number, z: number, h: number) {
      const at = (p: number, q: number, up: number) => [x + p * ax - q * ay, y + p * ay + q * ax, up], r = Math.max(0, w - d), ends_ = [at(-r, 0, z + h), at(r, 0, z + h)];
      const own = ink; ink = CLAY; face = FACE.TILES; span = 2 * w;
      quad([at(-w, -d, z), at(w, -d, z), ends_[1], ends_[0]], [0, 2 * w, 2 * w, 0]); quad([at(w, d, z), at(-w, d, z), ends_[0], ends_[1]], [0, 2 * w, 2 * w, 0]);
      span = 2 * d;
      quad([at(w, -d, z), at(w, d, z), ends_[1], ends_[1]], [0, 2 * d, d, d]); quad([at(-w, d, z), at(-w, -d, z), ends_[0], ends_[0]], [0, 2 * d, d, d]);
      face = FACE.SOFFIT; quad([at(-w, d, z), at(w, d, z), at(w, -d, z), at(-w, -d, z)]);
      ink = own;
    }

    /** Things that stand on flat roofs: lift rooms, tanks, solar panels, cooling plant. */
    function furnish(roof: number, lid: number) {
      if (lid === FACE.PARKING || lid === FACE.GARDEN || tall < (lid === FACE.METAL ? 5 : 9)) return;
      const put = (p: number, q: number, w: number, d: number, h: number, side: number, top_ = side, lift = 0) => {
        const x = b.x + p * ax - q * ay, y = b.y + p * ay + q * ax;
        if (![[w, d], [-w, d], [w, -d], [-w, -d]].every(([g, h_]) => pointInRing(flat, n, x + g * ax - h_ * ay, y + g * ay + h_ * ax))) return false;
        box(x, y, w, d, b.angle, roof + lift, roof + lift + h, side, top_, lift > 0);
        return true;
      };
      const taken: number[][] = []; // half length and depth of what stands there, with room to walk around it
      /** Boxes along the block, as long as the roof and what stands on it allow. */
      const along = (q: number, half: number, least: number, each: (from: number, to: number) => void) => {
        const STEP = 1.2, last = Math.ceil(b.w / STEP);
        let from = NaN;
        for (let k = -last; k <= last + 1; k++) {
          const p = k * STEP, on = k <= last && [-1, 1].every((g) => [-1, 1].every((e) => { const [x, y] = [p + (g * STEP) / 2, q + e * (half + 0.5)]; return pointInRing(flat, n, b.x + x * ax - y * ay, b.y + x * ay + y * ax); }))
            && !taken.some(([x, y, w, h]) => Math.abs(p - x) < w + STEP / 2 && Math.abs(q - y) < h + half);
          if (on && Number.isNaN(from)) from = p - STEP / 2;
          if (!on && !Number.isNaN(from)) { if (p - STEP / 2 - from > least) each(from, p - STEP / 2); from = NaN; }
        }
      };
      const flat_ = (from: number, to: number, q: number, half: number, z0: number, z1: number, side: number, lid = side) => {
        const p = (from + to) / 2;
        return box(b.x + p * ax - q * ay, b.y + p * ay + q * ax, (to - from) / 2, half, b.angle, roof + z0, roof + z1, side, lid);
      };
      /** Solar panels in rows on short legs, with a walk between them. */
      const panels = (step = 1) => {
        for (let k = -Math.floor(b.d / SOLAR_ROW); k <= b.d / SOLAR_ROW; k++) if (step === 1 || (k + 400) % step) {
          const q = k * SOLAR_ROW;
          along(q, 0.95, 3, (from, to) => {
            const r = flat_(from, to, q, 0.95, 0, 0.5, FACE.SOLAR, -1); // the shader paints legs and shade on the sides
            face = FACE.SOLAR; cap3(r.flat(), [], roof + 0.5);
          });
        }
      };
      /** An open concrete frame around the edge of the roof. */
      const frame = (z: number, gap: (k: number) => number) => {
        const rim = inset(flat, n, 0.7), r = runs(rim, 0, n);
        for (let k = 0; k < n; k++) {
          const j = (k + 1) % n, len = r.len[k], x0 = rim[k * 2], y0 = rim[k * 2 + 1], x1 = rim[j * 2], y1 = rim[j * 2 + 1], step = gap(k);
          if (len < 2.5 || !step) continue;
          box((x0 + x1) / 2, (y0 + y1) / 2, len / 2 + 0.25, 0.25, r.dir[k], z - 0.6, z, FACE.CONCRETE, FACE.CONCRETE, true);
          const c = Math.max(1, Math.round(len / step));
          for (let q = 0; q < c; q++) box(x0 + (x1 - x0) * (q / c), y0 + (y1 - y0) * (q / c), 0.25, 0.25, r.dir[k], roof, z - 0.6, FACE.CONCRETE, -1);
        }
      };
      if (isHDB(style)) {
        // What stands on the roof follows the generation of the block. The kind is typical, the exact place is a guess
        const cores = Math.max(1, Math.round(b.w / 16)), year = 1900 + b_year[i], solar = seed % 10 < 6, d = Math.min(2.6, b.d * 0.4), pitched = year > 1987 && year < 2006 && seed % 10 < 7;
        for (let q = 0; q < cores; q++) {
          const p = ((q + 0.5) / cores - 0.5) * 2 * b.w;
          // Point blocks bend, so the middle line can lie outside: look to both sides of it
          const e = [0, 0.35, -0.35, 0.6, -0.6].map((f) => f * b.d).find((o) => put(p, o, 3.1, d, 3.4, FACE.CONCRETE));
          if (e === undefined) continue;
          if (pitched) hat(b.x + p * ax - e * ay, b.y + p * ay + e * ax, 3.7, d + 0.6, roof + 3.4, 2);
          else { put(p, e, 3.4, d + 0.3, 0.2, FACE.CONCRETE, FACE.ROOF, 3.4); if (style < 3) put(p + 0.6, e, 1.7, d * 0.7, 1.7, FACE.CONCRETE, FACE.ROOF, 3.6); } // the water tank sits on the lift room
          taken.push([p, e, 4, d + 1]);
          if (put(p + 5.2, e, 1.6, Math.min(1.6, d), 2.3, FACE.PLANT)) taken.push([p + 5.2, e, 2.2, 2.2]);
          if (put(p - 4.6, e, 0.05, 0.05, 6.5, FACE.PLANT)) taken.push([p - 4.6, e, 0.5, 0.5]);
        }
        // Where there are no panels, a water pipe runs from core to core
        if (solar) panels();
        else along(b.d * 0.55, 0.12, 4, (from, to) => flat_(from, to, b.d * 0.55, 0.12, 0, 0.24, FACE.PLANT));
        // Newer towers end in an open concrete frame
        if ((style === H.HDB_TOWER || year > 2009) && height > 40) {
          ink = plan === FINS ? planTrim[plan - 1] : tone;
          frame(roof + 4.6, (k) => (plan !== GREENS ? 7 : parts![k] === EDGE.MIDDLE ? 1.1 : 0));
        }
        return;
      }
      if (style === H.SHOPHOUSE || homely) return;
      // Everything below is typical of such buildings. No source says what stands on which roof
      const chance = (k: number) => ((seed * (2 * k + 1) * 37 + k * 101) % 256) / 256;
      const room = (p: number, q: number, w: number, d: number) => !taken.some(([x, y, g, h]) => Math.abs(p - x) < w + g && Math.abs(q - y) < d + h);
      /** A box that keeps clear of what stands there already. */
      const place = (p: number, q: number, w: number, d: number, h: number, side: number, lid = side) => room(p, q, w, d) && put(p, q, w, d, h, side, lid) && !!taken.push([p, q, w + 0.5, d + 0.5]);
      /** Fans on top of a machine, one for each square of its lid. The shader draws them, see FACE.PLANT in facades.ts. */
      const machine = (p: number, q: number, w: number, d: number, h: number) => {
        if (!room(p, q, w, d) || !put(p, q, w, d, h, FACE.PLANT, -1)) return false;
        const c = Math.max(1, Math.round(w / d)), k = v;
        face = FACE.PLANT;
        for (const [g, e] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { span = e; vert(b.x + (p + g * w) * ax - (q + e * d) * ay, roof + h, -(b.y + (p + g * w) * ay + (q + e * d) * ax), 0, 1, 0, g * c + c - 1, -1); }
        X.push(k, k + 1, k + 2, k, k + 2, k + 3);
        return !!taken.push([p, q, w + 0.3, d + 0.3]);
      };
      /** A round tank. */
      const drum = (p: number, q: number, w: number, h: number) => {
        if (!room(p, q, w, w) || ![[w, w], [-w, w], [w, -w], [-w, -w]].every(([g, e]) => pointInRing(flat, n, b.x + (p + g) * ax - (q + e) * ay, b.y + (p + g) * ay + (q + e) * ax))) return;
        const x = b.x + p * ax - q * ay, y = b.y + p * ay + q * ax, ring = Array.from({ length: 10 }, (_, k) => [x + w * Math.cos(k * 0.6283), y + w * Math.sin(k * 0.6283)]);
        face = FACE.CONCRETE; span = 1;
        ring.forEach((a, k) => { const e = ring[(k + 1) % 10]; quad([[...a, roof], [...e, roof], [...e, roof + h], [...a, roof + h]]); });
        cap3(ring.flat(), [], roof + h);
        taken.push([p, q, w + 0.5, w + 0.5]);
      };
      const lifts = (count: number, w: number, d: number, h: number) => {
        for (let q = 0; q < count; q++) {
          const p = ((q + 0.5) / count - 0.5) * 2 * b.w, e = [0, 0.3, -0.3, 0.55, -0.55].map((f) => f * b.d).find((o) => place(p, o, w, d, h, FACE.CONCRETE));
          if (e !== undefined) put(p, e, w + 0.25, d + 0.25, 0.2, FACE.CONCRETE, FACE.ROOF, h);
        }
      };
      if (style === H.CONDO_TOWER || style === H.CONDO_LOW) {
        lifts(Math.min(4, Math.max(1, Math.round(b.w / 18))), Math.min(3.6, b.w * 0.35), Math.min(2.8, b.d * 0.35), 3.3);
        for (let q = 0; q < 2; q++) place(b.w * (q ? 0.42 : -0.42), b.d * 0.15, 1.7, 1.4, 2.1, FACE.CONCRETE);
        if (style === H.CONDO_TOWER && height > 45 && b_year[i] > 95 && chance(1) < 0.5) frame(roof + 4.2 + 2 * chance(2), () => 5);
        return;
      }
      if (lid === FACE.METAL) { // a large shed: panels, or ventilators along the ridge
        if (chance(1) < 0.4) panels(5);
        else for (let k = Math.floor(b.w / 12), q = -k; q <= k; q++) { ink = GREY; put(q * 11, 0, 0.7, 0.7, 0.9, FACE.CONCRETE); }
        return;
      }
      const plant = style === H.FACTORY, mall = style === H.MALL, tower = tall > 45 && !mall && !plant;
      // Towers hide their machines behind a screen, set back from the edge
      if (tower && n < 15 && b.d > 9 && chance(3) < 0.75) {
        const far = 1.5 + 1.5 * chance(4), wall = inset(flat, n, far), back = inset(flat, n, far + 0.25), z = roof + 3.4 + 3 * chance(5);
        if (Array.from({ length: n }, (_, k) => pointInRing(flat, n, back[k * 2], back[k * 2 + 1]) && runs(back, 0, n).len[k] > 1 && Math.cos(runs(back, 0, n).dir[k] - runs(flat, 0, n).dir[k]) > 0.9).every(Boolean)) {
          const louvred = chance(6) < 0.6;
          for (let k = 0; k < n; k++) {
            const j = (k + 1) % n, [a, c, d, e] = [[wall, k], [wall, j], [back, j], [back, k]].map(([l, o]) => [(l as number[])[(o as number) * 2], (l as number[])[(o as number) * 2 + 1]]);
            face = louvred ? FACE.PLANT : FACE.CONCRETE;
            quad([[...a, roof], [...c, roof], [...c, z], [...a, z]]); quad([[...d, roof], [...e, roof], [...e, z], [...d, z]]);
            face = FACE.CONCRETE; quad([[...a, z], [...c, z], [...d, z], [...e, z]]);
          }
        }
      }
      ink = GREY;
      lifts(Math.min(3, Math.max(1, Math.round(b.w / 24))), Math.min(6, b.w * 0.22), Math.min(4.5, b.d * 0.3), tower ? 5 : 3.4);
      if (b.area < 250) { machine(b.w * 0.45, 0, 0.9, 0.9, 1.5); return; }
      // Cooling towers in a row, each with its fan
      const cool = Math.min(6, Math.max(2, Math.round(b.area / 700))), size = tower || b.area > 2500 ? 1.8 : 1.3, off = (chance(7) - 0.5) * b.d;
      // An L or a U has no roof in one corner of its box, so look for a side where they fit
      for (const [f, o] of [[0.5, off], [-0.5, off], [0.5, -off], [-0.5, -off]]) {
        let up = 0;
        for (let q = 0; q < cool; q++) if (machine(b.w * f + (q - (cool - 1) / 2) * (size * 2 + 0.7), o, size, size, size * 1.7)) up++;
        if (up) break;
      }
      if (tower) { // the crane that lowers the window cleaners
        if (tall > 70 && place(-b.w * 0.6, -b.d * 0.4, 1.3, 1, 2, FACE.CONCRETE)) put(-b.w * 0.6 + 3, -b.d * 0.4, 4.2, 0.25, 0.5, FACE.CONCRETE, FACE.CONCRETE, 2);
        return;
      }
      // Long glass roofs over the halls of malls, and the air ducts of malls and factories
      if (mall && b.area > 1500) along(-b.d * 0.3, 1.6, 9, (from, to) => { const p = (from + to) / 2, half = Math.min(16, (to - from) / 2); flat_(p - half, p + half, -b.d * 0.3, 1.6, 0, 1.1, FACE.SOLAR); taken.push([p, -b.d * 0.3, half + 0.6, 2.2]); });
      if (plant && chance(8) < 0.45) { drum(-b.w * 0.7, -b.d * 0.5, 1.5, 2.6); drum(-b.w * 0.7 + 3.8, -b.d * 0.5, 1.5, 2.6); }
      if (b.area > 700) {
        ink = DUCT;
        for (const f of b.area > 2500 ? [0.62, -0.62] : [0.62]) along(f * b.d, 0.45, 8, (from, to) => { const p = (from + to) / 2, half = Math.min(20, (to - from) / 2); flat_(p - half, p + half, f * b.d, 0.45, 0.35, 1.15, FACE.CONCRETE); taken.push([p, f * b.d, half, 0.8]); });
        ink = GREY;
        // Outdoor units of shops and workshops, in rows
        const rows_ = Math.min(4, Math.floor(b.area / 1200) + 1);
        for (let r = 0; r < rows_; r++) for (let q = 0; q < 5; q++) machine(-b.w * 0.55 + q * 2.6 + (r % 2) * b.w * 0.8, (r < 2 ? 0.36 : -0.1) * b.d, 0.95, 0.48, 1.25);
      }
      if (plant && chance(1) < 0.45) panels(6);
    }
  }
  S.push(X.n);
  return { position: P.done(), normal: N.done(), aInfo: I.done(), aWall: W.done(), aSpan: A.done(), aStyle: Y.done(), aTone: T.done(), index: X.done(), start: S.done() };
}

/** Block numbers painted on the two narrow end walls, the way HDB does it. */
export function blockNumbers(s: Sections, scale: number, meta: BuildingMeta[], lay?: Lay): Mesh {
  const { level } = footing(s, scale, lay);
  const P = new Buf(new Float32Array(3 << 10)), U = new Buf(new Float32Array(2 << 10)), X = new Buf(new Uint32Array(6 << 10));
  let v = 0;
  for (const { i, flat, ends } of polygons(s, 'b', scale)) {
    const text = meta[s.b_id[i]]?.b, top = s.b_top[i] / 10;
    if (!text || s.b_cat[i] !== 1 || top < 14) continue;
    const n = ends[0], { angle } = longestEdge(flat, n), dx = Math.cos(angle), dy = Math.sin(angle);
    // Blocks 414 to 416 of Fernvale Link carry a small number between the windows of their long sides
    const low = planOf(meta[s.b_id[i]]) === GREENS, size = low ? 0.95 : Math.min(5.5, top * 0.12), adv = size * 0.62, need = adv * text.length + 1;
    for (const dir of [1, -1]) {
      let best = -1, score = -Infinity;
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n, ex = flat[k * 2] - flat[j * 2], ey = flat[k * 2 + 1] - flat[j * 2 + 1], l = Math.hypot(ex, ey);
        if (l < need || (low ? l < 5.4 || l > 6.05 || Math.abs((ex / l) * dx + (ey / l) * dy) < 0.9 || ((ex / l) * dx + (ey / l) * dy) * dir < 0 : ((ey / l) * dx - (ex / l) * dy) * dir < 0.8)) continue;
        const reach = (((flat[j * 2] + flat[k * 2]) / 2) * dx + ((flat[j * 2 + 1] + flat[k * 2 + 1]) / 2) * dy) * dir;
        if (reach > score) { score = reach; best = j; }
      }
      if (best < 0) continue;
      const k = (best + 1) % n, x0 = flat[best * 2], y0 = flat[best * 2 + 1];
      const ex = flat[k * 2] - x0, ey = flat[k * 2 + 1] - y0, l = Math.hypot(ex, ey), tx = ex / l, ty = ey / l;
      const off = (l - adv * text.length) / 2, y1 = level[i] + (low ? 3.6 + 2.8 + 3.45 : top - 2.2), yb = y1 - size;
      for (let c = 0; c < text.length; c++) {
        const g = GLYPHS.indexOf(text[c]);
        if (g < 0) continue;
        const a = off + c * adv, b = a + adv, ox = ty * 0.25, oy = -tx * 0.25;
        const xa = x0 + tx * a + ox, ya = y0 + ty * a + oy, xb = x0 + tx * b + ox, yb2 = y0 + ty * b + oy;
        P.push(xa, yb, -ya, xb, yb, -yb2, xb, y1, -yb2, xa, y1, -ya);
        const u0 = g / GLYPHS.length, u1 = (g + 1) / GLYPHS.length;
        U.push(u0, 0, u1, 0, u1, 1, u0, 1);
        X.push(v, v + 1, v + 2, v, v + 2, v + 3);
        v += 4;
      }
    }
  }
  return { position: P.done(), uv: U.done(), index: X.done() };
}
export const GLYPHS = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
