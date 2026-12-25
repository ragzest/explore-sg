export type P3 = [number, number, number];
export interface Loop { /** x east, y north, z metres above sea level */ at(d: number, out: P3): P3; length: number; sides: P3[][] }

/** How far a cable hangs below the straight line between its supports, in the middle of a span. */
export const sag = (span: number) => Math.min(16, span * 0.03);

/**
 * Turns the supports of a line into an endless loop: out along one cable, round the end wheel, back along the other.
 * `half` is half the distance between the two cables.
 */
export function loop(supports: P3[], half: number, step = 12): Loop {
  const mid: P3[] = [];
  supports.forEach((a, i) => {
    const b = supports[i + 1];
    if (!b) { mid.push(a); return; }
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(span / step));
    for (let k = 0; k < n; k++) { const t = k / n; mid.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 4 * sag(span) * t * (1 - t)]); }
  });
  const side = (s: number) => mid.map((p, i): P3 => {
    const a = mid[Math.max(0, i - 1)], b = mid[Math.min(mid.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] + ((b[1] - a[1]) / l) * half * s, p[1] - ((b[0] - a[0]) / l) * half * s, p[2]];
  });
  const [right, left] = [side(1), side(-1)];
  /** Half a turn round the wheel at an end, from one cable to the other. */
  const turn = (c: P3, from: P3): P3[] => [1, 2, 3].map((k) => {
    const a = (k * Math.PI) / 4, x = from[0] - c[0], y = from[1] - c[1];
    return [c[0] + x * Math.cos(a) - y * Math.sin(a), c[1] + x * Math.sin(a) + y * Math.cos(a), c[2]];
  });
  const ring = [...right, ...turn(mid[mid.length - 1], right[right.length - 1]), ...[...left].reverse(), ...turn(mid[0], left[0])];
  const far = [0];
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; far.push(far[i] + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])); });
  const length = far[ring.length];
  return {
    length, sides: [right, left],
    at(d, out) {
      d = ((d % length) + length) % length;
      let lo = 0, hi = ring.length;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (far[m] <= d) lo = m; else hi = m; }
      const p = ring[lo], q = ring[(lo + 1) % ring.length], t = (d - far[lo]) / (far[lo + 1] - far[lo] || 1);
      for (let k = 0; k < 3; k++) out[k] = p[k] + (q[k] - p[k]) * t;
      return out;
    },
  };
}
