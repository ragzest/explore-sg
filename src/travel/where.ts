import type { Index } from '../data/schema';
import { Waters } from '../data/waters';
import { pointInRing } from '../engine/geometry';
import { F, nearest, type Edge, type Network } from './network';
import type { Context, Pose } from './types';

/** Water is sampled every CELL metres in a square of SIDE cells around the craft. */
const CELL = 6, SIDE = 160;
/** Rows of it that are made in one frame. */
const ROWS = 6;

/** Tells where the craft is in words, and draws the round map. Works for every mode, on land or water. */
export class Where {
  cross?: string; area?: string;
  private near: Edge[] = []; private land: Index['areas'] = [];
  private cx = Infinity; private cy = Infinity; private count = 0;
  /** Points of the guided route, drawn on the map. */
  line: ArrayLike<number> | null = null;
  /** From the air the map shows more: only the larger roads, and coarser water. */
  private far = false; get wide() { return this.far; } set wide(on) { if (on !== this.far) { this.far = on; this.cx = Infinity; } } private get cell() { return this.wide ? CELL * 3 : CELL; } private got = CELL;
  private water?: HTMLCanvasElement; private wx = Infinity; private wy = Infinity; private from = 0;
  /** The next picture of the water, made a few rows at a time so that no frame has to wait for it. */
  private next: { cell: number; x: number; y: number; row: number; img: ImageData; areas: number[] } | null = null;
  constructor(private net: Network, private ctx: Pick<Context, 'index' | 'url'>) {}
  private get index(): Index { return this.ctx.index; }

  /** Rivers, bays and reservoirs as a picture. The maps come a little after the start, and on phones only once a boat has fetched them. */
  private paint(at: Pose) {
    this.from ||= performance.now();
    if (!Waters.ready) {
      if (performance.now() - this.from > 5000 && !matchMedia('(pointer: coarse)').matches) void Waters.load(this.ctx.url('')).catch(() => {});
      return;
    }
    const CELL = this.cell;
    if (this.next || (this.got === CELL && Math.hypot(at.x - this.wx, at.y - this.wy) < CELL * 7)) return;
    const w = Waters.ready, x = Math.round(at.x / CELL) * CELL, y = Math.round(at.y / CELL) * CELL, x0 = x - (SIDE / 2) * CELL, y1 = y + (SIDE / 2) * CELL;
    const areas = w.meta.areas.map((_, i) => i).filter((i) => { const a = w.meta.areas[i]; return x0 < a.x0 + a.w * a.cell && x0 + SIDE * CELL > a.x0 && y1 > a.y1 - a.h * a.cell && y1 - SIDE * CELL < a.y1; });
    if (!this.water) { this.water = document.createElement('canvas'); this.water.width = this.water.height = SIDE; }
    this.next = { cell: CELL, x, y, row: 0, areas, img: this.water.getContext('2d')!.createImageData(SIDE, SIDE) };
  }
  /** Call once a frame. */
  tend() {
    const n = this.next, w = Waters.ready;
    if (!n || !w) return;
    const CELL = n.cell, x0 = n.x - (SIDE / 2) * CELL, y1 = n.y + (SIDE / 2) * CELL, { data } = n.img, end = Math.min(SIDE, n.row + ROWS);
    for (let j = n.row, k = n.row * SIDE * 4; j < end; j++) for (let i = 0; i < SIDE; i++, k += 4) {
      const x = x0 + (i + 0.5) * CELL, y = y1 - (j + 0.5) * CELL;
      if (n.areas.some((a) => w.clear(a, x, y) > 0)) { data[k] = 143; data[k + 1] = 193; data[k + 2] = 209; data[k + 3] = 255; }
    }
    n.row = end;
    if (end < SIDE) return;
    this.water!.getContext('2d')!.putImageData(n.img, 0, 0);
    this.wx = n.x; this.wy = n.y; this.got = CELL; this.next = null;
  }

  update(at: Pose, name?: string) {
    this.paint(at);
    void this.net.load(at.x, at.y).catch(() => {});
    if (Math.hypot(at.x - this.cx, at.y - this.cy) > (this.wide ? 150 : 60) || this.count !== this.net.edges.size) {
      this.cx = at.x; this.cy = at.y; this.count = this.net.edges.size;
      this.near = []; const far = this.wide ? 1300 : 420;
      for (const e of this.net.edges.values()) if ((!this.wide || e.cls < 5) && Math.abs(e.p[0] - at.x) < far + 480 && Math.abs(e.p[1] - at.y) < far + 480 && nearest(e, at.x, at.y).dist < far) this.near.push(e);
      this.near.sort((a, b) => b.cls - a.cls);
      this.land = this.index.areas.filter((a) => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < a.outline.length; i += 2) { x0 = Math.min(x0, a.outline[i]); x1 = Math.max(x1, a.outline[i]); y0 = Math.min(y0, a.outline[i + 1]); y1 = Math.max(y1, a.outline[i + 1]); } const q = this.wide ? 1600 : 600; return at.x > x0 - q && at.x < x1 + q && at.y > y0 - q && at.y < y1 + q; });
      this.area = this.index.areas.find((a) => pointInRing(a.outline, a.outline.length / 2, at.x, at.y))?.name;
    }
    // The next named street ahead counts for more than one just passed
    let best = 170;
    this.cross = undefined;
    if (this.wide) return;
    const hx = Math.sin(at.heading), hy = Math.cos(at.heading);
    for (const e of this.near) {
      if (e.cls > 5 || !e.name || e.name === name || e.flags & F.LINK) continue;
      const n = nearest(e, at.x, at.y), ahead = (n.x - at.x) * hx + (n.y - at.y) * hy, score = n.dist * (ahead < -8 ? 2.2 : 1);
      if (score < best) { best = score; this.cross = e.name; }
    }
  }

  /** Heading-up map. `size` is in CSS pixels, `reach` in metres from the middle to the rim. */
  draw(canvas: HTMLCanvasElement, size: number, at: Pose, reach: number, night: boolean) {
    const k = Math.min(devicePixelRatio, 2), c = canvas.getContext('2d')!, r = size / 2, s = r / reach;
    if (canvas.width !== size * k) canvas.width = canvas.height = size * k;
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, size, size);
    c.save();
    c.beginPath(); c.arc(r, r, r - 3, 0, 7); c.clip();
    c.fillStyle = night ? '#4f6c81' : '#8fc1d1'; c.fillRect(0, 0, size, size);
    c.translate(r, r); c.rotate(-at.heading); c.scale(s, -s); c.translate(-at.x, -at.y);
    c.lineCap = c.lineJoin = 'round';
    const trace = (p: ArrayLike<number>) => { c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); };
    // Planning areas end at the coast, so what lies outside them is sea
    c.beginPath();
    for (const a of this.land) { trace(a.outline); c.closePath(); }
    c.fillStyle = c.strokeStyle = night ? '#1b2740' : '#e9e4d8'; c.lineWidth = 6; c.fill(); c.stroke();
    if (this.water && Number.isFinite(this.wx)) {
      const half = (SIDE / 2) * this.got;
      c.save(); c.translate(this.wx - half, this.wy + half); c.scale(1, -1); if (night) c.globalAlpha = 0.45;
      c.drawImage(this.water, 0, 0, half * 2, half * 2); c.restore();
    }
    for (const [test, width, colour] of [
      [(e: Edge) => e.cls === 7, 2.5, night ? '#3f6a5a' : '#a9c39a'], [(e: Edge) => e.cls === 6, 4, night ? '#33415e' : '#f7f4ec'],
      [(e: Edge) => e.cls === 5, 8, night ? '#46567a' : '#ffffff'], [(e: Edge) => e.cls > 0 && e.cls < 5, 14, night ? '#5d6f96' : '#ffffff'], [(e: Edge) => e.cls === 0, 18, night ? '#8a7a5b' : '#f6cf8e'],
    ] as const) {
      c.beginPath();
      for (const e of this.near) if (test(e)) trace(e.p);
      c.lineWidth = this.wide ? width * 2.2 : width; c.strokeStyle = colour; c.stroke();
    }
    if (this.line) { c.beginPath(); within(c, this.line, at, reach * 1.1); c.lineWidth = 3 / s; c.strokeStyle = '#d8432f'; c.stroke(); }
    for (const q of this.index.stations) if (q.open && Math.hypot(q.x - at.x, q.y - at.y) < reach * 1.1) { c.beginPath(); c.arc(q.x, q.y, 4 / s, 0, 7); c.fillStyle = '#2f7f55'; c.fill(); c.lineWidth = 1.5 / s; c.strokeStyle = '#fff'; c.stroke(); }
    c.restore();
    c.beginPath(); c.arc(r, r, r - 2.5, 0, 7); c.lineWidth = 3; c.strokeStyle = '#fffdf8'; c.stroke();
    const nx = r - Math.sin(at.heading) * (r - 13), ny = r - Math.cos(at.heading) * (r - 13);
    c.font = '700 13px "Bricolage Grotesque Variable", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#d8432f'; c.fillText('N', nx, ny);
    c.beginPath(); c.moveTo(r, r - 9); c.lineTo(r + 6.5, r + 7); c.lineTo(r, r + 3.5); c.lineTo(r - 6.5, r + 7); c.closePath(); c.fillStyle = '#d8432f'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#fff'; c.stroke();
  }
}

/** Only the pieces of a long line that show on the map: a route across the island has thousands of points. */
function within(c: CanvasRenderingContext2D, p: ArrayLike<number>, at: Pose, reach: number) {
  let on = false;
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], ay = p[i - 1], bx = p[i], by = p[i + 1];
    const show = Math.min(ax, bx) < at.x + reach && Math.max(ax, bx) > at.x - reach && Math.min(ay, by) < at.y + reach && Math.max(ay, by) > at.y - reach;
    if (show) { if (!on) c.moveTo(ax, ay); c.lineTo(bx, by); }
    on = show;
  }
}
