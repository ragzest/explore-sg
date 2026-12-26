import { spot } from './air';
import { course, place } from './data';
import { mission, steps, type Mission } from './missions';
import type { Active, Save } from './progress';

/** From higher up, one does not see enough of a place for it to count. */
export const HIGH = 420;
/** How near one has to come to a gate, metres. */
export const GATE = { car: 16, bicycle: 12, scooter: 12, boat: 28, helicopter: 48 } as Record<string, number>;

export const begin = (m: Mission): Active => ({ id: m.id, got: [], gate: 0, metres: 0, secs: 0, knocks: 0 });
/** How far it is, in the units of `steps`. */
export function progress(a: Active) {
  const m = mission.get(a.id)!;
  return m.goal.type === 'route' ? a.gate : m.goal.type === 'ride' ? Math.min(a.metres, m.goal.m) : a.got.length;
}
export interface Sample { mode: string; x: number; y: number; /** For flights. */ air?: { /** Metres above the sea, and above what is below. */ z: number; above: number; landed: boolean; /** What was in the picture just taken. */ shot: string[] }; dt: number; /** Metres since the last sample. */ m: number; bumps: number; /** Places the player is at now. */ here: string[]; /** Those that are new. */ fresh: string[] }
export type Step = { a: Active; done?: boolean; failed?: string; /** Something was reached. */ tick?: string };

/** One moment of a mission. Returns the same object when nothing changed but the clock. */
export function advance(was: Active, s: Sample): Step {
  const m = mission.get(was.id)!, g = m.goal, a = { ...was, secs: was.secs + s.dt };
  if (!m.modes.includes(s.mode)) return { a };
  a.metres += s.m; a.knocks += s.bumps;
  if (s.bumps && (g.type === 'route' || g.type === 'ride') && g.clean) return { a, failed: 'You bumped into something. This one has to stay clean.' };
  let tick: string | undefined;
  if (g.type === 'visit') for (const id of s.here) if (g.places.includes(id) && !a.got.includes(id)) { a.got = [...a.got, id]; tick = place.get(id)!.name; }
  if (g.type === 'air' && s.air) for (const id of g.places) {
    const p = spot.get(id)!;
    if (a.got.includes(id) || progress(a) >= steps(m)) continue;
    if (g.how === 'photo' ? !s.air.shot.includes(id) : Math.hypot(p.x - s.x, p.y - s.y) > p.r || (g.how === 'land' ? !s.air.landed : s.air.above > HIGH)) continue;
    a.got = [...a.got, id]; tick = p.name;
  }
  if (g.type === 'find') for (const id of s.fresh) if ((!g.kind || place.get(id)!.kind === g.kind) && !a.got.includes(id)) { a.got = [...a.got, id]; tick = place.get(id)!.name; }
  if (g.type === 'route') {
    const c = course.get(g.course)!, to = c.gates[a.gate];
    if (to && Math.hypot(to[0] - s.x, to[1] - s.y) < GATE[c.mode] && !(c.high && s.air && Math.abs(c.high[a.gate] - s.air.z) > GATE[c.mode])) { a.gate++; tick = a.gate < c.gates.length ? `Gate ${a.gate} of ${c.gates.length}` : 'Finish'; }
  }
  return { a, tick, done: progress(a) >= steps(m) };
}
/** Where to go next, nearest first. */
export function targets(a: Active, x: number, y: number, save: Save): { id: string; name: string; x: number; y: number; z?: number; d: number }[] {
  const m = mission.get(a.id)!, g = m.goal, far = (p: { x: number; y: number }) => Math.hypot(p.x - x, p.y - y);
  if (g.type === 'route') { const c = course.get(g.course)!; return c.gates.slice(a.gate, a.gate + 2).map(([gx, gy], i) => ({ id: `gate${a.gate + i}`, name: a.gate + i + 1 === c.gates.length ? 'Finish' : `Gate ${a.gate + i + 1}`, x: gx, y: gy, z: c.high?.[a.gate + i], d: far({ x: gx, y: gy }) })); }
  if (g.type === 'air') return g.secret ? [] : g.places.filter((id) => !a.got.includes(id)).map((id) => spot.get(id)!).map((p) => ({ id: p.id, name: p.name, x: p.x, y: p.y, d: far(p) })).sort((p, q) => p.d - q.d);
  if (g.type === 'visit') return g.places.filter((id) => !a.got.includes(id)).map((id) => place.get(id)!).map((p) => ({ id: p.id, name: p.name, x: p.x, y: p.y, d: far(p) })).sort((p, q) => p.d - q.d);
  if (g.type === 'find' && g.kind !== 'hidden') return [...place.values()].filter((p) => (!g.kind || p.kind === g.kind) && p.kind !== 'hidden' && !save.found[p.id]).map((p) => ({ id: p.id, name: p.name, x: p.x, y: p.y, d: far(p) })).sort((p, q) => p.d - q.d).slice(0, 3);
  return [];
}
