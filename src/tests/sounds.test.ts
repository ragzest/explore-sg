import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { approach, calls, fade, field, hornbill, hours, loudest, mix, passing, side } from '../city/sounds/mix';
import { parseContainer } from '../data/container';

const map = parseContainer(new Uint8Array(gunzipSync(readFileSync(new URL('../../public/city/sounds/map.bin', import.meta.url)))).buffer as ArrayBuffer), at = field(map);
const DAY = 0, DUSK = 0.3, NIGHT = 1;
// Scene metres: a treetop walk in MacRitchie, East Coast beach, Raffles Place, Ang Mo Kio
const FOREST = at(-2339, 118), BEACH = at(8534, -6720), CITY = at(2023, -8396), HEARTLAND = at(1411, 1025);

describe('sounds of the surroundings', () => {
  it('put the right sounds in the right part of the island', () => {
    expect(FOREST.forest).toBeGreaterThan(0.9);
    expect(mix(FOREST, DUSK).cicadas).toBeGreaterThan(10 * mix(HEARTLAND, DUSK).cicadas);
    expect(mix(FOREST, DAY).road).toBeLessThan(mix(HEARTLAND, DAY).road / 2);
    expect(BEACH.sea).toBeGreaterThan(0.2);
    expect(mix(CITY, DAY).waves).toBe(0);
    expect(CITY.shops).toBeGreaterThan(0.8);
  });
  it('change with the time of day', () => {
    for (const n of [0, 0.15, 0.3, 0.6, 1]) { const h = hours(n); expect(h.day + h.dusk + h.night).toBeCloseTo(1); expect(Math.min(h.day, h.dusk, h.night)).toBeGreaterThanOrEqual(0); }
    expect(hours(DUSK).dusk).toBe(1);
    expect(calls(FOREST, DAY).nightjar).toBe(0);
    expect(calls(FOREST, NIGHT).nightjar).toBeGreaterThan(0.5);
    expect(calls(HEARTLAND, NIGHT).myna).toBe(0);
    expect(mix(HEARTLAND, NIGHT).road).toBeLessThan(mix(HEARTLAND, DAY).road);
  });
  it('put hornbills where NParks says they live', () => {
    const list = map.hornbills as Int32Array, many = (x: number, y: number, night = DAY) => calls(at(x, y), night, hornbill(list, x, y)).hornbill;
    expect(many(list[0], list[1])).toBeGreaterThan(0.4); // Pulau Ubin
    expect(many(-2339, 118)).toBeGreaterThan(0);
    expect(many(-2339, 118)).toBeLessThan(many(list[0], list[1]));
    expect(many(8534, -6720)).toBe(0);
    expect(many(list[0], list[1], NIGHT)).toBe(0);
  });
  it('come from the side they are on and fade with distance', () => {
    expect(side(Math.PI / 2, 0)).toBeGreaterThan(0.8);
    expect(side(Math.PI / 2, Math.PI)).toBeLessThan(-0.8);
    expect(fade(5, 10, 100)).toBeGreaterThan(0.99);
    expect(fade(50, 10, 100)).toBeLessThan(0.2);
    expect(fade(100, 10, 100)).toBe(0);
  });
  it('hear only trains that move above ground', () => {
    const t = { x: 30, y: 0, up: 9, speed: 18, underground: false };
    expect(loudest([{ ...t, x: 200 }, t], 0, 0)!.level).toBeGreaterThan(0.5);
    expect(loudest([{ ...t, underground: true }, { ...t, speed: 0 }, { ...t, x: 900 }], 0, 0)).toBeNull();
  });
  it('hear each vehicle by what it is', () => {
    const car = { x: 5, y: 0, heading: 0, w: 1.9, l: 4.6, z0: 0, z1: 1.4, id: 1, kind: 'car' as const, speed: 14 };
    expect(passing(car, 0, 0)!.sound).toBe('tyres');
    expect(passing({ ...car, l: 8 }, 0, 0)!.sound).toBe('diesel');
    expect(passing({ ...car, kind: 'cycle' }, 0, 0)!.sound).toBe('motorbike');
    expect(passing({ ...car, kind: 'cycle', speed: 5 }, 0, 0)).toBeNull();
    expect(passing({ ...car, parked: true }, 0, 0)).toBeNull();
    expect(passing({ ...car, id: 'me' }, 0, 0)).toBeNull();
    expect(passing({ ...car, x: 60 }, 0, 0)!.level).toBeLessThan(passing(car, 0, 0)!.level / 5);
    // It sounds higher as it comes and lower once it has gone by
    expect(passing({ ...car, y: -30 }, 0, 0)!.rate).toBeGreaterThan(passing({ ...car, y: 30 }, 0, 0)!.rate * 1.05);
  });
  it('change when it rains', () => {
    expect(mix(HEARTLAND, DAY).rain).toBe(0);
    expect(mix(HEARTLAND, DAY, 1).rain).toBeGreaterThan(0.4);
    expect(mix(HEARTLAND, DAY, 1).road).toBeGreaterThan(mix(HEARTLAND, DAY).road);
    expect(calls(HEARTLAND, DAY, 0, 1).myna).toBe(0);
    expect(calls(HEARTLAND, NIGHT, 0, 1).bullfrog).toBeGreaterThan(calls(HEARTLAND, NIGHT).bullfrog);
  });
  it('let planes pass only near a runway and its approach', () => {
    const r = map.runways as Int32Array, all = Array.from({ length: r.length / 4 }, (_, i) => r.subarray(i * 4, i * 4 + 4));
    expect(all.length).toBeGreaterThanOrEqual(7);
    expect(all.some((q) => approach(-6500, -2400, q))).toBe(false); // Clementi
    expect(all.some((q) => approach(16769, -2591, q))).toBe(true); // Changi
    const p = approach(0, -3000, [0, 0, 0, 4000])!;
    expect(p.along).toBe(3000); expect(p.height).toBeCloseTo(172, 0);
  });
});
