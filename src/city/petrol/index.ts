import earcut from 'earcut';
import * as THREE from 'three';
import { Builder, built, type Uv } from '../build';
import type { Sections } from '../../data/schema';
import type { Open } from '../types';

/** Petrol stations: the mapped canopy raised on columns, with pumps, a price sign and a forecourt. */
const UNDER = 4.9, TOP = 5.95, UNIT = 0.025;
/** Name, fascia, stripe, lettering, pump. In the order of BRANDS in pipeline/city/petrol.py. Plain names, no logos. */
const BRANDS = [
  ['Shell', '#f6c800', '#d8201c', '#d8201c', '#f6c800'],
  ['Esso', '#f4f5f6', '#1447a4', '#d6202a', '#1447a4'],
  ['Caltex', '#0b7f86', '#e23b32', '#ffffff', '#0b7f86'],
  ['SPC', '#f4f5f6', '#d7261e', '#1d4f9f', '#d7261e'],
  ['Sinopec', '#d9261c', '#f4f5f6', '#ffffff', '#d9261c'],
  ['Cnergy', '#1f8f4e', '#f4f5f6', '#ffffff', '#1f8f4e'],
] as const;

/** Six rows of names, then the list of fuels beside them. The bottom left pixel stays white. */
const W = 512, ROW = 64, H = 512;
function lettering() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  BRANDS.forEach(([name, back, , ink], i) => {
    x.fillStyle = back; x.fillRect(0, i * ROW, 256, ROW);
    x.fillStyle = ink; x.font = '800 50px "Bricolage Grotesque Variable", Arial, sans-serif'; x.fillText(name, 128, i * ROW + 35, 240);
  });
  x.fillStyle = '#20262b'; x.fillRect(256, 0, 256, 6 * ROW);
  x.fillStyle = '#ffe9b0'; x.font = '700 58px "Bricolage Grotesque Variable", Arial, sans-serif';
  ['92', '95', '98', 'Diesel'].forEach((t, i) => x.fillText(t, 384, 48 + i * 96, 230));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const nameOf = (i: number): Uv => [2 / W, 1 - ((i + 1) * ROW - 2) / H, 254 / W, 1 - (i * ROW + 2) / H];
const FUELS: Uv = [258 / W, 1 - (6 * ROW - 2) / H, 510 / W, 1 - 2 / H];

const open: Open = async (city) => {
  const [s] = await Promise.all([city.load('sites.bin'), document.fonts?.load('800 50px "Bricolage Grotesque Variable"').catch(() => [])]);
  const material = built(lettering());
  const start = (n: ArrayLike<number>, each: number) => { const o = [0]; for (let i = 0; i < n.length; i++) o.push(o[i] + n[i] * each); return o; };
  const cAt = start(s.c_n, 1), uAt = start(s.u_n, 1), fAt = start(s.f_n, 3);

  return {
    rings: [260, 1500],
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y);
      for (const spot of spots) {
        const i = tile.p_ref[spot.i], [, fascia, stripe, , pump] = BRANDS[spot.kind], name = nameOf(spot.kind);
        const point = (a: Sections[string], k: number): [number, number] => [spot.x + a[k * 2] * UNIT, spot.y + a[k * 2 + 1] * UNIT];
        const face = spot.heading, along = face + Math.PI / 2;
        const ring = Array.from({ length: s.c_n[i] }, (_, k) => point(s.c_xy, cAt[i] + k)), flat = ring.flat();
        // ---- canopy: a level slab, lit from below at night
        b.at(spot.x, spot.y);
        ring.forEach((p, k) => {
          const q = ring[(k + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (l < 0.05) return;
          const n = [(q[1] - p[1]) / l, (p[0] - q[0]) / l], wall = (z0: number, z1: number) => b.quad([...p, z0], [...q, z0], [...q, z1], [...p, z1], [n[0], n[1], 0]);
          b.paint(stripe, 0.5); wall(UNDER, UNDER + 0.24);
          b.paint(fascia, 0.55); wall(UNDER + 0.24, TOP);
          // The name, on the sides that can be read from the road
          const looks = Math.atan2(n[0], n[1]), turn = Math.abs(Math.cos(looks - face)), front = Math.cos(looks - face) > 0.7;
          if (l > 6 && (front || turn < 0.7)) { b.paint('#ffffff', 0.8); b.panel((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, looks, 0.05, Math.min(l - 1, 3.4), UNDER + 0.26, TOP - 0.02, name); }
        });
        const caps = earcut(flat);
        for (let k = 0; k < caps.length; k += 3) {
          const [p, q, r] = [ring[caps[k]], ring[caps[k + 1]], ring[caps[k + 2]]];
          b.paint('#c9ccca'); b.tri([...p, TOP - 0.15], [...q, TOP - 0.15], [...r, TOP - 0.15], [0, 0, 1]);
          b.paint('#f3f3ee', 0.95); b.tri([...p, UNDER], [...q, UNDER], [...r, UNDER], [0, 0, -1]);
        }
        // ---- pumps, each island with a column that holds the canopy
        const n = s.u_n[i];
        for (let k = 0; k < n; k++) {
          const [x, y] = point(s.u_xy, uAt[i] + k), side = [Math.sin(along), Math.cos(along)];
          b.at(spot.x, spot.y).paint('#e8e9e6', 0.25); b.box(x, y, face, 0.42, 0.42, -2, UNDER);
          if (lod) continue;
          b.at(x, y).paint('#b9b7b0'); b.box(x, y, face, 5, 1.15, -0.3, 0.2);
          for (const e of [-1.35, 1.35]) {
            const px = x + side[0] * e, py = y + side[1] * e;
            b.paint('#eceeee', 0.2); b.box(px, py, face, 1.05, 0.62, 0.2, 1.5);
            b.paint(pump, 0.5); b.box(px, py, face, 1.05, 0.66, 1.5, 2.05);
            for (const o of [0, Math.PI]) {
              b.paint('#1d2529', 0); b.panel(px, py, face + o, 0.325, 0.7, 1.02, 1.42, [0.001, 0.001, 0.001, 0.001]);
              for (const h of [-0.3, -0.1, 0.1, 0.3]) { const d = o ? -0.36 : 0.36; b.paint(h < 0 ? '#2d8c4a' : '#22282b'); b.box(px + side[0] * h + Math.sin(face) * d, py + side[1] * h + Math.cos(face) * d, face, 0.08, 0.1, 0.6, 0.95); }
            }
          }
          for (const e of [-2.3, 2.3]) { b.paint('#e9b31c'); b.box(x + side[0] * e, y + side[1] * e, face, 0.14, 0.14, 0.2, 1); }
        }
        // ---- price sign, across the traffic
        if (s.g_dir[i]) {
          const [x, y] = point(s.g_xy, i);
          b.at(x, y).paint(stripe, 0.2); b.box(x, y, along, 1.5, 0.36, -0.5, 5.4);
          b.paint(fascia, 0.4); b.box(x, y, along, 1.54, 0.4, 4.5, 5.45, true);
          b.paint('#ffffff', 0.9);
          for (const o of [0, Math.PI]) { b.panel(x, y, along + o, 0.22, 1.44, 4.8, 5.16, name); b.panel(x, y, along + o, 0.2, 1.24, 2, 4.3, FUELS); }
        }
        // ---- shop at the back
        if (s.h_dir[i]) {
          const [x, y] = point(s.h_xy, i), v = [Math.sin(face), Math.cos(face)];
          b.at(x, y).paint('#e6e5df'); b.box(x, y, face, 13, 6, -1.5, 3.7);
          b.paint('#7fa3ad', 0.9); b.panel(x, y, face, 3.02, 11.6, 0.3, 2.7, [0.001, 0.001, 0.001, 0.001]);
          b.paint(fascia, 0.6); b.box(x + v[0] * 3, y + v[1] * 3, face, 13, 0.3, 2.9, 3.6, true);
        }
        // ---- forecourt: concrete that follows the ground
        b.paint('#a3a29c', 0.34);
        for (let k = fAt[i]; k < fAt[i + 1]; k += 3) { const [p, q, r] = [0, 1, 2].map((o) => point(s.f_xy, k + o)); b.tri([...p, 0.07], [...q, 0.07], [...r, 0.07], [0, 0, 1], undefined, true); }
      }
      return b.mesh(material);
    },
  };
};
export default open;
