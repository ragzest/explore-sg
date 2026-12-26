import { FURNITURE } from '../../engine/estate';
import { stands } from '../../engine/stands';
import type { City } from '../types';
import { guests, type Guest } from './guests';

/** How far away people sit under the blocks, metres, and how many at most. */
const REACH = 75, MOST = 34;
/** Seconds until others may sit there, and how far off that has to be not to be seen happening. */
const STAY = 420, AWAY = 45;
/** Shares of the tables and benches that are in use by day. */
const TABLES = 0.6, BENCHES = 0.5;
/** Shares of the lifts where somebody waits, and of the letterboxes where somebody looks for post. */
const LIFTS = 0.55, LETTERS = 0.2;
/** Old armchairs that somebody brought down, as in chairs() of estate-mesh.ts: metres from the middle, and how far each is turned. Half of the corners are in use. */
const CHAIRS = [[-0.95, -0.1, -0.55], [0.02, 0.12, 0.12], [0.98, -0.25, 0.8]], CORNER = 0.5;
/** Where the stools are, as in table() of estate-mesh.ts: metres from the middle, and the angle of the first of four. */
const STOOL = 0.82, FIRST = 0.78;
const USED = new Set<number>([FURNITURE.TABLE, FURNITURE.BENCH, FURNITURE.CHAIRS, FURNITURE.LIFT, FURNITURE.LETTERS]);
const hash = (n: number) => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };

/** Who sits at a stone table or on a bench, waits for the lift or looks into a letterbox, for one visit. `floor` is what it stands on. */
export function party(x: number, z: number, floor: number, turned: number, kind: number, r: number): Guest[] {
  const one = (east: number, south: number, heading: number, k: number): Guest => ({ id: hash(r * 57 + k), x: x + east, y: -(z + south), up: floor, heading, speed: 0, pose: 'sit', old: true });
  if (kind === FURNITURE.TABLE) {
    if (r > TABLES) return [];
    // Two who play chess sit across from each other, and one or two look on
    const many = 2 + Math.floor(hash(r * 31) * 2.6), start = Math.floor(hash(r * 17) * 4);
    return [0, 2, 1, 3].slice(0, many).map((q, k) => { const a = ((start + q) / 4) * Math.PI * 2 + FIRST + turned; return one(Math.cos(a) * STOOL, Math.sin(a) * STOOL, Math.atan2(-Math.cos(a), Math.sin(a)), k); });
  }
  if (kind === FURNITURE.LIFT || kind === FURNITURE.LETTERS) {
    // `turned` is the heading of somebody who faces the wall: `side` along it, `back` away from it
    const at = (side: number, back: number, k: number): Guest => ({ id: hash(r * 57 + k), x: x + Math.cos(turned) * side - Math.sin(turned) * back, y: -z - Math.sin(turned) * side - Math.cos(turned) * back, up: floor, heading: turned + (hash(r * 71 + k) - 0.5) * (kind === FURNITURE.LIFT ? 0.7 : 0.2), speed: 0, old: hash(r * 13 + k) < 0.4 });
    if (kind === FURNITURE.LETTERS) return r > LETTERS ? [] : [at((hash(r * 23) - 0.5) * 1.6, 0.62, 0)];
    if (r > LIFTS) return [];
    const first = hash(r * 17) < 0.5 ? -0.95 : 0.95;
    return [at(first, 0.95 + 0.3 * hash(r * 19), 0), at(-first * 0.4, 1.5 + 0.3 * hash(r * 29), 1), at(-first * 1.3, 1.05 + 0.4 * hash(r * 37), 2)].slice(0, 1 + Math.floor(hash(r * 31) * 2.7));
  }
  if (kind === FURNITURE.CHAIRS) {
    if (r > CORNER) return [];
    const empty = Math.floor(hash(r * 31) * 4);
    return CHAIRS.flatMap(([u, v, a], k) => (k === empty ? [] : [one(Math.cos(turned) * u - Math.sin(turned) * v, Math.sin(turned) * u + Math.cos(turned) * v, turned - a, k)]));
  }
  if (kind !== FURNITURE.BENCH || r > BENCHES) return [];
  const heading = turned + (hash(r * 23) < 0.5 ? 0 : Math.PI);
  return (hash(r * 41) < 0.45 ? [-0.42, 0.45] : [0.3]).map((o, k) => one(Math.cos(turned) * o, Math.sin(turned) * o, heading + (hash(r * 71 + k) - 0.5) * 0.4, k));
}

/** Those who wait where no furniture stands. */
const clear = (who: Guest[], s: Float32Array, own: number) => (s[own + 4] < FURNITURE.LIFT ? who : who.filter((g) => {
  for (let i = 0; i < s.length; i += 5) if (s[i + 4] < FURNITURE.LIFT && s[i + 4] !== FURNITURE.CAR && Math.hypot(s[i] - g.x, -s[i + 1] - g.y) < 1.5) return false;
  return true;
}));

/** Residents in the void decks of HDB blocks. Neither the furniture and lifts there nor who uses them are mapped: they are made up. */
export class Residents {
  private known = new Map<string, { turn: number; who: Guest[] }>(); private wait = 0;
  constructor(private city: City) {}

  update(dt: number, time: number) {
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.7;
    const { x, y } = this.city.focus, near: { i: number; s: Float32Array; d: number }[] = [], now: Guest[] = [];
    for (const s of stands.values()) for (let i = 0; i < s.length; i += 5) {
      if (!USED.has(s[i + 4])) continue;
      const d = Math.hypot(s[i] - x, -s[i + 1] - y);
      if (d < REACH) near.push({ i, s, d });
    }
    near.sort((a, b) => a.d - b.d);
    const kept = new Map<string, { turn: number; who: Guest[] }>();
    for (const { i, s, d } of near) {
      const k = `${s[i].toFixed(1)}_${s[i + 1].toFixed(1)}`, seed = hash(s[i] + s[i + 1] * 1.37), turn = Math.floor(time / STAY + seed);
      let p = this.known.get(k);
      if (!p || (p.turn !== turn && d > AWAY)) p = { turn, who: clear(party(s[i], s[i + 1], s[i + 2], s[i + 3], s[i + 4], hash(seed * 91 + turn * 0.37)), s, i) };
      kept.set(k, p);
      // Fewer stay up late. Whoever has company goes home with them
      if (p.who.length && now.length + p.who.length <= MOST && p.who[0].id > this.city.night * 0.55) now.push(...p.who);
    }
    this.known = kept;
    guests.set('residents', now);
  }
  clear() { guests.delete('residents'); this.wait = 0; }
}
