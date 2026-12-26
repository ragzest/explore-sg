import { offset, type LaneSet } from '../city/traffic/lanes';
import { F, type Edge } from '../travel/network';

/** One edge of a journey, in metres from where it is entered. */
export interface Leg { e: Edge; way: 1 | -1; from: number; to: number; lanes?: LaneSet | null }
/** The line that a vehicle follows, in scene metres, with what is known at each point. */
export interface Line {
  points: number[]; /** Metres to the middle of the road, to the right of the line. */ side: number[];
  /** Middle of the road at each point. */ middle: number[];
  levels: number[]; up: number[]; limits: number[]; names: [number, string][];
  /** For each leg, the point where it begins. */ starts: number[];
}
interface Place { x: number; y: number; dx: number; dy: number; off: number }
interface Piece { leg: number; e: Edge; way: 1 | -1; from: number; to: number; lane: number; lanes?: LaneSet | null }

/** A change of direction that is a turn and not a bend, radians. */
export const TURN = 0.45;
/** Roads shorter than this are pieces of a junction, in metres. The traffic uses the same (drive.ts). */
const SHORT = 16;
const long = (e: Edge) => e.d[e.d.length - 1];
export const angle = (ax: number, ay: number, bx: number, by: number) => Math.atan2(bx * ay - by * ax, ax * bx + ay * by);

/** The middle of an edge, `s` metres after it is entered, and the direction of travel over the metres around it. */
export function centre(e: Edge, way: number, s: number, soft = 1.5) {
  const at = (v: number) => {
    const { p, d } = e, k = Math.max(0, Math.min(d[d.length - 1], way > 0 ? v : d[d.length - 1] - v));
    let i = 1;
    while (i < d.length - 1 && d[i] < k) i++;
    const f = (k - d[i - 1]) / (d[i] - d[i - 1] || 1);
    return { x: p[i * 2 - 2] + (p[i * 2] - p[i * 2 - 2]) * f, y: p[i * 2 - 1] + (p[i * 2 + 1] - p[i * 2 - 1]) * f, i, f };
  };
  const q = at(s), a = at(s - soft), b = at(s + soft), l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: q.x, y: q.y, dx: (b.x - a.x) / l, dy: (b.y - a.y) / l, i: q.i, f: q.f };
}

const count = (l: Leg | Piece) => (l.lanes ? (l.way > 0 ? l.lanes.ahead : l.lanes.back).length : 0);
/** Metres left of the middle to keep to. Cars follow the surveyed lanes, as the traffic does. */
function keep(p: Piece, s: number, car: boolean, i: number, f: number) {
  const { e } = p;
  if (car && count(p)) return offset(p.lanes!, p.way, Math.min(p.lane, count(p) - 1), s, long(e)) * p.way;
  const half = e.w[i - 1] + (e.w[i] - e.w[i - 1]) * f, both = (e.flags & (F.FWD | F.BACK)) === (F.FWD | F.BACK);
  if (e.cls > 6) return Math.min(0.5, half * 0.3);
  if (!car) return Math.max(0, half - 1);
  return both ? half * 0.5 : e.cls < 5 && half > 4 ? half * 0.3 : 0;
}
function place(p: Piece, s: number, car: boolean): Place {
  const c = centre(p.e, p.way, s), off = keep(p, s, car, c.i, c.f);
  return { x: c.x - c.dy * off, y: c.y + c.dx * off, dx: c.dx, dy: c.dy, off };
}
const fade = (t: number) => { t = Math.max(0, Math.min(1, t)); return 1 - t * t * (3 - 2 * t); };
const level = (e: Edge) => (e.flags & F.BRIDGE ? Math.max(1, e.level) : Math.max(0, e.level));

/** The next turn of the journey after each leg: how far away its end is, and to which side. */
function wants(legs: Leg[]) {
  const out: { side: number; in: number }[] = Array(legs.length);
  let side = 0, away = Infinity;
  for (let i = legs.length - 1; i >= 0; i--) {
    const next = legs[i + 1], a = centre(legs[i].e, legs[i].way, legs[i].to);
    if (next) {
      const b = centre(next.e, next.way, next.from), t = angle(a.dx, a.dy, b.dx, b.dy);
      if (Math.abs(t) > TURN) { side = Math.sign(t); away = 0; }
      // Slip roads leave on the left as good as always, and those on the right point there
      else if (next.e.flags & F.LINK && !(legs[i].e.flags & F.LINK) && long(next.e) > SHORT) { side = t > 0.12 ? 1 : -1; away = 0; }
    }
    out[i] = { side: away < 300 ? side : 0, in: away };
    away += legs[i].to - legs[i].from;
  }
  return out;
}

/** Splits the legs where the vehicle has to change lane, and gives every piece its lane. */
function pieces(legs: Leg[], car: boolean): Piece[] {
  const ahead = car ? wants(legs) : [], out: Piece[] = [];
  let was: Piece | undefined;
  legs.forEach((l, leg) => {
    const n = car ? count(l) : 0, make = (from: number, to: number, lane: number) => { was = { leg, e: l.e, way: l.way, lanes: l.lanes, from, to, lane }; out.push(was); };
    if (n < 2) { make(l.from, l.to, 0); return; }
    // Go on in the lane that lies nearest, or in the outer one after a turn
    let lane = Math.min(n - 1, 1);
    if (was) {
      const p = place(was, was.to, true), t = centre(l.e, l.way, l.from), turn = angle(p.dx, p.dy, t.dx, t.dy);
      if (Math.abs(turn) > TURN) lane = turn > 0 ? n - 1 : 0;
      else {
        let best = Infinity;
        for (let i = 0; i < n; i++) { const o = offset(l.lanes!, l.way, i, l.from, long(l.e)) * l.way, d = Math.abs((p.x - t.x) * -t.dy + (p.y - t.y) * t.dx - o); if (d < best) { best = d; lane = i; } }
      }
    }
    const w = ahead[leg], reach = l.e.cls < 2 ? 260 : 130, wish = w.side && w.in < reach ? (w.side > 0 ? n - 1 : 0) : w.side && w.in + l.to - l.from < reach ? lane : n > 2 ? 1 : lane;
    // One lane at a time, with room between them
    const gap = 55, span = l.to - l.from;
    let from = l.from;
    // Where to begin: as soon as there is room, or when the turn comes near
    let at = l.from + (w.side && w.in < reach ? Math.max(12, span - (reach - w.in)) : 12);
    while (lane !== wish && at < l.to - 20) { make(from, at, lane); from = at; lane += Math.sign(wish - lane); at += gap; }
    make(from, l.to, lane);
  });
  return out;
}

/**
 * Turns a chain of edges into one smooth line: in the lane, over from lane to lane, and round the corners on an arc like
 * the ones that the traffic takes.
 */
export function lay(legs: Leg[], car: boolean): Line {
  const all = pieces(legs, car), raw: Raw[] = [], jumps: { at: number; x: number; y: number }[] = [], fixed: number[] = [0];
  let far = 0;
  const add = (p: Piece, q: Place, s: number, lift?: number) => {
    const c = centre(p.e, p.way, s);
    raw.push({ ...q, s: far, e: p.e, leg: p.leg, up: lift ?? (p.e.cls > 6 ? p.e.up[c.i - 1] + (p.e.up[c.i] - p.e.up[c.i - 1]) * c.f : -1) });
  };
  // The joints first: where two roads meet head-on the line slides over, elsewhere an arc joins them
  const arcs = new Map<number, { to: number; stop: number; start: number; turn: number }>();
  let begun = 0;
  for (let i = 0; i + 1 < all.length; i++) {
    const p = all[i], end = place(p, p.to, car);
    let j = i + 1, turn = 0;
    // Look past the short pieces of a junction, as long as the way stays close to one arc
    for (let k = i + 1, over = 0; k < all.length && k < i + 6; k++) {
      const o = all[k], q = centre(o.e, o.way, o.from), t = angle(end.dx, end.dy, q.dx, q.dy), size = o.to - o.from;
      // On a path there is no junction to swing across, only its own corners
      if (k > i + 1 && over > (car ? 42 : p.e.cls > 6 || o.e.cls > 6 ? 3 : 20)) break;
      if (Math.abs(t) > TURN && Math.abs(t) < 2.5 && (k === i + 1 || direct(all, i, k, end, q))) { j = k; turn = t; if (size >= SHORT) break; }
      if (size >= SHORT) break;
      over += size;
    }
    const n = all[j];
    if (!turn) { begun = 0; continue; }
    const q = place(n, n.from, car), cross = end.dx * q.dy - end.dy * q.dx, path = p.e.cls > 6 || n.e.cls > 6;
    // The two lanes cross at one spot. Turn on an arc round it, tighter to the left
    const t = ((q.x - end.x) * q.dy - (q.y - end.y) * q.dx) / cross, u = ((q.x - end.x) * end.dy - (q.y - end.y) * end.dx) / cross;
    const arc = (car ? (turn > 0 ? 9 : 7) : path ? 2 : 4) * (Math.abs(turn) > 2 ? 1.2 : 1), room = p.to - Math.max(p.from, begun), next = n.to - n.from;
    const before = Math.max(0.5, Math.min(arc - t, room * 0.6, 24)), after = Math.max(0.5, Math.min(arc + u, next * 0.6, 24));
    arcs.set(i, { to: j, stop: p.to - before, start: n.from + after, turn });
    begun = n.from + after;
    i = j - 1;
  }
  let from = all[0]?.from ?? 0;
  for (let i = 0; i < all.length; i++) {
    const p = all[i], arc = arcs.get(i), stop = Math.max(from, arc?.stop ?? p.to), n = Math.max(1, Math.ceil((stop - from) / 4)), begin = far;
    for (let k = 0; k <= n; k++) { const s = from + ((stop - from) * k) / n; far = begin + s - from; add(p, place(p, s, car), s); }
    if (!arc) {
      const next = all[i + 1];
      from = next?.from ?? 0;
      // Where the lanes of two pieces do not meet, the line slides over
      if (next) { const a = place(p, p.to, car), b = place(next, next.from, car); jumps.push({ at: far, x: b.x - a.x, y: b.y - a.y }); }
      continue;
    }
    const o = all[arc.to], a = place(p, stop, car), b = place(o, arc.start, car), wide = Math.hypot(b.x - a.x, b.y - a.y), k = wide * (0.36 + 0.1 * Math.min(1.6, Math.abs(arc.turn))), m = Math.max(3, Math.min(14, Math.round(wide / 1.8))), height = raw[raw.length - 1].up;
    fixed.push(far);
    for (let h = 1; h < m; h++) {
      const t = h / m, v = 1 - t, c0 = v * v * v, c1 = 3 * v * v * t, c2 = 3 * v * t * t, c3 = t * t * t, near = t < 0.5;
      const x = c0 * a.x + c1 * (a.x + a.dx * k) + c2 * (b.x - b.dx * k) + c3 * b.x, y = c0 * a.y + c1 * (a.y + a.dy * k) + c2 * (b.y - b.dy * k) + c3 * b.y;
      const dx = v * a.dx + t * b.dx, dy = v * a.dy + t * b.dy, l = Math.hypot(dx, dy) || 1, last = raw[raw.length - 1];
      far += Math.hypot(x - last.x, y - last.y);
      add(near ? p : o, { x, y, dx: dx / l, dy: dy / l, off: a.off * v + b.off * t }, near ? stop : arc.start, near ? height : undefined);
    }
    far += Math.hypot(b.x - raw[raw.length - 1].x, b.y - raw[raw.length - 1].y);
    fixed.push(far);
    from = arc.start; i = arc.to - 1;
  }
  fixed.push(far);
  slide(raw, jumps, fixed);
  if (car) calm(raw, fixed);
  return finish(raw, legs.length);
}
interface Raw extends Place { s: number; e: Edge; leg: number; up: number }

/** Spreads every sideways jump over the metres before and after it, about as long as a change of lane takes, but not into a turn. */
function slide(raw: Raw[], jumps: { at: number; x: number; y: number }[], fixed: number[]) {
  let first = 0, f = 0, k = 0;
  for (const j of jumps) {
    const size = Math.hypot(j.x, j.y);
    while (k < raw.length && raw[k].s < j.at - 1e-6) k++;
    if (size < 0.02) continue;
    while (f + 1 < fixed.length && fixed[f + 1] <= j.at - 1e-6) f++;
    const reach = Math.max(8, Math.min(34, size * 9)), back = Math.min(reach, j.at - fixed[f]), on = Math.min(reach, Math.max(0, (fixed[f + 1] ?? j.at) - j.at)), both = back + on || 1;
    while (first < raw.length && raw[first].s < j.at - 40) first++;
    // The points that end the piece before the jump share its place with those that begin the next
    let begun = false;
    for (let i = first; i < raw.length && raw[i].s <= j.at + on; i++) {
      const q = raw[i];
      if (!begun && q.s >= j.at - 1e-6 && i && raw[i - 1].s >= j.at - 1e-6) begun = true;
      const after = q.s > j.at + 1e-6 || begun, t = after ? (q.s - j.at) / (on || 1) : (j.at - q.s) / (back || 1);
      if (t >= 1) continue;
      const w = after ? -(on / both) * fade(t) : (back / both) * fade(t), x = j.x * w, y = j.y * w;
      q.x += x; q.y += y; q.off += x * -q.dy + y * q.dx;
    }
  }
}

/**
 * The surveyed lanes jump where lines on the road begin or end, by a whole lane within a few metres. There the line takes the
 * usual place of the lane around, and moves over slowly. Everywhere else it keeps to the survey.
 */
function calm(raw: Raw[], fixed: number[]) {
  for (let a = 0, f = 0; a < raw.length; f++) {
    let b = a;
    const stop = fixed[f + 1] ?? Infinity;
    while (b < raw.length && raw[b].s <= stop + 1e-6) b++;
    b = Math.max(b, a + 1);
    const part = raw.slice(a, b), n = part.length, steep = part.map((q, i) => { const o = part[i + 1]; return o && o.s - q.s > 0.5 ? Math.abs(o.off - q.off) / (o.s - q.s) : 0; });
    a = b;
    if (n < 4 || !steep.some((v) => v > 0.14)) continue;
    const around = (list: number[], reach: number, i: number, of: (v: number[]) => number) => { const r = Math.min(reach, part[i].s - part[0].s, part[n - 1].s - part[i].s), v: number[] = []; for (let j = i; j >= 0 && part[i].s - part[j].s <= r; j--) v.push(list[j]); for (let j = i + 1; j < n && part[j].s - part[i].s <= r; j++) v.push(list[j]); return of(v); };
    const mean = (v: number[]) => v.reduce((t, x) => t + x, 0) / v.length, middle = (v: number[]) => v.sort((x, y) => x - y)[v.length >> 1];
    const usual = part.map((_, i) => around(part.map((q) => q.off), 26, i, middle)), soft = usual.map((_, i) => around(usual, 14, i, mean)), even = soft.map((_, i) => around(soft, 12, i, mean));
    const share = new Float64Array(n);
    steep.forEach((v, i) => { if (v > 0.14) for (let j = 0; j < n; j++) { const d = Math.abs(part[j].s - part[i].s); if (d < 45) share[j] = Math.max(share[j], fade((d - 20) / 25)); } });
    part.forEach((q, i) => { const d = (even[i] - q.off) * share[i]; q.x -= q.dy * d; q.y += q.dx * d; q.off += d; });
  }
}

function finish(raw: Raw[], legs: number): Line {
  const line: Line = { points: [], side: [], middle: [], levels: [], up: [], limits: [], names: [], starts: Array(legs).fill(-1) }, P = line.points;
  let name: string | null = null;
  for (const q of raw) {
    const n = P.length;
    if (n) {
      const dx = q.x - P[n - 2], dy = q.y - P[n - 1], l = Math.hypot(dx, dy);
      // Too close, or a step back where two pieces overlap
      if (l < 0.4 || (l < 8 && dx * q.dx + dy * q.dy < l * 0.55)) continue;
    }
    if (line.starts[q.leg] < 0) line.starts[q.leg] = n / 2;
    const called = q.e.name || (q.e.flags & F.LINK ? 'Slip road' : '');
    if (called !== name) { name = called; line.names.push([n / 2, name]); }
    P.push(q.x, q.y); line.side.push(q.off); line.levels.push(level(q.e)); line.limits.push(q.e.limit / 3.6); line.up.push(q.up);
    line.middle.push(q.x + q.dy * q.off, q.y - q.dx * q.off);
  }
  for (let i = legs - 1; i >= 0; i--) if (line.starts[i] < 0) line.starts[i] = line.starts[i + 1] ?? P.length / 2 - 1;
  return line;
}
/** Do the pieces between two roads keep close to the corner of an arc? Round a traffic island they do not. */
function direct(all: Piece[], i: number, k: number, a: Place, b: { x: number; y: number; dx: number; dy: number }) {
  for (let j = i + 1; j < k; j++) for (const f of [0.5, 1]) {
    const o = all[j], c = centre(o.e, o.way, o.from + (o.to - o.from) * f), far = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // Metres outside the straight line between both ends
    if (Math.abs((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / far > 9 || Math.hypot(c.x - a.x, c.y - a.y) > 50) return false;
  }
  return true;
}
