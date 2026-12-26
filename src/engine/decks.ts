import type { Solid } from '../travel/solids';
import type { Sections } from '../data/schema';
import { type Lay, type Line, type Mesh, Buf } from './geometry';

interface Stretch { from: number; n: number; cls: number; open: boolean }
const CELL = 120;

/**
 * Flyovers, viaducts and road bridges: centrelines with metres above the ground, from pipeline/decks.py.
 * Coordinates are scene metres, x east and y north.
 */
export class Decks {
  readonly x: Float32Array; readonly y: Float32Array; readonly lift: Float32Array;
  readonly left: Float32Array; readonly right: Float32Array;
  readonly stretches: Stretch[] = [];
  private fit: ArrayLike<number>;
  /** Metres of median that this deck builds beyond its parapets, half of the narrow gap to a deck beside it. */
  private midl: Float32Array; private midr: Float32Array;
  /** 1 on a bridge, 0 on the embankment before it. */
  private open: Uint8Array;
  private grid = new Map<number, number[]>();

  constructor(s: Sections) {
    const n = s.d_lift.length, tenth = (a: ArrayLike<number>, k = 10) => Float32Array.from(a, (v) => v / k);
    this.x = new Float32Array(n); this.y = new Float32Array(n);
    for (let i = 0; i < n; i++) { this.x[i] = s.d_xy[i * 2] / 10; this.y[i] = s.d_xy[i * 2 + 1] / 10; }
    this.lift = tenth(s.d_lift, 100); this.left = tenth(s.d_left); this.right = tenth(s.d_right);
    this.midl = tenth(s.d_midl ?? new Uint8Array(n)); this.midr = tenth(s.d_midr ?? new Uint8Array(n));
    this.fit = s.d_fit; this.open = new Uint8Array(n);
    let from = 0;
    for (let i = 0; i < s.d_n.length; i++) {
      this.stretches.push({ from, n: s.d_n[i], cls: s.d_cls[i], open: s.d_open[i] === 1 });
      this.open.fill(s.d_open[i], from, from + s.d_n[i]);
      for (let k = from; k < from + s.d_n[i] - 1; k++) {
        // Stations are at most 10 m apart, so the cell of the first one is enough when looking up with a margin
        const key = this.key(this.x[k], this.y[k]), cell = this.grid.get(key);
        if (cell) cell.push(k); else this.grid.set(key, [k]);
      }
      from += s.d_n[i];
    }
  }
  private key(x: number, y: number) { return (Math.floor(x / CELL) + 512) * 1024 + Math.floor(y / CELL) + 512; }

  /**
   * Metres from the ground up to the deck at a point, or 0 when no deck is there. Give the direction of travel to
   * leave out roads that cross above, and the mapped level of the road (at least 1 on a bridge) to tell a viaduct
   * from the road that runs along beneath it: level 0 only finds the embankments that lead up to a bridge.
   */
  at(x: number, y: number, dx = 0, dy = 0, level?: number): number { return this.find(x, y, dx, dy, level)?.h ?? 0; }
  /** The piers that hold the flyovers up, for riders below. They match the ones that build() draws. */
  piers(): Solid[] {
    const out: Solid[] = [];
    for (const { from, n } of this.stretches) for (let k = from; k < from + n; k++) {
      if (!(this.fit[k] & 4)) continue;
      const p = k > from ? k - 1 : k, q = k < from + n - 1 ? k + 1 : k, tx = this.x[q] - this.x[p], ty = this.y[q] - this.y[p], tl = Math.hypot(tx, ty) || 1, l = this.left[k], r = this.right[k], mid = (l - r) / 2;
      out.push({ x: this.x[k] - (ty / tl) * mid, y: this.y[k] + (tx / tl) * mid, heading: Math.atan2(tx, ty), w: Math.min(1.7, (l + r) * 0.16) * 2, l: 1.6, z0: 0, z1: this.lift[k] - 0.5 });
    }
    return out;
  }
  /** Height of the deck surface above the sea, or null when no deck is there. A deck is level from side to side. */
  top(x: number, y: number, dx: number, dy: number, level: number | undefined, land: Lay): number | null {
    const f = this.find(x, y, dx, dy, level);
    return f && f.h + land(f.x, f.y);
  }
  /** Metres from a point on a bridge to its nearer barrier, or null when no deck is there. */
  room(x: number, y: number, dx: number, dy: number, level: number): number | null { return this.find(x, y, dx, dy, level)?.room ?? null; }
  private find(x: number, y: number, dx: number, dy: number, level?: number) {
    const l = Math.hypot(dx, dy) || 1;
    let best: { h: number; x: number; y: number; room: number } | null = null, score = Infinity;
    const x0 = Math.floor((x - 40) / CELL), x1 = Math.floor((x + 40) / CELL), y0 = Math.floor((y - 40) / CELL), y1 = Math.floor((y + 40) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (const k of this.grid.get((i + 512) * 1024 + j + 512) ?? []) {
      if (level !== undefined && (level > 0) !== (this.open[k] === 1)) continue;
      const ax = this.x[k], ay = this.y[k], ex = this.x[k + 1] - ax, ey = this.y[k + 1] - ay, e = Math.hypot(ex, ey) || 1;
      const along = ((x - ax) * ex + (y - ay) * ey) / e, off = ((y - ay) * ex - (x - ax) * ey) / e;
      if (along < -3 || along > e + 3 || off > this.left[k] + 0.5 || -off > this.right[k] + 0.5) continue;
      if ((dx || dy) && Math.abs((dx * ex + dy * ey) / (l * e)) < 0.8) continue;
      const t = Math.min(1, Math.max(0, along / e)), h = this.lift[k] * (1 - t) + this.lift[k + 1] * t;
      const s = Math.abs(off) + Math.max(0, -along, along - e) + (level ? Math.abs(h - 6.2 * level) : 0);
      if (s < score) { score = s; best = { h, x: ax + ex * t, y: ay + ey * t, room: Math.min(this.left[k] * (1 - t) + this.left[k + 1] * t - off, this.right[k] * (1 - t) + this.right[k + 1] * t + off) }; }
    }
    return best;
  }

  /** Centrelines for the far view, where a deck is narrower than a pixel. */
  lines(): Line[] {
    return this.stretches.filter((s) => s.cls < 5).map((s) => {
      const xy = new Float32Array(s.n * 2);
      let half = 0;
      for (let i = 0; i < s.n; i++) { xy[i * 2] = this.x[s.from + i]; xy[i * 2 + 1] = this.y[s.from + i]; half += (this.left[s.from + i] + this.right[s.from + i]) / 2 / s.n; }
      return { xy, cls: s.cls, half };
    });
  }

  /** Concrete (`body`) and road surface (`top`) of every deck. Heights are metres above the sea. */
  build(land: Lay): { body: Mesh; top: Mesh } {
    const P = new Buf(new Float32Array(1 << 18)), N = new Buf(new Int8Array(1 << 18)), X = new Buf(new Uint32Array(1 << 18));
    const TP = new Buf(new Float32Array(1 << 16)), TR = new Buf(new Float32Array(1 << 16)), TX = new Buf(new Uint32Array(1 << 16));
    let v = 0, tv = 0;
    const quad = (p: number[][], n: number[]) => {
      for (const q of p) { P.push(q[0], q[1], -q[2]); N.push(n[0] * 127, n[1] * 127, -n[2] * 127, 0); }
      // Wind the face to agree with its normal, or two-sided lighting would flip it
      const [a, b, , d] = p, e = [b[0] - a[0], b[1] - a[1], a[2] - b[2]], f = [d[0] - a[0], d[1] - a[1], a[2] - d[2]];
      const out = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] - (e[0] * f[1] - e[1] * f[0]) * n[2];
      if (out < 0) X.push(v, v + 2, v + 1, v, v + 3, v + 2); else X.push(v, v + 1, v + 2, v, v + 2, v + 3);
      v += 4;
    };
    for (const { from, n, cls, open } of this.stretches) {
      type Ring = { rim: number[][]; x: number; y: number; z: number; tx: number; ty: number; nx: number; ny: number; l: number; r: number; fit: number };
      let last: Ring | null = null, u = 0;
      for (let k = from; k < from + n; k++) {
        const p = k > from ? k - 1 : k, q = k < from + n - 1 ? k + 1 : k, x = this.x[k], y = this.y[k];
        let tx = this.x[q] - this.x[p], ty = this.y[q] - this.y[p];
        const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        const nx = -ty, ny = tx, l = this.left[k], r = this.right[k], z = land(x, y) + this.lift[k], fit = this.fit[k];
        const at = (o: number, h: number) => [x + nx * o, h, y + ny * o];
        const gl = land(x + nx * l, y + ny * l), gr = land(x - nx * r, y - ny * r);
        const zl = Math.max(z, gl + 0.05), zr = Math.max(z, gr + 0.05), up = this.lift[k] > 0.8 ? 0.95 : 0.12;
        // Where a ramp has come down to the street nothing stands beside it any more
        const down = !open && this.lift[k] < 0.3, hl = fit & 1 && !down ? up : 0, hr = fit & 2 && !down ? up : 0, low = !open && this.lift[k] < 1, gapl = low ? 0 : this.midl[k], gapr = low ? 0 : this.midr[k];
        // Round the section from the inside of the left parapet, under the deck, to the inside of the right one
        const slab = Math.min(1.9, Math.max(0.3, this.lift[k] * 0.4)), lip = Math.min(0.9, slab);
        // Without a parapet the side is flush, so nothing sticks out into the road beside it
        const wl = hl ? 0.35 : 0.02, wr = hr ? 0.35 : 0.02;
        // A median reaches from the parapet to the middle of the gap
        const ml = l + wl + gapl, mr = r + wr + gapr, fl = gapl ? zl + (hl ? hl * 0.6 : 0.14) : zl + hl, fr = gapr ? zr + (hr ? hr * 0.6 : 0.14) : zr + hr;
        const rim = [
          at(l, zl), at(l, zl + hl), at(l + wl, zl + hl), at(l + wl, fl), at(ml, fl),
          ...(open ? [at(ml, zl - lip), at(l * 0.55, z - slab), at(-r * 0.55, z - slab), at(-mr, zr - lip)] : [at(ml, gl - 1), at(ml, gl - 1), at(-mr, gr - 1), at(-mr, gr - 1)]),
          at(-mr, fr), at(-r - wr, fr), at(-r - wr, zr + hr), at(-r, zr + hr), at(-r, zr),
        ];
        if (last) u += Math.hypot(x - last.x, y - last.y);
        TP.push(x + nx * l, zl + 0.02, -(y + ny * l), x - nx * r, zr + 0.02, -(y - ny * r));
        TR.push(cls, r, u, l, cls, r, u, -r); tv += 2;
        if (last) {
          TX.push(tv - 4, tv - 3, tv - 2, tv - 2, tv - 3, tv - 1);
          for (let i = 0; i < rim.length - 1; i++) {
            const a = last.rim[i], b = last.rim[i + 1], c = rim[i + 1], d = rim[i];
            if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) + Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2]) < 0.02) continue;
            // Normal of the face, in x, up, north
            const e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = [b[0] - d[0], b[1] - d[1], b[2] - d[2]];
            const m = [f[1] * e[2] - f[2] * e[1], f[2] * e[0] - f[0] * e[2], f[0] * e[1] - f[1] * e[0]], ml = Math.hypot(...m) || 1;
            quad([a, b, c, d], m.map((w) => w / ml));
          }
        }
        if (fit & 4) {
          // One broad pier with a crosshead, turned with the road
          const wide = Math.min(1.7, (l + r) * 0.16), deep = 0.8, mid = (l - r) / 2, foot = land(x + nx * mid, y + ny * mid) - 1, cap = z - slab;
          /** A block round the point `o` metres to the left and `f` ahead, from height `a` to `b`, that may widen on the way up. */
          const block = (w: number, d: number, a: number, b: number, w1 = w, d1 = d, o = 0, f = 0) => {
            const ring = (w: number, d: number) => [[-d, -w], [d, -w], [d, w], [-d, w]].map(([s, t]) => [x + tx * (s + f) + nx * (t + o + mid), y + ty * (s + f) + ny * (t + o + mid)]), c = ring(w, d), e = ring(w1, d1);
            for (let i = 0; i < 4; i++) {
              const j = (i + 1) % 4, ex = c[j][0] - c[i][0], ey = c[j][1] - c[i][1], el = Math.hypot(ex, ey), lean = (i % 2 ? w1 - w : d1 - d) / (b - a), nl = Math.hypot(1, lean) * el;
              quad([[c[i][0], a, c[i][1]], [c[j][0], a, c[j][1]], [e[j][0], b, e[j][1]], [e[i][0], b, e[i][1]]], [ey / nl, -lean / Math.hypot(1, lean), -ex / nl]);
            }
          };
          // The head spreads like a hammer to carry the beams, on most flyovers here. Lower down there is no room for that
          const head = Math.min(2.6, Math.max(0.9, (cap - foot) * 0.28)), wing = (l + r) * 0.39;
          block(wide, deep, foot, cap - head); block(wide, deep, cap - head, cap - head * 0.35, wing, deep * 1.2); block(wing, deep * 1.2, cap - head * 0.35, cap);
          // Rain from the deck comes down a pipe on the side of the pier
          if (cap - foot > 4) block(0.08, 0.08, foot, cap - head * 0.7, 0.08, 0.08, wide * 0.55, deep + 0.09);
        }
        last = { rim, x, y, z, tx, ty, nx, ny, l, r, fit };
      }
    }
    return { body: { position: P.done(), normal: N.done(), index: X.done() }, top: { position: TP.done(), aRoad: TR.done(), index: TX.done() } };
  }
}
