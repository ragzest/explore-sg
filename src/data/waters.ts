import { loadContainer } from './container';
import type { Sections } from './schema';

export type BoatKind = 'bumboat' | 'launch' | 'electric';
export interface WaterArea { id: string; name: string; boat: BoatKind; x0: number; y1: number; cell: number; w: number; h: number; km2: number; names: string[] }
export interface BoatPlace { id: string; name: string; area: string; x: number; y: number }
/** `line` is x, y pairs in half metres, x east and y north. `mapped` routes follow a ferry line in OpenStreetMap. */
export interface BoatRoute { id: string; name: string; note: string; area: string; boat: BoatKind; mapped: boolean; km: number; clear: number; stops: [string, number][]; line: number[] }
/** An invented ship in a real anchorage. */
export interface AnchoredShip { kind: string; x: number; y: number; heading: number; size: number }
/** A closed line for other boats, x and y in tenths of a metre. It keeps to starboard of the guided route with the same id. */
export interface BoatLane { id: string; boat: BoatKind; line: number[] }
export interface WatersMeta { step: number; areas: WaterArea[]; places: BoatPlace[]; routes: BoatRoute[]; ships: AnchoredShip[]; lanes: BoatLane[] }

/** Hull size in metres: half length and half beam. */
export interface Hull { length: number; beam: number }
export interface Pose { x: number; y: number; heading: number }

/** Grid nodes per cell of the name and reason maps. Keep in step with COARSE in pipeline/waters.py */
const COARSE = 5;
/** Keep in step with SOLID, TOO_SHALLOW, PROHIBITED, BORDER and SHIP in pipeline/waters.py */
const WHY = [undefined, undefined, 'Reef or mudflat, too shallow', 'Military waters, keep clear', 'Edge of Singapore waters', 'Ship at anchor, keep clear'];
/** Points checked along the hull, from bow to stern. The middle comes last, so it has the final say. */
const ALONG = [1, -1, 0.5, -0.5, 0];
const NEAR = [[0, 0], [1, 0], [0, 1], [1, 1]] as const;

/** Where boats may go. Made by pipeline/waters.py: each area is a grid of metres of clear water around every node. */
export class Waters {
  private grids: Uint8Array[];
  private names: Uint8Array[];
  private reasons: Uint8Array[];

  constructor(readonly meta: WatersMeta, s: Sections) {
    this.grids = meta.areas.map(({ w }, i) => {
      const d = s[`m${i}`], g = new Uint8Array(d.length);
      for (let k = 0; k < g.length; k++) g[k] = d[k] + (k >= w ? g[k - w] : 0); // stored as differences from the row above
      return g;
    });
    this.names = meta.areas.map((_, i) => s[`n${i}`] as Uint8Array); this.reasons = meta.areas.map((_, i) => s[`y${i}`] as Uint8Array);
  }

  /** Routes, places and ships, without the maps of the water. */
  static async meta(base: string) {
    const r = await fetch(`${base}waters.json`);
    if (!r.ok) throw new Error(`waters.json: HTTP ${r.status}`);
    return r.json() as Promise<WatersMeta>;
  }
  /** Set once the maps are here. */
  static ready?: Waters;
  private static loading?: Promise<Waters>;
  static load(base: string) {
    return Waters.loading ??= Promise.all([Waters.meta(base), loadContainer(`${base}waters.bin`)]).then(([meta, s]) => (Waters.ready = new Waters(meta, s)), (e) => { Waters.loading = undefined; throw e; });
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

  /** Direction in which the water opens out, as a unit vector, or null where it is the same all round. */
  private open(area: number, x: number, y: number) {
    const a = this.meta.areas[area], g = this.grids[area], u = (x - a.x0) / a.cell, v = (a.y1 - y) / a.cell, j = Math.floor(u), i = Math.floor(v);
    // A wider window than one cell, so the banks feel smooth
    const at = (c: number, r: number) => g[Math.min(a.h - 1, Math.max(0, r)) * a.w + Math.min(a.w - 1, Math.max(0, c))];
    let dx = 0, dy = 0;
    for (let k = -1; k <= 2; k++) { dx += at(j + 2, i + k) + at(j + 1, i + k) - at(j, i + k) - at(j - 1, i + k); dy += at(j + k, i - 1) + at(j + k, i) - at(j + k, i + 1) - at(j + k, i + 2); }
    const l = Math.hypot(dx, dy);
    return l < 1 ? null : { x: dx / l, y: dy / l };
  }

  /** Smallest gap between the hull and anything solid or shallow, checked from bow to stern. Below 0 it overlaps. */
  gap(area: number, p: Pose, hull: Hull) {
    let least = Infinity;
    for (const t of ALONG) least = Math.min(least, this.clear(area, p.x + Math.sin(p.heading) * (hull.length - hull.beam) * t, p.y + Math.cos(p.heading) * (hull.length - hull.beam) * t) - hull.beam);
    return least;
  }

  /**
   * Where a hull that tries to reach `to` really ends up. Any part that would touch a bank is pushed back into open water.
   * The middle of the boat always has at least half a beam of clear water: if no such place is found, the boat stays put.
   * `bank` is the direction towards open water where it was pushed.
   */
  settle(area: number, from: Pose, to: Pose, hull: Hull): { x: number; y: number; bank: { x: number; y: number } | null } {
    const p = { ...to }, sx = Math.sin(to.heading) * (hull.length - hull.beam), sy = Math.cos(to.heading) * (hull.length - hull.beam);
    let bank: { x: number; y: number } | null = null;
    for (let round = 0; round < 6; round++) {
      let moved = false;
      for (const t of ALONG) {
        const x = p.x + sx * t, y = p.y + sy * t, short = hull.beam - this.clear(area, x, y);
        if (short <= 0) continue;
        const n = this.open(area, x, y) ?? this.open(area, p.x, p.y);
        if (!n) continue;
        const push = Math.min(short, 0.35) + 0.01;
        p.x += n.x * push; p.y += n.y * push;
        bank = n; moved = true;
      }
      if (!moved) return { x: p.x, y: p.y, bank };
    }
    return this.clear(area, p.x, p.y) >= hull.beam ? { x: p.x, y: p.y, bank } : { x: from.x, y: from.y, bank };
  }

  private coarse(list: Uint8Array[], area: number, x: number, y: number) {
    const a = this.meta.areas[area], j = Math.floor(((x - a.x0) / a.cell + 0.5) / COARSE), i = Math.floor(((a.y1 - y) / a.cell + 0.5) / COARSE), w = Math.ceil(a.w / COARSE);
    return i < 0 || j < 0 || j >= w ? 0 : list[area][i * w + j] ?? 0;
  }
  /** Name of the water at a point. */
  name(area: number, x: number, y: number) {
    const k = this.coarse(this.names, area, x, y), a = this.meta.areas[area];
    // Water without a mapped name of its own belongs to one of the two straits
    return k || a.id !== 'sea' ? a.names[k] : y > 0 || (x < -21000 && y > -9000) ? 'Johor Strait' : 'Singapore Strait';
  }
  /** Why a boat may not be at a point, when that is something other than land. */
  why(area: number, x: number, y: number): string | undefined { return WHY[this.coarse(this.reasons, area, x, y)]; }
}
