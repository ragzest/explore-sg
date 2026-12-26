import type { Solid } from '../../travel/solids';
import type { Builder, Uv } from '../build';
import { WALL as PLASTER, fence } from '../fences/fence';
import { CELL } from '../sheet';
import { beam, on, type Span } from '../span';

/** The kinds in pipeline/city/plots.py. */
export const WALL = 0, GATE = 1;
const HIGH = 1.8, LEAF = 1.65;        // metres, a guess
const STEEL = ['#2f3436', '#5b4636', '#e4e1d8', '#4a5a50', '#7a5c3e'];
const PILLARS = ['#d8d1c2', '#9a5f48', '#6a6660', '#ece9e1', '#a89f90'], TILES = ['#a8573a', '#5b5f63', '#7d4a38'], FLOWERS = ['#c9417f', '#d96a9f', '#b8433f', '#e6e2ea'];
/** A number from 0 to 1 that is always the same for the same k. */
const any = (k: number) => { const v = Math.sin(k * 12.9898) * 43758.5453; return v - Math.floor(v); };
/** A slow wave over the map from 0 to 1. Pieces of wall that meet get the same value where they do, so planting runs on without a step. */
const wave = (x: number, y: number, long: number) => 0.5 + 0.25 * Math.sin((x * 0.83 + y * 0.31) * long) + 0.25 * Math.sin((y * 1.27 - x * 0.47) * long);
/** How far hedges and trees show above the wall at a point, in metres. 0 or less where the wall is bare. */
export const hedge = (x: number, y: number) => Math.min(1, (wave(x, y, 0.075) - 0.36) * 7) * (0.35 + 0.6 * wave(x, y, 0.21) + 0.25 * wave(x, y, 1.3) + 0.3 * wave(x, y, 5.1));

/** A hedge behind the wall, and in places bougainvillea that hangs over it. Which gardens have them is a guess. */
function green(b: Builder, s: Span, lod: number) {
  const long = s.half * 2, n = Math.max(1, Math.round(long / (lod ? 3 : 0.6))), [dx, dy] = s.dir, side = [-dy, dx];
  b.at(s.x, s.y);
  if (lod < 2) { b.paint('#8b8578'); beam(b, s, 0.08, 0.085, 0, 0.16, { top: false, under: false }); }   // splashed by rain
  const at = Array.from({ length: n + 1 }, (_, k) => { const [x, y] = on(s, k / n, 0, 0); return { up: hedge(x, y), over: wave(x + 90, y, 0.11) - 0.66, x, y }; });
  for (let k = 0; k < n; k++) {
    const [p, q] = [at[k], at[k + 1]], a = k / n, c = (k + 1) / n;
    if (Math.max(p.up, q.up) < 0.1) continue;
    // A picture is about two metres wide, so each short piece shows a third of it
    const part = ([l, u, r, d]: Uv): Uv => (lod ? [l, u, r, d] : [l + ((r - l) * (k % 3)) / 3, u, l + ((r - l) * ((k % 3) + 1)) / 3, d]), leaves = part(CELL.leaves), blooms = part(CELL.blooms);
    const z = (e: typeof p) => HIGH + e.up, out = (e: typeof p) => -0.32 + 0.3 * wave(e.y, e.x, 4.3);
    b.paint(['#83965a', '#768a52', '#919e62'][Math.floor(3 * wave(s.x, s.y, 0.05) * 0.999)]);
    b.quad(on(s, a, -0.1, HIGH - 0.25), on(s, c, -0.1, HIGH - 0.25), on(s, c, out(q), z(q)), on(s, a, out(p), z(p)), [side[0] * 0.75, side[1] * 0.75, 0.65], leaves, true);
    b.quad(on(s, a, out(p), z(p)), on(s, c, out(q), z(q)), on(s, c, -0.8, z(q) - 0.12), on(s, a, -0.8, z(p) - 0.12), [0, 0, 1], leaves, true);
    if (lod < 2) b.quad(on(s, a, -0.85, 0), on(s, c, -0.85, 0), on(s, c, -0.8, Math.max(0, z(q) - 0.12)), on(s, a, -0.8, Math.max(0, z(p) - 0.12)), [-side[0] * 0.75, -side[1] * 0.75, 0.65], leaves, true); // down to the lawn on the side of the house
    if (Math.min(p.over, q.over, p.up - 0.2, q.up - 0.2) < 0) continue;
    const low = (e: typeof p) => HIGH - 0.25 - 0.55 * wave(e.x, e.y, 1.9);
    b.paint('#e6dcdc');
    b.quad(on(s, a, 0.24, HIGH + 0.06), on(s, c, 0.24, HIGH + 0.06), on(s, c, -0.2, z(q) + 0.03), on(s, a, -0.2, z(p) + 0.03), [side[0] * 0.6, side[1] * 0.6, 0.6], blooms, true);
    b.quad(on(s, a, 0.2, low(p)), on(s, c, 0.2, low(q)), on(s, c, 0.24, HIGH + 0.06), on(s, a, 0.24, HIGH + 0.06), side.concat(0) as [number, number, number], blooms, true);
  }
}
/** How the leaves of a gate are made. */
const SLATS = 0, BARS = 1, PANELS = 2, HALF = 3;

/** One piece of a garden wall, or a closed gate of two leaves between its pillars. `own` picks the colours. */
export function plot(b: Builder, s: Span, kind: number, own: number, lod: number): Solid | null {
  if (kind === WALL) { green(b, s, lod); return fence(b, s, PLASTER, HIGH, own, lod); }
  const long = s.half * 2, turn = Math.atan2(s.dir[0], s.dir[1]), make = Math.floor(own / 5) % 4, roofed = own % 7 < 2, pillar = roofed ? 2.55 : HIGH + 0.3, foot = 0.08;
  const end = (t: number, off: number) => on(s, t, off, 0), here = () => b.at(s.x, s.y);
  /** An upright bar at `t` along the gate. */
  const bar = (t: number, w: number, z: number) => { const [x, y] = end(t, 0); b.at(x, y).post(x, y, turn, w, w, z); };
  here().paint(PILLARS[own % PILLARS.length]);
  for (const t of [0, 1]) bar(t, 0.42, pillar);
  if (!lod && !roofed) { b.paint('#c4beb1'); for (const t of [0, 1]) { const [x, y] = end(t, 0); b.at(x, y).box(x, y, turn, 0.5, 0.5, pillar, pillar + 0.07, true); } }
  if (roofed && lod < 2) { // a small tiled roof over the gate
    const o = 0.75, lo = pillar, hi = pillar + 0.42, [dx, dy] = s.dir;
    here().paint(TILES[own % TILES.length]);
    for (const k of [-1, 1]) {
      b.quad(on(s, 0, k * o, lo), on(s, 1, k * o, lo), on(s, 1, 0, hi), on(s, 0, 0, hi), [-dy * k * 0.5, dx * k * 0.5, 0.85], undefined, true);
      b.quad(on(s, k < 0 ? 0 : 1, -o, lo), on(s, k < 0 ? 0 : 1, o, lo), on(s, k < 0 ? 0 : 1, 0, hi), on(s, k < 0 ? 0 : 1, 0, hi), [dx * k, dy * k, 0], undefined, true);
    }
    here().paint('#cfc6b4'); beam(b, s, -o, o, lo - 0.05, lo, { walls: !lod, top: false });
  }
  here().paint(STEEL[own % STEEL.length]);
  if (lod) beam(b, s, -0.02, 0.02, foot, LEAF, { under: false, top: false });
  else {
    const rows = (z0: number, z1: number, n: number, fill: number) => { for (let k = 0; k < n; k++) beam(b, s, -0.02, 0.02, z0 + ((z1 - z0) * k) / n, z0 + ((z1 - z0) * (k + fill)) / n, { under: false }); };
    const bars = (z0: number) => { const n = Math.round(long / 0.14); for (let k = 1; k < n; k++) for (const e of [1, -1]) { const w = 0.012 / long; b.quad(on(s, k / n - w, 0, z0), on(s, k / n + w, 0, z0), on(s, k / n + w, 0, LEAF), on(s, k / n - w, 0, LEAF), [-s.dir[1] * e, s.dir[0] * e, 0], undefined, true); } };
    if (make === SLATS) rows(foot, LEAF, 9, 0.78);
    else if (make === BARS) { bars(foot); for (const z of [foot, 0.85, LEAF - 0.06]) beam(b, s, -0.02, 0.02, z, z + 0.06, { under: false }); }
    else if (make === PANELS) rows(foot, LEAF, 3, 0.97);
    else if (make === HALF) { rows(foot, 0.8, 1, 1); bars(0.8); beam(b, s, -0.02, 0.02, LEAF - 0.06, LEAF, { under: false }); }
    here(); for (const t of [0.07, 0.49, 0.51, 0.93]) bar(t, 0.07, LEAF);
    const side = own % 2, [px, py] = end(side, 0.23), [lx, ly] = end(1 - side, 0.225);   // the street is nearly always to the left
    b.paint(['#a83a32', '#8d9396', '#2f3436'][own % 3]); b.at(px, py).box(px, py, turn, 0.3, 0.1, 1.05, 1.32, true);    // letterbox
    b.paint('#1b1d1e'); const [sx, sy] = end(side, 0.284); b.box(sx, sy, turn, 0.2, 0.004, 1.24, 1.265);
    b.paint('#d9dcdc'); b.at(lx, ly).box(lx, ly, turn, 0.11, 0.03, 1.25, 1.42);                                         // bell
    if (own % 3) for (const t of [0, 1]) { const [x, y] = end(t, roofed ? 0.26 : 0), z = roofed ? 1.8 : pillar + 0.07; b.at(x, y).paint('#fff0cf', 0.9).box(x, y, turn, 0.15, 0.15, z, z + 0.2); b.paint('#33383b').box(x, y, turn, 0.19, 0.19, z + 0.2, z + 0.23, true); }
  }
  if (own % 4 === 1 && lod < 2) { // bougainvillea over one pillar
    const [x, y] = end(own % 8 === 1 ? 0 : 1, 0); b.at(x, y);
    for (let k = 0; k < (lod ? 12 : 90); k++) { // small tilted leaves and bracts in a drooping heap, larger and fewer from afar
      const u = any(k + own), v = any(k * 1.7 + own + 9), a = any(k * 2.3 + own + 31) * 2 * Math.PI, r = (0.26 + 0.34 * u) * (1.2 - 0.6 * v), cx = x + Math.cos(a) * r, cy = y + Math.sin(a) * r, z = pillar - 0.75 + 1.05 * v, w = lod ? 0.2 : 0.1;
      const n = [Math.cos(a) * 0.8, Math.sin(a) * 0.8, 0.6] as const;
      b.paint(k % 4 ? (k % 3 ? FLOWERS[own % FLOWERS.length] : '#e58ab5') : k % 8 ? '#3f6b2c' : '#5d8a3f');
      b.tri([cx - n[1] * w, cy + n[0] * w, z], [cx + n[1] * w, cy - n[0] * w, z + 0.03], [cx + n[0] * w * 1.1, cy + n[1] * w * 1.1, z - w * 1.3], n);
      b.tri([cx - n[1] * w, cy + n[0] * w, z], [cx + n[1] * w, cy - n[0] * w, z + 0.03], [cx - n[0] * w * 0.5, cy - n[1] * w * 0.5, z + w * 1.2], n);
    }
  }
  here();
  return { x: s.x, y: s.y, heading: turn, w: 0.2, l: long, z0: 0, z1: LEAF };
}
