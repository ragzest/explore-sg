import { AREAS, COURSES } from './data';
import { today } from './missions';
import type { Day, Save } from './progress';

/** A small goal for a day or a week. It counts by itself while the player does anything else. */
export interface Task { key: string; name: string; weekly: boolean; need: number; unit?: 'km'; xp: number; have(s: Save): number }

const DAY = 86400e3;
/** The Monday of a week, as YYYY-MM-DD in Singapore. */
export const week = (now: number) => { const d = new Date(`${today(now)}T00:00:00Z`), back = (d.getUTCDay() + 6) % 7; return new Date(d.getTime() - back * DAY).toISOString().slice(0, 10); };
/** Milliseconds until the next day, or the next week, begins in Singapore. */
export const left = (now: number, weekly: boolean) => new Date(`${weekly ? week(now) : today(now)}T00:00:00+08:00`).getTime() + (weekly ? 7 : 1) * DAY - now;

/** The same numbers for everybody on the same day, without a server. */
function dice(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
type Make = (r: () => number) => { id: string; name: string; need: number; unit?: 'km'; count(days: Day[]): number };
const pick = <T,>(r: () => number, list: T[]) => list[Math.floor(r() * list.length)];
const total = (days: Day[], f: (d: Day) => number) => days.reduce((a, d) => a + f(d), 0);
const km = (days: Day[], ...modes: string[]) => total(days, (d) => modes.reduce((a, m) => a + (d.metres[m] ?? 0), 0)) / 1000;
/** Areas with enough in them for a visit, away from the empty corners of the island. */
const TOWNS = [...AREAS].filter(([, p]) => p.length >= 4).map(([a]) => a).sort();
const seenIn = (days: Day[], area: string) => { const all = new Set(AREAS.get(area)!.map((p) => p.id)); return new Set(days.flatMap((d) => d.seen).filter((id) => all.has(id))).size; };

const EASY: Make[] = [
  (r) => { const n = pick(r, [3, 4, 5]); return { id: 'seen', name: `Stop by ${n} places on your map`, need: n, count: (d) => new Set(d.flatMap((x) => x.seen)).size }; },
  (r) => { const n = pick(r, [2, 3]); return { id: 'bike', name: `Cycle ${n} km`, need: n, unit: 'km', count: (d) => km(d, 'bicycle') }; },
  (r) => { const n = pick(r, [4, 5, 6]); return { id: 'car', name: `Drive ${n} km`, need: n, unit: 'km', count: (d) => km(d, 'car') }; },
  () => ({ id: 'boat', name: 'Sail 1 km', need: 1, unit: 'km', count: (d) => km(d, 'boat') }),
];
const MIDDLE: Make[] = [
  (r) => { const a = pick(r, TOWNS); return { id: 'town', name: `Stop by 2 places in ${a}`, need: 2, count: (d) => seenIn(d, a) }; },
  () => ({ id: 'clean', name: 'Travel 2 km without a bump', need: 2, unit: 'km', count: (d) => Math.max(0, ...d.map((x) => x.clean)) / 1000 }),
  () => ({ id: 'mission', name: 'Finish a mission', need: 1, count: (d) => total(d, (x) => x.missions) }),
];
const WEEK: Make[] = [
  (r) => { const n = pick(r, [12, 15, 18]); return { id: 'seen', name: `Stop by ${n} different places`, need: n, count: (d) => new Set(d.flatMap((x) => x.seen)).size }; },
  (r) => { const n = pick(r, [10, 12, 15]); return { id: 'bike', name: `Cycle ${n} km`, need: n, unit: 'km', count: (d) => km(d, 'bicycle') }; },
  (r) => { const n = pick(r, [3, 4]); return { id: 'missions', name: `Finish ${n} missions`, need: n, count: (d) => total(d, (x) => x.missions) }; },
  (r) => { const n = pick(r, [20, 25]); return { id: 'all', name: `Travel ${n} km, any way you like`, need: n, unit: 'km', count: (d) => km(d, 'bicycle', 'scooter', 'car', 'boat') }; },
  () => ({ id: 'medals', name: 'Win 2 medals in timed missions', need: 2, count: (d) => total(d, (x) => x.medals) }),
  (r) => { const a = pick(r, TOWNS); return { id: 'town', name: `Stop by 4 places in ${a}`, need: 4, count: (d) => seenIn(d, a) }; },
];

/** Three for the day and three for the week. */
export function currentTasks(now: number): Task[] {
  const day = today(now), mon = week(now), d = dice(day), w = dice(mon);
  const make = (m: Make, r: () => number, key: string, weekly: boolean, xp: number): Task => {
    const t = m(r), days = (s: Save) => (weekly ? Object.entries(s.days).filter(([k]) => k >= mon).map(([, v]) => v) : s.days[day] ? [s.days[day]] : []);
    return { key: `${key}:${t.id}`, name: t.name, weekly, need: t.need, unit: t.unit, xp, have: (s) => t.count(days(s)) };
  };
  const two = (list: Make[], r: () => number, n: number) => { const rest = [...list], out: Make[] = []; while (out.length < n) out.push(rest.splice(Math.floor(r() * rest.length), 1)[0]); return out; };
  return [...two(EASY, d, 2).map((m) => make(m, d, day, false, 60)), make(pick(d, MIDDLE), d, day, false, 90), ...two(WEEK, w, 3).map((m) => make(m, w, `w${mon}`, true, 250))];
}
/** The route of the week, for everybody the same, to beat one's own time on. */
export const weekly = (now: number) => { const all = COURSES.filter((c) => c.m < 9500); return all[Math.floor(dice(`race${week(now)}`)() * all.length)]; };
