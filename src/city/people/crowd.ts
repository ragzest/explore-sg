import type { Sections } from '../../data/schema';
import { signal } from '../../engine/signals';
import { CHAIRS, PUSH, type Wheels } from './wheels';
import { FURNITURE } from '../../engine/estate';
import { stands } from '../../engine/stands';
import { LOOKS } from './looks';

/** Kinds of path, as in pipeline/city/people.py. SIDE is the mouth of a side road, ROAD a path that is mapped along a road surface. */
export const K = { PATH: 0, SIGNAL: 1, ZEBRA: 2, PLAIN: 3, SIDE: 4, ROAD: 5 } as const;
export interface Path {
  a: number; b: number; kind: number;
  /** x, y pairs in scene metres, and metres along at each point. */
  p: Float32Array; d: Float32Array; long: number;
  /** From where to where a roof is above it, in pairs of metres along. */
  roof?: number[];
  /** Leads through a void deck, or to the lifts there. */
  deck?: boolean; shut?: boolean; /** Which tiles of blocks were there when that was found out. */ seen?: string;
  /** Metres on each side of the middle where people may walk. */
  room: number;
  /** How far anybody may step aside, to the left and to the right of the way it is drawn: to the next wall or kerb. */
  left: number; right: number;
  /** What stands there, sorted along the path: metres along, metres left of the middle, radius. */
  stand: Float32Array;
  /** Metres above the ground at each point, on footbridges and their stairs. */
  up?: Float32Array;
  /** The end that lies under the ground, at the foot of the escalators in an MRT entrance. */
  well?: number;
  /** Length of the escalators there. */
  steps?: number;
  /** People per 100 m on an ordinary afternoon. */
  busy: number;
  group: number; phase: number;
}

export function readPaths(s: Sections, tx: number, ty: number, size = 1500): Path[] {
  const out: Path[] = [], ox = (tx + 0.5) * size, oy = (ty + 0.5) * size, all = s.e_n.length, steps = s.e_step.length / 2;
  // A node is known by where it lies, in tenths of a metre, so paths join across tiles
  const node = (x: number, y: number) => Math.round(x * 10 + 1e6) * 4e6 + Math.round(y * 10 + 1e6);
  // Zigzag numbers in two bytes, in tenths of a metre
  const move = (k: number) => { const v = s.e_step[k] + s.e_more[k] * 256; return (v & 1 ? -(v + 1) / 2 : v / 2) / 10; };
  const bridges = new Map<number, number>();
  for (let i = 0; i < (s.u_edge?.length ?? 0); i++) bridges.set(s.u_edge[i], i);
  let x = ox, y = oy, u = 0, r = 0;
  for (let i = 0, c = 0, l = 0, o = 0; i < all; i++) {
    const n = s.e_n[i], p = new Float32Array(n * 2), d = new Float32Array(n), kind = s.e_kind[i], lit = kind === K.SIGNAL;
    // Each path starts from where the one before it ended
    x += s.e_at[i] / 10; y += s.e_at[all + i] / 10;
    const a = node(x, y);
    p[0] = x; p[1] = y;
    for (let j = 1; j < n; j++, c++) { const dx = move(c), dy = move(steps + c); p[j * 2] = x += dx; p[j * 2 + 1] = y += dy; d[j] = d[j - 1] + Math.hypot(dx, dy); }
    const stand = new Float32Array(s.e_stand[i] * 3);
    // An empty one fills a long gap: it stands far to the side
    for (let j = 0, m = 0; j < stand.length; j += 3, o++) { stand[j] = m += s.o_step[o] / 10; stand[j + 1] = s.o_size[o] ? (s.o_side[o] - 128) / 20 : 99; stand[j + 2] = s.o_size[o] / 20; }
    const up = bridges.has(i) ? Float32Array.from({ length: n }, () => { const v = s.u_up[u++]; return (v > 215 ? v - 256 : v) / 10; }) : undefined;
    const roof: number[] = [];
    for (; r < (s.r_edge?.length ?? 0) && s.r_edge[r] === i; r++) roof.push((s.r_from[r] / 255) * d[n - 1], (s.r_to[r] / 255) * d[n - 1]);
    const well = up && up[0] < -1 ? a : up && up[n - 1] < -1 ? node(x, y) : undefined;
    const flight = well === undefined ? undefined : well === a ? d[1] : d[n - 1] - d[n - 2];
    const deck = !!up && up.every((v) => v >= 0 && v < 1);
    out.push({ up, roof, deck, well, steps: flight, stand, left: s.e_left[i] / 20, right: s.e_right[i] / 20, a, b: node(x, y), kind, p, d, long: d[n - 1], room: s.e_room[i] / 20, busy: Math.max(s.e_busy[i] / 5, deck ? DECKS : 0), group: lit ? s.e_light[l * 2] : 0, phase: lit ? s.e_light[l++ * 2 + 1] : 0 });
  }
  return out;
}

/** People on every 100 m of a way through a void deck: neighbours who come home or go out. A guess. */
const DECKS = 10;
/** Half the width of somebody who walks, and the least distance between the middles of two people. */
const BODY = 0.26, APART = 0.58;
/** How far out of line people go round a vehicle that stands on a crossing, metres. */
const ASIDE = 4;
/** The largest thing that stands beside a path, metres from its middle. */
const WIDEST = 1.3;
/** Index of the first thing on a path at or after a point along it. */
function first(stand: Float32Array, from: number) {
  let a = 0, b = stand.length / 3;
  while (a < b) { const m = (a + b) >> 1; if (stand[m * 3] < from) a = m + 1; else b = m; }
  return a * 3;
}
/** The place across a path, nearest to `lane`, where nothing stands between two points along it. NaN where there is no way through. */
export function free(e: Path, from: number, to: number, lane: number) {
  const { stand } = e, i0 = first(stand, from - WIDEST), near = (i: number) => stand[i] + stand[i + 2] > from && stand[i] - stand[i + 2] < to;
  let i1 = i0;
  while (i1 < stand.length && stand[i1] < to + WIDEST) i1 += 3;
  const clear = (v: number) => { for (let i = i0; i < i1; i += 3) if (near(i) && Math.abs(v - stand[i + 1]) < stand[i + 2] + BODY - 0.005) return false; return true; };
  lane = Math.max(-e.right, Math.min(e.left, lane));
  if (i0 === i1 || clear(lane)) return lane;
  let best = NaN;
  for (let i = i0; i < i1; i += 3) {
    if (!near(i)) continue;
    for (const k of [-1, 1]) { const v = stand[i + 1] + k * (stand[i + 2] + BODY); if (v <= e.left && v >= -e.right && !(Math.abs(v - lane) >= Math.abs(best - lane)) && clear(v)) best = v; }
  }
  return best;
}
/** The way past vehicles that stand on a path: the place across it, nearest to `off`, that is clear of them between two points along it. On a road people may walk up to {@link ASIDE} metres out of line, and less near the kerb. */
function past(e: Path, s: number, way: number, off: number, cars: readonly Car[]) {
  const road = e.kind !== K.PATH, p = along(e, s), px = p.x, py = p.y, dx = p.dx * way, dy = p.dy * way, most = Math.min(ASIDE, 0.8 + Math.min(s, e.long - s)), l = road ? most : way > 0 ? e.left : e.right, r = road ? most : way > 0 ? e.right : e.left;
  let lo = Infinity, hi = -Infinity;
  for (const c of cars) {
    const vx = c.x - px, vy = c.y - py;
    if (vx > 9 || vx < -9 || vy > 9 || vy < -9 || Math.abs(c.speed) > 0.4) continue;
    // The box of the vehicle, seen along the path
    const f = vx * dx + vy * dy, side = vy * dx - vx * dy, k = Math.abs(Math.sin(c.heading) * dx + Math.cos(c.heading) * dy), q = Math.sqrt(Math.max(0, 1 - k * k)), long = (c.l * k + c.w * q) / 2 + BODY, wide = (c.l * q + c.w * k) / 2 + BODY + 0.08;
    if (f - long > 2.4 || f + long < -0.1) continue;
    lo = Math.min(lo, side - wide); hi = Math.max(hi, side + wide);
  }
  if (off <= lo || off >= hi) return off;
  const left = hi <= l ? hi - off : Infinity, right = lo >= -r ? off - lo : Infinity;
  return left === Infinity && right === Infinity ? off : left < right ? hi : lo;
}
/** Does furniture of a void deck stand on this way? The files are made for what stood there then. */
let blocks = '';
function shut(e: Path) {
  if (!e.deck) return false;
  if (e.seen === blocks) return !!e.shut;
  e.seen = blocks; e.shut = false;
  const n = e.p.length;
  for (const s of stands.values()) for (let i = 0; i < s.length; i += 5) {
    const x = s[i], y = -s[i + 1], kind = s[i + 4];
    if (kind === FURNITURE.CAR || kind >= FURNITURE.LIFT || Math.abs(x - e.p[0]) > 90 || Math.abs(y - e.p[1]) > 90) continue;
    for (let k = 2; k < n; k += 2) {
      const ax = e.p[k - 2], ay = e.p[k - 1], dx = e.p[k] - ax, dy = e.p[k + 1] - ay, f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(ax + dx * f - x, ay + dy * f - y) < 1.05) { e.shut = true; return true; }
    }
  }
  return false;
}
/** Is there a way through from one end to the other? */
const passable = (e: Path) => { for (let i = 0; i < e.stand.length; i += 3) if (Number.isNaN(free(e, e.stand[i] - 0.3, e.stand[i] + 0.3, 0))) return false; return true; };

/** The paths around the camera, streamed in 1.5 km tiles. */
export class Paths {
  readonly tiles = new Map<string, Path[]>();
  readonly at = new Map<number, Path[]>();
  private asked = new Set<string>();
  constructor(private load: (key: string) => Promise<Path[]>, private has: (key: string) => boolean, private size = 1500) {}

  prepare(x: number, y: number, reach: number) {
    const s = this.size, lo = (v: number) => Math.floor((v - reach) / s), hi = (v: number) => Math.floor((v + reach) / s);
    for (let i = lo(x); i <= hi(x); i++) for (let j = lo(y); j <= hi(y); j++) {
      const k = `${i}_${j}`;
      if (this.asked.has(k) || !this.has(k)) continue;
      this.asked.add(k);
      this.load(k).then((ps) => this.add(k, ps)).catch(() => {});
    }
    for (const k of this.tiles.keys()) {
      const [i, j] = k.split('_').map(Number);
      if (Math.max(Math.abs((i + 0.5) * s - x), Math.abs((j + 0.5) * s - y)) > s * 2 + reach) this.drop(k);
    }
  }
  add(k: string, ps: Path[]) {
    ps = ps.filter(passable);
    this.asked.add(k); this.tiles.set(k, ps);
    for (const e of ps) for (const n of e.a === e.b ? [e.a] : [e.a, e.b]) { const l = this.at.get(n); if (l) l.push(e); else this.at.set(n, [e]); }
  }
  private drop(k: string) {
    const gone = new Set(this.tiles.get(k));
    for (const e of gone) for (const n of [e.a, e.b]) { const l = this.at.get(n)?.filter((o) => !gone.has(o)); if (l?.length) this.at.set(n, l); else this.at.delete(n); }
    this.tiles.delete(k); this.asked.delete(k);
  }
}

/** May somebody who walks at `speed` set out over a crossing with lights now? */
export function mayCross(e: Path, time: number, speed: number) {
  if (e.kind !== K.SIGNAL) return true;
  const need = Math.min(20, Math.max(6, e.long / speed - 3));
  return signal(time, e.group, e.phase) === 0 && signal(time + need, e.group, e.phase) === 0;
}

export interface Walker {
  look: number; x: number; y: number; /** Metres above the ground, on a footbridge. */ up: number; heading: number; /** Metres a second right now, and at an easy walk. */ speed: number; pace: number;
  /** Share of the stride, 0 to 1. */ phase: number; /** Looks at a phone. */ phone: boolean; /** Out for a run. */ runs: boolean; /** Carries the bag that belongs to the looks. */ bag: boolean; tall: number;
  /** Numbers from 0 to 1 that pick colours. */ top: number; bottom: number; skin: number;
  e: Path; way: 1 | -1; s: number; /** Metres left of the middle of the path. */ off: number; lane: number; next: Path | null;
  /** Stands here and does not walk. */ still: boolean; /** Speaks with somebody who stands opposite. */ talks: boolean; /** Waits this far before the kerb. */ back: number; waiting: boolean;
  /** Walks beside this person. */ lead: Walker | null; /** Came with this person, and walks beside them again above the escalator. */ pal: Walker | null; /** Has another adult beside them, too close for an open umbrella. */ close: boolean; /** A pram, which finds its way like a person and has somebody behind it, or somebody in a wheelchair. */ wheels?: Wheels; /** Pushes the pram that is their `lead`. */ pushes: boolean; /** Stands on an escalator. */ rides: boolean; age: number; /** Seconds at the kerb so far, and seconds without getting on. */ held: number; stuck: number; /** Age before which they do not turn back again. */ turns: number; pushed: boolean; /** Time since the last step, whether there was one in this frame, and in which frames they come. */ due: number; moved: boolean; slot: number; /** Where the path would have them now. */ px: number; py: number;
}
interface Mover { x: number; y: number; heading: number; speed: number }
/** A vehicle: `w` across and `l` along its heading. */
export interface Car extends Mover { w: number; l: number }
/** Is a car about to drive over this path? With `sure`, only one that is too close to stop counts. */
export function danger(e: Path, cars: readonly Car[], sure: boolean) {
  const n = e.p.length, ax = e.p[0], ay = e.p[1], dx = e.p[n - 2] - ax, dy = e.p[n - 1] - ay;
  for (const c of cars) {
    if (c.speed < 0.6 || Math.abs(c.x - ax) > 70 || Math.abs(c.y - ay) > 70) continue;
    const s = Math.sin(c.heading), k = Math.cos(c.heading), det = s * dy - k * dx;
    if (Math.abs(det) < 0.2 * e.long) continue;
    // Where the line that the car drives meets the path, as metres ahead of it and as a share of the path
    const far = ((ax - c.x) * dy - (ay - c.y) * dx) / det, at = ((ax - c.x) * k - (ay - c.y) * s) / det;
    if (at > -0.15 && at < 1.15 && far > -c.l / 2 && far < (sure ? 3 + (c.speed * c.speed) / 5 : 4 + c.speed * Math.min(5, e.long / 1.2))) return true;
  }
  return false;
}

/** Can wheels go here? Not on stairs or escalators, but up a ramp of one in ten. */
export function rolls(e: Path) {
  if (e.well !== undefined) return false;
  if (e.up) for (let i = 1; i < e.d.length; i++) if (Math.abs(e.up[i] - e.up[i - 1]) > 0.1 * (e.d[i] - e.d[i - 1]) + 0.05) return false;
  return true;
}
/** Metres by which wheels are wider than somebody on foot, on each side. */
const wider = (w: Walker) => (w.wheels ? 0.1 : 0);

/** Is there a roof overhead: a covered walkway, or a block of flats? */
export const sheltered = (w: { e: Path; s: number; up: number }) => { const { roof } = w.e; if (w.up > 0 && w.up < 1) return true; if (roof) for (let i = 0; i < roof.length; i += 2) if (w.s > roof[i] && w.s < roof[i + 1]) return true; return false; };
const spot = { x: 0, y: 0, dx: 0, dy: 1, up: 0 };
/** People further apart than this in height are on different levels, metres. */
const LEVEL = 1.6;
/** Point on a path at a distance along it, with the direction in which it was drawn. The result is reused. */
function along(e: Path, s: number) {
  const { p, d } = e;
  let i = 1;
  while (i < d.length - 1 && d[i] < s) i++;
  const l = d[i] - d[i - 1] || 1e-6, f = Math.max(0, Math.min(1, (s - d[i - 1]) / l)), dx = p[i * 2] - p[i * 2 - 2], dy = p[i * 2 + 1] - p[i * 2 - 1], n = Math.hypot(dx, dy) || 1;
  spot.x = p[i * 2 - 2] + dx * f; spot.y = p[i * 2 - 1] + dy * f; spot.dx = dx / n; spot.dy = dy / n; spot.up = e.up ? e.up[i - 1] + (e.up[i] - e.up[i - 1]) * f : 0;
  return spot;
}
/** Metres from the foot of the escalators, or nothing where there are none ahead: in the station and just inside its door people keep to the one on their left. */
export function below(e: Path, s: number) {
  if (e.well === undefined || e.steps === undefined) return undefined;
  const l = e.well === e.a ? s : e.long - s;
  return l < e.steps + 1.4 ? l : undefined;
}
/** Metres a second on an escalator, on which everybody stands, and metres from one person to the next. */
const RIDE = 0.65, STEP = 0.85;
/** Shares of those who set out with a pram and in a wheelchair, and who they are. Made up. */
const WITH_PRAM = 0.022, IN_CHAIR = 0.01, looks = (...ids: string[]) => ids.map((id) => LOOKS.findIndex((l) => l.id === id)), PARENTS = looks('casual', 'weekend', 'kakak', 'abang', 'engineer', 'commuter', 'auntie'), SEATED = looks('uncle', 'elder', 'auntie', 'engineer');
const index = new Map(LOOKS.map((l, i) => [l.id, i])), total = LOOKS.reduce((n, l) => n + l.share, 0);

/** People on every 100 m of even the quietest path, by day. A guess: Singapore's estates and park connectors are seldom empty. */
const QUIET = 2.5;
/** Looks of people from abroad, and how busy a path has to be for them to come as often as LOOKS says. */
const AWAY = [index.get('visitor')!, index.get('tourist')!], CENTRAL = 25;
/** Seconds in which nobody turns back a second time. */
const TURNED = 25;
/** How far apart two people stand who talk, metres. */
const TALK = 0.85;
/** People who keep to the paths, choose their way at each corner and wait for the green man. */
export class Crowd {
  readonly all: Walker[] = [];
  /** Metres within which people are, chosen so that a busy street has as many as it should. */
  reach = 0;
  private near: { e: Path; weight: number }[] = []; private weight = 0; private want = 0; private look = 0; private fresh = true; private cx = 0; private cy = 0;
  constructor(private paths: Paths, private random: () => number = Math.random) {}

  private out: Walker[] = [];
  /** Those who are on a road now. Somebody who waits at the kerb is not. The same array each time. */
  crossing(): readonly Walker[] {
    this.out.length = 0;
    for (const w of this.all) if (!w.still && w.e.kind !== K.PATH) this.out.push(w);
    return this.out;
  }

  clear() { this.all.length = 0; this.look = 0; this.fresh = true; }

  /** Finds the paths around a point, nearest first, until `most` people would be on them. */
  private survey(x: number, y: number, reach: number, most: number, share: number) {
    const found: { e: Path; d: number; weight: number }[] = [];
    blocks = [...stands.keys()].join();
    for (const [k, ps] of this.paths.tiles) {
      const [i, j] = k.split('_').map(Number), h = 750 + reach + 100;
      if (Math.abs((i + 0.5) * 1500 - x) > h || Math.abs((j + 0.5) * 1500 - y) > h) continue;
      for (const e of ps) {
        const m = (e.p.length >> 2) * 2, d = Math.hypot(e.p[m] - x, e.p[m + 1] - y);
        if (d < reach && e.kind === K.PATH && e.long > 1.5 && !shut(e)) found.push({ e, d, weight: (Math.max(QUIET, e.busy) * e.long * share * (e.well === undefined ? 1 : 3)) / 100 });
      }
    }
    found.sort((a, b) => a.d - b.d);
    let sum = 0, n = 0;
    while (n < found.length && (sum < most || found[n].d < 60)) sum += found[n++].weight;
    this.near = found.slice(0, n); this.weight = sum; this.want = Math.min(most, Math.round(sum)); this.reach = n < found.length ? Math.max(60, found[n - 1].d) : reach;
  }

  /** `most` people at a time within `reach` metres. `share` is how busy it is now, 1 on an ordinary afternoon. */
  update(dt: number, time: number, x: number, y: number, reach: number, most: number, share: number, cars: readonly Car[] = []) {
    if (Math.hypot(x - this.cx, y - this.cy) > reach) { this.all.length = 0; this.fresh = true; this.look = 0; }
    this.cx = x; this.cy = y;
    if ((this.look -= dt) <= 0) { this.look = 1; this.survey(x, y, reach, most, share); }
    const all = this.all;
    for (let i = all.length - 1; i >= 0; i--) {
      const w = all[i];
      if ((!w.pushes && Math.hypot(w.x - x, w.y - y) > this.reach * 1.15 + 12) || w.age < 0) { w.age = -1; all.splice(i, 1); }
    }
    for (const w of all) if (w.lead && w.lead.age < 0) { if (w.pushes) w.age = -1; w.lead = null; }
    // The first people may appear anywhere, later ones only at a distance
    for (let k = this.fresh ? this.want * 2 : 3; k > 0 && all.length < this.want; k--) this.spawn(x, y, this.fresh ? 3 : Math.min(70, this.reach * 0.7));
    if (this.near.length) this.fresh = false;
    this.row.length = 0;
    this.row.push(...all); this.row.sort((a, b) => a.x - b.x);
    // Riders on the footpath concern everybody, other vehicles only those on the road
    this.bikes.length = 0;
    for (const c of cars) if (c.w < 1.2 && Math.abs(c.x - x) < reach && Math.abs(c.y - y) < reach) this.bikes.push(c);
    // People far away move in every second or fourth frame, by as much
    this.beat++;
    for (let i = 0; i < this.row.length; i++) {
      const w = this.row[i], d = Math.max(Math.abs(w.x - x), Math.abs(w.y - y));
      w.due += dt; w.moved = d < 30 || (this.beat + w.slot) % (d < 80 ? 2 : 4) === 0 || w.due > 0.09;
      if (w.pushes) continue;
      if (w.moved) { this.step(i, w.due, time, cars); w.due = 0; }
    }
    this.part(cars);
    // Hands on the handle, wherever the pram is now
    for (const w of all) if (w.pushes && w.lead) {
      const { lead } = w;
      w.x = lead.x - Math.sin(lead.heading) * PUSH; w.y = lead.y - Math.cos(lead.heading) * PUSH; w.heading = lead.heading; w.speed = lead.speed;
      w.e = lead.e; w.way = lead.way; w.s = lead.s; w.off = lead.off; w.next = lead.next; w.up = lead.up; w.waiting = lead.waiting; w.age += dt;
    }
  }

  /** Everybody from west to east, so that whoever is close by is quickly found. */
  private row: Walker[] = []; private bikes: Car[] = []; private beat = 0;
  /** Moves people out of each other, and out of whatever stands there. */
  private part(cars: readonly Car[]) {
    const { row } = this;
    for (let i = 0; i < row.length; i++) for (let j = i + 1; j < row.length && row[j].x - row[i].x < APART + 0.3; j++) {
      const a = row[i], b = row[j];
      let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      const apart = APART + wider(a) + wider(b);
      if (d >= apart || (a.rides && b.rides) || Math.abs(a.up - b.up) > LEVEL) continue;
      if (d < 0.01) { dx = 0.01; dy = 0; d = 0.01; }
      if (d < apart - 0.02) a.pushed = b.pushed = true;
      const push = (apart - d) / d, firm = a.still || a.rides || a.pushes, share = firm === (b.still || b.rides || b.pushes) ? 0.5 : firm ? 0 : 1;
      a.x -= dx * push * share; a.y -= dy * push * share; b.x += dx * push * (1 - share); b.y += dy * push * (1 - share);
    }
    for (const w of row) {
      if (!w.moved || w.still || w.pushes) continue;
      this.around(w, w.e); if (w.next) this.around(w, w.next);
      // Out of a bicycle or a car that stands there, or a bus where the path runs on the road, by the shortest way. The way round it comes from past()
      if (w.up < LEVEL) for (const c of cars) {
        const dx = w.x - c.x, dy = w.y - c.y;
        if (Math.abs(c.speed) > 0.4 || Math.abs(dx) > 8 || Math.abs(dy) > 8) continue;
        const s = Math.sin(c.heading), k = Math.cos(c.heading), f = dx * s + dy * k, side = dx * k - dy * s, a = c.l / 2 + BODY - Math.abs(f), b = c.w / 2 + BODY - Math.abs(side);
        if (a <= 0 || b <= 0) continue;
        // One that stands along the path is passed at its side
        const p = along(w.e, w.s), end = a < b && Math.abs(p.dx * s + p.dy * k) < 0.7;
        const go = Math.min(end ? a : b, 0.12), u = end ? (f < 0 ? -go : go) : 0, v = end ? 0 : side < 0 ? -go : go;
        w.x += s * u + k * v; w.y += k * u - s * v; w.pushed = true;
      }
    }
  }
  private around(w: Walker, e: Path) {
    const { stand } = e;
    // Not through the wall
    let p = along(e, w.s);
    const deep = e === w.e ? below(e, w.s) : undefined;
    if (deep !== undefined) {
      // On an escalator nobody is pushed aside, and the height is that of the step they stand on
      const on = deep < e.steps!, side = ((w.y - p.y) * p.dx - (w.x - p.x) * p.dy) * w.way, over = Math.max(-0.05, Math.min(0.05, on ? side - e.room : 0));
      w.x += p.dy * w.way * over; w.y -= p.dx * w.way * over;
      w.up = along(e, w.s + (w.x - p.x) * p.dx + (w.y - p.y) * p.dy).up;
      return;
    }
    if (e === w.e && w.s > 0.6 && w.s < e.long - 0.6) {
      const side = (w.y - p.y) * p.dx - (w.x - p.x) * p.dy, over = Math.abs(side) - Math.max(0, (side > 0 ? e.left : e.right) - wider(w));
      if (over > 0) { w.x += p.dy * over * Math.sign(side); w.y -= p.dx * over * Math.sign(side); }
    }
    if (!stand.length) return;
    const near = e === w.e ? w.s : e.a === (w.way > 0 ? w.e.b : w.e.a) ? 0 : e.long;
    for (let i = first(stand, near - 1.8); i < stand.length && stand[i] < near + 1.8; i += 3) {
      p = along(e, stand[i]);
      const dx = w.x - (p.x - p.dy * stand[i + 1]), dy = w.y - (p.y + p.dx * stand[i + 1]), d = Math.hypot(dx, dy), most = stand[i + 2] + BODY + wider(w) - 0.04;
      if (d < most && d > 1e-3) { w.x += (dx / d) * (most - d); w.y += (dy / d) * (most - d); }
    }
  }

  private pick(who = this.random() * total, but: readonly number[] = []) { let i = 0; while (i < LOOKS.length - 1 && (but.includes(i) || (who -= LOOKS[i].share) > 0)) i++; return i; }

  private spawn(x: number, y: number, clear: number) {
    let r = this.random() * this.weight, i = 0;
    while (i < this.near.length - 1 && (r -= this.near[i].weight) > 0) i++;
    const e = this.near[i]?.e;
    if (!e) return;
    // Out of the ground at a station, or from somewhere along the path
    const s = e.well === undefined ? this.random() * e.long : e.well === e.a ? STEP : e.long - STEP, way = e.well === undefined ? (this.random() < 0.5 ? 1 : -1) : e.well === e.a ? 1 : -1, p = along(e, s);
    if (Math.hypot(p.x - x, p.y - y) < (e.well === undefined ? clear : 2) || Number.isNaN(free(e, s - 0.5, s + 0.5, 0))) return;
    if (e.well !== undefined && this.all.some((w) => w.rides && w.e === e && w.way === way && Math.abs(w.s - s) < STEP * 2)) return;
    let look = this.pick();
    // Sightseers seldom come to quiet estates
    if (AWAY.includes(look) && this.random() > e.busy / CENTRAL) look = this.pick(this.random() * (total - LOOKS.reduce((n, l, k) => n + (AWAY.includes(k) ? l.share : 0), 0)), AWAY);
    if (rolls(e) && this.wheeled(e, s, way)) return;
    // Children do not walk alone
    const child = LOOKS[look].child, pal = child || this.random() < 0.28;
    if (child) look = index.get(LOOKS[look].with[Math.floor(this.random() * LOOKS[look].with.length)])!;
    // Some run, in clothes for it, where there is room and few people
    const runs = !child && LOOKS[look].sport && e.kind === K.PATH && !e.up && e.busy < 3 && this.random() < 0.22;
    const still = !runs && !child && e.busy > 2 && e.room > 0.45 && s > 2 && s < e.long - 2 && Math.max(e.left, e.right) > 0.5 && this.random() < 0.13, one = this.person(look, e, s, way, still);
    if (runs) { one.runs = true; one.phone = one.bag = false; one.pace *= 1.95; one.speed = one.pace; }
    this.all.push(one);
    if (still) { this.settle(one, e, s, way); return; }
    if (!pal || runs) return;
    const kin = LOOKS[look].with, other = child ? (this.random() < 0.5 ? index.get('boy')! : index.get('girl')!) : index.get(kin[Math.floor(this.random() * kin.length)])!;
    const two = this.person(other, e, e.well === undefined ? s : s - way * STEP, way, false);
    two.lead = two.pal = one; two.phone = false; one.phone = false; one.close = two.close = !child;
    one.pace = two.pace = Math.min(one.pace, two.pace);
    this.all.push(two);
  }

  /** Whoever stands about has a reason to: a talk with somebody, face to face and out of the way, or a phone. */
  private settle(one: Walker, e: Path, s: number, way: 1 | -1) {
    const kin = LOOKS[one.look].with, two = this.person(index.get(kin[Math.floor(this.random() * kin.length)])!, e, s, way, true), t = s + (this.random() < 0.5 ? TALK : -TALK), p = along(e, t), side = one.off * way;
    // Both on the same side of the path, where nothing stands
    const v = free(e, Math.min(s, t) - 0.4, Math.max(s, t) + 0.4, side), room = t > 0.5 && t < e.long - 0.5 && Math.abs(v - side) < 0.05, x = p.x - p.dy * side, y = p.y + p.dx * side;
    if (this.random() < 0.6 && room && !LOOKS[two.look].child && !this.all.some((w) => w !== one && Math.hypot(w.x - x, w.y - y) < 0.6)) {
      two.x = two.px = x; two.y = two.py = y; two.s = t; two.up = p.up; two.off = one.off;
      one.heading = Math.atan2(x - one.x, y - one.y); two.heading = one.heading + Math.PI;
      two.phase = one.phase + 0.5; one.talks = two.talks = one.close = two.close = true; one.phone = two.phone = false;
      this.all.push(two);
    } else if (LOOKS[one.look].phone) one.phone = true;
    // Nothing to look at and nobody to talk to: walks on
    else { one.still = false; one.speed = one.pace; one.heading = Math.atan2(along(e, s).dx * way, along(e, s).dy * way); }
  }

  /** Now and then somebody with a pram, or in a wheelchair. */
  private wheeled(e: Path, s: number, way: 1 | -1) {
    const r = this.random();
    if (r > WITH_PRAM + IN_CHAIR || s < 1.5 || s > e.long - 1.5) return false;
    const pram = r < WITH_PRAM;
    if (!pram && this.all.filter((w) => w.wheels === 'chair').length >= CHAIRS) return false;
    const among = pram ? PARENTS : SEATED, one = this.person(among[Math.floor(this.random() * among.length)], e, s, way, false);
    one.wheels = pram ? 'pram' : 'chair'; one.pace *= 0.9; one.back = Math.max(one.back, 1.3); one.phone = one.bag = false; one.tall = 1; one.close = true;
    one.next = this.choose(one);      // again, now that stairs are out of the question
    this.all.push(one);
    if (pram) { const two = this.person(one.look, e, s, way, false); two.lead = one; two.pushes = two.close = true; two.phone = two.bag = false; two.tall = 1; this.all.push(two); }
    return true;
  }

  /** Metres left of the middle where nothing stands. */
  private lane(e: Path, s: number, way: number, off: number) { const v = free(e, s - 0.5, s + 0.5, off * way); return (Number.isNaN(v) ? 0 : v) * way; }
  private person(look: number, e: Path, s: number, way: 1 | -1, still: boolean): Walker {
    const r = this.random, l = LOOKS[look], lane = still ? (r() < 0.5 ? 1 : -1) : 0.25 + 0.75 * r(), off = below(e, s) === undefined ? this.lane(e, s, way, lane * e.room) : e.room, p = along(e, s), h = Math.atan2(p.dx * way, p.dy * way);
    const w: Walker = {
      look, x: p.x - p.dy * way * off, y: p.y + p.dx * way * off, up: p.up, heading: still ? h + (lane > 0 ? Math.PI / 2 : -Math.PI / 2) + (r() - 0.5) * 1.6 : h, speed: still ? 0 : l.pace, pace: l.pace * (0.88 + 0.26 * r()), phase: r(), runs: false, bag: r() < 0.65,
      phone: l.phone && r() < (still ? 0.7 : 0.16), tall: 0.95 + 0.1 * r(), top: r(), bottom: r(), skin: r(), e, way, s, off, lane, next: null, still, talks: false, back: 0.9 + 2.3 * r(), waiting: false, lead: null, pal: null, close: false, pushes: false, rides: below(e, s) !== undefined, age: 0, held: 0, stuck: 0, turns: 0, pushed: false, due: 0, moved: false, slot: Math.floor(r() * 4), px: 0, py: 0,
    };
    w.px = w.x; w.py = w.y; w.next = this.choose(w);
    return w;
  }

  /** The way on from the end of this path: mostly straight ahead and where others go. Back again at a dead end. */
  private choose(w: Walker): Path | null {
    const { e } = w, node = w.way > 0 ? e.b : e.a, p = along(e, w.way > 0 ? e.long : 0), dx = p.dx * w.way, dy = p.dy * w.way;
    let sum = 0, got: Path | null = null;
    for (const o of this.paths.at.get(node) ?? []) {
      if (o === e || (w.wheels && !rolls(o)) || shut(o)) continue;
      const out = o.a === node, q = along(o, out ? 0 : o.long), c = (q.dx * dx + q.dy * dy) * (out ? 1 : -1);
      const end = (this.paths.at.get(out ? o.b : o.a)?.length ?? 1) < 2;
      let v = (0.4 + Math.min(12, o.busy)) * (c > 0.5 ? 1 : c > -0.3 ? 0.4 : 0.06);
      if (o.kind === K.PLAIN) v *= 0.12; else if (o.kind === K.ROAD) v *= 0.04;
      if (o.well) v *= 1.5; else if (end && o.deck) v *= 0.8; else if (end) v *= o.long < 12 ? 0.02 : 0.3;
      sum += v;
      if (this.random() * sum < v) got = o;
    }
    return got;
  }

  private step(n: number, dt: number, time: number, cars: readonly Car[]) {
    const { row } = this, w = row[n];
    w.age += dt;
    if (w.still) { w.phase += dt / 8; return; }
    // One behind the other on an escalator, together again after it
    const deep = below(w.e, w.s);
    if (w.lead && below(w.lead.e, w.lead.s) !== undefined) { const { lead } = w; w.e = lead.e; w.way = lead.way; w.s = Math.max(0, Math.min(w.e.long, lead.s - lead.way * STEP)); w.off = lead.off; w.next = lead.next; w.lead = null; }
    else if (!w.lead && w.pal && deep === undefined) { if (w.pal.age < 0) w.pal = null; else if (w.pal.e === w.e && w.pal.way === w.way && below(w.e, w.pal.s) === undefined) w.lead = w.pal; }
    w.rides = deep !== undefined && deep < w.e.steps!;
    const { lead } = w;
    let tx: number, ty: number, ahead: number, want = w.pace;
    if (lead) {
      // Beside the other person where there is room, otherwise behind
      const e = lead.e, p = along(e, lead.s), off = lead.off + (lead.off - 0.62 >= -(lead.way > 0 ? e.right : e.left) ? -0.62 : 0.62), hx = Math.sin(lead.heading), hy = Math.cos(lead.heading);
      const v = !lead.waiting && off <= (lead.way > 0 ? e.left : e.right) ? free(e, lead.s - 0.6, lead.s + 0.6, off * lead.way) * lead.way : NaN;
      if (Math.abs(v - lead.off) > 0.5) { tx = p.x - p.dy * lead.way * v; ty = p.y + p.dx * lead.way * v; } else { tx = lead.x - hx * 0.85; ty = lead.y - hy * 0.85; }
      w.s = lead.s; w.way = lead.way; w.off = lead.off; w.next = lead.next; w.up = lead.up;
      const gap = Math.hypot(tx - w.x, ty - w.y);
      want = lead.speed < 0.1 && gap < 0.35 ? 0 : Math.min(lead.speed + gap * 1.2, w.pace * 1.5);
      ahead = gap; w.waiting = lead.waiting; w.e = lead.e;
      // Too far ahead of the other person: slower, without turning round for that
      if (lead.speed >= 0.1 && gap < 2) { const f = (w.x - tx) * hx + (w.y - ty) * hy; want = Math.min(Math.max(0, lead.speed - f * 1.2), w.pace * 1.5); tx += hx * (Math.max(0, f) + 0.6); ty += hy * (Math.max(0, f) + 0.6); }
      if (want < 0.05) { tx = w.x + Math.sin(lead.heading); ty = w.y + Math.cos(lead.heading); }
    } else {
      const left = w.way > 0 ? w.e.long - w.s : w.s;
      // On a small island between two crossings there is less room to keep away from the kerb
      const back = Math.min(w.back, w.e.long * 0.45);
      const over = w.next && w.next.kind !== K.PATH && w.e.kind === K.PATH && left < back + 1.2 ? w.next : null;
      if (over && (!mayCross(over, time, w.pace) || ((over.kind === K.ZEBRA || over.kind === K.PLAIN || over.kind === K.SIDE) && danger(over, cars, over.kind === K.ZEBRA || w.held > 12)))) { want *= Math.max(0, Math.min(1, (left - back) / 0.8)); if (want < 0.12) want = 0; }
      w.waiting = want === 0; w.held = w.waiting ? w.held + dt : 0;
      // Give way to whoever is just in front, and pass on the free side
      let lane = w.lane * (w.waiting ? w.e.room + 0.5 : w.e.room);
      const hx = Math.sin(w.heading), hy = Math.cos(w.heading);
      let i = n;
      const see = w.runs ? 3.2 : w.wheels ? 2.3 : 1.8, near = w.wheels ? 1.15 : 0.75;
      while (i > 0 && w.x - row[i - 1].x < see) i--;
      for (; i < row.length && row[i].x - w.x < see; i++) {
        const o = row[i];
        if (o === w || o.lead === w || Math.abs(o.up - w.up) > LEVEL) continue;
        const vx = o.x - w.x, vy = o.y - w.y;
        if (vy > see || vy < -see) continue;
        const f = vx * hx + vy * hy, side = vx * hy - vy * hx;
        if (f < 0.05 || f > see - 0.1 || Math.abs(side) > 0.55) continue;
        lane += (side > 0 ? 1 : -1) * 0.7 * (1.2 - Math.abs(side));
        // The next step is free once the last person is far enough down
        if (o.rides && o.way === w.way && deep !== undefined && f < STEP) want = 0;
        if (f < near && want > 0) want = Math.min(want, Math.max(0.25, o.speed * 0.8));
      }
      // Aside for whoever rides on the footpath, early if they are fast. Nobody walks into them
      if (w.e.kind === K.PATH && w.up < LEVEL) for (const c of this.bikes) {
        const vx = c.x - w.x, vy = c.y - w.y;
        if (vx > 14 || vx < -14 || vy > 14 || vy < -14) continue;
        const near = Math.hypot(vx, vy);
        const f = vx * hx + vy * hy, side = vx * hy - vy * hx, ahead = -(vx * Math.sin(c.heading) + vy * Math.cos(c.heading)), wide = Math.abs(vx * Math.cos(c.heading) - vy * Math.sin(c.heading));
        if ((ahead > 0 && ahead < 2 + c.speed * 2.5 && wide < 1.4) || (near < 3 && Math.abs(side) < 1.2)) { lane += (side > 0 ? 1 : -1) * 1.3; if (f > 0 && near < 1.8 && Math.abs(c.speed) > 0.4) want = 0; }
      }
      // Not into a car that is passing. Whoever meets one that stands goes around it, see part()
      if (w.e.kind !== K.PATH || over) for (const c of cars) {
        const vx = w.x + hx * 0.5 - c.x, vy = w.y + hy * 0.5 - c.y;
        if (Math.abs(vx) > 9 || Math.abs(vy) > 9) continue;
        const s = Math.sin(c.heading), k = Math.cos(c.heading);
        if (c.speed > 0.4 && Math.abs(vx * s + vy * k) < c.l / 2 + 0.3 + c.speed * 0.5 && Math.abs(vx * k - vy * s) < c.w / 2 + 0.4) want = 0;
      }
      if (deep !== undefined) lane = w.e.room; else if (w.e.well !== undefined) lane = Math.max(-0.5, Math.min(0.5, lane));
      // Around posts, trees and bins, well before reaching them
      const to = w.s + w.way * see, from = w.s - w.way * 0.3, v = free(w.e, Math.min(from, to), Math.max(from, to), lane * w.way), aside = Number.isNaN(v) ? free(w.e, w.s - 0.7, w.s + 0.7, w.off * w.way) : v;
      if (!Number.isNaN(aside)) lane = aside * w.way;
      // Around a vehicle that stands in the way, quickly enough not to stop in front of it
      const round = w.up < LEVEL ? past(w.e, w.s, w.way, lane, w.e.kind === K.PATH ? this.bikes : cars) : lane, haste = round === lane && Math.abs(w.off) <= 1.5 && !w.runs ? 0.7 : 1.3;
      w.off += Math.max(-haste * dt, Math.min(haste * dt, round - w.off));
      // Held up for long, by somebody in a narrow place for example: back the other way
      w.stuck = want > 0.3 && w.speed > 0.2 && w.pushed ? w.stuck + dt : Math.max(0, w.stuck - dt * 2);
      // Turns back only once in a while, or two things in the way would have them turn on the spot
      if (w.stuck > 3 && deep === undefined && w.age > w.turns) { w.turns = w.age + TURNED; w.way = w.way > 0 ? -1 : 1; w.off = -w.off; w.next = this.choose(w); w.stuck = 0; }
      if (w.rides) { w.speed = want = RIDE; w.off = w.e.room; }
      if (!w.waiting || left > back) w.s += w.way * w.speed * dt * Math.max(0, Math.min(1, 1.8 - Math.hypot(w.x - w.px, w.y - w.py)));
      for (let k = 0; k < 4 && (w.way > 0 ? w.s >= w.e.long : w.s <= 0); k++) {
        const over = w.way > 0 ? w.s - w.e.long : -w.s, node = w.way > 0 ? w.e.b : w.e.a, n = w.next;
        // Down the escalator and out of sight
        if (node === w.e.well) { w.age = -1; return; }
        if (n && this.paths.at.get(node)?.includes(n)) { w.e = n; w.way = n.a === node ? 1 : -1; } 
        // The way ends at the lifts of a block. Whoever nobody looks at takes one
        else if (w.up > 0 && w.up < 1 && !w.wheels && Math.hypot(w.x - this.cx, w.y - this.cy) > 35) { w.age = -1; return; }
        else w.way = w.way > 0 ? -1 : 1;
        w.s = w.way > 0 ? over : w.e.long - over;
        w.next = this.choose(w);
      }
      const p = along(w.e, w.s), px = p.x - p.dy * w.way * w.off, py = p.y + p.dx * w.way * w.off;
      w.px = px; w.py = py; w.up = p.up; w.pushed = false;
      // Shoved far away, by a bus that pulled in for example: begins again elsewhere, unless somebody would see that
      if (Math.hypot(px - w.x, py - w.y) > 6 && Math.hypot(w.x - this.cx, w.y - this.cy) > 25) { w.age = -1; return; }
      const far = w.wheels ? 0.9 : 0.5;
      tx = px + p.dx * w.way * far; ty = py + p.dy * w.way * far; ahead = Math.hypot(px - w.x, py - w.y);
      // Off the road before standing still
      if (w.waiting && ahead > 0.5) want = 0.8;
      if (want > 0 && ahead > 1.2) want = Math.min(want * 1.25, w.pace * 1.35);
    }
    w.speed += Math.max(-3.2 * dt, Math.min(1.8 * dt, want - w.speed));
    if (want === 0 && w.speed < 0.08) w.speed = 0;
    const dx = tx - w.x, dy = ty - w.y, d = Math.hypot(dx, dy);
    if (d > 0.05) {
      const aim = Math.atan2(dx, dy), turn = Math.atan2(Math.sin(aim - w.heading), Math.cos(aim - w.heading));
      // Wheels turn less quickly, and roll only the way they point
      const most = w.wheels ? 1.6 : 4;
      w.heading += Math.max(-most * dt, Math.min(most * dt, turn * Math.min(1, dt * 7))) * Math.min(1, w.speed / 0.4);
      const go = Math.min(d, w.speed * dt);
      if (w.wheels) { const roll = go * Math.max(0.1, Math.cos(turn)); w.x += Math.sin(w.heading) * roll; w.y += Math.cos(w.heading) * roll; return; }
      w.x += (dx / d) * go; w.y += (dy / d) * go;
    }
  }
}
