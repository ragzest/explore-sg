import { Builder, type Uv } from '../build';
import { litterBin } from '../furniture/bins';
import { hydrant } from '../furniture/hydrant';
import { at, round } from '../furniture/round';
import { BOARD_BLUE, CELL, LETTERS, sheet } from '../sheet';
import type { Open, Spot } from '../types';

/** Everyday things between HDB blocks. The kinds are listed in pipeline/city/everyday.py, in this order. */
const [BENCH, SEAT, TABLE, BIN, BOARD, HOOP, BOLLARD, HYDRANT, COVER, DRAIN, PLANTER, CABINET] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const UNIT = 1 / 40;
const hash = (x: number, y: number, k = 0) => { const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };
/** The same for a whole precinct, because each was fitted out at one time. */
const precinct = (s: Spot, k = 0) => hash(Math.floor(s.x / 260), Math.floor(s.y / 260), k);
const TILES = ['#b39289', '#b3aea4', '#a3a8a8', '#a99a86', '#98a49b'];
const part = (b: Builder, s: Spot, r: number, f: number, w: number, d: number, z0: number, z1: number, under = false) => { const [x, y] = at(s, r, f); b.box(x, y, s.heading, w, d, z0, z1, under); };

/** A level slab of washed pebbles that a seat stands on, in squares of about 80 cm. */
function pad(b: Builder, s: Spot, w: number, d: number) {
  const m = Math.round(w / 0.8), n = Math.round(d / 0.8) || 1, q = (i: number, j: number): [number, number, number] => [...at(s, (i / m - 0.5) * w, (j / n - 0.5) * d), 0.05];
  b.paint('#c9c4ba'); b.post(s.x, s.y, s.heading, w, d, 0.045);
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { b.paint((i + j) % 2 ? '#f4efe6' : '#dcd3c4'); b.quad(q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1), [0, 0, 1], CELL.pebbles); }
}
/** A slab clad in glazed tiles: plain sides, tiled top. */
function tiled(b: Builder, s: Spot, r: number, f: number, w: number, d: number, z0: number, z1: number, near: boolean) {
  part(b, s, r, f, w, d, z0, z1, true);
  if (!near) return;
  const n = Math.max(1, Math.round(w / d)), q = (i: number, j: number): [number, number, number] => [...at(s, r + (i - 0.5) * w, f + (j - 0.5) * d), z1 + 0.004];
  for (let k = 0; k < n; k++) b.quad(q(k / n, 0), q((k + 1) / n, 0), q((k + 1) / n, 1), q(k / n, 1), [0, 0, 1], CELL.glazed);
}
/** One line of text on a board, centred. Figures and letters come from cells of their own, small letters are set smaller. */
function line(b: Builder, s: Spot, text: string, z: number, wide: number, high: number, most: number) {
  const small = (c: string) => /[a-z]/.test(c), size = [...text].map((c) => (c === ' ' ? 0.4 : small(c) ? 0.7 : 1)), sum = size.reduce((a, v) => a + v, 0), w = Math.min(wide, most / sum);
  let u = -sum / 2;
  [...text].forEach((c, i) => {
    const uv: Uv | undefined = /\d/.test(c) ? CELL.figure(+c) : c === ' ' ? undefined : CELL.letter(LETTERS.indexOf(c.toUpperCase()));
    // Seen from the front, the heading's right hand is on the left
    if (uv) { const [x, y] = at(s, -(u + size[i] / 2) * w, 0); b.panel(x, y, s.heading, 0.034, size[i] * w, z, z + high * (small(c) ? 0.7 : 1), uv); }
    u += size[i];
  });
}

type Draw = (b: Builder, s: Spot, near: boolean, board: string[], half: [number, number]) => void;
const DRAW: Draw[] = [];
DRAW[BENCH] = (b, s, near) => {
  if (near) pad(b, s, 1.9, 0.8);
  if (precinct(s) < 0.6) {
    b.paint(TILES[Math.floor(precinct(s, 1) * TILES.length)]);
    tiled(b, s, 0, 0, 1.6, 0.42, 0.36, 0.45, near);
    for (const r of [-0.66, 0.66]) part(b, s, r, 0, 0.2, 0.36, 0.04, 0.36);
  } else {
    // Timber slats on steel, with a back
    b.paint('#8b6642');
    if (near) for (const f of [-0.15, 0, 0.15]) part(b, s, 0, f, 1.6, 0.125, 0.41, 0.45, true); else part(b, s, 0, 0, 1.6, 0.42, 0.41, 0.45, true);
    for (const z of near ? [0.58, 0.74] : [0.62]) part(b, s, 0, -0.25, 1.6, 0.04, z, z + 0.12, true);
    b.paint('#53595c');
    for (const r of [-0.62, 0.62]) { part(b, s, r, 0, 0.06, 0.4, 0.04, 0.41); part(b, s, r, -0.22, 0.06, 0.05, 0.41, 0.88); }
  }
};
DRAW[SEAT] = (b, s, near) => {
  if (near) pad(b, s, 1.9, 1.9);
  b.paint(TILES[Math.floor(precinct(s, 1) * TILES.length)]);
  tiled(b, s, 0, -0.38, 1.4, 0.62, 0.68, 0.76, near); for (const r of [-0.55, 0.55]) part(b, s, r, -0.38, 0.2, 0.5, 0.04, 0.68);
  tiled(b, s, 0, 0.45, 1.4, 0.36, 0.38, 0.45, near); for (const r of [-0.6, 0.6]) part(b, s, r, 0.45, 0.18, 0.32, 0.04, 0.38);
};
DRAW[TABLE] = (b, s, near) => {
  if (near) pad(b, s, 2.4, 2.4);
  const n = near ? 16 : 8, tint = TILES[Math.floor(precinct(s, 1) * TILES.length)], [x, y] = [s.x, s.y];
  b.paint('#b7b2a7'); round(b, x, y, near ? [[0.24, 0.04], [0.15, 0.2], [0.15, 0.68]] : [[0.18, 0.04], [0.16, 0.68]], near ? 10 : 6, s.heading);
  b.paint('#c6c0b3'); round(b, x, y, [[0.46, 0.67], [0.5, 0.69], [0.5, 0.755], [0.49, 0.765]], n, s.heading);
  if (near) { // a chessboard set into the top
    const q = (i: number, j: number): [number, number, number] => [...at(s, i, j), 0.769];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { b.paint((i + j) % 2 ? '#e9e4d8' : '#6d4a40'); const u = -0.27 + i * 0.09, v = -0.27 + j * 0.09; b.quad(q(u, v), q(u + 0.09, v), q(u + 0.09, v + 0.09), q(u, v + 0.09), [0, 0, 1]); }
  }
  b.paint(tint);
  for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2, [u, v] = at(s, Math.sin(a) * 0.88, Math.cos(a) * 0.88); round(b, u, v, near ? [[0.15, 0.04], [0.13, 0.2], [0.17, 0.4], [0.17, 0.45]] : [[0.15, 0.04], [0.17, 0.45]], near ? 12 : 6, s.heading); }
};
DRAW[BIN] = litterBin;
DRAW[BOARD] = (b, s, near, rows) => {
  const high = 0.5 + (rows.length - 1) * 0.34, z = 0.55, top = z + high;
  b.paint('#9aa1a4'); for (const r of [-0.62, 0.62]) part(b, s, r, 0, 0.07, 0.07, 0, top + 0.03);
  b.paint(BOARD_BLUE); part(b, s, 0, 0, 1.17, 0.05, z, top, true);
  if (!near) return;
  b.paint('#ffffff', 0.25);
  line(b, s, rows[0].toUpperCase(), top - 0.19, 0.085, 0.13, 1.06);
  rows.slice(1).forEach((t, i) => line(b, s, t, top - 0.53 - i * 0.34, 0.15, 0.27, 1.06));
};
DRAW[HOOP] = (b, s, near) => {
  b.paint('#a3aaad');
  for (const r of [-0.57, 0.57]) part(b, s, r, 0, 0.055, 0.055, 0, 0.95);
  part(b, s, 0, 0, 1.195, 0.055, 0.92, 0.975, true); part(b, s, 0, 0, 1.14, 0.035, 0.5, 0.535, true);
  if (near) { b.paint('#8a9194'); for (const r of [-0.57, 0.57]) part(b, s, r, 0, 0.14, 0.14, 0, 0.02); }
};
DRAW[BOLLARD] = (b, s, near) => {
  b.paint('#e3a81f'); round(b, s.x, s.y, near ? [[0.085, 0], [0.085, 0.06], [0.07, 0.08], [0.07, 0.86], [0.055, 0.9]] : [[0.075, 0], [0.07, 0.9]], near ? 10 : 5);
  if (near) { b.paint('#f4f1e6', 0.3); round(b, s.x, s.y, [[0.072, 0.68], [0.073, 0.69], [0.073, 0.76], [0.072, 0.77]], 10); }
};
DRAW[HYDRANT] = hydrant;
DRAW[COVER] = (b, s, near) => {
  if (!near) return;
  const q = (i: number, j: number): [number, number, number] => [...at(s, i, j), 0.042];
  b.paint('#b5b1a6'); b.post(s.x, s.y, s.heading, 1.25, 0.72, 0.036);
  b.paint('#ffffff'); for (const r of hash(s.x, s.y) < 0.5 ? [0] : [-0.29, 0.29]) b.quad(q(r - 0.27, -0.27), q(r + 0.27, -0.27), q(r + 0.27, 0.27), q(r - 0.27, 0.27), [0, 0, 1], CELL.cover);
};
/** A narrow drain beside the path. Every corner lies on its own ground, so that it follows a slope. */
DRAW[DRAIN] = (b, s, near, _, [dx, dy]) => {
  if (!near) return;
  const l = Math.hypot(dx, dy) || 1, n = [-dy / l * 0.17, dx / l * 0.17], many = Math.max(1, Math.round(l)), [u0, v0, u1, v1] = CELL.grating;
  const q = (t: number, o: number): [number, number, number] => [s.x + dx * t + n[0] * o, s.y + dy * t + n[1] * o, 0.035];
  b.paint('#ffffff');
  for (let k = 0; k < many; k++) {
    const a = (k / many) * 2 - 1, z = ((k + 1) / many) * 2 - 1;
    b.tri(q(a, -1), q(a, 1), q(z, 1), [0, 0, 1], [[u0, v0], [u1, v0], [u1, v1]], true); b.tri(q(a, -1), q(z, 1), q(z, -1), [0, 0, 1], [[u0, v0], [u1, v1], [u0, v1]], true);
  }
};

DRAW[PLANTER] = (b, s, near) => {
  b.paint(TILES[Math.floor(precinct(s, 1) * TILES.length)]);
  part(b, s, 0, 0, 1.7, 0.7, 0, 0.42);
  const h = hash(s.x, s.y), high = 0.72 + precinct(s, 3) * 0.3 + h * 0.08, bloom = precinct(s, 2) < 0.45, [l, o, r, t] = bloom ? CELL.blooms : CELL.leaves;
  if (near) {
    b.paint('#8f8a7f'); part(b, s, 0, 0, 1.76, 0.76, 0.42, 0.47); b.paint(TILES[Math.floor(precinct(s, 1) * TILES.length)]);
    for (const o of [0, Math.PI]) for (let k = 0; k < 4; k++) { const [x, y] = at(s, (k - 1.5) * 0.425, 0); b.panel(x, y, s.heading + o, 0.354, 0.425, 0, 0.42, CELL.glazed); }
  }
  // A clipped shrub: its sides lean in, and the top is rounded a little
  const at3 = (i: number, j: number, w: number, d: number, z: number): [number, number, number] => [...at(s, (i * w) / 2, (j * d) / 2), z];
  const cut = (w: number): Uv => { const u = l + (r - l) * h * 0.4; return [u, o, u + ((r - l) * w) / 3.2, t]; };
  const c = Math.cos(s.heading), n = Math.sin(s.heading);
  b.paint('#ffffff');
  for (const [i, j, k, m, w, x, y] of [[1, 1, -1, 1, 1.6, n, c], [-1, -1, 1, -1, 1.6, -n, -c], [1, -1, 1, 1, 0.6, c, -n], [-1, 1, -1, -1, 0.6, -c, n]] as const) {
    b.quad(at3(i, j, 1.52, 0.52, 0.44), at3(k, m, 1.52, 0.52, 0.44), at3(k, m, 1.7, 0.7, high - 0.1), at3(i, j, 1.7, 0.7, high - 0.1), [x, y, 0], cut(w));
    b.quad(at3(i, j, 1.7, 0.7, high - 0.1), at3(k, m, 1.7, 0.7, high - 0.1), at3(k, m, 1.3, 0.36, high), at3(i, j, 1.3, 0.36, high), [x * 0.6, y * 0.6, 0.8], cut(w));
  }
  b.quad(at3(-1, -1, 1.3, 0.36, high), at3(1, -1, 1.3, 0.36, high), at3(1, 1, 1.3, 0.36, high), at3(-1, 1, 1.3, 0.36, high), [0, 0, 1], cut(1.3));
};
/** Grey steel cabinets on a dark plinth, a tall and a low one, as in a photo of Woodlands Avenue 7. */
DRAW[CABINET] = (b, s, near) => {
  const two = hash(s.x, s.y) < 0.6, boxes = two ? [[-0.36, 0.86, 1.32], [0.44, 0.62, 1.02]] : [[0, 0.9, 1.3]];
  b.paint('#34383a'); part(b, s, 0, 0, two ? 1.6 : 1, 0.5, 0, 0.18);
  for (const [r, w, z] of boxes) {
    b.paint('#a4aaad'); part(b, s, r, 0, w, 0.4, 0.18, z);
    if (!near) continue;
    b.paint('#8f9699'); part(b, s, r, 0, w + 0.05, 0.45, z, z + 0.03, true); part(b, s, r, 0.202, 0.015, 0.01, 0.22, z - 0.04);
    b.paint('#3a3f41'); part(b, s, r + 0.07, 0.21, 0.03, 0.02, z * 0.6, z * 0.6 + 0.12); for (let k = 0; k < 4; k++) part(b, s, r - w * 0.24, 0.202, w * 0.3, 0.008, 0.28 + k * 0.045, 0.295 + k * 0.045);
  }
};

const open: Open = async (city) => {
  const [material, texts] = await Promise.all([sheet(), city.load('boards.bin')]);
  const boards = new TextDecoder().decode(texts.text as Uint8Array).split('\n').map((t) => t.split('|'));
  return {
    rings: [85, 260],
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y);
      for (const s of spots) { b.at(s.x, s.y); DRAW[s.kind](b, s, lod === 0, s.kind === BOARD ? boards[tile.p_a[s.i]] ?? ['', ''] : [], [tile.p_a[s.i] * UNIT, tile.p_b[s.i] * UNIT]); }
      return b.size ? b.mesh(material) : null;
    },
  };
};
export default open;
