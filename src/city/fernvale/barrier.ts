import type { Sections } from '../../data/schema';
import type { Builder } from '../build';
import { GRAIN, type P3 } from './surface';

const PANELS = ['#92d2ff', '#a2ea66', '#b0e2ff', '#c4f28c', '#84c4f4', '#c2d2da', '#b0ec7c'], TOP = '#aadcff', POST = '#a9b0b2', MESH = '#8f9c8c';
/** Metres above the parapet: the mesh for climbers, three rows of panels, and the row that leans in over the road. */
const ROWS = [0, 1.7, 2.6, 3.5, 4.4], LEAN = 0.75, BAY = 2.4;

/** The noise barrier on the outer parapets of the bridge: blue and green metal panels between steel posts. Climbing plants are added with the rest of the greenery. */
export function barrier(b: Builder, s: Sections, lod: number) {
  for (let i = 0; i < s.n_at.length; i += 6) {
    const [ax, ay, az, cx, cy, cz] = s.n_at.subarray(i, i + 6), L = Math.hypot(cx - ax, cy - ay), t = [(cx - ax) / L, (cy - ay) / L], right: P3 = [t[1], -t[0], 0], heading = Math.atan2(t[0], t[1]), n = Math.round(L / BAY);
    // The road lies to the right of the parapet. Heights count from the land below each end
    for (let k = 0; k < n; k++) {
      const p = (d: number, h: number, into = 0): P3 => { const f = d / n; return [ax + (cx - ax) * f + right[0] * into, ay + (cy - ay) * f + right[1] * into, az + (cz - az) * f + h]; };
      b.at(ax + ((cx - ax) * (k + 0.5)) / n, ay + ((cy - ay) * (k + 0.5)) / n);
      const both = (q: [P3, P3, P3, P3], m: P3, up = 0) => { b.quad(...q, [m[0], m[1], up], GRAIN); b.quad(...q, [-m[0], -m[1], -up], GRAIN); };
      for (let r = 0; r + 1 < ROWS.length; r++) {
        const seed = Math.abs(Math.sin((i + k) * 12.9 + r * 78.2) * 43758.5) % 1;
        b.paint(r ? PANELS[Math.floor(seed * PANELS.length)] : MESH);
        both([p(k, ROWS[r] + 0.02), p(k + 1, ROWS[r] + 0.02), p(k + 1, ROWS[r + 1]), p(k, ROWS[r + 1])], right);
      }
      b.paint(TOP); both([p(k, ROWS[4] + 0.03), p(k + 1, ROWS[4] + 0.03), p(k + 1, ROWS[4] + 0.8, LEAN), p(k, ROWS[4] + 0.8, LEAN)], [right[0] * 0.73, right[1] * 0.73, 0], -0.68);
      if (lod) continue;
      const q = p(k, 0); b.paint(POST); b.box(q[0], q[1], heading, 0.18, 0.12, q[2], q[2] + ROWS[4] + 0.05);
      // Ribs between the rows
      for (const h of ROWS.slice(1)) both([p(k, h - 0.03, 0.04), p(k + 1, h - 0.03, 0.04), p(k + 1, h + 0.03, 0.04), p(k, h + 0.03, 0.04)], right);
    }
  }
}
