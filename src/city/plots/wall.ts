import type { Solid } from '../../travel/solids';
import type { Builder } from '../build';
import { WALL as PLASTER, fence } from '../fences/fence';
import { beam, on, type Span } from '../span';

/** The kinds in pipeline/city/plots.py. */
export const WALL = 0, GATE = 1;
const HIGH = 1.8, LEAF = 1.65;        // metres, a guess
const STEEL = ['#2f3436', '#5b4636', '#e4e1d8', '#4a5a50', '#7a5c3e'];

/** One piece of a garden wall, or a closed gate of two leaves between its pillars. `own` picks the colours. */
export function plot(b: Builder, s: Span, kind: number, own: number, lod: number): Solid | null {
  if (kind === WALL) return fence(b, s, PLASTER, HIGH, own, lod);
  const long = s.half * 2, turn = Math.atan2(s.dir[0], s.dir[1]);
  b.at(s.x, s.y).paint('#d8d1c2');
  for (const t of [0, 1]) { const [x, y] = on(s, t, 0, 0); b.at(x, y).post(x, y, turn, 0.42, 0.42, HIGH + 0.3); }
  b.at(s.x, s.y).paint(STEEL[own % STEEL.length]);
  const slats = lod ? 1 : 9, foot = 0.08, step = (LEAF - foot) / slats;
  for (let k = 0; k < slats; k++) beam(b, s, -0.02, 0.02, foot + k * step, foot + (k + (lod ? 1 : 0.78)) * step, { under: false, top: !lod });
  if (!lod) for (const t of [0.07, 0.49, 0.51, 0.93]) { const [x, y] = on(s, t, 0, 0); b.at(x, y).post(x, y, turn, 0.07, 0.07, LEAF); }
  b.at(s.x, s.y);
  return { x: s.x, y: s.y, heading: turn, w: 0.2, l: long, z0: 0, z1: LEAF };
}
