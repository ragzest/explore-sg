import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseContainer } from '../data/container';
import type { Index } from '../data/schema';
import { Course, Waters, type Pose, type WatersMeta } from '../data/waters';
import { polygons } from '../engine/geometry';

const read = (f: string) => readFileSync(new URL(`../../public/data/${f}`, import.meta.url));
const bin = (f: string) => { const b = gunzipSync(read(f)); return parseContainer(new Uint8Array(b).buffer as ArrayBuffer); };
const waters = new Waters(JSON.parse(read('waters.json').toString()) as WatersMeta, bin('waters.bin'));
const index = JSON.parse(read('index.json').toString()) as Index;
const overview = bin('overview.bin');
const sea = waters.area('sea'), marina = waters.area('marina');

/** Every drawn land polygon of Singapore and its neighbours, with its box. */
const land: { ring: ArrayLike<number>; box: number[] }[] = [];
for (const { i, flat, ends } of polygons(overview, 'a', 1)) {
  if (overview.a_kind[i] > 1) continue;
  const ring = Array.from(flat).slice(0, ends[0] * 2), box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k < ring.length; k += 2) { box[0] = Math.min(box[0], ring[k]); box[1] = Math.min(box[1], ring[k + 1]); box[2] = Math.max(box[2], ring[k]); box[3] = Math.max(box[3], ring[k + 1]); }
  land.push({ ring, box });
}
function onLand(x: number, y: number) {
  return land.some(({ ring, box }) => {
    if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) return false;
    let inside = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) if (ring[i + 1] > y !== ring[j + 1] > y && x < ((ring[j] - ring[i]) * (y - ring[i + 1])) / (ring[j + 1] - ring[i + 1]) + ring[i]) inside = !inside;
    return inside;
  });
}
function random(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }

describe('navigable water', () => {
  it('has the waters boats use, and no others', () => {
    expect(waters.at(6000, -9000)).toBe(sea);                    // off East Coast Park
    expect(waters.at(2550, -8300)).toBe(marina);                 // Marina Bay
    for (const [x, y] of [[-3849, 854], [-19073, 1532], [23419, 6162], [0, 0]]) expect(waters.at(x, y)).toBe(-1); // Upper Peirce, Poyan, Tekong, dry land
    expect(waters.at(-12400, -17900)).toBe(-1);                  // live firing area off Pulau Sudong
  });
  it('keeps the sea off the drawn land', () => {
    const r = random(7), a = waters.meta.areas[sea];
    let wet = 0;
    for (let i = 0; i < 40000; i++) {
      const x = a.x0 + r() * a.w * a.cell, y = a.y1 - r() * a.h * a.cell;
      if (waters.clear(sea, x, y) <= 0) continue;
      wet++;
      if (onLand(x, y)) throw new Error(`navigable land at ${x}, ${y}`);
    }
    expect(wet).toBeGreaterThan(5000);
  });
  it('finds the nearest water to a place on land', () => {
    const mbs = index.landmarks.find((l) => l.id === 'mbs')!, p = waters.nearest(mbs.x, mbs.y, 10);
    expect(p.area).toBe(marina);
    expect(Math.hypot(p.x - mbs.x, p.y - mbs.y)).toBeLessThan(400);
    expect(waters.clear(p.area, p.x, p.y)).toBeGreaterThanOrEqual(10);
  });
});

describe('boat routes', () => {
  it('stay in the water from end to end', () => {
    for (const r of waters.meta.routes) {
      const c = new Course(r), area = waters.area(r.area);
      for (let s = 0; s <= c.length; s += 2) {
        const p = c.at(s);
        expect(waters.clear(area, p.x, p.y), `${r.id} at ${s} m`).toBeGreaterThan(1.5);
        if (area === sea && onLand(p.x, p.y)) throw new Error(`${r.id} crosses land at ${s} m`);
      }
      expect(c.length / 1000).toBeCloseTo(r.km, 0);
      expect(r.stops[r.stops.length - 1][1]).toBeCloseTo(c.length, -2);
    }
  });
});

describe('free sailing', () => {
  it('never puts any part of the hull ashore, however it is steered', () => {
    const r = random(11), hull = { length: 6, beam: 2.2 };
    for (const place of waters.meta.places) {
      const area = waters.area(place.area);
      let p: Pose = { x: place.x, y: place.y, heading: r() * 7 }, turn = 0, tries = 0;
      while (waters.fits(area, p, hull) <= 0 && tries++ < 50) p.heading += 0.13;
      expect(waters.fits(area, p, hull), place.id).toBeGreaterThan(0);
      for (let i = 0; i < 1500; i++) {
        if (i % 40 === 0) turn = (r() - 0.5) * 0.12;
        const h = p.heading + turn, q = waters.move(area, p, { x: p.x + Math.sin(h) * 4, y: p.y + Math.cos(h) * 4, heading: h }, hull);
        p = { x: q.x, y: q.y, heading: q.heading };
        if (waters.fits(area, p, hull) <= 0) throw new Error(`${place.id}: aground at ${p.x}, ${p.y}`);
        if (area === sea && onLand(p.x, p.y)) throw new Error(`${place.id}: on land at ${p.x}, ${p.y}`);
      }
    }
  });
});
