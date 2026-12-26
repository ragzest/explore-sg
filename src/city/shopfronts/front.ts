import earcut from 'earcut';
import type { Builder } from '../build';
import { part, table, type Item } from '../hawkers/hall';
import type { Solid } from '../../travel/solids';

/** What pipeline/city/shopfronts.py says about a shop, added up in p_kind. */
export const AWNING = 1, GOODS = 2, TABLES = 4, MORE = 8, STEP = 16, PAVED = 32, BLADE = 64, BLIND = 128;
/** Depth of the raised step, and the lowest and highest floor above the pavement that gets one. */
export const DEEP = 1.6, LOW = 0.18, HIGH = 0.5;
type V3 = [number, number, number];

export interface Front {
  x: number; y: number; heading: number; kind: number;
  /** Trade, in the order of pipeline/shopart.py, and the number from 0 to 1 that tradeOf() in facades.ts gives this shop. */
  slot: number; own: number;
  wide: number;
  /** A number shared by all shops of one wall. */
  wall: number;
  /** Height of the shop's floor above the pavement, and of the top of its opening above the floor. */
  floor: number; opening: number;
}

const CLOTH = [['#b8322a', '#efe9da'], ['#1f6b45', '#efe9da'], ['#26548f', '#efe9da'], ['#c9791f', '#f3e6c4'], ['#7d2430', '#e9d9b0'], ['#2f7f86', '#eef0ea'], ['#5c6468', '#d9dad4']];
const CRATE = ['#2f6fa8', '#b89a6c', '#3f8f56', '#c8452f'], CARTON = ['#b8946a', '#a98256', '#c9a77c', '#d8d2c4'], WARES = ['#c62820', '#1f7a3c', '#e8a21e', '#2a56a8', '#e9e6da', '#7a3a90', '#37a0b8'];
/** Loose plastic chairs, most often yellow, around white or grey tables. */
const CHAIR = ['#e8b010', '#e8b010', '#b8302a', '#e8b010', '#2b5fa0', '#e8b010', '#dcdcd6'], TOPS = ['#efeee9', '#c3c6c4', '#efeee9'];
const PACKS = ['#a8281f', '#d9b45a', '#c8c2b0', '#7d4a26', '#2f6b3f', '#c4702a', '#35588f', '#e0d9c6', '#8c2f3a'];
const CANS = ['#1f8f4a', '#b81e22', '#1f8f4a', '#d8d9d6', '#2a4fa0'];
/** Which pictures of produce suit fruit shops, flower shops and so on. */
const CRATES = [7, 23, 31], CARTONS = [2, 9, 16, 25, 26];

/** The way in, in metres to the right of the shop's middle as seen from inside. The same place as in shop() in facades.ts. */
export const doorOf = (f: Front) => f.wide / 2 - (0.18 + (f.wide - 0.36) * (0.2 + 0.6 * ((f.own * 7) % 1)));
/** Is there a step to stand things on, are they on the pavement (0), or is the floor out of reach (null)? Above HIGH the wall shader lets the shop begin at the pavement. */
export const standing = (f: Front) => (Math.abs(f.floor) <= LOW ? 0 : f.kind & STEP && f.floor > 0 && f.floor <= HIGH ? f.floor : f.floor > HIGH && f.floor < 3.4 ? 0 : null);

/** The tables outside a coffee shop. */
export function tablesOf(f: Front): Omit<Item, 'kind'>[] {
  if (!(f.kind & TABLES) || standing(f) !== 0) return [];
  const s = Math.sin(f.heading), c = Math.cos(f.heading);
  return (f.kind & MORE ? [0, 1] : [0]).flatMap((row) => [-1, 1].map((side) => {
    const a = side * f.wide * 0.235, o = 1.4 + row * 2.1, seed = (f.own * (17.3 + row * 5) + side * 0.21 + 1) % 1;
    return { x: f.x + c * a + s * o, y: f.y - s * a + c * o, face: f.heading + seed, seed };
  }));
}

/** Draws everything outside one shop. Returns what riders would run into beyond the boxes that Builder knows. */
export function front(b: Builder, f: Front, near: boolean): Solid[] {
  const out: Solid[] = [], dir = [Math.sin(f.heading), Math.cos(f.heading)], r = [dir[1], -dir[0]], h = f.wide / 2, door = doorOf(f), base = standing(f);
  const at = (a: number, o: number): [number, number] => [f.x + r[0] * a + dir[0] * o, f.y + r[1] * a + dir[1] * o];
  const box = (a: number, o: number, w: number, d: number, z0: number, z1: number, under = false) => b.box(...at(a, o), f.heading, w, d, z0, z1, under);
  const pick = (n: number, k: number) => Math.floor(((f.own * 97.13 * k + k * 0.37) % 1) * n);
  b.at(f.x, f.y);

  if (f.kind & AWNING && f.floor > -0.3) {
    const [main, second] = CLOTH[f.wall % CLOTH.length], z = f.floor + f.opening + 0.06, low = z - 0.36, reach = 1.2, w = h - 0.12, parts = near && f.wall % 3 ? 8 : 1;
    const p = (a: number, o: number, up: number): V3 => [...at(a, o), up], n: V3 = [dir[0] * 0.29, dir[1] * 0.29, 0.957];
    for (let k = 0; k < parts; k++) {
      const a = -w + (2 * w * k) / parts, c = -w + (2 * w * (k + 1)) / parts;
      b.paint(k % 2 ? second : main, 0.06);
      b.quad(p(a, 0.04, z), p(c, 0.04, z), p(c, reach, low), p(a, reach, low), n);
      b.quad(p(a, reach, low - 0.17), p(c, reach, low - 0.17), p(c, reach, low), p(a, reach, low), [dir[0], dir[1], 0]);
    }
    b.paint(main, 0.25); b.quad(p(-w, 0.04, z - 0.02), p(w, 0.04, z - 0.02), p(w, reach, low - 0.02), p(-w, reach, low - 0.02), [0, 0, -1]);
    for (const s of [-1, 1]) b.tri(p(w * s, 0.04, z), p(w * s, 0.04, low), p(w * s, reach, low), [r[0] * s, r[1] * s, 0]);
    if (near) { b.paint('#8d9496'); for (const s of [-1, 1]) b.quad(p(w * s, 0.04, low - 0.35), p(w * s, 0.04, low - 0.31), p(w * s, reach, low), p(w * s, reach, low - 0.04), [r[0] * s, r[1] * s, 0]); }
  }
  if (f.kind & BLADE) { // a narrow sign on the pillar, high enough to walk under
    const a = h - 0.12, z = f.floor + 4 + 0.25 * pick(3, 2), up = 1.75 + 0.15 * pick(3, 3), wide = up * 0.286, [x, y] = at(a, 0.14 + wide / 2), uv = part('blade', f.slot), side = f.heading + Math.PI / 2;
    b.paint('#4a4d50'); b.box(x, y, side, wide + 0.04, 0.12, z - 0.02, z + up + 0.02, true);
    for (const o of [0.2, up - 0.2]) box(a, 0.07, 0.04, 0.14, z + o - 0.02, z + o + 0.02);
    b.paint('#ffffff', 0.5); b.panel(x, y, side, 0.065, wide, z, z + up, uv); b.panel(x, y, side + Math.PI, 0.065, wide, z, z + up, uv);
  }
  if (f.kind & BLIND) { // canvas or bamboo blinds hang between the pillars
    const [main, second] = f.own < 0.2 ? ['#a08a63', '#93805c'] : f.own < 0.6 ? ['#1f5b45', '#2f7a5c'] : CLOTH[f.wall % CLOTH.length], z = f.floor + f.opening, low = z - 0.55 - 0.2 * pick(4, 5), w = h - 0.26, parts = near ? 10 : 1;
    for (let k = 0; k < parts; k++) {
      const a = -w + (2 * w * k) / parts, c = -w + (2 * w * (k + 1)) / parts, p = (q: number, up: number): V3 => [...at(q, 0.05), up];
      b.paint(k % 2 ? second : main, 0.05); b.quad(p(a, low), p(c, low), p(c, z), p(a, z), [dir[0], dir[1], 0]);
    }
    if (near) { b.paint('#6d5a3a'); box(0, 0.06, w * 2, 0.06, low - 0.05, low, true); }
  }
  if (base === null) return out;

  // The raised step on a slope, with stairs at the way in
  if (base > 0) {
    const gap = 0.75, count = Math.ceil(base / 0.17);
    b.paint('#a9a49a');
    for (const [a0, a1] of [[-h, door - gap], [door + gap, h]]) if (a1 - a0 > 0.05) b.post(...at((a0 + a1) / 2, DEEP / 2), f.heading, a1 - a0, DEEP, base);
    b.paint('#8f8a80');
    if (!near) b.post(...at(door, DEEP / 2 - 0.4), f.heading, gap * 2, DEEP - 0.8, base);
    else for (let k = 0; k < count; k++) { const d = DEEP - k * 0.27; if (d > 0.1) b.post(...at(door, d / 2), f.heading, gap * 2, d, (base * (k + 1)) / count); }
    if (near && base > 0.6) { b.paint('#c3c8c9', 0.05); for (const s of [-1, 1]) if (Math.abs(door + s * gap) < h - 0.1) { box(door + s * (gap + 0.05), DEEP - 0.08, 0.04, 0.04, base, base + 0.9); box(door + s * (gap + 0.05), DEEP / 2 + 0.2, 0.035, DEEP - 0.55, base + 0.88, base + 0.92, true); } }
  }

  // Goods on both sides of the way in
  if (f.kind & GOODS) for (const [a0, a1, side] of [[-h + 0.3, door - 0.95, 1], [door + 0.95, h - 0.3, 2]]) {
    const run = a1 - a0, n = Math.floor(run / 0.62);
    if (n < 1) continue;
    const start = (a0 + a1) / 2 - ((n - 1) * 0.62) / 2;
    if (!near) { b.paint(CRATES.includes(f.slot) ? '#6f8f4a' : '#a8906c', 0.1); box((a0 + a1) / 2, 0.42, n * 0.62, 0.55, base, base + 0.7); continue; }
    for (let k = 0; k < n; k++) {
      const a = start + k * 0.62, seed = k * 3 + side * 11;
      if (CRATES.includes(f.slot)) {
        for (const [o, up] of [[0.28, 0.68], [0.6, 0.4]]) {
          b.paint(CRATE[pick(4, seed + up)], 0.1); box(a, o, 0.58, 0.32, base + up - 0.24, base + up); b.paint('#3a3833'); b.panel(...at(a, o), f.heading, 0.12, 0.54, base, base + up - 0.24, [0.001, 0.001, 0.001, 0.001]);
          const z = base + up + 0.005, q = [[-0.26, -0.13], [0.26, -0.13], [0.26, 0.13], [-0.26, 0.13]].map(([c, d]): V3 => [...at(a + c, o + d), z]) as [V3, V3, V3, V3];
          b.paint('#ffffff', 0.35); b.quad(...q, [0, 0, 1], part('goods', [0, 1, 4, 5, 6, 7][pick(6, seed + o)]));
        }
      } else if (f.slot === 2 && k === 0) { // a drinks fridge
        b.paint('#d8dcdc', 0.1); box(a, 0.4, 0.6, 0.58, base, base + 1.9);
        b.paint('#ffffff', 0.9); b.panel(...at(a, 0.4), f.heading, 0.295, 0.52, base + 0.2, base + 1.65, part('food', pick(8, seed)));
      } else if (f.slot === 2 || f.slot === 9) { // a minimart: full shelves, crates of fruit at a slant, and trays of cans in shrink wrap
        const what = pick(4, seed + 1);
        if (what < 2) {
          b.paint('#4b4842'); box(a, 0.24, 0.6, 0.36, base, base + 1.75);
          for (let row = 0; row < 5; row++) { // the same thing stands in runs, over a pale edge of the shelf
            const z = base + 0.06 + row * 0.33;
            b.paint('#d6d2c6', 0.15); b.panel(...at(a, 0.24), f.heading, 0.195, 0.6, z - 0.03, z + 0.02, [0.001, 0.001, 0.001, 0.001]);
            for (let j = 0; j < 4; j++) { b.paint(PACKS[(pick(9, seed + row * 5) + (j >> 1) * 4) % 9], 0.2); b.panel(...at(a + (j - 1.5) * 0.147, 0.24), f.heading, 0.19, 0.13, z + 0.02, z + 0.2 + 0.05 * pick(2, seed + row + (j >> 1)), [0.001, 0.001, 0.001, 0.001]); }
          }
          b.paint(CARTON[pick(4, seed)], 0.05); box(a, 0.26, 0.46, 0.34, base + 1.75, base + 2.02);
        } else if (what === 2) for (const [o, up] of [[0.2, 1.2], [0.38, 0.8], [0.56, 0.4]]) {
          b.paint('#e0b81c', 0.12); box(a, o, 0.58, 0.3, base + up - 0.26, base + up - 0.04);
          const q = [[-0.27, 0.15, -0.03], [0.27, 0.15, -0.03], [0.27, -0.15, 0.07], [-0.27, -0.15, 0.07]].map(([c, d, z]): V3 => [...at(a + c, o + d), base + up + z]).reverse() as [V3, V3, V3, V3];
          b.paint('#ffffff', 0.35); b.quad(...q, [dir[0] * 0.3, dir[1] * 0.3, 0.95], part('goods', [0, 1, 4, 5, 6, 7][pick(6, seed + up)]));
        } else for (let j = 0, z = base; j < 4 + pick(4, seed); j++, z += 0.17) { b.paint(CANS[pick(5, seed + (j >> 1))], 0.2); box(a + 0.02 * (pick(3, seed + j) - 1), 0.36, 0.5, 0.42, z, z + 0.155); }
      } else if (CARTONS.includes(f.slot)) {
        for (let j = 0, z = base; j < 1 + pick(3, seed); j++) { const up = 0.26 + 0.1 * pick(3, seed + j + 1); b.paint(f.slot === 25 ? WARES[pick(7, seed + j)] : CARTON[pick(4, seed + j)], 0.05); box(a + 0.03 * (pick(3, seed + j) - 1), 0.36, 0.52, 0.46, z, z + up); z += up; }
      } else { // a rack with small goods
        b.paint('#5f676a'); box(a, 0.26, 0.6, 0.34, base, base + 1.3);
        for (let j = 0; j < 9; j++) { const c = (j % 3) - 1, z = base + 0.16 + Math.floor(j / 3) * 0.38; b.paint(WARES[pick(7, seed + j * 5)], 0.15); b.panel(...at(a + c * 0.18, 0.26), f.heading, 0.18, 0.15, z, z + 0.2 + 0.03 * pick(4, seed + j), [0.001, 0.001, 0.001, 0.001]); }
      }
    }
  }

  // Tables of a coffee shop, only where the pavement is level with it
  for (const t of tablesOf(f)) {
    const { x, y } = t;
    b.at(x, y);
    table(b, t, 0, TOPS[f.wall % TOPS.length], CHAIR[f.wall % CHAIR.length], near, 'chairs');
    out.push({ x, y, heading: f.heading, w: 1.1, l: 1.1, z0: 0, z1: 0.75 });
  }
  return out;
}

/** Paving around a block with shops: a polygon in metres from (x, y) that lies on the land. */
export function pave(b: Builder, flat: number[], holes: number[], x: number, y: number) {
  const at = (k: number): V3 => [x + flat[k * 2], y + flat[k * 2 + 1], 0.03], t = earcut(flat, holes);
  b.paint('#b9b4a9');
  for (let k = 0; k < t.length; k += 3) b.tri(at(t[k]), at(t[k + 1]), at(t[k + 2]), [0, 0, 1], undefined, true);
}
