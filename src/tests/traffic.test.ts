import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Traffic, readLanes, type Kind } from '../city/traffic/drive';
import { MODELS, model } from '../city/traffic/models';
import { parseContainer } from '../data/container';
import { signal } from '../engine/signals';
import { Network } from '../travel/network';

const read = (p: string) => { const b = gunzipSync(readFileSync(new URL(`../../public/${p}`, import.meta.url))); return parseContainer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const names = JSON.parse(readFileSync(new URL('../../public/data/nav/index.json', import.meta.url), 'utf8')).names;
const KINDS: Kind[] = [{ name: 'car', length: 4.5, share: 1, top: 25, least: 6 }];

/** Dhoby Ghaut and Bras Basah, the busiest streets with lights. */
function city() {
  const net = new Network((p) => p, 1500);
  let seed = 7;
  const flow = new Traffic(net, { ground: () => 0, deck: () => 0 }, KINDS, () => Promise.reject(new Error('given below')), () => ((seed = (seed * 16807) % 2147483647) / 2147483647));
  for (let x = 0; x <= 2; x++) for (let y = -6; y <= -4; y++) { const k = `${x}_${y}`; net.add(k, x, y, read(`data/nav/${k}.bin`), names); flow.give(k, readLanes(read(`city/traffic/lanes_${k}.bin`))); }
  return { net, flow };
}

describe('traffic', () => {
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
    const car = flow.all.filter((v) => v.speed > 5 && v.gap > 60).sort((a, b) => b.speed - a.speed)[0], s = Math.sin(car.heading), c = Math.cos(car.heading);
    const person = { x: car.x + s * 26, y: car.y + c * 26, heading: car.heading + Math.PI / 2, speed: 0, length: 0.6, afoot: true };
    let near = Infinity;
    for (let i = 200; i < 320; i++) { flow.update(0.08, i * 0.08, x, y, 350, 60, [person]); near = Math.min(near, Math.hypot(car.x - person.x, car.y - person.y)); }
    expect(car.speed).toBeLessThan(0.5); expect(near).toBeGreaterThan(2.2);
  });
  it('has light models that stand on the road', () => {
    for (const k of Object.keys(MODELS) as (keyof typeof MODELS)[]) {
      const g = model(k), b = g.boundingBox!;
      expect(g.getAttribute('position').count / 3, k).toBeLessThan(1400);
      expect(Math.abs(b.min.y), k).toBeLessThan(0.06); expect(b.max.z - b.min.z, k).toBeGreaterThan(b.max.x - b.min.x);
    }
  });
});
