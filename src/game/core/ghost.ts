import { courseOf, mission, type Mission } from './missions';

/**
 * A ride as seconds and metres: how far along its route somebody was every STEP seconds. The route itself is known, so a
 * whole ride fits into a link that can be sent to a friend. Nobody needs an account or a server for that.
 */
export const STEP = 2;
export interface Rival { mission: string; name: string; avatar: string; colour: string; secs: number; run: string }

const MOST = 2400;
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', AT = new Map([...ABC].map((c, i) => [c, i]));
/** Metres gained in each step, one letter up to 62. A longer step takes `_` for every 63 m before it. */
export function pack(s: number[]) {
  let out = '', was = 0;
  for (const v of s.slice(0, MOST)) { let d = Math.max(0, Math.round(v) - was); was += d; while (d >= 63) { out += '_'; d -= 63; } out += ABC[d]; }
  return out;
}
export function unpack(text: string) {
  const out: number[] = [];
  let at = 0;
  for (const c of text) { const d = AT.get(c); if (d === undefined) return []; at += d; if (d < 63) out.push(at); if (out.length > MOST) return []; }
  return out;
}
/** Where a ride was after some seconds. It ends at the finish. */
export function metresAt(run: number[], secs: number, total: number, end: number) {
  if (secs >= total) return end;
  const k = secs / STEP, i = Math.floor(k), a = i ? run[Math.min(i, run.length) - 1] ?? 0 : 0, last = i >= run.length, b = last ? end : run[i], span = last ? Math.max(0.1, total / STEP - run.length) : 1;
  return a + (b - a) * Math.min(1, (last ? k - run.length : k - i) / span);
}
/** When a ride was so far along. */
export function secondsAt(run: number[], m: number, total: number, end: number) {
  let i = 0;
  while (i < run.length && run[i] < m) i++;
  const a = i ? run[i - 1] : 0, b = i < run.length ? run[i] : end, t0 = i * STEP, t1 = i < run.length ? t0 + STEP : total;
  return b > a ? t0 + ((m - a) / (b - a)) * (t1 - t0) : t0;
}

export const link = (r: Rival) => `#race=${[r.mission, r.secs.toFixed(1), r.avatar, r.colour.replace('#', ''), encodeURIComponent(r.name), r.run].join('~')}`;
/** Reads a link. Anyone can write one, so everything in it is checked, and a ride that nobody can have ridden is refused. */
export function rivalOf(hash: string): Rival | null {
  if (!hash.startsWith('#race=') || hash.length > 9000) return null;
  const [id, secs, avatar, colour, name, run] = hash.slice(6).split('~'), m: Mission | undefined = mission.get(id), c = m && courseOf(m), t = Number(secs);
  if (!c || !(t > 0) || t > 36000 || !/^[a-z]{1,12}$/.test(avatar ?? '') || !/^[0-9a-f]{6}$/i.test(colour ?? '') || !run) return null;
  const s = unpack(run), top = c.mode === 'car' ? 27 : c.mode === 'boat' ? 15 : 14;
  if (s.length < 3 || Math.abs(s.length * STEP - t) > 2 * STEP || t < c.m / top || s.some((v, i) => v - (s[i - 1] ?? 0) > top * STEP * 2.5 + 60)) return null;
  let who = '';
  try { who = decodeURIComponent(name ?? ''); } catch { return null; }
  // eslint-disable-next-line no-control-regex
  return { mission: id, name: who.replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 20) || 'A friend', avatar, colour: `#${colour}`, secs: t, run };
}
