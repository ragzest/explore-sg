import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BusNetwork, type BusDecks, type BusFile } from '../data/bus';
import { parseContainer } from '../data/container';
import { laneLine } from '../travel/busroute';

const read = (p: string) => { const raw = gunzipSync(readFileSync(p)); return parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer); };
const roads = read('public/bus/bus.bin'), lanes = read('public/bus/lanes.bin');
const file: BusFile = JSON.parse(readFileSync('public/bus/bus.json', 'utf8'));
const decks: BusDecks = JSON.parse(readFileSync('public/bus/decks.json', 'utf8'));
const net = new BusNetwork(file, roads, lanes, decks);

describe('bus routes', () => {
  it('covers the public network', () => {
    expect(new Set(net.trips.map((t) => t.no)).size).toBeGreaterThan(550);
    expect(net.stops.length).toBeGreaterThan(5000);
  });

  it('sends single deckers on as many main services as the Ministry of Transport counted', () => {
    const single = new Set(net.trips.filter((t) => t.decks === 1).map((t) => t.no)), main = new Set(net.trips.filter((t) => t.kind === 'TRUNK').map((t) => t.no));
    for (const no of decks.reported) expect(single.has(no), no).toBe(true);
    expect(decks.likely.filter((no) => decks.reported.includes(no))).toEqual([]);
    const guessed = decks.likely.filter((no) => /^\d+$/.test(no) && main.has(no)).length;
    expect(guessed + decks.reported.length).toBe(176);
    // Long trunk services keep their double deckers
    expect(net.trips.find((t) => t.no === '190')!.decks).toBe(2);
    expect(new BusNetwork(file, roads).trips.every((t) => t.decks === 2)).toBe(true);
  });

  it('gives every trip an unbroken road that passes its stops in order', () => {
    let far = 0, all = 0;
    for (const t of net.trips) {
      const { xy, width, at } = net.path(t.id);
      expect(at.length).toBe(t.stops.length);
      expect(width.length * 2).toBe(xy.length);
      for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThanOrEqual(at[i - 1]);
      let d = 0, k = 0;
      for (let i = 0; i < xy.length; i += 2) {
        if (i) d += Math.hypot(xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1]);
        while (k < at.length && d >= at[k] - 0.01) {
          const s = net.stops[t.stops[k++]];
          all++;
          if (Math.hypot(xy[i] - s.x, xy[i + 1] - s.y) > 60) far++;
        }
      }
      expect(Math.abs(d / 1000 - t.km)).toBeLessThan(0.3 + t.km * 0.02);
    }
    expect(all).toBeGreaterThan(26000);
    expect(far / all).toBeLessThan(0.001);
  });

  it('knows the lane on nearly every road, and keeps to it without kinks', () => {
    expect(lanes.o_n.length).toBe(roads.leg_n.length);
    expect(lanes.o_off.length).toBe(Array.from(lanes.o_n).reduce((a, b) => a + b, 0));
    expect(Array.from(lanes.o_off).filter(Boolean).length / lanes.o_off.length).toBeGreaterThan(0.93);
    let kinks = 0, all = 0;
    for (const t of net.trips) {
      const { points: p } = laneLine(net.path(t.id)), way = (i: number) => Math.atan2(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);
      for (let i = 2; i < p.length / 2; i++) { all++; const d = Math.abs(way(i) - way(i - 1)); if (Math.min(d, 2 * Math.PI - d) > 1) kinks++; }
    }
    expect(kinks / all).toBeLessThan(0.00008);
  }, 20000);

  it('stands farther left at a stop than on the way there', () => {
    let first = 0, over = 0, all = 0;
    for (const n of lanes.o_n) { const at = first + n - 1; if (n > 14) { all++; if (lanes.o_off[at] > lanes.o_off[at - 9] + 5) over++; } first += n; }
    expect(over / all).toBeGreaterThan(0.55);
  });

  it('finds services by number, by stop and by place', () => {
    expect(net.find('190')[0].no).toBe('190');
    expect(net.find('orchard').length).toBeGreaterThan(5);
    const s = net.stops[net.trips[100].stops[3]];
    expect(net.near(s.x, s.y, 60).map((n) => n.trip.id)).toContain(100);
  });
});
