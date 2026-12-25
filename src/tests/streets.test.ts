import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseContainer } from '../data/container';
import { Decks } from '../engine/decks';
import { buildRoadside } from '../engine/roadside';
import { RED, signal } from '../engine/signals';
import { STREET, buildStreets } from '../engine/streets';
import { Terrain } from '../engine/terrain';

const read = (f: string) => readFileSync(new URL(`../../public/data/${f}`, import.meta.url));
const bin = (f: string) => { const b = gunzipSync(read(f)); return parseContainer(new Uint8Array(b).buffer as ArrayBuffer); };
const land = new Terrain(bin('terrain.bin')), decks = new Decks(bin('decks.bin'));
// Dhoby Ghaut, where Orchard Road, Fort Canning Road and Stamford Road meet
const ox = 2250, oy = -6750, d = buildStreets(bin('streets/1_-5.bin'), land, decks, ox, oy);

/** Kind of the last triangle painted at a point, or null. */
function kindAt(x: number, y: number) {
  const { position: P, index: X, aKind } = d.ground, px = x - ox, pz = oy - y;
  let kind: number | null = null;
  for (let t = 0; t < X.length; t += 3) {
    const [a, b, c] = [X[t] * 3, X[t + 1] * 3, X[t + 2] * 3];
    const side = (p: number, q: number) => (P[q] - P[p]) * (pz - P[p + 2]) - (P[q + 2] - P[p + 2]) * (px - P[p]);
    const s = [side(a, b), side(b, c), side(c, a)];
    if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) kind = aKind[X[t]];
  }
  return kind;
}

describe('street surfaces', () => {
  it('covers the junction with road and the corners with paving', () => {
    expect(kindAt(1737, -6927)).toBe(STREET.ROAD);
    expect(kindAt(1646, -6919)).toBe(STREET.ROAD);
    expect([STREET.PATH, STREET.PAVEMENT]).toContain(kindAt(1700, -6937)); // beside Fort Canning Road
    expect(kindAt(1720, -6850)).not.toBe(STREET.ROAD); // inside the building block
  });
  it('faces every surface up', () => {
    const { position: P, index: X } = d.ground;
    let down = 0;
    for (let t = 0; t < X.length; t += 3) {
      const [a, b, c] = [X[t] * 3, X[t + 1] * 3, X[t + 2] * 3];
      if ((P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]) < -1e-3) down++;
    }
    expect(down).toBe(0);
  });
  it('lays markings and kerbs on the ground, and deck markings above it', () => {
    const above = (P: Float32Array | Uint32Array | Int8Array | Uint8Array) => Array.from({ length: P.length / 3 }, (_, i) => P[i * 3 + 1] - land.at(P[i * 3] + ox, oy - P[i * 3 + 2]));
    expect(Math.max(...above(d.marks.position).slice(0, 60000).map(Math.abs))).toBeLessThan(0.05);
    expect(Math.max(...above(d.kerbs.position).slice(0, 60000))).toBeLessThan(0.4);
    const high = above(d.deckMarks.position);
    expect(high.filter((h) => h > 1).length / high.length).toBeGreaterThan(0.6);
  });
});

describe('beside the road', () => {
  const r = buildRoadside(bin('roadside/1_-5.bin'), land, decks, ox, oy);
  it('stands lamps and lights on the ground', () => {
    expect(r.lamps.reduce((n, l) => n + l.n, 0)).toBeGreaterThan(300);
    for (const l of r.lamps) for (let i = 0; i < l.n; i++) {
      const [x, h, z] = l.at.subarray(i * 4);
      expect(h - land.at(x + ox, oy - z)).toBeGreaterThan(-3);
      expect(h - land.at(x + ox, oy - z)).toBeLessThan(22);
    }
    expect(r.heads.n).toBeGreaterThan(50);
  });
  it('names real streets on its name plates', () => { expect(r.names).toEqual(expect.arrayContaining(['Orchard Road', 'Bencoolen Street', 'Fort Canning Road'])); });
  it('never shows green both ways', () => {
    for (let t = 0; t < 200; t++) for (const g of [0, 5, 91]) expect(signal(t, g, 0) !== RED && signal(t, g, 1) !== RED).toBe(false);
  });
});
