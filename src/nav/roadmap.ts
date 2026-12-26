import type { Sections } from '../data/schema';

/** No road in the middle of a forbidden turn, as in pipeline/routing.py. */
const NONE = 2 ** 32 - 1;
const TURN = Math.PI / 128;
/** Brings an angle into -π..π. */
const wrap = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

/** A place on the network: an edge, by its number over all files, and how much of it lies behind, 0 to 1. */
export interface Spot { edge: number; share: number; /** Extra cost of using this spot rather than another. */ extra?: number; /** Only in this direction along the edge: 1 with its line, -1 against it. */ way?: 1 | -1 }
/** One edge of a journey, driven from share `from` to share `to` of its line. */
export interface Step { edge: number; way: 1 | -1; from: number; to: number }
export interface Found { steps: Step[]; /** Seconds by car, or metres that feel as long by bicycle. */ cost: number; metres: number; start: number; goal: number }

/** What a turn costs, in the unit of the links. */
export interface Turns { junction: number; left: number; right: number; back: number }
export const TURNS: Record<'car' | 'bicycle', Turns> = {
  car: { junction: 0.8, left: 4, right: 9, back: 120 },
  bicycle: { junction: 0, left: 8, right: 14, back: 60 },
};

/**
 * All junctions of the island with the links between them, for finding the way. A link can be driven in two directions, or in
 * one: direction 2k runs along link k, direction 2k + 1 against it. The search goes from direction to direction rather than
 * from junction to junction, because signs forbid turns, not places.
 */
export class RoadMap {
  readonly links: number;
  private a: Int32Array; private b: Int32Array;
  private first: Uint32Array; private leaves: Uint32Array;
  private runs: Uint32Array; private refs: Int32Array;
  private of: Int32Array; private at: Uint16Array;
  /** Edges in the files before each file. */
  readonly before: Uint32Array;
  private bans = new Set<number>(); private overs = new Map<number, [number, number][]>();
  // Used by every search, so that none has to clear them
  private best: Float64Array; private from: Int32Array; private seen: Uint32Array; private run = 0;

  constructor(private s: Sections, private turns: Turns) {
    const n = (this.links = s.both.length), a = (this.a = new Int32Array(n)), b = (this.b = new Int32Array(n));
    let most = 0;
    for (let i = 0, v = 0; i < n; i++) { v += s.a[i]; a[i] = v; b[i] = v + s.b[i]; most = Math.max(most, a[i], b[i]); }
    const first = (this.first = new Uint32Array(most + 2)), each = (go: (node: number, d: number) => void) => { for (let k = 0; k < n; k++) { go(a[k], 2 * k); if (s.both[k]) go(b[k], 2 * k + 1); } };
    each((node) => { first[node + 1]++; });
    for (let i = 1; i < first.length; i++) first[i] += first[i - 1];
    const next = first.slice(), leaves = (this.leaves = new Uint32Array(first[first.length - 1]));
    each((node, d) => { leaves[next[node]++] = d; });
    this.before = new Uint32Array(s.count.length + 1);
    for (let i = 0; i < s.count.length; i++) this.before[i + 1] = this.before[i] + s.count[i];
    this.runs = new Uint32Array(n + 1); this.refs = new Int32Array(s.refs.length);
    this.of = new Int32Array(this.before[s.count.length]).fill(-1); this.at = new Uint16Array(this.of.length);
    for (let k = 0, c = 0, v = 0; k < n; k++) {
      for (let i = 0; i < s.n[k]; i++, c++) { v += s.refs[c]; this.refs[c] = v; this.of[v >> 1] = k; this.at[v >> 1] = i; }
      this.runs[k + 1] = c;
    }
    for (let i = 0; i < s.ban.length; i += 3) {
      const [x, over, y] = [s.ban[i], s.ban[i + 1], s.ban[i + 2]];
      if (over === NONE) this.bans.add(x * n * 2 + y);
      else { const l = this.overs.get(over); if (l) l.push([x, y]); else this.overs.set(over, [[x, y]]); }
    }
    this.best = new Float64Array(n * 2); this.from = new Int32Array(n * 2); this.seen = new Uint32Array(n * 2);
  }
  /** Can a journey start or end on this edge? */
  has(edge: number) { return this.of[edge] >= 0; }
  /** All edges of the link that an edge belongs to. */
  beside(edge: number) { const k = this.of[edge]; return Array.from(this.refs.subarray(this.runs[k], this.runs[k + 1]), (r) => r >> 1); }
  /** The file of an edge, by its place in the list of files, and its number there. */
  file(edge: number): [number, number] {
    let lo = 0, hi = this.before.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.before[m] <= edge) lo = m; else hi = m; }
    return [lo, edge - this.before[lo]];
  }
  private end(d: number) { return d & 1 ? this.a[d >> 1] : this.b[d >> 1]; }
  /** The turn from one direction into another, radians, positive to the right. */
  private bend(d: number, e: number) {
    const { out, end } = this.s;
    return wrap((e & 1 ? end[e >> 1] : out[e >> 1]) * TURN - (d & 1 ? out[d >> 1] : end[d >> 1]) * TURN - Math.PI);
  }
  /** What a turn costs, or Infinity where it is forbidden. */
  turn(d: number, e: number, came = -1) {
    const node = this.end(d), many = this.first[node + 1] - this.first[node], t = this.turns;
    // Round in one go only where the road ends
    if (e === (d ^ 1)) return many === 1 ? t.back : Infinity;
    if (this.bans.has(d * this.links * 2 + e)) return Infinity;
    if (came >= 0) for (const [x, y] of this.overs.get(d) ?? []) if (x === came && y === e) return Infinity;
    const a = this.bend(d, e), size = Math.abs(a);
    // A hairpin that is mapped as a junction of two roads is a U-turn
    return size < 0.5 ? (many > 2 ? t.junction : 0) : size > 2.7 ? t.back / 2 : a > 0 ? t.right : t.left;
  }

  /** The directions a spot may be left or reached in, with the cost from there to the end of the link, and from its start. */
  private *sides(p: Spot, lengths: (edge: number) => number): Generator<{ d: number; after: number; before: number; ahead: number; behind: number }> {
    const k = this.of[p.edge];
    if (k < 0) return;
    const { s } = this, i = this.at[p.edge], c = this.runs[k], along = this.refs[c + i] & 1 ? -1 : 1;
    let done = 0;
    for (let j = 0; j < i; j++) done += lengths(this.refs[c + j] >> 1);
    done += lengths(p.edge) * (along > 0 ? p.share : 1 - p.share);
    const share = Math.min(1, done / (s.len[k] / 10 || 1)), cost = s.cost[k] / 10, len = s.len[k] / 10;
    for (const d of s.both[k] ? [2 * k, 2 * k + 1] : [2 * k]) {
      if (p.way && p.way !== (d & 1 ? -along : along)) continue;
      const f = d & 1 ? 1 - share : share;
      yield { d, after: cost * (1 - f), before: cost * f, ahead: len * (1 - f), behind: len * f };
    }
  }

  /** The cheapest legal way from any of the starts to any of the goals. `lengths` gives the metres of an edge near them. */
  find(starts: Spot[], goals: Spot[], lengths: (edge: number) => number): Found | null {
    const { best, from, seen, first, leaves } = this, { cost, len } = this.s, run = ++this.run;
    const to = new Map<number, { cost: number; behind: number; goal: number }[]>(), begun = new Map<number, { start: number; ahead: number }>();
    goals.forEach((p, goal) => { for (const q of this.sides(p, lengths)) { const l = to.get(q.d) ?? []; l.push({ cost: q.before + (p.extra ?? 0), behind: q.behind, goal }); to.set(q.d, l); } });
    let won = Infinity, last = -1, came = -1, hit = { goal: -1, behind: 0 }, sole: Found | null = null;
    const heap = new Heap();
    starts.forEach((p, start) => {
      for (const q of this.sides(p, lengths)) {
        const c = q.after + (p.extra ?? 0);
        // The goal may lie further along the same link
        for (const g of to.get(q.d) ?? []) {
          const metres = g.behind - (len[q.d >> 1] / 10 - q.ahead), total = (p.extra ?? 0) + g.cost - q.before;
          if (metres >= 0 && total < won) { won = total; sole = { steps: this.between(q.d, p, goals[g.goal]), cost: total, metres, start, goal: g.goal }; }
        }
        if (seen[q.d] === run && best[q.d] <= c) continue;
        seen[q.d] = run; best[q.d] = c; from[q.d] = -1; begun.set(q.d, { start, ahead: q.ahead }); heap.push(c, q.d);
      }
    });
    while (heap.size) {
      const c = heap.key(), d = heap.pop();
      if (c >= won) break;
      if (c > best[d]) continue;
      const node = this.end(d), before = from[d];
      for (let i = first[node]; i < first[node + 1]; i++) {
        const e = leaves[i], t = this.turn(d, e, before);
        if (t === Infinity) continue;
        const near = c + t, all = near + cost[e >> 1] / 10;
        for (const g of to.get(e) ?? []) if (near + g.cost < won) { won = near + g.cost; last = e; came = d; hit = g; sole = null; }
        if (seen[e] === run && best[e] <= all) continue;
        seen[e] = run; best[e] = all; from[e] = d; heap.push(all, e);
      }
    }
    if (sole || last < 0) return sole;
    const list = [last];
    let metres = hit.behind;
    for (let d = came; d >= 0; d = from[d]) { list.push(d); if (from[d] >= 0) metres += len[d >> 1] / 10; }
    list.reverse();
    const { start, ahead } = begun.get(list[0])!;
    const steps = list.flatMap((d, i) => this.edges(d, i ? undefined : starts[start], i < list.length - 1 ? undefined : goals[hit.goal]));
    return { steps, cost: won, metres: metres + ahead, start, goal: hit.goal };
  }
  private between(d: number, p: Spot, q: Spot): Step[] { return this.edges(d, p, q); }
  /** The edges of a link in one direction, from a spot on it, or to one. */
  private edges(d: number, p?: Spot, q?: Spot): Step[] {
    const k = d >> 1, c = this.runs[k], n = this.runs[k + 1] - c, out: Step[] = [];
    for (let i = 0; i < n; i++) {
      const r = this.refs[c + (d & 1 ? n - 1 - i : i)], way = (r & 1) === (d & 1) ? 1 : -1;
      out.push({ edge: r >> 1, way, from: way > 0 ? 0 : 1, to: way > 0 ? 1 : 0 });
    }
    if (q) { const i = out.findIndex((o) => o.edge === q.edge); out.length = i + 1; out[i].to = q.share; }
    if (p) { const i = out.findIndex((o) => o.edge === p.edge); out.splice(0, i); out[0].from = p.share; }
    return out;
  }
}

/** Smallest number first. */
class Heap {
  size = 0;
  private k = new Float64Array(1024); private v = new Int32Array(1024);
  key() { return this.k[0]; }
  push(key: number, value: number) {
    if (this.size === this.k.length) { const k = new Float64Array(this.size * 2), v = new Int32Array(this.size * 2); k.set(this.k); v.set(this.v); this.k = k; this.v = v; }
    let i = this.size++;
    while (i) { const up = (i - 1) >> 1; if (this.k[up] <= key) break; this.k[i] = this.k[up]; this.v[i] = this.v[up]; i = up; }
    this.k[i] = key; this.v[i] = value;
  }
  pop() {
    const { k, v } = this, top = v[0], n = --this.size, key = k[n], value = v[n];
    for (let i = 0; ;) {
      let c = i * 2 + 1;
      if (c >= n) { k[i] = key; v[i] = value; break; }
      if (c + 1 < n && k[c + 1] < k[c]) c++;
      if (k[c] >= key) { k[i] = key; v[i] = value; break; }
      k[i] = k[c]; v[i] = v[c]; i = c;
    }
    return top;
  }
}
