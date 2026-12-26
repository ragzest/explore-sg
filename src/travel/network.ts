import { loadContainer } from '../data/container';
import { get } from '../data/version';
import { offset, readLanes, type LaneSet } from '../city/traffic/lanes';
import { signal } from '../engine/signals';
import { wrap } from './path';
import { HEAD, STEP, depth, later, slide, solids, type Mover, type Solid } from './solids';
import { RAMP, tunnels, type Below } from './tunnels';
import type { Body, Context, Course, Guide, Move, Pose } from './types';

/** Flag bits, as in pipeline/nav.py. */
export const F = { CAR: 1, BIKE: 2, FWD: 4, BACK: 8, BRIDGE: 16, LINK: 32, GUESS: 64, CYCLE: 128 } as const;

export interface Edge {
  id: string; a: number; b: number;
  /** x, y pairs in scene metres, and metres along at each point. */
  p: Float32Array; d: Float32Array;
  /** At each point: clear metres to each side, where the ground or the deck may end before `half`, and metres above the ground on a footbridge. */
  w: Float32Array; up: Float32Array;
  cls: number; half: number; limit: number; flags: number; level: number; name: string;
}
interface Near { e: Edge; x: number; y: number; dist: number; at: number; dx: number; dy: number; half: number; up: number; /** On the left of the line, looking along it. */ left?: boolean }

/** Closest point on an edge, with the direction of travel there. */
export function nearest(e: Edge, x: number, y: number): Near {
  const { p, d, w, up } = e;
  let best = Infinity, out: Near = { e, x: p[0], y: p[1], dist: Infinity, at: 0, dx: 0, dy: 1, half: w[0], up: up[0] };
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], ay = p[i - 1], ex = p[i] - ax, ey = p[i + 1] - ay, l2 = ex * ex + ey * ey;
    if (!l2) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l2)), px = ax + ex * t, py = ay + ey * t, q = (x - px) ** 2 + (y - py) ** 2;
    if (q < best) { best = q; const l = Math.sqrt(l2), k = i / 2; out = { e, x: px, y: py, dist: Math.sqrt(q), at: d[k - 1] + l * t, dx: ex / l, dy: ey / l, half: w[k - 1] + (w[k] - w[k - 1]) * t, up: up[k - 1] + (up[k] - up[k - 1]) * t, left: ex * (y - ay) - ey * (x - ax) > 0 }; }
  }
  return out;
}
function along(e: Edge, at: number) {
  const { p, d, w } = e;
  let i = 1;
  while (i < d.length - 1 && d[i] < at) i++;
  const l = d[i] - d[i - 1] || 1, f = Math.max(0, Math.min(1, (at - d[i - 1]) / l)), dx = p[i * 2] - p[i * 2 - 2], dy = p[i * 2 + 1] - p[i * 2 - 1], n = Math.hypot(dx, dy) || 1;
  return { x: p[i * 2 - 2] + dx * f, y: p[i * 2 - 1] + dy * f, dx: dx / n, dy: dy / n, half: w[i - 1] + (w[i] - w[i - 1]) * f };
}
const up0 = (e: Edge) => e.up[0], up1 = (e: Edge) => e.up[e.up.length - 1];
/** Level a road is drawn at. */
const levelOf = (e: Edge) => (e.flags & F.BRIDGE ? Math.max(1, e.level) : Math.max(0, e.level));
/** Metres up or down that no wheel takes at once. */
const RISE = 0.8;
/** The stairs of a footbridge end at most this far from where they begin, metres. */
const STAIRS = 25;
/** Added to the number of a junction for the paths that meet high above it. */
const HIGH = 2 ** 33;
/** Metres above the ground, as far as it is known: the height of a road on a bridge is that of its deck. */
const heightOf = (e: Edge, up: number) => (e.cls > 6 ? up : levelOf(e) > 0 ? Infinity : 0);
const PATHS = ['Shared path', 'Cycling path'];

/** Roads and paths as a graph, streamed in 1.5 km tiles. */
export class Network {
  readonly edges = new Map<string, Edge>();
  readonly at = new Map<number, Edge[]>();
  /** Stop lines of an edge, metres along it, and the time that the lights go by. The traffic part of the city fills them in. */
  stops?: (e: Edge) => { at: number; way: number; group: number; phase: number }[] | undefined;
  clock = 0;
  /** How far the road through a point lies below the street, and what covers it. */
  below?: (x: number, y: number, dx: number, dy: number) => Below | null;
  /** Fetches the lanes that the traffic uses, for each edge of a tile. */
  lanes?: (key: string) => Promise<LaneSet[]>;
  private marked = new Map<string, LaneSet[] | Promise<unknown>>();
  /** The lanes of a road, once their file is there. */
  lanesOf(e: Edge): LaneSet | null {
    const [key, i] = e.id.split(':'), have = this.marked.get(key);
    if (!have) void this.mark(key);
    return Array.isArray(have) ? have[Number(i)] ?? null : null;
  }
  mark(key: string) {
    const have = this.marked.get(key);
    if (have || !this.lanes) return have;
    // Without them a car keeps to where a lane usually is
    const p = this.lanes(key).then((l) => { this.marked.set(key, l); }, () => { this.marked.set(key, []); });
    this.marked.set(key, p);
    return p;
  }
  private tiles = new Map<string, Promise<void>>();
  private held = new Map<string, Edge[]>();
  private list?: Promise<{ tiles: Set<string>; names: string[] }>;
  constructor(private url: (p: string) => string, private size: number, readonly surface?: Pick<Context, 'ground' | 'deck' | 'barrier'>) {}

  private index() {
    if (!this.list) (this.list = get(this.url('nav/index.json')).then((r) => { if (!r.ok) throw new Error(`nav: HTTP ${r.status}`); return r.json(); }).then((j) => ({ tiles: new Set<string>(j.tiles), names: j.names }))).catch(() => { this.list = undefined; });
    return this.list;
  }
  /** Loads the tiles around a point and forgets the ones far behind. */
  load(x: number, y: number): Promise<unknown> {
    const cx = Math.floor(x / this.size), cy = Math.floor(y / this.size), all: Promise<void>[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) all.push(this.tile(cx + i, cy + j));
    for (const [k, es] of this.held) {
      const [a, b] = k.split('_').map(Number);
      if (Math.max(Math.abs(a - cx), Math.abs(b - cy)) < 4) continue;
      for (const e of es) {
        this.edges.delete(e.id);
        for (const n of [e.a, e.b]) { const l = this.at.get(n)?.filter((o) => o !== e); if (l?.length) this.at.set(n, l); else this.at.delete(n); }
      }
      this.held.delete(k); this.tiles.delete(k); this.marked.delete(k);
    }
    return Promise.all(all);
  }
  private tile(tx: number, ty: number) {
    const k = `${tx}_${ty}`;
    let p = this.tiles.get(k);
    if (!p) {
      p = this.index().then(async (ix) => { if (ix.tiles.has(k)) this.add(k, tx, ty, await loadContainer(this.url(`nav/${k}.bin`)), ix.names); });
      p.catch(() => this.tiles.delete(k));
      this.tiles.set(k, p);
    }
    return p;
  }
  add(key: string, tx: number, ty: number, s: Awaited<ReturnType<typeof loadContainer>>, names: string[]) {
    const ox = (tx + 0.5) * this.size, oy = (ty + 0.5) * this.size, es: Edge[] = [];
    for (let i = 0, c = 0; i < s.e_n.length; i++) {
      const n = s.e_n[i], p = new Float32Array(n * 2), d = new Float32Array(n), half = s.e_half[i] / 10, w = new Float32Array(n).fill(half), up = new Float32Array(n);
      if (s.e_room) for (let j = 0; j < n; j++) { w[j] = s.e_room[c / 2 + j] / 10; up[j] = s.e_up[c / 2 + j] / 10; }
      for (let j = 0; j < n; j++) {
        p[j * 2] = s.e_xy[c++] / 10 + ox; p[j * 2 + 1] = s.e_xy[c++] / 10 + oy;
        if (j) d[j] = d[j - 1] + Math.hypot(p[j * 2] - p[j * 2 - 2], p[j * 2 + 1] - p[j * 2 - 1]);
      }
      const e: Edge = { id: `${key}:${i}`, a: s.e_a[i], b: s.e_b[i], p, d, w, up, cls: s.e_cls[i], half, limit: s.e_limit[i], flags: s.e_flags[i], level: s.e_level[i] - 5, name: names[s.e_name[i]] };
      this.fence(e);
      // A path that jumps up on its way, where a stair or a lift is, carries no bicycle
      if (e.cls > 6) for (let j = 1; j < n; j++) if (Math.abs(up[j] - up[j - 1]) > (d[j] - d[j - 1]) * 0.4 + RISE) { e.flags &= ~F.BIKE; break; }
      es.push(e); this.edges.set(e.id, e);
      for (const v of e.a === e.b ? [e.a] : [e.a, e.b]) { const l = this.at.get(v); if (l) l.push(e); else this.at.set(v, [e]); }
    }
    this.held.set(key, es);
    const high = new Set<number>();
    for (const e of es) if (e.cls > 6) { if (up0(e) > RISE) high.add(e.a % HIGH); if (up1(e) > RISE) high.add(e.b % HIGH); }
    // The other end of the stair may have come with a tile before this one
    for (const e of es) for (const n of [e.a, e.b]) if (this.steps.has(n % HIGH)) high.add(n % HIGH);
    for (const n of high) this.part(n);
  }
  /** Junctions where a bridge ends above the ground, with only a stair or a lift between the two. */
  private steps = new Set<number>();
  /** True where the way goes on, but only by a stair or a lift. */
  stair(node: number) { return this.steps.has(node % HIGH); }
  /** Gives the paths that meet at different heights a junction of their own each, so that nobody rides from the ground onto the end of a bridge. */
  private part(node: number) {
    const ends: { e: Edge; b: boolean; up: number }[] = [];
    for (let k = 0; k < 4; k++) {
      const all = this.at.get(node + k * HIGH);
      if (!all) continue;
      for (const e of all) { if (e.a === node + k * HIGH) ends.push({ e, b: false, up: heightOf(e, up0(e)) }); if (e.b === node + k * HIGH) ends.push({ e, b: true, up: heightOf(e, up1(e)) }); }
      this.at.delete(node + k * HIGH);
    }
    ends.sort((p, q) => p.up - q.up || 0);
    let k = 0;
    ends.forEach(({ e, b, up }, i) => {
      if (i && up < Infinity && up - ends[i - 1].up > RISE) k = Math.min(3, k + 1);
      const n = node + k * HIGH, l = this.at.get(n);
      if (b) e.b = n; else e.a = n;
      if (!l) this.at.set(n, [e]); else if (!l.includes(e)) l.push(e);
    });
    if (k) this.steps.add(node); else this.steps.delete(node);
  }
  /** The mapped width of a road can reach beyond the bridge it runs over, so there it ends at the barriers. Looked at every 5 m. */
  private fence(e: Edge) {
    const barrier = this.surface?.barrier;
    if (!barrier || !(e.flags & F.BRIDGE) || e.cls > 6) return;
    const p: number[] = [], d: number[] = [], w: number[] = [], last = e.d.length - 1;
    for (let i = 0; i <= last; i++) for (let s = e.d[i], end = i < last ? e.d[i + 1] : s + 0.1; s < end - 0.01; s += 5) {
      const q = i < last ? along(e, s + 0.001) : along(e, s), room = barrier(q.x, q.y, q.dx, q.dy, levelOf(e));
      p.push(q.x, q.y); d.push(s); w.push(room === null ? q.half : Math.max(0, Math.min(q.half, room)));
    }
    e.p = Float32Array.from(p); e.d = Float32Array.from(d); e.w = Float32Array.from(w); e.up = new Float32Array(d.length);
  }
}

/** Keeps a bicycle or car on the network. Shared by every mode that uses roads. */

const one: Solid[] = [];
/** How much of its angle a craft counts, as a sine. Straight across, it would fit on no narrow street. */
const ASKEW = 0.7;

/** Metres of the grass beside a path that a guided bicycle may use to pass a post or a walker. Only one path in a thousand has a wall that near. */
const GRASS = 0.4;
/** The same for a car on a service road, which is drawn wider than the network knows: enough to pass one that is parked half on it. */
const BESIDE = 0.9;

const NONE = new Set<Edge>();

export class NetworkCourse implements Course {
  private now: Edge | null = null;
  road(at: Pose) {
    const e = this.now;
    if (!e) return undefined;
    const n = nearest(e, at.x, at.y), hx = Math.sin(at.heading), hy = Math.cos(at.heading);
    return { id: e.id, against: this.against(e, n.dx * hx + n.dy * hy >= 0 ? 1 : -1), room: (n.x - at.x) * hy - (n.y - at.y) * hx > 0 ? 1 : -1 } as const;
  }
  private near: Edge[] = [];
  private went: { e: Edge; way: number } | null = null;
  /** `bit` picks the edges this craft may use. `oneWay` makes one-way roads binding. */
  constructor(private net: Network, private bit: number, private opts: { oneWay: boolean; reach?: number; prefer?: (e: Edge) => number }) {}

  prepare(x: number, y: number) { void this.net.load(x, y).catch(() => {}); }
  /** Ground, or the flyover this road runs over. */
  height(x: number, y: number) {
    const s = this.net.surface, e = this.now;
    if (!s) return 0;
    if (!e) return s.ground(x, y);
    const n = nearest(e, x, y), level = levelOf(e);
    if (e.cls > 6) return n.up ? s.ground(n.x, n.y) + n.up : s.ground(x, y);
    const lift = s.deck(n.x, n.y, n.dx, n.dy, level) || (level ? s.deck(n.x, n.y, n.dx, n.dy, 0) : 0);
    const under = this.under(e, n);
    if (under) return s.ground(n.x, n.y) - under.down;
    // Decks are level from side to side, so measure at the centre line
    return lift ? s.ground(n.x, n.y) + lift : s.ground(x, y);
  }

  /** The ramp or tunnel that this road is in. A street above a tunnel keeps to the ground. */
  private under(e: Edge, n: Near) {
    const u = e.flags & F.BRIDGE ? null : this.net.below?.(n.x, n.y, n.dx, n.dy);
    return u && (e.level < 0 || u.cover === RAMP) ? u : null;
  }
  /** Is there a roof over the road here? */
  covered(x: number, y: number) { const e = this.now, u = e && e.cls <= 6 ? this.under(e, nearest(e, x, y)) : null; return !!u && u.cover !== RAMP; }

  async place(x: number, y: number, heading?: number): Promise<Pose | null> {
    await this.net.load(x, y);
    let best: Near | null = null, score = this.opts.reach ?? 600;
    for (const e of this.net.edges.values()) {
      if (!(e.flags & this.bit) || e.d[e.d.length - 1] < 4) continue;
      const n = nearest(e, x, y), s = n.dist + (this.opts.prefer?.(e) ?? 0) + (e.half < 1.2 ? 15 : 0);
      // The street, not the tunnel below it
      const deep = s < score && e.level < 0 && (this.under(e, n)?.cover ?? RAMP) !== RAMP ? 60 : 0;
      if (s + deep < score) { score = s + deep; best = n; }
    }
    if (!best) return null;
    // Start in the lane, not on a corner, facing the way traffic goes
    const len = best.e.d[best.e.d.length - 1], q = along(best.e, Math.max(Math.min(4, len / 2), Math.min(len - Math.min(4, len / 2), best.at)));
    const h = Math.atan2(q.dx, q.dy), way = this.way(best.e, heading === undefined ? h : heading, h), usual = this.lane(best.e, q.half);
    if (this.bit === F.CAR) await this.net.mark(best.e.id.split(':')[0]);
    const side = this.marked(best.e, way, best.at, usual) ?? usual;
    this.enter(best.e);
    return { x: q.x - q.dy * way * side, y: q.y + q.dx * way * side, heading: wrap(way > 0 ? h : h + Math.PI) };
  }
  /** Whether to say so and to slow down. A bicycle may go both ways on driveways and through car parks, and on other roads slowly, close to the pavement. */
  private against(e: Edge, way: number) { return this.wrong(e, way) && (this.bit === F.CAR || e.cls <= 5); }
  /** True against the direction of a one-way road. Cycling paths and footpaths go both ways for whoever may use them. */
  private wrong(e: Edge, way: number) { return this.opts.oneWay && (this.bit === F.CAR || e.cls <= 6) && !(e.flags & (way > 0 ? F.FWD : F.BACK)); }
  /** 1 to follow the line, -1 to go against it. One-way streets decide for themselves. */
  private way(e: Edge, heading: number, line: number) {
    if (this.wrong(e, -1)) return 1;
    if (this.wrong(e, 1)) return -1;
    return Math.cos(heading - line) >= 0 ? 1 : -1;
  }
  /** Metres left of the centre line to keep to. Singapore drives on the left. */
  private lane(e: Edge, half: number) {
    const both = (e.flags & (F.FWD | F.BACK)) === (F.FWD | F.BACK);
    if (e.cls > 6) return Math.min(0.5, half * 0.3);
    if (this.bit === F.BIKE) return Math.max(0, half - 1);
    return both ? half * 0.5 : e.cls < 5 && half > 4 ? half * 0.3 : 0;
  }
  /** Metres left of the centre line of the real lane nearest to `left`, where `at` metres along the edge. A car that has moved over stays in its new lane. */
  private marked(e: Edge, way: number, at: number, left: number) {
    const set = this.bit === F.CAR && e.cls <= 6 ? this.net.lanesOf(e) : null, n = (way > 0 ? set?.ahead : set?.back)?.length ?? 0, long = e.d[e.d.length - 1];
    let best: number | null = null;
    for (let l = 0; l < n; l++) { const o = offset(set!, way, l, way > 0 ? at : long - at, long); if (best === null || Math.abs(o - left) < Math.abs(best - left)) best = o; }
    return best;
  }
  /** Remembers the edges that can be reached from here, so a road crossing overhead is never picked up by mistake. */
  private enter(e: Edge) {
    if (this.now === e) return;
    this.now = e;
    const seen = new Set([e]), queue: [number, number][] = [[e.a, 0], [e.b, 0]], done = new Set<number>();
    while (queue.length && seen.size < 90) {
      const [n, d] = queue.shift()!;
      if (done.has(n)) continue;
      done.add(n);
      for (const o of this.net.at.get(n) ?? []) {
        if (!(o.flags & this.bit)) continue;
        seen.add(o);
        const far = d + o.d[o.d.length - 1];
        if (far < 45) queue.push([o.a === n ? o.b : o.a, far]);
      }
    }
    this.near = [...seen];
  }
  private leads = new Map<string, boolean>();
  private known = 0;
  /** False when this way soon ends for good: a driveway, a car park, a path cut off by a wall. Nobody is steered into one. */
  private goes(e: Edge, way: number) {
    if (this.known !== this.net.edges.size) { this.known = this.net.edges.size; this.leads.clear(); }
    const key = `${e.id}${way > 0 ? '+' : '-'}`;
    let ok = this.leads.get(key);
    if (ok === undefined) {
      const seen = new Set([e]), queue: [number, number][] = [[way > 0 ? e.b : e.a, e.d[e.d.length - 1]]];
      ok = queue[0][1] > 200;
      while (queue.length && !ok) {
        const [n, d] = queue.shift()!;
        for (const o of this.net.at.get(n) ?? []) {
          const w = o.a === n ? 1 : -1;
          if (seen.has(o) || !(o.flags & this.bit) || this.wrong(o, w)) continue;
          seen.add(o);
          const far = d + o.d[o.d.length - 1];
          if (far > 200) { ok = true; break; }
          queue.push([w > 0 ? o.b : o.a, far]);
        }
      }
      this.leads.set(key, ok);
    }
    return ok;
  }
  track(at: Pose, level?: number) {
    const hx = Math.sin(at.heading), hy = Math.cos(at.heading);
    const pick = (edges: Iterable<Edge>) => {
      let best: Edge | null = null, score = Infinity;
      for (const e of edges) {
        if (!(e.flags & this.bit) || Math.hypot(e.p[0] - at.x, e.p[1] - at.y) > e.d[e.d.length - 1] + 12) continue;
        const n = nearest(e, at.x, at.y);
        if (n.dist > n.half + 1.5) continue;
        const s = n.dist + (1 - Math.abs(n.dx * hx + n.dy * hy)) * 12 + (level !== undefined && levelOf(e) !== level ? 5 : 0) - (e === this.now ? 0.3 : 0);
        if (s < score) { score = s; best = e; }
      }
      return best && score < 6 ? best : null;
    };
    const e = pick(this.near) ?? pick(this.net.edges.values());
    if (e) this.enter(e);
    return !!e;
  }
  /** Metres beside a footpath that may be used just now, to get round something that stands on it. */
  private verge = 0;
  private room(n: Near, body: Body, heading?: number) {
    const { e, half, dx, dy } = n;
    // Standing askew, a car takes more of the road: its wheels reach out in front and behind
    const askew = heading === undefined || e.cls > 6 ? 0 : Math.min(ASKEW, Math.abs(dy * Math.sin(heading) - dx * Math.cos(heading)));
    const own = (body.width / 2) * Math.sqrt(1 - askew * askew) + (body.wheelbase / 2) * askew + 0.1, room = Math.max(0.12, half - own) + (e.cls > 6 && half > e.half - 0.1 ? this.verge : 0);
    return this.bit !== F.CAR || n.dist <= room || n.dist > 20 ? room : Math.max(room, this.paved(e, n.at, !!n.left) - own);
  }

  /** Metres from the middle line to the far edge of the outermost lane on one side. The line is not always in the middle of the lanes. */
  private paved(e: Edge, at: number, left: boolean) {
    const set = e.cls <= 6 ? this.net.lanesOf(e) : null, long = e.d[e.d.length - 1];
    let far = 0;
    if (set) for (const way of [1, -1]) for (let l = (way > 0 ? set.ahead : set.back).length - 1; l >= 0; l--) far = Math.max(far, offset(set, way, l, way > 0 ? at : long - at, long) * (left ? way : -way) + 1.6);
    return far;
  }

  /** What stands in the way at the height of the road we are on. Flyovers pass over things on the ground. */
  private things(x: number, y: number, reach: number, body: Body) {
    const all = solids.near(x, y, reach);
    if (!all.size) return [];
    const up = this.net.surface ? this.height(x, y) - this.net.surface.ground(x, y) : 0;
    return [...all].filter((s) => !(s as Solid).roof && s.z0 < up + (body.tall ?? HEAD) && s.z1 > up + STEP);
  }
  /** Along the road, but not through anything that stands on it. */
  move(from: Pose, to: Pose, body: Body): Move {
    const near = this.things(to.x, to.y, body.length / 2 + 3, body), path = this.now && this.now.cls > 6 ? this.now : null;
    const shut = path && near.some((s) => { const n = nearest(path, s.x, s.y); return depth([s], { x: n.x, y: n.y, heading: Math.atan2(n.dx, n.dy) }, body) > 0; });
    // Back to the path little by little once it is past
    this.verge = shut ? 1.8 : Math.max(0, this.verge - 0.02);
    const m = this.stay(from, to, body);
    if (!near.length) return m;
    const s = slide(near, from, { x: m.x, y: m.y, heading: to.heading }, body);
    if (!s.hit) return m;
    // Pushed aside, but still on the road and clear of the rest, or not moved at all
    const kept = this.stay(from, { x: s.x, y: s.y, heading: to.heading }, body), free = Math.hypot(kept.x - s.x, kept.y - s.y) < 0.02 && depth(s.hard, { x: s.x, y: s.y, heading: to.heading }, body) < 0.03;
    return free ? { ...kept, struck: true, hit: Math.max(m.hit, s.hit), along: m.along } : { ...m, struck: true, x: from.x, y: from.y, hit: Math.max(m.hit, Math.hypot(to.x - from.x, to.y - from.y)), along: undefined };
  }
  private stay(from: Pose, to: Pose, body: Body): Move {
    if (!this.now) return { x: from.x, y: from.y, hit: 0 };
    let inside: Near | null = null, score = Infinity, out: Near | null = null, over = Infinity;
    const hx = Math.sin(to.heading), hy = Math.cos(to.heading), at = nearest(this.now, from.x, from.y), up = heightOf(this.now, at.up);
    for (const e of this.near) {
      const n = nearest(e, to.x, to.y), rise = e === this.now ? 0 : Math.abs(heightOf(e, n.up) - up);
      // It passes above or below
      if (rise > RISE && rise < Infinity) continue;
      const room = this.room(n, body, to.heading), s = n.dist - room;
      if (s <= 0) {
        // Of the roads underneath, take the one that points where the craft points
        const k = n.dist / room - Math.abs(n.dx * hx + n.dy * hy) * 1.5 - (e === this.now ? 0.35 : 0) + (e.d[e.d.length - 1] < 10 && !this.goes(e, Math.sign(n.dx * hx + n.dy * hy) || 1) ? 1.5 : 0) + (this.against(e, n.dx * hx + n.dy * hy >= 0 ? 1 : -1) ? 0.8 : 0);
        if (k < score) { score = k; inside = n; }
      } else if (s < over) { over = s; out = n; }
    }
    const n = inside ?? out;
    if (!n) return { x: from.x, y: from.y, hit: 1 };
    let { x, y } = to, hit = 0;
    if (!inside) {
      // Whoever is out there already, from a route or because the road has just loaded, comes back little by little
      const was = nearest(n.e, from.x, from.y).dist, room = Math.max(this.room(n, body, to.heading), Math.min(n.dist, was - 0.03)), k = room / n.dist;
      x = n.x + (to.x - n.x) * k; y = n.y + (to.y - n.y) * k; hit = Math.max(0, n.dist - room);
      // A long way out means the data moved under us, not a kerb
      if (Math.hypot(x - from.x, y - from.y) > 4) return { x: from.x, y: from.y, hit: 1 };
    }
    this.enter(n.e);
    const e = n.e, forward = n.dx * hx + n.dy * hy >= 0;
    const way = forward ? 1 : -1, last = e.d[e.d.length - 1], node = forward ? e.b : e.a, close = (forward ? last - n.at : n.at) < 7, q = close ? along(e, forward ? last : 0) : n;
    // Nothing goes on here, or only so sharply back that it takes turning round first
    const end = close && !this.onward(e, node, Math.atan2(q.dx * way, q.dy * way), 0, NONE), ends = end && !this.others(node, e);
    return { x, y, hit, along: hit ? Math.atan2(n.dx, n.dy) + (forward ? 0 : Math.PI) : undefined, name: e.name || (e.cls > 6 ? PATHS[e.flags & F.CYCLE ? 1 : 0] : e.flags & F.LINK ? 'Slip road' : 'Service road'), limit: e.limit / 3.6, limitGuess: !!(e.flags & F.GUESS), end, warning: ends ? (this.climb(to) ? 'Stairs. Keep going to carry it, or steer to turn round' : 'The road ends here') : this.against(e, way) ? (this.bit === F.CAR ? 'Wrong way' : 'One-way road. Go on slowly, or turn round') : undefined };
  }

  private climbs = new Map<string, (Pose & { edge: Edge; up: number }) | null>();
  /**
   * Where a path ends below a bridge, or on one: the way on, up or down the stairs or by the lift. There the rider carries the bicycle.
   * The stairs themselves are not in the network. So it looks for the end of a bridge from the ground, and for any path on the ground from a bridge.
   */
  climb(at: Pose): (Pose & { up: number }) | null {
    const e = this.now;
    if (!e || e.cls < 7) return null;
    const n = nearest(e, at.x, at.y), way = n.dx * Math.sin(at.heading) + n.dy * Math.cos(at.heading) >= 0 ? 1 : -1, node = way > 0 ? e.b : e.a, last = e.d.length - 1;
    if ((way > 0 ? e.d[last] - n.at : n.at) > 7 || this.others(node, e)) return null;
    const key = `${this.net.edges.size} ${node}`;
    let to = this.climbs.get(key);
    if (to !== undefined) return to;
    const i = way > 0 ? last : 0, x = e.p[i * 2], y = e.p[i * 2 + 1], high = e.up[i];
    let least = Infinity;
    to = null;
    const see = (o: Edge, dist: number, s: number, dir: number, up: number) => {
      const score = dist - Math.min(60, dir > 0 ? o.d[o.d.length - 1] - s + this.reach(o.b, o) : s + this.reach(o.a, o)) * 0.4;
      if (score >= least) return;
      least = score;
      const q = along(o, s + dir * Math.min(1.2, o.d[o.d.length - 1] / 2));
      to = { x: q.x, y: q.y, heading: Math.atan2(q.dx * dir, q.dy * dir), edge: o, up: up - high };
    };
    for (const o of this.net.edges.values()) {
      if (o === e || o.cls < 7 || !(o.flags & this.bit) || Math.hypot(o.p[0] - x, o.p[1] - y) > o.d[o.d.length - 1] + STAIRS) continue;
      const end = o.d.length - 1;
      for (const b of [false, true]) {
        const k = b ? end : 0, dist = Math.hypot(o.p[k * 2] - x, o.p[k * 2 + 1] - y);
        if (dist < STAIRS && Math.abs(o.up[k] - high) > RISE && (high > RISE || !this.others(b ? o.b : o.a, o))) see(o, dist, b ? o.d[end] : 0, b ? -1 : 1, o.up[k]);
      }
      if (high <= RISE) continue;
      const m = nearest(o, x, y);
      if (m.dist < STAIRS && m.up < RISE && m.at > 1.3 && m.at < o.d[end] - 1.3) for (const dir of [1, -1]) see(o, m.dist, m.at, dir, m.up);
    }
    this.climbs.set(key, to);
    return to;
  }
  /** Puts the craft at the other end of the stairs. */
  carry(at: Pose): Pose | null {
    const to = this.climb(at) as (Pose & { edge: Edge }) | null;
    if (!to) return null;
    this.enter(to.edge);
    return { x: to.x, y: to.y, heading: to.heading };
  }
  /**
   * Where a rider who is pinned by a bench, a pole, a parked car or people gets on again after pushing the bicycle past.
   * Undefined while waiting is right: at a red light or behind traffic. Null when something large shuts the way for good.
   */
  round(at: Pose, body: Body, waited: number): Pose | null | undefined {
    if (!this.now || this.bit !== F.BIKE || this.light(at, 0, body) !== null) return undefined;
    const hx = Math.sin(at.heading), hy = Math.cos(at.heading), n = nearest(this.now, at.x, at.y), seen = new Set([this.now]);
    // Someone who stands facing us waits for us in turn, so nobody would ever go
    if (waited < 10) for (const m of solids.movers) if ((Math.abs(m.speed) > 0.5 || Math.cos(m.heading - at.heading) > 0.3) && m.id !== 'me' && !m.parked && m.kind !== 'person') { const x = m.x - at.x, y = m.y - at.y, far = x * hx + y * hy; if (far > 0 && far < 5 + m.l / 2 && Math.abs(x * hy - y * hx) < 1 + m.w / 2) return undefined; }
    let e = this.now, way = this.onto(n, hx, hy), s = n.at;
    for (let gone = 0.4; gone < 9; gone += 0.4) {
      s += 0.4 * way;
      const len = e.d[e.d.length - 1];
      if (s < 0 || s > len) {
        const q = along(e, way > 0 ? len : 0), on = this.onward(e, way > 0 ? e.b : e.a, Math.atan2(q.dx * way, q.dy * way), 0, seen);
        if (!on) return null;
        e = on.e; way = on.way; s = way > 0 ? 0 : e.d[e.d.length - 1]; seen.add(e);
      }
      const q = along(e, s), side = this.lane(e, q.half) * (this.against(e, way) ? -1 : 1), list = this.things(q.x, q.y, 4, body);
      const pose = (o: number) => ({ x: q.x - q.dy * way * o, y: q.y + q.dx * way * o, heading: Math.atan2(q.dx * way, q.dy * way) });
      if (list.some((o) => !(o as Partial<Mover>).kind && Math.min(o.w, o.l) > 1 && depth([o], pose(0), body) > 0)) return null;
      if (gone > 1.5) for (const o of [side, 0, -side]) if (depth(list, pose(o), body, 0.15) <= 0) { this.enter(e); return pose(o); }
    }
    return null;
  }
  private others(node: number, e: Edge) { return (this.net.at.get(node) ?? []).some((o) => o !== e && o.flags & this.bit); }
  /** Metres of road that can be reached from a junction without going back, up to 60. */
  private reach(node: number, from: Edge) {
    const seen = new Set([from]), queue = [node];
    let far = 0;
    while (queue.length && far < 60) for (const o of this.net.at.get(queue.shift()!) ?? []) if (!seen.has(o) && o.flags & this.bit) { seen.add(o); far += o.d[o.d.length - 1]; queue.push(o.a, o.b); }
    return far;
  }

  /** Follows the road ahead, through junctions, taking the branch the user leans towards. */
  guide(at: Pose, speed: number, steer: number, body: Body): Guide | null {
    let g = this.follow(at, speed, steer, body);
    // Going slowly round a sharp corner: aim closer, along the road, when the straight line to the aim cuts across it
    if (g && Math.abs(speed) < 3) for (let look = 2; look > 0.3 && !this.clear(at, g!, body); look /= 2) g = this.follow(at, speed, steer, body, look);
    if (!g) return g;
    // Against the traffic: slowly, just enough to turn off or turn round
    if (this.now) { const n = nearest(this.now, at.x, at.y); if (this.against(this.now, n.dx * Math.sin(at.heading) + n.dy * Math.cos(at.heading) >= 0 ? 1 : -1)) g.maxSpeed = Math.min(g.maxSpeed, 4); }
    const line = this.light(at, speed, body);
    if (line !== null) { g.red = true; g.open = g.maxSpeed; g.maxSpeed = Math.min(g.maxSpeed, Math.sqrt(2 * body.brake * 0.35 * line)); g.hold = true; }
    return steer ? g : this.dodge(at, speed, g, body);
  }
  off(at: Pose, body: Body) {
    let least = Infinity;
    for (const e of this.near) { const n = nearest(e, at.x, at.y); least = Math.min(least, n.dist - this.room(n, body, at.heading) - (e.cls > 5 && !(e.flags & F.BRIDGE) && e.level >= 0 && n.half > e.half - 0.1 && n.up < 0.3 ? (e.cls === 6 ? BESIDE : this.bit === F.BIKE ? GRASS : 0) : 0)); if (least <= 0) return 0; }
    return least;
  }
  private clear(at: Pose, to: { x: number; y: number }, body: Body) {
    for (const t of [0.3, 0.6]) {
      const x = at.x + (to.x - at.x) * t, y = at.y + (to.y - at.y) * t;
      if (!this.near.some((e) => { const n = nearest(e, x, y); return n.dist <= this.room(n, body) + 0.02; })) return false;
    }
    return true;
  }
  /** Steers round what stands in the lane if there is room beside it, and stops in time if there is not. */
  private dodge(at: Pose, speed: number, g: Guide, body: Body): Guide {
    const dx = g.x - at.x, dy = g.y - at.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, far = Math.max(l, body.length + 3 + Math.abs(speed) * 1.1), list = this.things(at.x + (dx / l) * far * 0.5, at.y + (dy / l) * far * 0.5, far * 0.5 + 3, body).filter((s) => { one[0] = s; return depth(one, at, body) < 0.25; });
    if (!list.length) return g;
    let hit: Solid | null = null;
    /** Metres that can be driven towards the aim, moved aside by `o`, before something is in the way. */
    const free = (o: number) => {
      const ex = dx + nx * o, ey = dy + ny * o, heading = Math.atan2(ex, ey);
      for (let s = Math.min(1.2, far); s <= far; s += 1.2) {
        const t = Math.min(1, s / l), p = { x: at.x + (dx / l) * s + nx * o * t, y: at.y + (dy / l) * s + ny * o * t, heading: s < l ? heading : Math.atan2(dx, dy) };
        for (const o of list) { one[0] = later(o, at.heading, s / Math.max(2, speed)); if (depth(one, p, body, 0.15) > 0) { hit = o; return s; } }
        if (o && !this.near.some((e) => { const n = nearest(e, p.x, p.y); return n.dist <= this.room(n, body); })) return 0;
      }
      return Infinity;
    };
    let best = 0, room = free(0);
    // Behind something that drives the same way, or waits at a light: keep a distance. Bicycles may pass a queue
    const lead = hit as Partial<Mover> & Solid | null, same = lead?.kind ? Math.cos(lead.heading - at.heading) : 0, pace = same * (lead?.speed ?? 0);
    // Unless it stands in the next lane and only sticks out a little
    if (lead?.kind && !lead.parked && pace <= 1) for (const o of [0.5, -0.5, 0.9, -0.9]) if (free(o) === Infinity) return { ...g, x: g.x + nx * o, y: g.y + ny * o };
    if (pace > 1 || (same > 0.7 && !lead!.parked && body.width > 1.2 && lead!.w > 1.2)) {
      const gap = room - 2.5 - Math.max(0, pace) * 0.7;
      return { ...g, red: false, maxSpeed: Math.max(0, Math.min(g.maxSpeed, pace + (gap > 0 ? Math.sqrt(2 * body.brake * 0.3 * gap) : gap))), hold: true };
    }
    for (let k = 1; k <= 7 && room < Infinity; k++) for (const o of [-k * 0.6, k * 0.6]) { const f = free(o); if (f > room + 1) { room = f; best = o; } }
    if (room === Infinity) return { ...g, x: g.x + nx * best, y: g.y + ny * best, maxSpeed: best ? Math.min(g.maxSpeed, Math.max(5, speed * 0.9)) : g.maxSpeed };
    return { x: g.x + nx * best, y: g.y + ny * best, maxSpeed: Math.min(g.maxSpeed, Math.sqrt(2 * body.brake * 0.4 * Math.max(0, room - 1.5))), hold: true };
  }
  /** The road to take from a junction, which is reached in direction `h`. */
  /** The road out of a junction that a guided trip takes: the one that stays closest to its line. */
  private along(node: number, seen: Set<Edge>, line: (d: number) => Pose) {
    let next: Edge | null = null, way = 1, score = 9;
    for (const o of this.net.at.get(node) ?? []) {
      if (seen.has(o) || !(o.flags & this.bit)) continue;
      const w = o.a === node ? 1 : -1, len = o.d[o.d.length - 1];
      let off = 0;
      for (const d of [Math.min(len, 5), Math.min(len, 14)]) { const p = along(o, w > 0 ? d : len - d), q = line(d); off += Math.hypot(p.x - q.x, p.y - q.y); }
      if (off < score) { score = off; next = o; way = w; }
    }
    return next && { e: next, way };
  }
  private onward(e: Edge, node: number, h: number, steer: number, seen: Set<Edge>) {
    let next: Edge | null = null, way = 1, score = Infinity;
    // Whoever came against a one-way road, or can't turn round on one, must not be left standing in the middle of it
    const any = this.bit === F.BIKE || (e.flags & (F.FWD | F.BACK)) !== (F.FWD | F.BACK);
    for (const o of this.net.at.get(node) ?? []) {
      if (o === e || seen.has(o) || !(o.flags & this.bit)) continue;
      const w = o.a === node ? 1 : -1, d = along(o, w > 0 ? 0.01 : o.d[o.d.length - 1] - 0.01), t = wrap(Math.atan2(d.dx * w, d.dy * w) - h), wrong = this.wrong(o, w);
      if (Math.abs(t) > 2.4 || (wrong && !any)) continue;
      // Prefer straight on along the same street, unless the user leans one way. Bicycles take the cycling path, and quieter roads
      const k = Math.abs(t - steer * 1.2) + (o.name === e.name ? 0 : 0.25) + Math.abs(o.cls - e.cls) * 0.08 + (steer || this.goes(o, w) ? 0 : 1) + (this.bit !== F.BIKE ? 0 : o.flags & F.CYCLE ? -0.4 : o.cls < 3 ? 0.4 : 0) + (this.against(o, w) ? 4 : 0);
      if (k < score) { score = k; next = o; way = w; }
    }
    return next && { e: next, way };
  }
  rank() { return this.now ? this.now.cls * 2 : 12; }
  /** Metres from the nose to the stop line of a light ahead that is not green, if there is still room to brake for it. */
  light(at: Pose, speed: number, body: Body, any = false, route?: (ahead: number) => Pose): number | null {
    const { stops, clock } = this.net;
    if (!this.now || !stops) return null;
    const n = nearest(this.now, at.x, at.y), far = 14 + (speed * speed) / (body.brake * 0.6), nose = body.length / 2 + 0.6, need = (speed * speed) / (2 * body.brake * 0.75);
    let e = this.now, way = n.dx * Math.sin(at.heading) + n.dy * Math.cos(at.heading) >= 0 ? 1 : -1, s = n.at, gone = 0;
    const seen = new Set([e]);
    // Junctions are mapped with many short pieces
    for (let k = 0; k < 24; k++) {
      const len = e.d[e.d.length - 1];
      let best = Infinity;
      if (e.cls <= 6) for (const q of stops(e) ?? []) {
        const d = gone + (q.at - s) * way - nose;
        // Past the line already, or too close to stop: go on
        if (q.way === way && d > -0.4 && d < far && d < best && (any || (d + 0.6 >= need && signal(clock, q.group, q.phase) > 0))) best = d;
      }
      if (best < Infinity) return Math.max(0, best);
      gone += way > 0 ? len - s : s;
      if (gone > far) return null;
      const q = along(e, way > 0 ? len : 0), node = way > 0 ? e.b : e.a, on = route ? this.along(node, seen, (d) => route(gone + d)) : this.onward(e, node, Math.atan2(q.dx * way, q.dy * way), 0, seen);
      if (!on) return null;
      e = on.e; way = on.way; s = way > 0 ? 0 : e.d[e.d.length - 1]; seen.add(e);
    }
    return null;
  }
  /** Which way along the road the craft goes. Across it, as in a tight bend, it goes on the way it came. */
  private onto(n: Near, hx: number, hy: number) {
    const { e } = n, dot = n.dx * hx + n.dy * hy, was = this.went;
    let way = dot >= 0 ? 1 : -1;
    if (was && Math.abs(dot) < 0.6) {
      if (was.e === e) way = was.way;
      else { const from = was.way > 0 ? was.e.b : was.e.a; if (n.at < 3 && e.a === from) way = 1; else if (e.d[e.d.length - 1] - n.at < 3 && e.b === from) way = -1; }
    }
    if (was?.e !== e || was.way !== way) this.went = { e, way };
    return way;
  }
  private follow(at: Pose, speed: number, steer: number, body: Body, close?: number): Guide | null {
    if (!this.now) return null;
    const n = nearest(this.now, at.x, at.y), hx = Math.sin(at.heading), hy = Math.cos(at.heading);
    let e = this.now, way = this.onto(n, hx, hy), s = n.at;
    const look = close ?? Math.max(body.wheelbase * 1.6, 3) + Math.abs(speed) * 0.55, far = 12 + (speed * speed) / (body.brake * 0.9);
    // Path speeds are advice, not limits, so a bicycle may keep its pace there
    const cap = (o: Edge) => (o.cls > 5 && this.bit === F.BIKE ? 99 : (o.limit / 3.6) * 1.05);
    // Metres left of the middle line that the craft keeps to
    let side = ((at.y - n.y) * n.dx - (at.x - n.x) * n.dy) * way;
    let left = look, aim: Guide | null = null, gone = 0, max = Math.min(body.maxSpeed, cap(e));
    let q = along(e, s), h = Math.atan2(q.dx * way, q.dy * way);
    const seen = new Set<Edge>([e]);
    while (gone < far || !aim) {
      const len = e.d[e.d.length - 1], room = way > 0 ? len - s : s, go = Math.min(room, aim ? 5 : Math.min(left, 5));
      s += go * way; gone += go; left -= go;
      side = this.marked(e, way, s, side) ?? side;
      q = along(e, s);
      const nh = Math.atan2(q.dx * way, q.dy * way), turn = Math.abs(wrap(nh - h));
      // Slow enough to take the bend that starts here
      if (turn > 0.03) max = Math.min(max, Math.sqrt((body.grip * 0.5 * Math.max(4, go + body.wheelbase * 1.2)) / turn + 2 * body.brake * 0.35 * Math.max(0, gone - 4)));
      h = nh;
      if (!aim && left <= 0.01) {
        const o = this.marked(e, way, s, side) ?? this.lane(e, q.half) * (this.bit === F.BIKE && this.against(e, way) ? -1 : 1);
        aim = { x: q.x - q.dy * way * o, y: q.y + q.dx * way * o, maxSpeed: 0 }; }
      if (go >= room - 1e-3) {
        const end = way > 0 ? e.b : e.a;
        const on = this.onward(e, end, h, steer, seen);
        if (!on) {
          // Dead end: stop in time
          max = Math.min(max, Math.sqrt(2 * body.brake * 0.5 * Math.max(0, gone - 1.5)));
          aim ??= { x: q.x + Math.sin(h) * look, y: q.y + Math.cos(h) * look, maxSpeed: 0 };
          if (gone < 4) { aim = { x: q.x + Math.sin(h) * look, y: q.y + Math.cos(h) * look, maxSpeed: 0, hold: true }; }
          break;
        }
        const limit = cap(on.e), from = way;
        max = Math.min(max, Math.sqrt(limit * limit + 2 * body.brake * 0.35 * gone));
        e = on.e; way = on.way; s = way > 0 ? 0 : e.d[e.d.length - 1]; seen.add(e);
        // Straight on in the same lane. After a left turn into the lane on the left, after a right turn into the one on the right
        const p = along(e, s), dx = p.dx * way, dy = p.dy * way, back = Math.abs(wrap(Math.atan2(dx, dy) - h)) > 0.7 ? 8 : 0;
        side = (q.y + q.dx * from * side - Math.cos(h) * back - p.y) * dx - (q.x - q.dy * from * side - Math.sin(h) * back - p.x) * dy;
      }
    }
    aim.maxSpeed = max;
    return aim;
  }

  /** Faces the other way in the opposite lane. */
  turn(at: Pose): Pose {
    if (!this.now) return at;
    const n = nearest(this.now, at.x, at.y), h = Math.atan2(n.dx, n.dy), way = Math.cos(at.heading - h) >= 0 ? -1 : 1, usual = this.lane(this.now, n.half), o = Math.min(this.marked(this.now, way, n.at, usual) ?? usual, Math.max(0, Math.max(n.half, this.paved(this.now, n.at, way > 0)) - 0.5));
    return { x: n.x - n.dy * way * o, y: n.y + n.dx * way * o, heading: wrap(way > 0 ? h : h + Math.PI) };
  }
}

const nets = new WeakMap<object, Network>();
/** One network for all road modes, so switching craft needs no new download. */
export const network = (ctx: Context) => {
  let n = nets.get(ctx.index);
  if (!n) {
    const made = (n = new Network(ctx.url, ctx.index.tileSize, ctx));
    nets.set(ctx.index, made);
    made.lanes = (key) => loadContainer(`${import.meta.env.BASE_URL}${__CITY__}/traffic/lanes_${key}.bin`).then(readLanes);
    void tunnels(ctx).then((t) => { made.below = (x, y, dx, dy) => t.find(x, y, dx, dy, 1.2); }).catch(() => {});
  }
  return n;
};
