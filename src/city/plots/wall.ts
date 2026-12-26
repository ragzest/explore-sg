import type { Solid } from '../../travel/solids';
import type { Builder } from '../build';
import { WALL as PLASTER, fence } from '../fences/fence';
import { beam, on, type Span } from '../span';

/** The kinds in pipeline/city/plots.py. */
export const WALL = 0, GATE = 1;
const HIGH = 1.8, LEAF = 1.65;        // metres, a guess
const STEEL = ['#2f3436', '#5b4636', '#e4e1d8', '#4a5a50', '#7a5c3e'];
const PILLARS = ['#d8d1c2', '#9a5f48', '#6a6660', '#ece9e1', '#a89f90'], TILES = ['#a8573a', '#5b5f63', '#7d4a38'], FLOWERS = ['#c9417f', '#d96a9f', '#b8433f', '#e6e2ea'];
/** A number from 0 to 1 that is always the same for the same k. */
const any = (k: number) => { const v = Math.sin(k * 12.9898) * 43758.5453; return v - Math.floor(v); };
/** How the leaves of a gate are made. */
const SLATS = 0, BARS = 1, PANELS = 2, HALF = 3;

/** One piece of a garden wall, or a closed gate of two leaves between its pillars. `own` picks the colours. */
export function plot(b: Builder, s: Span, kind: number, own: number, lod: number): Solid | null {
  if (kind === WALL) return fence(b, s, PLASTER, HIGH, own, lod);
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
