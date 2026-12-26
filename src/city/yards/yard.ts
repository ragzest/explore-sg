import type { Builder } from '../build';

/** The kinds in pipeline/city/yards.py. */
export const BAYS = 0, BOXES = 1, PALLETS = 2, SKIP = 3;
export const BAY = 3.6, LONG = 7.5;     // metres a bay is wide and long, as in yards.py
const STEEL = ['#8c3b2e', '#2f5d86', '#3f6b52', '#b8b4aa', '#a8672f', '#6d7378', '#43586b'], DOOR = ['#b9bdbe', '#8fa3ad', '#c7c2b4', '#7f8b85'], LOAD = ['#c9b48a', '#d9d9d4', '#a9c0cf', '#b98d5a'];

/** `n` is how many bays there are, or 1 for a long container. `high` is how many containers or loads are stacked. */
export interface Yard { x: number; y: number; heading: number; kind: number; n: number; high: number }
/** A number from 0 to 1 that stays the same for the same place. */
const chance = (x: number, y: number, k: number) => { const v = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
/** A point `a` metres to the right along the wall and `o` metres out from it. */
const spot = (f: Yard, a: number, o: number) => { const s = Math.sin(f.heading), c = Math.cos(f.heading); return [f.x + c * a + s * o, f.y - s * a + c * o] as const; };

/** The middle of each bay on the ground. */
export const baysOf = (f: Yard) => Array.from({ length: f.n }, (_, k) => { const [x, y] = spot(f, (k - (f.n - 1) / 2) * BAY, 0.4 + LONG / 2); return { x, y }; });

export function yard(b: Builder, f: Yard, lod: number) {
  const own = (k: number, l: string[]) => l[Math.floor(chance(f.x, f.y, k) * l.length)];
  b.at(f.x, f.y);
  if (f.kind === BAYS) bays(b, f, own(1, DOOR), lod);
  else if (f.kind === BOXES) for (let k = 0; k < f.high; k++) container(b, f, k * 2.6, f.n ? 12.19 : 6.06, own(2 + k, STEEL), lod);
  else if (f.kind === PALLETS) pallets(b, f, lod);
  else skip(b, f, own(1, STEEL));
}

/** Roller doors under one roof, and yellow posts that keep lorries off the wall. */
function bays(b: Builder, f: Yard, door: string, lod: number) {
  const h = f.heading, wide = f.n * BAY, box = (a: number, o: number, w: number, d: number, z0: number, z1: number, under = false) => { const [x, y] = spot(f, a, o); b.box(x, y, h, w, d, z0, z1, under); };
  b.paint('#d5d3cc'); box(0, 1.5, wide + 0.5, 2.9, 4.72, 4.86, true);
  b.paint('#7d858a'); box(0, 2.98, wide + 0.5, 0.08, 4.55, 4.95);
  for (let k = 0; k < f.n; k++) {
    const a = (k - (f.n - 1) / 2) * BAY, [x, y] = spot(f, a, 0);
    b.paint('#5a6165').panel(x, y, h, 0.1, 3.06, 0, 4.1, PLAIN);
    b.paint(door).panel(x, y, h, 0.12, 2.8, 0.05, 3.95, PLAIN);
    if (!lod) {
      b.paint('#6f777b'); for (let z = 0.45; z < 3.9; z += 0.4) b.panel(x, y, h, 0.13, 2.8, z, z + 0.035, PLAIN);
      b.paint('#2a2c2d'); for (const s of [-1.15, 1.15]) box(a + s, 0.2, 0.22, 0.16, 0.55, 1.05);
    }
  }
  if (lod < 2) for (let k = 0; k <= f.n; k++) { const [x, y] = spot(f, (k - f.n / 2) * BAY, 0.55); b.paint('#e2b21f').post(x, y, h, 0.16, 0.16, 1.05); }
}
const PLAIN = [0.001, 0.001, 0.001, 0.001] as const;

/** A steel container lying along the wall, with ribs on its sides and doors at one end. */
function container(b: Builder, f: Yard, z: number, long: number, colour: string, lod: number) {
  const h = f.heading, w = 2.44, foot = z + 0.1, top = z + 2.59, side = h + Math.PI / 2, { x, y } = f;
  b.paint(colour).box(x, y, h, long, w, z ? foot : 0, top);
  if (lod > 1) return;
  if (!lod) {
    // Shaded grooves
    b.paint(shade(colour, 0.72));
    for (const out of [h, h + Math.PI]) for (let a = -long / 2 + 0.3; a < long / 2 - 0.2; a += 0.42) { const [p, q] = spot(f, a, 0); b.panel(p, q, out, w / 2 + 0.012, 0.13, foot + 0.14, top - 0.14, PLAIN); }
    b.paint('#c9cbc8'); for (const o of [-0.85, -0.35, 0.35, 0.85]) { const [p, q] = spot(f, 0, o); b.panel(p, q, side, long / 2 + 0.03, 0.045, foot + 0.1, top - 0.1, PLAIN); }
  }
  // The frame, a little proud of the sides
  b.paint(shade(colour, 0.85));
  for (const e of [-1, 1]) for (const o of [-1, 1]) { const [p, q] = spot(f, e * (long / 2 - 0.05), o * (w / 2 - 0.05)); b.box(p, q, h, 0.16, 0.16, foot, top + 0.02); }
}
const shade = (c: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;

/** Four wooden pallets in a row, empty or loaded. */
function pallets(b: Builder, f: Yard, lod: number) {
  for (let k = 0; k < 4; k++) {
    const [x, y] = spot(f, (k - 1.5) * 1.3, 0), c = chance(x, y, 1), turn = f.heading + (c - 0.5) * 0.08, load = c < 0.7;
    b.at(x, y).paint('#a9885c');
    if (load) {
      b.box(x, y, turn, 1.1, 1.1, 0, 0.15); b.paint(LOAD[Math.floor(c / 0.7 * LOAD.length)]).box(x, y, turn, 1.02, 1.02, 0.15, 0.55 + f.high * 0.4);
    } else for (let n = 0; n < (lod ? 1 : 2 + f.high * 2); n++) b.box(x, y, turn + (n % 2) * 0.03, 1.1, 1.1, lod ? 0 : n * 0.15 + 0.03, lod ? 0.3 + f.high * 0.3 : n * 0.15 + 0.13);
  }
}

/** An open steel skip with sloping ends. */
function skip(b: Builder, f: Yard, colour: string) {
  const s = Math.sin(f.heading), c = Math.cos(f.heading), q = (a: number, o: number, z: number) => [...spot(f, a, o), z] as [number, number, number], w = 0.85, l = 1.75, foot = 1.15, top = 1.35;
  b.paint(colour);
  for (const e of [-1, 1]) {
    b.quad(q(-foot, e * w, 0.08), q(foot, e * w, 0.08), q(l, e * w, top), q(-l, e * w, top), [s * e, c * e, 0]);
    b.quad(q(-foot, e * (w - 0.05), 0.3), q(foot, e * (w - 0.05), 0.3), q(l, e * (w - 0.05), top), q(-l, e * (w - 0.05), top), [-s * e, -c * e, 0]);
    b.quad(q(e * foot, -w, 0.08), q(e * foot, w, 0.08), q(e * l, w, top), q(e * l, -w, top), [c * e, -s * e, -0.4]);
    b.quad(q(e * foot, -w, 0.3), q(e * foot, w, 0.3), q(e * (l - 0.05), w, top), q(e * (l - 0.05), -w, top), [-c * e, s * e, 0.4]);
  }
  b.paint('#8d8371').quad(q(-1.55, -w, 0.95), q(1.55, -w, 0.95), q(1.55, w, 1.02), q(-1.55, w, 1.02), [0, 0, 1]);
}
