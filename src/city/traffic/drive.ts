import type { Sections } from '../../data/schema';
import { offset, readLanes, type LaneSet } from './lanes';
import { signal } from '../../engine/signals';
import { F, type Edge, type Network } from '../../travel/network';
import { ring } from '../../nav/turns';
import { AHEAD, Q, type Way } from '../../travel/solids';

export { offset, readLanes, type LaneSet } from './lanes';

export interface Kind { name: string; length: number; width: number; /** Share of traffic. */ share: number; /** May use bus lanes. */ bus?: boolean; /** Top speed, m/s. */ top: number; /** Highest road class it uses, 6 being service roads. */ least: number }
/** Something to brake for: the rider, or another vehicle. */
export interface Thing { x: number; y: number; heading: number; speed: number; length: number; width?: number; /** Somebody on foot. */ afoot?: boolean; /** Height above the sea. */ z?: number; /** The user. */ mine?: boolean; /** Where the user's guided trip is about to go. */ plan?: Way }
interface Place { x: number; y: number; dx: number; dy: number }
interface Leg { e: Edge; way: number; lane: number; from: number; /** Who gives way, for the first metres after a turn. */ yields?: number; /** The pieces of a junction between the last road and this one. */ over?: Edge[]; /** How far it has turned already, on a road so short that another turn would make it a U-turn. */ turned?: number }
export interface Vehicle extends Thing {
  kind: number; tone: number; pitch: number; z: number; braking: boolean; age: number;
  /** Metres driven, for turning the wheels. */
  run: number;
  /** The road ahead at each point: x, y, height above the sea, distance, speed limit, rank, metres of carriageway with lanes to the right and to the left, and 1 where a roof covers it. A higher rank gives way. */
  path: number[]; s: number; at: number;
  stops: { at: number; group: number; phase: number }[];
  /** Junctions ahead, from and to on the path. Nobody drives into one without room to leave it. */
  boxes: { from: number; to: number }[]; /** How far along its path the junction goes that it is in. */ in: number;
  next: Leg | null; rx: number; ry: number; still: number; gap: number; lead: number; /** Metres to something that stands in the way, not counting whom it lets go first. */ full: number; /** Metres to where it waits for somebody to cross. */ give: number; pace: number;
  /** Metres to the red light or the full junction it stops at. */
  held: number; /** It is a red light. */ red: boolean;
  /** Metres to the light where it will have to stand, red now or by the time it gets there. */ halt: number;
  /** Points along the way ahead, from the nose on: x, y, direction, rank. `step` metres apart. */
  way: Float32Array; step: number;
  /** Metres to the right of its lane now, and where it wants to be, while it passes something. */
  aside: number; want: number; /** What stands in its way and is no part of this traffic. */ by: Thing | null; /** In a tunnel or hall. */ below: boolean; /** Whom it waits for, and whether only out of courtesy: the road itself is free. */ after: Thing | null; polite: boolean; /** Until this time it goes before everybody. */ bold: number; /** No faster than this while it falls back beside something, to return behind it. */ cap: number;
}
const W = 9;
export const STRIDE = W;
/** How far a vehicle may leave the middle of its lane without using another. */
const SPARE = 0.4;
/** Metres to the side for each metre ahead. At walking pace drivers turn the wheel further, to get out from close behind something. */
const slant = (v: Vehicle) => 0.4 + 0.35 * Math.max(0, 1 - v.speed / 3);
/** Roads shorter than this are pieces of a junction, in metres. */
const SHORT = 16;

export interface Land { ground(x: number, y: number): number; deck(x: number, y: number, dx: number, dy: number, level: number): number; /** Metres a road runs below the street there, and whether a roof covers it. */ below?(x: number, y: number, dx: number, dy: number): { down: number; covered: boolean } | null }

/** Metres that a vehicle can still drive before it has to stand: at a light that is red or will be, or behind others that stand there. */
function free(v: Vehicle, k = 0): number {
  const o = v.after as Vehicle | null;
  return Math.min(v.halt, k < 9 && o?.halt && !v.polite ? v.gap + Math.max(0, free(o, k + 1) - 2) : Infinity);
}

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
  private rings = new WeakMap<Edge, boolean>();
  /** Whether an edge is part of a roundabout. */
  round(e: Edge) { let r = this.rings.get(e); if (r === undefined) this.rings.set(e, (r = ring(this.net.at, e) !== null)); return r; }
  private bans = new Set<string>();
  /** Turns that signs forbid, from public/data/nav/turns.bin: tile and number of the edge one comes from and of the one that is closed. */
  forbid(ban: ArrayLike<number>) { for (let i = 0; i + 5 < ban.length; i += 6) this.bans.add(`${ban[i]}_${ban[i + 1]}:${ban[i + 2]}>${ban[i + 3]}_${ban[i + 4]}:${ban[i + 5]}`); }
  private kept = new Map<string, boolean>();
  /** Which bus lanes hold now: LTA's normal ones run on weekdays from 7.30 to 9.30 and 17 to 20 o'clock, the full-day ones from 7.30 to 23. */
  hours = { peak: false, day: false };
  /** Roads whose leftmost lane is a bus lane, from public/data/nav/buslanes.bin: tile, number, direction, and whether it holds all day. */
  busOnly(lane: ArrayLike<number>) { for (let i = 0; i + 4 < lane.length; i += 5) this.kept.set(`${lane[i]}_${lane[i + 1]}:${lane[i + 2]}${lane[i + 3] ? '+' : '-'}`, lane[i + 4] === 1); }
  /** The first lane from the left that a vehicle of this kind may use. */
  private leftmost(kind: number, e: Edge, way: number) {
    const full = this.kept.get(e.id + (way > 0 ? '+' : '-'));
    return full === undefined || !(full ? this.hours.day : this.hours.peak) || this.kinds[kind].bus ? 0 : 1;
  }
  /** Whether a sign forbids driving from `e`, over the pieces of a junction, into `o`. */
  forbidden(e: Edge, over: Edge[], o: Edge) { return this.bans.size > 0 && (this.bans.has(`${e.id}>${o.id}`) || over.some((p) => this.bans.has(`${p.id}>${o.id}`))); }
  clear() { this.all.length = 0; this.near = []; this.look = 0; this.fresh = true; }

  private others: Thing[] = []; private clock = 0; private mx = Infinity; private my = Infinity;
  /** `most` vehicles within `reach` metres of a point. `others` are things to brake for. */
  update(dt: number, time: number, x: number, y: number, reach: number, most: number, others: Thing[] = []) {
    this.others = others; this.clock = time;
    // Wherever the user turns up, there is room for them
    const me = others.find((o) => o.mine);
    if (me && Math.hypot(me.x - this.mx, me.y - this.my) > 25) for (let i = this.all.length - 1; i >= 0; i--) if (Math.hypot(this.all[i].x - me.x, this.all[i].y - me.y) < 8 + (this.all[i].length + me.length) / 2) this.all.splice(i, 1);
    this.mx = me?.x ?? Infinity; this.my = me?.y ?? Infinity;
    if ((this.look -= dt) <= 0) { this.look = 1.5; this.survey(x, y, reach); }
    for (let i = this.all.length - 1; i >= 0; i--) {
      const v = this.all[i], d = Math.hypot(v.x - x, v.y - y);
      if (d > reach * 1.2 || !this.drive(v, dt, time, others) || (v.still > 60 && (d > 120 || (!v.red && v.still > 80 && d > (v.still > 100 ? 20 : 35)) || (v.still > 140 && !v.after?.mine)))) this.all.splice(i, 1); // a jam that never clears is worse than a car that is gone
    }
    if (this.turn % 3 === 0) this.watch(others);
    const want = Math.min(most, Math.round(this.room));
    // The first cars may appear anywhere; later ones only join far from the rider
    for (let k = this.fresh ? want * 3 : 4; k > 0 && this.all.length < want; k--) this.spawn(x, y, this.fresh ? 12 : reach * 0.6);
    if (this.near.length) this.fresh = false;
    this.turn++;
  }

  private survey(x: number, y: number, reach: number) {
    this.near = []; this.total = this.room = 0; this.rings = new WeakMap(); // more of the map may have arrived
    for (const e of this.net.edges.values()) {
      if (!(e.flags & F.CAR) || e.cls > 6) continue;
      const m = (e.p.length >> 2) * 2, long = e.d[e.d.length - 1];
      if (Math.hypot(e.p[m] - x, e.p[m + 1] - y) > reach + long / 2 || long < SHORT) continue;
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
    const { e, set } = pick, all = set.ahead.length + set.back.length, i = Math.floor(this.random() * all), way = i < set.ahead.length ? 1 : -1;
    const long = e.d[e.d.length - 1], from = this.random() * long * 0.75, kind = this.kind(e.cls), lane = Math.max(this.leftmost(kind, e, way), way > 0 ? i : i - set.ahead.length), o = offset(set, way, lane, from, long);
    const at = point(e, way, from), px = at.x - at.dy * way * o, py = at.y + at.dx * way * o;
    if (Math.hypot(px - x, py - y) < away || this.all.some((v) => {
      const dx = px - v.x, dy = py - v.y, sx = Math.sin(v.heading), sy = Math.cos(v.heading), beside = Math.abs(dx * sy - dy * sx) > 2.7 && Math.abs(sx * at.dx + sy * at.dy) > 0.9, room = (v.length + this.kinds[kind].length) / 2;
      return Math.hypot(dx, dy) < (beside ? 1 : 9 + (dx * sx + dy * sy > 0 ? v.speed * 1.6 : 6)) + room;
    }) || this.others.some((o) => Math.hypot(o.x - px, o.y - py) < 10 + o.speed * 1.6 + (o.length + this.kinds[kind].length) / 2)) return;
    const v: Vehicle = { after: null, in: -1, polite: false, bold: -1, kind, tone: this.random(), pitch: 0, z: 0, x: px, y: py, heading: Math.atan2(at.dx, at.dy), speed: (e.limit / 3.6) * 0.6, length: this.kinds[kind].length, braking: false, age: 0, run: 0, path: [], s: 0, at: 0, stops: [], boxes: [], next: { e, way, lane, from }, rx: 0, ry: 0, still: 0, gap: Infinity, lead: 0, full: Infinity, give: Infinity, pace: 0.82 + this.random() * 0.24, held: Infinity, red: false, halt: Infinity, width: this.kinds[kind].width, way: new Float32Array(AHEAD * Q), step: 2, aside: 0, want: 0, by: null, below: false, cap: Infinity };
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
    const long = now.e.d[now.e.d.length - 1], set = this.lanesOf(now.e)!, next = this.choose(v, now), rank = now.e.cls * 2, cap = (now.e.limit || 40) / 3.6;
    let stop = long, bend: { p: Place; q: Place; turn: number } | null = null;
    if (next) {
      const L2 = next.e.d[next.e.d.length - 1], to = this.lanesOf(next.e)!, p = this.place(now, set, long), q = this.place(next, to, 0), turn = angle(q.dx, q.dy, p.dx, p.dy), a = Math.abs(turn);
      let before: number, after: number;
      if (a > 0.45) {
        // The two lanes cross at one spot. Turn on an arc round it, tighter to the left
        const cross = p.dx * q.dy - p.dy * q.dx, t = ((q.x - p.x) * q.dy - (q.y - p.y) * q.dx) / cross, u = ((q.x - p.x) * p.dy - (q.y - p.y) * p.dx) / cross, arc = (turn > 0 ? 9 : 7) + (v.length > 7 ? 5 : 0);
        before = arc - t; after = arc + u;
      } else {
        const aside = Math.abs((q.x - p.x) * p.dy - (q.y - p.y) * p.dx), gap = Math.max(0, (q.x - p.x) * p.dx + (q.y - p.y) * p.dy);
        before = after = Math.max(2 + a * 14, aside * 4 - gap / 2);
      }
      stop = Math.max(now.from + 0.5, long - Math.max(0.5, Math.min(before, long * 0.6)));
      next.from = Math.max(0.5, Math.min(after, L2 * 0.6));
      bend = { p: this.place(now, set, stop), q: this.place(next, to, next.from), turn };
    }
    const base = this.tail(v) - now.from;
    for (let s = now.from, last = false; !last; s += 6) { if (s >= stop - 1) { s = stop; last = true; } this.add(v, now, set, s, cap, s - now.from < 14 ? Math.max(rank, now.yields ?? 0) : rank); }
    for (const q of set.stops) if (q.way === now.way) { const at = q.way > 0 ? q.at : long - q.at; if (at > now.from - 2) this.light(v, base + Math.min(at, stop), q); }
    // Lights on the pieces of the junction itself hold the traffic before it. Waiting in the middle would close the road across
    let node = now.way > 0 ? now.e.b : now.e.a, held = v.stops.some((o) => o.at > base + stop - 40);
    for (const o of next?.over ?? []) {
      const w = o.a === node ? 1 : -1, q = held ? undefined : this.lanesOf(o)?.stops.find((q) => q.way === w);
      if (q) { this.light(v, base + stop, q); held = true; }
      node = w > 0 ? o.b : o.a;
    }
    v.next = next;
    if (!next || !bend) return;
    const entry = this.tail(v), { p, q, turn } = bend, a = Math.abs(turn), far = Math.hypot(q.x - p.x, q.y - p.y), k = far * (0.36 + 0.1 * Math.min(1.6, a)), n = Math.max(3, Math.min(12, Math.round(far / 1.8)));
    const slow = a > 0.45 ? Math.max(3.5, Math.min(12, Math.sqrt((2.6 * far) / (2 * Math.sin(Math.min(1.5, a / 2)))))) : cap, za = v.path[v.path.length - W + 2], zb = this.height(next.e, q, q.x, q.y);
    const flat = Math.abs(za - this.land.ground(p.x, p.y)) < 0.05 && Math.abs(zb - this.land.ground(q.x, q.y)) < 0.05;
    // Whoever is on a roundabout goes first
    next.yields = Math.max(rank, next.e.cls * 2) + (this.round(next.e) && !this.round(now.e) ? 3 : a < 0.5 ? 0 : turn > 0 ? 3 : 1);
    // Where a road only goes on, there is as much room as on both sides of the joint
    const wide = a < 0.3 ? this.beside(now, set, stop).map((d, i) => Math.min(d, this.beside(next, this.lanesOf(next.e)!, next.from)[i])) : [0, 0];
    for (let i = 1; i < n; i++) {
      const t = i / n, u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t;
      const x = c0 * p.x + c1 * (p.x + p.dx * k) + c2 * (q.x - q.dx * k) + c3 * q.x, y = c0 * p.y + c1 * (p.y + p.dy * k) + c2 * (q.y - q.dy * k) + c3 * q.y;
      this.push(v, x, y, flat ? this.land.ground(x, y) : za + (zb - za) * t, Math.min(cap, slow), next.yields, wide[0], wide[1]);
    }
    if (next.over?.length || (this.net.at.get(now.way > 0 ? now.e.b : now.e.a) ?? []).filter((o) => o.flags & F.CAR && o.cls < 6).length > 2) {
      // Too little room between two of them to wait there: the same junction
      const last = v.boxes[v.boxes.length - 1], to = entry + far + this.across(now, next);
      if (last && entry - last.to < v.length + 3) last.to = to; else v.boxes.push({ from: entry - this.mouth(now, long - stop), to });
    }
  }
  /** Metres to wait before a turn begins, `left` metres before the roads meet, so that the nose is not in a road that crosses. */
  private mouth(now: Leg, left: number) {
    const id = now.way > 0 ? now.e.b : now.e.a, long = now.e.d[now.e.d.length - 1], way = point(now.e, now.way, Math.max(0, long - 0.1));
    let m = 0;
    for (const o of this.net.at.get(id) ?? []) {
      if (o === now.e || !(o.flags & F.CAR) || o.cls > 5) continue;
      const p = point(o, o.a === id ? 1 : -1, 0), sin = Math.abs(p.dx * way.dy - p.dy * way.dx), cos = Math.abs(p.dx * way.dx + p.dy * way.dy);
      if (sin > 0.5) m = Math.max(m, (o.half + cos * 1.5) / sin - left);
    }
    return Math.min(m, 6, long * 0.3);
  }
  /** Metres from where a bend ends until the lanes of the roads that cross there are passed. */
  private across(now: Leg, next: Leg) {
    const way = point(next.e, next.way, 0);
    let m = 0;
    for (const o of this.net.at.get(next.way > 0 ? next.e.a : next.e.b) ?? []) {
      if (o === now.e || o === next.e || !(o.flags & F.CAR) || o.cls > 5) continue;
      const p = point(o, o.a === (next.way > 0 ? next.e.a : next.e.b) ? 1 : -1, 0), sin = Math.abs(p.dx * way.dy - p.dy * way.dx), cos = Math.abs(p.dx * way.dx + p.dy * way.dy);
      // Roads that part at a narrow angle run side by side for a while, which is no crossing
      if (sin > 0.5) m = Math.max(m, (o.half + cos * 1.5) / sin - next.from);
    }
    return m;
  }
  /** Only the first line of a junction counts: whoever has passed it on green may leave. */
  private light(v: Vehicle, at: number, q: { group: number; phase: number }) {
    if (!v.stops.some((o) => o.group === q.group && Math.abs(o.at - at) < 60)) v.stops.push({ at, group: q.group, phase: q.phase });
  }
  /** Where a lane is, `s` metres along its edge, and which way it points there. */
  private place(l: Leg, set: LaneSet, s: number): Place {
    const long = l.e.d[l.e.d.length - 1], p = point(l.e, l.way, s), o = offset(set, l.way, l.lane, s, long) * l.way;
    return { x: p.x - p.dy * o, y: p.y + p.dx * o, dx: p.dx, dy: p.dy };
  }
  tail(v: Vehicle) { return v.path.length ? v.path[v.path.length - W + 3] : 0; }
  private push(v: Vehicle, x: number, y: number, z: number, cap: number, rank: number, right = 0, left = 0, roof = 0) {
    const n = v.path.length, far = n ? Math.hypot(x - v.path[n - W], y - v.path[n - W + 1]) : 0;
    // No road is steeper than one in five. Where two maps disagree about a height, nobody stands on their nose
    if (n) z = Math.max(v.path[n - W + 2] - far * 0.2 - 0.05, Math.min(v.path[n - W + 2] + far * 0.2 + 0.05, z));
    v.path.push(x, y, z, n ? v.path[n - W + 3] + far : 0, cap, rank, right, left, roof);
  }
  private add(v: Vehicle, l: Leg, set: LaneSet, s: number, cap: number, rank: number) {
    const p = this.place(l, set, s), c = point(l.e, l.way, s);
    const [right, left] = this.beside(l, set, s);
    this.push(v, p.x, p.y, this.height(l.e, c, p.x, p.y), cap, rank, right, left, this.land.below?.(c.x, c.y, c.dx, c.dy)?.covered ? 1 : 0);
  }
  /** Metres to the farthest lane on the right and on the left. */
  private beside(l: Leg, set: LaneSet, s: number) {
    const long = l.e.d[l.e.d.length - 1], mine = offset(set, l.way, l.lane, s, long) * l.way;
    let right = 0, left = 0;
    for (const w of [l.way, -l.way]) for (let i = (w > 0 ? set.ahead : set.back).length - 1; i >= 0; i--) { const d = mine - offset(set, w, i, w === l.way ? s : long - s, long) * l.way; right = Math.max(right, d); left = Math.max(left, -d); }
    return [right, left];
  }
  private height(e: Edge, c: { x: number; y: number; dx: number; dy: number }, x: number, y: number) {
    const level = e.flags & F.BRIDGE ? Math.max(1, e.level) : Math.max(0, e.level), lift = this.land.deck(c.x, c.y, c.dx, c.dy, level) || (level ? this.land.deck(c.x, c.y, c.dx, c.dy, 0) : 0);
    return lift ? this.land.ground(c.x, c.y) + lift : this.land.ground(x, y) - (this.land.below?.(c.x, c.y, c.dx, c.dy)?.down ?? 0);
  }

  private choose(v: Vehicle, now: Leg): Leg | null {
    const { e, way, lane } = now, end = point(e, way, e.d[e.d.length - 1]), set = this.lanesOf(e)!, n = (way > 0 ? set.ahead : set.back).length, least = Math.max(5, this.kinds[v.kind].least), left = this.leftmost(v.kind, e, way);
    const list: { leg: Leg; w: number; turn: number }[] = [];
    let sum = 0;
    // The short pieces inside a junction are only passed over: what counts is the road one leaves by
    const from = (node: number, over: Edge[], share: number) => {
      for (const o of this.net.at.get(node) ?? []) {
        if (o === e || over.includes(o) || !(o.flags & F.CAR) || o.cls > least) continue;
        const w = o.a === node ? 1 : -1, last = o.d[o.d.length - 1], to = this.lanesOf(o);
        if (!(o.flags & (w > 0 ? F.FWD : F.BACK)) || !to || !(w > 0 ? to.ahead : to.back).length) continue;
        if (this.forbidden(e, over, o)) continue;
        const p = point(o, w, 0), turn = angle(p.dx, p.dy, end.dx, end.dy), a = Math.abs(turn);
        if (last < SHORT && over.length < 5 && !this.round(o)) { from(w > 0 ? o.b : o.a, [...over, o], share); if (o.cls < 6) continue; }
        // No U-turns, in one go or in two
        if (a > 2.3 || (Math.abs(turn + (now.turned ?? 0)) > 2.4 && !this.round(e))) continue;
        // Turn left from the left lane and right from the right one
        const fits = a < 0.5 || n < 2 ? 1 : turn > 0 ? (lane === n - 1 ? 1 : 0.03) : lane <= left ? 1 : 0.03;
        const weight = share * (a < 0.5 ? 1 : 0.35) * fits * (o.cls === 6 ? 0.04 : o.cls > e.cls + 2 ? 0.25 : 1);
        list.push({ leg: { e: o, way: w, lane: 0, from: 0, over, turned: last < 32 ? turn + (now.turned ?? 0) : 0 }, w: weight, turn }); sum += weight;
      }
    };
    from(way > 0 ? e.b : e.a, [], 1);
    let r = this.random() * sum;
    const got = list.find((l) => (r -= l.w) <= 0) ?? list[0];
    if (!got) return null;
    const { leg, turn } = got, to = this.lanesOf(leg.e)!, offs = leg.way > 0 ? to.ahead : to.back, first = this.leftmost(v.kind, leg.e, leg.way);
    if (Math.abs(turn) > 0.5) leg.lane = turn > 0 ? offs.length - 1 : first;
    else {
      const { x, y } = this.place(now, set, e.d[e.d.length - 1]);
      let best = Infinity;
      offs.forEach((_, i) => { if (i < first) return; const p = this.place({ ...leg, lane: i }, to, 0), d = Math.hypot(p.x - x, p.y - y); if (d < best) { best = d; leg.lane = i; } });
    }
    return leg;
  }

  /** Moves one vehicle. False when it has run out of road. */
  private drive(v: Vehicle, dt: number, time: number, others: Thing[]) {
    v.age += dt;
    while (v.next && this.tail(v) - v.s < 95) { const n = v.path.length; this.extend(v); if (v.path.length === n) break; }
    // Forget the road behind
    while (v.at > 12) { v.path.splice(0, W * 8); v.at -= 8; }
    const P = v.path, top = this.kinds[v.kind].top;
    let want = Math.min(top, P[v.at * W + 4] * v.pace);
    for (let i = v.at + 1; i * W < P.length; i++) { const d = P[i * W + 3] - v.s; if (d > 60) break; want = Math.min(want, Math.sqrt((P[i * W + 4] * v.pace) ** 2 + 3.2 * Math.max(0, d))); }
    want = Math.min(want, v.cap);
    let gap = v.gap, lead = v.lead;
    // Whoever is stopping for a red light goes on stopping, also when the last metres get tight
    const stopping = v.red;
    v.held = v.halt = Infinity; v.red = false;
    while (v.stops.length && v.stops[0].at < v.s + v.length * 0.1) v.stops.shift();
    for (const q of v.stops) {
      const d = q.at - v.s - v.length * 0.2; // the nose is ahead of the front wheels
      if (d > 80) break;
      const stop = signal(time, q.group, q.phase) > 0 && (stopping || d > (v.speed * v.speed) / 9 - 1);
      if (stop && d < gap) { gap = Math.max(0.1, d); lead = 0; }
      if (stop) { v.held = Math.min(v.held, d); v.red = true; }
      if (stop || signal(time + d / Math.max(v.speed, 4), q.group, q.phase) > 0) v.halt = Math.min(v.halt, d);
    }
    // Small roads end somewhere. A main road without an end goes on in a tunnel that is not drawn, so drive on
    while (v.boxes.length && v.boxes[0].from < v.s + v.length * 0.2 - 0.5) v.boxes.shift();
    const box = v.boxes[0];
    if (box) v.full = Math.min(v.full, free(v));
    if (box && (v.full < Infinity || v.give < Infinity)) {
      const d = box.from - v.s - v.length * 0.2;
      // Nor does anybody wait there for others to cross: three who do that round one spot never get away
      if (gap > d && (v.full < box.to - box.from + d + v.length + 1 || v.give < box.to - v.s) && d > (v.speed * v.speed) / 9 - 1) { gap = Math.max(0.1, d); lead = 0; v.held = Math.min(v.held, d); }
    }
    if (box) {
      // Who is in the junction has its way free until it is out, and nobody goes in where the way out is full
      const d = box.from - v.s - v.length * 0.2, late = d < (v.speed * v.speed) / 9 - 1;
      if (!late && d < 14 + v.speed * 2 && v.bold < this.clock && (this.crossed(v, box) || this.jammed(v, box))) { if (d < gap) { gap = Math.max(0.1, d); lead = 0; v.held = Math.min(v.held, d); } }
      else if ((late || d < 2.5) && gap > d + 2) v.in = Math.max(v.in, box.to);
    }
    if (!v.next && P[P.length - 1] > 9) gap = Math.min(gap, Math.max(0.1, this.tail(v) - v.s + 3));
    // Intelligent driver model
    const close = v.speed - lead, hope = 2 + Math.max(0, v.speed * 1.25 + (v.speed * close) / 4.2);
    const a = 1.9 * (1 - (v.speed / Math.max(want, 0.5)) ** 4 - (gap < 100 ? (hope / Math.max(gap, 0.3)) ** 2 : 0));
    const go = Math.max(-7, Math.min(1.9, a));
    v.braking = go < -0.7 || (v.speed < 0.3 && gap < 6);
    v.speed = Math.max(0, v.speed + go * dt);
    v.still = v.speed < 0.2 ? v.still + dt : 0;
    v.gap -= Math.max(0, close) * dt; v.full -= v.speed * dt; v.give -= v.speed * dt;
    v.s += v.speed * dt; v.run += v.speed * dt;
    while ((v.at + 2) * W < P.length && P[(v.at + 1) * W + 3] < v.s) v.at++;
    const i = v.at * W, l = P[i + W + 3] - P[i + 3] || 1, t = (v.s - P[i + 3]) / l;
    if (t > 1.0001 && (v.at + 2) * W >= P.length) return false;
    const shift = slant(v) * v.speed * dt, ux = (P[i + W + 1] - P[i + 1]) / l, uy = (P[i] - P[i + W]) / l;
    v.aside += Math.max(-shift, Math.min(shift, v.want - v.aside)); v.below = P[i + 8] > 0;
    const fx = P[i] + (P[i + W] - P[i]) * t + ux * v.aside, fy = P[i + 1] + (P[i + W + 1] - P[i + 1]) * t + uy * v.aside, fz = P[i + 2] + (P[i + W + 2] - P[i + 2]) * t;
    // The back wheels are towed by the front ones, which gives a natural line through bends
    const base = v.length * 0.6, dx = fx - v.rx, dy = fy - v.ry, d = Math.hypot(dx, dy) || 1;
    v.rx = fx - (dx / d) * base; v.ry = fy - (dy / d) * base;
    v.heading = Math.atan2(dx, dy); v.x = (fx + v.rx) / 2; v.y = (fy + v.ry) / 2;
    // Each pair of wheels stands on the road at its own place
    let r = v.at;
    while (r > 0 && P[r * W + 3] > v.s - base) r--;
    const e = r * W, bz = P[e + 2] + (P[e + W + 2] - P[e + 2]) * Math.max(0, Math.min(1, (v.s - base - P[e + 3]) / (P[e + W + 3] - P[e + 3] || 1)));
    v.pitch = Math.atan((fz - bz) / base); v.z = (fz + bz) / 2;
    return true;
  }

  /** Whether there will be no room for `v` where it leaves the junction. The usual look ahead is shorter than a wide junction. */
  private jammed(v: Vehicle, box: { from: number; to: number }) {
    const P = v.path, end = box.to + v.length + 1, red = v.s + v.halt;
    let queue = 0;
    for (const o of this.all) {
      if (o === v || Math.abs(o.x - v.x) + Math.abs(o.y - v.y) > 110 || Math.abs(o.z - v.z) > 6) continue;
      const hx = Math.sin(o.heading), hy = Math.cos(o.heading), x = o.x - (hx * o.length) / 2, y = o.y - (hy * o.length) / 2;
      for (let i = v.at * W; i + W < P.length; i += W) {
        const l = P[i + W + 3] - P[i + 3];
        if (P[i + W + 3] < box.from || l < 0.01) continue;
        const ux = (P[i + W] - P[i]) / l, uy = (P[i + W + 1] - P[i + 1]) / l, t = (x - P[i]) * ux + (y - P[i + 1]) * uy, at = P[i + 3] + t;
        if (t < 0 || t > l || ux * hx + uy * hy < 0.7 || Math.abs((x - P[i]) * uy - (y - P[i + 1]) * ux) > 1.5) continue;
        if (at < end && o.still > 1.5) return true;
        // Everybody up to the next red light will stand there, one behind the other
        if (at < red) queue += o.length + 2;
        break;
      }
    }
    return queue > 0 && end + queue > red;
  }
  /** Whether somebody who is in a junction still has to cross the way that `v` takes through it. */
  private crossed(v: Vehicle, box: { from: number; to: number }) {
    for (const o of this.all) {
      if (o === v || o.in < o.s || Math.abs(o.x - v.x) + Math.abs(o.y - v.y) > 70 || Math.abs(o.z - v.z) > 4) continue;
      const A = v.path, B = o.path, near = ((v.width! + o.width!) / 2 + 0.3) ** 2;
      for (let i = v.at * W; i + W < A.length && A[i + 3] < box.to; i += W) {
        const la = A[i + W + 3] - A[i + 3];
        if (A[i + W + 3] < box.from || la < 0.01) continue;
        const ax = (A[i + W] - A[i]) / la, ay = (A[i + W + 1] - A[i + 1]) / la;
        for (let k = Math.max(0, (box.from - A[i + 3])); k < la; k += 1.5) {
          const x = A[i] + ax * k, y = A[i + 1] + ay * k;
          for (let j = o.at * W; j + W < B.length && B[j + 3] < o.in; j += W) {
            const lb = B[j + W + 3] - B[j + 3];
            if (lb < 0.01) continue;
            const bx = (B[j + W] - B[j]) / lb, by = (B[j + W + 1] - B[j + 1]) / lb;
            if (ax * bx + ay * by > 0.7) continue;
            const t = Math.max(Math.max(0, o.s - o.length - B[j + 3]), Math.min(lb, (x - B[j]) * bx + (y - B[j + 1]) * by));
            if (t <= lb && (B[j] + bx * t - x) ** 2 + (B[j + 1] + by * t - y) ** 2 < near) return true;
          }
        }
      }
    }
    return false;
  }

  /** Works out for every vehicle how far it is to whatever it has to stop for or follow. */
  private watch(others: Thing[]) {
    const all = this.all;
    for (const v of all) { v.gap = v.full = v.give = v.cap = Infinity; v.lead = 0; this.pass(v); v.by = v.after = null; v.polite = false; this.ahead(v); }
    for (const o of others) if (o.plan) this.settle(o, o.plan);
    for (let i = 0; i < all.length; i++) {
      const a = all[i], reach = AHEAD * a.step;
      for (const o of others) if ((o.z === undefined || Math.abs(o.z - a.z) < 4) && Math.abs(o.x - a.x) + Math.abs(o.y - a.y) < reach * 1.4) this.behind(a, o, o.afoot ? 1.3 : undefined, o.afoot || o.speed > 0.5 ? 0 : 5);
      for (let j = i + 1; j < all.length; j++) {
        const b = all[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > Math.max(reach, AHEAD * b.step) + 10 || Math.abs(a.z - b.z) > 4) continue;
        const ga = a.gap, la = a.lead, gb = b.gap, lb = b.lead, ab = this.behind(a, b), ba = this.behind(b, a);
        if (ab && ba && a.speed < 0.3 && b.speed < 0.3) {
          // Nose to nose: one of them squeezes past if it can do so without touching
          if (a.tone < b.tone) { a.gap = ga; a.lead = la; this.behind(a, b, 0.02); } else { b.gap = gb; b.lead = lb; this.behind(b, a, 0.02); }
        }
        if (!ab && !ba && d < (a.speed + b.speed) * 4 + 30) this.cross(a, b);
      }
    }
    // Vehicles that wait for one another in a ring would stand there for ever, so one of them that could go is waved through
    for (const v of all) {
      if (v.still < 5 || !v.polite || v.bold > this.clock) continue;
      let o = v.after as Vehicle | null;
      for (let k = 0; k < 12 && o && o !== v && o.still > 2 && !o.red; k++) o = (o.after ?? null) as Vehicle | null;
      if (o === v) { v.bold = this.clock + 6; break; }
    }
  }
  /** Who goes first where the way of a guided trip meets the traffic, by the same rules as among the traffic. */
  private settle(o: Thing, plan: Way) {
    const me = { ...o, width: o.width ?? 0.6, tone: 0.5, way: plan.way, step: plan.step, held: plan.held, gap: Infinity, lead: 0, full: Infinity } as Vehicle, reach = AHEAD * me.step;
    for (const a of this.all) {
      const d = Math.hypot(a.x - o.x, a.y - o.y);
      if (d > Math.max(reach, AHEAD * a.step) + 10 || d > (a.speed + o.speed) * 4 + 30 || Math.abs(a.z - (o.z ?? a.z)) > 4) continue;
      // What is on the other's way already is seen by each of them
      const { gap, lead, full, by } = me, mine = this.behind(me, a), { gap: g, lead: l, full: f, by: b } = a, its = this.behind(a, o);
      Object.assign(me, { gap, lead, full, by }); a.gap = g; a.lead = l; a.full = f; a.by = b;
      if (!mine && !its) this.cross(a, me);
    }
    plan.gap = me.gap; plan.lead = me.lead;
  }
  /** Keeps `v` behind `o` if any part of `o` stands on its way. */
  private behind(v: Vehicle, o: Thing, apart = v.length > 7 ? 0.45 : 0.2, stand = 0) {
    const P = v.way, n = Math.max(1, Math.round(o.length / 2.2)), sx = Math.sin(o.heading), sy = Math.cos(o.heading), width = (v.width! + (o.width ?? 0.6)) / 2 + apart;
    let best = Infinity, same = 0;
    for (let k = 0; k <= n; k++) {
      const f = (k / n - 0.5) * (o.length - 0.4), x = o.x + sx * f, y = o.y + sy * f;
      for (let i = 0; i < AHEAD - 1; i++) {
        const q = i * Q, along = i * v.step;
        if (along >= best) break;
        const dx = x - P[q], dy = y - P[q + 1], t = dx * P[q + 2] + dy * P[q + 3];
        if (t < (i ? 0 : -0.6) || t > v.step + 0.3) continue;
        if (Math.abs(dx * P[q + 3] - dy * P[q + 2]) < width) { best = along + Math.max(0, t); same = sx * P[q + 2] + sy * P[q + 3]; break; }
      }
    }
    if (best === Infinity) return false;
    // `stand` leaves room to pull out behind something that may stay there
    const gap = Math.max(0.1, best - (Math.abs(same) < 0.7 ? (o.width ?? 0.6) / 2 : 0.2) - stand);
    if (stand && gap < 9) v.by = o;
    const lead = o.afoot ? 0 : Math.max(0, o.speed * same);
    if (gap < v.gap) { v.gap = gap; v.lead = lead; v.after = o; v.polite = false; }
    if (lead < 2.5 && gap < v.full) v.full = gap;
    return true;
  }
  /** Where the ways of two vehicles meet, one of them gives way. */
  private cross(a: Vehicle, b: Vehicle) {
    const A = a.way, B = b.way, near = ((a.width! + b.width!) / 2 + 0.35) ** 2;
    for (let i = 0; i < AHEAD; i++) {
      const p = i * Q, x = A[p], y = A[p + 1];
      for (let j = 0; j < AHEAD - 1; j++) {
        const q = j * Q, dx = x - B[q], dy = y - B[q + 1], t = Math.max(0, Math.min(b.step, dx * B[q + 2] + dy * B[q + 3])), ex = dx - B[q + 2] * t, ey = dy - B[q + 3] * t;
        if (ex * ex + ey * ey > near) continue;
        const da = i * a.step, db = j * b.step + t;
        if (da > a.held || db > b.held) return;
        const same = A[p + 2] * B[q + 2] + A[p + 3] * B[q + 3], first = (a.bold > this.clock) !== (b.bold > this.clock) ? a.bold > this.clock : this.first(a, da, A[p + 4], b, db, B[q + 4]), [v, far, o, e] = first ? [b, db, a, da] : [a, da, b, db];
        // `b` is found where `a` comes to its way. Where they meet nose to nose, `b` gets there sooner, and has to wait before that
        const d = first && same < 0 ? this.sooner(a, i, b, j, near) ?? far : far;
        // Joining the same lane means falling in behind, crossing means waiting before the spot, and so does joining behind somebody who stands
        const gap = Math.max(0.1, Math.max(same > 0.7 ? d - e - o.length : 0, same > 0.7 && o.speed > 0.5 ? 0 : d - o.width! / 2 - 0.8));
        if (gap < v.gap) { v.gap = gap; v.lead = same > 0.7 ? o.speed * same : 0; v.after = o; v.polite = true; }
        if (same <= 0.7) v.give = Math.min(v.give, gap);
        return;
      }
    }
  }
  /** Metres that `b` has to the first point of its way, up to step `j`, that lies on the way of `a` from step `i` on. */
  private sooner(a: Vehicle, i: number, b: Vehicle, j: number, near: number) {
    for (let k = 0; k < j; k++) {
      const x = b.way[k * Q], y = b.way[k * Q + 1];
      for (let n = i; n < AHEAD; n++) if ((a.way[n * Q] - x) ** 2 + (a.way[n * Q + 1] - y) ** 2 < near) return k * b.step;
    }
    return null;
  }
  /** Whether `a` goes before `b`, given the metres each has to go to the spot and the rank of its way there. */
  private first(a: Vehicle, da: number, ra: number, b: Vehicle, db: number, rb: number) {
    const late = (v: Vehicle, d: number) => d < (v.speed * v.speed) / 10 + 0.5, la = late(a, da), lb = late(b, db), ta = da / Math.max(a.speed, 2), tb = db / Math.max(b.speed, 2);
    if (la !== lb) return la;
    if (la || ra === rb) return Math.abs(ta - tb) < 0.3 ? a.tone < b.tone : ta < tb;
    // The one with the lower rank waits, unless it is well clear before the other arrives, or the other is waiting itself
    const main = ra < rb, [m, dm, o, od] = main ? [a, da, b, db] : [b, db, a, da];
    const clear = (od + o.length + 2) / Math.max(o.speed, 3.5) + 1, comes = m.speed < 0.5 && dm > 5 ? 9 : dm / Math.max(m.speed, 2);
    return comes > clear ? !main : main;
  }
  /**
   * Going round something that stands on the road or is much slower: the user, a bus at its stop. Over the lane next to it,
   * or over the middle of the road when nobody comes the other way. Never just before a junction, and never past a queue.
   */
  private pass(v: Vehicle) {
    const P = v.path, i = v.at * W, l = P[i + W + 3] - P[i + 3] || 1, t = (v.s - P[i + 3]) / l, ux = (P[i + W] - P[i]) / l, uy = (P[i + W + 1] - P[i + 1]) / l, x = P[i] + (P[i + W] - P[i]) * t, y = P[i + 1] + (P[i + W + 1] - P[i + 1]) * t;
    /** Metres forward and to the right of the lane at the front wheels. */
    const seen = (o: Thing) => { const dx = o.x - x, dy = o.y - y; return { f: dx * ux + dy * uy, r: dx * uy - dy * ux, same: Math.sin(o.heading) * ux + Math.cos(o.heading) * uy }; };
    const pace = Math.min(this.kinds[v.kind].top, P[i + 4] * v.pace), going = v.want !== 0;
    let best: { o: Thing; f: number; r: number } | null = null;
    for (const o of this.others) {
      if (o.afoot || o.speed > (going ? Math.max(pace * 0.6, v.speed + 1) : pace * 0.6) || (o.z !== undefined && Math.abs(o.z - v.z) > 4) || Math.abs(o.x - x) + Math.abs(o.y - y) > 70) continue;
      const { f, r, same } = seen(o), reach = o.length / 2;
      if (same < (o.speed > 0.5 ? 0.8 : -2) || (Math.abs(r) > (v.width! + (o.width ?? 0.6)) / 2 + 0.35 && (v.by !== o || Math.abs(r) > 4)) || f < -(v.length + reach + 1.5) || f > reach + 14 + v.speed * 2.5) continue;
      if (!best || f < best.f) best = { o, f, r };
    }
    if (!best) {
      // Back into its lane, but not into who drives there by now. Slower, if need be, to come in behind
      let side: Thing | null = null;
      if (Math.abs(v.aside) > 0.3) for (const list of [this.others, this.all] as Thing[][]) for (const b of list) {
        if (b === v || (b.z !== undefined && Math.abs(b.z - v.z) > 4) || Math.abs(b.x - x) + Math.abs(b.y - y) > 40) continue;
        const q = seen(b), room = (v.width! + (b.width ?? 0.6)) / 2 + 0.3, f = q.f + v.length * 0.3, half = (b.length + v.length) / 2 + 1.5;
        // Between here and there, and not the one it drives behind over here
        if (q.same > 0.7 && (v.aside > 0 ? q.r < v.aside - 0.8 && q.r > -room : q.r > v.aside + 0.8 && q.r < room) && f < half + Math.max(0, v.speed - b.speed) && f > -half - Math.max(0, b.speed - v.speed) * 1.5) { side = b; if (f > -half * 0.5 || b.speed > v.speed) v.cap = Math.min(v.cap, Math.max(1, b.speed - 2.5)); }
      }
      v.want = side ? v.aside : 0;
      return;
    }
    const { o, f, r } = best, clear = (v.width! + (o.width ?? 0.6)) / 2 + ((o.width ?? 0.6) < 1.2 && o.speed > 0.5 ? 1 : v.still > 10 ? 0.3 : 0.5), spare = v.still > 10 ? 0.9 : SPARE; // after a while they squeeze past
    if (going) { v.want = v.want > 0 ? Math.max(v.want, Math.min(r + clear, v.want + 0.5)) : Math.min(v.want, Math.max(r - clear, v.want - 0.5)); return; }
    // Somebody who has only just stopped may drive on
    if (o.speed < 0.5 && v.still < 2.5) return;
    const past = f + (o.length + v.length) / 2 + 4, fast = Math.max(4, Math.min(pace, v.speed + 4)), far = Math.min(90, (past * fast) / Math.max(2, fast - o.speed) + 8);
    const line = v.stops.length ? v.stops[0].at - v.s : Infinity, box = v.boxes.length ? v.boxes[0].from - v.s : Infinity, end = Math.min(far, line, box);
    // Into a junction only after a wait, and only while its light is green
    if (this.tail(v) - v.s < far || (Math.min(line, box) < past + 2 && (v.still < 8 || (line < far + 6 && signal(this.clock, v.stops[0].group, v.stops[0].phase) > 0)))) return;
    for (const to of [r + clear, r - clear]) {
      if (to > 0 !== (to === r + clear)) continue;
      let ok = true;
      for (let k = v.at + 1; ok && k * W < P.length && P[k * W + 3] < v.s + end; k++) {
        const a = k * W, n = a + W < P.length ? P[a + W + 3] - P[a + 3] || 1 : 0;
        if ((to > 0 ? P[a + 6] : P[a + 7]) + spare < Math.abs(to) || (n && ((P[a + W] - P[a]) * ux + (P[a + W + 1] - P[a + 1]) * uy) / n < (v.still > 8 ? 0.87 : 0.97))) ok = false;
      }
      const free = (b: Thing) => {
        if (b === v || b === o || Math.hypot(b.x - x, b.y - y) > 200) return true;
        const q = seen(b), room = (v.width! + (b.width ?? 0.6)) / 2 + 0.3, half = (b.length + v.length) / 2;
        // Whoever stands behind lets this one go first. A queue would hold itself up for good otherwise
        if (q.same > 0.7 && q.f < -half && b.speed < 0.5) return true;
        // Nobody stands just beyond it, where this one wants to come back
        if (Math.abs(q.r) < room && q.f > f && q.f < past + half + 1 && b.speed < 3) return false;
        if (Math.abs(q.r - to) > room + (b.afoot ? 1 : 0)) return Math.abs(q.same) > 0.7 || b.speed < 0.5 || Math.abs(q.f) > far || Math.abs(q.r) > 10 + b.speed * 2;
        if (q.same > 0.7) return q.f < -half - 4 - Math.max(0, b.speed - v.speed) * (v.still > 8 ? 1.5 : 4) || q.f > past + half;
        return q.f < -half - 2 || q.f > far + half + 6 + b.speed * (far / fast + 1);
      };
      if (ok && this.all.every(free) && this.others.every(free)) { v.want = to; return; }
    }
  }
  /** Notes the way ahead of a vehicle's nose. */
  private ahead(v: Vehicle) {
    const P = v.path, out = v.way, nose = v.length * 0.2, turn = slant(v);
    v.step = Math.max(2, Math.min(6, v.speed * 0.3));
    for (let k = 0, i = v.at; k < AHEAD; k++) {
      const s = v.s + nose + k * v.step;
      while ((i + 2) * W < P.length && P[(i + 1) * W + 3] < s) i++;
      const a = i * W, l = P[a + W + 3] - P[a + 3] || 1, t = (s - P[a + 3]) / l, q = k * Q;
      out[q] = P[a] + (P[a + W] - P[a]) * t; out[q + 1] = P[a + 1] + (P[a + W + 1] - P[a + 1]) * t; out[q + 4] = P[a + W + 5];
      out[q + 2] = v.aside + Math.max(-turn * k * v.step, Math.min(turn * k * v.step, v.want - v.aside));
      if (out[q + 2]) { const f = out[q + 2] / Math.hypot(P[a + W] - P[a], P[a + W + 1] - P[a + 1]); out[q] += (P[a + W + 1] - P[a + 1]) * f; out[q + 1] -= (P[a + W] - P[a]) * f; }
      if (k) { const dx = out[q] - out[q - Q], dy = out[q + 1] - out[q - Q + 1], n = Math.hypot(dx, dy) || 1; out[q - Q + 2] = dx / n; out[q - Q + 3] = dy / n; out[q + 2] = dx / n; out[q + 3] = dy / n; }
    }
  }
}

/** Point and direction of travel at a distance along an edge, counted from the end where the traffic enters. */
export function point(e: Edge, way: number, s: number) {
  const { p, d } = e, at = way > 0 ? s : d[d.length - 1] - s;
  let i = 1;
  while (i < d.length - 1 && d[i] < at) i++;
  const l = d[i] - d[i - 1] || 1, t = Math.max(0, Math.min(1, (at - d[i - 1]) / l)), dx = p[i * 2] - p[i * 2 - 2], dy = p[i * 2 + 1] - p[i * 2 - 1], n = (Math.hypot(dx, dy) || 1) * way;
  return { x: p[i * 2 - 2] + dx * t, y: p[i * 2 - 1] + dy * t, dx: dx / n, dy: dy / n };
}
/** Turn from the second direction to the first, positive to the right. */
function angle(ax: number, ay: number, bx: number, by: number) { return Math.atan2(ax * by - ay * bx, ax * bx + ay * by); }
