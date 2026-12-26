import * as THREE from 'three';

/** The sheet of letters from pipeline/city/shopnames.py: cells of 48 pixels, 42 to a row, on a page of 2,048. */
const CELL = 48, COLS = 42, PAGE = 2048, BASE = 35.5, CAP = 24.8, UP = 28, DOWN = 9;
export const LETTERS = 28, SECOND = 10;
/** A corner of the sheet that is all ink, for plain colours. */
const SOLID = [0.9985, 0.0015];

export interface Sign {
  x: number; y: number; heading: number;
  /** Width of the bay, and the height of the ground floor and of the shop's floor above the pavement. */
  wide: number; high: number; floor: number;
  /** Trade in the order of pipeline/shopart.py, a number from 0 to 1 of the shop's own, and what the bay is part of: 2 is a shophouse, 3 a mall or office. */
  slot: number; own: number; kind: number;
  /** Numbers of the letters of the name, and of its second line in Chinese. */
  name: number[]; second: number[];
}
export interface Sheet { wide: ArrayLike<number>; latin: number }

// Board, letters. No sign copies the colours or the lettering of a real firm: they go by the trade and by chance
const LOUD = [['#b5211d', '#ffffff'], ['#b5211d', '#f6d13a'], ['#1d4a96', '#ffffff'], ['#17683c', '#ffffff'], ['#f3efe3', '#b5211d'], ['#f0c12c', '#a31c18'], ['#d9691c', '#ffffff'], ['#f3efe3', '#1d4a96'], ['#6f1d22', '#f3d98a'], ['#127278', '#ffffff'], ['#f3efe3', '#17683c'], ['#1d1c1a', '#f0c12c']];
const CALM = [['#1d1c1a', '#f3efe3'], ['#26322c', '#efe6d0'], ['#6b4a30', '#f6ecd6'], ['#e9e2d2', '#2c2620'], ['#24303d', '#f3efe3'], ['#f3f1ea', '#1d1c1a'], ['#7a2e26', '#f3e7cf'], ['#3f4a3a', '#efe9da'], ['#9a7a52', '#1f1914'], ['#c9d3cb', '#26322c']];
const CLEAN = [['#f4f5f2', '#1d4a96'], ['#f4f5f2', '#127278'], ['#f4f5f2', '#17683c'], ['#1d5f8a', '#ffffff'], ['#127278', '#ffffff'], ['#f4f5f2', '#a3282c'], ['#2f7d5b', '#ffffff']];
const EATS = [0, 8, 17, 18, 22, 24], HEALTH = [3, 10, 11, 16, 35], QUIET = [4, 7, 13, 19, 27, 29, 32, 33, 34, 36, 37, 38, 41, 44, 45, 47];

/** Colours, typeface and make of a sign. Lit is 1 for a light box, below that only the letters shine at night. */
export function look(s: Sign) {
  const r = (k: number) => (s.own * 97.13 * k + (s.name[0] ?? s.second[0]) * 0.137 * k + s.name.length * 0.071) % 1;
  const calm = s.kind === 3 ? 0.7 : s.kind === 2 ? 0.6 : 0.2, list = HEALTH.includes(s.slot) ? CLEAN : r(3) < calm + (QUIET.includes(s.slot) ? 0.3 : EATS.includes(s.slot) ? -0.1 : 0) ? CALM : LOUD;
  const [back, ink] = list[Math.floor(r(5) * list.length)];
  return { back, ink, face: list === CALM ? [0, 1, 2, 1, 0][Math.floor(r(7) * 5)] : [0, 0, 2, 0, 1][Math.floor(r(7) * 5)], lit: list === CALM ? 0.25 : r(11) < 0.7 ? 1 : 0.25, deep: 0.09 + 0.09 * r(13), rim: list !== CALM && r(17) < 0.4 };
}

/** A colour in four bytes. The root keeps dark tones apart, and the shader squares it again. */
const code = (c: THREE.Color) => [Math.sqrt(c.r) * 255, Math.sqrt(c.g) * 255, Math.sqrt(c.b) * 255, 255];

/** One line of letters: how wide it is in pixels of the sheet, and the cell of each letter, -1 for a space. */
function line(text: number[], face: number, sheet: Sheet) {
  const cells = text.map((c) => (c <= sheet.latin ? face * sheet.latin + c - 1 : c === sheet.latin + 1 ? -1 : 3 * sheet.latin + c - sheet.latin - 2));
  const wide = cells.map((n) => (n < 0 ? 10 : sheet.wide[n]));
  return { cells, wide, long: wide.reduce((a, b) => a + b, 0), han: cells.some((n) => n >= 3 * sheet.latin) };
}
type Line = ReturnType<typeof line>;
interface Row { line: Line; /** middle, foot of the letters and height of a capital, in metres on the board */ x: number; y: number; cap: number }

/** Where the lines stand on a board of w by h metres. A long name is broken in two if that makes it larger. */
export function rows(s: Sign, face: number, sheet: Sheet, w: number, h: number): Row[] {
  const fit = (l: Line, room: number, most: number) => Math.min(most, (room / l.long) * CAP), full = w - 0.3;
  const name = s.name.length ? line(s.name, face, sheet) : null, second = s.second.length ? line(s.second, 0, sheet) : null;
  const mid = (c: number, cap: number) => c - cap / 2;
  if (!name) { const cap = fit(second!, full, h * 0.5); return [{ line: second!, x: 0, y: mid(h / 2, cap), cap }]; }
  if (second) {
    if (s.own < 0.5 && s.name.length < 20) { // Chinese on the left, beside the name
      const a = fit(second, full * 0.4, h * 0.5), la = (second.long * a) / CAP, b = fit(name, full - la - 0.2, h * 0.4), lb = (name.long * b) / CAP, all = la + 0.2 + lb;
      return [{ line: second, x: (la - all) / 2, y: mid(h / 2, a), cap: a }, { line: name, x: (all - lb) / 2, y: mid(h / 2, b), cap: b }];
    }
    const a = fit(second, full, h * 0.3), b = fit(name, full, h * 0.2);
    return [{ line: second, x: 0, y: h * 0.5, cap: a }, { line: name, x: 0, y: h * 0.17, cap: b }];
  }
  const one = fit(name, full, h * 0.46), gaps = s.name.flatMap((c, i) => (c === sheet.latin + 1 ? [i] : []));
  if (one < h * 0.26 && gaps.length) {
    const cut = gaps.reduce((a, b) => (Math.abs(b - s.name.length / 2) < Math.abs(a - s.name.length / 2) ? b : a));
    const a = line(s.name.slice(0, cut), face, sheet), b = line(s.name.slice(cut + 1), face, sheet), cap = Math.min(fit(a, full, h * 0.27), fit(b, full, h * 0.27));
    if (cap > one) return [{ line: a, x: 0, y: h * 0.55, cap }, { line: b, x: 0, y: h * 0.15, cap }];
  }
  return [{ line: name, x: 0, y: mid(h / 2, one), cap: one }];
}

/** Collects the boards of a block into one mesh. */
export class Boards {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private b: number[] = []; private u: number[] = []; private a: number[] = []; private g: number[] = [];
  constructor(private cx: number, private cy: number) {}
  get size() { return this.p.length / 9; }

  /** Draws a sign over a shop. From afar only the board, with a bar in place of the letters. */
  add(s: Sign, sheet: Sheet, near: boolean) {
    const { back, ink, face, lit, deep, rim } = look(s), h = s.kind === 2 ? 0.62 : 0.95, w = s.wide - 0.36, z = s.floor + s.high - (s.kind === 2 ? 0.73 : 1.06);
    const f = [Math.sin(s.heading), Math.cos(s.heading)], t = [-f[1], f[0]], B = new THREE.Color(back), I = new THREE.Color(ink), D = B.clone().multiplyScalar(0.55);
    const rect = (x0: number, y0: number, x1: number, y1: number, front: THREE.Color, behind: THREE.Color, uv?: number[], o0 = deep, o1 = deep, n: number[] = [f[0], f[1], 0]) => {
      const q = [[x0, y0, o0], [x1, y0, o0], [x1, y1, o1], [x0, y0, o0], [x1, y1, o1], [x0, y1, o1]], U = uv ?? [SOLID[0], SOLID[1], SOLID[0], SOLID[1]], V = [[0, 1], [2, 1], [2, 3], [0, 1], [2, 3], [0, 3]];
      q.forEach(([x, y, o], i) => {
        this.p.push(s.x + t[0] * x + f[0] * o - this.cx, z + y, this.cy - (s.y + t[1] * x + f[1] * o)); this.n.push(n[0] * 127, n[2] * 127, -n[1] * 127, 0);
        for (const [to, c] of [[this.c, front], [this.b, behind]] as const) to.push(...code(c));
        this.u.push(U[V[i][0]] * 65535, U[V[i][1]] * 65535); this.a.push(s.x - this.cx, this.cy - s.y); this.g.push(lit * 255);
      });
    };
    const plain = (x0: number, y0: number, x1: number, y1: number, c = B) => { if (x1 - x0 > 0.002 && y1 - y0 > 0.002) rect(x0, y0, x1, y1, c, c); };
    // Top, underside and ends
    const l = -w / 2, r = w / 2, side = (x: number, d: number) => {
      const q = d < 0 ? [[x, 0, 0], [x, 0, deep], [x, h, deep], [x, 0, 0], [x, h, deep], [x, h, 0]] : [[x, 0, deep], [x, 0, 0], [x, h, 0], [x, 0, deep], [x, h, 0], [x, h, deep]];
      for (const [a, y, o] of q) {
        this.p.push(s.x + t[0] * a + f[0] * o - this.cx, z + y, this.cy - (s.y + t[1] * a + f[1] * o)); this.n.push(t[0] * d * 127, 0, -t[1] * d * 127, 0);
        for (const to of [this.c, this.b]) to.push(...code(D));
        this.u.push(SOLID[0] * 65535, SOLID[1] * 65535); this.a.push(s.x - this.cx, this.cy - s.y); this.g.push(0);
      }
    };
    side(l, -1); side(r, 1);
    rect(l, h, r, h, D, D, undefined, deep, 0, [0, 0, 1]); rect(l, 0, r, 0, D, D, undefined, 0, deep, [0, 0, -1]);
    const list = rows(s, face, sheet, w - (rim ? 0.1 : 0), h);
    if (!near) {
      const row = list[0], half = Math.min(w / 2 - 0.1, (row.line.long * row.cap) / CAP / 2), M = B.clone().lerp(I, 0.45);
      const y0 = row.y, y1 = row.y + row.cap;
      plain(l, 0, r, y0); plain(l, y1, r, h); plain(l, y0, row.x - half, y1); plain(row.x + half, y0, r, y1); plain(row.x - half, y0, row.x + half, y1, M);
      return;
    }
    // The face of the board is laid out like tiles around the letters, so that nothing lies on top of anything else
    let x0 = l, y0 = 0, x1 = r, y1 = h;
    if (rim) { const e = 0.045; plain(l, 0, r, e, I); plain(l, h - e, r, h, I); plain(l, e, l + e, h - e, I); plain(r - e, e, r, h - e, I); x0 += e; x1 -= e; y0 += e; y1 -= e; }
    const beside = list.length === 2 && list[0].x !== list[1].x, boxes = list.map((q) => {
      const k = q.cap / CAP, half = (q.line.long * k) / 2;
      return { q, k, l: q.x - half, r: q.x + half, lo: Math.max(y0, q.y - (q.line.han ? 5 : DOWN) * k), hi: Math.min(y1, q.y + (q.line.han ? 32 : UP) * k) };
    });
    if (beside) { const cut = (boxes[0].r + boxes[1].l) / 2; this.frame(plain, boxes[0], x0, y0, cut, y1); this.frame(plain, boxes[1], cut, y0, x1, y1); }
    else if (boxes.length === 2) { const cut = Math.max(boxes[1].hi, Math.min(boxes[0].lo, (boxes[1].hi + boxes[0].lo) / 2)); boxes[1].hi = Math.min(boxes[1].hi, cut); boxes[0].lo = Math.max(boxes[0].lo, cut); this.frame(plain, boxes[0], x0, cut, x1, y1); this.frame(plain, boxes[1], x0, y0, x1, cut); }
    else this.frame(plain, boxes[0], x0, y0, x1, y1);
    for (const { q, k, l: from, lo, hi } of boxes) {
      let x = from;
      q.line.cells.forEach((n, i) => {
        const adv = q.line.wide[i] * k;
        if (n < 0) plain(x, lo, x + adv, hi);
        else {
          // Chinese fills the middle of its cell, Latin stands on a line
          const cx = ((n % COLS) + 0.5) * CELL, half = q.line.wide[i] / 2, foot = Math.floor(n / COLS) * CELL + (n >= 3 * sheet.latin ? 36.5 : BASE);
          const v = (y: number) => 1 - (foot - (y - q.y) / k) / PAGE;
          rect(x, lo, x + adv, hi, I, B, [(cx - half) / PAGE, v(lo), (cx + half) / PAGE, v(hi)]);
        }
        x += adv;
      });
    }
  }
  /** The plain board around a box of letters, within x0..x1 and y0..y1. */
  private frame(plain: (x0: number, y0: number, x1: number, y1: number) => void, b: { l: number; r: number; lo: number; hi: number }, x0: number, y0: number, x1: number, y1: number) {
    plain(x0, y0, x1, b.lo); plain(x0, b.hi, x1, y1); plain(x0, b.lo, b.l, b.hi); plain(b.r, b.lo, x1, b.hi);
  }

  mesh(material: THREE.Material) {
    const g = new THREE.BufferGeometry(), set = (name: string, a: Float32Array | Uint8Array | Int8Array | Uint16Array, k: number, unit = false) => g.setAttribute(name, new THREE.BufferAttribute(a, k, unit));
    set('position', new Float32Array(this.p), 3); set('normal', new Int8Array(this.n), 4, true); set('aInk', new Uint8Array(this.c), 4, true); set('aBoard', new Uint8Array(this.b), 4, true);
    set('uv', new Uint16Array(this.u), 2, true); set('aAt', new Float32Array(this.a), 2); set('aLit', new Uint8Array(this.g), 1, true);
    g.computeBoundingSphere(); g.boundingSphere!.radius += 800; // the ground is added in the shader
    const m = new THREE.Mesh(g, material);
    m.position.set(this.cx, 0, -this.cy); m.receiveShadow = true; m.userData.own = true;
    return m;
  }
}
