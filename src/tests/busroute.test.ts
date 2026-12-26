import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BusNetwork, type BusFile } from '../data/bus';
import { parseContainer } from '../data/container';
import { boardNear, laneLine, tripRoute } from '../travel/busroute';
import { bus } from '../travel/modes/bus';
import { Path } from '../travel/path';

const raw = gunzipSync(readFileSync('public/bus/bus.bin'));
const net = new BusNetwork(JSON.parse(readFileSync('public/bus/bus.json', 'utf8')) as BusFile, parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer));

describe('riding a bus route', () => {
  it('stands level at the start of the line, where a car park crosses above', () => {
    const p = new Path(tripRoute(net, net.trips[0]), bus.body), east = p.pose(1, 2).heading + Math.PI / 2;
    // A deck that belongs to a road across ours. Without a direction it would fit any road
    const deck = (_x: number, _y: number, dx: number, dy: number) => { const l = Math.hypot(dx, dy); return !l || Math.abs(dx * Math.sin(east) + dy * Math.cos(east)) / l > 0.8 ? 4.5 : 0; };
    for (const s of [-6, -3, 0, 3]) { expect(p.surface(s, { ground: () => 20, deck })).toBe(20); expect(p.surface(p.length - s, { ground: () => 20, deck: (x, y, dx, dy) => (Math.hypot(dx, dy) ? 0 : 4.5) })).toBe(20); }
  });
  it('keeps left of the centre line and pulls in at stops', () => {
    // Due north for 400 m on a 12 m road, stopping half way: left is west
    const n = 41, xy = Float64Array.from({ length: n * 2 }, (_, i) => (i % 2 ? (i >> 1) * 10 : 0));
    const l = laneLine({ xy, width: new Float32Array(n).fill(12), at: [0, 200, 400], level: new Uint8Array(n), names: [] });
    const x = (m: number) => l.points[Math.round(m / 4) * 2];
    expect(x(100)).toBeCloseTo(-3, 1);
    expect(x(200)).toBeLessThan(-4);
  });

  it('turns every service into a smooth, drivable path past all its stops', () => {
    for (let i = 0; i < net.trips.length; i += 9) {
      const t = net.trips[i], p = new Path(tripRoute(net, t), bus.body);
      expect(p.stops.length).toBe(t.stops.length);
      p.stops.forEach((s, k) => {
        if (k) expect(s.s).toBeGreaterThanOrEqual(p.stops[k - 1].s);
        const at = p.at(s.s + 4.4), q = net.stops[t.stops[k]];
        expect(Math.hypot(at.x - q.x, at.y - q.y)).toBeLessThan(75);
      });
      expect(p.length / 1000).toBeGreaterThan(t.km * 0.93);
    }
  });

  it('boards a regular service close by, and none out at sea', () => {
    const s = net.stops.find((x) => x.code === '04121')!, got = boardNear(net, { x: s.x, y: s.y, heading: 0 })!;
    expect(got.gap).toBeLessThan(45);
    expect(got.trip.kind).toBe('TRUNK');
    expect(boardNear(net, { x: 20000, y: -20000, heading: 0 })).toBeNull();
  });
});
