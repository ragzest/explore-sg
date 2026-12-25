import type { Index } from '../data/schema';
import { pointInRing } from '../engine/geometry';
import { F, nearest, type Edge, type Network } from './network';
import type { Pose } from './types';

/** Tells where the craft is in words, and draws the round map. Works for every mode, on land or water. */
export class Where {
  cross?: string; area?: string;
  private near: Edge[] = [];
  private cx = Infinity; private cy = Infinity; private count = 0;
  /** Points of the guided route, drawn on the map. */
  line: ArrayLike<number> | null = null;
  constructor(private net: Network, private index: Index) {}

  update(at: Pose, name?: string) {
    void this.net.load(at.x, at.y).catch(() => {});
    if (Math.hypot(at.x - this.cx, at.y - this.cy) > 60 || this.count !== this.net.edges.size) {
      this.cx = at.x; this.cy = at.y; this.count = this.net.edges.size;
      this.near = [];
      for (const e of this.net.edges.values()) if (Math.abs(e.p[0] - at.x) < 900 && Math.abs(e.p[1] - at.y) < 900 && nearest(e, at.x, at.y).dist < 420) this.near.push(e);
      this.near.sort((a, b) => b.cls - a.cls);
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
    c.fillStyle = night ? '#1b2740' : '#e9e4d8'; c.fillRect(0, 0, size, size);
    c.translate(r, r); c.rotate(-at.heading); c.scale(s, -s); c.translate(-at.x, -at.y);
    c.lineCap = c.lineJoin = 'round';
    const trace = (p: ArrayLike<number>) => { c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); };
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
