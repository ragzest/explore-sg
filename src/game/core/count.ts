import { AREAS, PLACES, type Kind } from './data';
import { today } from './missions';
import type { Day, Save } from './progress';

/** What a save adds up to. */
export const metres = (s: Save) => Object.values(s.metres).reduce((a, b) => a + b, 0);
/** On land and water. */
export const ridden = (d: Day) => Object.entries(d.metres).filter(([k]) => k !== 'helicopter').map(([, v]) => v).reduce((a, b) => a + b, 0);
export const foundOf = (s: Save, kind: Kind) => PLACES.filter((p) => p.kind === kind && s.found[p.id]).length;
export const totalOf = (kind: Kind) => PLACES.filter((p) => p.kind === kind).length;
export const areaShare = (s: Save, area: string) => { const all = AREAS.get(area) ?? []; return all.length ? all.filter((p) => s.found[p.id]).length / all.length : 0; };
export const areasDone = (s: Save) => [...AREAS.keys()].filter((a) => areaShare(s, a) === 1).length;
export const island = (s: Save) => PLACES.filter((p) => s.found[p.id]).length / PLACES.length;

/** Days in a row up to today on which something was found, finished or ridden for a kilometre. A day not played yet does not break it. */
export function streak(s: Save, now: number) {
  const active = (k: string) => { const d = s.days[k]; return !!d && (d.found > 0 || d.missions > 0 || ridden(d) > 1000); };
  let n = active(today(now)) ? 1 : 0;
  for (let i = 1; i < 10 && active(today(now - i * 86400e3)); i++) n++;
  return n;
}
