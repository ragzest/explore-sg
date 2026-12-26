import { Builder, type Uv } from '../build';
import { litterBin } from '../furniture/bins';
import { hydrant } from '../furniture/hydrant';
import { rack } from '../furniture/rack';
import { at, round } from '../furniture/round';
import { BOARD_BLUE, CELL, LETTERS, PLAIN, sheet } from '../sheet';
import type { Open, Spot } from '../types';
import { PLANTER, planterOf } from './planter';

/** Everyday things between HDB blocks. The kinds are listed in pipeline/city/everyday.py, in this order. */
const [BENCH, SEAT, TABLE, BIN, BOARD, HOOP, BOLLARD, HYDRANT, COVER, DRAIN, , CABINET, SLAB, SORTED, FINGER, WHEELIE, SUMP, RACK, HUT, PIT] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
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
DRAW[BENCH] = (b, s, near, _, [timber]) => {
  if (near) pad(b, s, 1.9, 0.8);
  if (!timber && precinct(s) < 0.6) {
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
/** From the middle of a drain to the edges of its concrete channel: on the grass, and on the right where it reaches a little over the edge of the path. */
const RIM = 0.32, INNER = 0.47;
/** A narrow drain beside the path. Every corner lies on its own ground, so that it follows a slope. */
DRAW[DRAIN] = (b, s, near, _, [dx, dy]) => {
  if (!near) return;
  const l = Math.hypot(dx, dy) || 1, n = [-dy / l * RIM, dx / l * RIM], many = Math.max(1, Math.round(l)), [u0, v0, u1, v1] = CELL.grating;
  const q = (t: number, o: number): [number, number, number] => [s.x + dx * t + n[0] * o, s.y + dy * t + n[1] * o, 0.035];
  b.paint('#b3aea3'); b.quad(q(-1, -1), q(1, -1), q(1, -INNER / RIM), q(-1, -INNER / RIM), [0, 0, 1], undefined, true);
  b.paint('#ffffff');
  for (let k = 0; k < many; k++) {
    const a = (k / many) * 2 - 1, z = ((k + 1) / many) * 2 - 1;
    b.tri(q(a, -1), q(a, 1), q(z, 1), [0, 0, 1], [[u0, v0], [u1, v0], [u1, v1]], true); b.tri(q(a, -1), q(z, 1), q(z, -1), [0, 0, 1], [[u0, v0], [u1, v1], [u0, v1]], true);
  }
};
/** The covered pit where a run of the drain begins or ends. */
DRAW[SUMP] = (b, s, near) => {
  if (!near) return;
  const q = (i: number, j: number): [number, number, number] => [...at(s, i, j), 0.046];
  b.paint('#b3aea3'); b.post(...at(s, (INNER - RIM) / 2, 0), s.heading, RIM + INNER, 0.7, 0.04);
  b.paint('#c9c6be'); b.quad(q(-0.24, -0.26), q(0.24, -0.26), q(0.24, 0.26), q(-0.24, 0.26), [0, 0, 1], CELL.cover);
};

DRAW[PLANTER] = (b, s, near) => {
  b.paint(TILES[Math.floor(precinct(s, 1) * TILES.length)]);
  part(b, s, 0, 0, 1.7, 0.7, 0, 0.42);
  const { own: h, high: top, bloom } = planterOf(s.x, s.y), [l, o, r, t] = bloom ? CELL.blooms : CELL.leaves;
  if (near) {
    b.paint('#8f8a7f'); part(b, s, 0, 0, 1.76, 0.76, 0.42, 0.47); b.paint(TILES[Math.floor(precinct(s, 1) * TILES.length)]);
    for (const o of [0, Math.PI]) for (let k = 0; k < 4; k++) { const [x, y] = at(s, (k - 1.5) * 0.425, 0); b.panel(x, y, s.heading + o, 0.354, 0.425, 0, 0.42, CELL.glazed); }
  }
  // A clipped shrub: its sides lean in, and the top is rounded a little. Nearby it is only the dark inside of the leaves that the part `planting` draws
  const high = near ? top - (bloom ? 0.16 : 0.07) : top, [wide, deep] = near ? [1.4, 0.4] : [1.7, 0.7];
  const at3 = (i: number, j: number, w: number, d: number, z: number): [number, number, number] => [...at(s, (i * w) / 2, (j * d) / 2), z];
  const cut = (w: number): Uv => { const u = l + (r - l) * h * 0.4; return [u, o, u + ((r - l) * w) / 3.2, t]; };
  const c = Math.cos(s.heading), n = Math.sin(s.heading);
  b.paint(near ? '#b9c4b0' : '#ffffff');
  for (const [i, j, k, m, w, x, y] of [[1, 1, -1, 1, 1.6, n, c], [-1, -1, 1, -1, 1.6, -n, -c], [1, -1, 1, 1, 0.6, c, -n], [-1, 1, -1, -1, 0.6, -c, n]] as const) {
    b.quad(at3(i, j, wide - 0.18, deep - 0.1, 0.44), at3(k, m, wide - 0.18, deep - 0.1, 0.44), at3(k, m, wide, deep, high - 0.1), at3(i, j, wide, deep, high - 0.1), [x, y, 0], cut(w));
    if (near) b.quad(at3(i, j, wide, deep, high - 0.1), at3(k, m, wide, deep, high - 0.1), at3(k, m, wide - 0.3, deep - 0.16, high), at3(i, j, wide - 0.3, deep - 0.16, high), [x * 0.6, y * 0.6, 0.8], cut(w));
  }
  const [w, d, z] = near ? [1.3, 0.36, high] : [wide, deep, high - 0.1];
  b.quad(at3(-1, -1, w, d, z), at3(1, -1, w, d, z), at3(1, 1, w, d, z), at3(-1, 1, w, d, z), [0, 0, 1], cut(1.3));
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
/** A long seat of polished granite, as on squares in town. */
DRAW[SLAB] = (b, s, near) => {
  b.paint(['#8d8b88', '#a39d95', '#74767a'][Math.floor(precinct(s, 5) * 3)]);
  part(b, s, 0, 0, 2.1, 0.5, 0.34, 0.45, true); for (const r of [-0.72, 0.72]) part(b, s, r, 0, 0.34, 0.42, 0, 0.34);
  if (!near) return;
  b.paint('#5b5d5f'); for (const r of [-0.35, 0.35]) part(b, s, r, 0, 0.012, 0.504, 0.335, 0.452); // joints
  b.paint('#b9bec0'); for (const r of [-0.7, 0, 0.7]) part(b, s, r, 0.24, 0.05, 0.03, 0.45, 0.47); // studs against skateboards
};
/** Bins on wheels: the body tapers down, the lid overhangs and slopes to the front. */
function wheelie(b: Builder, s: Spot, r: number, colour: string, lid: string, near: boolean, label?: Uv, hole = false) {
  const q = (i: number, j: number, w: number, d: number, z: number): [number, number, number] => [...at(s, r + (i * w) / 2, (j * d) / 2), z];
  const [fx, fy, c, n] = [Math.sin(s.heading), Math.cos(s.heading), Math.cos(s.heading), Math.sin(s.heading)];
  b.paint(colour);
  for (const [i, j, k, m, x, y] of [[1, 1, -1, 1, fx, fy], [-1, -1, 1, -1, -fx, -fy], [1, -1, 1, 1, c, -n], [-1, 1, -1, -1, -c, n]] as const)
    b.quad(q(i, j, 0.44, 0.46, 0.06), q(k, m, 0.44, 0.46, 0.06), q(k, m, 0.56, 0.6, 0.94), q(i, j, 0.56, 0.6, 0.94), [x, y, 0]);
  part(b, s, r, 0, 0.42, 0.44, 0.04, 0.9); // the core that riders run into
  b.paint(lid); part(b, s, r, 0, 0.6, 0.64, 0.94, 1.0, true);
  const roof = (i: number, j: number, z: number): [number, number, number] => q(i, j, 0.54, 0.56, z);
  b.quad(roof(1, 1, 1), roof(-1, 1, 1), roof(-1, -1, 1.07), roof(1, -1, 1.07), [fx * 0.12, fy * 0.12, 0.99]);
  if (!near) return;
  b.paint('#1b1e20'); part(b, s, r, -0.24, 0.5, 0.16, 0, 0.17); part(b, s, r, -0.36, 0.46, 0.05, 0.92, 0.97, true);
  const front = (w: number, z0: number, z1: number, uv: Uv) => { const o = (z: number) => 0.235 + ((z - 0.06) / 0.88) * 0.07; b.quad([...at(s, r + w / 2, o(z0)), z0], [...at(s, r - w / 2, o(z0)), z0], [...at(s, r - w / 2, o(z1)), z1], [...at(s, r + w / 2, o(z1)), z1], [fx, fy, 0], uv); };
  if (hole) { b.paint('#101214'); front(0.2, 0.74, 0.86, PLAIN); }
  if (label) { b.paint('#ffffff'); front(0.34, 0.36, 0.68, label); }
}
/** Yellow for cans, red for plastic, blue for paper, under a shared roof, as in a photo of Orchard Road. */
DRAW[SORTED] = (b, s, near) => {
  (['#dcae1b', '#c02f2b', '#2a62ad'] as const).forEach((c, i) => wheelie(b, s, (1 - i) * 0.64, c, c, near, near ? CELL.recycle : undefined, true));
  b.paint('#9db8a3'); for (const r of [-0.98, 0.98]) part(b, s, r, 0, 0.05, 0.7, 0, 1.2); b.paint('#eceae4'); part(b, s, 0, 0, 2.06, 0.8, 1.2, 1.28, true);
  if (near) { b.paint(BOARD_BLUE); part(b, s, 0, 0.402, 1.1, 0.006, 1.195, 1.285); b.paint('#ffffff', 0.2); line(b, { ...s, x: s.x + Math.sin(s.heading) * 0.376, y: s.y + Math.cos(s.heading) * 0.376 }, 'RECYCLING BINS', 1.202, 0.07, 0.076, 1); }
};
/** Arms that point to the station and to sights around, each with its real name. */
DRAW[FINGER] = (b, s, near, arms) => {
  b.paint('#6f777a'); round(b, s.x, s.y, near ? [[0.13, 0], [0.13, 0.03], [0.045, 0.04], [0.045, 2.95], [0.06, 2.96], [0.02, 3.04]] : [[0.06, 0], [0.05, 3]], near ? 10 : 5);
  arms.filter(Boolean).forEach((t, i) => {
    const [name, way] = t.split('@'), a = (Number(way) * Math.PI) / 180, long = name.length * 0.078 + 0.16, z = 2.66 - i * 0.24, x = s.x + Math.sin(a) * (0.05 + long / 2), y = s.y + Math.cos(a) * (0.05 + long / 2);
    b.paint(BOARD_BLUE); b.box(x, y, a, 0.045, long, z, z + 0.2, true);
    if (near) { b.paint('#ffffff', 0.25); for (const o of [Math.PI / 2, -Math.PI / 2]) line(b, { ...s, x, y, heading: a + o }, name, z + 0.03, 0.078, 0.14, long - 0.08); }
  });
};
DRAW[WHEELIE] = (b, s, near) => { wheelie(b, s, 0.36, '#2f86c9', '#3a94d6', near, CELL.recycle); wheelie(b, s, -0.36, '#1f5134', '#285f3e', near); };
DRAW[RACK] = (b, s, near) => rack(b, s, near, 5 + Math.floor(hash(s.x, s.y) * 3) * 2, false);

/** An open shelter in a park: a hipped roof on four posts, with seats along three sides. */
DRAW[HUT] = (b, s, near) => {
  const roof = ['#7a4a36', '#5b6a55', '#6b6156'][Math.floor(hash(s.x, s.y) * 3)], q = (i: number, j: number, r: number, z: number): [number, number, number] => [...at(s, i * r, j * r), z];
  b.paint('#c4bfb3'); b.post(s.x, s.y, s.heading, 4.8, 4.8, 0.08);
  b.paint('#ddd8cb'); for (const i of [-2.1, 2.1]) for (const j of [-2.1, 2.1]) b.post(...at(s, i, j), s.heading, 0.22, 0.22, 2.65);
  for (const [i, j, k, m] of [[1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1], [1, -1, 1, 1]] as const) {
    const [x, y] = at({ ...s, x: 0, y: 0 }, (i + k) / 2, (j + m) / 2);
    b.paint(roof); b.quad(q(i, j, 2.9, 2.6), q(k, m, 2.9, 2.6), q(k, m, 0.35, 3.75), q(i, j, 0.35, 3.75), [x * 0.41, y * 0.41, 0.91]);
    if (near) { b.paint('#e6e1d4'); b.quad(q(i, j, 2.9, 2.48), q(k, m, 2.9, 2.48), q(k, m, 2.9, 2.6), q(i, j, 2.9, 2.6), [x, y, 0]); }
  }
  part(b, s, 0, 0, 0.7, 0.7, 3.7, 3.85);
  b.paint('#a08a6c'); b.quad(q(-1, -1, 2.9, 2.48), q(1, -1, 2.9, 2.48), q(1, 1, 2.9, 2.48), q(-1, 1, 2.9, 2.48), [0, 0, -1]);
  b.paint('#8b6642'); for (const r of [-1.75, 1.75]) part(b, s, r, 0, 0.42, 3.4, 0.44, 0.5, true); part(b, s, 0, -1.75, 2.6, 0.42, 0.44, 0.5, true);
  if (near) { b.paint('#b9b4a8'); for (const r of [-1.75, 1.75]) for (const f of [-1.2, 1.2]) part(b, s, r, f, 0.34, 0.14, 0.08, 0.44); for (const r of [-0.9, 0.9]) part(b, s, r, -1.75, 0.14, 0.34, 0.08, 0.44); }
};
/** A barbecue pit: a brick hearth with a grill, and a table with two seats. */
DRAW[PIT] = (b, s, near) => {
  b.paint('#c0bbb0'); b.post(s.x, s.y, s.heading, 3.3, 2.5, 0.04);
  b.paint('#9a5b45'); part(b, s, -1, -0.6, 0.9, 0.16, 0.04, 0.95); for (const r of [-1.39, -0.61]) part(b, s, r, -0.3, 0.12, 0.5, 0.04, 0.72);
  b.paint('#33312f'); part(b, s, -1, -0.3, 0.66, 0.46, 0.5, 0.56, true); if (near) for (let k = 0; k < 6; k++) part(b, s, -1.25 + k * 0.1, -0.3, 0.02, 0.5, 0.7, 0.72, true);
  b.paint('#bdb7aa'); part(b, s, 0.75, 0, 1.3, 0.7, 0.66, 0.74, true); part(b, s, 0.75, 0, 0.3, 0.4, 0.04, 0.66); for (const f of [-0.8, 0.8]) { part(b, s, 0.75, f, 1.3, 0.32, 0.38, 0.45, true); part(b, s, 0.75, f, 0.3, 0.24, 0.04, 0.38); }
};

const open: Open = async (city) => {
  const [material, texts] = await Promise.all([sheet(), city.load('boards.bin')]);
  const boards = new TextDecoder().decode(texts.text as Uint8Array).split('\n').map((t) => t.split('|'));
  return {
    rings: [85, 260],
    block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y);
      for (const s of spots) { b.at(s.x, s.y); DRAW[s.kind](b, s, lod === 0, s.kind === BOARD || s.kind === FINGER ? boards[tile.p_a[s.i]] ?? ['', ''] : [], [tile.p_a[s.i] * UNIT, tile.p_b[s.i] * UNIT]); }
      return b.size ? b.mesh(material) : null;
    },
  };
};
export default open;
