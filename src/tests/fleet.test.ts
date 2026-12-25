import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseContainer } from '../data/container';
import { Waters, type WatersMeta } from '../data/waters';
import { Sailing, between } from '../travel/fleet';
import { HULLS } from '../travel/modes/boats';
import { SHIPS, buildShip, type ShipKind } from '../travel/ships';

const read = (f: string) => readFileSync(new URL(`../../public/data/${f}`, import.meta.url));
const meta = JSON.parse(read('waters.json').toString()) as WatersMeta;
const waters = new Waters(meta, parseContainer(new Uint8Array(gunzipSync(read('waters.bin'))).buffer as ArrayBuffer));
const areaOf = (id: string) => waters.area(meta.routes.find((r) => r.id === id)!.area);

describe('ships at anchor', () => {
  it('fills the anchorages, and no boat can sail through a hull', () => {
    expect(meta.ships.length).toBeGreaterThan(60);
    for (const s of meta.ships) {
      const { length, beam } = SHIPS[s.kind as ShipKind];
      for (let t = -1; t <= 1; t += 0.1) for (const u of [-0.8, 0, 0.8]) {
        const f = t * (length - beam) * s.size, g = u * beam * s.size;
        expect(waters.at(s.x + Math.sin(s.heading) * f + Math.cos(s.heading) * g, s.y + Math.cos(s.heading) * f - Math.sin(s.heading) * g)).toBe(-1);
      }
      expect(waters.why(waters.area('sea'), s.x, s.y)).toMatch(/Ship at anchor/);
    }
  });
  it('draws hulls no larger than the water kept clear for them', () => {
    for (const kind of Object.keys(SHIPS) as ShipKind[]) {
      const g = buildShip(kind);
      g.computeBoundingBox();
      expect(g.boundingBox!.max.x).toBeLessThanOrEqual(SHIPS[kind].beam + 0.01);
      expect(-g.boundingBox!.min.z).toBeLessThanOrEqual(SHIPS[kind].length + 0.01);
      expect(g.boundingBox!.max.z).toBeLessThanOrEqual(SHIPS[kind].length * 1.01);
    }
  });
});

describe('other boats', () => {
  it('stay in the water and never touch each other', () => {
    const s = new Sailing(meta);
    let least = Infinity, slowest = 0;
    const start = s.boats.map((b) => b.s);
    for (let k = 0; k < 18000; k++) {
      s.update(0.1, null);
      if (k % 5) continue;
      for (const b of s.boats) expect(waters.clear(areaOf(b.lane.id), b.x, b.y)).toBeGreaterThan(b.hull.beam * 0.9);
      s.boats.forEach((a, i) => s.boats.slice(i + 1).forEach((b) => { if (Math.abs(a.x - b.x) < 60 && Math.abs(a.y - b.y) < 60) least = Math.min(least, between(a, a.hull, b, b.hull)); }));
    }
    s.boats.forEach((b, i) => { slowest = Math.max(slowest, b.cruise / ((b.s - start[i]) / 1800)); });
    expect(least).toBeGreaterThan(0);
    expect(slowest).toBeLessThan(1.5); // nobody is stuck behind anybody
  });
  it('stop for a boat that lies in their way', () => {
    const s = new Sailing(meta), b = s.boats[0], [x, y] = b.lane.at(b.s + 80), me = { x, y, heading: b.heading, hull: HULLS.bumboat };
    for (let k = 0; k < 900; k++) { s.update(0.1, me); expect(between(b, b.hull, me, me.hull)).toBeGreaterThan(0); }
    expect(b.speed).toBeLessThan(0.1);
  });
});
