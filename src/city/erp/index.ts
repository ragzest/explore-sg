import * as THREE from 'three';
import { Builder, built, type Uv } from '../build';
import type { Open } from '../types';

/** ERP gantries: a steel frame over the road, with a blue board and the readers above each lane. */
const HIGH = 6.1;
function lettering() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#1550a0'; x.fillRect(4, 0, 252, 124);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 100px "Bricolage Grotesque Variable", Arial, sans-serif'; x.fillText('ERP', 130, 66, 230);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const BOARD: Uv = [6 / 256, 6 / 128, 254 / 256, 126 / 128];

const open: Open = async () => {
  await document.fonts?.load('800 100px "Bricolage Grotesque Variable"').catch(() => []);
  const material = built(lettering());
  return {
    rings: [250, 900],
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y);
      for (const s of spots) {
        const wide = tile.p_wide[s.i] / 10 + 1.2, h = s.heading, f = [Math.sin(h), Math.cos(h)], r = [f[1], -f[0]], at = (u: number, v: number): [number, number] => [s.x + r[0] * u + f[0] * v, s.y + r[1] * u + f[1] * v];
        b.at(s.x, s.y).paint('#c3c9cc');
        for (const e of [-1, 1]) for (const v of [-0.45, 0.45]) b.box(...at((e * wide) / 2, v), h, 0.24, 0.2, -1.5, HIGH + 0.75);
        for (const v of [-0.45, 0.45]) { b.box(...at(0, v), h, wide, 0.14, HIGH, HIGH + 0.16, true); b.box(...at(0, v), h, wide, 0.14, HIGH + 0.62, HIGH + 0.76, true); }
        // The board, over the middle of the road
        b.paint('#8d959a'); b.box(...at(0, 0.5), h, 2.7, 0.12, HIGH + 0.5, HIGH + 1.95, true);
        b.paint('#ffffff', 0.55); b.panel(...at(0, 0.5), h, 0.07, 2.6, HIGH + 0.55, HIGH + 1.9, BOARD);
        if (lod) continue;
        for (let u = -wide / 2; u <= wide / 2 + 0.01; u += wide / Math.max(2, Math.round(wide / 1.6))) { b.paint('#b4bbbf'); b.box(...at(u, 0.45), h, 0.07, 0.07, HIGH + 0.16, HIGH + 0.62); b.box(...at(u, 0), h, 0.07, 0.9, HIGH + 0.05, HIGH + 0.12, true); }
        const lanes = Math.max(1, Math.round((wide - 1.5) / 3.3));
        for (let i = 0; i < lanes; i++) { const u = ((i + 0.5) / lanes - 0.5) * (wide - 1.2); b.paint('#eef0ef'); b.box(...at(u, 0.2), h, 0.42, 0.5, HIGH - 0.34, HIGH, true); b.box(...at(u + 0.8, -0.3), h, 0.2, 0.42, HIGH - 0.26, HIGH, true); }
      }
      return b.mesh(material);
    },
  };
};
export default open;
