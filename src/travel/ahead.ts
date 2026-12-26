import { wrap, type Path } from './path';
import { AHEAD, HEAD, Q, STEP, depth, later, solids, type Mover, type Solid, type Way } from './solids';
import type { Body, Pose } from './types';

const one: Solid[] = [];
/** Seconds behind something that waits, before going round it, and before giving up on it so that no trip is stuck for good. */
const PATIENCE = 15, ENOUGH = 60;
/** Seconds of standing before it looks further to the side for a way past what stays there, and before a bicycle uses a hand's breadth more beside a narrow path. */
const SQUEEZE = 2;
/** Seconds before it gives up on a post that leaves no room at all, where two covered walkways cross for example. It will not go away. */
const POST = 20;
/** As long as the traffic may well be waiting for a light itself. */
const QUEUE = 40, JAM = 120;
/** Metres to the side of the line that it goes at most. */
const MOST = 3.4;
const shifted = <T extends { x: number; y: number; heading: number }>(p: T, aside: number) => ({ ...p, x: p.x + Math.cos(p.heading) * aside, y: p.y - Math.sin(p.heading) * aside });
/** How far from its middle something can be in the way, with where it may go in the seconds that `later` looks ahead. */
const span = (o: Solid) => Math.hypot(o.w, o.l) / 2 + ((o as Partial<Mover>).settles ? 0 : Math.abs((o as Partial<Mover>).speed ?? 0) * 3);

/** Watches the line of a guided trip: moves over for what stands there, and keeps a distance behind what moves there. */
export class Ahead {
  /** Metres to the right of the line right now. */
  aside = 0;
  /** What the traffic is told about this trip. */
  readonly plan: Way = { way: new Float32Array(AHEAD * Q), step: 2, held: Infinity, gap: Infinity, lead: 0 };
  /** Set when it is time to ring. Whoever rings clears it. */
  bell = false; private ring = 0;
  /** Metres that the craft would stand off the road there, 0 on it. Keeps it out of stairs, walls and water that are not in the list of solid things. */
  off?: (at: Pose, body: Body) => number;
  private jam = false; private squeeze = false; private shut = false; private want = 0; private speed = Infinity; private next = 0; private held = 0; private back = 0; private pass = 0;
  /** The most that the craft may do now, in metres a second. `up` is how high its road lies above the ground, there and further on. */
  look(path: Path, s: number, v: number, body: Body, up: number | ((s: number) => number), dt: number, held = Infinity, rank = 6) {
    this.plan.held = held;
    if ((this.next -= dt) <= 0) { this.next = 0.12; this.survey(path, s, v, body, up); this.tell(path, s, v, body, rank); }
    this.held = v < 0.3 && this.speed < 0.5 ? this.held + dt : v > 1.5 ? 0 : this.held;
    if (this.held > (this.jam ? JAM : this.shut ? POST : ENOUGH)) { this.held = 0; this.pass = 8; }
    this.pass -= dt;
    // Only sideways while it rolls, as wheels do
    const most = Math.min(1.4, v * Math.max(0.22, 0.45 - v * 0.08)) * dt;
    this.aside += Math.max(-most, Math.min(most, this.want - this.aside));
    // Whoever goes first where two ways meet has been settled already
    const { plan } = this, room = plan.gap - 0.5;
    if (plan.gap < Infinity) plan.gap -= Math.max(0, v - plan.lead) * dt;
    if (this.pass > 0 || plan.gap === Infinity) return this.speed;
    // Somebody faster who comes in just ahead only needs some room
    return Math.min(this.speed, room > 0 ? plan.lead * Math.min(1, room / 3) + Math.sqrt(2 * body.brake * 0.3 * room) : plan.lead > v * 0.7 ? Math.max(0, v - 2.5 * dt) : 0);
  }
  /** Lays the way ahead out for the traffic. Turning gives way to going on, to the right most of all. */
  private tell(path: Path, s: number, v: number, body: Body, rank: number) {
    const { way } = this.plan, d = (this.plan.step = Math.max(2, Math.min(6, v * 0.3))), nose = s + body.length / 2;
    for (let k = 0; k < AHEAD; k++) {
      const at = nose + k * d, p = path.pose(Math.min(path.length, at), 2), a = path.pose(at - 12, 2).heading, turn = wrap(path.pose(Math.min(path.length, at + 12), 2).heading - a);
      const slip = 0.2 * k * d, aside = this.aside + Math.max(-slip, Math.min(slip, this.want - this.aside)), dx = Math.sin(p.heading), dy = Math.cos(p.heading), i = k * Q;
      way[i] = p.x + dy * aside; way[i + 1] = p.y - dx * aside; way[i + 2] = dx; way[i + 3] = dy; way[i + 4] = rank + (Math.abs(turn) < 0.5 ? 0 : turn > 0 ? 3 : 1);
    }
  }
  private survey(path: Path, s: number, v: number, body: Body, up: number | ((s: number) => number)) {
    const far = body.length / 2 + 6 + v * 1.2 + (v * v) / (body.brake * 0.5), here = path.at(s), list: Solid[] = [], steps = Math.ceil(far / 1.5);
    // The way ahead every 1.5 m, laid out once: it is looked at from many offsets below
    const line = Array.from({ length: Math.max(steps, 2) + 1 }, (_, i) => this.pose(path, s + i * 1.5, 0, body)), start = shifted(line[0], this.aside);
    const wide = Math.max(body.length, body.width) / 2 + 0.15, side = Math.max(MOST, Math.abs(this.aside) + 0.5);
    this.speed = Infinity;
    if (this.pass <= 0) for (const o of solids.near(here.x, here.y, far + 4)) {
      // Along a busy road hundreds of things stand near, and a few of them where this vehicle could come
      const room = (wide + span(o) + side) ** 2;
      if (!line.some((p) => (p.x - o.x) ** 2 + (p.y - o.y) ** 2 < room)) continue;
      // On a flyover the ground falls away underneath, so what counts is the height over there
      const high = typeof up === 'number' ? up : up(s + Math.hypot(o.x - here.x, o.y - here.y) * (this.behind(path, s, o) ? -1 : 1));
      if (o.z0 >= high + (body.tall ?? HEAD) || o.z1 <= high + STEP) continue;
      one[0] = o;
      // What it is inside of already came after it
      const inside = depth(one, start, body);
      // Except people, who are waited for until they are out of the way
      if (inside < 0.2 || ((o as Partial<Mover>).kind === 'person' && this.held < ENOUGH / 2)) list.push(o);
    }
    if (!list.length) { this.back -= 0.12; if (this.back <= 0) this.want = 0; return; }
    const before = this.want, slant = Math.max(0.22, 0.45 - v * 0.08);
    // How far it can move over depends on how far it drives
    const poses = (o: number) => Array.from({ length: steps }, (_, i) => { const most = (i + 1) * 1.5 * slant; return shifted(line[i + 1], this.aside + Math.max(-most, Math.min(most, o - this.aside))); });
    const waits = (o: Solid) => { const m = o as Partial<Mover>; return !!m.kind && !m.parked && (m.speed! > 0.3 || this.held < (m.settles ? QUEUE : PATIENCE)); };
    const free = (at: ReturnType<typeof poses>, which: (o: Solid) => boolean) => {
      for (let i = 0; i < at.length; i++) for (const o of list) { if ((at[i].x - o.x) ** 2 + (at[i].y - o.y) ** 2 > (wide + span(o)) ** 2 || !which(o)) continue; one[0] = o; let hit = depth(one, at[i], body, 0.12) > 0; if (!hit && !(o as Partial<Mover>).settles && (one[0] = later(o, at[i].heading, ((i + 1) * 1.5) / Math.max(2, v))) !== o) hit = depth(one, at[i], body, 0.12) > 0; if (hit) return { room: i * 1.5, o, heading: at[i].heading }; }
      return null;
    };
    // Never further off the road than the line itself. Where the road there is not known yet, the line tells nothing
    const off = this.off && poses(0).map((p) => this.off!(p, body)), roads = new Map<number, boolean>(), lift = typeof up === 'number' ? up : up(s);
    // Only as far as there is something to pass: after that it comes back to the line
    const past = off ? poses(0).reduce((n, p, i) => (depth(list.filter((o) => (p.x - o.x) ** 2 + (p.y - o.y) ** 2 < (wide + span(o)) ** 2), p, body, 0.12) > 0 ? i : n), 0) + 1 : 0;
    const road = (o: number) => {
      let ok = roads.get(o);
      // A bicycle that has come to stand squeezes past, less so on a bridge, and does not change its mind halfway
      const spare = body.width < 1 && (this.held > SQUEEZE || (Math.abs(o - before) < 0.01 && this.squeeze)) ? (lift > 0.5 ? 0.25 : this.held > SQUEEZE * 3 || this.squeeze ? 0.9 : 0.45) : 0.1;
      if (ok === undefined) roads.set(o, (ok = !off || poses(o).every((p, i) => i > past || off[i] > 1.5 || this.off!(p, body) <= off[i] + spare)));
      return ok;
    };
    // Things that stay: the smallest step aside that gets past them, first towards the middle of the road
    const usual = (body.width < 1 ? 1.2 : 2.2) + 0.1, most = this.held < SQUEEZE && Math.abs(before) < usual ? usual : MOST, fixed = (o: Solid) => !waits(o);
    let best = 0, room = free(poses(0), fixed)?.room ?? Infinity;
    for (let k = 0.4; k <= most && room < Infinity; k += 0.4) for (const o of [k, -k]) { if (!road(o)) continue; const r = free(poses(o), fixed)?.room ?? Infinity; if (r > room + 1.4) { room = r; best = o; } }
    // One that waits in the next lane and sticks out a little: a small step aside, rather than waiting for each other
    const waiting = (o: Solid) => waits(o) && (o as Mover).speed < 0.3;
    if (!best && room === Infinity && free(poses(0), waiting)) for (const o of [0.4, -0.4, 0.8, -0.8]) if (road(o) && !free(poses(o), (x) => fixed(x) || waiting(x))) { best = o; break; }
    // A bicycle passes people who walk ahead as soon as there is room beside them, with a ring of the bell
    const walker = (o: Solid) => (o as Partial<Mover>).kind === 'person' && body.width < 1;
    if (!best && room === Infinity) {
      if (free(poses(this.want), walker)) for (const o of [0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6]) {
        if (!road(o) || free(poses(o), (x) => fixed(x) || waiting(x) || walker(x))) continue;
        best = o;
        if (this.ring <= 0) { this.bell = true; this.ring = 8; }
        break;
      }
      // Still beside them
      else if (this.want && free(poses(0), walker) && road(this.want)) best = this.want;
    }
    this.ring -= 0.12;
    if (best) { this.squeeze = best === before ? this.squeeze || this.held > SQUEEZE : this.held > SQUEEZE; this.want = best; this.back = 0.6; } else if ((this.back -= 0.12) <= 0) { this.want = 0; this.squeeze = false; }
    // Never sideways into something that stands or drives right there, such as the car it has just gone round
    if (Math.abs(this.want - this.aside) > 0.1) {
      const to = this.aside + Math.sign(this.want - this.aside) * Math.min(0.5, Math.abs(this.want - this.aside)), close = [0, 1, 2].map((i) => [shifted(line[i], this.aside), shifted(line[i], to)]);
      for (const o of list) { one[0] = o; if (close.some(([a, b]) => depth(one, b, body, 0.15) > depth(one, a, body, 0.15))) { this.want = best ? this.aside : Math.sign(this.aside) === Math.sign(before) && Math.abs(before) > Math.abs(this.aside) ? before : this.aside; break; } }
    }
    this.shut = room < 2 && body.width < 1;
    if (room < Infinity) this.speed = Math.sqrt(2 * body.brake * 0.3 * Math.max(0, room - 1.5));
    // Slower while still on the way across
    else if (Math.abs(this.want - this.aside) > 0.3) { const r = free(poses(this.aside), fixed)?.room; if (r !== undefined) this.speed = Math.max(1.2, Math.sqrt(2 * body.brake * 0.3 * Math.max(0, r - 1))); }
    const lead = free(poses(this.aside), waits);
    this.jam = !!((lead ?? free(poses(this.aside), () => true))?.o as Mover | undefined)?.settles;
    if (!lead) return;
    const m = lead.o as Mover, pace = Math.max(0, m.speed * Math.cos(m.heading - lead.heading)), gap = lead.room - 2 - pace * 0.7;
    this.speed = Math.max(0, Math.min(this.speed, pace + (gap > 0 ? Math.sqrt(2 * body.brake * 0.3 * gap) : gap)));
    // It can only move aside while it rolls, so it sets off slowly when the whole way round is free
    if (best && body.width < 1 && this.speed < 1.2 && !free(poses(this.want), () => true)) this.speed = 1.2;
  }
  private behind(path: Path, s: number, o: Solid) { const p = path.pose(s, 2); return (o.x - p.x) * Math.sin(p.heading) + (o.y - p.y) * Math.cos(p.heading) < 0; }
  pose(path: Path, s: number, aside: number, body: Body) {
    const p = path.pose(Math.min(path.length, s), body.wheelbase);
    p.x += Math.cos(p.heading) * aside; p.y -= Math.sin(p.heading) * aside;
    return p;
  }
}
