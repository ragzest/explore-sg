import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseContainer } from '../data/container';
import { Waters, type WatersMeta } from '../data/waters';
import { Sailing, between } from '../travel/fleet';
import { HULLS } from '../travel/modes/boats';
import { Path } from '../travel/path';
import { boat } from '../travel/modes/boat';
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
  it('go round a boat that has stopped, where the water is wide enough', () => {
    for (const across of [0, Math.PI / 2]) for (const id of ['river', 'southern']) {
      const s = new Sailing(meta, (x, y) => waters.clear(areaOf(id), x, y)), b = s.boats.find((o) => o.lane.id === id)!, clear = (at: number) => { const [x, y] = b.lane.at(at); return waters.clear(areaOf(id), x, y); };
      let at = b.s + 80;
      while (clear(at) < 14) at += 5; // not under a bridge
      const [x, y] = b.lane.at(at), [nx, ny] = b.lane.at(at + 4), me = { x, y, heading: Math.atan2(nx - x, ny - y) + across, hull: HULLS.bumboat };
      let least = Infinity, dry = Infinity;
      for (let k = 0; k < 3000; k++) { s.update(0.1, me); least = Math.min(least, between(b, b.hull, me, me.hull)); dry = Math.min(dry, waters.clear(areaOf(id), b.x, b.y) - b.hull.beam * 0.9); }
      expect(least, id).toBeGreaterThan(0); expect(dry, id).toBeGreaterThan(0);
      expect(b.s, id).toBeGreaterThan(at + 40); expect(Math.abs(b.aside), id).toBeLessThan(0.1);
    }
  });
  it.each(['river', 'kallang', 'ubin', 'southern', 'hantu', 'raffles'])('never touch a boat on the guided route %s', (id) => {
    const r = meta.routes.find((q) => q.id === id)!, speed = { river: 4, kallang: 5, ubin: 6 }[id] ?? 11, hull = HULLS[r.boat];
    const path = new Path({ id, name: id, note: '', points: r.line.map((v) => v / 2), speed }, boat.body);
    let least = Infinity, where = '';
    const me = { x: 0, y: 0, heading: 0, hull };
    for (const late of [0, 40, 90, 150, 230]) { // the others are somewhere else each time
      const s = new Sailing(meta);
      for (let t = 0; t < late; t += 0.1) s.update(0.1, null);
      Object.assign(me, path.pose(0, boat.body.wheelbase)); s.clear(me);
      for (let d = 0; d < path.length; ) {
        const p = path.pose(d, boat.body.wheelbase);
        Object.assign(me, { x: p.x, y: p.y, heading: p.heading });
        s.update(0.1, me);
        for (const o of s.boats) if (Math.abs(o.x - me.x) < 60 && Math.abs(o.y - me.y) < 60) { const g = between(me, hull, o, o.hull); if (g < least) { least = g; where = `${Math.round(d)} m, ${o.lane.id}, ${late} s`; } }
        d += Math.min(p.max, speed) * 0.1;
      }
    }
    expect(least, where).toBeGreaterThan(0);
  });
});
