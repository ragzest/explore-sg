import type { Builder } from '../build';
import type { Spot } from '../types';
import { round } from './round';

/** Town councils and parks each buy their own bins, so one kind is used across a neighbourhood. */
const area = (s: Spot) => { const v = Math.sin(Math.floor(s.x / 1400) * 12.9898 + Math.floor(s.y / 1400) * 78.233) * 43758.5453; return v - Math.floor(v); };

/** A litter bin like those in photos of Woodlands (grey barrel with a hood) and Ang Mo Kio (green drum). */
export function litterBin(b: Builder, s: Spot, near: boolean) {
  const { x, y, heading } = s, sides = near ? 14 : 7, grey = area(s) < 0.55;
  if (grey) {
    b.paint('#3c4149');
    round(b, x, y, near ? [[0.3, 0], [0.3, 0.1], [0.275, 0.12], [0.285, 0.72], [0.3, 0.76], [0.3, 1.02], [0.25, 1.1], [0.12, 1.14]] : [[0.3, 0], [0.29, 1.02], [0.14, 1.13]], sides, heading);
    if (near) { b.paint('#4a5058'); round(b, x, y, [[0.292, 0.7], [0.306, 0.73], [0.292, 0.76]], sides, heading); }
  } else {
    b.paint('#1f7d43');
    round(b, x, y, near ? [[0.235, 0], [0.245, 0.03], [0.245, 0.09], [0.225, 0.11], [0.225, 0.94], [0.245, 0.96], [0.24, 1.0], [0.1, 1.03]] : [[0.24, 0], [0.225, 0.94], [0.12, 1.02]], sides, heading);
  }
  if (!near) return;
  // Openings on opposite sides, and a plain label
  b.paint('#0e1012');
  for (const o of grey ? [0, Math.PI / 2, Math.PI, Math.PI * 1.5] : [0, Math.PI]) b.panel(x, y, heading + o, grey ? 0.302 : 0.236, 0.24, grey ? 0.82 : 0.74, grey ? 0.96 : 0.87, [0.001, 0.001, 0.001, 0.001]);
}
