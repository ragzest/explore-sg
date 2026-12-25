import type { Index } from '../data/schema';
import { Waters } from '../data/waters';
import { pointInRing } from '../engine/geometry';
import { F, nearest, type Edge, type Network } from './network';
import type { Context, Pose } from './types';

/** Water is sampled every CELL metres in a square of SIDE cells around the craft. */
const CELL = 6, SIDE = 160;

/** Tells where the craft is in words, and draws the round map. Works for every mode, on land or water. */
export class Where {
  cross?: string; area?: string;
  private near: Edge[] = []; private land: Index['areas'] = [];
  private cx = Infinity; private cy = Infinity; private count = 0;
  /** Points of the guided route, drawn on the map. */
  line: ArrayLike<number> | null = null;
  private water?: HTMLCanvasElement; private wx = Infinity; private wy = Infinity; private from = 0;
  constructor(private net: Network, private ctx: Pick<Context, 'index' | 'url'>) {}
  private get index(): Index { return this.ctx.index; }

  /** Rivers, bays and reservoirs as a picture. The maps come a little after the start, and on phones only once a boat has fetched them. */
  private paint(at: Pose) {
    this.from ||= performance.now();
    if (!Waters.ready) {
      if (performance.now() - this.from > 5000 && !matchMedia('(pointer: coarse)').matches) void Waters.load(this.ctx.url('')).catch(() => {});
      return;
    }
    if (Math.hypot(at.x - this.wx, at.y - this.wy) < 40) return;
    const w = Waters.ready, x0 = (this.wx = Math.round(at.x / CELL) * CELL) - (SIDE / 2) * CELL, y1 = (this.wy = Math.round(at.y / CELL) * CELL) + (SIDE / 2) * CELL;
    const areas = w.meta.areas.map((_, i) => i).filter((i) => { const a = w.meta.areas[i]; return x0 < a.x0 + a.w * a.cell && x0 + SIDE * CELL > a.x0 && y1 > a.y1 - a.h * a.cell && y1 - SIDE * CELL < a.y1; });
    if (!this.water) { this.water = document.createElement('canvas'); this.water.width = this.water.height = SIDE; }
    const c = this.water.getContext('2d')!, img = c.createImageData(SIDE, SIDE);
    for (let j = 0, k = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++, k += 4) {
      const x = x0 + (i + 0.5) * CELL, y = y1 - (j + 0.5) * CELL;
      if (areas.some((a) => w.clear(a, x, y) > 0)) { img.data[k] = 143; img.data[k + 1] = 193; img.data[k + 2] = 209; img.data[k + 3] = 255; }
    }
    c.putImageData(img, 0, 0);
  }

  update(at: Pose, name?: string) {
    this.paint(at);
    void this.net.load(at.x, at.y).catch(() => {});
    if (Math.hypot(at.x - this.cx, at.y - this.cy) > 60 || this.count !== this.net.edges.size) {
      this.cx = at.x; this.cy = at.y; this.count = this.net.edges.size;
      this.near = [];
      for (const e of this.net.edges.values()) if (Math.abs(e.p[0] - at.x) < 900 && Math.abs(e.p[1] - at.y) < 900 && nearest(e, at.x, at.y).dist < 420) this.near.push(e);
      this.near.sort((a, b) => b.cls - a.cls);
      this.land = this.index.areas.filter((a) => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < a.outline.length; i += 2) { x0 = Math.min(x0, a.outline[i]); x1 = Math.max(x1, a.outline[i]); y0 = Math.min(y0, a.outline[i + 1]); y1 = Math.max(y1, a.outline[i + 1]); } return at.x > x0 - 600 && at.x < x1 + 600 && at.y > y0 - 600 && at.y < y1 + 600; });
      this.area = this.index.areas.find((a) => pointInRing(a.outline, a.outline.length / 2, at.x, at.y))?.name;
    }
    // The next named street ahead counts for more than one just passed
    let best = 170;
    this.cross = undefined;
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
      const half = (SIDE / 2) * CELL;
      c.save(); c.translate(this.wx - half, this.wy + half); c.scale(1, -1); if (night) c.globalAlpha = 0.45;
      c.drawImage(this.water, 0, 0, half * 2, half * 2); c.restore();
    }
    for (const [test, width, colour] of [
      [(e: Edge) => e.cls === 7, 2.5, night ? '#3f6a5a' : '#a9c39a'], [(e: Edge) => e.cls === 6, 4, night ? '#33415e' : '#f7f4ec'],
      [(e: Edge) => e.cls === 5, 8, night ? '#46567a' : '#ffffff'], [(e: Edge) => e.cls > 0 && e.cls < 5, 14, night ? '#5d6f96' : '#ffffff'], [(e: Edge) => e.cls === 0, 18, night ? '#8a7a5b' : '#f6cf8e'],
    ] as const) {
      c.beginPath();
      for (const e of this.near) if (test(e)) trace(e.p);
      c.lineWidth = width; c.strokeStyle = colour; c.stroke();
    }
    if (this.line) { c.beginPath(); trace(this.line); c.lineWidth = 3 / s; c.strokeStyle = '#d8432f'; c.stroke(); }
    for (const q of this.index.stations) if (q.open && Math.hypot(q.x - at.x, q.y - at.y) < reach * 1.1) { c.beginPath(); c.arc(q.x, q.y, 4 / s, 0, 7); c.fillStyle = '#2f7f55'; c.fill(); c.lineWidth = 1.5 / s; c.strokeStyle = '#fff'; c.stroke(); }
    c.restore();
    c.beginPath(); c.arc(r, r, r - 2.5, 0, 7); c.lineWidth = 3; c.strokeStyle = '#fffdf8'; c.stroke();
    const nx = r - Math.sin(at.heading) * (r - 13), ny = r - Math.cos(at.heading) * (r - 13);
    c.font = '700 13px "Bricolage Grotesque Variable", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#d8432f'; c.fillText('N', nx, ny);
    c.beginPath(); c.moveTo(r, r - 9); c.lineTo(r + 6.5, r + 7); c.lineTo(r, r + 3.5); c.lineTo(r - 6.5, r + 7); c.closePath(); c.fillStyle = '#d8432f'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#fff'; c.stroke();
  }
}
