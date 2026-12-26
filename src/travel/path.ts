import type { Body, Context, Route } from './types';

const STEP = 2;
/** On roads for this many metres a second no bend is tighter than one in 70 m. */
const FAST = 19, BEND = 1 / 70;

/** A route made ready to ride: evenly spaced, with rounded corners and a speed for every point. */
export class Path {
  readonly length: number;
  /** Metres along the points of the route, before the corners were rounded. */
  readonly total: number;
  readonly n: number;
  private x: Float32Array; private y: Float32Array; private s: Float32Array; private v: Float32Array;
  private side: Float32Array; private level: Uint8Array; private up: Float32Array; private down: Float32Array; private cover: Uint8Array;
  private limit: Float32Array; private name: Uint16Array;
  readonly stops: { s: number; name: string; wait: number; code?: string }[];

  constructor(readonly route: Route, body: Body) {
    const p = route.points, at: number[] = [0];
    for (let i = 2; i < p.length; i += 2) at.push(at[at.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
    const total = (this.total = at[at.length - 1]), n = (this.n = Math.max(2, Math.ceil(total / STEP) + 1)), step = total / (n - 1);
    let X = new Float32Array(n), Y = new Float32Array(n);
    this.limit = new Float32Array(n); this.name = new Uint16Array(n); this.side = new Float32Array(n); this.level = new Uint8Array(n); this.up = new Float32Array(n).fill(-1); this.down = new Float32Array(n); this.cover = new Uint8Array(n).fill(255);
    const names = route.names ?? [];
    for (let i = 0, k = 0, m = 0; i < n; i++) {
      const d = Math.min(total, i * step);
      while (k < at.length - 2 && at[k + 1] < d) k++;
      const f = (d - at[k]) / (at[k + 1] - at[k] || 1);
      X[i] = p[k * 2] + (p[k * 2 + 2] - p[k * 2]) * f; Y[i] = p[k * 2 + 1] + (p[k * 2 + 3] - p[k * 2 + 1]) * f;
      this.limit[i] = route.limits?.[k] || 0;
      this.side[i] = route.side?.[k] ?? 0; this.level[i] = route.levels?.[k] ?? 0;
      // Between a path and a road the height is the path's own up to the joint
      if (route.up?.length && route.up[k] >= 0) this.up[i] = route.up[k] + (Math.max(0, route.up[k + 1]) - route.up[k]) * f;
      if (route.down) { this.down[i] = route.down[k] + (route.down[k + 1] - route.down[k]) * f; this.cover[i] = route.cover?.[k] ?? 255; }
      while (m < names.length - 1 && names[m + 1][0] <= k) m++;
      this.name[i] = m;
    }
    // Round the corners. Long vehicles need more room.
    const r = Math.max(1, Math.round(body.wheelbase / STEP));
    for (let pass = 0; pass < 3; pass++) {
      const A = new Float32Array(n), B = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const w = Math.min(r, i, n - 1 - i);
        let a = 0, b = 0;
        for (let j = i - w; j <= i + w; j++) { a += X[j]; b += Y[j]; }
        A[i] = a / (2 * w + 1); B[i] = b / (2 * w + 1);
      }
      X = A; Y = B;
    }
    // Corners that the front wheel cannot turn into are drawn wider, until it can, and so are kinks in the mapped line of an expressway
    if (route.trip) {
      const wheel = Math.tan(body.steer * 0.8) / body.wheelbase;
      // After the first pass only what moved can have changed
      let look: Iterable<number> = X.keys();
      for (let pass = 0; pass < 80; pass++) {
        const tight = new Set<number>(), reach = 3 + (pass >> 3);
        for (const i of look) {
          if (i < 1 || i > n - 2) continue;
          const turn = Math.abs(wrap(Math.atan2(X[i + 1] - X[i], Y[i + 1] - Y[i]) - Math.atan2(X[i] - X[i - 1], Y[i] - Y[i - 1])));
          if (turn > ((this.limit[i] >= FAST ? BEND : wheel) * Math.hypot(X[i + 1] - X[i - 1], Y[i + 1] - Y[i - 1])) / 2) for (let j = Math.max(1, i - reach); j <= Math.min(n - 2, i + reach); j++) tight.add(j);
        }
        if (!tight.size) break;
        const next = new Set<number>();
        for (const j of tight) next.add(j - 1).add(j).add(j + 1);
        look = next;
        for (const j of tight) { X[j] = (X[j - 1] + 2 * X[j] + X[j + 1]) / 4; Y[j] = (Y[j - 1] + 2 * Y[j] + Y[j + 1]) / 4; }
      }
    }
    this.x = X; this.y = Y;
    this.s = new Float32Array(n);
    for (let i = 1; i < n; i++) this.s[i] = this.s[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
    this.length = this.s[n - 1];
    this.stops = (route.stops ?? []).map(({ at: d, ...o }) => ({ ...o, s: this.s[Math.max(0, Math.min(n - 1, Math.round(d / step)))] })).sort((a, b) => a.s - b.s);
    // Comfortable speed in bends, then brake early enough to reach it
    const v = (this.v = new Float32Array(n)), k = 3;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - k), b = Math.min(n - 1, i + k);
      const t1 = Math.atan2(X[i] - X[a], Y[i] - Y[a]), t2 = Math.atan2(X[b] - X[i], Y[b] - Y[i]);
      const turn = a === i || b === i ? 0 : Math.abs(wrap(t2 - t1)) / Math.max(1, (this.s[b] - this.s[a]) / 2);
      v[i] = Math.min(this.limit[i] ? Math.min(this.limit[i], body.maxSpeed) : route.speed, Math.sqrt((body.grip * 0.45) / Math.max(turn, 1e-4)));
      if (route.speed < 9) v[i] = Math.min(v[i], route.speed);
    }
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * body.brake * 0.35 * (this.s[i + 1] - this.s[i])));
  }

  private find(s: number) {
    let lo = 1, hi = this.n - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.s[m] < s) lo = m + 1; else hi = m; }
    return lo;
  }
  at(s: number) {
    s = Math.max(0, Math.min(this.length, s));
    const i = this.find(s), f = (s - this.s[i - 1]) / (this.s[i] - this.s[i - 1] || 1);
    return { x: this.x[i - 1] + (this.x[i] - this.x[i - 1]) * f, y: this.y[i - 1] + (this.y[i] - this.y[i - 1]) * f, max: this.v[i - 1] + (this.v[i] - this.v[i - 1]) * f, limit: this.limit[i], name: this.route.names?.[this.name[i]]?.[1], level: this.route.levels ? this.level[i] : undefined };
  }
  /** Position and direction of a craft whose axles both sit on the line. */
  pose(s: number, wheelbase: number) {
    const a = this.at(s - wheelbase / 2), b = this.at(s + wheelbase / 2), c = this.at(s);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, heading: Math.atan2(b.x - a.x, b.y - a.y), max: c.max, limit: c.limit, name: c.name, level: c.level };
  }
  /** The middle line of the road at s, of which the route may keep to one side. */
  middle(s: number) { const p = this.pose(s, 2), { side } = this.below(s); return { x: p.x + Math.cos(p.heading) * side, y: p.y - Math.sin(p.heading) * side, heading: p.heading }; }
  /** How far the road is below the street at s, and what is overhead. */
  below(s: number) { const i = this.find(Math.max(0, Math.min(this.length, s))), f = Math.max(0, Math.min(1, (s - this.s[i - 1]) / (this.s[i] - this.s[i - 1] || 1))); return { down: this.down[i - 1] + (this.down[i] - this.down[i - 1]) * f, cover: this.cover[i], side: this.side[i] }; }
  /** Drawn height of the road at s, up on the flyover where the route takes it. */
  surface(s: number, ctx: Pick<Context, 'ground' | 'deck'>) {
    // Half a long vehicle can stand past an end of the line, which has no direction there
    s = Math.max(0, Math.min(this.length, s));
    const i = this.find(s), p = this.at(s), a = this.at(s - 3), b = this.at(s + 3), dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    // Decks are level from side to side, so measure in the middle of the road
    const x = p.x + (dy / l) * this.side[i], y = p.y - (dx / l) * this.side[i], level = this.level[i];
    if (this.up[i - 1] >= 0 && this.up[i] >= 0) { const f = Math.max(0, Math.min(1, (s - this.s[i - 1]) / (this.s[i] - this.s[i - 1] || 1))); return ctx.ground(p.x, p.y) + this.up[i - 1] + (this.up[i] - this.up[i - 1]) * f; }
    const { down } = this.below(s);
    if (down > 0.01) return ctx.ground(p.x, p.y) - down;
    const lift = ctx.deck(x, y, dx, dy, level) || (level ? ctx.deck(x, y, dx, dy, 0) : 0);
    return lift ? ctx.ground(x, y) + lift : ctx.ground(p.x, p.y);
  }
  /** The same place in metres along the points of the route. */
  raw(s: number) { const i = this.find(Math.max(0, Math.min(this.length, s))), f = Math.max(0, Math.min(1, (s - this.s[i - 1]) / (this.s[i] - this.s[i - 1] || 1))); return ((i - 1 + f) * this.total) / (this.n - 1); }
  nearest(x: number, y: number, from = 0, to = Infinity) {
    let best = Infinity, s = 0;
    for (let i = from > 0 ? this.find(Math.min(from, this.length)) : 0; i < this.n && this.s[i] <= to; i++) { const d = (this.x[i] - x) ** 2 + (this.y[i] - y) ** 2; if (d < best) { best = d; s = this.s[i]; } }
    return { s, distance: Math.sqrt(best) };
  }
}

/** Brings an angle into -π..π. */
export const wrap = (a: number) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };
