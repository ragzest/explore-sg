import type { Sections } from '../../data/schema';

/** One loop of landing, taxiing and taking off, with a position for every second. Written by pipeline/city/flights.py. */
export interface Timetable { x0: ArrayLike<number>; z: ArrayLike<number>; dir: ArrayLike<number>; tilt: ArrayLike<number>; from: number; seconds: number; count: number; start: number; /** a point on the ground beside the runway */ x: number; y: number }
export interface Place { x: number; y: number; /** metres above the runway */ up: number; heading: number; pitch: number; /** grows from 0 at the far ends of the loop, where aircraft come and go */ fade: number }

export function timetables(s: Sections): Timetable[] {
  let from = 0;
  return Array.from(s.f_n, (seconds, i) => {
    let low = from;
    while (s.f_z[low]) low++;
    const t = { x0: s.f_xy, z: s.f_z, dir: s.f_dir, tilt: s.f_pitch, from, seconds, count: s.f_count[i], start: s.f_start[i], x: s.f_xy[low * 2] / 20, y: s.f_xy[low * 2 + 1] / 20 };
    from += seconds;
    return t;
  });
}

const FADE = 5;
/** Where aircraft `i` of a loop is. The curve passes through the seconds of the timetable, so speed never jumps. */
export function place(l: Timetable, time: number, i: number): Place {
  const n = l.seconds, at = (((time + l.start + (i * n) / l.count) % n) + n) % n, k = Math.floor(at), f = at - k, on = (j: number) => l.from + Math.min(n - 1, Math.max(0, j));
  const [a, b, c, d] = [on(k - 1), on(k), on(k + 1), on(k + 2)];
  const curve = (v: ArrayLike<number>, w: number, o: number) => { const [p, q, r, s] = [v[a * w + o], v[b * w + o], v[c * w + o], v[d * w + o]]; return q + 0.5 * f * (r - p + f * (2 * p - 5 * q + 4 * r - s + f * (3 * (q - r) + s - p))); };
  const turn = ((l.dir[c] - l.dir[b] + 98304) % 65536) - 32768;
  return {
    x: curve(l.x0, 2, 0) / 20, y: curve(l.x0, 2, 1) / 20, up: Math.max(0, curve(l.z, 1, 0) / 20), heading: ((l.dir[b] + turn * f) / 65536) * Math.PI * 2,
    pitch: ((l.tilt[b] + (l.tilt[c] - l.tilt[b]) * f) / 10) * (Math.PI / 180), fade: Math.max(0.001, Math.min(1, at / FADE, (n - 1 - at) / FADE)),
  };
}
