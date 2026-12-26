import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseContainer } from '../data/container';
import type { Craft, Journey } from '../nav/planner';
import type { Turn } from '../nav/turns';
import { arrival, far, minutes, next, timeAt, words } from '../nav/words';
import { MODES } from '../travel/modes';
import { F, Network, NetworkCourse, nearest, type Edge } from '../travel/network';
import { Travel, type Host } from '../travel/Travel';
import type { TravelMode } from '../travel/types';
import { planner } from './helpers/planner';

const DATA = 'public/data/', json = (p: string) => JSON.parse(readFileSync(DATA + p, 'utf8')), nav = json('nav/index.json');
const read = (p: string) => { const b = gunzipSync(readFileSync(DATA + p)); return parseContainer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const flat = { ground: () => 0, deck: () => 0 };
const net = new Network((p) => p, 1500, flat);
const around = (x: number, y: number) => { const cx = Math.floor(x / 1500), cy = Math.floor(y / 1500); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = `${cx + i}_${cy + j}`; if (nav.tiles.includes(k) && !net.edges.has(`${k}:0`)) net.add(k, cx + i, cy + j, read(`nav/${k}.bin`), nav.names); } };
net.load = (x: number, y: number) => { around(x, y); return Promise.resolve(); };

/** Roads near a point. */
const cells = new Map<string, Set<Edge>>(), filed = new Set<Edge>(), CELL = 100;
let seen = 0;
function beside(x: number, y: number) {
  around(x, y);
  if (seen === net.edges.size) return cells.get(`${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`) ?? [];
  seen = net.edges.size;
  for (const e of net.edges.values()) {
    if (filed.has(e)) continue;
    filed.add(e);
    for (let s = 0, n = e.d[e.d.length - 1]; s <= n; s += 25) { let i = 1; while (i < e.d.length - 1 && e.d[i] < s) i++; const f = (s - e.d[i - 1]) / (e.d[i] - e.d[i - 1] || 1), cx = Math.floor((e.p[i * 2 - 2] + (e.p[i * 2] - e.p[i * 2 - 2]) * f) / CELL), cy = Math.floor((e.p[i * 2 - 1] + (e.p[i * 2 + 1] - e.p[i * 2 - 1]) * f) / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = `${cx + a}_${cy + b}`; let c = cells.get(k); if (!c) cells.set(k, (c = new Set())); c.add(e); } }
  }
  return cells.get(`${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`) ?? [];
}

/** The kinds of journey that the user asked for: name, vehicle, from, to, kilometres at most. */
const JOURNEYS: [string, Craft, [number, number], [number, number, string], number][] = [
  ['HDB estate to a shopping mall', 'car', [1500, 2100], [12500, -520, 'Tampines Mall'], 20],
  ['residential area to Marina Bay', 'car', [1300, -3300], [2830, -8450, 'Marina Bay Sands'], 11],
  ['across the island by expressway', 'car', [-13000, -1000], [17268, -262, 'Changi Airport'], 42],
  ['neighbourhood to an MRT station', 'car', [-5500, 7700], [-216, -6282, 'Orchard'], 25],
  ['bicycle along park connectors', 'bicycle', [700, -1500], [7500, 4600, 'Punggol'], 16],
];
const P = planner(), plans = new Map<string, Promise<Journey | null>>();
const plan = (n: string) => { const [, craft, a, b] = JOURNEYS.find((j) => j[0] === n)!; let p = plans.get(n); if (!p) plans.set(n, (p = P.plan(craft, { x: a[0], y: a[1] }, { x: b[0], y: b[1], name: b[2] }))); return p; };

describe.each(JOURNEYS)('%s', (name, craft, a, b, most) => {
  it('keeps to roads that are open to it, in the direction of the traffic', async () => {
    const j = (await plan(name))!, p = j.route.points, bad: string[] = [];
    expect(j.length / 1000).toBeLessThan(most);
    expect(Math.hypot(p[0] - a[0], p[1] - a[1])).toBeLessThan(200);
    expect(Math.hypot(p[p.length - 2] - b[0], p[p.length - 1] - b[1])).toBeLessThan(200);
    let checked = 0;
    for (let i = 2, s = 0, last = 0; i < p.length - 2; i += 2) {
      const step = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      s += step;
      // A gap would be a jump. Straight roads have few points, so long steps must lie along a road, which is checked below
      if (s - last < 25) continue;
      last = s; checked++;
      const dx = p[i + 2] - p[i - 2], dy = p[i + 3] - p[i - 1], l = Math.hypot(dx, dy) || 1;
      let ok = false, against = false, near = Infinity;
      for (const e of beside(p[i], p[i + 1])) {
        if (!(e.flags & (craft === 'car' ? F.CAR : F.BIKE))) continue;
        const q = nearest(e, p[i], p[i + 1]), c = (q.dx * dx + q.dy * dy) / l;
        near = Math.min(near, q.dist - q.half);
        // On a bend at a junction the line leaves one road and is not yet along the next
        const open = e.cls > 6 || (c > 0.6 && !!(e.flags & F.FWD)) || (c < -0.6 && !!(e.flags & F.BACK));
        // Surveyed lanes reach past the usual width of a big road
        if (open && q.dist < q.half + (craft === 'car' && e.cls < 5 ? 6 : 1.5)) ok = true;
        if (open && q.dist < q.half + 1.5) { against = false; break; }
        if (!open && Math.abs(c) > 0.8 && q.dist < q.half - 0.5) against = true;
      }
      ok &&= !against;
      if (!ok) bad.push(`${Math.round(s)} m at ${p[i].toFixed(0)},${p[i + 1].toFixed(0)}, ${near.toFixed(1)} m off`);
    }
    expect(checked).toBeGreaterThan(100);
    // Turns at junctions cut across for a few metres
    expect(bad.length / checked, bad.slice(0, 12).join('; ')).toBeLessThan(0.03);
  }, 60000);

  it('gives directions in order, to the end', async () => {
    const j = (await plan(name))!, t = j.turns;
    expect(t[0].kind).toBe('start'); expect(t[t.length - 1].kind).toBe('arrive');
    for (let i = 1; i < t.length; i++) { expect(t[i].at).toBeGreaterThanOrEqual(t[i - 1].at); expect(t[i].time).toBeGreaterThanOrEqual(t[i - 1].time!); }
    expect(t[t.length - 1].at).toBeCloseTo(j.length, 0);
    for (const q of t) expect(words(q)).not.toMatch(/undefined|NaN/);
  }, 60000);
});

describe('driving there', () => {
  beforeAll(() => {
    const paint = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => paint }), documentElement: { hasAttribute: () => false } });
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
  });
  afterAll(() => vi.unstubAllGlobals());

  it.each(JOURNEYS)('arrives without a jump: %s', async (name, craft) => {
    const j = (await plan(name))!, { route } = j, p = route.points;
    const mode: TravelMode = { ...MODES.find((m) => m.id === craft)!, sound: undefined, course: () => new NetworkCourse(net, craft === 'car' ? F.CAR : F.BIKE, { oneWay: craft === 'car' }), model: () => ({ root: new THREE.Group(), update() {} }) };
    const host = { ...flat, index: json('index.json'), scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), target: new THREE.Vector3(), canvas: new EventTarget(), night: () => 0, blocked: () => Infinity, url: (u: string) => u } as unknown as Host;
    const travel = new Travel(host, () => {});
    let k = 2; while (Math.hypot(p[k] - p[0], p[k + 1] - p[1]) < 5) k += 2;
    await travel.enter(mode, { x: p[0], y: p[1], heading: Math.atan2(p[k] - p[0], p[k + 1] - p[1]) });
    travel.where.update = () => {};
    const at = { ...travel.pose };
    // As on the screen: from where the vehicle really stands
    const mine = Math.hypot(at.x - p[0], at.y - p[1]) < 1 ? j : (await P.plan(craft, at, { x: JOURNEYS.find((q) => q[0] === name)![3][0], y: JOURNEYS.find((q) => q[0] === name)![3][1], name: 'There' }))!;
    travel.follow(mine.route);
    let last = { ...travel.pose }, leap = 0, t = 0, off = 0;
    const dt = 1 / 20;
    for (; t < 3 * mine.seconds + 60 && !travel.trip()!.arrived; t += dt) {
      travel.update(dt);
      const q = travel.pose;
      leap = Math.max(leap, Math.hypot(q.x - last.x, q.y - last.y) - Math.abs(q.speed) * dt); last = { ...q };
      if (travel.trip()!.off) off++;
    }
    const end = mine.route.points;
    if (process.env.NAV_LOG) process.stderr.write(`${name}: ${(t / 60).toFixed(1)} min driven, ${(mine.seconds / 60).toFixed(1)} planned, leap ${leap.toFixed(2)}, off ${off}, at ${travel.trip()!.s | 0} of ${mine.length | 0}\n`);
    expect(travel.trip()!.arrived).toBe(true);
    expect(Math.hypot(last.x - end[end.length - 2], last.y - end[end.length - 1])).toBeLessThan(6);
    expect(leap).toBeLessThan(0.6);
    expect(off).toBe(0);
  }, 120000);
});

describe('the route planner', () => {
  it('keeps a bicycle on the path at corners', async () => {
    const p = (await plan(JOURNEYS[4][0]))!.route.points, off: string[] = [];
    for (let i = 0; i < p.length; i += 2) {
      let near = Infinity;
      for (const e of beside(p[i], p[i + 1])) if (e.flags & F.BIKE) { const q = nearest(e, p[i], p[i + 1]); near = Math.min(near, q.dist - q.half); }
      if (near > 0.5) off.push(`${near.toFixed(1)} m at ${p[i].toFixed(0)},${p[i + 1].toFixed(0)}`);
    }
    expect(off.length, off.slice(0, 40).join('; ')).toBeLessThan(5);
  });

  it('starts off in the direction in which a moving vehicle points', async () => {
    const j = (await plan(JOURNEYS[1][0]))!, p = j.route.points, i = 200, at = { x: p[i], y: p[i + 1], heading: Math.atan2(p[i + 2] - p[i], p[i + 3] - p[i + 1]) };
    const q = (await P.plan('car', at, { x: 2830, y: -8450, name: 'Marina Bay Sands' }))!, r = q.route.points;
    expect(Math.hypot(r[0] - at.x, r[1] - at.y)).toBeLessThan(0.5);
    expect(Math.cos(Math.atan2(r[6] - r[0], r[7] - r[1]) - at.heading)).toBeGreaterThan(0.9);
    expect(q.route.trip).toBe(true);
  });
  it('has files that belong to the road network of today', async () => {
    for (const craft of ['car', 'bicycle'] as const) {
      const map = await P.map(craft);
      nav.tiles.forEach((k: string, i: number) => { if (!existsSync(`${DATA}nav/${k}.bin`)) return; const [x, y] = k.split('_').map(Number); const n = new Network((p) => p, 1500, flat); n.add(k, x, y, read(`nav/${k}.bin`), nav.names); let count = 0; for (const id of n.edges.keys()) if (id.startsWith(`${k}:`)) count++; expect(map.before[i + 1] - map.before[i], `${k}: run pipeline/routing.py`).toBe(count); });
    }
  }, 60000);
});

describe('words on the way', () => {
  const list: Turn[] = [{ at: 0, time: 0, kind: 'start', road: 'A' }, { at: 500, time: 60, kind: 'left', road: 'B' }, { at: 600, time: 80, kind: 'roundabout', road: 'C', exit: 2 }, { at: 3000, time: 300, kind: 'arrive', road: 'D', side: 'left' }];
  it('tells the next turn, and the one after when it is near', () => {
    expect(next(list, 100)).toMatchObject({ turn: { road: 'B' }, left: 400, after: { road: 'C' } });
    expect(next(list, 700)).toMatchObject({ turn: { road: 'D' }, left: 2300, after: undefined });
    expect(words(list[2])).toBe('At the roundabout, take the second exit onto C');
    expect(words({ at: 0, kind: 'right', road: 'Lorong 6', stay: true })).toBe('Turn right to stay on Lorong 6');
  });
  it('estimates the time from the roads behind and ahead', () => {
    expect(timeAt(list, 3000, 300, 250)).toBe(30); expect(timeAt(list, 3000, 300, 3000)).toBe(300);
    expect([far(94), far(430), far(1440), far(12300), minutes(20), minutes(4000)]).toEqual(['90 m', '450 m', '1.4 km', '12 km', '1 min', '1 h 7 min']);
    expect(arrival(600, new Date(2026, 0, 1, 14, 5))).toMatch(/2:15/);
  });
});
