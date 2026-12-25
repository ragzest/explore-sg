import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { stations } from '../city/stations';
import { parseContainer } from '../data/container';

const s = parseContainer(new Uint8Array(gunzipSync(readFileSync(new URL('../../public/city/stations/stations.bin', import.meta.url)))).buffer as ArrayBuffer);
const all = stations(s), names = JSON.parse(new TextDecoder().decode(s.names as Uint8Array)) as [string, string[]][];
const find = (name: string) => all[names.findIndex((n) => n[0] === name)];

describe('stations', () => {
  it('names every station', () => {
    expect(names.length).toBe(all.length);
    for (const n of ['Ang Mo Kio', 'Jurong East', 'Pasir Ris', 'Expo', 'Petir', 'Sengkang', 'Punggol']) expect(find(n), n).toBeDefined();
    for (const n of ['Dhoby Ghaut', 'Bishan', 'Orchard', 'Bugis']) expect(find(n), n).toBeUndefined();
  });
  it('gives each platform room for people and keeps it inside the station', () => {
    all.forEach((t, k) => {
      expect(t.plats.length, names[k][0]).toBeGreaterThan(0);
      for (const p of t.plats) t.axis.forEach((_, i) => {
        expect(p.hi[i] - p.lo[i], names[k][0]).toBeGreaterThan(2);
        expect(p.lo[i], names[k][0]).toBeGreaterThanOrEqual(t.lo[i] - 0.1);
        expect(p.hi[i], names[k][0]).toBeLessThanOrEqual(t.hi[i] + 0.1);
      });
    });
  });
  it('has the platforms that the real stations have', () => {
    expect(find('Aljunied').plats.length).toBe(1);
    expect(find('Canberra').plats.length).toBe(2);
    expect(find('Dover').plats.length).toBe(2);
    expect(find('Jurong East').plats.length).toBe(3);
  });
});
