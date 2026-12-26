import { Builder, type Uv } from '../build';
import { CELL, PLAIN as NONE, sheet } from '../sheet';
import type { Open, Spot } from '../types';
import { litterBin } from './bins';
import { hydrant } from './hydrant';
import { rack } from './rack';

/** Street furniture. The kinds are listed in pipeline/city/furniture.py, in this order. */
type Draw = (b: Builder, s: Spot, near: boolean, n: number, roof: boolean) => void;
const hash = (x: number, y: number) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };

/** A box placed relative to the item: `r` metres to the right of the way it faces, `f` metres forward. */
const part = (b: Builder, s: Spot, r: number, f: number, w: number, d: number, z0: number, z1: number, under = false) =>
  b.box(s.x + Math.cos(s.heading) * r + Math.sin(s.heading) * f, s.y - Math.sin(s.heading) * r + Math.cos(s.heading) * f, s.heading, w, d, z0, z1, under);

const board = (wide: number, colour: string, picture: Uv): Draw => (b, s, near) => {
  b.paint(colour);
  for (const r of [-1, 1]) part(b, s, r * (wide / 2 - 0.05), 0, 0.09, 0.09, 0, 2);
  part(b, s, 0, 0, wide, 0.12, 0.85, 1.95, true);
  if (!near) return;
  b.paint('#ffffff', 0.15); for (const o of [0, Math.PI]) b.panel(s.x, s.y, s.heading + o, 0.07, wide - 0.2, 0.93, 1.87, picture);
  b.paint(colour); part(b, s, 0, 0, wide + 0.3, 0.5, 2, 2.06, true);
};

const DRAW: Draw[] = [
  /* bench */ (b, s, near) => {
    b.paint('#8a6a48');
    if (near) for (const f of [-0.16, 0, 0.16]) part(b, s, 0, f, 1.7, 0.13, 0.42, 0.46, true); else part(b, s, 0, 0, 1.7, 0.45, 0.41, 0.46, true);
    if (near) for (const z of [0.58, 0.74]) part(b, s, 0, -0.27, 1.7, 0.04, z, z + 0.11, true);
    b.paint('#4b5357');
    for (const r of [-0.65, 0.65]) { if (!near) { part(b, s, r, 0, 0.07, 0.42, 0, 0.41); continue; } for (const f of [-0.18, 0.18]) { part(b, s, r, f, 0.06, 0.06, 0, 0.42); part(b, s, r, f, 0.12, 0.14, 0, 0.03); } part(b, s, r, 0, 0.06, 0.42, 0.36, 0.42, true); part(b, s, r, -0.24, 0.06, 0.05, 0.41, 0.88); part(b, s, r, 0.2, 0.05, 0.05, 0.46, 0.66); part(b, s, r, -0.02, 0.06, 0.48, 0.66, 0.7, true); }
  },
  /* litter bin */ litterBin,
  /* post box: a white steel cabinet with a slot for Singapore and one for other countries, as in photos of 2024 and 2025 */ (b, s, near) => {
    b.paint('#a9a79f'); part(b, s, 0, 0, 0.86, 0.62, 0, 0.06); b.paint('#eceeee'); part(b, s, 0, 0, 0.78, 0.54, 0.06, 1.45);
    if (!near) return;
    const front = (r: number, w: number, z0: number, z1: number, out: number, uv: Uv = NONE) => b.panel(s.x + Math.cos(s.heading) * r, s.y - Math.sin(s.heading) * r, s.heading, out, w, z0, z1, uv);
    b.paint('#ffffff'); front(0, 0.78, 0.06, 0.36, 0.273, CELL.letters);
    b.paint('#c3c7c8'); for (const z of [0.36, 1.415]) front(0, 0.72, z, z + 0.008, 0.274); for (const r of [-0.36, 0.36]) front(r, 0.008, 0.36, 1.42, 0.274);
    for (const r of [-0.19, 0.19]) { b.paint('#b7bcbd'); part(b, s, r, 0.275, 0.27, 0.02, 1.2, 1.26, true); b.paint('#15191b'); front(r, 0.24, 1.215, 1.24, 0.287); b.paint('#d9d6c8'); front(r, 0.2, 1.3, 1.335, 0.275); }
    b.paint('#27408b'); front(0.14, 0.32, 1.08, 1.11, 0.275); b.paint('#fbfbf8'); front(0.14, 0.32, 0.92, 1.08, 0.275); b.paint('#8b9194'); for (let k = 0; k < 4; k++) front(0.14, 0.24, 0.95 + k * 0.03, 0.958 + k * 0.03, 0.276);
    b.paint('#d2232a'); front(-0.12, 0.16, 0.76, 0.8, 0.275); b.paint('#27408b'); front(0, 0.3, 0.6, 0.625, 0.275); front(0, 0.22, 0.56, 0.575, 0.275);
    b.paint('#8e9597'); for (const z of [0.5, 1.3]) part(b, s, -0.385, 0.25, 0.03, 0.05, z, z + 0.08); part(b, s, 0.3, 0.275, 0.03, 0.02, 0.86, 0.9);
  },
  /* drinking fountain */ (b, s) => { b.paint('#b4babb'); part(b, s, 0, 0, 0.32, 0.32, 0, 0.86); part(b, s, 0, 0.05, 0.44, 0.44, 0.86, 0.94, true); },
  /* fire hydrant */ hydrant,
  /* bollard */ (b, s, near) => { b.paint('#5b6468'); part(b, s, 0, 0, 0.13, 0.13, 0, 0.9); if (near) { b.paint('#f0c63a', 0.2); part(b, s, 0, 0, 0.14, 0.14, 0.72, 0.8); } },
  /* notice board */ board(1.3, '#4d5a4a', CELL.notices),
  /* map board */ board(1.7, '#54483a', CELL.map),
  /* guidepost */ (b, s) => { b.paint('#54483a'); part(b, s, 0, 0, 0.1, 0.1, 0, 2.4); part(b, s, 0.42, 0, 0.8, 0.05, 2, 2.2, true); part(b, s, -0.42, 0, 0.8, 0.05, 1.75, 1.95, true); },
  /* bicycle rack */ rack,
  /* recycling bin */ (b, s, near) => {
    b.paint('#1d63b0'); part(b, s, 0, 0, 1.25, 0.75, 0.14, 1.12); b.paint('#174f8e'); part(b, s, 0, 0, 1.32, 0.84, 1.12, 1.26, true);
    if (!near) return;
    b.paint('#22272a'); for (const r of [-0.5, 0.5]) for (const f of [-0.26, 0.26]) part(b, s, r, f, 0.1, 0.16, 0, 0.14);
    b.paint('#ffffff', 0.1); b.panel(s.x, s.y, s.heading, 0.385, 0.6, 0.38, 0.98, CELL.recycle);
    b.paint('#174f8e'); for (const r of [-0.45, 0.45]) part(b, s, r, 0.39, 0.06, 0.04, 0.2, 1.1); part(b, s, 0, 0.44, 0.9, 0.04, 1.16, 1.2, true); b.paint('#101416'); for (const r of [-0.3, 0.3]) part(b, s, r, 0.02, 0.3, 0.2, 1.26, 1.275);
  },
  /* vending machine */ (b, s) => {
    b.paint(hash(s.x, s.y) > 0.5 ? '#c3272b' : '#2a5fa3', 0.25); part(b, s, 0, 0, 1.05, 0.8, 0.06, 1.88); b.paint('#1d2225'); part(b, s, 0, 0, 0.98, 0.72, 0, 0.06);
    b.paint('#ffffff', 1.1); b.panel(s.x, s.y, s.heading, 0.41, 0.98, 0.12, 1.84, CELL.vending);
  },
];

const open: Open = async () => {
  const material = await sheet();
  return {
    rings: [110, 340],
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y);
      for (const s of spots) { b.at(s.x, s.y); DRAW[s.kind](b, s, lod === 0, tile.p_n[s.i], tile.p_roof[s.i] === 1); }
      return b.mesh(material);
    },
  };
};
export default open;
