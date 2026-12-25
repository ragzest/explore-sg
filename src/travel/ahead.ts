import type { Path } from './path';
import { HEAD, STEP, depth, later, solids, type Mover, type Solid } from './solids';
import type { Body } from './types';

const one: Solid[] = [];
/** Seconds behind something that waits, before going round it, and before giving up on it so that no trip is stuck for good. */
const PATIENCE = 15, ENOUGH = 60;

/** Watches the line of a guided trip: moves over for what stands there, and keeps a distance behind what moves there. */
export class Ahead {
  /** Metres to the right of the line right now. */
  aside = 0;
  private want = 0; private speed = Infinity; private next = 0; private held = 0; private back = 0; private pass = 0;
  /** The most that the craft may do now, in metres a second. `up` is how high its road lies above the ground. */
  look(path: Path, s: number, v: number, body: Body, up: number, dt: number) {
    if ((this.next -= dt) <= 0) { this.next = 0.12; this.survey(path, s, v, body, up); }
    this.held = v < 0.3 && this.speed < 0.5 ? this.held + dt : v > 1.5 ? 0 : this.held;
    if (this.held > ENOUGH) { this.held = 0; this.pass = 8; }
    this.pass -= dt;
    // Only sideways while it rolls, as wheels do
    const most = Math.min(1.4, 0.15 + v * 0.22) * dt;
    this.aside += Math.max(-most, Math.min(most, this.want - this.aside));
    return this.speed;
  }
  private survey(path: Path, s: number, v: number, body: Body, up: number) {
    const far = body.length / 2 + 6 + v * 1.2 + (v * v) / (body.brake * 0.5), here = path.at(s), list: Solid[] = [];
    this.speed = Infinity;
    if (this.pass <= 0) for (const o of solids.near(here.x, here.y, far + 4)) {
      if (o.z0 >= up + (body.tall ?? HEAD) || o.z1 <= up + STEP) continue;
      one[0] = o;
      // What it is inside of already came after it
      if (depth(one, this.pose(path, s, this.aside, body), body) < 0.2) list.push(o);
    }
    if (!list.length) { this.back -= 0.12; if (this.back <= 0) this.want = 0; return; }
    const steps = Math.ceil(far / 1.5), poses = (o: number) => Array.from({ length: steps }, (_, i) => this.pose(path, s + (i + 1) * 1.5, o, body));
    const waits = (o: Solid) => { const m = o as Partial<Mover>; return !!m.kind && !m.parked && (m.speed! > 0.3 || this.held < PATIENCE); };
    const free = (at: ReturnType<typeof poses>, which: (o: Solid) => boolean) => {
      for (let i = 0; i < at.length; i++) for (const o of list) { if (!which(o)) continue; one[0] = later(o, at[i].heading, ((i + 1) * 1.5) / Math.max(2, v)); if (depth(one, at[i], body, 0.12) > 0) return { room: i * 1.5, o, heading: at[i].heading }; }
      return null;
    };
    // Things that stay: the smallest step aside that gets past them, first towards the middle of the road
    const most = this.held < PATIENCE ? (body.width < 1 ? 1.2 : 2.2) : 3.4, fixed = (o: Solid) => !waits(o);
    let best = 0, room = free(poses(0), fixed)?.room ?? Infinity;
    for (let k = 0.4; k <= most && room < Infinity; k += 0.4) for (const o of [k, -k]) { const r = free(poses(o), fixed)?.room ?? Infinity; if (r > room + 1.4) { room = r; best = o; } }
    // One that waits in the next lane and sticks out a little: a small step aside, rather than waiting for each other
    const waiting = (o: Solid) => waits(o) && (o as Mover).speed < 0.3;
    if (!best && room === Infinity && free(poses(0), waiting)) for (const o of [0.4, -0.4, 0.8, -0.8]) if (!free(poses(o), (x) => fixed(x) || waiting(x))) { best = o; break; }
    if (best) { this.want = best; this.back = 0.6; } else if ((this.back -= 0.12) <= 0) this.want = 0;
    if (room < Infinity) this.speed = Math.sqrt(2 * body.brake * 0.3 * Math.max(0, room - 1.5));
    // Slower while still on the way across
    else if (Math.abs(this.want - this.aside) > 0.3) { const r = free(poses(this.aside), fixed)?.room; if (r !== undefined) this.speed = Math.max(1.2, Math.sqrt(2 * body.brake * 0.3 * Math.max(0, r - 1))); }
    const lead = free(poses(this.aside), waits);
    if (!lead) return;
    const m = lead.o as Mover, pace = Math.max(0, m.speed * Math.cos(m.heading - lead.heading)), gap = lead.room - 2 - pace * 0.7;
    this.speed = Math.max(0, Math.min(this.speed, pace + (gap > 0 ? Math.sqrt(2 * body.brake * 0.3 * gap) : gap)));
  }
  pose(path: Path, s: number, aside: number, body: Body) {
    const p = path.pose(Math.min(path.length, s), body.wheelbase);
    p.x += Math.cos(p.heading) * aside; p.y -= Math.sin(p.heading) * aside;
    return p;
  }
}
