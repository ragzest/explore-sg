import type { Turn } from './turns';

/** "250 m", "1.4 km": rounder the further it is. */
export const far = (m: number) => (m < 95 ? `${Math.max(0, Math.round(m / 10) * 10)} m` : m < 950 ? `${Math.round(m / 50) * 50} m` : m < 9950 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000)} km`);
export const minutes = (s: number) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
/** Time of day so many seconds from now. */
export const arrival = (s: number, now = new Date()) => new Date(now.getTime() + s * 1000).toLocaleTimeString('en-SG', { hour: 'numeric', minute: '2-digit' });

/** The next thing to do, and the one after it when that follows closely. */
export function next(turns: Turn[], s: number): { turn: Turn; left: number; after?: Turn } {
  let i = turns.findIndex((t) => t.kind !== 'start' && t.at > s - 4);
  if (i < 0) i = turns.length - 1;
  const turn = turns[i], after = turns[i + 1];
  return { turn, left: Math.max(0, turn.at - s), after: after && after.at - turn.at < 260 ? after : undefined };
}
/** Estimated seconds from the start to a point on the way. */
export function timeAt(turns: Turn[], length: number, seconds: number, s: number) {
  let a = { at: 0, time: 0 }, b = { at: length, time: seconds };
  for (const t of turns) { if (t.time === undefined) continue; if (t.at <= s) a = { at: t.at, time: t.time }; else { b = { at: t.at, time: t.time }; break; } }
  return b.at > a.at ? a.time + ((b.time - a.time) * (s - a.at)) / (b.at - a.at) : b.time;
}

const ORDINAL = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
/** The instruction in words. */
export function words(t: Turn): string {
  const onto = !t.road ? '' : t.stay ? ` to stay on ${t.road}` : ` onto ${t.road}`;
  switch (t.kind) {
    case 'start': return t.road ? `Set off along ${t.road}` : 'Set off';
    case 'left': case 'right': return `Turn ${t.kind}${onto}`;
    case 'slight-left': case 'slight-right': return `Bear ${t.kind.slice(7)}${onto}`;
    case 'keep-left': case 'keep-right': return `Keep ${t.kind.slice(5)}${t.road ? ` for ${t.road}` : ''}`;
    case 'back': return `Turn round${onto}`;
    case 'exit': return `Take the slip road${t.road ? ` to ${t.road}` : ''}`;
    case 'merge': return `Join ${t.road}`;
    case 'roundabout': return `At the roundabout, take the ${ORDINAL[t.exit ?? 1] ?? `${t.exit}th`} exit${onto}`;
    case 'on': return `Continue on ${t.road}`;
    case 'arrive': return t.road ? `Arrive at ${t.road}${t.side ? `, on your ${t.side}` : ''}` : 'Arrive';
  }
}
