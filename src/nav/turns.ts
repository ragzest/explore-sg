import { F, type Edge } from '../travel/network';
import { TURN, angle, centre, type Leg } from './line';

export type Kind = 'start' | 'left' | 'right' | 'slight-left' | 'slight-right' | 'keep-left' | 'keep-right' | 'back' | 'exit' | 'merge' | 'roundabout' | 'on' | 'arrive';
/** One thing to do on the way. */
export interface Turn { /** Metres along the route. */ at: number; /** Estimated seconds from the start. */ time?: number; kind: Kind; /** The road that comes after it, or the place at the end. */ road: string; /** At a roundabout: which way out, counted from 1. */ exit?: number; /** At the end: the side that the place is on. */ side?: 'left' | 'right'; /** How far it goes round, radians, positive to the right. */ by?: number }

const long = (e: Edge) => e.d[e.d.length - 1];
const end = (l: Leg) => (l.way > 0 ? l.e.b : l.e.a);
const open = (e: Edge, node: number, bit: number) => !!(e.flags & bit) && (e.cls > 6 ? bit === F.BIKE : !!(e.flags & (e.a === node ? F.FWD : F.BACK)));
/** The roads one could take at the end of a leg, without going back. */
const ways = (at: Map<number, Edge[]>, l: Leg, bit: number) => (at.get(end(l)) ?? []).filter((e) => e !== l.e && open(e, end(l), bit));

/**
 * Is this edge part of a roundabout? Traffic keeps left and goes round clockwise, so taking the way furthest to the right each
 * time leads back to where it began, after one full turn. Gives the edges of the ring in order.
 */
export function ring(at: Map<number, Edge[]>, e: Edge): Edge[] | null {
  if (e.cls > 5 || (e.flags & (F.FWD | F.BACK)) === (F.FWD | F.BACK) || long(e) > 90) return null;
  const list = [e];
  let now = e, way: 1 | -1 = e.flags & F.FWD ? 1 : -1, metres = long(e), turned = 0;
  const home = way > 0 ? e.a : e.b;
  const bendIn = (o: Edge, w: number) => { const n = long(o); let t = 0; for (let s = 4; s < n; s += 4) { const p = centre(o, w, s - 4), q = centre(o, w, s); t += angle(p.dx, p.dy, q.dx, q.dy); } const p = centre(o, w, Math.max(0, Math.floor((n - 0.01) / 4) * 4)), q = centre(o, w, n); return t + angle(p.dx, p.dy, q.dx, q.dy); };
  turned += bendIn(e, way);
  for (let k = 0; k < 40; k++) {
    const node = way > 0 ? now.b : now.a, out = centre(now, way, long(now));
    if (node === home) return turned > 4.5 && turned < 8.2 && metres > 25 ? list : null;
    let best: Edge | null = null, most = -Infinity;
    for (const o of at.get(node) ?? []) {
      if (o === now || !open(o, node, F.CAR) || o.cls > 5 || (o.flags & (F.FWD | F.BACK)) === (F.FWD | F.BACK)) continue;
      const q = centre(o, o.a === node ? 1 : -1, 0), t = angle(out.dx, out.dy, q.dx, q.dy);
      if (t < 1.3 && t > most) { most = t; best = o; }
    }
    if (!best || list.includes(best)) return null;
    way = best.a === node ? 1 : -1; now = best; turned += most + bendIn(best, way); metres += long(best);
    if (metres > 330) return null;
    list.push(best);
  }
  return null;
}

/** What to do on the way, from the edges of a journey. `along` gives metres along the route where a leg begins. */
export function turns(legs: Leg[], at: Map<number, Edge[]>, bit: number, along: (leg: number) => number, length: number): Turn[] {
  /** Drivers go by the road, not by the name of the bridge that it runs over. */
  const plain = (e: Edge) => (/(flyover|viaduct|underpass|interchange|bridge)$/i.test(e.name) ? '' : e.name);
  const called = (i: number) => plain(legs[i].e) || (legs[i].e.cls > 6 ? (legs[i].e.flags & F.CYCLE ? 'the cycling path' : 'the shared path') : '');
  /** The next road with a name, if it comes soon. */
  const named = (i: number, reach = 900) => { for (let m = 0; i < legs.length && m < reach; m += legs[i].to - legs[i].from, i++) if (plain(legs[i].e)) return plain(legs[i].e); return ''; };
  const out: Turn[] = [{ at: 0, kind: 'start', road: called(0) || named(0) }], add = (leg: number, kind: Kind, road: string, more: Partial<Turn> = {}) => { out.push({ at: along(leg), kind, road, ...more }); };
  /** What a leg leads to. A slip road leads to the road at its end, whatever its own name says. */
  const leads = (i: number) => { if (!(legs[i].e.flags & F.LINK)) return called(i) || named(i); for (let j = i, m = 0; j < legs.length && m < 2500; m += legs[j].to - legs[j].from, j++) if (plain(legs[j].e) && !(legs[j].e.flags & F.LINK)) return plain(legs[j].e); return called(i); };
  let road = out[0].road;
  for (let i = 0; i + 1 < legs.length; i++) {
    const l = legs[i], next = legs[i + 1], p = centre(l.e, l.way, l.to), others = ways(at, l, bit).filter((e) => e !== next.e && (e.cls <= Math.max(6, l.e.cls) || bit === F.BIKE));
    // Into a roundabout: one instruction for going in and out
    const round = bit === F.CAR || l.e.cls <= 5 ? ring(at, next.e) : null;
    if (round && !round.includes(l.e)) {
      let j = i + 1, exit = 0;
      while (j < legs.length && round.includes(legs[j].e)) { if (ways(at, legs[j], bit).some((e) => !round.includes(e) && e.cls <= 6)) exit++; j++; }
      if (j < legs.length) { const to = called(j) || named(j); add(i + 1, 'roundabout', to, { exit }); road = to; i = j - 1; continue; }
      break;
    }
    // The short pieces inside a junction belong to one turn
    let j = i + 1, t = 0;
    for (let m = 0; j < legs.length; j++) {
      const q = centre(legs[j].e, legs[j].way, legs[j].from);
      t = angle(p.dx, p.dy, q.dx, q.dy);
      const size = legs[j].to - legs[j].from;
      if (size >= 16 || (m += size) > 40 || j === legs.length - 1) break;
      const after = centre(legs[j + 1].e, legs[j + 1].way, legs[j + 1].from), more = angle(p.dx, p.dy, after.dx, after.dy);
      if (Math.abs(more) <= Math.abs(t) + 0.05) break;
    }
    const now = legs[j], to = called(j), size = Math.abs(t), link = !!(now.e.flags & F.LINK), was = !!(l.e.flags & F.LINK);
    const onto = leads(j), choice = others.length > 0 || j > i + 1;
    if (link && !was && l.e.cls <= 3 && size < 0.95) add(j, 'exit', onto);
    else if (size > 2.6) add(j, 'back', onto, { by: t });
    else if (size > TURN && (choice || size > 0.9)) add(j, `${size < 0.8 ? 'slight-' : ''}${t > 0 ? 'right' : 'left'}` as Kind, onto, { by: t });
    else if (others.length) {
      // Roads that part at a narrow angle: which side to keep to
      const q = centre(now.e, now.way, now.from + 12), sides = others.filter((e) => e.cls <= 5 || l.e.cls > 5).map((e) => { const c = centre(e, e.a === end(l) ? 1 : -1, Math.min(12, long(e))); return angle(p.dx, p.dy, c.dx, c.dy); }).filter((a) => Math.abs(a) < TURN), mine = angle(p.dx, p.dy, q.dx, q.dy);
      if (sides.length && bit === F.CAR) {
        const kind = sides.every((a) => mine < a) ? 'keep-left' : 'keep-right';
        if (link && !was) add(j, 'exit', onto);
        else if (was && link) add(j, kind, onto);
        else if (plain(now.e) && plain(l.e) !== plain(now.e) && onto !== road) add(j, kind, onto);
      } else if (to && to !== road && plain(now.e)) add(j, 'on', to);
    } else if (was && !link && plain(now.e) && bit === F.CAR) add(j, 'merge', onto);
    else if (plain(now.e) && plain(now.e) !== road) add(j, 'on', onto);
    if (out[out.length - 1].at === along(j)) road = onto; else if (plain(now.e)) road = plain(now.e);
    i = j - 1;
  }
  out.push({ at: length, kind: 'arrive', road: '' });
  return tidy(out, bit === F.BIKE);
}

/** Leaves out what nobody needs to hear: the same thing twice, and the small bends in which paths cross a road. */
function tidy(all: Turn[], path: boolean): Turn[] {
  const out: Turn[] = [], near = path ? 32 : 20;
  for (const t of all) {
    const last = out[out.length - 1];
    t.at = Math.max(t.at, last?.at ?? 0);
    if (last?.by !== undefined && t.by !== undefined && t.at - last.at < near) {
      // Two bends right after each other are one turn, or none
      const sum = last.by + t.by, by = sum - Math.round(sum / (2 * Math.PI)) * 2 * Math.PI, before = out[out.length - 2]?.road;
      out.pop();
      if (Math.abs(by) > (path && before === t.road ? 0.8 : TURN)) out.push({ at: last.at, road: t.road, by, kind: Math.abs(by) > 2.6 && !path ? 'back' : (`${Math.abs(by) < 0.8 ? 'slight-' : ''}${by > 0 ? 'right' : 'left'}` as Kind) });
      else if (before !== t.road) out.push({ at: last.at, road: t.road, kind: 'on' });
      continue;
    }
    if (path && t.by !== undefined && Math.abs(t.by) < 0.8 && last?.road === t.road) continue;
    if ((t.kind === 'on' || t.kind === 'merge') && last?.road === t.road) continue;
    // "Continue" right before a real turn
    if (last?.kind === 'on' && t.at - last.at < 60) out.pop();
    out.push(t);
  }
  return out;
}

const ORDINAL = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
/** The instruction in words. */
export function words(t: Turn): string {
  const onto = t.road ? ` onto ${t.road}` : '';
  switch (t.kind) {
    case 'start': return t.road ? `Set off along ${t.road}` : 'Set off';
    case 'left': case 'right': return `Turn ${t.kind}${onto}`;
    case 'slight-left': case 'slight-right': return `Bear ${t.kind.slice(7)}${onto}`;
    case 'keep-left': case 'keep-right': return `Keep ${t.kind.slice(5)}${t.road ? ` for ${t.road}` : ''}`;
    case 'back': return `Turn round${onto}`;
    case 'exit': return `Take the slip road${t.road ? ` to ${t.road}` : ''}`;
    case 'merge': return `Join ${t.road}`;
    case 'roundabout': return `At the roundabout, take the ${ORDINAL[t.exit ?? 1] ?? `${t.exit}th`} exit${onto}`;
    case 'on': return `Continue on ${t.road}`;
    case 'arrive': return t.road ? `Arrive at ${t.road}${t.side ? `, on your ${t.side}` : ''}` : 'Arrive';
  }
}
