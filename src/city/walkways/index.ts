import { Builder, type Uv } from '../build';
import { CELL, PLAIN, sheet } from '../sheet';
import { beam, on, spanOf, strip, type Span } from '../span';
import type { Open } from '../types';

/** Overhead bridges, footbridges and boardwalks, with their stairs, roofs, piers and lift towers. Kinds are set in walkways.py. */
const ROOF = 1, STAIRS = 2, GREEN = 4, OPEN = 8, PIER = 16, TOWER = 32;
const CONCRETE = '#c9c6bd', DECK = '#a59f94', STEEL = '#6f7a7e', TIMBER = '#8a8073', ROOFING = '#dfe3e1', SOFFIT = '#eceae2';
const LEAF = ['#4d7f35', '#5b8f3d', '#426f30'], BLOOM = ['#c63a86', '#d8559b', '#b92f74'];
const hash = (x: number, y: number) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };

/** Bars and posts along one side. */
function railing(b: Builder, s: Span, off: number, near: boolean) {
  b.paint(STEEL);
  if (!near) { beam(b, s, off - 0.03, off + 0.03, 0.95, 1.05, { under: false }); return; }
  for (const z of [0.25, 0.6, 1.05]) beam(b, s, off - 0.025, off + 0.025, z - 0.05, z);
  const n = Math.max(1, Math.round((s.half * 2) / 2));
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n, p = (o: number, z: number, d: number) => { const q = on(s, t, off + o, z); return [q[0] + s.dir[0] * d, q[1] + s.dir[1] * d, q[2]] as [number, number, number]; };
    for (const o of [-0.03, 0.03]) b.quad(p(o, 0, -0.03), p(o, 0, 0.03), p(o, 1.05, 0.03), p(o, 1.05, -0.03), [-s.dir[1] * Math.sign(o), s.dir[0] * Math.sign(o), 0], undefined, true);
    for (const d of [-0.03, 0.03]) b.quad(p(-0.03, 0, d), p(0.03, 0, d), p(0.03, 1.05, d), p(-0.03, 1.05, d), [s.dir[0] * Math.sign(d), s.dir[1] * Math.sign(d), 0], undefined, true);
  }
}

/** Bougainvillea in troughs, as on most overhead bridges in Singapore. */
function planter(b: Builder, s: Span, side: number, wide: number, near: boolean) {
  const a = side * (wide / 2), c = side * (wide / 2 + 0.42), lo = Math.min(a, c), hi = Math.max(a, c);
  b.paint(CONCRETE); beam(b, s, lo, hi, 0.35, 0.85);
  const long = s.half * 2, n = Math.max(1, Math.round(long / (near ? 0.75 : 3))), mid = (lo + hi) / 2 + side * 0.06;
  if (near) b.paint('#ffffff');
  // The crest rises and falls along the path, and the outer side hangs over the trough
  const crest = (k: number) => { const q = on(s, k / n, mid, 0), r = hash(Math.round(q[0] * 4), Math.round(q[1] * 4)); return { top: 1.02 + r * 0.4, out: 0.3 + r * 0.2, low: 0.62 - r * 0.45 }; };
  const nx = -s.dir[1] * side, ny = s.dir[0] * side;
  for (let k = 0; k < n; k++) {
    const p = crest(k), q = crest(k + 1), t0 = k / n, t1 = (k + 1) / n, c = on(s, (k + 0.5) / n, mid, 0), r = hash(c[0], c[1]), u = r * 0.6, cut = (v: Uv): Uv => [v[0] + (v[2] - v[0]) * u, v[1], v[0] + (v[2] - v[0]) * (u + 0.4), v[3]];
    const blooms = hash(Math.floor(c[0] / 3), Math.floor(c[1] / 3)) > 0.4, face = near ? cut(blooms ? CELL.blooms : CELL.leaves) : PLAIN, back = near ? cut(CELL.leaves) : PLAIN;
    if (!near) b.paint((blooms ? BLOOM : LEAF)[Math.floor(r * 2.99)]);
    b.quad(on(s, t0, mid + side * p.out, p.low + 0.3), on(s, t1, mid + side * q.out, q.low + 0.3), on(s, t1, mid, q.top), on(s, t0, mid, p.top), [nx, ny, 0.7], face, true);
    if (!near) b.paint(LEAF[Math.floor(r * 2.99)]);
    b.quad(on(s, t0, mid - side * 0.26, 0.85), on(s, t1, mid - side * 0.26, 0.85), on(s, t1, mid, q.top), on(s, t0, mid, p.top), [-nx, -ny, 0.7], back, true);
    if (!near) continue;
    b.quad(on(s, t0, mid + side * (p.out - 0.05), p.low), on(s, t1, mid + side * (q.out - 0.05), q.low), on(s, t1, mid + side * q.out, q.low + 0.3), on(s, t0, mid + side * p.out, p.low + 0.3), [nx, ny, -0.1], face, true);
    // Sprays that break the outline: narrow leaves pointing up and out
    for (let i = 0; i < 9; i++) {
      const a = hash(c[0] + i * 1.7, c[1]), d = hash(c[1], c[0] + i * 2.3), t = (k + a) / n, o = mid + side * (d * 0.5 - 0.1), z = 1.12 - Math.max(0, d - 0.2) * 1.05, w = 0.1 / long, up = 0.12 + a * 0.2;
      b.tri(on(s, t - w, o, z), on(s, t + w, o + side * 0.05, z), on(s, t + (a - 0.5) * 3 * w, o + side * (0.06 + d * 0.16), z + up * (1 - d * 0.9)), [nx * 0.8, ny * 0.8, 0.6], [[face[0], face[1]], [face[2], face[1]], [face[0], face[3]]], true);
    }
  }
}

function roof(b: Builder, s: Span, wide: number, near: boolean) {
  const w = wide / 2 + 0.3, z = 2.65, q = (t: number, o: number, up: number) => on(s, t, o, up);
  b.paint(ROOFING);
  for (const o of [-1, 1]) b.quad(q(0, o * w, z), q(1, o * w, z), q(1, 0, z + 0.3), q(0, 0, z + 0.3), [-s.dir[1] * o * 0.2, s.dir[0] * o * 0.2, 1], undefined, true);
  beam(b, s, -w, w, z - 0.14, z, { top: false, under: false });
  b.paint(SOFFIT, 0.5); b.quad(q(0, -w, z - 0.14), q(1, -w, z - 0.14), q(1, w, z - 0.14), q(0, w, z - 0.14), [0, 0, -1], undefined, true);
  if (!near) return;
  const m = Math.max(1, Math.round((s.half * 2) / 6));
  b.paint('#f6f5ec', 1.8); for (let k = 0; k < m; k++) { const [x, y, up] = on(s, (k + 0.5) / m, 0, z); b.at(x, y); b.box(x, y, Math.atan2(s.dir[0], s.dir[1]), 0.14, 1.2, up - 0.22, up - 0.145, true); }
  const n = Math.max(1, Math.round((s.half * 2) / 4));
  b.paint(STEEL);
  for (let k = 0; k < n; k++) for (const o of [-1, 1]) {
    const [x, y, up] = on(s, (k + 0.5) / n, o * (wide / 2 - 0.08), 0);
    b.at(x, y); b.box(x, y, Math.atan2(s.dir[0], s.dir[1]), 0.1, 0.1, up, up + z - 0.1);
  }
}

const open: Open = async () => {
  const material = await sheet();
  return {
    rings: [220, 700],
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y), near = lod === 0;
      for (const spot of spots) {
        const { x, y, heading, kind } = spot, z = tile.p_za[spot.i] / 10;
        if (kind === PIER) {
          b.at(x, y).paint(CONCRETE); b.box(x, y, heading, 0.75, 0.75, 0, z - 0.9);
          if (near) b.box(x, y, heading, 2.3, 0.7, z - 0.9, z - 0.4, true);
          continue;
        }
        if (kind === TOWER) {
          b.at(x, y).paint('#d6d3ca'); b.box(x, y, heading, 2.7, 2.7, 0, z + 3.3);
          b.paint('#9aa09f'); b.box(x, y, heading, 3.1, 3.1, z + 3.3, z + 3.5, true);
          b.paint('#54707b', 0.7);
          for (const o of [0, Math.PI]) { b.paint('#ffffff', 0.5); b.panel(x, y, heading + o, 1.36, 1.2, 0.05, 2.3, CELL.lift); b.panel(x, y, heading + o, 1.36, 1.2, z + 0.05, z + 2.3, CELL.lift); }
          for (const o of [Math.PI / 2, -Math.PI / 2]) { b.paint('#54707b', 0.7); b.panel(x, y, heading + o, 1.36, 1.7, 0.6, z + 2.6, [0.001, 0.001, 0.001, 0.001]); if (near) { b.paint('#c3c8c7'); for (let v = 0.6; v <= z + 2.6; v += 1) b.panel(x, y, heading + o, 1.38, 1.74, v - 0.03, v + 0.03, [0.001, 0.001, 0.001, 0.001]); b.panel(x, y, heading + o, 1.38, 0.06, 0.6, z + 2.6, [0.001, 0.001, 0.001, 0.001]); } }
          continue;
        }
        const s = spanOf(spot, tile), w = tile.p_w[spot.i] / 10, h = w / 2, high = Math.max(s.za, s.zb) > 2;
        if (kind & STAIRS) {
          const rise = Math.abs(s.zb - s.za), n = near ? Math.max(1, Math.round(rise / 0.165)) : 1;
          b.paint(CONCRETE);
          if (n > 1) for (let k = 0; k < n; k++) {
            // One tread and one riser; the lower side of a riser faces down the flight
            const up = s.zb > s.za, a = k / n, c = (k + 1) / n, za = on(s, a, 0, 0)[2], zc = on(s, c, 0, 0)[2], top = Math.max(za, zc), low = Math.min(za, zc), e = up ? a : c;
            const p = (t: number, o: number, v: number): [number, number, number] => { const q = on(s, t, o, 0); return [q[0], q[1], v]; };
            b.paint(CONCRETE); b.quad(p(a, -h, top), p(c, -h, top), p(c, h, top), p(a, h, top), [0, 0, 1], undefined, true);
            b.paint('#aaa69c'); b.quad(p(e, -h, low), p(e, h, low), p(e, h, top), p(e, -h, top), [up ? -s.dir[0] : s.dir[0], up ? -s.dir[1] : s.dir[1], 0], undefined, true);
          }
          b.paint(CONCRETE);
          // A sloping slab carries the steps, and stops at the ground
          const down = (t: number, o: number) => { const q = on(s, t, o, -0.32); return [q[0], q[1], Math.max(0.01, q[2])] as [number, number, number]; }, edge = (t: number, o: number) => on(s, t, o, 0.14);
          for (const o of [-1, 1]) b.quad(down(0, o * h), down(1, o * h), edge(1, o * h), edge(0, o * h), [-s.dir[1] * o, s.dir[0] * o, 0], undefined, true);
          b.quad(down(0, -h), down(1, -h), down(1, h), down(0, h), [0, 0, -1], undefined, true);
          if (n === 1) beam(b, s, -h, h, 0, 0.08, { under: false, walls: false });
        } else {
          const low = Math.max(s.za, s.zb) < 1, thick = low ? 0.25 : 0.5;
          b.paint(low ? '#cfc8bc' : '#c3bbad');
          if (near) strip(b, s, -h, h, 0, low ? CELL.timber : CELL.floor, 8); else { b.paint(low ? TIMBER : DECK); beam(b, s, -h, h, -0.02, 0, { under: false, walls: false }); }
          b.paint(CONCRETE);
          const under = (t: number, o: number) => { const q = on(s, t, o, -thick); return [q[0], q[1], Math.max(0.01, q[2])] as [number, number, number]; };
          for (const o of [-1, 1]) b.quad(under(0, o * h), under(1, o * h), on(s, 1, o * h, 0), on(s, 0, o * h, 0), [-s.dir[1] * o, s.dir[0] * o, 0], undefined, true);
          if (!low) b.quad(under(0, -h), under(1, -h), under(1, h), under(0, h), [0, 0, -1], undefined, true);
        }
        if (!(kind & OPEN)) for (const o of [-1, 1]) { railing(b, s, o * (h - 0.05), near); if (kind & GREEN && high) planter(b, s, o, w, near); }
        if (kind & ROOF) roof(b, s, w, near);
      }
      return b.size ? b.mesh(material) : null;
    },
  };
};
export default open;
