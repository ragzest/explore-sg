import { loadContainer } from './container';
import type { Sections } from './schema';

export type BoatKind = 'bumboat' | 'launch' | 'electric';
export interface WaterArea { id: string; name: string; boat: BoatKind; x0: number; y1: number; cell: number; w: number; h: number; km2: number }
export interface BoatPlace { id: string; name: string; area: string; x: number; y: number }
/** `line` is x, y pairs in half metres, x east and y north. `mapped` routes follow a ferry line in OpenStreetMap. */
export interface BoatRoute { id: string; name: string; note: string; area: string; boat: BoatKind; mapped: boolean; km: number; clear: number; stops: [string, number][]; line: number[] }
export interface WatersMeta { step: number; areas: WaterArea[]; places: BoatPlace[]; routes: BoatRoute[] }

/** Hull size in metres: half length and half beam. */
export interface Hull { length: number; beam: number }
export interface Pose { x: number; y: number; heading: number }

const NEAR = [[0, 0], [1, 0], [0, 1], [1, 1]] as const;

/** Where boats may go. Made by pipeline/waters.py: each area is a grid of metres of clear water around every node. */
export class Waters {
  private grids: Uint8Array[];

  constructor(readonly meta: WatersMeta, s: Sections) {
    this.grids = meta.areas.map(({ w }, i) => {
      const d = s[`m${i}`], g = new Uint8Array(d.length);
      for (let k = 0; k < g.length; k++) g[k] = d[k] + (k >= w ? g[k - w] : 0); // stored as differences from the row above
      return g;
    });
  }

  static async load(base: string) {
    const [meta, s] = await Promise.all([fetch(`${base}waters.json`).then((r) => { if (!r.ok) throw new Error(`waters.json: HTTP ${r.status}`); return r.json() as Promise<WatersMeta>; }), loadContainer(`${base}waters.bin`)]);
    return new Waters(meta, s);
  }

  area(id: string) { return this.meta.areas.findIndex((a) => a.id === id); }

  /**
   * Metres of clear water around a point, zero or less where a boat may not be. Clearance cannot change faster than one
   * metre per metre, so the best of the four nodes, less the distance to it, never promises water that is not there.
   */
  clear(area: number, x: number, y: number) {
    const a = this.meta.areas[area], g = this.grids[area], u = (x - a.x0) / a.cell, v = (a.y1 - y) / a.cell;
    if (!(u >= 0 && v >= 0 && u < a.w - 1 && v < a.h - 1)) return 0;
    const j = Math.floor(u), i = Math.floor(v);
    let best = 0;
    for (const [c, r] of NEAR) best = Math.max(best, g[(i + r) * a.w + j + c] * this.meta.step - Math.hypot(u - j - c, v - i - r) * a.cell);
    return best;
  }

  /** The area a point is afloat in, or -1. */
  at(x: number, y: number) { return this.meta.areas.findIndex((_, i) => this.clear(i, x, y) > 0); }

  /** Closest water with at least `room` metres around it. */
  nearest(x: number, y: number, room: number) {
    let best = Infinity, out = { area: 0, x: 0, y: 0 };
    this.meta.areas.forEach((a, area) => {
      const g = this.grids[area], need = Math.ceil(room / this.meta.step), cj = Math.round((x - a.x0) / a.cell), ci = Math.round((a.y1 - y) / a.cell);
      const try_ = (i: number, j: number) => {
        if (i < 0 || j < 0 || i >= a.h || j >= a.w || g[i * a.w + j] < need) return;
        const px = a.x0 + j * a.cell, py = a.y1 - i * a.cell, d = Math.hypot(px - x, py - y);
        if (d < best) { best = d; out = { area, x: px, y: py }; }
      };
      // Widening squares, until no closer node is possible
      const end = Math.max(Math.abs(ci), Math.abs(cj), Math.abs(a.h - ci), Math.abs(a.w - cj));
      for (let r = Math.max(0, -ci, -cj, ci - a.h + 1, cj - a.w + 1); r <= end && r * a.cell < best; r++) {
        const top = Math.max(0, ci - r), bottom = Math.min(a.h - 1, ci + r), left = Math.max(0, cj - r), right = Math.min(a.w - 1, cj + r);
        for (let j = left; j <= right; j++) { try_(ci - r, j); try_(ci + r, j); }
        for (let i = top; i <= bottom; i++) { try_(i, cj - r); try_(i, cj + r); }
      }
    });
    return out;
  }

  /** Clear water left beside the hull, checked from bow to stern. Heading is clockwise from north, in radians. */
  fits(area: number, p: Pose, hull: Hull) {
    const n = Math.max(2, Math.ceil(hull.length / hull.beam)), sx = Math.sin(p.heading), sy = Math.cos(p.heading), reach = hull.length - hull.beam;
    let least = Infinity;
    for (let k = 0; k <= n; k++) { const t = reach * (k / n * 2 - 1); least = Math.min(least, this.clear(area, p.x + sx * t, p.y + sy * t) - hull.beam); }
    return least;
  }

  /**
   * Moves a hull towards a pose, and stops it at the edge of the water. It slides along a bank instead of sticking.
   * If the hull was afloat before, it is afloat after. Returns how much of the move was possible, 0 to 1.
   */
  move(area: number, from: Pose, to: Pose, hull: Hull): Pose & { free: number } {
    const dx = to.x - from.x, dy = to.y - from.y, dh = to.heading - from.heading, full = Math.hypot(dx, dy);
    const n = Math.max(1, Math.ceil(Math.max(full, Math.abs(dh) * hull.length) / 0.5)), p = { ...from };
    let gone = 0;
    for (let i = 0; i < n; i++) {
      const turned = { ...p, heading: p.heading + dh / n };
      if (this.fits(area, turned, hull) > 0) p.heading = turned.heading;
      const go = (ax: number, ay: number) => {
        const q = { x: p.x + ax, y: p.y + ay, heading: p.heading };
        if (this.fits(area, q, hull) <= 0) return false;
        p.x = q.x; p.y = q.y; gone += Math.hypot(ax, ay);
        return true;
      };
      const sx = dx / n, sy = dy / n;
      if (!full || go(sx, sy)) continue;
      for (const turn of [0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
        const c = Math.cos(turn), s = Math.sin(turn);
        if (go((sx * c - sy * s) * c, (sx * s + sy * c) * c)) break;
      }
    }
    return { ...p, free: full ? Math.min(1, gone / full) : 1 };
  }
}

/** A route as a curve that can be read at any distance along it. */
export class Course {
  readonly length: number;
  private d: number[] = [0];
  private p: number[];
  constructor(readonly route: BoatRoute) {
    this.p = route.line.map((v) => v / 2);
    for (let i = 2; i < this.p.length; i += 2) this.d.push(this.d[i / 2 - 1] + Math.hypot(this.p[i] - this.p[i - 2], this.p[i + 1] - this.p[i - 1]));
    this.length = this.d[this.d.length - 1];
  }
  at(s: number) {
    const { d, p } = this;
    let lo = 1, hi = d.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (d[m] < s) lo = m + 1; else hi = m; }
    const t = Math.min(1, Math.max(0, (s - d[lo - 1]) / (d[lo] - d[lo - 1] || 1))), i = lo * 2;
    return { x: p[i - 2] + (p[i] - p[i - 2]) * t, y: p[i - 1] + (p[i + 1] - p[i - 1]) * t };
  }
  /** Distance along the course of its closest point, for joining it part way. */
  join(x: number, y: number) {
    let best = Infinity, at = 0;
    for (let i = 0; i < this.d.length; i++) { const q = Math.hypot(this.p[i * 2] - x, this.p[i * 2 + 1] - y); if (q < best) { best = q; at = this.d[i]; } }
    return at;
  }
}
