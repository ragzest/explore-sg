import * as THREE from 'three';
import { Builder, built, type Uv } from '../build';
import type { Open } from '../types';

/** Taxi stands: a blue sign with a taxi, on a post at the kerb. */
function face() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 160;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 160);
  x.fillStyle = '#1457a8'; x.fillRect(4, 0, 124, 156);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 42px "Bricolage Grotesque Variable", Arial, sans-serif'; x.fillText('TAXI', 66, 128, 112);
  // A car from the front, with a lamp on its roof
  x.beginPath(); x.roundRect(55, 14, 22, 9, 2); x.fill();
  x.beginPath(); x.moveTo(42, 50); x.lineTo(50, 28); x.lineTo(82, 28); x.lineTo(90, 50); x.closePath(); x.fill();
  x.beginPath(); x.roundRect(30, 48, 72, 34, 7); x.fill(); x.fillRect(35, 78, 14, 16); x.fillRect(83, 78, 14, 16);
  x.fillStyle = '#1457a8'; x.beginPath(); x.moveTo(49, 48); x.lineTo(54, 33); x.lineTo(78, 33); x.lineTo(83, 48); x.closePath(); x.fill();
  for (const u of [41, 91]) { x.beginPath(); x.arc(u, 62, 6, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const SIGN: Uv = [5 / 128, 6 / 160, 127 / 128, 158 / 160];

const open: Open = async () => {
  await document.fonts?.load('800 42px "Bricolage Grotesque Variable"').catch(() => []);
  const material = built(face());
  return {
    rings: [300],
    block(spots) {
      const b = new Builder(spots[0].x, spots[0].y);
      for (const s of spots) {
        b.at(s.x, s.y).paint('#8b9296'); b.box(s.x, s.y, s.heading, 0.08, 0.08, -0.3, 3.05);
        b.box(s.x, s.y, s.heading, 0.74, 0.05, 2.14, 3.06, true);
        b.paint('#ffffff', 0.5); for (const o of [0, Math.PI]) b.panel(s.x, s.y, s.heading + o, 0.045, 0.7, 2.16, 3.04, SIGN);
      }
      return b.mesh(material);
    },
  };
};
export default open;
