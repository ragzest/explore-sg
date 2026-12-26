import type { Body, Pose } from './types';

/** Something a rider cannot pass: an upright box around a point, in scene metres. Heights count from the ground. */
export interface Solid {
  x: number; y: number; /** radians clockwise from north */ heading: number;
  /** Across the heading and along it. */
  w: number; l: number;
  z0: number; z1: number;
  /** Over a path that is up on a bridge. Nobody runs into it, but the camera stays below. */
  roof?: boolean;
}
/** Where a guided trip is about to go, and the answer of the traffic to that. There is one judge of who goes first, so nobody waits for each other. */
export interface Way {
  /** From the nose on, `step` metres apart: x, y, direction, rank. A higher rank gives way. */
  way: Float32Array; step: number;
  /** Metres from the nose to where it stops anyway, for a red light or at a stop. */
  held: number;
  /** Written by the traffic: metres to keep to whoever goes first, and how fast that one drives. */
  gap: number; lead: number;
}
/** Points in a Way, and numbers for each. */
export const AHEAD = 15, Q = 5;
/** Something solid that moves, or that could, such as a parked car. */
export interface Mover extends Solid {
  /** The same one keeps the same id. The user's own vehicle is 'me'. */
  id: unknown;
  kind: 'car' | 'bus' | 'cycle' | 'person' | 'boat' | 'train' | 'plane';
  /** Metres a second along the heading. */
  speed: number;
  /** Stands here for good, so go round it. Anything else that stands still is waiting. */
  parked?: boolean;
  /** On a guided trip. */
  plan?: Way;
  /** Part of the traffic, which settles with a `plan` who goes first. */
  settles?: boolean;
}
/** Hands over whatever it moves within `reach` metres of a point. It may use the same records again each time. */
export type Source = (x: number, y: number, reach: number, see: (m: Mover) => void) => void;
/** Lower than this rolls over it, and anything that starts above the tallest vehicle is passed under. */
export const STEP = 0.35, HEAD = 1.75;
const TALLEST = 3.2, CELL = 25, FARTHEST = 200;
export const matters = (z0: number, z1: number) => z0 < TALLEST && z1 > STEP;

/**
 * Everything solid that stands near the camera. Parts of the city add to it: shapes made with a Builder are found by
 * themselves, other models put a list of Solid in `userData.solids` of the object they return from block(), and things that
 * move give a function to `moving`, which is asked once a frame. Whoever moves reads them from `movers`. Roads already keep clear of buildings and water, so those are not in here.
 */
export class Solids {
  private cells = new Map<string, Set<Solid>>();
  readonly moving = new Set<Source>();
  /** Everything that moves around the camera, as it was in the last frame, with the user's own vehicle. */
  readonly movers: Mover[] = [];
  private see = (m: Mover) => { this.movers.push(m); };
  size = 0;

  /** Returns the function that takes them away again. */
  add(list: Iterable<Solid>) {
    const mine: [Set<Solid>, Solid][] = [];
    let n = 0;
    for (const s of list) {
      if (!s.roof && !matters(s.z0, s.z1)) continue;
      const r = Math.hypot(s.w, s.l) / 2;
      for (let i = Math.floor((s.x - r) / CELL); i <= Math.floor((s.x + r) / CELL); i++) for (let j = Math.floor((s.y - r) / CELL); j <= Math.floor((s.y + r) / CELL); j++) {
        const k = `${i}_${j}`;
        let c = this.cells.get(k);
        if (!c) this.cells.set(k, (c = new Set()));
        c.add(s); mine.push([c, s]);
      }
      n++;
    }
    this.size += n;
    return () => { for (const [c, s] of mine) c.delete(s); mine.length = 0; this.size -= n; n = 0; };
  }
  /** Asks everyone once a frame where their things are. */
  refresh(x: number, y: number, reach = 160) { this.movers.length = 0; for (const f of this.moving) f(x, y, reach, this.see); }
  /** Solids whose box may come within `reach` of a point, without the user's own vehicle. */
  near(x: number, y: number, reach: number) {
    const out = new Set<Solid>();
    // Nobody looks further ahead than this. A mistaken aim kilometres away once meant a search of a million squares a frame
    reach = Math.min(reach, FARTHEST);
    for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) for (let j = Math.floor((y - reach) / CELL); j <= Math.floor((y + reach) / CELL); j++) for (const s of this.cells.get(`${i}_${j}`) ?? []) out.add(s);
    for (const s of this.movers) if (s.id !== 'me' && Math.hypot(s.x - x, s.y - y) < reach + (s.w + s.l) / 2) out.add(s);
    return out;
  }
}
/** The one set that the city fills and the travel modes ask. */
export const solids = new Solids();

/** How far a round thing is inside a box, and the way out. */
function press(s: Solid, x: number, y: number, r: number) {
  const f = Math.sin(s.heading), c = Math.cos(s.heading), dx = x - s.x, dy = y - s.y, u = dx * c - dy * f, v = dx * f + dy * c, hw = s.w / 2, hl = s.l / 2;
  const nu = Math.max(-hw, Math.min(hw, u)), nv = Math.max(-hl, Math.min(hl, v)), d = Math.hypot(u - nu, v - nv);
  let pu: number, pv: number, deep: number;
  if (d > 1e-6) { if (d >= r) return null; deep = r - d; pu = (u - nu) / d; pv = (v - nv) / d; }
  else { const a = hw - Math.abs(u), b = hl - Math.abs(v); deep = r + Math.min(a, b); pu = a < b ? Math.sign(u) || 1 : 0; pv = a < b ? 0 : Math.sign(v) || 1; }
  return { deep, x: pu * c + pv * f, y: -pu * f + pv * c };
}
/** A vehicle as a row of circles from nose to tail. */
function discs(body: Body) {
  const r = body.width / 2, span = Math.max(0, body.length / 2 - r), n = Math.max(2, Math.ceil(span / r) + 1);
  return { r, at: Array.from({ length: n }, (_, i) => span * (1 - (2 * i) / (n - 1))) };
}
const moved = {} as Solid;
/** Where something that crosses the way will be after `t` seconds. What drives along it counts where it is, and keeps the one behind at a distance. */
export function later(s: Solid, heading: number, t: number): Solid {
  const v = (s as Partial<Mover>).speed;
  if (!v || Math.abs(Math.cos(s.heading - heading)) > 0.75) return s;
  const d = v * Math.min(3, t);
  return Object.assign(moved, s, { x: s.x + Math.sin(s.heading) * d, y: s.y + Math.cos(s.heading) * d });
}
/** The deepest a vehicle is inside any of these. */
export function depth(list: Iterable<Solid>, p: Pose, body: Body, wider = 0) {
  const { r, at } = discs(body), hx = Math.sin(p.heading), hy = Math.cos(p.heading);
  let deep = 0;
  for (const s of list) for (const a of at) deep = Math.max(deep, press(s, p.x + hx * a, p.y + hy * a, r + wider)?.deep ?? 0);
  return deep;
}
/**
 * Moves a vehicle out of what it ran into, so that it slides along the side of it. Things it is already well inside of do
 * not count: they arrived after the rider did, and nobody should be stuck in them.
 */
export function slide(list: Iterable<Solid>, from: Pose, to: Pose, body: Body) {
  const { r, at } = discs(body), hx = Math.sin(to.heading), hy = Math.cos(to.heading), hard = [...list].filter((s) => depth([s], from, body) < 0.3);
  let { x, y } = to;
  for (let k = 0; k < 4; k++) {
    let most: ReturnType<typeof press> = null;
    for (const s of hard) for (const a of at) { const p = press(s, x + hx * a, y + hy * a, r); if (p && p.deep > (most?.deep ?? 1e-4)) most = p; }
    if (!most) break;
    x += most.x * most.deep; y += most.y * most.deep;
  }
  return { x, y, hit: Math.hypot(x - to.x, y - to.y), hard };
}
