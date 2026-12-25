import type { Solid } from '../../travel/solids';
import type { Builder } from '../build';
import { CELL } from '../sheet';
import { beam, on, type Span } from '../span';

/** The kinds in pipeline/city/fences.py. */
export const RAILING = 0, MESH = 1, WALL = 2, HEDGE = 3, LIFT = 4;
const STEEL = ['#2c3134', '#e6e5df', '#3d5245', '#6b7378', '#4a3a30'], WIRE = ['#5f7a66', '#8d9496'], PLASTER = ['#e9e2d3', '#dcd5c6', '#f0ece2', '#cbc5b8', '#d9c6a8'], LEAF = ['#5d8a3f', '#4c7a3a', '#6b9446'];

/** Draws one piece. `own` is the same for a whole boundary, so its colour does not change along the way. */
export function fence(b: Builder, s: Span, kind: number, high: number, own: number, lod: number): Solid | null {
  const of = (l: string[]) => l[own % l.length], long = s.half * 2, turn = Math.atan2(s.dir[0], s.dir[1]), [dx, dy] = s.dir;
  b.at(s.x, s.y);
  if (kind === LIFT) { lift(b, s, turn); return null; }
  /** An upright bar at `t` along the piece, seen from both sides. */
  const bar = (t: number, w: number, z0: number, z1: number) => { const e = w / long / 2; for (const k of [1, -1]) b.quad(on(s, t - e, 0, z0), on(s, t + e, 0, z0), on(s, t + e, 0, z1), on(s, t - e, 0, z1), [-dy * k, dx * k, 0], undefined, true); };
  const posts = (gap: number, w: number, z: number) => { const n = Math.max(1, Math.round(long / gap)); for (let k = 0; k < n; k++) { const [x, y] = on(s, (k + 0.5) / n, 0, 0); b.at(x, y).post(x, y, turn, w, w, z); } b.at(s.x, s.y); };
  if (kind === WALL) {
    const w = 0.08; b.paint(of(PLASTER)); beam(b, s, -w, w, 0, high, { top: false, under: false }); ends(b, s, w, high);
    b.paint('#a9a398'); beam(b, s, -w - 0.03, w + 0.03, high, high + 0.07, { under: false });
    if (!lod) { b.paint(of(PLASTER)); posts(3.2, 0.26, high + 0.02); }
  } else if (kind === HEDGE) {
    const w = 0.4, n = Math.max(1, Math.round(long / 1.6)), z = high;
    b.paint(of(LEAF));
    for (let k = 0; k < n; k++) for (const o of [-1, 1]) b.quad(on(s, k / n, o * w, 0), on(s, (k + 1) / n, o * w, 0), on(s, (k + 1) / n, o * w * 0.85, z), on(s, k / n, o * w * 0.85, z), [-dy * o, dx * o, 0.2], CELL.leaves, true);
    for (let k = 0; k < n; k++) b.quad(on(s, k / n, -w * 0.85, z), on(s, (k + 1) / n, -w * 0.85, z), on(s, (k + 1) / n, w * 0.85, z), on(s, k / n, w * 0.85, z), [0, 0, 1], CELL.leaves, true);
    ends(b, s, w * 0.85, z);
  } else {
    // Bars on a low kerb with rails above and below them, or wires between posts
    const wire = kind === MESH, foot = wire ? 0 : 0.35;
    if (foot) { b.paint('#b9b4a8'); beam(b, s, -0.09, 0.09, 0, foot, { under: false }); }
    b.paint(of(wire ? WIRE : STEEL)); posts(wire ? 3 : 2.6, 0.07, high);
    beam(b, s, -0.02, 0.02, high - 0.08, high - 0.03, { under: false });
    if (lod < 2) for (const z of wire ? [0.08, high * 0.36, high * 0.68] : [foot + 0.12]) beam(b, s, -0.015, 0.015, z, z + 0.035, { under: false, top: false });
    if (!lod) { const n = Math.max(1, Math.round(long / (wire ? 0.3 : 0.2))); for (let k = 0; k < n; k++) bar((k + 0.5) / n, wire ? 0.012 : 0.03, foot, high - 0.05); }
  }
  return { x: s.x, y: s.y, heading: turn, w: kind === HEDGE ? 0.8 : 0.16, l: long, z0: 0, z1: high };
}
/** The two narrow ends of a wall. */
function ends(b: Builder, s: Span, w: number, z: number) {
  for (const [t, k] of [[0, -1], [1, 1]] as const) b.quad(on(s, t, -w, 0), on(s, t, w, 0), on(s, t, w, z), on(s, t, -w, z), [s.dir[0] * k, s.dir[1] * k, 0], undefined, true);
}
/** The machine of a lift gate, with its striped arm up so that nobody is held. */
function lift(b: Builder, s: Span, turn: number) {
  const { x, y } = s, r = [Math.cos(turn), -Math.sin(turn)];
  b.paint('#e4b429').box(x, y, turn, 0.32, 0.36, 0, 0.98); b.paint('#33383b').box(x, y, turn, 0.36, 0.4, 0.98, 1.04);
  for (let k = 0; k < 6; k++) {   // it leans a little over the lane, which is to its right
    const z = 0.9 + k * 0.48, a = 0.05 + k * 0.045;
    b.paint(k % 2 ? '#c8372d' : '#f2f2ee').box(x + r[0] * a, y + r[1] * a, turn, 0.06, 0.1, z, z + 0.48);
  }
}
