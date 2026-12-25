import type { City } from '../types';
import { guests, type Guest } from './guests';

/** How far away people look at shops, metres, and how many at most. */
const REACH = 90, MOST = 24;
/** Seconds until somebody else may stand there, the share of the time somebody does, and how far off that has to be not to be seen happening. */
const STAY = 150, TAKEN = 0.6, AWAY = 40;
const APART = 0.66;
const hash = (n: number) => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };
interface Place { n: number; x: number; y: number; heading: number; /** Which side a second person can stand on: 1 left, -1 right, 0 none. */ two: number; turn: number; who: Guest[] }

/** People who stand in front of a shop and look at what it has. Where they can stand comes from pipeline/shoppers.py, who does is made up. */
export class Shoppers {
  private places: Place[] = []; private asked = false; private wait = 0;
  constructor(private city: City) {}

  update(dt: number, time: number) {
    if (!this.asked) { this.asked = true; void this.load().catch((e) => console.warn('No shoppers', e)); }
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.7;
    const { city } = this, { x, y } = city.focus, near: { p: Place; d: number }[] = [], now: Guest[] = [];
    for (const p of this.places) if (Math.abs(p.x - x) < REACH && Math.abs(p.y - y) < REACH) near.push({ p, d: Math.hypot(p.x - x, p.y - y) });
    near.sort((a, b) => a.d - b.d);
    for (const { p, d } of near) {
      if (now.length >= MOST) break;
      const turn = Math.floor(time / STAY + hash(p.n));
      if (p.turn < 0 || (p.turn !== turn && d > AWAY)) { p.turn = turn; p.who = this.visit(p); }
      for (const g of p.who) if (g.id > city.night * 0.5) { g.up = city.ground(g.x, g.y) + 0.02; now.push(g); }
    }
    guests.set('shoppers', now);
  }
  clear() { guests.delete('shoppers'); this.wait = 0; }

  private async load() {
    const s = await this.city.load('shops.bin');
    this.places = Array.from(s.dir, (v, n) => ({ n, x: s.xy[n * 2], y: s.xy[n * 2 + 1], heading: (v / 256) * Math.PI * 2, two: s.two[n], turn: -1, who: [] }));
  }
  private visit(p: Place): Guest[] {
    const r = hash(p.n + p.turn * 0.37), id = hash(r * 91);
    if (r > TAKEN) return [];
    const one = { id, x: p.x, y: p.y, up: 0, heading: p.heading + (id - 0.5) * 0.7, speed: 0 };
    if (!p.two || r > TAKEN * 0.35) return [one];
    // Side by side, turned a little to each other. Seen from someone who faces the shop, x grows to the right of the way they look
    const k = -p.two * APART, other = hash(r * 57);
    one.heading = p.heading + p.two * -0.25;
    return [one, { id: other, x: p.x + Math.cos(p.heading) * k, y: p.y - Math.sin(p.heading) * k, up: 0, heading: p.heading + p.two * 0.25, speed: 0 }];
  }
}
