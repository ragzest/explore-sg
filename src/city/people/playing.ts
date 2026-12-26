import type { City } from '../types';
import { guests, type Guest } from './guests';
import { ball, play, SPOTS, TURN } from './hoops';

/** How far away anybody plays, metres, and how many at most. */
const REACH = 90, MOST = 26;
/** Seconds until others may be there, and how far off that has to be not to be seen happening. */
const STAY = 360, AWAY = 45;
/** Kinds, the same as in pipeline/city/play.py. */
export const PLAY = { BASKET: 11, HALF: 12, SMALL: 30, MIDDLE: 31, LARGE: 32, SWING: 33, SPRING: 36, SEESAW: 37, BENCH: 38, PRESS: 41, BAR: 42, TWIST: 44, PEDAL: 45 } as const;
/** Shares of each that are in use by day. All of them are made up. */
const USED: Record<number, number> = { 11: 0.75, 12: 0.75, 30: 0.6, 31: 0.75, 32: 0.9, 33: 0.5, 36: 0.3, 37: 0.4, 38: 0.4, 41: 0.35, 42: 0.4, 44: 0.4, 45: 0.35 };
const TILE = 1500, UNIT = 1 / 40, SEAT = 0.45, FLOOR = 0.05;
const hash = (n: number) => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };

/** Where the tower with the straight slide stands in each climbing set, and the height of its deck, as in KIT of ../play/kit.ts. */
const TOWER: Record<number, [number, number]> = { [PLAY.SMALL]: [0, -0.7], [PLAY.MIDDLE]: [-2.3, -0.6], [PLAY.LARGE]: [-3.4, -0.8] };
const DECK = 1.2, HALF = 0.62, STEPS = 0.8;
/** The slide, from the edge of the deck: metres out and up. */
const SLIDE = [[0, DECK], [0.3, 1.18], [0.561, 1.056], [1.692, 0.324], [2.04, 0.2], [2.4, 0.18]];
/** One round: across and along in the frame of the tower, height, seconds since the start, and how far the child sits. */
type Key = [u: number, v: number, z: number, t: number, into: number];
const AROUND = -1.35, ROUND: Key[] = [];
{
  let t = 0;
  const go = (u: number, v: number, z: number, seconds: number, into = 0) => ROUND.push([u, v, z, (t += seconds), into]);
  go(0, -HALF - STEPS - 0.25, 0, 0); go(0, -HALF - STEPS, 0.12, 0.4); go(0, -HALF, DECK, 2.6); go(0, HALF - 0.3, DECK, 1.6); go(0, HALF - 0.3, DECK, 0.7);
  go(0, HALF + 0.1, DECK, 0.8, 1); go(0, HALF + 0.1, DECK, 0.5, 1);
  const down = [0.35, 0.3, 0.5, 0.15, 0.35];
  SLIDE.slice(1).forEach(([out, z], i) => go(0, HALF + out, z, down[i], 1));
  go(0, HALF + 2.42, 0.18, 0.4, 0.75); go(0, HALF + 2.7, 0, 0.6);
  // Back to the steps, past the side of the tower
  go(AROUND * 0.7, HALF + 2.4, 0, 0.6); go(AROUND, HALF + 1.7, 0, 0.45); go(AROUND, -HALF - STEPS + 0.2, 0, 1.7); go(AROUND * 0.6, -HALF - STEPS - 0.4, 0, 0.45); go(0, -HALF - STEPS - 0.25, 0, 0.6);
}
/** Seconds that one round takes. */
export const LAP = ROUND[ROUND.length - 1][3];

interface Item { x: number; y: number; heading: number; kind: number; /** For a court, metres from its middle to the rim. */ rim?: number }
/** Somebody on a piece of equipment. Whoever goes round the slide has a place in the queue, seconds behind the first. */
interface One extends Guest { item: Item; /** Height over the ground of the item. */ z: number; behind?: number; /** Which of the three at a basket. */ spot?: number; turn: number }

/** Puts somebody at (u, v) in the frame of the equipment: u to the right, v to the front. */
function place(g: One, u: number, v: number) {
  const { x, y, heading } = g.item, s = Math.sin(heading), c = Math.cos(heading);
  g.x = x + c * u + s * v; g.y = y - s * u + c * v;
}
/** Where the child is after `t` seconds, going round the slide. */
export function round(g: One, t: number) {
  t = ((t % LAP) + LAP) % LAP;
  let i = 1;
  while (i < ROUND.length - 1 && ROUND[i][3] <= t) i++;
  const a = ROUND[i - 1], b = ROUND[i], f = Math.min(1, (t - a[3]) / (b[3] - a[3])), mix = (k: number) => a[k] + (b[k] - a[k]) * f;
  const [u0, v0] = TOWER[g.item.kind], dt = b[3] - a[3], du = b[0] - a[0], dv = b[1] - a[1], into = mix(4), flat = Math.hypot(du, dv);
  place(g, u0 + mix(0), v0 + mix(1)); g.z = mix(2);
  g.pose = into > 0 ? 'slide' : undefined; g.into = into > 0 ? into : undefined;
  g.speed = into > 0 ? 0 : flat / dt; g.runs = g.speed > 1.4;
  // Facing where they go, turning a little ahead of each corner. On the slide and the steps that is straight ahead
  if (into > 0 || flat < 0.01) { g.heading = g.item.heading; return; }
  const n = i + 1 < ROUND.length ? i + 1 : 1, c = ROUND[n - 1], d = ROUND[n], way = Math.atan2(du, dv), next = Math.hypot(d[0] - c[0], d[1] - c[1]) > 0.01 && !(d[4] || c[4]) ? Math.atan2(d[0] - c[0], d[1] - c[1]) : way;
  const turn = Math.atan2(Math.sin(next - way), Math.cos(next - way)), late = Math.max(0, 1 - (b[3] - t) / Math.min(0.35, dt));
  g.heading = g.item.heading + way + turn * late;
}

/** As court() and hoop() in ../play draw it: the lines shrink to fit, and the rim is 1.58 m inside the end line. */
const rimOf = (kind: number, a: number, b: number) => { const long = kind === PLAY.BASKET ? 28 : 14; return kind > PLAY.HALF ? undefined : (long / 2) * Math.min(1, (a * 0.05) / 15, (b * 0.05) / long) - 1.58; };

/** Who is at a piece of equipment for one visit. `r` decides, from 0 to 1. */
export function players(item: Item, r: number): One[] {
  const { kind } = item, p = (k: number) => hash(r * 91 + k * 7.3), out: One[] = [];
  if (r > (USED[kind] ?? 0)) return out;
  const add = (u: number, v: number, z: number, turn: number, more: Partial<One>) => { const g: One = { id: p(out.length + 20), x: 0, y: 0, up: 0, heading: item.heading + turn, speed: 0, item, z, turn, ...more }; place(g, u, v); out.push(g); return g; };
  if (item.rim !== undefined) {
    const { rim } = item;
    SPOTS.forEach(([u, v], spot) => add(u, v - rim, 0, Math.atan2(-u, -v), { spot, sporty: true }));
    add(0, -rim, 1, 0, { ball: true });
  } else if (TOWER[kind]) {
    const [u, v] = TOWER[kind], many = 1 + Math.floor(Math.sqrt(p(1)) * 2.99);
    for (let k = 0; k < many; k++) round(add(u, v, 0, 0, { child: true, behind: (LAP * k) / 3 }), 0);
    // A grown-up who watches, on the side where nobody runs
    if (p(2) < 0.7) add(u + 1.6, v + 2.1 + 0.4 * p(3), 0, -Math.PI / 2 - 0.3 * p(4), { old: p(5) < 0.4 });
  } else if (kind === PLAY.SWING) { for (const u of p(1) < 0.4 ? [-0.8, 0.8] : [p(2) < 0.5 ? -0.8 : 0.8]) add(u, 0, 0.5 - SEAT, 0, { child: true, pose: 'sit' }); }
  else if (kind === PLAY.SPRING) add(0, -0.1, 0.72, 0, { child: true, pose: 'slide' });
  else if (kind === PLAY.SEESAW) for (const v of [-1.35, 1.35]) add(0, v, 0.58 + v * 0.16, v > 0 ? Math.PI : 0, { child: true, pose: 'slide' });
  else if (kind === PLAY.BENCH) { for (const u of p(1) < 0.35 ? [-0.42, 0.42] : [p(2) < 0.5 ? -0.35 : 0.35]) add(u, 0.02, 0, 0.3 * (p(3) - 0.5), { pose: 'sit', old: p(4) < 0.4 }); }
  else if (kind === PLAY.PRESS) { for (const v of p(1) < 0.4 ? [-0.7, 0.7] : [p(2) < 0.5 ? -0.7 : 0.7]) add(0, v, 0.02, v > 0 ? Math.PI : 0, { pose: 'sit', old: true }); }
  else if (kind === PLAY.PEDAL) add(0, -0.45, 0.05, 0, { pose: 'sit', old: true });
  else if (kind === PLAY.TWIST) { const many = 1 + Math.floor(p(1) * 2); for (let k = 0; k < many; k++) { const a = (k / 3) * Math.PI * 2; add(Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.18, Math.atan2(-Math.cos(a), -Math.sin(a)), { pose: 'twist', old: p(3 + k) < 0.7 }); } }
  else if (kind === PLAY.BAR) add(-0.6, 0.75, 0, 0, { pose: 'stretch', old: true });
  return out;
}

/** Children on the playgrounds of the play part, whoever minds them, and people at the fitness corners. Where a playground is, is mapped. Who plays there is made up. */
export class Playing {
  private tiles = new Map<string, Item[]>(); private known = new Map<Item, { turn: number; who: One[] }>(); private now: One[] = []; private wait = 0;
  constructor(private city: City) {}

  update(dt: number, time: number) {
    if ((this.wait -= dt) <= 0) { this.wait = 0.7; this.choose(time); }
    const { city } = this;
    for (const g of this.now) {
      if (g.item.rim !== undefined) { this.shoot(g, time + hash(g.item.x) * TURN * 3); continue; }
      if (g.behind !== undefined) round(g, time + g.behind + hash(g.item.x) * LAP);
      // Equipment stands level on the ground of its middle, while whoever is beside it stands on their own
      const own = city.ground(g.x, g.y) + FLOOR, on = Math.min(1, g.z / 0.3);
      g.up = own + (city.ground(g.item.x, g.item.y) + g.z - own) * on;
    }
  }
  /** One of the players at a basket, or their ball. */
  private shoot(g: One, t: number) {
    const { city } = this, under = city.ground(g.item.x, g.item.y) + FLOOR;
    if (g.ball) { const [u, v, z] = ball(t); place(g, u, v - g.item.rim!); g.up = under + z; g.air = z; return; }
    const { pose, at, hop } = play(t, g.spot!);
    g.pose = pose; g.at = pose && at; g.up = city.ground(g.x, g.y) + FLOOR + hop;
  }
  clear() { guests.delete('playing'); this.now = []; this.wait = 0; }

  private choose(time: number) {
    const { x, y } = this.city.focus, near: { item: Item; d: number }[] = [], kept = new Map<Item, { turn: number; who: One[] }>();
    for (let i = Math.floor((x - REACH) / TILE); i <= Math.floor((x + REACH) / TILE); i++) for (let j = Math.floor((y - REACH) / TILE); j <= Math.floor((y + REACH) / TILE); j++) {
      const k = `${i}_${j}`, list = this.tiles.get(k);
      if (!list) { this.tiles.set(k, []); void this.load(k, i, j); continue; }
      for (const item of list) { const d = Math.hypot(item.x - x, item.y - y); if (d < REACH) near.push({ item, d }); }
    }
    near.sort((a, b) => a.d - b.d);
    this.now = [];
    for (const { item, d } of near) {
      const seed = hash(item.x + item.y * 1.37), turn = Math.floor(time / STAY + seed);
      let p = this.known.get(item);
      if (!p || (p.turn !== turn && d > AWAY)) p = { turn, who: players(item, hash(seed * 91 + turn * 0.37)) };
      kept.set(item, p);
      // Fewer children are out in the evening
      if (p.who.length && this.now.length + p.who.length <= MOST && p.who[0].id > this.city.night * 0.8) this.now.push(...p.who);
    }
    this.known = kept;
    guests.set('playing', this.now);
  }
  private async load(k: string, i: number, j: number) {
    try {
      const s = await this.city.load(`../play/${k}.bin`), list: Item[] = [];
      for (let n = 0; n < s.p_kind.length; n++) if (USED[s.p_kind[n]]) list.push({ rim: rimOf(s.p_kind[n], s.c_a[n], s.c_b[n]), x: s.p_xy[n * 2] * UNIT + (i + 0.5) * TILE, y: s.p_xy[n * 2 + 1] * UNIT + (j + 0.5) * TILE, heading: (s.c_dir[n] / 65536) * Math.PI * 2, kind: s.p_kind[n] });
      this.tiles.set(k, list);
    } catch { /* tiles without a playground have no file */ }
  }
}
