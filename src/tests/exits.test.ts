import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { entrances, walls } from '../city/exits';
import { parseContainer } from '../data/container';

const root = new URL('../../public/city/exits/', import.meta.url), read = (f: string) => parseContainer(new Uint8Array(gunzipSync(readFileSync(new URL(f, root)))).buffer as ArrayBuffer);
const s = read('entrances.bin'), all = entrances(s);

describe('exits', () => {
  it('leaves a gap in the wall for each door', () => {
    const door = (x: number) => ({ at: [x, 0] as [number, number], out: [0, -1] as [number, number], half: 1 });
    expect(walls([0, 0], [10, 0], [])).toEqual([[0, 1]]);
    expect(walls([0, 0], [10, 0], [door(5)])).toEqual([[0, 0.4], [0.6, 1]]);
    expect(walls([0, 0], [10, 0], [door(1), door(9)])).toEqual([[0.2, 0.8]]);
    expect(walls([0, 3], [10, 3], [door(5)])).toEqual([[0, 1]]);
  });
  it('gives every entrance a door in one of its walls', () => {
    expect(all.length).toBeGreaterThan(250);
    for (const { ring, doors } of all) {
      expect(ring.length).toBeGreaterThan(2);
      expect(doors.length).toBeGreaterThan(0);
      for (const d of doors) {
        const cut = ring.some((a, i) => { const w = walls(a, ring[(i + 1) % ring.length], [d]); return w.length !== 1 || w[0][0] > 0 || w[0][1] < 1; });
        expect(cut, `${d.at}`).toBe(true);
      }
    }
  });
  it('draws each entrance once and labels every exit', () => {
    const text = JSON.parse(new TextDecoder().decode(s.text as Uint8Array)) as { stations: [string, string[]][]; codes: string[] }, drawn: number[] = [];
    let count = 0;
    for (const f of readdirSync(root).filter((n) => /^-?\d+_-?\d+\.bin$/.test(n))) {
      const t = read(f);
      t.p_ring.forEach((r, i) => { if (r < 65535) drawn.push(r); count++; expect(text.stations[t.p_station[i]]).toBeDefined(); expect(text.codes[t.p_code[i]]).toMatch(/^([A-Z]|\d+)$/); });
    }
    expect(count).toBe(624);
    expect(drawn.sort((a, b) => a - b)).toEqual(all.map((_, i) => i));
  });
});
