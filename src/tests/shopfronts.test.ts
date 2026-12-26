import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Builder } from '../city/build';
import { AWNING, BLADE, BLIND, DEEP, GOODS, HIGH, LOW, MORE, STEP, TABLES, doorOf, front, standing, tablesOf, type Front } from '../city/shopfronts/front';
import { diners } from '../city/hawkers/hall';
import { parseContainer } from '../data/container';

const DIR = 'public/city/shopfronts/';
const read = (f: string) => { const b = readFileSync(DIR + f), u = b[0] === 0x1f ? gunzipSync(b) : b; return parseContainer(new Uint8Array(u).buffer); };
const tiles = readdirSync(DIR).filter((f) => /^-?\d+_-?\d+\.bin$/.test(f));
const bays = (f: string, floor: number): Front[] => { const s = read(f); return Array.from(s.p_kind, (kind, i) => ({ x: s.p_xy[i * 2] / 40, y: s.p_xy[i * 2 + 1] / 40, heading: (s.p_dir[i] / 256) * Math.PI * 2, kind, slot: s.p_slot[i], own: (s.p_own[i] + 0.5) / 101, wide: s.p_wide[i] / 20, wall: s.p_wall[i], floor, opening: 2.45 })); };
const bay = (over: Partial<Front>): Front => ({ x: 0, y: 0, heading: 0, kind: 0, slot: 23, own: 0.505, wide: 5, wall: 1, floor: 0, opening: 2.45, ...over });
const drawn = (f: Front, near = true) => { const b = new Builder(0, 0), extra = front(b, f, near), m = b.mesh(null as never); m.geometry.computeBoundingBox(); return { size: b.size, box: m.geometry.boundingBox!, extra }; };

describe('shopfronts', () => {
  it('stays within the triangles that a block of 500 m may use', () => {
    const blocks = tiles.flatMap((f) => { const m = new Map<string, Front[]>(); for (const b of bays(f, 0.5)) { const k = `${Math.floor(b.x / 500)}_${Math.floor(b.y / 500)}`; if (!m.has(k)) m.set(k, []); m.get(k)!.push(b); } return [...m.values()]; });
    const full = blocks.sort((a, b) => b.length - a.length).slice(0, 4);
    const count = (near: boolean) => Math.max(...full.map((list) => { const b = new Builder(0, 0); for (const f of list) front(b, f, near); return b.size; }));
    const near = count(true), far = count(false);
    if (process.env.SHOW) console.log(near, far);
    expect(near).toBeLessThan(70_000); expect(far).toBeLessThan(25_000);
  });
  it('keeps the way in free and stays on the step', () => {
    for (let k = 0; k < 101; k += 5) {
      const f = bay({ own: (k + 0.5) / 101 }), door = doorOf(f);
      expect(Math.abs(door)).toBeLessThan(f.wide / 2 - 0.18);
      const { box } = drawn({ ...f, kind: GOODS });
      if (box.isEmpty()) continue;
      expect(-box.min.z).toBeLessThan(DEEP); expect(box.min.y).toBeGreaterThanOrEqual(0);
    }
  });
  it('puts nothing where the floor is out of reach', () => {
    expect(standing(bay({ floor: LOW }))).toBe(0);
    expect(standing(bay({ floor: 0.4 }))).toBeNull();
    expect(standing(bay({ floor: 0.4, kind: STEP }))).toBe(0.4);
    expect(standing(bay({ floor: HIGH + 0.1, kind: STEP }))).toBe(0);      // the wall shader opens the shop down to the pavement
    expect(standing(bay({ floor: 3.5, kind: STEP }))).toBeNull();
    expect(standing(bay({ floor: -0.5, kind: STEP }))).toBeNull();
    expect(drawn(bay({ floor: 4, kind: GOODS | TABLES | STEP })).size).toBe(0);
  });
  it('hangs awnings above head height and makes tables solid', () => {
    expect(drawn(bay({ kind: AWNING })).box.min.y).toBeGreaterThan(1.75);
    expect(drawn(bay({ kind: TABLES, slot: 0 })).extra).toHaveLength(2);
  });
  it('hangs signs and blinds of shophouses over the heads of people', () => {
    const { box } = drawn(bay({ kind: BLADE | BLIND, opening: 3.05, slot: 4 }));
    expect(box.min.y).toBeGreaterThan(1.7); expect(-box.min.z).toBeLessThan(0.95);
    expect(drawn(bay({ kind: BLADE })).box.min.y).toBeGreaterThan(3.8);
  });
  it('seats people at the tables, facing them', () => {
    const f = bay({ kind: TABLES | MORE, slot: 0, heading: 1, x: 5, y: 7 }), tables = tablesOf(f), eat = tables.flatMap((t) => diners(t, 3).map((g) => ({ t, g })));
    expect(tables).toHaveLength(4); expect(eat.length).toBeGreaterThan(0);
    expect(drawn(f).extra.map((s) => s.x)).toEqual(tables.map((t) => t.x));
    for (const { t, g } of eat) {
      const d = Math.hypot(t.x - g.x, t.y - g.y);
      expect(d).toBeCloseTo(0.82, 2); expect((Math.sin(g.heading) * (t.x - g.x) + Math.cos(g.heading) * (t.y - g.y)) / d).toBeCloseTo(1, 3);
    }
  });
});
