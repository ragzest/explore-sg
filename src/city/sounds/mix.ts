import type { Sections } from '../../data/schema';
import type { Mover } from '../../travel/solids';
import type { LiveTrain } from '../live';

export const FIELDS = ['traffic', 'sea', 'water', 'forest', 'garden', 'marsh', 'homes', 'shops', 'works'] as const;
/** How much of everything there is at a spot, each 0 to 1. Traffic runs from 35 to 85 dB(A). */
export type Around = Record<(typeof FIELDS)[number], number>;

/** Reads the 50 m map of the island written by pipeline/city/sounds.py, smoothly between cells. */
export function field(s: Sections) {
  const [x0, y1, w, h, cell] = s.box;
  return (x: number, y: number): Around => {
    const u = Math.min(w - 1.001, Math.max(0, (x - x0) / cell - 0.5)), v = Math.min(h - 1.001, Math.max(0, (y1 - y) / cell - 0.5)), c = Math.floor(u), r = Math.floor(v), a = u - c, b = v - r, i = r * w + c;
    const out = {} as Around;
    for (const k of FIELDS) { const d = s[k]; out[k] = ((d[i] * (1 - a) + d[i + 1] * a) * (1 - b) + (d[i + w] * (1 - a) + d[i + w + 1] * a) * b) / 248; }
    return out;
  };
}

/** Parts of the day from the darkness of the sky, which is 0 by day, 0.3 at dusk and 1 at night. They add up to 1. */
export const hours = (night: number) => { const day = Math.max(0, 1 - night / 0.3), dark = Math.max(0, (night - 0.3) / 0.7); return { day, dusk: 1 - day - dark, night: dark }; };

export type Loop = 'road' | 'waves' | 'lapping' | 'cicadas' | 'crickets' | 'vents' | 'crowd' | 'rain';
/** Loudness of the sounds that lie over an area. Traffic at night is 7 dB lower, as surveys in Singapore found. */
export function mix(a: Around, night: number, rain = 0): Record<Loop, number> {
  const t = hours(night), db = 35 + a.traffic * 50 - 7 * t.night, nature = Math.max(a.forest, a.garden * 0.45);
  return {
    road: db < 40 ? 0 : Math.min(0.75, 0.5 * 10 ** ((db - 75) / 26) * (1 + 0.4 * rain)), // wet asphalt is louder
    waves: 0.7 * Math.max(0, a.sea - 0.03),
    lapping: 0.16 * a.water,
    cicadas: (0.3 * a.forest * (0.7 * t.day + t.dusk) + 0.03 * a.garden * t.dusk) * (1 - rain),
    crickets: (0.22 * nature * (t.night + 0.4 * t.dusk) + 0.02 * a.homes * t.night) * (1 - 0.8 * rain),
    vents: 0.12 * a.shops + 0.16 * a.works,
    crowd: 0.16 * a.shops * (1 - 0.6 * t.night) * (1 - 0.6 * rain),
    rain: rain > 0.01 ? 0.55 * rain ** 0.7 : 0,
  };
}

/** How common hornbills are at a spot, 0 to 1. `list` holds x, y, reach in metres and how common, of 10, for each place they live. */
export function hornbill(list: ArrayLike<number>, x: number, y: number) {
  let most = 0;
  for (let i = 0; i < list.length; i += 4) most = Math.max(most, (list[i + 3] / 10) * Math.min(1, Math.max(0, 3 - (3 * Math.hypot(x - list[i], y - list[i + 1])) / list[i + 2])));
  return most;
}

/** Bouts per minute that someone standing there would notice, for each kind of call. */
export function calls(a: Around, night: number, hornbills = 0, rain = 0): Record<string, number> {
  const { day, dusk, night: dark } = hours(night), town = Math.max(a.homes, a.shops * 0.6), green = a.garden * (1 - 0.7 * a.forest), light = day + dusk;
  const out: Record<string, number> = {
    koel: (0.5 * day + 1.6 * dusk + 0.12 * dark) * Math.max(green, town * 0.8),
    myna: 2.6 * light * Math.max(town, green * 0.8),
    bulbul: 1.5 * light * green,
    oriole: 1.1 * light * green,
    sunbird: 1.4 * day * Math.max(green, a.forest * 0.4),
    tailorbird: 0.9 * light * green,
    dove: 0.9 * light * Math.max(green, town * 0.5),
    kingfisher: 0.9 * light * Math.max(a.marsh, a.water * 0.7, a.sea > 0.2 ? green : 0),
    babbler: 1.8 * light * a.forest,
    hornbill: 1.1 * light * hornbills * Math.max(a.forest, a.garden),
    drongo: 1.2 * light * a.forest,
    nightjar: 1.3 * dark * Math.max(a.forest, green * 0.6),
    bullfrog: 1.4 * dark * Math.max(a.marsh, a.water * a.garden * 0.8),
  };
  for (const k in out) out[k] *= (1 - rain) ** 2;
  // Bullfrogs call from puddles and drains when it pours, everywhere there is grass
  out.bullfrog += 3 * rain * (1 - day) * Math.max(a.marsh, a.garden);
  return out;
}

/** What is heard of a vehicle: which sound, how loud, and how much higher or lower. x, y is the listener. A bus or lorry also hums while it waits. */
export function passing(m: Mover, x: number, y: number) {
  const dx = x - m.x, dy = y - m.y, d = Math.hypot(dx, dy, m.z0), pace = Math.min(1, m.speed / 15), heavy = m.kind === 'bus' || (m.kind === 'car' && m.l > 6), light = m.kind === 'cycle';
  if (m.id === 'me' || m.parked || !(heavy || light || m.kind === 'car')) return null;
  // Bicycles make no noise. Nobody pedals faster than this, so whoever does has an engine
  if (light && m.speed < 7.5) return null;
  const towards = d > 1 ? (m.speed * (Math.sin(m.heading) * dx + Math.cos(m.heading) * dy)) / d : 0;
  return {
    sound: heavy ? 'diesel' : light ? 'motorbike' : 'tyres', distance: d,
    level: fade(d, 4, 95) * (heavy ? 0.16 + 0.34 * pace : 0.42 * pace),
    rate: (heavy ? 0.75 + 0.5 * pace : light ? 0.7 + 0.6 * pace : 0.8 + 0.3 * pace) * (343 / (343 - towards)),
  };
}

/** How far to the right a sound is, -1 to 1. Never fully in one ear, as outdoors. */
export const side = (bearing: number, facing: number) => 0.85 * Math.sin(bearing - facing);
/** Fades with distance from `near` metres on, and is gone at `far`. */
export const fade = (d: number, near: number, far: number) => (d >= far ? 0 : (near / Math.max(near, d)) * (1 - (d / far) ** 2));

/** Distance along and beside a runway's centre line, with 0 at the nearer end. Null when the spot is not under the approach. */
export function approach(x: number, y: number, r: ArrayLike<number>) {
  const [ax, ay, bx, by] = [r[0], r[1], r[2], r[3]], l = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / l, uy = (by - ay) / l, s = (x - ax) * ux + (y - ay) * uy, beside = Math.abs((x - ax) * uy - (y - ay) * ux);
  const out = Math.max(0, -s, s - l);
  if (out > 11000 || beside > 2500) return null;
  // Three degrees is the usual slope of an approach
  return { along: out, beside, height: 15 + out * Math.tan((3 * Math.PI) / 180), distance: Math.hypot(beside, 15 + out * Math.tan((3 * Math.PI) / 180)), track: Math.atan2(ux, uy) };
}

/** The moving train above ground that is loudest at a spot, or null when none is near. Wheels on rails get louder with speed. */
export function loudest(trains: readonly LiveTrain[], x: number, y: number) {
  let best: { x: number; y: number; level: number } | null = null;
  for (const t of trains) {
    if (t.underground || t.speed < 1) continue;
    const level = fade(Math.hypot(t.x - x, t.y - y, t.up), 22, 380) * Math.min(1, t.speed / 18) ** 1.5;
    if (level > (best?.level ?? 0.01)) best = { x: t.x, y: t.y, level };
  }
  return best;
}
