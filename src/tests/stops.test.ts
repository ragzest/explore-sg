import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../city/sheet', () => ({ CELL: { map: [0, 0, 1, 1], notices: [0, 0, 1, 1], blooms: [0, 0, 1, 1] }, PLAIN: [0, 0, 0, 0], sheet: () => new Promise(() => {}) }));
import { distant, FLOOR, gap, LONG, mast, seats, shelter } from '../travel/shelter';
import { spot, type Place } from '../travel/stops';

const places: Record<string, Place> = JSON.parse(readFileSync('public/bus/shelters.json', 'utf8'));
const stops: [string][] = JSON.parse(readFileSync('public/bus/bus.json', 'utf8')).stops;

describe('bus stops', () => {
  it('has a place for every stop, and a roof at nearly all of them', () => {
    expect(stops.filter(([code]) => !places[code])).toEqual([]);
    expect(stops.filter(([code]) => places[code][0] > 0).length / stops.length).toBeGreaterThan(0.95);
  });

  it('keeps every shelter light enough to draw several of them', () => {
    for (const size of [1, 2, 3]) expect(shelter(size).getAttribute('position').count / 3).toBeLessThan(5200);
    expect(distant().getAttribute('position').count / 3).toBeLessThan(150);
    expect(mast().getAttribute('position').count / 3).toBeLessThan(150);
  });

  it('gives those who wait a place of their own under the roof, on a seat or clear of it', () => {
    for (const size of [1, 2, 3]) for (let id = 0; id < 400; id++) {
      const all = [0, 1, 2, 3, 4, 5].map((k) => spot(id, k, size));
      all.forEach((a, i) => {
        expect(Math.abs(a.z)).toBeLessThan(LONG[size] / 2);
        if (a.sits) expect(Math.min(...seats(size).map((z) => Math.abs(z - a.z)))).toBeLessThan(0.7);
        else { expect(a.x).toBeLessThan(0.55); expect(a.x).toBeGreaterThan(-0.8); }
        for (const b of all.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.28);
      });
    }
  });

  it('lets them walk to the bus between two bollards', () => {
    for (const size of [1, 2, 3]) {
      const p = shelter(size).getAttribute('position');
      for (let door = -8; door < 8; door += 0.7) {
        const z = gap(door, size);
        for (let i = 0; i < p.count; i++) if (p.getX(i) < -0.75 && p.getY(i) > FLOOR + 0.1 && p.getY(i) < 2) expect(Math.abs(p.getZ(i) - z)).toBeGreaterThan(0.4);
      }
    }
  });
});
