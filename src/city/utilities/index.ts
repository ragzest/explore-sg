import earcut from 'earcut';
import { Builder, built } from '../build';
import type { Open } from '../types';

/** Electricity substations on their mapped outlines, telecom masts, and floodlight towers. Kinds are set in utilities.py. */
const MAST = 1, LIGHTS = 2, WALL = 4.1, UNIT = 0.025, NONE = [0.001, 0.001, 0.001, 0.001] as const;
const WALLS = ['#d8d3c4', '#cfd1cb', '#dccfb8', '#c9cdc4'];
type V3 = [number, number, number];

/** A steel bar between two points, as two crossed strips seen from every side. */
function bar(b: Builder, p: V3, q: V3, t: number) {
  const d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(d[0], d[1]);
  const n = l > 0.05 ? [-d[1] / l, d[0] / l] : [1, 0], m = l > 0.05 ? [0, 0, 1] : [0, 1, 0];
  for (const [ox, oy, oz, nx, ny, nz] of [[n[0], n[1], 0, m[0], m[1], m[2]], [m[0], m[1], m[2], n[0], n[1], 0]]) for (const k of [-1, 1])
    b.quad([p[0] - ox * t, p[1] - oy * t, p[2] - oz * t], [q[0] - ox * t, q[1] - oy * t, q[2] - oz * t], [q[0] + ox * t, q[1] + oy * t, q[2] + oz * t], [p[0] + ox * t, p[1] + oy * t, p[2] + oz * t], [nx * k, ny * k, nz * k]);
}

const open: Open = async (city) => {
  const s = await city.load('sites.bin'), material = built(), from = [0];
  for (const n of s.c_n) from.push(from[from.length - 1] + n);
  return {
    rings: [220, 1500],
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y);
      for (const spot of spots) {
        const { x, y, heading, kind } = spot, high = tile.p_h[spot.i], r = [Math.cos(heading), -Math.sin(heading)];
        b.at(x, y);
        if (kind === MAST) {
          // Four legs that lean in, braced by an X on every face
          const foot = Math.min(4, high / 11), wide = (z: number) => foot * (1 - z / high) + 0.6 * (z / high), n = lod ? 3 : Math.round(high / 4.5);
          const leg = (k: number, z: number): V3 => { const a = heading + Math.PI / 4 + (k * Math.PI) / 2, w = wide(z) * Math.SQRT1_2; return [x + Math.sin(a) * w, y + Math.cos(a) * w, z]; };
          for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
            const z0 = (i / n) * high, z1 = ((i + 1) / n) * high;
            b.paint(Math.floor((i / n) * 7) % 2 ? '#e9ebea' : '#c8392d'); bar(b, leg(k, z0), leg(k, z1), 0.09);
            if (!lod) { bar(b, leg(k, z0), leg(k + 1, z1), 0.045); bar(b, leg(k, z1), leg(k + 1, z1), 0.045); }
          }
          b.paint('#eef0ef'); for (let k = 0; k < 3; k++) { const a = heading + (k * Math.PI * 2) / 3; for (const z of [high - 2.6, high - 6]) b.box(x + Math.sin(a) * 0.85, y + Math.cos(a) * 0.85, a, 0.35, 0.16, z, z + 2.1, true); }
          b.paint('#ff3a2a', 2.2); b.box(x, y, heading, 0.3, 0.3, high, high + 0.4);
          continue;
        }
        if (kind === LIGHTS) {
          b.paint('#a5adb0'); b.box(x, y, heading, 0.55, 0.55, 0, high);
          b.paint('#7e888c'); b.box(x, y, heading, 4.2, 0.35, high - 2.4, high + 0.2, true);
          b.paint('#fff6dc', 1.4); for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) b.panel(x + r[0] * (i - 1.5), y + r[1] * (i - 1.5), heading, 0.19, 0.75, high - 2.2 + k * 1.2, high - 1.3 + k * 1.2, NONE);
          continue;
        }
        // ---- substation: plain walls, a flat roof with an overhang, louvred steel doors on one side
        const i = tile.p_ref[spot.i], ring = Array.from({ length: s.c_n[i] }, (_, k): [number, number] => [x + s.c_xy[(from[i] + k) * 2] * UNIT, y + s.c_xy[(from[i] + k) * 2 + 1] * UNIT]);
        const tone = WALLS[i % WALLS.length], roof: [number, number][] = [];
        ring.forEach((p, k) => {
          const q = ring[(k + 1) % ring.length], o = ring[(k + ring.length - 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, m = Math.hypot(p[0] - o[0], p[1] - o[1]) || 1;
          const n = [(q[1] - p[1]) / l, (p[0] - q[0]) / l], u = [(p[1] - o[1]) / m, (o[0] - p[0]) / m], c = Math.max(0.4, 1 + n[0] * u[0] + n[1] * u[1]);
          roof.push([p[0] + ((n[0] + u[0]) / c) * 0.45, p[1] + ((n[1] + u[1]) / c) * 0.45]);
          b.paint(tone); b.quad([...p, 0], [...q, 0], [...q, WALL], [...p, WALL], [n[0], n[1], 0]);
          if (lod || l < 2.2) return;
          const face = Math.atan2(n[0], n[1]), front = Math.cos(face - heading) > 0.97, count = Math.min(6, Math.floor(l / 2.7)) || 1, mid = (t: number): [number, number] => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
          for (let d = 0; d < count; d++) {
            const [cx, cy] = mid((d + 0.5) / count);
            if (front) {
              b.paint('#5d7468'); b.panel(cx, cy, face, 0.03, 1.9, 0.05, 2.75, NONE);
              b.paint('#475a50'); for (let z = 0.35; z < 2.6; z += 0.24) b.panel(cx, cy, face, 0.05, 1.7, z, z + 0.08, NONE);
              b.paint('#2f3b35'); b.panel(cx, cy, face, 0.055, 0.04, 0.05, 2.75, NONE);
              b.paint('#f2c21b', 0.15); b.panel(cx - r[0] * 0.48, cy - r[1] * 0.48, face, 0.06, 0.34, 1.6, 1.95, NONE);
            } else { b.paint('#8d9288'); b.panel(cx, cy, face, 0.03, 1.2, 2.9, 3.5, NONE); }
          }
        });
        const caps = earcut(roof.flat());
        for (let k = 0; k < caps.length; k += 3) { const [p, q, t] = [roof[caps[k]], roof[caps[k + 1]], roof[caps[k + 2]]]; b.paint('#b7b6ae'); b.tri([...p, WALL + 0.25], [...q, WALL + 0.25], [...t, WALL + 0.25], [0, 0, 1]); if (!lod) b.tri([...p, WALL], [...q, WALL], [...t, WALL], [0, 0, -1]); }
        roof.forEach((p, k) => { const q = roof[(k + 1) % roof.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; b.paint('#c9c8c0'); b.quad([...p, WALL], [...q, WALL], [...q, WALL + 0.25], [...p, WALL + 0.25], [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0]); });
      }
      return b.mesh(material);
    },
  };
};
export default open;
