import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { parseContainer } from '../data/container';
import type { Index } from '../data/schema';
import { Waters, type WatersMeta } from '../data/waters';
import { polygons } from '../engine/geometry';
import { between, report, type Other } from '../travel/fleet';
import { boat, WaterCourse } from '../travel/modes/boat';
import { solids, type Source } from '../travel/solids';
import { HULLS } from '../travel/modes/boats';
import { step } from '../travel/drive';
import { Path } from '../travel/path';
import type { Context } from '../travel/types';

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

describe('water names and reasons', () => {
  it('names the water and says why it is closed', () => {
    expect(waters.name(marina, 1810, -8040)).toBe('Singapore River');
    expect(waters.name(sea, 15000, 3900)).toBe('Serangoon Harbour');
    expect(waters.why(sea, -12400, -17900)).toBe('Military waters, keep clear');
    expect(waters.why(sea, 12000, -15000)).toBe('Edge of Singapore waters');
  });
});

/** What the boat mode asks of the app, read from disk. */
vi.stubGlobal('fetch', (u: string) => Promise.resolve(new Response(new Uint8Array(read(u)))));
const ctx = { index, url: (p: string) => p, ground: () => 0 } as unknown as Context;

describe('boat routes', () => {
  it('stay in the water from end to end, as they are really sailed', async () => {
    const routes = await boat.routes!(ctx);
    expect(routes.length).toBe(6);
    for (const [i, r] of routes.entries()) {
      const path = new Path(r, boat.body), { area: id, boat: kind } = waters.meta.routes[i], area = waters.area(id);
      for (let s = 0; s <= path.length; s += 2) {
        const p = path.pose(s, boat.body.wheelbase);
        expect(waters.clear(area, p.x, p.y), `${r.id} at ${s} m`).toBeGreaterThan(1.5);
        // Bow and stern may lean over a metre of the safety margin in a tight bend, never more
        if (s > 10 && s < path.length - 10) expect(waters.gap(area, p, HULLS[kind]), `${r.id} hull at ${s} m`).toBeGreaterThan(-1.9);
        if (area === sea && onLand(p.x, p.y)) throw new Error(`${r.id} crosses land at ${s} m`);
      }
      expect(path.length / 1000).toBeCloseTo(waters.meta.routes[i].km, 0);
    }
  });
});

describe('free sailing', () => {
  it('keeps the boat in the water however it is steered', async () => {
    const r = random(11), course = new WaterCourse(ctx);
    let sailed = 0;
    for (const place of waters.meta.places) {
      const at = (await course.place(place.x, place.y, r() * 6))!, area = waters.at(at.x, at.y), kind = place.id === 'changi' || place.id === 'ubin' ? 'bumboat' as const : waters.meta.areas[area].boat;
      const craft = { ...at, speed: 0, steer: 0, side: 0 };
      let steer = 0, worst = 0;
      for (let i = 0; i < 6000; i++) {
        if (i % 70 === 0) steer = Math.round(r() * 2 - 1);
        const x = craft.x, y = craft.y;
        step(craft, { throttle: 1, brake: 0, steer }, boat.body, course, 0.05);
        const d = Math.hypot(craft.x - x, craft.y - y);
        sailed += d;
        expect(d, 'no jumps').toBeLessThan(6);
        if (waters.clear(area, craft.x, craft.y) < HULLS[kind].beam - 1e-6) throw new Error(`${place.id}: aground at ${craft.x}, ${craft.y}`);
        if (area === sea && onLand(craft.x, craft.y)) throw new Error(`${place.id}: on land`);
        worst = Math.min(worst, waters.gap(area, craft, HULLS[kind]));
      }
      expect(worst, `${place.id}: hull over the bank`).toBeGreaterThan(-2.5);
    }
    expect(sailed / 1000).toBeGreaterThan(20);
  });
  it('stops the traveller at a boat on the shared list, but not at other things there', async () => {
    const course = new WaterCourse(ctx), at = (await course.place(2430, -8090, 0.4))!, hull = HULLS.bumboat;
    const spot = { x: at.x + Math.sin(at.heading) * 40, y: at.y + Math.cos(at.heading) * 40, heading: at.heading + 1, hull, kind: 'bumboat', speed: 0 } as unknown as Other;
    const sail = () => { let p = { ...at }, gap = Infinity; for (let k = 0; k < 120; k++) { const m = course.move(p, { x: p.x + Math.sin(at.heading) * 0.5, y: p.y + Math.cos(at.heading) * 0.5, heading: at.heading }); p = { ...p, x: m.x, y: m.y }; solids.refresh(p.x, p.y); gap = Math.min(gap, between(p, hull, spot, hull)); } return { gap, far: Math.hypot(p.x - at.x, p.y - at.y) }; };
    const there = report([spot]), car: Source = (_x, _y, _r, see) => there(_x, _y, _r, (m) => see({ ...m, kind: 'car' })); // on a bridge overhead
    solids.moving.add(car);
    expect(sail().far).toBeGreaterThan(55);
    solids.moving.delete(car); solids.moving.add(there); solids.refresh(at.x, at.y);
    const r = sail();
    expect(r.gap).toBeGreaterThanOrEqual(0); expect(r.far).toBeGreaterThan(20); expect(r.far).toBeLessThan(40);
    solids.moving.delete(there); solids.refresh(at.x, at.y);
  });
  it('slides along a bank instead of sticking to it', async () => {
    const course = new WaterCourse(ctx), at = (await course.place(2430, -8090, 0))!, craft = { ...at, heading: 0.4, speed: 5, steer: 0, side: 0 };
    let last = 0;
    for (let i = 0; i < 1200; i++) { const x = craft.x, y = craft.y; step(craft, { throttle: 1, brake: 0, steer: 0 }, boat.body, course, 0.05); if (i > 1000) last += Math.hypot(craft.x - x, craft.y - y); }
    expect(last).toBeGreaterThan(5);
  });
});
