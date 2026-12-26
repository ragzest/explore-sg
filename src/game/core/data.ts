import file from '../data/places.json';
import { FLIGHTS } from './air';

/** What there is to find. `waters` are places for boats. */
export type Kind = 'landmark' | 'estate' | 'park' | 'neighbourhood' | 'hidden' | 'waters';
export interface Place {
  id: string; kind: Kind; name: string;
  /** Scene metres, and how near one has to come. */
  x: number; y: number; r: number;
  /** Who gets there: c by car, y by bicycle, b by boat. */
  by: string;
  /** Planning area. Empty for places on the water. */
  area: string;
  note?: string;
  /** For hidden places: how to find them. */
  clue?: string;
}
export interface Course {
  /** `car:orchard`, because a boat trip and a cycling route may share a name. */
  id: string; mode: string; boat?: string; name: string;
  /** Length in metres, and seconds at the speed limit, 0 when there is none. */
  m: number; free: number;
  heading: number; start: [number, number];
  gates: [number, number][];
  /** x, y pairs in scene metres. */
  line: Float32Array;
  /** For flights: metres above the sea of the points of the line, and of the gates. */
  z?: Float32Array; high?: number[];
}

export const PLACES = file.places as Place[];
export const place = new Map(PLACES.map((p) => [p.id, p]));
export const COURSES: Course[] = [...file.routes.map((r) => {
  const line = new Float32Array(r.line.length);
  for (let i = 0, x = 0, y = 0; i < line.length; i += 2) { line[i] = (x += r.line[i]) / 2; line[i + 1] = (y += r.line[i + 1]) / 2; }
  return { ...r, id: `${r.mode}:${r.id}`, start: r.start as [number, number], gates: r.gates as [number, number][], line };
}), ...FLIGHTS];
export const course = new Map(COURSES.map((c) => [c.id, c]));

export const KINDS: Record<Kind, { one: string; many: string; colour: string; xp: number }> = {
  landmark: { one: 'Landmark', many: 'Landmarks', colour: '#ef4b3f', xp: 90 },
  neighbourhood: { one: 'Neighbourhood', many: 'Neighbourhoods', colour: '#f7a531', xp: 45 },
  estate: { one: 'HDB estate', many: 'HDB estates', colour: '#ec6fa0', xp: 80 },
  park: { one: 'Park', many: 'Parks', colour: '#3fae6a', xp: 55 },
  waters: { one: 'Pier or water', many: 'Piers and waters', colour: '#2d9fd0', xp: 70 },
  hidden: { one: 'Hidden find', many: 'Hidden finds', colour: '#8d6be0', xp: 140 },
};
export const ORDER: Kind[] = ['landmark', 'neighbourhood', 'estate', 'park', 'waters', 'hidden'];

/** Places by planning area, without those on the water. An area without places does not count towards the island. */
export const AREAS = new Map<string, Place[]>();
for (const p of PLACES) if (p.area) AREAS.set(p.area, [...(AREAS.get(p.area) ?? []), p]);

/** Places by square of a kilometre, so that looking around costs nothing. */
const CELL = 1000, cells = new Map<string, Place[]>();
for (const p of PLACES) { const k = `${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)}`; cells.set(k, [...(cells.get(k) ?? []), p]); }
export function around(x: number, y: number, reach: number): { p: Place; d: number }[] {
  const out: { p: Place; d: number }[] = [], n = Math.ceil(reach / CELL), cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const p of cells.get(`${cx + i},${cy + j}`) ?? []) { const d = Math.hypot(p.x - x, p.y - y); if (d <= reach) out.push({ p, d }); }
  return out.sort((a, b) => a.d - b.d);
}
/** Whether a craft gets to a place at all. */
/** A helicopter lands beside whatever has a way on land. */
export const suits = (p: Place, mode: string) => mode === 'helicopter' ? p.by !== 'b' : p.by.includes(mode === 'boat' ? 'b' : mode === 'car' ? 'c' : 'y');
