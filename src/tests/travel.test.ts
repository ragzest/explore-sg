import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseContainer } from '../data/container';
import type { Index } from '../data/schema';
import { pointInRing, polygons } from '../engine/geometry';
import { skyAt } from '../engine/hours';
import { step, type Craft } from '../travel/drive';
import { MODES } from '../travel/modes';
import { F, Network, NetworkCourse, nearest } from '../travel/network';
import { Path } from '../travel/path';
import type { Route } from '../travel/types';

const DATA = 'public/data/';
const json = (p: string) => JSON.parse(readFileSync(DATA + p, 'utf8'));
const read = (p: string) => { const b = gunzipSync(readFileSync(DATA + p)); return parseContainer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const index: Index = json('index.json'), nav = json('nav/index.json');

function around(x: number, y: number) {
  const net = new Network((p) => p, index.tileSize), cx = Math.floor(x / 1500), cy = Math.floor(y / 1500), walls: number[][] = [];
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
  for (const mode of MODES.filter((m) => m.id === 'car' || m.id === 'bicycle')) for (const [name, x, y] of places) {
    it(`${mode.name} never enters a building in ${name}`, async () => {
      const { net, walls } = around(x, y), bit = mode.id === 'car' ? F.CAR : F.BIKE, course = new NetworkCourse(net, bit, { oneWay: mode.id === 'car' });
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
          for (const e of net.edges.values()) if (e.flags & bit) gap = Math.min(gap, nearest(e, m.x, m.y).dist - e.half);
          expect(gap).toBeLessThan(0.2);
        }
      }
      expect(far).toBeGreaterThan(600);
    }, 60000);
  }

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
});
