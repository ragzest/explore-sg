import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BusNetwork, type BusBerths, type BusFile } from '../data/bus';
import { parseContainer } from '../data/container';
import { board, queue } from '../city/tunnels/berths';
import { berthServices, tripRoute } from '../travel/busroute';

const read = (p: string) => { const raw = gunzipSync(readFileSync(p)); return parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer); };
const berths: BusBerths = JSON.parse(readFileSync('public/bus/berths.json', 'utf8'));
const net = Object.assign(new BusNetwork(JSON.parse(readFileSync('public/bus/bus.json', 'utf8')) as BusFile, read('public/bus/bus.bin'), read('public/bus/lanes.bin')), { berths });

/** Where a route's bus stands at a stop. */
function stand(points: Float64Array, at: number) {
  let d = 0;
  for (let i = 2; i < points.length; i += 2) {
    const dx = points[i] - points[i - 2], dy = points[i + 1] - points[i - 1], l = Math.hypot(dx, dy);
    if (d + l >= at) return [points[i - 2] + (dx * (at - d)) / l, points[i - 1] + (dy * (at - d)) / l];
    d += l;
  }
  return [points[points.length - 2], points[points.length - 1]];
}

describe('berths in indoor interchanges', () => {
  it('has room for a bus and its passengers at each', () => {
    expect(Object.keys(berths).length).toBeGreaterThanOrEqual(12);
    for (const l of Object.values(berths)) for (const [, , , deep] of l) expect(deep).toBeGreaterThanOrEqual(2);
  });

  it('names the services on the signs of the berths they leave from', () => {
    let named = 0;
    for (const code of Object.keys(berths)) {
      const l = berthServices(net, code);
      expect(l.length).toBe(berths[code].length);
      for (const s of l) { named += s.length; expect(new Set(s).size).toBe(s.length); for (const no of s) expect(net.trips.some((t) => t.no === no && net.stops[t.stops[0]].code === code)).toBe(true); }
    }
    expect(named).toBeGreaterThan(120);
  });

  it('sends services that begin or end there to a berth, and keeps their stops in order', () => {
    const got: Record<string, [number, number]> = {};
    for (const t of net.trips) {
      const codes = t.stops.map((s) => net.stops[s].code);
      if (!codes.some((c) => berths[c])) continue;
      const r = tripRoute(net, t);
      for (let i = 1; i < r.stops!.length; i++) expect(r.stops![i].at).toBeGreaterThan(r.stops![i - 1].at);
      codes.forEach((c, i) => {
        if (!berths[c]) return;
        const [x, y] = stand(r.points as Float64Array, r.stops![i].at), n = (got[`${c} ${i ? (i === codes.length - 1 ? 'end' : 'mid') : 'start'}`] ??= [0, 0]);
        n[1]++;
        if (berths[c].some((b) => Math.hypot(b[0] - x, b[1] - y) < 0.8)) n[0]++;
      });
    }
    const sum = (end: string) => Object.entries(got).filter(([k]) => k.endsWith(end)).reduce(([a, b], [, [c, d]]) => [a + c, b + d], [0, 0]);
    // Some services begin or end on a road outside the hall, as at Yishun, Ang Mo Kio and Serangoon. These numbers only go up
    expect(sum('start')[0]).toBeGreaterThanOrEqual(140);
    expect(sum('end')[0]).toBeGreaterThanOrEqual(144);
  });

  it('lets the queue get on and leaves those on the bench', () => {
    let on = 0;
    for (const l of Object.values(berths)) for (const [i, [x, y, heading, deep]] of l.entries()) {
      const b = { code: '', no: i + 1, x, y, heading, deep, down: 0 }, all = queue(b, 0), late = board(b, 0, 12);
      expect(late.every((g) => g.pose === 'sit')).toBe(true);
      on += all.length - late.length;
      // Nobody stands where the bus is
      for (const g of all) expect(Math.cos(heading) * (x - g.x) + Math.sin(heading) * (g.y - y)).toBeGreaterThan(1.9);
    }
    expect(on).toBeGreaterThan(100);
  });
});
