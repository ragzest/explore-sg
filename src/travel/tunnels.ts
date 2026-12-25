import { loadContainer } from '../data/container';
import type { Sections } from '../data/schema';
import type { Context } from './types';

/** Metres from the road to the roof, as in pipeline/city/tunnels.py. */
export const HIGH = 5.4;
/** An open ramp, a tunnel under the ground, or a hall inside a building. */
export const RAMP = 0, TUNNEL = 1, HALL = 2;
export interface Below { /** Metres below the street. */ down: number; cover: number; /** Metres from the middle of this road to its wall. */ half: number }
export interface Stretch { from: number; n: number; half: number; cover: number }
const CELL = 60;

/** Roads that leave the street: ramps, tunnels and halls. Scene metres, x east and y north. */
export class Tunnels {
  readonly x: Float32Array; readonly y: Float32Array; readonly down: Float32Array;
  readonly list: Stretch[] = [];
  private of: Uint16Array;
  private grid = new Map<number, number[]>();

  constructor(readonly s: Sections) {
    const n = s.l_down.length;
    this.x = new Float32Array(n); this.y = new Float32Array(n); this.of = new Uint16Array(n);
    for (let i = 0; i < n; i++) { this.x[i] = s.l_xy[i * 2] / 10; this.y[i] = s.l_xy[i * 2 + 1] / 10; }
    this.down = Float32Array.from(s.l_down, (v) => v / 50);
    for (let i = 0, from = 0; i < s.l_n.length; from += s.l_n[i++]) {
      this.list.push({ from, n: s.l_n[i], half: s.l_half[i] / 10, cover: s.l_cover[i] });
      for (let k = from; k < from + s.l_n[i] - 1; k++) {
        const key = this.key(Math.floor(this.x[k] / CELL), Math.floor(this.y[k] / CELL)), cell = this.grid.get(key);
        this.of[k] = i;
        if (cell) cell.push(k); else this.grid.set(key, [k]);
      }
    }
  }
  private key(i: number, j: number) { return (i + 1024) * 4096 + j + 1024; }

  /**
   * The stretch whose middle passes within `reach` metres of a point, or null. Give the direction of travel to leave out
   * roads that cross. Without `reach`, any stretch whose walls the point is between.
   */
  find(x: number, y: number, dx = 0, dy = 0, reach?: number): Below | null {
    const far = reach ?? 12, i0 = Math.floor((x - far - 6) / CELL), i1 = Math.floor((x + far + 6) / CELL), j0 = Math.floor((y - far - 6) / CELL), j1 = Math.floor((y + far + 6) / CELL), l = Math.hypot(dx, dy);
    let best: Below | null = null, score = Infinity;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of this.grid.get(this.key(i, j)) ?? []) {
      const ax = this.x[k], ay = this.y[k], ex = this.x[k + 1] - ax, ey = this.y[k + 1] - ay, e2 = ex * ex + ey * ey;
      if (!e2 || (l && Math.abs(dx * ex + dy * ey) < 0.8 * l * Math.sqrt(e2))) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / e2)), d = Math.hypot(ax + ex * t - x, ay + ey * t - y), o = this.list[this.of[k]];
      if (d >= score || d > (reach ?? o.half)) continue;
      score = d; best = { down: this.down[k] + (this.down[k + 1] - this.down[k]) * t, cover: o.cover, half: o.half };
    }
    return best;
  }
}

const maps = new WeakMap<object, { ready: Promise<Tunnels>; now?: Tunnels }>();
function entry(ctx: Pick<Context, 'index' | 'url'>) {
  let e = maps.get(ctx.index);
  if (!e) {
    const made: { ready: Promise<Tunnels>; now?: Tunnels } = (e = { ready: loadContainer(ctx.url(`../${__CITY__}/tunnels/roads.bin`)).then((s) => (made.now = new Tunnels(s))) });
    made.ready.catch(() => maps.delete(ctx.index));
    maps.set(ctx.index, made);
  }
  return e;
}
/** Loaded once, whoever asks first. */
export const tunnels = (ctx: Pick<Context, 'index' | 'url'>) => entry(ctx).ready;
