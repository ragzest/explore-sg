import type { Sections } from '../data/schema';
import type { Builder, Uv } from './build';
import type { Spot } from './types';

/** A short straight piece of a path, from the sections that pipeline/city/spans.py writes. */
export interface Span { x: number; y: number; half: number; dir: readonly [number, number]; za: number; zb: number; ja: number; jb: number }
export function spanOf(s: Spot, t: Sections): Span {
  const dx = t.p_dx[s.i] / 40, dy = t.p_dy[s.i] / 40, half = Math.hypot(dx, dy) || 0.01;
  return { x: s.x, y: s.y, half, dir: [dx / half, dy / half], za: (t.p_za?.[s.i] ?? 0) / 10, zb: (t.p_zb?.[s.i] ?? 0) / 10, ja: (t.p_ja[s.i] - 128) / 100, jb: (t.p_jb[s.i] - 128) / 100 };
}

/** A point `off` metres to the left of the line, `t` from 0 at its start to 1 at its end, `up` above it. Corners are mitred. */
export function on(s: Span, t: number, off: number, up: number): [number, number, number] {
  const near = Math.min(s.half, 3), cut = t === 0 ? Math.tan(s.ja) * off : t === 1 ? -Math.tan(s.jb) * off : 0;
  const l = (t * 2 - 1) * s.half + Math.max(-near, Math.min(near, cut)), [dx, dy] = s.dir;
  return [s.x + dx * l - dy * off, s.y + dy * l + dx * off, s.za + (s.zb - s.za) * t + up];
}

/** A beam along the span between two offsets and two heights. Every corner stands above its own ground. */
export function beam(b: Builder, s: Span, o0: number, o1: number, z0: number, z1: number, sides: { top?: boolean; under?: boolean; walls?: boolean } = {}) {
  const { top = true, under = true, walls = true } = sides, [dx, dy] = s.dir;
  const q = (t: number, o: number, z: number) => on(s, t, o, z);
  if (top) b.quad(q(0, o0, z1), q(1, o0, z1), q(1, o1, z1), q(0, o1, z1), [0, 0, 1], undefined, true);
  if (under) b.quad(q(0, o0, z0), q(1, o0, z0), q(1, o1, z0), q(0, o1, z0), [0, 0, -1], undefined, true);
  if (walls) for (const [o, k] of [[o0, -1], [o1, 1]]) b.quad(q(0, o, z0), q(1, o, z0), q(1, o, z1), q(0, o, z1), [-dy * k, dx * k, 0], undefined, true);
}

/** A flat strip along the span with a picture, `long` metres of path for the whole width of the cell. `up` is the side it is seen from. */
export function strip(b: Builder, s: Span, o0: number, o1: number, z: number, uv: Uv, long: number, up: 1 | -1 = 1) {
  const n = Math.max(1, Math.ceil((s.half * 2) / long - 0.05)), r = uv[0] + (uv[2] - uv[0]) * Math.min(1, (s.half * 2) / n / long);
  for (let k = 0; k < n; k++) b.quad(on(s, k / n, o0, z), on(s, (k + 1) / n, o0, z), on(s, (k + 1) / n, o1, z), on(s, k / n, o1, z), [0, 0, up], [uv[0], uv[1], r, uv[3]], true);
}

/** An upright strip along the span at `off`, seen from the side `out` (1 for the left), `long` metres of path for the whole width of the cell. */
export function wall(b: Builder, s: Span, off: number, z0: number, z1: number, out: 1 | -1, uv: Uv, long: number) {
  const n = Math.max(1, Math.ceil((s.half * 2) / long - 0.05)), r = uv[0] + (uv[2] - uv[0]) * Math.min(1, (s.half * 2) / n / long), [dx, dy] = s.dir;
  for (let k = 0; k < n; k++) b.quad(on(s, k / n, off, z0), on(s, (k + 1) / n, off, z0), on(s, (k + 1) / n, off, z1), on(s, k / n, off, z1), [-dy * out, dx * out, 0], [uv[0], uv[1], r, uv[3]], true);
}
