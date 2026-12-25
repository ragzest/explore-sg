import type { City } from '../types';
import { guests, type Guest } from './guests';

/** How far away somebody may sit, metres, and the share of places that are taken by day. */
const REACH = 130, TAKEN = 0.42;
const BENCH = 0, TILE = 1500, UNIT = 1 / 40;
/** Two people, seen from the middle of the bench. */
const PLACES = [-0.45, 0.45];
const hash = (x: number, y: number) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
interface Bench { x: number; y: number; heading: number }

/** Lets people rest on the benches of the furniture part. Where a bench stands is mapped, who sits there is made up. */
export class Benches {
  private tiles = new Map<string, Bench[]>(); private seated = new Map<Bench, Guest[]>(); private wait = 0;

  constructor(private city: City) {}

  update(dt: number) {
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.7;
    const { city } = this, { x, y } = city.focus, now: Guest[] = [];
    for (let i = Math.floor((x - REACH) / TILE); i <= Math.floor((x + REACH) / TILE); i++) for (let j = Math.floor((y - REACH) / TILE); j <= Math.floor((y + REACH) / TILE); j++) {
      const k = `${i}_${j}`, list = this.tiles.get(k);
      if (!list) { this.tiles.set(k, []); void this.load(k, i, j); continue; }
      for (const b of list) if (Math.abs(b.x - x) < REACH && Math.abs(b.y - y) < REACH) now.push(...this.sit(b));
    }
    guests.set('benches', now);
  }
  clear() { guests.delete('benches'); this.wait = 0; }

  private async load(k: string, i: number, j: number) {
    try {
      const s = await this.city.load(`../furniture/${k}.bin`), list: Bench[] = [];
      for (let n = 0; n < s.p_kind.length; n++) if (s.p_kind[n] === BENCH) list.push({ x: s.p_xy[n * 2] * UNIT + (i + 0.5) * TILE, y: s.p_xy[n * 2 + 1] * UNIT + (j + 0.5) * TILE, heading: (s.p_dir[n] / 256) * Math.PI * 2 });
      this.tiles.set(k, list);
    } catch { /* most tiles in the sea and the forest have no furniture */ }
  }
  private sit(b: Bench) {
    let all = this.seated.get(b);
    if (!all) {
      const h = hash(b.x, b.y);
      this.seated.set(b, (all = PLACES.flatMap((o, n) => {
        const id = (h * (n * 37 + 11)) % 1;
        if (id > TAKEN) return [];
        return [{ id: id / TAKEN, x: b.x + Math.cos(b.heading) * o, y: b.y - Math.sin(b.heading) * o, up: 0, heading: b.heading + (id - TAKEN / 2) * 0.6, speed: 0, pose: 'sit' as const }];
      })));
    }
    const kept = all.filter((g) => g.id > this.city.night * 0.6);
    for (const g of kept) g.up = this.city.ground(g.x, g.y);
    return kept;
  }
}
