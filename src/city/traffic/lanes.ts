import type { Sections } from '../../data/schema';

export interface LaneSet { /** Metres left of the centre line, for lanes that run with it and against it. The leftmost lane of the traffic comes first. These are the usual values: see `offset`. */ ahead: number[]; back: number[]; /** Tenths of metres, 128 being the centre line: one row per lane with a value at `k` even steps along the edge. */ all: ArrayLike<number>; k: number; stops: { at: number; way: number; group: number; phase: number }[] }

/** Unpacks a lanes file: a lane set per edge of the nav tile with the same name. */
export function readLanes(s: Sections): LaneSet[] {
  const out: LaneSet[] = [];
  let c = 0;
  for (let i = 0; i < s.k.length; i++) {
    const k = s.k[i], n = s.n[i * 2], m = s.n[i * 2 + 1], all = s.off.subarray(c, (c += (n + m) * k)), usual = (l: number) => (Array.from(all.subarray(l * k, l * k + k)).sort((a, b) => a - b)[k >> 1] - 128) / 10;
    out.push({ ahead: Array.from({ length: n }, (_, l) => usual(l)), back: Array.from({ length: m }, (_, l) => usual(n + l)), all, k, stops: [] });
  }
  for (let i = 0; i < s.stop_e.length; i++) out[s.stop_e[i]].stops.push({ at: s.stop_at[i] / 10, way: s.stop_way[i] ? 1 : -1, group: s.stop_group[i], phase: s.stop_phase[i] });
  return out;
}

/** Metres left of the centre line of a lane, `s` metres after its traffic enters an edge that is `long` metres long. */
export function offset(set: LaneSet, way: number, lane: number, s: number, long: number) {
  const { k, all } = set, row = (way > 0 ? lane : set.ahead.length + lane) * k, t = Math.max(0, Math.min(1, (way > 0 ? s : long - s) / long)) * (k - 1), i = Math.min(k - 1, Math.floor(t)), a = all[row + i], b = all[row + Math.min(k - 1, i + 1)];
  return (a + (b - a) * (t - i) - 128) / 10;
}
