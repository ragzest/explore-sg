import { AREAS, course, KINDS, place } from './data';
import { BADGES } from './badges';
import { areaShare, ridden } from './count';
import { currentTasks, theme } from './daily';
import { earned, item } from './garage';
import { medal, mission, today, type Mission } from './missions';

/**
 * Everything a player has. The rules below are the only code that changes it: `apply` takes a save and something that
 * happened, and returns the new save and what the player gained. It reads no clock, screen or storage, so a server could run
 * the same file over the same events and come to the same result.
 */
export interface Save {
  v: 1;
  /** Made once per player, so that a server can tell saves apart later. */
  id: string; since: number;
  name: string; avatar: string; colour: string;
  /** The welcome is over. */ met: boolean;
  xp: number;
  /** When each place was found. */
  found: Record<string, number>;
  /** Metres by mode, and metres since the last bump. */
  metres: Record<string, number>; clean: number; cleanest: number;
  missions: Record<string, { n: number; first: number; best?: number; medal?: number; /** The best ride, see ghost.ts. */ run?: string }>;
  badges: Record<string, number>;
  /** What the player owns and rides, by mode. Colours by vehicle. */
  vehicles: Record<string, number>; ride: Record<string, string>; paint: Record<string, string>;
  /** What happened on the last days, for challenges. Keys are YYYY-MM-DD in Singapore. */
  days: Record<string, Day>;
  /** Challenges that were claimed, by day or week and id. */
  tasks: Record<string, number>;
  /** Latest first. */
  log: { at: number; text: string; xp: number; kind: string }[];
  /** Under way, or waiting to be taken up again. */
  active: Active | null;
  /** Where the player was last. */
  at: { mode: string; x: number; y: number; heading: number };
}
export interface Day { metres: Record<string, number>; seen: string[]; found: number; missions: number; clean: number; medals: number }
export interface Active { id: string; /** Places reached, or found. */ got: string[]; /** Next gate. */ gate: number; metres: number; secs: number; knocks: number; /** Metres along the route, every two seconds. */ run?: number[]; at?: { mode: string; x: number; y: number; heading: number } }

export type Happened =
  | { type: 'moved'; mode: string; m: number }
  | { type: 'bump' }
  | { type: 'reached'; place: string }
  | { type: 'done'; mission: string; secs: number; knocks: number; run?: string }
  | { type: 'aboard'; vehicle: string }
  | { type: 'named'; name: string; avatar: string; colour: string };

export interface Gain { kind: 'place' | 'area' | 'level' | 'badge' | 'vehicle' | 'task' | 'mission'; id: string; title: string; text: string; xp: number; /** For missions: best time or medal so far. */ best?: boolean; medal?: number }

/** XP per kilometre. Slower ways of travelling see more, so they earn more. */
export const PER_KM: Record<string, number> = { bicycle: 10, scooter: 7, car: 4, boat: 8, helicopter: 2 };
export const AREA_XP = 200;

export const EMPTY_DAY: Day = { metres: {}, seen: [], found: 0, missions: 0, clean: 0, medals: 0 };
export const fresh = (now: number, id: string): Save => ({
  v: 1, id, since: now, name: '', avatar: 'otter', colour: '#ffd24a', met: false, xp: 0, found: {}, metres: {}, clean: 0, cleanest: 0, missions: {}, badges: {},
  vehicles: { city: now, sedan: now, scooter: now, bumboat: now, tourer: now }, ride: { bicycle: 'city', car: 'sedan', scooter: 'scooter', boat: 'bumboat', helicopter: 'tourer' }, paint: {}, days: {}, tasks: {}, log: [], active: null,
  at: { mode: 'bicycle', x: 2319, y: -8180, heading: 0.4 },
});

/** XP needed to reach a level. The first steps are quick, and the last levels fit into a few weekends. */
export const xpFor = (level: number) => 200 * (level - 1) + 50 * (level - 1) * (level - 2);
export const levelOf = (xp: number) => { let l = 1; while (xp >= xpFor(l + 1)) l++; return l; };
const TITLES: [number, string][] = [[1, 'New arrival'], [3, 'Commuter'], [5, 'Neighbour'], [8, 'Kopitiam regular'], [11, 'Explorer'], [15, 'Tour guide'], [20, 'Island legend']];
export const titleOf = (level: number) => TITLES.filter(([l]) => level >= l).at(-1)![1];

const LOG = 60, DAYS = 10;

export function apply(before: Save, e: Happened, now: number): { save: Save; gains: Gain[] } {
  const s: Save = { ...before }, gains: Gain[] = [], date = today(now), day: Day = { ...(s.days[date] ?? EMPTY_DAY) };
  const gain = (g: Gain) => { gains.push(g); s.xp += g.xp; if (g.kind !== 'level') s.log = [{ at: now, text: g.title, xp: g.xp, kind: g.kind }, ...s.log].slice(0, LOG); };
  const level = levelOf(s.xp);
  switch (e.type) {
    case 'named': s.name = e.name.trim().slice(0, 20) || 'Explorer'; s.avatar = e.avatar; s.colour = e.colour; s.met = true; break;
    case 'moved': {
      if (!(e.m > 0) || !Number.isFinite(e.m)) break;
      const was = s.metres[e.mode] ?? 0, is = was + e.m, rate = PER_KM[e.mode] ?? 0;
      s.metres = { ...s.metres, [e.mode]: is };
      s.xp += (Math.floor(is / 1000) - Math.floor(was / 1000)) * rate;
      // In the air nothing gets in the way, so those kilometres prove no skill in traffic
      const down = e.mode !== 'helicopter';
      if (down) s.clean += e.m; s.cleanest = Math.max(s.cleanest, s.clean);
      day.metres = { ...day.metres, [e.mode]: (day.metres[e.mode] ?? 0) + e.m }; if (down) day.clean = Math.max(day.clean, Math.min(s.clean, ridden(day)));
      break;
    }
    case 'bump': s.clean = 0; break;
    case 'reached': {
      const p = place.get(e.place);
      if (!p) break;
      if (!day.seen.includes(p.id)) day.seen = [...day.seen, p.id];
      if (s.found[p.id]) break;
      s.found = { ...s.found, [p.id]: now }; day.found++;
      gain({ kind: 'place', id: p.id, title: p.name, text: p.note ?? (p.area || 'On the water'), xp: KINDS[p.kind].xp * (theme(now).kinds.includes(p.kind) ? 2 : 1) });
      if (p.area && areaShare(s, p.area) === 1) gain({ kind: 'area', id: p.area, title: `${p.area} complete`, text: `You found all ${AREAS.get(p.area)!.length} places here`, xp: AREA_XP });
      break;
    }
    case 'aboard': {
      const i = item.get(e.vehicle);
      if (!i || s.vehicles[i.id] || i.mode !== 'boat') break;
      s.vehicles = { ...s.vehicles, [i.id]: now };
      gain({ kind: 'vehicle', id: i.id, title: i.name, text: 'Now in your garage', xp: 0 });
      break;
    }
    case 'done': {
      const m = mission.get(e.mission);
      if (!m) break;
      const was = s.missions[m.id], c = m.goal.type === 'route' && m.goal.timed ? course.get(m.goal.course) : undefined, won = c ? medal(c, e.secs) : 0;
      const best = was?.best === undefined || e.secs < was.best;
      s.missions = { ...s.missions, [m.id]: { n: (was?.n ?? 0) + 1, first: was?.first ?? now, best: best ? e.secs : was!.best, ...((best ? e.run : was!.run) && { run: best ? e.run : was!.run }), medal: Math.max(won, was?.medal ?? 0) } };
      day.missions++; if (won) day.medals++;
      // The first time pays in full, a better medal pays the difference, and playing again pays a little
      const xp = (theme(now).cats.includes(m.cat) ? 2 : 1) * (!was ? Math.round(m.xp * (1 + won * 0.15)) : won > (was.medal ?? 0) ? Math.round(m.xp * (won - (was.medal ?? 0)) * 0.15) : Math.round(m.xp * 0.1));
      gain({ kind: 'mission', id: m.id, title: m.name, text: '', xp, best: !!was && best, medal: won });
      break;
    }
  }
  s.days = Object.fromEntries(Object.entries({ ...s.days, [date]: day }).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, DAYS));
  for (const t of currentTasks(now)) {
    if (s.tasks[t.key] || t.have(s) < t.need) continue;
    s.tasks = { ...s.tasks, [t.key]: now };
    gain({ kind: 'task', id: t.key, title: t.name, text: t.weekly ? 'Weekly challenge done' : 'Daily challenge done', xp: t.xp });
  }
  for (const b of BADGES) if (!s.badges[b.id] && b.have(s) >= b.need) { s.badges = { ...s.badges, [b.id]: now }; gain({ kind: 'badge', id: b.id, title: b.name, text: b.text, xp: b.xp }); }
  for (const i of earned(s)) { s.vehicles = { ...s.vehicles, [i.id]: now }; gain({ kind: 'vehicle', id: i.id, title: i.name, text: 'Now in your garage', xp: 0 }); }
  const reached = levelOf(s.xp);
  if (reached > level) gain({ kind: 'level', id: String(reached), title: `Level ${reached}`, text: titleOf(reached), xp: 0 });
  return { save: s, gains };
}

export const locked = (s: Save, m: Mission) => (m.after && !s.missions[m.after] ? `First finish “${mission.get(m.after)!.name}”` : '');

/** Reads a save from storage or a file. Whatever is damaged or unknown is dropped, and what is missing gets its default. */
export function revive(raw: unknown, now: number, id: string): Save | null {
  if (!raw || typeof raw !== 'object' || (raw as Save).v !== 1) return null;
  const base = fresh(now, id), r = raw as Record<string, unknown>, out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(base)) {
    const got = r[k];
    if (k === 'active') { const a = got as Active | null; out.active = a && typeof a === 'object' && mission.has(a.id) && Array.isArray(a.got) ? { ...a, run: Array.isArray(a.run) && a.run.every(Number.isFinite) ? a.run : undefined, gate: +a.gate || 0, metres: +a.metres || 0, secs: +a.secs || 0, knocks: +a.knocks || 0 } : null; }
    else if (Array.isArray(v)) { if (Array.isArray(got)) out[k] = got; }
    else if (v && typeof v === 'object') { if (got && typeof got === 'object' && !Array.isArray(got)) out[k] = ['found', 'missions', 'badges', 'days', 'tasks', 'metres', 'paint'].includes(k) ? got : { ...v, ...got }; }
    else if (typeof got === typeof v && !(typeof got === 'number' && !Number.isFinite(got))) out[k] = got;
  }
  const s = out as unknown as Save;
  s.found = Object.fromEntries(Object.entries(s.found).filter(([k, v]) => place.has(k) && Number.isFinite(v)));
  return s;
}
