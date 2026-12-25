import type { Body, Pose } from './types';

/** Something a rider cannot pass: an upright box around a point, in scene metres. Heights count from the ground. */
export interface Solid {
  x: number; y: number; /** radians clockwise from north */ heading: number;
  /** Across the heading and along it. */
  w: number; l: number;
  z0: number; z1: number;
}
/** Lower than this rolls over it, and anything that starts above the tallest vehicle is passed under. */
export const STEP = 0.35, HEAD = 1.75;
const TALLEST = 3.2, CELL = 25;
export const matters = (z0: number, z1: number) => z0 < TALLEST && z1 > STEP;

/**
 * Everything solid that stands near the camera. Parts of the city add to it: shapes made with a Builder are found by
 * themselves, other models put a list of Solid in `userData.solids` of the object they return from block(), and things that
 * move give a function to `moving`. Roads already keep clear of buildings and water, so those are not in here.
 */
export class Solids {
  private cells = new Map<string, Set<Solid>>();
  /** Asked for the solids within a few dozen metres of a point, whenever a rider moves. */
  readonly moving = new Set<(x: number, y: number) => Iterable<Solid>>();
  size = 0;

  /** Returns the function that takes them away again. */
  add(list: Iterable<Solid>) {
    const mine: [Set<Solid>, Solid][] = [];
    let n = 0;
    for (const s of list) {
      if (!matters(s.z0, s.z1)) continue;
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
  /** Solids whose box may come within `reach` of a point. */
  near(x: number, y: number, reach: number) {
    const out = new Set<Solid>();
    for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) for (let j = Math.floor((y - reach) / CELL); j <= Math.floor((y + reach) / CELL); j++) for (const s of this.cells.get(`${i}_${j}`) ?? []) out.add(s);
    for (const f of this.moving) for (const s of f(x, y)) if (Math.hypot(s.x - x, s.y - y) < reach + (s.w + s.l) / 2) out.add(s);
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
