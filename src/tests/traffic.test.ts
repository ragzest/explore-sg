import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Traffic, point, readLanes, type Kind , STRIDE } from '../city/traffic/drive';
import { AXLES } from '../city/traffic/coach';
import { MODELS, model } from '../city/traffic/models';
import { parseContainer } from '../data/container';
import { signal } from '../engine/signals';
import { Network } from '../travel/network';
import { offset } from '../city/traffic/lanes';
import { ROAD, corners, overlap, streetWorld } from './helpers/streetworld';

const read = (p: string) => { const b = gunzipSync(readFileSync(new URL(`../../public/${p}`, import.meta.url))); return parseContainer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const names = JSON.parse(readFileSync(new URL('../../public/data/nav/index.json', import.meta.url), 'utf8')).names;
const KINDS: Kind[] = [{ name: 'car', length: 4.5, width: 1.8, share: 1, top: 25, least: 6 }];

/** Dhoby Ghaut and Bras Basah, the busiest streets with lights. */
function city() {
  const net = new Network((p) => p, 1500);
  let seed = 7;
  const flow = new Traffic(net, { ground: () => 0, deck: () => 0 }, KINDS, () => Promise.reject(new Error('given below')), () => ((seed = (seed * 16807) % 2147483647) / 2147483647));
  for (let x = 0; x <= 2; x++) for (let y = -6; y <= -4; y++) { const k = `${x}_${y}`; net.add(k, x, y, read(`data/nav/${k}.bin`), names); flow.give(k, readLanes(read(`city/traffic/lanes_${k}.bin`))); }
  return { net, flow };
}

describe('buses', () => {
  for (const [name, decks, high] of [['single', 1, 3.2], ['bus', 2, 4.4]] as const) it(`${name}: real size, wheels under the arches, light enough for far away`, () => {
    const g = model(name), n = (g.index?.count ?? g.attributes.position.count) / 3; g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    expect(max.z - min.z).toBeGreaterThan(11.5); expect(max.z - min.z).toBeLessThan(12.6);
    expect(max.y).toBeGreaterThan(high - 0.3); expect(max.y).toBeLessThan(high + 0.3); expect(Math.abs(min.y)).toBeLessThan(0.05);
    expect(AXLES[decks].length).toBe(decks + 1); expect(n).toBeLessThan(1400);
  });
});

describe('traffic', () => {
  it('goes round a small roundabout, never across the middle', () => {
    // Hillview Avenue
    const x = -7633, y = 265, { net, flow } = streetWorld(x, y, KINDS, 7, 200), edges = [...net.edges.values()].filter((e) => Math.hypot(e.p[0] - x, e.p[1] - y) < 40 && flow.round(e));
    expect(edges.length).toBeGreaterThan(3);
    const r = edges.reduce((n, e) => n + e.d[e.d.length - 1], 0) / (2 * Math.PI);
    let near = 0, across = 0;
    for (let i = 0; i < 4000; i++) { flow.update(0.05, i * 0.05, x, y, 180, 45); if (i % 20) continue; for (const v of flow.all) { const d = Math.hypot(v.x - x, v.y - y); if (d < r + 6) near++; if (d < r * 0.5) across++; } }
    expect(near).toBeGreaterThan(50); expect(across).toBe(0);
  }, 30000);
  it('obeys a sign that forbids a turn', () => {
    const { net, flow } = city(), e = [...net.edges.values()].find((q) => q.cls < 5)!, [o, p] = [...net.edges.values()].filter((q) => q !== e), id = (q: { id: string }) => q.id.split(/[_:]/).map(Number);
    flow.forbid([...id(e), ...id(o)]);
    expect(flow.forbidden(e, [], o)).toBe(true); expect(flow.forbidden(p, [e], o)).toBe(true); expect(flow.forbidden(o, [], e)).toBe(false);
  });
  it('never blocks a waiting user for good, and nobody stands on their nose', () => {
    // The slip road from Jalan Ahmad Ibrahim to the Ayer Rajah Expressway
    const x = -17232, y = -4109, { flow } = streetWorld(x, y, KINDS, 11, 260), me = { x, y, heading: 1.49, speed: 0, length: 4.5, width: 1.8, mine: true };
    let steep = 0, still = 0;
    for (let i = 0; i < 4500; i++) { flow.update(0.05, i * 0.05, x, y, 200, 45, [me]); if (i % 20) continue; for (const v of flow.all) { if (Math.abs(v.pitch) > 0.25) steep++; if ((v.after as object | null) !== me) still = Math.max(still, v.still); } }
    expect(steep).toBe(0); expect(still).toBeLessThan(145);
  }, 30000);
  it('has lanes on the left of the centre line in every two-way road', () => {
    const { net, flow } = city();
    let two = 0, left = 0;
    for (const e of net.edges.values()) { const l = flow.lanesOf(e); if (!l?.ahead.length || !l.back.length) continue; two++; if (Math.min(...l.ahead) > Math.max(...l.back)) left++; }
    expect(two).toBeGreaterThan(300); expect(left).toBe(two);
  });
  it('moves, keeps apart and waits at red lights', () => {
    const { flow } = city(), x = 2200, y = -6700;
    let ran = 0, crossed = 0, moved = 0, close = 0, seen = 0;
    for (let i = 0; i < 1500; i++) {
      const time = i * 0.08, next = flow.all.map((v) => ({ v, q: v.stops[0], s: v.s }));
      flow.update(0.08, time, x, y, 350, 60);
      for (const { v, q, s } of next) if (q && s < q.at && v.s >= q.at) { crossed++; if (signal(time, q.group, q.phase) === 2) ran++; }
      if (i % 25) continue;
      flow.all.forEach((v, a) => { seen++; if (v.speed > 1) moved++; flow.all.forEach((o, b) => { if (b > a && Math.hypot(v.x - o.x, v.y - o.y) < 2 && Math.cos(v.heading - o.heading) > 0.7) close++; }); });
    }
    expect(flow.all.length).toBeGreaterThan(30);
    expect(crossed).toBeGreaterThan(30); expect(ran / crossed).toBeLessThan(0.02);
    expect(moved / seen).toBeGreaterThan(0.35); expect(close / seen).toBeLessThan(0.03);
  });
  it('stops for somebody on the road', () => {
    const { flow } = city(), x = 2200, y = -6700;
    for (let i = 0; i < 200; i++) flow.update(0.08, i * 0.08, x, y, 350, 60);
    const car = flow.all.filter((v) => v.speed > 5 && v.gap > 60 && Math.hypot(v.x - x, v.y - y) < 250).sort((a, b) => b.speed - a.speed)[0], P = car.path;
    let i = 0;
    while (P[i + 3] < car.s + 26) i += STRIDE; // the first point of its way that is so far ahead
    const person = { x: P[i], y: P[i + 1], heading: car.heading + Math.PI / 2, speed: 0, length: 0.6, afoot: true };
    let near = Infinity;
    for (let i = 200; i < 320; i++) { flow.update(0.08, i * 0.08, x, y, 350, 60, [person]); near = Math.min(near, Math.hypot(car.x - person.x, car.y - person.y)); }
    expect(car.speed).toBeLessThan(0.5); expect(near).toBeGreaterThan(2.2);
  });
  // Busy places, one with narrow streets, one with a wide junction and one where cars used to pile up
  for (const [name, x, y] of [['Desker Road', 2494, -5667], ['Punggol Central', 7677, 4994], ['Marine Parade', 7969, -5970]] as const) it(`keeps apart and on the road at ${name}`, () => {
    const kinds: Kind[] = [{ name: 'car', length: 4.6, width: 1.8, share: 70, top: 25, least: 6 }, { name: 'bike', length: 1.95, width: 0.7, share: 14, top: 24, least: 6 }, { name: 'bus', length: 12, width: 2.5, share: 8, top: 16, least: 4 }, { name: 'trailer', length: 13.7, width: 2.45, share: 4, top: 16, least: 4 }];
    const { flow, what, land } = streetWorld(x, y, kinds);
    let seen = 0, touching = 0, aside = 0, stuck = 0, adrift = 0, ground = 0;
    for (let i = 0; i < 1800; i++) {
      flow.update(0.05, i * 0.05, x, y, 350, 90);
      if (i % 8) continue;
      const box = flow.all.map((v) => ({ ...v, length: v.length - 0.1, width: v.width! - 0.1 }));
      box.forEach((a, k) => {
        seen++; if (a.still > 80) stuck++;
        for (const b of box.slice(k + 1)) if (Math.abs(a.z - b.z) < 3 && overlap(a, b) > 0.1) touching++;
        if (a.z - land.at(a.x, a.y) > 0.25) return; // on a flyover or the slope up to it
        ground++; if (corners(a, 0.2).some(([p, q]) => !(what(p, q) & ROAD))) aside++;
        for (const e of [1, -1]) { const f = a.length * 0.3 * e; if (Math.abs(a.z + Math.sin(a.pitch) * f - land.at(a.x + Math.sin(a.heading) * f, a.y + Math.cos(a.heading) * f)) > 0.15) { adrift++; break; } }
      });
    }
    expect(seen).toBeGreaterThan(10000);
    expect(touching / seen).toBeLessThan(0.0015); expect(stuck / seen).toBeLessThan(0.005);
    expect(aside / ground).toBeLessThan(0.03); expect(adrift / ground).toBeLessThan(0.01);
  }, 30000);
  it('keeps the junction north of Orchard Boulevard clear', () => {
    // Three streams cross here within 20 m. They used to wait for one another in the middle, for minutes
    const kinds: Kind[] = [{ name: 'car', length: 4.6, width: 1.8, share: 85, top: 25, least: 6 }, { name: 'bus', length: 12, width: 2.5, share: 15, top: 16, least: 4 }];
    // Waiting outside until there is room is right, though not for longer than two turns of the lights.
    // The roads that cross are 11 m wide. Who stands more than 8 m past the middle is through, and waits for the next light
    let longest = 0, outside = 0;
    for (const seed of [7, 11, 222, 3333]) {
      const { flow } = streetWorld(28, -5624, kinds, seed);
      for (let i = 0; i < 4000; i++) { flow.update(0.05, i * 0.05, 28, -5624, 300, 90); for (const v of flow.all) if (!v.red && Math.hypot(v.x - 29, v.y + 5624) < 14) { if (v.boxes[0]?.from - v.s < 3) outside = Math.max(outside, v.still); else if (Math.hypot(v.x - 29, v.y + 5624) < 8) longest = Math.max(longest, v.still); } }
    }
    expect(longest).toBeLessThan(25); expect(outside).toBeLessThan(80);
  }, 40000);
  it('keeps cars out of the bus lanes around Bugis, and lets buses use them', () => {
    const kinds: Kind[] = [{ name: 'car', length: 4.6, width: 1.8, share: 70, top: 25, least: 6 }, { name: 'bus', length: 12, width: 2.5, share: 30, top: 16, least: 4, bus: true }];
    const lanes = read('data/nav/buslanes.bin').lane, on = [0, 0], { flow, net } = streetWorld(2700, -6300, kinds, 7);
    flow.hours = { peak: true, day: true }; flow.busOnly(lanes);
    const kept: { x: number; y: number; dx: number; dy: number }[] = [];
    for (const list of net.at.values()) for (const e of list) for (let i = 0; i < lanes.length; i += 5) {
      const way = lanes[i + 3] ? 1 : -1, long = e.d[e.d.length - 1], set = flow.lanesOf(e);
      if (e.id !== `${lanes[i]}_${lanes[i + 1]}:${lanes[i + 2]}` || long < 40 || !set || Math.hypot(e.p[0] - 2700, e.p[1] + 6300) > 400 || e.a !== [...net.at.entries()].find(([, l]) => l === list)![0]) continue;
      for (let d = long * 0.4; d < long * 0.6; d += 2) { const q = point(e, way, d), o = offset(set, way, 0, d, long) * way; kept.push({ x: q.x - q.dy * o, y: q.y + q.dx * o, dx: q.dx, dy: q.dy }); }
    }
    expect(kept.length).toBeGreaterThan(50);
    for (let i = 0; i < 2400; i++) {
      flow.update(0.05, i * 0.05, 2700, -6300, 300, 90);
      if (i % 20 === 0) for (const v of flow.all) if (kept.some((q) => Math.hypot(v.x - q.x, v.y - q.y) < 1.1 && Math.sin(v.heading) * q.dx + Math.cos(v.heading) * q.dy > 0.95)) on[v.kind]++;
    }
    expect(on[1]).toBeGreaterThan(10); expect(on[0]).toBeLessThan(on[1] * 0.1);
  }, 40000);
  it('goes round a car that stands on the road, without touching it or leaving the asphalt', () => {
    let passed = 0;
    for (const seed of [3, 17]) {
      const { flow, what } = streetWorld(-4949, 8418, [{ name: 'car', length: 4.6, width: 1.8, share: 1, top: 25, least: 6 }], seed);
      let t = 0;
      for (; t < 15; t += 0.05) flow.update(0.05, t, -4949, 8418, 300, 70);
      // It breaks down where one of them was, away from the junctions
      const c = flow.all.find((v) => v.speed > 4 && !(v.boxes[0]?.from - v.s < 60) && Math.hypot(v.x + 4949, v.y - 8418) < 250)!, o = { x: c.x, y: c.y, z: c.z, heading: c.heading, speed: 0, length: 4.6, width: 1.9, mine: true }, behind = new Set<object>();
      flow.all.splice(flow.all.indexOf(c), 1);
      for (let e = 0; e < 50; e += 0.05) {
        flow.update(0.05, t + e, -4949, 8418, 300, 70, [o]);
        for (const v of flow.all) {
          const dx = v.x - o.x, dy = v.y - o.y, f = dx * Math.sin(o.heading) + dy * Math.cos(o.heading);
          if (Math.hypot(dx, dy) > 40) continue;
          if (e > 4) expect(overlap(v as never, o)).toBeLessThan(0.05);
          if (v.want && f < -4) behind.add(v);
          if (f > 5 && behind.delete(v)) passed++;
          if (v.aside) expect(corners(v as never, 0.2).every(([p, q]) => what(p, q) & ROAD)).toBe(true);
        }
      }
    }
    expect(passed).toBeGreaterThan(0);
  }, 30000);
  it('settles with a guided trip who goes first where their ways cross', () => {
    const { flow } = streetWorld(-4949, 8418, [{ name: 'car', length: 4.6, width: 1.8, share: 1, top: 25, least: 6 }]);
    let t = 0;
    for (; t < 15; t += 0.05) flow.update(0.05, t, -4949, 8418, 300, 70);
    const c = flow.all.find((v) => v.speed > 6 && v.next && v.held === Infinity && v.gap > 60 && Math.hypot(v.x + 4949, v.y - 8418) < 250)!;
    // The user comes from the right, and both would be at the same spot at the same time
    const q = 7 * 5, x = c.way[q], y = c.way[q + 1], hx = -c.way[q + 3], hy = c.way[q + 2], far = 7 * c.step, way = new Float32Array(75);
    const answer = (rank: number) => {
      for (let k = 0; k < 15; k++) way.set([x + hx * (k * 3 - far), y + hy * (k * 3 - far), hx, hy, rank], k * 5);
      const plan = { way, step: 3, held: Infinity, gap: Infinity, lead: 0 }, me = { x: x - hx * (far + 2.3), y: y - hy * (far + 2.3), heading: Math.atan2(hx, hy), speed: c.speed, length: 4.6, width: 1.8, z: c.z, plan };
      flow.all.splice(0, flow.all.length, c); c.speed = me.speed = 8;
      for (let i = 0; i < 3; i++) flow.update(1e-4, t, -4949, 8418, 300, 1, [me]);
      return { user: plan.gap, car: c.gap };
    };
    const minor = answer(40), major = answer(0);
    expect(minor.user).toBeLessThan(far); expect(minor.car).toBeGreaterThan(60);
    expect(major.user).toBe(Infinity); expect(major.car).toBeLessThan(far);
  });
  it('clears the queue behind a car that stands off the middle of its lane', () => {
    // Tampines Avenue 7, where each one that waited was held back by the one behind it
    const X = 12436.4, Y = -345.4, S = Math.sin(1.55), C = Math.cos(1.55), dt = 0.05;
    for (const off of [-0.9, 0.9]) {
      const { flow } = streetWorld(X, Y, [{ name: 'car', length: 4.6, width: 1.8, share: 1, top: 25, least: 6 }], 7);
      let t = 0, longest = 0;
      for (; t < 15; t += dt) flow.update(dt, t, X, Y, 300, 70);
      const c = flow.all.filter((v) => Math.cos(v.heading - 1.55) > 0.9 && Math.hypot(v.x - X, v.y - Y) < 60).sort((a, b) => Math.hypot(a.x - X, a.y - Y) - Math.hypot(b.x - X, b.y - Y))[0];
      flow.all.splice(flow.all.indexOf(c), 1);
      const at = (right: number, mine: boolean) => ({ x: c.x + C * right, y: c.y - S * right, z: c.z, heading: c.heading, speed: 0, length: 4.6, width: 1.9, mine });
      // Both sides are taken for half a minute, so that a queue builds up
      for (let e = 0; e < 130; e += dt) {
        flow.update(dt, t + e, X, Y, 300, 70, e < 30 ? [at(off, true), at(off + 3.5, false), at(off - 3.5, false)] : [at(off, true)]);
        for (const v of flow.all) if (Math.hypot(v.x - X, v.y - Y) < 40) longest = Math.max(longest, v.still);
      }
      expect(longest).toBeGreaterThan(20); expect(longest).toBeLessThan(80);
    }
  }, 60000);
  it('has light models that stand on the road', () => {
    for (const k of Object.keys(MODELS) as (keyof typeof MODELS)[]) {
      const g = model(k), b = g.boundingBox!;
      expect(g.getAttribute('position').count / 3, k).toBeLessThan(1400);
      expect(Math.abs(b.min.y), k).toBeLessThan(0.06); expect(b.max.z - b.min.z, k).toBeGreaterThan(b.max.x - b.min.x);
    }
  });
});
