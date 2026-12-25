import { BusNetwork, type BusFile, type BusPath, type BusTrip } from '../data/bus';
import { loadContainer } from '../data/container';
import type { Context, Pose, Route } from './types';

/** Half a bus, from its middle to the front door, which stops level with the pole. */
const DOOR = 4.4;
const HALF = 1.28;

const nets = new WeakMap<object, Promise<BusNetwork>>();
/** Services and stops. Loaded once, on the first trip. */
export function busNetwork(ctx: Pick<Context, 'index' | 'url'>) {
  let p = nets.get(ctx.index);
  if (!p) {
    p = Promise.all([
      fetch(ctx.url('../bus/bus.json')).then((r) => { if (!r.ok) throw new Error(`bus.json: HTTP ${r.status}`); return r.json() as Promise<BusFile>; }),
      loadContainer(ctx.url('../bus/bus.bin')),
    ]).then(([file, s]) => new BusNetwork(file, s));
    p.catch(() => nets.delete(ctx.index));
    nets.set(ctx.index, p);
  }
  return p;
}

/** Bus limits by road width: LTA publishes no limit with the routes, so these are typical values. */
const typical = (w: number) => (w >= 14 ? 60 : w >= 9 ? 50 : w >= 6 ? 40 : 20) / 3.6;

/**
 * Moves the middle of the road into the bus's lane. Singapore drives on the left, and a bus keeps
 * closer to the kerb where it calls at a stop.
 */
export function laneLine({ xy, width, at }: BusPath, step = 4) {
  const total = at[at.length - 1], n = Math.max(2, Math.ceil(total / step) + 1), gap = total / (n - 1);
  const x = new Float64Array(n), y = new Float64Array(n), w = new Float64Array(n), src = new Int32Array(n);
  for (let i = 0, k = 0, d = 0; i < n; i++) {
    const s = Math.min(total, i * gap);
    let len = Math.hypot(xy[k * 2 + 2] - xy[k * 2], xy[k * 2 + 3] - xy[k * 2 + 1]);
    while (k < width.length - 2 && d + len < s) { d += len; k++; len = Math.hypot(xy[k * 2 + 2] - xy[k * 2], xy[k * 2 + 3] - xy[k * 2 + 1]); }
    const f = Math.min(1, (s - d) / (len || 1));
    x[i] = xy[k * 2] + (xy[k * 2 + 2] - xy[k * 2]) * f; y[i] = xy[k * 2 + 1] + (xy[k * 2 + 3] - xy[k * 2 + 1]) * f;
    w[i] = width[k + 1]; src[i] = k;
  }
  const smooth = (a: Float64Array, r: number) => {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) { const m = Math.min(r, i, n - 1 - i); let t = 0; for (let j = i - m; j <= i + m; j++) t += a[j]; out[i] = t / (2 * m + 1); }
    return out;
  };
  const left = w.map((v) => Math.min(v * 0.25, Math.max(0, v / 2 - HALF - 0.3)));
  for (const a of at) {
    const c = Math.round(a / gap);
    for (let j = Math.max(0, c - 6); j <= Math.min(n - 1, c + 4); j++) left[j] = Math.max(left[j], w[j] / 2 - HALF - 0.35);
  }
  const X = smooth(x, 1), Y = smooth(y, 1), L = smooth(left, 4), points = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = X[b] - X[a], dy = Y[b] - Y[a], l = Math.hypot(dx, dy) || 1;
    points[i * 2] = X[i] - (dy / l) * L[i]; points[i * 2 + 1] = Y[i] + (dx / l) * L[i];
  }
  // Stops are measured along the new line
  const along = new Float64Array(n);
  for (let i = 1; i < n; i++) along[i] = along[i - 1] + Math.hypot(points[i * 2] - points[i * 2 - 2], points[i * 2 + 1] - points[i * 2 - 1]);
  return { points, width: w, side: L, src, stops: at.map((a) => along[Math.min(n - 1, Math.round(a / gap))]), length: along[n - 1] };
}

export const tripRouteId = (t: BusTrip) => `bus-${t.id}`;

export function tripRoute(net: BusNetwork, trip: BusTrip): Route {
  const path = net.path(trip.id), line = laneLine(path), names: [number, string][] = [];
  for (let i = 0, k = 0; k < path.names.length && i < line.src.length; i++) while (k < path.names.length && path.names[k][0] <= line.src[i]) names.push([i, path.names[k++][1]]);
  return {
    id: tripRouteId(trip), name: `${trip.no} to ${trip.to}`, note: `From ${trip.from}`, points: line.points, speed: 50 / 3.6,
    limits: Float32Array.from(line.width, typical), limitGuess: true, names, side: line.side, levels: Uint8Array.from(line.src, (k) => path.level[k + 1]),
    stops: trip.stops.map((s, i) => ({ at: Math.max(0.1, Math.min(line.length - 0.1, line.stops[i] - DOOR)), name: net.stops[s].name, code: net.stops[s].code, wait: i && i < trip.stops.length - 1 ? 8 : 10 })),
  };
}

/** The service to board from a place: the nearest stop, and there the longest regular service. */
export function boardNear(net: BusNetwork, at: Pose, reach = 700) {
  const near = net.near(at.x, at.y, reach);
  if (!near.length) return null;
  const same = near.filter((n) => n.gap < near[0].gap + 40 && n.stop < n.trip.stops.length - 3);
  const score = (n: (typeof near)[0]) => n.trip.km * (1 - n.stop / n.trip.stops.length) * (n.trip.kind === 'TRUNK' && /^\d+$/.test(n.trip.no) ? 1 : 0.15) - (n.gap - near[0].gap) * 0.3;
  return (same.length ? same : near).reduce((a, b) => (score(b) > score(a) ? b : a));
}
