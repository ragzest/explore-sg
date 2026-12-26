import earcut from 'earcut';
import type { Sections } from '../../data/schema';
import { pointInRing } from '../../engine/geometry';
import { inset } from '../../engine/solids';
import type { Builder, Uv } from '../build';
import type { Guest } from '../people/guests';
import ATLAS from './atlas.json';

/** What pipeline/city/hawkers.py puts into a hall. */
export const COOKED = 0, FRESH = 1, TABLE = 2, POST = 3, TRAYS = 4, YARD = 5;
export type P = [number, number];
const UNIT = 0.025;

/** One hall as its outline and place, enough to draw it from afar. */
export interface Hall {
  ref: number; mid: P; angle: number; ring: P[]; top: number; ridge: number[]; stalls: number; slabs: number;
  /** Outlines of courtyards, clockwise. */
  yards: P[][];
  /** Floors on record, and how many of the upper ones are open galleries. The first of those serve food, the rest are car parks. */
  storeys: number; open: number; dine: number;
  /** A number from 0 to 1 that is this hall's own. */
  seed: number;
  /** The highest ground under it, and how far the land falls from there, in metres. Filled in when the ground is known. */
  foot: P; fall: number;
}
/** One thing in a hall: its kind, its place in scene metres and the way its front faces, clockwise from north. */
export interface Item { kind: number; x: number; y: number; face: number; seed: number }

const hash = (x: number, y: number) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };

export function halls(s: Sections): Hall[] {
  let k = 0, y = 0, c = 0;
  return Array.from(s.n, (n, ref) => {
    const mid: P = [s.mid[ref * 2], s.mid[ref * 2 + 1]], angle = s.ang[ref];
    const ring = Array.from({ length: n }, (): P => [s.xy[k * 2] * UNIT, s.xy[k++ * 2 + 1] * UNIT]);
    const yards = Array.from({ length: s.yards[ref] }, () => Array.from({ length: s.yard_n[y++] }, (): P => [s.yard_xy[c * 2] * UNIT, s.yard_xy[c++ * 2 + 1] * UNIT]));
    return { ref, mid, angle, ring, yards, storeys: s.storeys[ref], open: s.open[ref], dine: s.dine[ref], top: s.top[ref] / 10, ridge: [0, 1, 2, 3].map((i) => s.ridge[ref * 4 + i] * UNIT), stalls: s.cooked[ref], slabs: s.wet[ref], seed: hash(Math.round(mid[0]), Math.round(mid[1])), foot: mid, fall: 0 };
  });
}
/** From the hall's own axes to scene metres. */
export const place = (h: Hall, u: number, v: number): P => { const c = Math.cos(h.angle), s = Math.sin(h.angle); return [h.mid[0] + u * c - v * s, h.mid[1] + u * s + v * c]; };
/** Quarter turns from the hall's length to a heading. */
export const heading = (h: Hall, quarters: number) => Math.PI / 2 - h.angle - (quarters * Math.PI) / 2;
export const items = (h: Hall, s: Sections): Item[] => Array.from(s.kind, (kind, i) => {
  const [x, y] = place(h, s.at[i * 2] * UNIT, s.at[i * 2 + 1] * UNIT);
  return { kind, x, y, face: heading(h, s.dir[i]), seed: hash(Math.round(x * 4), Math.round(y * 4)) };
});

/**
 * Heights above the highest ground under the hall. Two floors when the record says so: the upper one is closed. The roof is level and
 * the floor follows the land, which falls by a metre or two under some halls, so there the roof hangs a little lower.
 */
export function heights(h: Hall) {
  const two = h.storeys > 1, clear = Math.max(2.95, (two ? Math.min(3.7, h.top - 4) : h.top - 1.6) - Math.min(0.8, h.fall / 2));
  return { two, clear, band: clear + (two ? 0.8 : 1), top: two ? h.top - 0.5 : clear + 1 };
}
export const FLOOR = 0.12;

export const part = (name: Exclude<keyof typeof ATLAS, 'size' | 'high' | 'letters'>, i = 0, trim = 0.6): Uv => {
  const l = ATLAS[name], [x, y, w, h] = l[i % l.length], S = ATLAS.size, H = ATLAS.high;
  return [(x + trim) / S, 1 - (y + h - trim) / H, (x + w - trim) / S, 1 - (y + trim) / H];
};
export const SIGNS = ATLAS.sign.length;

/** Fascia, wall and roof. Made up, in the kind of colours that town councils use. */
const LOOKS = [['#c9482f', '#efe8da', '#a9b3b5'], ['#1f6f8f', '#e9ecea', '#8fa3ab'], ['#2f7a4d', '#f0ead9', '#7d8f7f'], ['#d98a26', '#f1ebdd', '#b08a6c'], ['#5a4a86', '#eceaf0', '#9aa0a8'], ['#a83a3a', '#e8e4dc', '#8c5a4a'], ['#e0b23a', '#eef0ee', '#a5adad'], ['#35566f', '#e4e2da', '#66727a']];
export const look = (h: Hall) => LOOKS[Math.floor(h.seed * 7.999)];
export const TABLETOPS = ['#d9d4c6', '#c8553d', '#c98f86', '#6fa08c', '#b9c7cc', '#c98f86'], STOOLS = ['#b8432f', '#2f6c8f', '#c98f86', '#3f8059', '#8a8d8c', '#c98f86'];
/** Share of the stalls that are closed for the day. */
export const SHUT = 0.2;

type V3 = [number, number, number];

/** The outline and the courtyards, in scene metres. */
const outlines = (h: Hall) => [h.ring, ...h.yards].map((ring) => ring.map(([u, v]) => place(h, u, v)));
const PARAPET = 1.05, BEAM = 0.55, AISLE = 2.6;

/** The edge of an open upper floor, between its parapet and the beam above: ceiling and the dark behind the aisle. */
function gallery(b: Builder, h: Hall, ring: P[], z0: number, z1: number) {
  const n = ring.length, back = inset(ring.flat(), n, AISLE);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, p = ring[i], q = ring[j], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 0.05) continue;
    const a: P = [back[i * 2], back[i * 2 + 1]], c: P = [back[j * 2], back[j * 2 + 1]], o: V3 = [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0];
    b.paint('#f2f1ec', 0.6); b.quad([...p, z1], [...q, z1], [...c, z1], [...a, z1], [0, 0, -1]);
    b.paint('#4a4844', 0.3); b.quad([...a, z0], [...c, z0], [...c, z1], [...a, z1], o);
  }
}

/** What an open upper floor has when somebody comes closer: a floor, columns, a rail, the inside of the parapet, and lit stalls behind the aisle. */
export function upstairs(b: Builder, h: Hall) {
  const [, wall] = look(h), { band, top } = heights(h), high = (top - band) / Math.max(1, h.storeys - 1), turn = Math.PI / 2 - h.angle;
  b.at(...h.foot);
  for (let floor = 0; floor < h.open; floor++) for (const ring of outlines(h)) {
    const n = ring.length, back = inset(ring.flat(), n, AISLE), z0 = band + floor * high, z1 = z0 + high - BEAM;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, p = ring[i], q = ring[j], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 1) continue;
      const o: P = [(q[1] - p[1]) / l, (p[0] - q[0]) / l], steps = Math.max(1, Math.round(l / 6.4)), on = (f: number, d: number): P => [p[0] + (q[0] - p[0]) * f - o[0] * d, p[1] + (q[1] - p[1]) * f - o[1] * d];
      b.paint(wall, 0.12); b.quad([...p, z0], [...q, z0], [...q, z0 + PARAPET], [...p, z0 + PARAPET], [-o[0], -o[1], 0]);
      b.paint('#8d9698', 0.2); b.box(...on(0.5, 0.1), Math.atan2(o[0], o[1]), l, 0.05, z0 + PARAPET + 0.1, z0 + PARAPET + 0.15);
      b.paint(wall, 0.12);
      if (l > 3) for (let k = 0; k < steps; k++) b.box(...on(k / steps, 0.3), turn, 0.34, 0.34, z0, z1);
      b.paint('#a7a297', 0.15); b.quad([...p, z0 + FLOOR], [...q, z0 + FLOOR], [back[j * 2], back[j * 2 + 1], z0 + FLOOR], [back[i * 2], back[i * 2 + 1], z0 + FLOOR], [0, 0, 1]);
      if (floor >= h.dine) continue;
      const a: P = [back[i * 2] + o[0] * 0.06, back[i * 2 + 1] + o[1] * 0.06], c: P = [back[j * 2] + o[0] * 0.06, back[j * 2 + 1] + o[1] * 0.06], light = z1 - 0.05;
      b.paint('#efe9da', 0.75); b.quad([...a, z0], [...c, z0], [...c, z1], [...a, z1], [...o, 0]);
      stalls(b, h, a, c, z0 + FLOOR, i * 3 + floor * 5, 2.9);
      // Strip lights over the aisle
      b.paint('#fdfcf4', 1.8);
      if (l > 5) for (let k = 0; k < steps; k++) b.box(...on((k + 0.5) / steps, 1.3), Math.atan2(o[0], o[1]), 1.3, 0.12, light - 0.06, light, true);
    }
  }
}

/** Is it close enough to the edge to see the small things on it? Nobody can ride into a hall. */
export const seen = (h: Hall, t: Item) => outlines(h).some((ring) => ring.some((p, i) => {
  const q = ring[(i + 1) % ring.length], dx = q[0] - p[0], dy = q[1] - p[1], f = Math.min(1, Math.max(0, ((t.x - p[0]) * dx + (t.y - p[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] + dx * f - t.x, p[1] + dy * f - t.y) < 18;
}));

/** A hint of lit stalls along a wall from p to q, each `wide` metres. */
export function stalls(b: Builder, h: { ref: number }, p: P, q: P, floor: number, turn: number, wide: number) {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.max(1, Math.round(l / wide));
  if (l < 1) return;
  const own = floor === 0; // on the ground they follow the land, upstairs they are level
  const o: V3 = [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0], at = (f: number, z: number): V3 => [p[0] + (q[0] - p[0]) * f + o[0] * 0.1, p[1] + (q[1] - p[1]) * f + o[1] * 0.1, z];
  for (let k = 0; k < m; k++) {
    b.paint(wide > 5 ? '#6d6a64' : '#ffffff', 0.8); b.quad(at(k / m, floor), at((k + 1) / m, floor), at((k + 1) / m, floor + 1.9), at(k / m, floor + 1.9), o, part('kitchen', k + turn + h.ref), own);
    b.paint(wide > 5 ? '#8a8782' : '#ffffff', 1); b.quad(at(k / m, floor + 1.9), at((k + 1) / m, floor + 1.9), at((k + 1) / m, floor + 2.6), at(k / m, floor + 2.6), o, part('sign', k * 7 + turn * 5 + h.ref * 3), own);
  }
}

/** Roof, fascia and whatever stands on the roof. Seen from everywhere. */
export function shell(b: Builder, h: Hall) {
  const [fascia, wall, tiles] = look(h), { two, clear, band, top } = heights(h), rings = outlines(h), high = (top - band) / Math.max(1, h.storeys - 1);
  for (const ring of rings) ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, n: V3 = [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0];
    if (l < 0.05) return;
    const side = (z0: number, z1: number) => b.quad([...p, z0], [...q, z0], [...q, z1], [...p, z1], n);
    b.paint(fascia, 0.12); side(clear + 0.18, band);
    b.paint(wall, 0.12); side(clear, clear + 0.18);
    if (!two) return;
    for (let floor = 0; floor < h.storeys - 1; floor++) {
      const z0 = band + floor * high, z1 = z0 + high, at = (f: number, z: number, m = 1, k = 0): V3 => [p[0] + (q[0] - p[0]) * (k + f) / m + n[0] * 0.03, p[1] + (q[1] - p[1]) * (k + f) / m + n[1] * 0.03, z];
      if (floor < h.open) { b.paint(wall, 0.12); side(z0, z0 + PARAPET); b.paint(fascia, 0.12); side(z1 - BEAM, z1); continue; }
      b.paint(wall, 0.04); side(z0, z1);
      // Windows of a closed floor
      for (let k = 0, m = Math.floor(l / 5.5); k < m; k++) {
        // Two panes with a strip of wall between them
        b.paint('#33434a', 0.5);
        for (const [f, g] of [[0.14, 0.49], [0.51, 0.86]]) b.quad(at(f, z0 + 0.9, m, k), at(g, z0 + 0.9, m, k), at(g, z1 - 0.8, m, k), at(f, z1 - 0.8, m, k), n);
      }
    }
  });
  for (let floor = 0; floor < h.open; floor++) for (const ring of rings) gallery(b, h, ring, band + floor * high, band + (floor + 1) * high - BEAM);
  b.paint(tiles);
  const all = rings.flat();
  for (let k = 0, t = earcut(all.flat(), rings.slice(1).map((_, i) => rings.slice(0, i + 1).reduce((n, r) => n + r.length, 0))); k < t.length; k += 3) b.tri([...all[t[k]], top], [...all[t[k + 1]], top], [...all[t[k + 2]], top], [0, 0, 1]);
  const [u, v, L, w] = h.ridge;
  if (!L) return;
  // The raised strip: louvres under a low double pitch
  const at = (a: number, c: number, z: number): V3 => [...place(h, u + a, v + c), z], up = top + 1.25, along: V3 = [Math.cos(h.angle), Math.sin(h.angle), 0], out: V3 = [-along[1], along[0], 0];
  for (const s of [-1, 1]) {
    const o: V3 = [out[0] * s, out[1] * s, 0], e: V3 = [along[0] * s, along[1] * s, 0];
    b.paint('#5d686b', 0.5); b.quad(at(-L * s, w * s, top), at(L * s, w * s, top), at(L * s, w * s, up), at(-L * s, w * s, up), o);
    b.paint(wall); b.quad(at(L * s, -w * s, top), at(L * s, w * s, top), at(L * s, w * s, up), at(L * s, -w * s, up), e);
    b.tri(at(L * s, -w * s, up), at(L * s, w * s, up), at(L * s, 0, up + 0.9), e);
    b.paint(tiles);
    const E = L + 0.4, W = w + 0.7, drop = up - 0.24;
    b.quad(at(-E, W * s, drop), at(E, W * s, drop), at(E, 0, up + 0.94), at(-E, 0, up + 0.94), [o[0] * 0.33, o[1] * 0.33, 0.94]);
    b.paint(fascia); b.quad(at(-E, W * s, drop - 0.16), at(E, W * s, drop - 0.16), at(E, W * s, drop), at(-E, W * s, drop), o);
  }
}

/** Dark walls inside, with a hint of lit stalls. Stands in for everything in the hall when it is too far off to see. */
export function core(b: Builder, h: Hall) {
  const { clear } = heights(h);
  for (const ring of [h.ring, ...h.yards]) {
    const n = ring.length, flat = inset(ring.flat(), n, 1.8);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, p = place(h, flat[i * 2], flat[i * 2 + 1]), q = place(h, flat[j * 2], flat[j * 2 + 1]), l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 1) continue;
      b.paint('#4a4844', 0.3); b.quad([...p, -2], [...q, -2], [...q, clear], [...p, clear], [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0]);
      stalls(b, h, p, q, 0, 0, 16);
    }
  }
}

/** The floor, the ceiling and the sheets of the roof, in squares of 6 m that each show one picture. */
export function surfaces(b: Builder, h: Hall, s: Sections, near: boolean) {
  const [, , tiles] = look(h), { two, clear, top } = heights(h), ground = part('floor', h.seed * 10 % 1 > 0.7 ? 1 : 0), over = part('ceiling'), roof = part('roof');
  for (let k = 0; k < s.tri.length; k += 6) {
    const c = [0, 1, 2].map((i): P => [s.tri[k + i * 2] * UNIT, s.tri[k + i * 2 + 1] * UNIT]);
    const cu = Math.floor((c[0][0] + c[1][0] + c[2][0]) / 18) * 6, cv = Math.floor((c[0][1] + c[1][1] + c[2][1]) / 18) * 6;
    const uv = (r: Uv) => c.map(([u, v]): P => [r[0] + (r[2] - r[0]) * Math.min(1, Math.max(0, (u - cu) / 6)), r[1] + (r[3] - r[1]) * Math.min(1, Math.max(0, (v - cv) / 6))]) as [P, P, P];
    const at = (z: number) => c.map(([u, v]): V3 => [...place(h, u, v), z]) as [V3, V3, V3];
    b.paint('#ffffff', 0.35); b.tri(...at(FLOOR), [0, 0, 1], uv(ground), true);
    b.paint('#f2f1ec', 0.5); b.tri(...at(clear), [0, 0, -1], uv(over));
    if (near) { b.paint(two ? '#c4c6c2' : tiles); b.tri(...at(top + 0.05), [0, 0, 1], uv(roof)); }
  }
  // The step up to the floor
  b.paint('#9b978d');
  for (const ring of outlines(h)) ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.max(1, Math.ceil(l / 6)), at = (f: number, z: number): V3 => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, z];
    if (l > 0.05) for (let k = 0; k < m; k++) b.quad(at(k / m, 0), at((k + 1) / m, 0), at((k + 1) / m, FLOOR), at(k / m, FLOOR), [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0], undefined, true);
  });
}

/** A name on a white board, letter by letter. `room` is how long it may get, z the height of its middle. */
export function letters(b: Builder, text: string, x: number, y: number, face: number, room: number, z: number, tall: number) {
  // Narrow letters take half the room. `sum` is the length of the name in letters
  const step = Array.from(text, (c) => ("I'.-/".includes(c) ? 0.52 : c === ' ' ? 0.55 : 'MW'.includes(c) ? 1.1 : 1)), sum = step.reduce((n, v) => n + v, 0);
  const wide = Math.min(tall * 0.63, room / (sum + 1)), high = Math.min(tall, wide / 0.55);
  const r = [Math.cos(face), -Math.sin(face)], f = [Math.sin(face), Math.cos(face)];
  b.paint('#ffffff', 0.7); b.box(x + f[0] * 0.05, y + f[1] * 0.05, face, wide * (sum + 1), 0.08, z - high / 2 - 0.06, z + high / 2 + 0.06, true);
  let left = sum / 2; // seen from the front, the heading's right hand is on the left
  for (let k = 0; k < text.length; k++) {
    const g = ATLAS.letters.indexOf(text[k]), o = (left - step[k] / 2) * wide, full = part('letter', g < 0 ? 0 : g, 0.8), trim = (full[2] - full[0]) * Math.max(0, 1 - step[k]) / 2;
    left -= step[k];
    if (g >= 0) b.panel(x + r[0] * o, y + r[1] * o, face, 0.1, wide * step[k], z - high / 2, z + high / 2, [full[0] + trim, full[1], full[2] - trim, full[3]]);
  }
}

/** The name of the centre on its long sides. */
export function name(b: Builder, h: Hall, s: Sections) {
  const text = String.fromCharCode(...s.sign), { clear, band } = heights(h), tall = Math.min(0.78, band - clear - 0.28);
  for (let i = 0; i < s.s_dir.length; i++) letters(b, text, ...place(h, s.s_xy[i * 2] * UNIT, s.s_xy[i * 2 + 1] * UNIT), Math.PI / 2 - h.angle - s.s_dir[i] / 1e4, s.s_len[i] / 40 - 1, (clear + 0.18 + band) / 2, tall);
}

/** A many-sided disc with an edge, lying at height z. */
function disc(b: Builder, x: number, y: number, r: number, z: number, thick: number, sides: number, turn = 0) {
  const at = (k: number, up: number): V3 => { const a = turn + (k / sides) * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r, up]; };
  for (let k = 0; k < sides; k++) {
    if (k > 1) b.tri(at(0, z), at(k - 1, z), at(k, z), [0, 0, 1]);
    if (thick) { const a = turn + ((k + 0.5) / sides) * Math.PI * 2; b.quad(at(k, z - thick), at(k + 1, z - thick), at(k + 1, z), at(k, z), [Math.cos(a), Math.sin(a), 0]); }
  }
}

/** A thin leg with three sides. */
function leg(b: Builder, x: number, y: number, r: number, z0: number, z1: number) {
  const at = (k: number, z: number): V3 => [x + Math.cos(k * 2.0944) * r, y + Math.sin(k * 2.0944) * r, z];
  for (let k = 0; k < 3; k++) b.quad(at(k, z0), at(k + 1, z0), at(k + 1, z1), at(k, z1), [Math.cos((k + 0.5) * 2.0944), Math.sin((k + 0.5) * 2.0944), 0]);
}

/** Round tables with fixed stools, long ones with two on each side, or a coffee shop's loose plastic chairs around a round table. */
export type Seating = 'round' | 'long' | 'chairs';
export const seatingOf = (h: Hall): Seating => ((h.seed * 17) % 1 < 0.6 ? 'long' : 'round');
export const SEATS = 4, SEAT_AT = 0.82;
export const seatOf = (t: Omit<Item, 'kind'>, k: number, seating: Seating = 'round') => {
  if (seating !== 'long') { const a = t.face + ((k + 0.5) / SEATS) * Math.PI * 2; return { x: t.x + Math.sin(a) * SEAT_AT, y: t.y + Math.cos(a) * SEAT_AT, heading: a + Math.PI }; }
  const side = k < 2 ? 1 : -1, along = k % 2 ? 0.33 : -0.33, f = [Math.sin(t.face), Math.cos(t.face)];
  return { x: t.x + f[1] * along + f[0] * side * 0.68, y: t.y - f[0] * along + f[1] * side * 0.68, heading: t.face + (side > 0 ? Math.PI : 0) };
};

/** Is somebody's plate at this seat? */
const served = (t: Omit<Item, 'kind'>, k: number) => (t.seed * 31.7 * (k + 1)) % 1 < 0.38;
/** The people at a table: they eat where a plate stands, and some sit with them. `up` is the floor. */
export const diners = (t: Omit<Item, 'kind'>, up: number, seating: Seating = 'round'): Guest[] => Array.from({ length: SEATS }, (_, k) => k)
  .filter((k) => served(t, k) || (t.seed * 53.3 * (k + 1)) % 1 < 0.12)
  .map((k) => ({ ...seatOf(t, k, seating), id: (t.seed * 71.9 * (k + 1)) % 1, up, speed: 0, pose: served(t, k) ? 'eat' : 'sit' }));

/** A stackable plastic chair: a seat, a rounded back and splayed legs. */
function chair(b: Builder, s: { x: number; y: number; heading: number }, F: number, colour: string) {
  const f = [Math.sin(s.heading), Math.cos(s.heading)], at = (a: number, o: number, z: number): V3 => [s.x + f[1] * a + f[0] * o, s.y - f[0] * a + f[1] * o, F + z];
  const both = (p: V3, q: V3, r: V3, e: V3, n: V3) => { b.quad(p, q, r, e, n); b.quad(q, p, e, r, [-n[0], -n[1], -n[2]]); };
  b.paint(colour, 0.25); b.box(s.x, s.y, s.heading, 0.4, 0.4, F + 0.41, F + 0.45);
  const n: V3 = [f[0], f[1], 0.1];
  both(at(-0.19, -0.19, 0.45), at(0.19, -0.19, 0.45), at(0.2, -0.27, 0.72), at(-0.2, -0.27, 0.72), n);
  both(at(-0.2, -0.27, 0.72), at(0.2, -0.27, 0.72), at(0.12, -0.29, 0.82), at(-0.12, -0.29, 0.82), n);
  // Each leg is one face, turned outward at the sides; between them one sees the ones across
  for (const a of [-1, 1]) for (const o of [-1, 1]) { const q = [at(a * 0.22, o * 0.24, 0), at(a * 0.22, o * 0.18, 0), at(a * 0.19, o * 0.1, 0.42), at(a * 0.19, o * 0.19, 0.42)] as const, n: V3 = [f[1] * a, -f[0] * a, 0]; if (a * o > 0) b.quad(q[1], q[0], q[3], q[2], n); else b.quad(q[0], q[1], q[2], q[3], n); }
}

/** A table with four seats, on a floor at height F. */
export function table(b: Builder, t: Omit<Item, 'kind'>, F: number, top: string, stool: string, near: boolean, seating: Seating = 'round') {
  const pick = (n: number, k = 1) => Math.floor(((t.seed * 97.13 * k) % 1) * n);
  const long = seating === 'long';
  if (!near && long) { b.paint(top, 0.35); b.box(t.x, t.y, t.face, 1.3, 0.72, F + 0.72, F + 0.75); b.paint(stool, 0.2); b.box(t.x, t.y, t.face, 1, 1.6, F + 0.4, F + 0.44); return; }
  if (!near) { b.paint(top, 0.35); disc(b, t.x, t.y, 0.52, F + 0.75, 0, 6); b.paint(stool, 0.2); b.box(t.x, t.y, t.face, 1.3, 1.3, F + 0.4, F + 0.44); return; }
  b.paint(top, 0.35); if (long) b.box(t.x, t.y, t.face, 1.3, 0.72, F + 0.71, F + 0.75); else disc(b, t.x, t.y, 0.52, F + 0.75, 0.05, 9);
  b.paint('#7d8486', 0.1);
  if (long) for (const e of [-0.42, 0.42]) leg(b, t.x + Math.cos(t.face) * e, t.y - Math.sin(t.face) * e, 0.05, F, F + 0.71); else leg(b, t.x, t.y, 0.08, F, F + 0.7);
  for (let k = 0; k < SEATS; k++) { const s = seatOf(t, k, seating); if (seating === 'chairs') { chair(b, s, F, stool); continue; } b.paint(stool, 0.25); disc(b, s.x, s.y, 0.17, F + 0.45, 0.05, 6); b.paint('#7d8486', 0.1); leg(b, s.x, s.y, 0.04, F, F + 0.41); }
  // What the last guests left, or the next ones are eating
  for (let k = 0; k < SEATS; k++) if (served(t, k)) {
    // In front of the guest: on a long table that is straight ahead
    const s = seatOf(t, k, seating), x = long ? s.x + Math.sin(s.heading) * 0.48 : t.x + (s.x - t.x) * 0.36, y = long ? s.y + Math.cos(s.heading) * 0.48 : t.y + (s.y - t.y) * 0.36;
    b.paint(['#efece4', '#7fb09a', '#e2c14d', '#efece4'][pick(4, k + 2)], 0.35); disc(b, x, y, 0.115, F + 0.8, 0.045, 6);
    b.paint(['#c98a3c', '#8a4a26', '#6d9a40', '#e0b25a'][pick(4, k + 3)], 0.35); disc(b, x, y, 0.085, F + 0.806, 0, 5);
  }
}

/** A parasol through the middle of a table in the open. */
function parasol(b: Builder, t: Omit<Item, 'kind'>, colour: string, sides: number) {
  const at = (k: number, r: number, z: number): V3 => { const a = t.face + (k / sides) * Math.PI * 2; return [t.x + Math.cos(a) * r, t.y + Math.sin(a) * r, z]; };
  b.paint('#d9d6cc', 0.2); leg(b, t.x, t.y, 0.03, 0.7, 2.6);
  b.paint(colour, 0.25);
  for (let k = 0; k < sides; k++) {
    const a = t.face + ((k + 0.5) / sides) * Math.PI * 2, n: V3 = [Math.cos(a) * 0.35, Math.sin(a) * 0.35, 0.94];
    b.tri(at(k, 1.25, 2.15), at(k + 1, 1.25, 2.15), at(0, 0, 2.62), n);
    b.tri(at(k + 1, 1.25, 2.15), at(k, 1.25, 2.15), at(0, 0, 2.6), [-n[0], -n[1], -n[2]]);
    b.quad(at(k, 1.25, 2), at(k + 1, 1.25, 2), at(k + 1, 1.25, 2.15), at(k, 1.25, 2.15), [n[0] * 2.8, n[1] * 2.8, 0]);
  }
}

/** Draws one thing, on the floor below it. `near` adds everything smaller than half a metre. */
export function furnish(b: Builder, h: Hall, t: Item, near: boolean) {
  const { clear } = heights(h), [fascia, wall] = look(h), F = FLOOR, f: P = [Math.sin(t.face), Math.cos(t.face)], r: P = [f[1], -f[0]];
  const at = (a: number, o: number): P => [t.x + r[0] * a + f[0] * o, t.y + r[1] * a + f[1] * o];
  const box = (a: number, o: number, w: number, d: number, z0: number, z1: number, under = false) => b.box(...at(a, o), t.face, w, d, F + z0, F + z1, under);
  const panel = (a: number, o: number, w: number, z0: number, z1: number, uv: Uv, back = false) => b.panel(...at(a, o), t.face + (back ? Math.PI : 0), 0, w, F + z0, F + z1, uv);
  const upright = (a: number, o0: number, o1: number, z1: number, s: number, uv: Uv) => { const p = at(a, o0), q = at(a, o1); b.quad([...p, F], [...q, F], [...q, F + z1], [...p, F + z1], [r[0] * s, r[1] * s, 0], uv); };
  const pick = (n: number, k = 1) => Math.floor(((t.seed * 97.13 * k) % 1) * n);

  b.at(t.x, t.y);
  if (t.kind === POST) {
    b.at(...h.foot).paint(wall, 0.15); b.post(t.x, t.y, Math.PI / 2 - h.angle, 0.36, 0.36, clear);
    if (near) { b.at(t.x, t.y); b.paint(fascia, 0.1); b.box(t.x, t.y, Math.PI / 2 - h.angle, 0.4, 0.4, F, F + 1.1); }
  } else if (t.kind === TABLE) {
    const top = TABLETOPS[Math.floor(h.seed * 31) % 6], stool = STOOLS[Math.floor(h.seed * 53) % 6];
    table(b, t, F, top, stool, near, seatingOf(h));
  } else if (t.kind === YARD) {
    table(b, t, 0, TABLETOPS[Math.floor(h.seed * 31) % 6], STOOLS[Math.floor(h.seed * 53) % 6], near);
    if (pick(5, 7) < 3) parasol(b, t, ['#b8352c', '#2f6d4f', '#e8e1cf'][pick(3, 11)], near ? 8 : 4);
  } else if (t.kind === COOKED) {
    const shut = t.seed < SHUT, sign = part('sign', pick(SIGNS, 3)), tile = part('wall');
    b.paint('#ffffff', 0.3); upright(-1.33, -1.3, 1.3, 2.75, 1, tile); upright(1.33, -1.3, 1.3, 2.75, -1, tile);
    b.paint('#ffffff', 1.05); panel(0, 1.34, 2.62, 2.05, 2.82, sign);
    if (near) { b.paint('#2d2f30', 0.1); box(0, 1.24, 2.7, 0.18, 2, 2.87, true); }
    // The extractor duct over the row of stalls, where the roof is high enough
    if (clear > 3.9) { b.paint('#b4babb', 0.25); b.box(...at(0, -0.75), t.face, 2.72, 0.6, F + 3.05, F + 3.6, true); }
    if (shut) { b.paint('#ffffff', 0.15); panel(0, 1.15, 2.62, 0, 2.05, part('shutter')); return; }
    b.paint('#ffffff', 0.85); panel(0, -1.27, 2.62, 0, 2.6, part('kitchen', pick(4, 5)));
    b.paint(['#d5dadb', '#c94b34', '#2f7a68', '#e4d9c0', '#3d6f9a'][pick(5, 7)], 0.3); 
    if (!near) { panel(0, 1.2, 2.6, 0, 0.92, part('wall')); return; }
    panel(0, 1.225, 2.6, 0, 0.88, part('wall')); b.paint('#c4cacc', 0.45); box(0, 0.93, 2.6, 0.6, 0.88, 0.94);
    // The glass case with the food, and pots beside it
    const left = pick(2, 9) ? 1 : -1;
    b.paint('#ffffff', 0.95); panel(0.5 * left, 1.19, 1.3, 0.94, 1.5, part('food', pick(8, 11)));
    b.paint('#aeb6b8', 0.3); box(0.5 * left, 0.98, 1.36, 0.4, 1.5, 1.54, true); box(-0.17 * left, 0.98, 0.03, 0.4, 0.94, 1.5); box(1.17 * left, 0.98, 0.03, 0.4, 0.94, 1.5);
    for (const [a, c, s] of [[-0.55, '#b9c0c2', 0.17], [-0.95, '#5c6164', 0.13]] as const) { const p = at(a * left, 0.95); b.paint(c, 0.3); disc(b, ...p, s, F + 1.2 - s * 0.2, 0.26, 8); }
    b.paint('#ffffff', 0.9); if (pick(3, 13)) panel(-0.85 * left, 1.235, 0.6, 0.12, 0.8, part('poster'));
    // A strip light over the counter
    b.paint('#fbfaf2', 1.6); box(0, 0.2, 1.3, 0.08, 2.5, 2.55, true);
  } else if (t.kind === FRESH) {
    const kind = pick(8, 3), goods = part('goods', kind), cold = kind === 2 || kind === 3;
    const p = [at(-1.1, -0.55), at(1.1, -0.55), at(1.1, 0.6), at(-1.1, 0.6)], z = [0.96, 0.96, 0.8, 0.8].map((v) => v + F);
    b.paint('#ffffff', 0.3); panel(0, 0.6, 2.2, 0, 0.8, part('wall'));
    b.paint('#ffffff', 0.7); b.quad([...p[3], z[3]], [...p[2], z[2]], [...p[1], z[1]], [...p[0], z[0]], [f[0] * 0.18, f[1] * 0.18, 0.98], goods);
    if (!near) return;
    b.paint('#dfe2df', 0.25);
    for (const s of [-1, 1]) { const a = s === 1 ? [p[1], p[2]] : [p[3], p[0]]; b.quad([...a[0], F], [...a[1], F], [...a[1], z[s === 1 ? 2 : 0]], [...a[0], z[s === 1 ? 1 : 3]], [r[0] * s, r[1] * s, 0]); }
    panel(0, -0.55, 2.2, 0, 0.96, part('wall'), true);
    // Boxes on the floor, and a lamp in a red shade
    for (const [a, o] of [[-0.75, 0.95], [0.1, 0.95], [0.8, -0.95]]) if ((t.seed * 43 * (a + 2)) % 1 < 0.6) {
      b.paint(cold ? '#eef1f1' : ['#2f6fa8', '#c8452f', '#3f8f56', '#e8e6de'][pick(4, a + 4)], 0.25); box(a, o, 0.56, 0.4, 0, 0.3);
      const q = [at(a - 0.25, o - 0.17), at(a + 0.25, o - 0.17), at(a + 0.25, o + 0.17), at(a - 0.25, o + 0.17)]; b.paint('#ffffff', 0.5); b.quad([...q[3], F + 0.305], [...q[2], F + 0.305], [...q[1], F + 0.305], [...q[0], F + 0.305], [0, 0, 1], goods);
    }
    const lamp = at(0, 0.1); b.paint('#33302c'); b.box(...lamp, t.face, 0.02, 0.02, F + 2.1, Math.max(clear, 3)); b.paint(cold ? '#c4291f' : '#e9e6da', 0.9); disc(b, ...lamp, 0.2, F + 2.1, 0.14, 7); b.paint('#fff3cf', 2); b.panel(...lamp, t.face, 0.02, 0.16, F + 1.88, F + 1.99, [0.001, 0.001, 0.001, 0.001]);
  } else if (t.kind === TRAYS) {
    b.paint('#ffffff', 0.5); panel(0, 0.36, 1.5, 0, 1.9, part('rack')); b.paint('#aab1b3', 0.15); box(0, 0.05, 1.56, 0.58, 0, 1.9);
    if (near) letters(b, 'TRAY RETURN', ...at(0, 0.3), t.face, 1.9, F + 2.1, 0.24);
  }
}

/** Fans and strip lights under the ceiling, over the seats. */
export function overhead(b: Builder, h: Hall, tables: Item[]) {
  const { clear } = heights(h), hung: P[] = [], flat = h.ring.flatMap(([u, v]) => place(h, u, v));
  b.at(...h.foot);
  for (const t of tables) {
    if (hung.some(([x, y]) => Math.hypot(x - t.x, y - t.y) < 6.2)) continue;
    hung.push([t.x, t.y]);
    const z = clear - 0.75, turn = t.seed * 6.28;
    b.paint('#e9ebea', 0.2); b.box(t.x, t.y, 0, 0.05, 0.05, z, clear); disc(b, t.x, t.y, 0.13, z + 0.06, 0.14, 6);
    for (let k = 0; k < 3; k++) {
      const a = turn + (k / 3) * Math.PI * 2, d = [Math.cos(a), Math.sin(a)], q = (l: number, w: number): V3 => [t.x + d[0] * l - d[1] * w, t.y + d[1] * l + d[0] * w, z];
      for (const n of [1, -1]) b.quad(q(0.1, -0.07), q(0.78, -0.09), q(0.78, 0.09), q(0.1, 0.07), [0, 0, n]);
    }
    const x = t.x + Math.cos(h.angle) * 3.1, y = t.y + Math.sin(h.angle) * 3.1;
    if (!pointInRing(flat, h.ring.length, x, y)) continue;
    b.paint('#fdfcf4', 1.8); b.box(x, y, Math.PI / 2 - h.angle, 0.12, 1.3, clear - 0.28, clear - 0.22, true);
  }
}
