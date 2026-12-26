import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseContainer } from '../data/container';
import type { Index } from '../data/schema';
import { Decks } from '../engine/decks';
import { pointInRing, polygons } from '../engine/geometry';
import { offset, readLanes } from '../city/traffic/lanes';
import { skyAt } from '../engine/hours';
import { step, type Craft } from '../travel/drive';
import { MODES } from '../travel/modes';
import { F, Network, NetworkCourse, nearest, type Edge } from '../travel/network';
import { Path } from '../travel/path';
import { solids } from '../travel/solids';
import { route as toRoute } from '../travel/tours';
import { HALL, TUNNEL, Tunnels } from '../travel/tunnels';
import type { Route } from '../travel/types';

const DATA = 'public/data/';
const json = (p: string) => JSON.parse(readFileSync(DATA + p, 'utf8'));
const parse = (p: string) => { const b = gunzipSync(readFileSync(p)); return parseContainer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const read = (p: string) => parse(DATA + p);
const index: Index = json('index.json'), nav = json('nav/index.json');

function around(x: number, y: number, surface?: Network['surface']) {
  const net = new Network((p) => p, index.tileSize, surface), cx = Math.floor(x / 1500), cy = Math.floor(y / 1500), walls: number[][] = [];
  net.load = () => Promise.resolve();
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    if (nav.tiles.includes(`${cx + i}_${cy + j}`)) net.add(`${cx + i}_${cy + j}`, cx + i, cy + j, read(`nav/${cx + i}_${cy + j}.bin`), nav.names);
    const t = index.tiles.findIndex((q) => q[0] === cx + i && q[1] === cy + j);
    if (t < 0) continue;
    const s = read(`tiles/${t}.bin`);
    for (const { i: k, flat, ends } of polygons(s, 'b', 0.1)) if (s.b_base[k] < 35) walls.push(flat.slice(0, ends[0] * 2).map((v, n) => v + (n % 2 ? cy + j + 0.5 : cx + i + 0.5) * 1500));
  }
  return { net, walls };
}

describe('riding and driving', () => {
  const places: [string, number, number][] = [['Marina Bay', 2290, -8135], ['Ang Mo Kio', 1500, 2100], ['Tampines', 13400, 500]];
  for (const mode of MODES.filter((m) => ['car', 'bicycle', 'scooter'].includes(m.id))) for (const [name, x, y] of places) {
    it(`${mode.name} never enters a building in ${name}`, async () => {
      const { net, walls } = around(x, y), bit = mode.id === 'car' ? F.CAR : F.BIKE, course = new NetworkCourse(net, bit, { oneWay: true });
      const boxes = walls.map((w) => { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (let i = 0; i < w.length; i += 2) { a = Math.min(a, w[i]); b = Math.max(b, w[i]); c = Math.min(c, w[i + 1]); d = Math.max(d, w[i + 1]); } return [a, b, c, d]; });
      let seed = 7, far = 0;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let trip = 0; trip < 8; trip++) {
        const p = await course.place(x + (rnd() - 0.5) * 900, y + (rnd() - 0.5) * 900, rnd() * 6);
        expect(p).not.toBeNull();
        const c: Craft = { ...p!, speed: 0, steer: 0, side: 0 };
        let steer = 0;
        for (let i = 0; i < 1500; i++) {
          if (i % 40 === 0) steer = rnd() < 0.55 ? 0 : rnd() < 0.5 ? -1 : 1;
          const m = step(c, { throttle: 1, brake: 0, steer }, mode.body, course, 0.033);
          if (Math.abs(c.speed) < 0.2 && i % 100 === 99) Object.assign(c, course.turn(c), { speed: 0 });
          far += Math.abs(c.speed) * 0.033;
          if (i % 5) continue;
          const wall = boxes.findIndex((b, k) => m.x > b[0] && m.x < b[1] && m.y > b[2] && m.y < b[3] && pointInRing(walls[k], walls[k].length / 2, m.x, m.y));
          expect(wall, `inside a building at ${m.x}, ${m.y}`).toBe(-1);
          let gap = Infinity;
          for (const e of net.edges.values()) if (e.flags & bit) { const n = nearest(e, m.x, m.y); gap = Math.min(gap, n.dist - n.half); }
          expect(gap).toBeLessThan(0.2);
        }
      }
      expect(far).toBeGreaterThan(600);
    }, 60000);
  }

  it('keeps a car in the lanes of the road, straight on and after a turn', async () => {
    const car = MODES.find((m) => m.id === 'car')!;
    let all = 0, off = 0;
    for (const [x, y] of [[2290, -8135], [1500, 2100], [13400, 500]]) {
      const { net } = around(x, y);
      net.lanes = (key) => Promise.resolve(readLanes(parse(`public/city/traffic/lanes_${key}.bin`)));
      const course = new NetworkCourse(net, F.CAR, { oneWay: true });
      let seed = 3;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let trip = 0; trip < 8; trip++) {
        const p = await course.place(x + (rnd() - 0.5) * 900, y + (rnd() - 0.5) * 900, rnd() * 6);
        await Promise.all([...net.edges.keys()].map((k) => net.mark(k.split(':')[0])));
        const c: Craft = { ...p!, speed: 0, steer: 0, side: 0 };
        for (let i = 0; i < 1500; i++) {
          // Moves over now and then, and lets go again
          const steer = i % 300 < 12 ? (trip % 2 ? -1 : 1) : 0;
          const m = step(c, { throttle: 1, brake: 0, steer }, car.body, course, 0.033);
          // Steered to the wrong side, where it has no lane
          if (m.warning || i % 10 || i % 300 < 120 || Math.abs(c.speed) < 3) continue;
          let miss = Infinity;
          for (const e of net.edges.values()) {
            if (Math.hypot(e.p[0] - c.x, e.p[1] - c.y) > e.d[e.d.length - 1] + 14) continue;
            const n = nearest(e, c.x, c.y), way = n.dx * Math.sin(c.heading) + n.dy * Math.cos(c.heading), set = net.lanesOf(e), long = e.d[e.d.length - 1];
            if (n.dist > 14 || Math.abs(way) < 0.97 || !set || e.cls > 5 || long < 16 || !(e.flags & (way > 0 ? F.FWD : F.BACK))) continue;
            const w = Math.sign(way), left = ((c.y - n.y) * n.dx - (c.x - n.x) * n.dy) * w;
            (w > 0 ? set.ahead : set.back).forEach((_, l) => { const o = offset(set, w, l, w > 0 ? n.at : long - n.at, long); miss = Math.min(miss, Math.abs(o - left)); });
          }
          if (miss < Infinity) { all++; if (miss > 0.6) off++; }
        }
      }
    }
    expect(all).toBeGreaterThan(500);
    // The rest is on its way from one lane to another. Without the real lanes it is 70%
    expect(off / all).toBeLessThan(0.1);
  }, 60000);

  it('never lifts a bicycle onto a bridge that only has stairs or a lift', async () => {
    const bike = MODES.find((m) => m.id === 'bicycle')!, jumps: string[] = [];
    let far = 0, rises = 0;
    // Ends of footbridges in the air, and Jubilee Bridge, which has a slope
    for (const [x, y] of [[11498, 34], [12699, -2083], [1957, -1827], [12610, 894], [-9098, -4092], [2338, -8000]]) {
      const { net } = around(x, y, { ground: () => 0, deck: () => 0 }), course = new NetworkCourse(net, F.BIKE, { oneWay: true });
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let trip = 0; trip < 12; trip++) {
        const at = await course.place(x + (rnd() - 0.5) * 80, y + (rnd() - 0.5) * 80, rnd() * 6);
        if (!at) continue;
        const c: Craft = { ...at, speed: 0, steer: 0, side: 0 };
        let steer = 0, up = course.height(c.x, c.y);
        for (let i = 0; i < 1200; i++) {
          if (i % 40 === 0) steer = rnd() < 0.6 ? 0 : rnd() < 0.5 ? -1 : 1;
          step(c, { throttle: 1, brake: 0, steer }, bike.body, course, 0.033);
          if (Math.abs(c.speed) < 0.2 && i % 100 === 99) { Object.assign(c, course.turn(c), { speed: 0 }); up = course.height(c.x, c.y); }
          const now = course.height(c.x, c.y);
          if (Math.abs(now - up) > 0.5) jumps.push(`${c.x.toFixed(0)}, ${c.y.toFixed(0)}: ${up.toFixed(1)} to ${now.toFixed(1)}`);
          rises += Math.abs(now - up); up = now; far += Math.abs(c.speed) * 0.033;
        }
      }
    }
    expect(jumps).toEqual([]);
    expect(far).toBeGreaterThan(2000);
    // Bridges with a slope can still be ridden
    expect(rises).toBeGreaterThan(20);
  }, 60000);

  it('rides up the ramp to an overhead bridge, round its tight bend, without steering', async () => {
    const bike = MODES.find((m) => m.id === 'bicycle')!;
    // Over Pan-Island Expressway in MacPherson. The ramp was flat here, and a user was stranded below the bridge
    const { net } = around(5887, -4142, { ground: () => 0, deck: () => 0 }), course = new NetworkCourse(net, F.BIKE, { oneWay: true });
    const c: Craft = { ...(await course.place(5868, -4139.8, -Math.PI / 2))!, speed: 0, steer: 0, side: 0 };
    c.heading = -Math.PI / 2;
    let up = 0, leap = 0;
    for (let i = 0; i < 1100; i++) {
      step(c, { throttle: 1, brake: 0, steer: 0 }, bike.body, course, 0.033);
      const now = course.height(c.x, c.y); leap = Math.max(leap, Math.abs(now - up)); up = now;
      if (up > 5) break;
    }
    expect(up).toBeGreaterThan(5); expect(leap).toBeLessThan(0.1); expect(c.x).toBeGreaterThan(5880);
  });
  it('carries a bicycle over the stairs where a path ends below a bridge, and back', async () => {
    const bike = MODES.find((m) => m.id === 'bicycle')!;
    const { net } = around(-7924, 6307, { ground: () => 0, deck: () => 0 }), course = new NetworkCourse(net, F.BIKE, { oneWay: true });
    const e = [...net.edges.values()].find((o) => o.cls > 6 && o.up.every((u) => u < 0.1) && [0, o.p.length - 2].some((k) => Math.hypot(o.p[k] + 7923.6, o.p[k + 1] - 6306.8) < 0.3))!;
    const m = e.p.length, b = Math.hypot(e.p[0] + 7923.6, e.p[1] - 6306.8) > 0.3, near = b ? m - 4 : 2, h = Math.atan2(-7923.6 - e.p[near], 6306.8 - e.p[near + 1]);
    const c: Craft = { x: -7923.6 - Math.sin(h), y: 6306.8 - Math.cos(h), heading: h, speed: 0, steer: 0, side: 0 };
    course.track(c);
    let last;
    for (let i = 0; i < 400; i++) last = step(c, { throttle: 1, brake: 0, steer: 0 }, bike.body, course, 0.033);
    expect(last!.end).toBe(true); expect(last!.warning).toContain('Stairs'); expect(course.height(c.x, c.y)).toBeLessThan(0.5);
    // Steering there turns round, and the way back is open
    expect(Math.cos(course.turn(c).heading - c.heading)).toBeLessThan(-0.8);
    expect(course.climb(c)!.up).toBeGreaterThan(4);
    const ride = () => { let far = 0; for (let i = 0; i < 700; i++) { step(c, { throttle: 1, brake: 0, steer: 0 }, bike.body, course, 0.033); far += c.speed * 0.033; } return far; };
    Object.assign(c, course.carry(c), { speed: 0 });
    expect(course.height(c.x, c.y)).toBeGreaterThan(4); expect(ride()).toBeGreaterThan(30);
    // At the other end of the bridge it goes down again
    expect(course.climb(c)!.up).toBeLessThan(-4);
    Object.assign(c, course.carry(c), { speed: 0 });
    expect(course.height(c.x, c.y)).toBeLessThan(0.5); expect(ride()).toBeGreaterThan(15);
  });

  it('drives a calculated trip without corners that the wheels cannot take, or kinks on an expressway', () => {
    const car = MODES.find((m) => m.id === 'car')!, bike = MODES.find((m) => m.id === 'bicycle')!;
    // The mapped line steps 8 m aside within 10 m, and the ramp in Punggol Park folds back every 3 m
    const kink = new Path({ id: 'k', name: '', note: '', speed: 25, trip: true, points: [0, 0, 0, 400, 8, 410, 0, 420, 0, 800], limits: [25, 25, 25, 25, 25] }, car.body);
    for (let s = 20; s < kink.length - 60; s += 2) expect(kink.at(s).max * 3.6, `${s}`).toBeGreaterThan(44);
    const fold = new Path({ id: 'f', name: '', note: '', speed: 5, trip: true, points: [-17.5, 6.3, -13.3, 4, -8.8, 0.2, -7.7, -0.4, -5.9, 0.4, -0.3, 6.3, -0.4, 2.8, -2.9, -0.3, 0.3, 1.5, -0.4, -3.4, 1.8, -2.8, 4.3, 0.3, 4.7, -3.7, 2.3, -6.8, 1.7, -7.8, 2.6, -9.6, 4.8, -9.3, 12.5, -0.4, 20.1, 8.5] }, bike.body);
    for (let s = 2, last = fold.pose(1, 1.06).heading; s < fold.length - 1; s++) { const h = fold.pose(s, 1.06).heading; expect(Math.atan(Math.abs(Math.atan2(Math.sin(h - last), Math.cos(h - last))) * 1.06), `${s}`).toBeLessThan(bike.body.steer); last = h; }
  });

  it('keeps all four wheels of a car on the asphalt, however it is steered', async () => {
    const x = 1500, y = 2100, { net } = around(x, y), course = new NetworkCourse(net, F.CAR, { oneWay: true }), car = MODES.find((m) => m.id === 'car')!.body;
    const asphalt = [0, 1, 2].flatMap((i) => [0, 1, 2].flatMap((j) => [...polygons(read(`streets/${i}_${j}.bin`), 'a', 1 / 40)].map(({ flat, ends }) => {
      const at = flat.map((v, n) => v + (n % 2 ? j + 0.5 : i + 0.5) * 1500), rings = [...ends].map((e, n) => at.slice((n ? ends[n - 1] : 0) * 2, e * 2));
      const side = (o: number) => rings[0].filter((_, n) => n % 2 === o), box = [side(0), side(1)].flatMap((v) => [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))]);
      return { rings, box };
    })));
    const paved = (a: number, b: number) => asphalt.some(({ rings, box }) => a > box[0] && a < box[1] && b > box[2] && b < box[3] && rings.every((r, n) => pointInRing(r, r.length / 2, a, b) === !n));
    let seed = 7, looks = 0, off = 0;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let trip = 0; trip < 12; trip++) {
      const c: Craft = { ...(await course.place(x + (rnd() - 0.5) * 900, y + (rnd() - 0.5) * 900, rnd() * 6))!, speed: 0, steer: 0, side: 0 };
      for (let i = 0, steer = 0; i < 1200; i++) {
        if (i % 40 === 0) steer = rnd() < 0.7 ? 0 : rnd() < 0.5 ? -1 : 1;
        step(c, { throttle: 1, brake: 0, steer }, car, course, 0.033);
        if (Math.abs(c.speed) < 0.2 && i % 100 === 99) Object.assign(c, course.turn(c), { speed: 0 });
        if (i % 5 || !paved(c.x, c.y)) continue;
        const s = Math.sin(c.heading), k = Math.cos(c.heading), out = car.width / 2 - 0.12;
        looks++;
        off += [[1, 1], [1, -1], [-1, 1], [-1, -1]].some(([f, w]) => !paved(c.x + (s * f * car.wheelbase) / 2 + k * w * out, c.y + (k * f * car.wheelbase) / 2 - s * w * out)) ? 1 : 0;
      }
    }
    expect(looks).toBeGreaterThan(2000);
    // It was 3.9% when only the width of the car counted, not its angle to the road
    expect(off / looks).toBeLessThan(0.01);
  }, 60000);

  it('starts a bicycle with the traffic on a one-way road, and keeps it that way', async () => {
    // Jalan Bukit Merah, the side that goes west
    const { net } = around(-1811, -8380), bike = MODES.find((m) => m.id === 'bicycle')!, course = new NetworkCourse(net, F.BIKE, { oneWay: true });
    const road = [...net.edges.values()].filter((e) => e.cls < 5 && e.flags & F.BIKE && !(e.flags & F.FWD && e.flags & F.BACK)).sort((a, b) => nearest(a, -1811, -8380).dist - nearest(b, -1811, -8380).dist)[0];
    const n = nearest(road, -1811, -8380), out = Math.atan2(n.dx, n.dy) + (road.flags & F.FWD ? 0 : Math.PI);
    const c: Craft = { ...(await course.place(n.x, n.y, out + Math.PI))!, speed: 0, steer: 0, side: 0 };
    expect(Math.cos(c.heading - out)).toBeGreaterThan(0.8);
    for (let i = 0; i < 900; i++) expect(step(c, { throttle: 1, brake: 0, steer: 0 }, bike.body, course, 0.033).warning, `at ${c.x}, ${c.y}`).toBeUndefined();
  });

  it('never leaves a bicycle standing where the way on is a one-way road against it', async () => {
    // Five places found by riding all over the island, where riders used to be stopped for good
    for (const [x, y, h] of [[-338.8, 11029.2, -2.77], [-1336.7, 9226.2, -1.93], [2203.2, -6376.6, 0.55], [-2089.4, -3931.8, 1.81], [10526.3, -3571.5, 1.38]]) {
      const { net } = around(x, y), bike = MODES.find((m) => m.id === 'bicycle')!, course = new NetworkCourse(net, F.BIKE, { oneWay: true }), c: Craft = { x, y, heading: h, speed: 0, steer: 0, side: 0 };
      expect(course.track(c)).toBe(true);
      let far = 0, end = false;
      for (let i = 0; i < 400 && !end; i++) { end = !!step(c, { throttle: 1, brake: 0, steer: 0 }, bike.body, course, 0.033).end && c.speed < 0.3; far += c.speed * 0.033; }
      expect(end || far > 25, `${x}, ${y}: ${far} m`).toBe(true);
    }
  });

  it('pushes the bicycle past a bench on the path, waits behind a car at a queue, and turns round at a wall', async () => {
    const { net } = around(-1811, -8380), bike = MODES.find((m) => m.id === 'bicycle')!, course = new NetworkCourse(net, F.BIKE, { oneWay: true });
    const path = [...net.edges.values()].find((e) => e.flags & F.CYCLE && e.p.length === 4 && e.d[1] > 40 && e.level === 0)!, p = path.p, h = Math.atan2(p[2] - p[0], p[3] - p[1]), at = (m: number) => ({ x: p[0] + Math.sin(h) * m, y: p[1] + Math.cos(h) * m, heading: h });
    course.track(at(15));
    const past = (w: number, l: number) => { const off = solids.add([{ ...at(17), w, l, z0: 0, z1: 1 }]), to = course.round(at(15), bike.body, 3); off(); return to; };
    const to = past(3, 0.5)!, ahead = (to.x - p[0]) * Math.sin(h) + (to.y - p[1]) * Math.cos(h);
    expect(ahead).toBeGreaterThan(17); expect(ahead).toBeLessThan(24);
    expect(past(6, 4)).toBeNull();
    solids.movers.push({ ...at(18), w: 1.8, l: 4, z0: 0, z1: 1.5, id: 1, kind: 'car', speed: 0 });
    expect(course.round(at(15), bike.body, 3)).toBeUndefined(); expect(course.round(at(15), bike.body, 12)).toBeTruthy();
    solids.movers.length = 0;
  });

  it('takes a car through every long road tunnel, between its walls', async () => {
    const all = new Tunnels(parse('public/city/tunnels/roads.bin')), long = all.list.filter((t) => { let l = 0; for (let k = t.from; k < t.from + t.n - 1; k++) l += Math.hypot(all.x[k + 1] - all.x[k], all.y[k + 1] - all.y[k]); return t.cover === TUNNEL && l > 900; });
    expect(long.length).toBeGreaterThan(15);
    let missing = 0, points = 0;
    for (const t of long) {
      const { net } = around(all.x[t.from + (t.n >> 1)], all.y[t.from + (t.n >> 1)]), roads = [...net.edges.values()].filter((e) => e.flags & F.CAR && e.level < 0);
      for (let k = t.from; k < t.from + t.n; k += 4) {
        let best: ReturnType<typeof nearest> | null = null;
        for (const e of roads) { const n = nearest(e, all.x[k], all.y[k]); if (!best || n.dist < best.dist) best = n; }
        points++;
        if (!best || best.dist > 1.2) missing++; else expect(best.half).toBeLessThan(t.half);
      }
    }
    expect(missing / points).toBeLessThan(0.02);
  }, 60000);

  it('starts a trip on the street, not in the tunnel below it', async () => {
    const all = new Tunnels(parse('public/city/tunnels/roads.bin')), x = 6306, y = -2931, { net } = around(x, y), course = new NetworkCourse(net, F.CAR, { oneWay: true });
    net.below = (a, b, dx, dy) => all.find(a, b, dx, dy);
    expect(all.find(x, y, -0.86, -0.5)?.cover).toBe(TUNNEL);
    const p = (await course.place(x, y))!;
    expect(Math.hypot(p.x - x, p.y - y)).toBeLessThan(60); expect(course.covered(p.x, p.y)).toBe(false);
  }, 30000);

  // Bridges with a gap, a median or a lower road beside them
  const bridges: [string, number, number][] = [['Esplanade Drive', 2310, -7960], ['Dunearn Road', 650, -5150], ['Lornie Viaduct', 250, -2050], ['Bartley Road East', 9550, -1550]];
  for (const mode of MODES.filter((m) => ['car', 'bicycle', 'scooter'].includes(m.id))) for (const [name, x, y] of bridges) {
    it(`${mode.name} never gets past the barriers on ${name}`, async () => {
      const decks = new Decks(read('decks.bin')), { net } = around(x, y, { ground: () => 0, deck: () => 0, barrier: (...a) => decks.room(...a) }), course = new NetworkCourse(net, mode.id === 'car' ? F.CAR : F.BIKE, { oneWay: true });
      const near = decks.stretches.flatMap((s) => Array.from({ length: s.n - 1 }, (_, i) => s.from + i)).filter((k) => Math.hypot(decks.x[k] - x, decks.y[k] - y) < 1200);
      /** Is a point on a bridge of this height, from edge to edge? */
      const carried = (px: number, py: number, up: number) => near.some((k) => {
        const ax = decks.x[k], ay = decks.y[k], ex = decks.x[k + 1] - ax, ey = decks.y[k + 1] - ay, e = Math.hypot(ex, ey) || 1, t = ((px - ax) * ex + (py - ay) * ey) / e, off = ((py - ay) * ex - (px - ax) * ey) / e, f = Math.max(0, Math.min(1, t / e));
        return t > -3 && t < e + 3 && off < decks.left[k] + (decks.left[k + 1] - decks.left[k]) * f + 0.05 && -off < decks.right[k] + (decks.right[k + 1] - decks.right[k]) * f + 0.05 && Math.abs(decks.lift[k] + (decks.lift[k + 1] - decks.lift[k]) * f - up) < 1.2;
      });
      let seed = 11, crossed = 0;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let trip = 0; trip < 10; trip++) {
        const c: Craft = { ...(await course.place(x + (rnd() - 0.5) * 60, y + (rnd() - 0.5) * 60, rnd() * 6))!, speed: 0, steer: 0, side: 0 };
        // Leaning on one barrier all the way, then on the other, then anyhow
        let steer = trip < 4 ? 1 : trip < 8 ? -1 : 0;
        for (let i = 0; i < 900; i++) {
          if (i % 30 === 0) steer = trip < 8 ? (rnd() < 0.5 ? steer || (trip < 4 ? 1 : -1) : 0) : Math.round(rnd() * 2 - 1);
          step(c, { throttle: 1, brake: 0, steer }, mode.body, course, 0.033);
          if (i % 100 === 99 && Math.abs(c.speed) < 0.2) Object.assign(c, course.turn(c), { speed: 0 });
          const e = (course as unknown as { now: Edge }).now;
          if (i % 4 || !(e.flags & F.BRIDGE) || e.cls > 6) continue;
          crossed++;
          const n = nearest(e, c.x, c.y);
          expect(carried(c.x, c.y, decks.at(n.x, n.y, n.dx, n.dy, Math.max(1, e.level))), `off the bridge at ${c.x}, ${c.y}`).toBe(true);
        }
      }
      expect(crossed).toBeGreaterThan(20);
    }, 60000);
  }

  it('rides over a footbridge at the height of the bridge', () => {
    let high = 0;
    for (const t of nav.tiles) { const s = read(`nav/${t}.bin`); expect(s.e_room.length).toBe(s.e_xy.length / 2); for (const v of s.e_up) if (v > 40) high++; }
    expect(high).toBeGreaterThan(500);
  });

  it('follows the road by itself when nobody steers', async () => {
    const { net } = around(1500, 2100), car = MODES.find((m) => m.id === 'car')!, course = new NetworkCourse(net, F.CAR, { oneWay: true });
    const c: Craft = { ...(await course.place(1500, 2100, 0))!, speed: 0, steer: 0, side: 0 };
    let hits = 0, far = 0;
    for (let i = 0; i < 1200; i++) { hits += step(c, { throttle: 1, brake: 0, steer: 0 }, car.body, course, 0.033).hit > 0.02 ? 1 : 0; far += c.speed * 0.033; }
    expect(far).toBeGreaterThan(250);
    expect(hits).toBeLessThan(60);
  });
});

describe('time of day', () => {
  it('moves smoothly from night to day and back', () => {
    let last = skyAt(0);
    expect(last.night).toBeCloseTo(1); expect(skyAt(13).night).toBeCloseTo(0);
    for (let h = 0.05; h <= 24; h += 0.05) {
      const s = skyAt(h);
      expect(Math.abs(s.night - last.night)).toBeLessThan(0.12);
      expect(Math.abs(s.sunPower - last.sunPower)).toBeLessThan(1);
      if (s.dir.distanceTo(last.dir) > 0.3) expect(Math.min(s.sunPower, last.sunPower)).toBeLessThan(0.25);
      last = s;
    }
  });
});

describe('guided routes', () => {
  const body = MODES[0].body, route: Route = { id: 't', name: 't', note: '', points: [0, 0, 0, 200, 200, 200], speed: 7, stops: [{ at: 100, name: 'Half way', wait: 5 }] };
  it('rounds corners, slows for them and keeps the stops', () => {
    const p = new Path(route, body);
    expect(p.length).toBeGreaterThan(390); expect(p.length).toBeLessThanOrEqual(400.01);
    expect(p.at(50).max).toBeCloseTo(7, 1);
    expect(p.at(p.length / 2).max).toBeLessThan(5);
    expect(p.stops[0].s).toBeCloseTo(100, 0);
    expect(p.pose(50, 1).heading).toBeCloseTo(0, 2);
  });

  const all = json('nav/tours.json'), below = new Tunnels(parse('public/city/tunnels/roads.bin'));
  // Some streets run through an opening in the ground floor of a building
  const open = (x: number, y: number) => below.find(x, y)?.cover === HALL;
  for (const mode of MODES.filter((m) => all[m.id])) for (const tour of all[mode.id]) {
    it(`${mode.name}: ${tour.name} stays outside buildings`, () => {
      const p = new Path(toRoute(tour, 6), mode.body), cells = new Map<string, number[][]>(), at: number[][] = [];
      for (let s = 0; s <= p.length; s += 4) { const q = p.pose(s, mode.body.wheelbase); at.push([q.x, q.y]); }
      // Small low roofs over a public road are footbridges and covered walkways, see solids() in pipeline/nav.py
      const area = (r: number[]) => { let a = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; a += r[i] * r[j + 1] - r[j] * r[i + 1]; } return Math.abs(a / 2); };
      const near = (x: number, y: number) => {
        const cx = Math.floor(x / 1500), cy = Math.floor(y / 1500), key = `${cx}_${cy}`;
        if (cells.has(key)) return cells.get(key)!;
        const out: number[][] = [];
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          const t = index.tiles.findIndex((q) => q[0] === cx + i && q[1] === cy + j);
          if (t < 0) continue;
          const s = read(`tiles/${t}.bin`);
          for (const { i: k, flat, ends } of polygons(s, 'b', 0.1)) {
            const ring = flat.slice(0, ends[0] * 2).map((v, n) => v + (n % 2 ? cy + j + 0.5 : cx + i + 0.5) * 1500);
            if (s.b_base[k] < 35 && !(area(ring) < 151 && s.b_top[k] <= 80)) out.push([...ring]);
          }
        }
        cells.set(key, out);
        return out;
      };
      const inside = at.filter(([x, y]) => !open(x, y) && near(x, y).some((w) => pointInRing(w, w.length / 2, x, y)));
      expect(inside).toEqual([]);
      const jump = Math.max(...Array.from({ length: tour.points.length / 2 - 1 }, (_, i) => Math.hypot(tour.points[i * 2 + 2] - tour.points[i * 2], tour.points[i * 2 + 3] - tour.points[i * 2 + 1])));
      expect(jump).toBeLessThan(720);
    }, 60000);
  }

  const bike = MODES.find((m) => m.id === 'bicycle')!;
  it('rides a bicycle trip on the footbridge, at the height free riding has there', () => {
    const p = new Path(toRoute(all.bicycle.find((t: { id: string }) => t.id === 'marina'), 6), bike.body), flat = { ground: () => 0, deck: () => 0 };
    // Jubilee Bridge, over the mouth of the Singapore River
    const start = p.nearest(2338, -8000).s, { net } = around(2338, -8000, flat), course = new NetworkCourse(net, F.BIKE, { oneWay: true });
    for (let s = start - 60; s < start; s += 3) {
      const q = p.pose(s, bike.body.wheelbase), up = p.surface(s, flat);
      expect(up, `${q.x}, ${q.y}`).toBeGreaterThan(4);
      expect(course.track(q, q.level), `lost at ${q.x}, ${q.y}`).toBe(true);
      expect(Math.abs(course.height(q.x, q.y) - up), `${q.x}, ${q.y}`).toBeLessThan(0.3);
    }
  });

  for (const tour of all.bicycle) it(`${tour.name} has no steps up or down on its way`, () => {
    const p = new Path(toRoute(tour, 6), bike.body), flat = { ground: () => 0, deck: () => 0 }, found: string[] = [];
    for (let s = 1; s < p.length; s++) if (!(Math.abs(p.surface(s, flat) - p.surface(s - 1, flat)) < 0.5)) found.push(`${s} m`);
    expect(found).toEqual([]);
  });

  it('knows which road it is on where one runs above another', () => {
    const tour = all.car.find((t: { id: string }) => t.id === 'airport'), car = MODES.find((m) => m.id === 'car')!;
    const p = new Path(toRoute(tour, 13), car.body), start = p.nearest(3217, -7435).s, { net } = around(3217, -7435, { ground: () => 0, deck: (_x, _y, _dx, _dy, level) => level * 6 }), course = new NetworkCourse(net, F.CAR, { oneWay: true });
    let high = 0;
    for (let s = start - 300; s < start + 300; s += 5) {
      const q = p.pose(s, car.body.wheelbase);
      expect(course.track(q, q.level), `lost at ${q.x}, ${q.y}`).toBe(true);
      expect(course.height(q.x, q.y)).toBe((q.level ?? 0) * 6);
      high += q.level! > 0 ? 1 : 0;
    }
    expect(high).toBeGreaterThan(60);
  });
});
