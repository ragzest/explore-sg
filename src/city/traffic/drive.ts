import type { Sections } from '../../data/schema';
import { signal } from '../../engine/signals';
import { F, type Edge, type Network } from '../../travel/network';

export interface LaneSet { /** Metres left of the centre line, for lanes that run with it and against it. The leftmost lane of the traffic comes first. */ ahead: number[]; back: number[]; stops: { at: number; way: number; group: number; phase: number }[] }

/** Unpacks a lanes file: a lane set per edge of the nav tile with the same name. */
export function readLanes(s: Sections): LaneSet[] {
  const out: LaneSet[] = [];
  let c = 0;
  const take = (n: number) => Array.from({ length: n }, () => (s.off[c++] - 128) / 10);
  for (let i = 0; i < s.n.length; i += 2) out.push({ ahead: take(s.n[i]), back: take(s.n[i + 1]), stops: [] });
  for (let i = 0; i < s.stop_e.length; i++) out[s.stop_e[i]].stops.push({ at: s.stop_at[i] / 10, way: s.stop_way[i] ? 1 : -1, group: s.stop_group[i], phase: s.stop_phase[i] });
  return out;
}

export interface Kind { name: string; length: number; /** Share of traffic. */ share: number; /** Top speed, m/s. */ top: number; /** Highest road class it uses, 6 being service roads. */ least: number }
/** Something to brake for: the rider, or another vehicle. */
export interface Thing { x: number; y: number; heading: number; speed: number; length: number; /** Somebody on foot: brake for them whichever way they face. */ afoot?: boolean }
interface Leg { e: Edge; way: number; lane: number; from: number }
export interface Vehicle extends Thing {
  kind: number; tone: number; pitch: number; z: number; braking: boolean; age: number;
  /** Metres driven, for turning the wheels. */
  run: number;
  /** The road ahead as x, y, height above the sea, distance and speed limit at each point. */
  path: number[]; s: number; at: number;
  stops: { at: number; group: number; phase: number }[];
  next: Leg | null; rx: number; ry: number; still: number; gap: number; lead: number; pace: number;
}
const W = 5;
/** How far ahead vehicles look for lanes that join theirs: so many points, so many metres apart. */
const AHEAD = 8, STEP = 2.5;

export interface Land { ground(x: number, y: number): number; deck(x: number, y: number, dx: number, dy: number, level: number): number }

/** Vehicles that keep to the surveyed lanes, follow one another and stop at red lights. Positions are scene metres. */
export class Traffic {
  readonly all: Vehicle[] = [];
  private lanes = new Map<string, LaneSet[] | null>();
  private near: { e: Edge; set: LaneSet; weight: number }[] = [];
  private total = 0; private room = 0; private look = 0; private turn = 0; private fresh = true;

  constructor(private net: Network, private land: Land, private kinds: Kind[], private load: (key: string) => Promise<Sections>, private random: () => number = Math.random) {}

  /** The lanes of an edge, or null while their file is on its way. */
  lanesOf(e: Edge): LaneSet | null {
    const [key, i] = e.id.split(':'), have = this.lanes.get(key);
    if (have === undefined) { this.lanes.set(key, null); void this.load(key).then((s) => { this.lanes.set(key, readLanes(s)); }).catch(() => {}); }
    return have?.[Number(i)] ?? null;
  }
  give(key: string, sets: LaneSet[]) { this.lanes.set(key, sets); }
  clear() { this.all.length = 0; this.near = []; this.look = 0; this.fresh = true; }

  /** `most` vehicles within `reach` metres of a point. `others` are things to brake for. */
  update(dt: number, time: number, x: number, y: number, reach: number, most: number, others: Thing[] = []) {
    if ((this.look -= dt) <= 0) { this.look = 1.5; this.survey(x, y, reach); }
    for (let i = this.all.length - 1; i >= 0; i--) {
      const v = this.all[i], d = Math.hypot(v.x - x, v.y - y);
      if (d > reach * 1.2 || !this.drive(v, dt, time, others) || (v.still > 60 && d > 120)) this.all.splice(i, 1);
    }
    const want = Math.min(most, Math.round(this.room));
    // The first cars may appear anywhere; later ones only join far from the rider
    for (let k = this.fresh ? want * 3 : 4; k > 0 && this.all.length < want; k--) this.spawn(x, y, this.fresh ? 12 : reach * 0.6);
    if (this.near.length) this.fresh = false;
    this.turn++;
  }

  private survey(x: number, y: number, reach: number) {
    this.near = []; this.total = this.room = 0;
    for (const e of this.net.edges.values()) {
      if (!(e.flags & F.CAR) || e.cls > 6) continue;
      const m = (e.p.length >> 2) * 2, long = e.d[e.d.length - 1];
      if (Math.hypot(e.p[m] - x, e.p[m + 1] - y) > reach + long / 2 || long < 12) continue;
      const set = this.lanesOf(e), n = set ? set.ahead.length + set.back.length : 0;
      if (!set || !n) continue;
      // Metres of lane per vehicle
      const weight = (long * n) / (e.cls <= 1 ? 36 : e.cls <= 3 ? 30 : e.cls === 4 ? 42 : e.cls === 5 ? 140 : 900);
      this.near.push({ e, set, weight }); this.total += weight; this.room += weight;
    }
  }

  private spawn(x: number, y: number, away: number) {
    let r = this.random() * this.total, pick = this.near[0];
    for (const n of this.near) { pick = n; if ((r -= n.weight) <= 0) break; }
    if (!pick) return;
    const { e, set } = pick, all = set.ahead.length + set.back.length, i = Math.floor(this.random() * all), way = i < set.ahead.length ? 1 : -1, lane = way > 0 ? i : i - set.ahead.length;
    const long = e.d[e.d.length - 1], from = this.random() * long * 0.75, kind = this.kind(e.cls), o = (way > 0 ? set.ahead : set.back)[lane];
    const at = point(e, way, from), px = at.x - at.dy * way * o, py = at.y + at.dx * way * o;
    if (Math.hypot(px - x, py - y) < away || this.all.some((v) => Math.hypot(v.x - px, v.y - py) < 9 + (v.length + this.kinds[kind].length) / 2)) return;
    const v: Vehicle = { kind, tone: this.random(), pitch: 0, z: 0, x: px, y: py, heading: Math.atan2(at.dx, at.dy), speed: (e.limit / 3.6) * 0.6, length: this.kinds[kind].length, braking: false, age: 0, run: 0, path: [], s: 0, at: 0, stops: [], next: { e, way, lane, from }, rx: 0, ry: 0, still: 0, gap: Infinity, lead: 0, pace: 0.82 + this.random() * 0.24 };
    this.extend(v);
    if (v.path.length < W * 2) return;
    if (v.stops.length && v.stops[0].at - v.s < 32) return; // too late to brake for a red light
    v.rx = v.path[0] - Math.sin(v.heading) * v.length * 0.6; v.ry = v.path[1] - Math.cos(v.heading) * v.length * 0.6;
    this.all.push(v);
  }
  private kind(cls: number) {
    for (let t = 0; t < 8; t++) {
      let r = this.random() * this.kinds.reduce((n, k) => n + k.share, 0);
      for (let i = 0; i < this.kinds.length; i++) if ((r -= this.kinds[i].share) <= 0) { if (cls <= this.kinds[i].least) return i; break; }
    }
    return 0;
  }

  /** Adds the next road to the path, with a smooth bend into the one after it. */
  private extend(v: Vehicle) {
    const now = v.next;
    if (!now) return;
    const next = this.choose(v, now), long = now.e.d[now.e.d.length - 1], end = point(now.e, now.way, long);
    let trim = 0, start = null as ReturnType<typeof point> | null, turn = 0;
    if (next) {
      start = point(next.e, next.way, 0); turn = angle(start.dx, start.dy, end.dx, end.dy);
      const a = Math.abs(turn), size = a < 0.15 ? 2 : a < 0.6 ? 6 : turn > 0 ? 11 : 8;
      trim = Math.min(size, long * 0.45); next.from = Math.min(size, next.e.d[next.e.d.length - 1] * 0.45);
    }
    const set = this.lanesOf(now.e)!, off = (now.way > 0 ? set.ahead : set.back)[now.lane], cap = (now.e.limit || 40) / 3.6, stop = Math.max(now.from + 0.5, long - trim);
    const base = this.tail(v) - now.from;
    for (let s = now.from, last = false; !last; s += 8) { if (s >= stop - 1) { s = stop; last = true; } this.add(v, now.e, now.way, s, off, cap); }
    for (const q of set.stops) if (q.way === now.way) { const at = q.way > 0 ? q.at : long - q.at; if (at > now.from - 2) v.stops.push({ at: base + Math.min(at, stop), group: q.group, phase: q.phase }); }
    v.next = next;
    if (!next || !start) return;
    const to = this.lanesOf(next.e)!, o2 = (next.way > 0 ? to.ahead : to.back)[next.lane], a = point(now.e, now.way, stop), b = point(next.e, next.way, next.from);
    const ax = a.x - a.dy * now.way * off, ay = a.y + a.dx * now.way * off, bx = b.x - b.dy * next.way * o2, by = b.y + b.dx * next.way * o2;
    const k = Math.hypot(bx - ax, by - ay) * 0.45, n = Math.abs(turn) > 0.3 ? 8 : 3, slow = Math.abs(turn) > 0.5 ? 5.5 : Math.abs(turn) > 0.25 ? 9 : cap;
    const za = v.path[v.path.length - W + 2], zb = this.height(next.e, b, bx, by);
    for (let i = 1; i < n; i++) {
      const t = i / n, u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t;
      this.push(v, c0 * ax + c1 * (ax + a.dx * k) + c2 * (bx - b.dx * k) + c3 * bx, c0 * ay + c1 * (ay + a.dy * k) + c2 * (by - b.dy * k) + c3 * by, za + (zb - za) * t, Math.min(cap, slow));
    }
  }
  private tail(v: Vehicle) { return v.path.length ? v.path[v.path.length - W + 3] : 0; }
  private push(v: Vehicle, x: number, y: number, z: number, cap: number) {
    const n = v.path.length;
    v.path.push(x, y, z, n ? v.path[n - W + 3] + Math.hypot(x - v.path[n - W], y - v.path[n - W + 1]) : 0, cap);
  }
  private add(v: Vehicle, e: Edge, way: number, s: number, off: number, cap: number) {
    const p = point(e, way, s), x = p.x - p.dy * way * off, y = p.y + p.dx * way * off;
    this.push(v, x, y, this.height(e, p, x, y), cap);
  }
  private height(e: Edge, c: { x: number; y: number; dx: number; dy: number }, x: number, y: number) {
    const level = e.flags & F.BRIDGE ? Math.max(1, e.level) : Math.max(0, e.level), lift = this.land.deck(c.x, c.y, c.dx, c.dy, level) || (level ? this.land.deck(c.x, c.y, c.dx, c.dy, 0) : 0);
    return lift ? this.land.ground(c.x, c.y) + lift : this.land.ground(x, y);
  }

  private choose(v: Vehicle, now: Leg): Leg | null {
    const { e, way, lane } = now, node = way > 0 ? e.b : e.a, end = point(e, way, e.d[e.d.length - 1]), set = this.lanesOf(e)!, n = (way > 0 ? set.ahead : set.back).length;
    const list: { leg: Leg; w: number; turn: number }[] = [];
    let sum = 0;
    for (const o of this.net.at.get(node) ?? []) {
      if (o === e || !(o.flags & F.CAR) || o.cls > Math.max(5, this.kinds[v.kind].least)) continue;
      const w = o.a === node ? 1 : -1;
      if (!(o.flags & (w > 0 ? F.FWD : F.BACK))) continue;
      const to = this.lanesOf(o), many = to ? (w > 0 ? to.ahead : to.back).length : 0;
      if (!to || !many) continue;
      const p = point(o, w, 0), turn = angle(p.dx, p.dy, end.dx, end.dy), a = Math.abs(turn);
      if (a > 2.5) continue;
      // Turn left from the left lane and right from the right one
      const fits = a < 0.5 || n < 2 ? 1 : turn > 0 ? (lane === n - 1 ? 1 : 0.03) : lane === 0 ? 1 : 0.03;
      const weight = (a < 0.5 ? 1 : 0.35) * fits * (o.cls === 6 ? 0.04 : o.cls > e.cls + 2 ? 0.25 : 1);
      list.push({ leg: { e: o, way: w, lane: 0, from: 0 }, w: weight, turn }); sum += weight;
    }
    let r = this.random() * sum;
    const got = list.find((l) => (r -= l.w) <= 0) ?? list[0];
    if (!got) return null;
    const { leg, turn } = got, to = this.lanesOf(leg.e)!, offs = leg.way > 0 ? to.ahead : to.back;
    if (Math.abs(turn) > 0.5) leg.lane = turn > 0 ? offs.length - 1 : 0;
    else {
      const off = (way > 0 ? set.ahead : set.back)[lane], x = end.x - end.dy * way * off, y = end.y + end.dx * way * off, p = point(leg.e, leg.way, 0);
      let best = Infinity;
      offs.forEach((o, i) => { const d = Math.hypot(p.x - p.dy * leg.way * o - x, p.y + p.dx * leg.way * o - y); if (d < best) { best = d; leg.lane = i; } });
    }
    return leg;
  }

  /** Moves one vehicle. False when it has run out of road. */
  private drive(v: Vehicle, dt: number, time: number, others: Thing[]) {
    v.age += dt;
    while (v.next && this.tail(v) - v.s < 70) { const n = v.path.length; this.extend(v); if (v.path.length === n) break; }
    // Forget the road behind
    while (v.at > 12) { v.path.splice(0, W * 8); v.at -= 8; }
    if ((this.turn + v.kind + Math.floor(v.tone * 97)) % 3 === 0 || v.age < 0.1) this.watch(v, others);
    const P = v.path, top = this.kinds[v.kind].top;
    let want = Math.min(top, P[v.at * W + 4] * v.pace);
    for (let i = v.at + 1; i * W < P.length; i++) { const d = P[i * W + 3] - v.s; if (d > 60) break; want = Math.min(want, Math.sqrt((P[i * W + 4] * v.pace) ** 2 + 3.2 * Math.max(0, d))); }
    let gap = v.gap, lead = v.lead;
    while (v.stops.length && v.stops[0].at < v.s + v.length * 0.1) v.stops.shift();
    for (const q of v.stops) {
      const d = q.at - v.s - v.length * 0.2; // the nose is ahead of the front wheels
      if (d > 80) break;
      if (signal(time, q.group, q.phase) > 0 && d > (v.speed * v.speed) / 9 - 1 && d < gap) { gap = Math.max(0.1, d); lead = 0; }
    }
    if (!v.next) gap = Math.min(gap, Math.max(0.1, this.tail(v) - v.s + 3));
    // Intelligent driver model
    const close = v.speed - lead, hope = 2 + Math.max(0, v.speed * 1.25 + (v.speed * close) / 4.2);
    const a = 1.9 * (1 - (v.speed / Math.max(want, 0.5)) ** 4 - (gap < 100 ? (hope / Math.max(gap, 0.3)) ** 2 : 0));
    const go = Math.max(-7, Math.min(1.9, a));
    v.braking = go < -0.7 || (v.speed < 0.3 && gap < 6);
    v.speed = Math.max(0, v.speed + go * dt);
    v.still = v.speed < 0.2 ? v.still + dt : 0;
    v.gap -= Math.max(0, close) * dt;
    v.s += v.speed * dt; v.run += v.speed * dt;
    while ((v.at + 2) * W < P.length && P[(v.at + 1) * W + 3] < v.s) v.at++;
    const i = v.at * W, l = P[i + 8] - P[i + 3] || 1, t = (v.s - P[i + 3]) / l;
    if (t > 1.0001 && (v.at + 2) * W >= P.length) return false;
    const fx = P[i] + (P[i + 5] - P[i]) * t, fy = P[i + 1] + (P[i + 6] - P[i + 1]) * t, fz = P[i + 2] + (P[i + 7] - P[i + 2]) * t;
    // The back wheels are towed by the front ones, which gives a natural line through bends
    const base = v.length * 0.6, dx = fx - v.rx, dy = fy - v.ry, d = Math.hypot(dx, dy) || 1;
    v.rx = fx - (dx / d) * base; v.ry = fy - (dy / d) * base;
    v.heading = Math.atan2(dx, dy); v.x = (fx + v.rx) / 2; v.y = (fy + v.ry) / 2;
    const slope = (P[i + 7] - P[i + 2]) / l;
    v.pitch += (Math.atan(slope) - v.pitch) * Math.min(1, dt * 6); v.z = fz - (slope * base) / 2;
    return true;
  }
  private watch(v: Vehicle, others: Thing[]) {
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    v.gap = Infinity; v.lead = 0;
    const see = (o: Thing) => {
      const dx = o.x - v.x, dy = o.y - v.y, f = dx * s + dy * c;
      if (f < 0.5 || f > 60) return;
      if (o.afoot && f > 30) return;
      const side = Math.abs(dx * c - dy * s), same = Math.sin(o.heading) * s + Math.cos(o.heading) * c;
      if (side > 1.4 + 0.012 * f || !o.afoot && same < (f < 14 ? -0.2 : 0.4)) return;
      const gap = f - (v.length + o.length) / 2;
      if (gap < v.gap) { v.gap = Math.max(0.1, gap); v.lead = o.afoot ? 0 : Math.max(0, o.speed * same); }
    };
    for (const o of this.all) if (o !== v) see(o);
    others.forEach(see);
    this.merge(v);
  }
  /** Where two lanes join, whoever is nearer to the spot goes first and the other falls in behind. */
  private merge(v: Vehicle) {
    let mine: number[] | null = null;
    for (const o of this.all) {
      if (o === v || Math.hypot(o.x - v.x, o.y - v.y) > 26) continue;
      mine ??= this.ahead(v);
      const its = this.ahead(o);
      for (let i = 0; i < AHEAD; i++) {
        let j = 0;
        while (j < AHEAD && Math.hypot(mine[i * 4] - its[j * 4], mine[i * 4 + 1] - its[j * 4 + 1]) > 1.6) j++;
        if (j === AHEAD) continue;
        const same = mine[i * 4 + 2] * its[j * 4 + 2] + mine[i * 4 + 3] * its[j * 4 + 3];
        // One that waits farther back, at a red light, does not count
        if (same > 0.7 && (j < i || (j === i && o.tone > v.tone)) && (j === 0 || o.speed > 0.5)) {
          const gap = Math.max(0.1, (i - j) * STEP - (v.length + o.length) / 2);
          if (gap < v.gap) { v.gap = gap; v.lead = o.speed * same; }
        }
        break;
      }
    }
  }
  /** Points and directions every few metres along the way of a vehicle. */
  private ahead(v: Vehicle) {
    const P = v.path, out: number[] = [];
    for (let k = 0, i = v.at; k < AHEAD; k++) {
      const s = v.s + k * STEP;
      while ((i + 2) * W < P.length && P[(i + 1) * W + 3] < s) i++;
      const a = i * W, l = P[a + 8] - P[a + 3] || 1, t = Math.min(1, (s - P[a + 3]) / l), dx = (P[a + 5] - P[a]) / l, dy = (P[a + 6] - P[a + 1]) / l;
      out.push(P[a] + dx * l * t, P[a + 1] + dy * l * t, dx, dy);
    }
    return out;
  }
}

/** Point and direction of travel at a distance along an edge, counted from the end where the traffic enters. */
function point(e: Edge, way: number, s: number) {
  const { p, d } = e, at = way > 0 ? s : d[d.length - 1] - s;
  let i = 1;
  while (i < d.length - 1 && d[i] < at) i++;
  const l = d[i] - d[i - 1] || 1, t = Math.max(0, Math.min(1, (at - d[i - 1]) / l)), dx = p[i * 2] - p[i * 2 - 2], dy = p[i * 2 + 1] - p[i * 2 - 1], n = (Math.hypot(dx, dy) || 1) * way;
  return { x: p[i * 2 - 2] + dx * t, y: p[i * 2 - 1] + dy * t, dx: dx / n, dy: dy / n };
}
/** Turn from the second direction to the first, positive to the right. */
function angle(ax: number, ay: number, bx: number, by: number) { return Math.atan2(ax * by - ay * bx, ax * bx + ay * by); }
