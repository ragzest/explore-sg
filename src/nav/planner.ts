import { readLanes, type LaneSet } from '../city/traffic/lanes';
import type { Sections } from '../data/schema';
import { below } from '../travel/busroute';
import { F, Network, nearest, type Edge } from '../travel/network';
import type { Tunnels } from '../travel/tunnels';
import type { Route } from '../travel/types';
import { angle, centre, lay, type Leg } from './line';
import { RoadMap, TURNS, type Spot } from './roadmap';
import { turns, type Turn } from './turns';

export type Craft = 'car' | 'bicycle';
/** Where a journey begins. With a heading it goes on from there in that direction, because a moving vehicle can't turn on the spot. */
export interface From { x: number; y: number; heading?: number; /** The road or path that the vehicle is on, by its id in the network, when nothing beside it can be reached from there. */ edge?: string }
export interface Journey {
  route: Route; turns: Turn[];
  /** Every road and path on the way, by its id in the network. */ edges: string[];
  /** Metres. */ length: number;
  /** Estimated seconds, with bends and lights. */ seconds: number;
  /** Metres from the end of the route to the place itself. */ gap: number;
  /** Share of the way on expressways and on paths away from cars. */ expressway: number; paths: number;
}
/** Reads the files that a journey needs, by their path below public/data. */
export interface Files { bin(path: string): Promise<Sections>; json<T>(path: string): Promise<T>; tunnels(): Promise<Tunnels | undefined> }

const BIT = { car: F.CAR, bicycle: F.BIKE };
/** Metres to look around for a road, wider each time. */
const REACH = [1, 2];

/** Plans journeys over the network that everybody drives and rides on. Has no screen and no clock, so it runs in a worker and in tests. */
export class Planner {
  private index?: Promise<{ tiles: string[]; names: string[] }>;
  private maps = new Map<Craft, Promise<RoadMap>>();
  private net = new Network((p) => p, 1500);
  private tiles = new Map<string, Promise<void>>(); private lanes = new Map<string, Promise<LaneSet[] | null>>();
  constructor(private files: Files) {}

  private list() {
    this.index ??= this.files.json<{ tiles: string[]; names: string[] }>('nav/index.json');
    this.index.catch(() => { this.index = undefined; });
    return this.index;
  }
  map(craft: Craft) {
    let m = this.maps.get(craft);
    if (!m) { m = this.files.bin(`nav/plan-${craft}.bin`).then((s) => new RoadMap(s, TURNS[craft])); m.catch(() => this.maps.delete(craft)); this.maps.set(craft, m); }
    return m;
  }
  private async tile(key: string) {
    const ix = await this.list();
    if (!ix.tiles.includes(key)) return;
    let t = this.tiles.get(key);
    if (!t) {
      const [x, y] = key.split('_').map(Number);
      t = this.files.bin(`nav/${key}.bin`).then((s) => this.net.add(key, x, y, s, ix.names));
      t.catch(() => this.tiles.delete(key));
      this.tiles.set(key, t);
    }
    return t;
  }
  private laneFile(key: string) {
    let l = this.lanes.get(key);
    // Without its lanes a road is still a road
    if (!l) { l = this.files.bin(`../city/traffic/lanes_${key}.bin`).then(readLanes, () => null); this.lanes.set(key, l); }
    return l;
  }
  /** Forgets the streets of earlier journeys once there are many. */
  private tidy() {
    if (this.tiles.size < 90) return;
    this.tiles.clear(); this.lanes.clear(); this.net = new Network((p) => p, 1500);
  }

  /** Edges near a point where a journey may start or end, the best first. */
  private async spots(map: RoadMap, craft: Craft, p: From, start: boolean): Promise<(Spot & { x: number; y: number })[]> {
    const { tiles } = await this.list(), cx = Math.floor(p.x / 1500), cy = Math.floor(p.y / 1500);
    for (const r of REACH) {
      const keys: string[] = [];
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) keys.push(`${cx + i}_${cy + j}`);
      await Promise.all(keys.map((k) => this.tile(k)));
      const out: (Spot & { x: number; y: number; score: number })[] = [];
      for (const key of keys) {
        const file = tiles.indexOf(key);
        if (file < 0) continue;
        for (let i = 0, n = map.before[file + 1] - map.before[file]; i < n; i++) {
          const e = this.net.edges.get(`${key}:${i}`), edge = map.before[file] + i;
          if (!e || !(e.flags & BIT[craft]) || !map.has(edge)) continue;
          const q = nearest(e, p.x, p.y);
          if (q.dist > 1500) continue;
          if (p.edge && e.id !== p.edge) continue;
          const spot = { edge, share: q.at / (e.d[e.d.length - 1] || 1), x: q.x, y: q.y };
          if (p.heading !== undefined) {
            // Go on along the road that the vehicle is on
            const c = q.dx * Math.sin(p.heading) + q.dy * Math.cos(p.heading);
            if (!p.edge && (q.dist > q.half + 4 || Math.abs(c) < 0.5)) continue;
            out.push({ ...spot, way: c > 0 ? 1 : -1, extra: q.dist * 2, score: q.dist + (1 - Math.abs(c)) * 12 });
            continue;
          }
          // Nobody is dropped off on an expressway, on a bridge or in a tunnel
          const odd = (e.cls === 0 ? 160 : craft === 'bicycle' && e.cls < 4 ? 15 : 0) + (e.level < 0 ? 200 : e.flags & F.BRIDGE ? 70 : 0) + (e.flags & F.LINK ? 60 : 0) + (craft === 'car' && e.cls === 6 ? (start ? 60 : 12) : 0) + (e.half < 1.2 ? (craft === 'car' ? 30 : start ? 15 : 0) : 0);
          out.push({ ...spot, extra: (q.dist + odd) * (craft === 'car' ? 0.9 : 1.6), score: q.dist + odd });
        }
      }
      if (!out.length) continue;
      out.sort((a, b) => a.score - b.score);
      const best = out[0].score;
      return out.filter((o) => o.score < best + (start ? 25 : 60)).slice(0, start ? 4 : 14);
    }
    return [];
  }

  /** The best legal way, or null when there is none. */
  async plan(craft: Craft, from: From, to: { x: number; y: number; name: string }): Promise<Journey | null> {
    this.tidy();
    const map = await this.map(craft), { tiles } = await this.list();
    const [near, goals] = await Promise.all([this.spots(map, craft, from, true), this.spots(map, craft, to, false)]);
    const starts = near.length || from.heading === undefined ? near : await this.spots(map, craft, { x: from.x, y: from.y }, true);
    const edgeOf = (n: number) => { const [f, i] = map.file(n); return this.net.edges.get(`${tiles[f]}:${i}`); }, metres = (n: number) => { const e = edgeOf(n); return e ? e.d[e.d.length - 1] : 0; };
    if (!starts.length || !goals.length) return null;
    // Lengths are only asked for on links with a start or a goal, whose files may lie further off
    const files = new Set<string>();
    for (const s of [...starts, ...goals]) for (const e of map.beside(s.edge)) files.add(tiles[map.file(e)[0]]);
    await Promise.all([...files].map((k) => this.tile(k)));
    const found = map.find(starts, goals, metres);
    if (!found) return null;
    const keys = [...new Set(found.steps.map((s) => tiles[map.file(s.edge)[0]]))], sets = new Map<string, LaneSet[] | null>();
    await Promise.all(keys.map(async (k) => { const [, l] = await Promise.all([this.tile(k), craft === 'car' ? this.laneFile(k) : null]); sets.set(k, l); }));
    const legs: Leg[] = [];
    for (const s of found.steps) {
      const [f, i] = map.file(s.edge), e = this.net.edges.get(`${tiles[f]}:${i}`)!, n = e.d[e.d.length - 1], a = (s.way > 0 ? s.from : 1 - s.from) * n, b = (s.way > 0 ? s.to : 1 - s.to) * n;
      if (b - a > 0.05 || found.steps.length === 1) legs.push({ e, way: s.way, from: a, to: Math.max(b, a + 0.1), lanes: sets.get(tiles[f])?.[i] });
    }
    if (!legs.length) return null;
    return this.journey(craft, legs, from, to, await this.files.tunnels());
  }

  private journey(craft: Craft, legs: Leg[], from: From, to: { x: number; y: number; name: string }, holes?: Tunnels): Journey {
    const line = lay(legs, craft === 'car');
    // A vehicle that is already on the road starts where it is and eases into the line
    if (from.heading !== undefined) ease(line.points, line.side, from);
    const P = line.points, along = [0];
    for (let i = 2; i < P.length; i += 2) along.push(along[along.length - 1] + Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]));
    const length = along[along.length - 1], n = P.length / 2;
    const list = turns(legs, this.net.at, BIT[craft], (l) => along[line.starts[l]] ?? length, length), last = legs[legs.length - 1], c = centre(last.e, last.way, last.to), side = angle(c.dx, c.dy, to.x - c.x, to.y - c.y), gap = Math.hypot(to.x - c.x, to.y - c.y);
    Object.assign(list[list.length - 1], { road: to.name, side: gap > 6 && Math.abs(side) > 0.6 && Math.abs(side) < 2.6 ? (side > 0 ? 'right' : 'left') : undefined });
    const down = holes && craft === 'car' ? below(holes, { x: Float64Array.from({ length: n }, (_, i) => line.middle[i * 2]), y: Float64Array.from({ length: n }, (_, i) => line.middle[i * 2 + 1]) }) : undefined;
    const deep = down?.cover.some((v) => v !== 255), share = (test: (e: Edge) => boolean) => legs.reduce((m, l) => m + (test(l.e) ? l.to - l.from : 0), 0) / (length || 1);
    // Seconds from the start to each point. Streets are slower than their limit because of lights and the cars in front,
    // by as much as on the test journey in docs/NAVIGATION.md
    const time = new Float32Array(n);
    let k = 0, clock = 12;
    for (let i = 1; i < n; i++) {
      clock += (along[i] - along[i - 1]) / (craft === 'bicycle' ? 4.4 : Math.max(3, line.limits[i] * (line.limits[i] > 19 ? 0.86 : 0.56)));
      for (; k < list.length && list[k].at <= along[i]; k++) { const t = list[k].kind; clock += t === 'on' || t === 'arrive' || t === 'start' ? 0 : t.startsWith('keep') || t === 'exit' || t === 'merge' ? 2 : craft === 'car' ? 14 : 5; }
      time[i] = clock;
    }
    const seconds = clock;
    for (const t of list) { let i = 0; while (i < n - 1 && along[i] < t.at) i++; t.time = time[i]; }
    list[0].time = 0;
    list[list.length - 1].time = seconds;
    return {
      route: {
        id: `trip-${craft}-${Math.round(to.x)}-${Math.round(to.y)}`, name: to.name, note: '', trip: true, points: Float32Array.from(P), speed: craft === 'car' ? 13 : 5.8, side: Float32Array.from(line.side), levels: Uint8Array.from(line.levels),
        limits: craft === 'car' ? Float32Array.from(line.limits) : undefined, limitGuess: craft === 'car', names: line.names.map(([i, v]) => [i, v || (legs.some((l) => l.e.cls > 6) ? 'Shared path' : 'Service road')]),
        up: line.up.some((v) => v > 0) ? Float32Array.from(line.up) : undefined, ...(deep && down),
      },
      edges: [...new Set(legs.map((l) => l.e.id))], turns: list, length, seconds, gap, expressway: share((e) => e.cls === 0), paths: share((e) => e.cls > 6),
    };
  }
}

/** Moves the beginning of a line to where the vehicle is, fading out over the next metres. */
function ease(p: number[], side: number[], at: From) {
  const ex = Math.sin(at.heading!), ey = Math.cos(at.heading!), dx = at.x - p[0], dy = at.y - p[1], off = Math.hypot(dx, dy);
  if (off > 12) return;
  const reach = Math.max(12, off * 9);
  for (let i = 0, d = 0; i < p.length && d < reach; i += 2) {
    const next = i + 2 < p.length ? Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) : 0, t = d / reach, k = 1 - t * t * (3 - 2 * t);
    p[i] += dx * k; p[i + 1] += dy * k; side[i / 2] += (dx * -ey + dy * ex) * k;
    d += next;
  }
}
