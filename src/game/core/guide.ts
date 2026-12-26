import type { Craft, From, Journey } from '../../nav/planner';

/** Plans a legal way, as the journeys of Explore do. */
export interface Ways { plan(craft: Craft, from: From, to: { x: number; y: number; name: string }): Promise<Journey | null> }
export interface Goal { id: string; name: string; x: number; y: number; /** How near counts as there, metres. */ r: number }
export interface Way { line: ArrayLike<number>; /** Metres from the start to each point. */ along: Float32Array; /** Height above the ground on footbridges, -1 where the road knows better. */ up?: ArrayLike<number>; /** The roads and paths it uses. */ edges: Set<string> }
export interface At extends From { heading: number; /** Going against the traffic, which no planned way does. */ against?: boolean }

/** Who can be led along roads and paths. Everybody else goes straight. */
export const CRAFTS: Record<string, Craft | undefined> = { car: 'car', bicycle: 'bicycle', scooter: 'bicycle' };
/** Metres beside the way that still count as on it, where it is not known on which road or path the player is. A path beside the road is another way: no kerb lets one across. */
const OFF = { car: 30, bicycle: 20 };
/** Seconds beside the way before a new one is planned, and between two plans. */
const LOST = 1.2, AGAIN = 3;
/** Riding back this far, metres, asks for a new way too. */
const BACK = 40;

export function measure(line: ArrayLike<number>) {
  const along = new Float32Array(line.length / 2);
  for (let i = 1; i < along.length; i++) along[i] = along[i - 1] + Math.hypot(line[i * 2] - line[i * 2 - 2], line[i * 2 + 1] - line[i * 2 - 1]);
  return along;
}
/** The place on a way next to a point, looked for between two distances along it. */
export function beside({ line, along }: Pick<Way, 'line' | 'along'>, x: number, y: number, from = 0, to = Infinity) {
  let best = Infinity, s = Math.max(0, from);
  for (let i = 1; i < along.length; i++) {
    if (along[i] < from || along[i - 1] > to) continue;
    const ax = line[i * 2 - 2], ay = line[i * 2 - 1], ex = line[i * 2] - ax, ey = line[i * 2 + 1] - ay, l2 = ex * ex + ey * ey || 1, f = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l2));
    const d = (ax + ex * f - x) ** 2 + (ay + ey * f - y) ** 2;
    if (d < best) { best = d; s = along[i - 1] + Math.sqrt(l2) * f; }
  }
  return { s, d: Math.sqrt(best) };
}
/** The point `s` metres along a way. */
export function spot({ line, along }: Pick<Way, 'line' | 'along'>, s: number) {
  let i = 1;
  while (i < along.length - 1 && along[i] < s) i++;
  const f = Math.max(0, Math.min(1, (s - along[i - 1]) / (along[i] - along[i - 1] || 1)));
  return { x: line[i * 2 - 2] + (line[i * 2] - line[i * 2 - 2]) * f, y: line[i * 2 - 1] + (line[i * 2 + 1] - line[i * 2 - 1]) * f };
}
/** How far ahead the arrow looks: one or two seconds, so that it turns just before the player does. */
export const ahead = (craft: Craft, speed: number) => (craft === 'car' ? Math.max(14, Math.min(45, speed * 2.2)) : Math.max(5, Math.min(11, speed * 1.4)));

/** The best way for a player who stands somewhere and looks somewhere. */
export async function find(ways: Ways, craft: Craft, at: At, goal: Goal): Promise<Way | null> {
  const there = (j: Journey | null): Way | null => { if (!j || j.route.points.length < 4) return null; const line = j.route.points; return { line, along: measure(line), up: j.route.up, edges: new Set(j.edges) }; };
  const from = async (to: { x: number; y: number }) => {
    const aim = { x: to.x, y: to.y, name: goal.name }, on = there(await ways.plan(craft, at, aim));
    // A bicycle turns round on the spot, where that is allowed and saves a detour. A car only when it cannot go on
    const back = craft === 'bicycle' || !on ? there(await ways.plan(craft, { ...at, heading: at.heading + Math.PI }, aim)) : null;
    if (on && back) return back.along.at(-1)! + 60 < on.along.at(-1)! ? back : on;
    return on ?? back ?? there(await ways.plan(craft, { x: at.x, y: at.y }, aim));
  };
  const misses = (w: Way) => beside(w, goal.x, goal.y).d > goal.r - 4;
  const way = await from(goal);
  if (!way || !misses(way)) return way;
  // The planner stops where a passenger would like to get off, which may be just too far away to count
  for (const reach of [0.6, 0.85]) for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3, w = there(await ways.plan(craft, at, { x: goal.x + Math.sin(a) * goal.r * reach, y: goal.y + Math.cos(a) * goal.r * reach, name: goal.name }));
    if (w && !misses(w)) return w;
  }
  return way;
}

/** Leads the player to a goal along roads and paths, and plans again when they go another way. */
export class Guide {
  way: Way | null = null;
  /** Metres along the way. */
  s = 0;
  private goal = ''; private far = 0; private lost = 0; private rest = 0; private ask = 0; private busy = false; private tried: { x: number; y: number } | null = null;
  constructor(private ways: Ways) {}

  clear() { this.way = null; this.goal = ''; this.busy = false; this.ask++; this.rest = 0; this.tried = null; }
  update(dt: number, craft: Craft | undefined, at: At, goal: Goal | null) {
    if (!goal || !craft) { if (this.goal) this.clear(); return; }
    this.rest -= dt;
    const key = `${craft} ${goal.id}`;
    if (key !== this.goal) { this.clear(); this.goal = key; }
    if (this.way) {
      const { s, d } = beside(this.way, at.x, at.y, this.s - 90, this.s + 200);
      this.s = s; this.far = Math.max(this.far, s);
      this.lost = d > OFF[craft] || at.against || (at.edge && !this.way.edges.has(at.edge)) || this.far - s > BACK ? this.lost + dt : 0;
      if (this.lost < LOST) return;
    }
    if (this.busy || this.rest > 0) return;
    // Where no way was found, the next few metres will not change that
    if (this.tried && Math.hypot(at.x - this.tried.x, at.y - this.tried.y) < 120) return;
    const ask = ++this.ask;
    this.busy = true;
    void find(this.ways, craft, { ...at }, goal).catch(() => null).then((w) => {
      if (ask !== this.ask) return;
      // The planner leaves out scraps of road at a junction. Whoever stands on one is not lost
      if (w && at.edge) w.edges.add(at.edge);
      this.busy = false; this.rest = AGAIN; this.lost = 0; this.way = w; this.tried = w ? null : { x: at.x, y: at.y };
      this.s = this.far = 0;
    });
  }
  /** At the end of the way, for a goal that no road comes near enough to. Nobody should look for a way that does not exist. */
  arrived(goal: Goal) {
    if (!this.way || this.lost || !this.goal.endsWith(` ${goal.id}`)) return false;
    const end = this.way.along.at(-1)!, last = spot(this.way, end);
    return this.s > end - 12 && Math.hypot(last.x - goal.x, last.y - goal.y) < goal.r + 70;
  }
  /** What the arrow points at and how far it still is. Null means straight on to the goal. */
  aim(craft: Craft, speed: number, goal: Goal) {
    if (!this.way) return null;
    const end = this.way.along.at(-1)!;
    if (this.s > end - 5) return null;
    const last = spot(this.way, end);
    return { ...spot(this.way, Math.min(end, this.s + ahead(craft, speed))), left: end - this.s + Math.hypot(last.x - goal.x, last.y - goal.y) };
  }
}
