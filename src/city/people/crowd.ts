import type { Sections } from '../../data/schema';
import { signal } from '../../engine/signals';
import { LOOKS } from './looks';

/** Kinds of path, as in pipeline/city/people.py. SIDE is the mouth of a side road, ROAD a path that is mapped along a road surface. */
export const K = { PATH: 0, SIGNAL: 1, ZEBRA: 2, PLAIN: 3, SIDE: 4, ROAD: 5 } as const;
export interface Path {
  a: number; b: number; kind: number;
  /** x, y pairs in scene metres, and metres along at each point. */
  p: Float32Array; d: Float32Array; long: number;
  /** Metres on each side of the middle where people may walk. */
  room: number;
  /** People per 100 m on an ordinary afternoon. */
  busy: number;
  group: number; phase: number;
}

export function readPaths(s: Sections, tx: number, ty: number, size = 1500): Path[] {
  const out: Path[] = [], ox = (tx + 0.5) * size, oy = (ty + 0.5) * size, all = s.e_n.length, steps = s.e_step.length / 2;
  // A node is known by where it lies, in tenths of a metre, so paths join across tiles
  const node = (x: number, y: number) => Math.round(x * 10 + 1e6) * 4e6 + Math.round(y * 10 + 1e6);
  let x = ox, y = oy;
  for (let i = 0, c = 0, l = 0; i < all; i++) {
    const n = s.e_n[i], p = new Float32Array(n * 2), d = new Float32Array(n), kind = s.e_kind[i], lit = kind === K.SIGNAL;
    // Each path starts from where the one before it ended
    x += s.e_at[i] / 10; y += s.e_at[all + i] / 10;
    const a = node(x, y);
    p[0] = x; p[1] = y;
    for (let j = 1; j < n; j++, c++) { const dx = s.e_step[c] / 10, dy = s.e_step[steps + c] / 10; p[j * 2] = x += dx; p[j * 2 + 1] = y += dy; d[j] = d[j - 1] + Math.hypot(dx, dy); }
    out.push({ a, b: node(x, y), kind, p, d, long: d[n - 1], room: s.e_room[i] / 20, busy: s.e_busy[i] / 5, group: lit ? s.e_light[l * 2] : 0, phase: lit ? s.e_light[l++ * 2 + 1] : 0 });
  }
  return out;
}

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
  look: number; x: number; y: number; heading: number; /** Metres a second right now, and at an easy walk. */ speed: number; pace: number;
  /** Share of the stride, 0 to 1. */ phase: number; /** Looks at a phone. */ phone: boolean; tall: number;
  /** Numbers from 0 to 1 that pick colours. */ top: number; bottom: number; skin: number;
  e: Path; way: 1 | -1; s: number; /** Metres left of the middle of the path. */ off: number; lane: number; next: Path | null;
  /** Stands here and does not walk. */ still: boolean; /** Waits this far before the kerb. */ back: number; waiting: boolean;
  /** Walks beside this person. */ lead: Walker | null; age: number;
}
interface Mover { x: number; y: number; heading: number; speed: number }

const spot = { x: 0, y: 0, dx: 0, dy: 1 };
/** Point on a path at a distance along it, with the direction in which it was drawn. The result is reused. */
function along(e: Path, s: number) {
  const { p, d } = e;
  let i = 1;
  while (i < d.length - 1 && d[i] < s) i++;
  const l = d[i] - d[i - 1] || 1e-6, f = Math.max(0, Math.min(1, (s - d[i - 1]) / l)), dx = p[i * 2] - p[i * 2 - 2], dy = p[i * 2 + 1] - p[i * 2 - 1], n = Math.hypot(dx, dy) || 1;
  spot.x = p[i * 2 - 2] + dx * f; spot.y = p[i * 2 - 1] + dy * f; spot.dx = dx / n; spot.dy = dy / n;
  return spot;
}
const index = new Map(LOOKS.map((l, i) => [l.id, i])), total = LOOKS.reduce((n, l) => n + l.share, 0);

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
    for (const [k, ps] of this.paths.tiles) {
      const [i, j] = k.split('_').map(Number), h = 750 + reach + 100;
      if (Math.abs((i + 0.5) * 1500 - x) > h || Math.abs((j + 0.5) * 1500 - y) > h) continue;
      for (const e of ps) {
        const m = (e.p.length >> 2) * 2, d = Math.hypot(e.p[m] - x, e.p[m + 1] - y);
        if (d < reach && e.kind === K.PATH && e.long > 1.5) found.push({ e, d, weight: (e.busy * e.long * share) / 100 });
      }
    }
    found.sort((a, b) => a.d - b.d);
    let sum = 0, n = 0;
    while (n < found.length && (sum < most || found[n].d < 60)) sum += found[n++].weight;
    this.near = found.slice(0, n); this.weight = sum; this.want = Math.min(most, Math.round(sum)); this.reach = n < found.length ? Math.max(60, found[n - 1].d) : reach;
  }

  /** `most` people at a time within `reach` metres. `share` is how busy it is now, 1 on an ordinary afternoon. */
  update(dt: number, time: number, x: number, y: number, reach: number, most: number, share: number, rider: Mover | null) {
    if (Math.hypot(x - this.cx, y - this.cy) > reach) { this.all.length = 0; this.fresh = true; this.look = 0; }
    this.cx = x; this.cy = y;
    if ((this.look -= dt) <= 0) { this.look = 1; this.survey(x, y, reach, most, share); }
    const all = this.all;
    for (let i = all.length - 1; i >= 0; i--) {
      const w = all[i];
      if (Math.hypot(w.x - x, w.y - y) > this.reach * 1.15 + 12 || w.age < 0) { w.age = -1; all.splice(i, 1); }
    }
    for (const w of all) if (w.lead && w.lead.age < 0) w.lead = null;
    // The first people may appear anywhere, later ones only at a distance
    for (let k = this.fresh ? this.want * 2 : 3; k > 0 && all.length < this.want; k--) this.spawn(x, y, this.fresh ? 3 : Math.min(70, this.reach * 0.7));
    if (this.near.length) this.fresh = false;
    for (const w of all) this.step(w, dt, time, rider);
  }

  private pick(who = this.random() * total) { let i = 0; while (i < LOOKS.length - 1 && (who -= LOOKS[i].share) > 0) i++; return i; }

  private spawn(x: number, y: number, clear: number) {
    let r = this.random() * this.weight, i = 0;
    while (i < this.near.length - 1 && (r -= this.near[i].weight) > 0) i++;
    const e = this.near[i]?.e;
    if (!e) return;
    const s = this.random() * e.long, way = this.random() < 0.5 ? 1 : -1, p = along(e, s);
    if (Math.hypot(p.x - x, p.y - y) < clear) return;
    let look = this.pick();
    // Children do not walk alone
    const child = LOOKS[look].child, pal = child || this.random() < 0.28;
    if (child) look = index.get(LOOKS[look].with[Math.floor(this.random() * LOOKS[look].with.length)])!;
    const still = !child && e.busy > 2 && e.room > 0.45 && this.random() < 0.13, one = this.person(look, e, s, way, still);
    this.all.push(one);
    if (!pal || still) return;
    const kin = LOOKS[look].with, other = child ? (this.random() < 0.5 ? index.get('boy')! : index.get('girl')!) : index.get(kin[Math.floor(this.random() * kin.length)])!;
    const two = this.person(other, e, s, way, false);
    two.lead = one; two.phone = false; one.phone = false;
    one.pace = two.pace = Math.min(one.pace, two.pace);
    this.all.push(two);
  }

  private person(look: number, e: Path, s: number, way: 1 | -1, still: boolean): Walker {
    const r = this.random, l = LOOKS[look], lane = still ? (r() < 0.5 ? 1 : -1) : 0.25 + 0.75 * r(), off = lane * e.room, p = along(e, s), h = Math.atan2(p.dx * way, p.dy * way);
    const w: Walker = {
      look, x: p.x - p.dy * way * off, y: p.y + p.dx * way * off, heading: still ? h + (lane > 0 ? Math.PI / 2 : -Math.PI / 2) + (r() - 0.5) * 1.6 : h, speed: still ? 0 : l.pace, pace: l.pace * (0.88 + 0.26 * r()), phase: r(),
      phone: l.phone && r() < (still ? 0.7 : 0.16), tall: 0.95 + 0.1 * r(), top: r(), bottom: r(), skin: r(), e, way, s, off, lane, next: null, still, back: 0.4 + 2.6 * r(), waiting: false, lead: null, age: 0,
    };
    w.next = this.choose(w);
    return w;
  }

  /** The way on from the end of this path: mostly straight ahead and where others go. Back again at a dead end. */
  private choose(w: Walker): Path | null {
    const { e } = w, node = w.way > 0 ? e.b : e.a, p = along(e, w.way > 0 ? e.long : 0), dx = p.dx * w.way, dy = p.dy * w.way;
    let sum = 0, got: Path | null = null;
    for (const o of this.paths.at.get(node) ?? []) {
      if (o === e) continue;
      const out = o.a === node, q = along(o, out ? 0 : o.long), c = (q.dx * dx + q.dy * dy) * (out ? 1 : -1);
      const end = (this.paths.at.get(out ? o.b : o.a)?.length ?? 1) < 2;
      let v = (0.4 + Math.min(12, o.busy)) * (c > 0.5 ? 1 : c > -0.3 ? 0.4 : 0.06);
      if (o.kind === K.PLAIN) v *= 0.12; else if (o.kind === K.ROAD) v *= 0.04;
      if (end) v *= o.long < 12 ? 0.02 : 0.3;
      sum += v;
      if (this.random() * sum < v) got = o;
    }
    return got;
  }

  private step(w: Walker, dt: number, time: number, rider: Mover | null) {
    w.age += dt;
    if (w.still) { w.phase += dt / 8; return; }
    const { lead } = w;
    let tx: number, ty: number, ahead: number, want = w.pace;
    if (lead) {
      // Beside the other person where there is room, otherwise behind
      const wide = lead.e.room > 0.5 && !lead.waiting, hx = Math.sin(lead.heading), hy = Math.cos(lead.heading), r = wide ? 0.62 : 0.15, b = wide ? 0.05 : 0.85;
      tx = lead.x + hy * r - hx * b; ty = lead.y - hx * r - hy * b;
      const gap = Math.hypot(tx - w.x, ty - w.y);
      want = lead.speed < 0.1 && gap < 0.35 ? 0 : Math.min(lead.speed + gap * 1.2, w.pace * 1.5);
      ahead = gap; w.waiting = lead.waiting; w.e = lead.e;
      if (want < 0.05) { tx = w.x + Math.sin(lead.heading); ty = w.y + Math.cos(lead.heading); }
    } else {
      const left = w.way > 0 ? w.e.long - w.s : w.s;
      if (w.next && !mayCross(w.next, time, w.pace) && left < w.back + 1.2) { want *= Math.max(0, Math.min(1, (left - w.back) / 0.8)); if (want < 0.12) want = 0; }
      w.waiting = want === 0;
      // Give way to whoever is just in front, and pass on the free side
      let lane = w.lane * (w.waiting ? Math.max(w.e.room, 1.5) : w.e.room);
      const hx = Math.sin(w.heading), hy = Math.cos(w.heading);
      for (const o of this.all) {
        if (o === w || o.lead === w) continue;
        const vx = o.x - w.x, vy = o.y - w.y;
        if (vx > 1.8 || vx < -1.8 || vy > 1.8 || vy < -1.8) continue;
        const f = vx * hx + vy * hy, side = vx * hy - vy * hx;
        if (f < 0.05 || f > 1.7 || Math.abs(side) > 0.55) continue;
        lane += (side > 0 ? 1 : -1) * 0.7 * (1.2 - Math.abs(side));
        if (f < 0.75) want = Math.min(want, Math.max(0.25, o.speed * 0.8));
      }
      if (rider) { const vx = rider.x - w.x, vy = rider.y - w.y, f = vx * hx + vy * hy, side = vx * hy - vy * hx, near = Math.hypot(vx, vy); if (near < 5 && Math.abs(side) < 1.4) { lane += (side > 0 ? 1 : -1) * 1.2; if (f > 0 && near < 1.8) want = 0; } }
      const most = (w.waiting ? 1.4 : w.e.room) + 0.25;
      w.off += Math.max(-0.7 * dt, Math.min(0.7 * dt, Math.max(-most, Math.min(most, lane)) - w.off));
      w.s += w.way * w.speed * dt;
      for (let k = 0; k < 4 && (w.way > 0 ? w.s >= w.e.long : w.s <= 0); k++) {
        const over = w.way > 0 ? w.s - w.e.long : -w.s, node = w.way > 0 ? w.e.b : w.e.a, n = w.next;
        if (n && this.paths.at.get(node)?.includes(n)) { w.e = n; w.way = n.a === node ? 1 : -1; } else w.way = w.way > 0 ? -1 : 1;
        w.s = w.way > 0 ? over : w.e.long - over;
        w.next = this.choose(w);
      }
      const p = along(w.e, w.s), px = p.x - p.dy * w.way * w.off, py = p.y + p.dx * w.way * w.off;
      tx = px + p.dx * w.way * 0.5; ty = py + p.dy * w.way * 0.5; ahead = Math.hypot(px - w.x, py - w.y);
      if (want > 0 && ahead > 1.2) want = Math.min(want * 1.25, w.pace * 1.35);
    }
    w.speed += Math.max(-3.2 * dt, Math.min(1.8 * dt, want - w.speed));
    if (want === 0 && w.speed < 0.08) w.speed = 0;
    const dx = tx - w.x, dy = ty - w.y, d = Math.hypot(dx, dy);
    if (d > 0.05) {
      const aim = Math.atan2(dx, dy), turn = Math.atan2(Math.sin(aim - w.heading), Math.cos(aim - w.heading));
      w.heading += Math.max(-4 * dt, Math.min(4 * dt, turn * Math.min(1, dt * 7)));
      const go = Math.min(d, w.speed * dt);
      w.x += (dx / d) * go; w.y += (dy / d) * go;
    }
  }
}
