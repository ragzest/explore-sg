import type { Context, Route } from './types';

type Tour = Pick<Route, 'id' | 'name' | 'note' | 'loop' | 'names' | 'levels' | 'side' | 'up'> & { points: number[]; /** km/h, empty for bicycles. */ limits: number[] };
let file: Promise<Record<string, Tour[]>> | undefined;

/** Guided trips planned by pipeline/tours.py over the same network that free movement uses. `speed` is in m/s. */
export async function tours(ctx: Context, mode: string, speed: number): Promise<Route[]> {
  file ??= fetch(ctx.url('nav/tours.json')).then((r) => { if (!r.ok) throw new Error(`Routes: ${r.status}`); return r.json(); });
  file.catch(() => { file = undefined; });
  return ((await file)[mode] ?? []).map((t) => route(t, speed));
}

export const route = (t: Tour, speed: number): Route => ({ ...t, speed, limits: t.limits.length ? t.limits.map((v) => v / 3.6) : undefined });
