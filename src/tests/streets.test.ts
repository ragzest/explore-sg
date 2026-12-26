import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseContainer } from '../data/container';
import { Decks } from '../engine/decks';
import { buildRoadside } from '../engine/roadside';
import { plateName } from '../engine/sign-sizes';
import { RED, signal } from '../engine/signals';
import { STREET, buildStreets, zigzag } from '../engine/streets';
import { Terrain } from '../engine/terrain';
import { readLanes } from '../city/traffic/lanes';

const read = (f: string) => readFileSync(new URL(`../../public/data/${f}`, import.meta.url));
const bin = (f: string) => { const b = gunzipSync(read(f)); return parseContainer(new Uint8Array(b).buffer as ArrayBuffer); };
const land = new Terrain(bin('terrain.bin')), decks = new Decks(bin('decks.bin'));
// Dhoby Ghaut, where Orchard Road, Fort Canning Road and Stamford Road meet
const ox = 2250, oy = -6750, d = buildStreets(bin('streets/1_-5.bin'), land, decks, ox, oy);

/** Triangles of the ground by square of 10 m, in the order they are painted. */
const squares = new Map<string, number[]>();
{
  const { position: P, index: X } = d.ground;
  for (let t = 0; t < X.length; t += 3) {
    const xs = [0, 1, 2].map((k) => P[X[t + k] * 3]), zs = [0, 1, 2].map((k) => P[X[t + k] * 3 + 2]), sq = (v: number) => Math.floor(v / 10);
    for (let i = sq(Math.min(...xs)); i <= sq(Math.max(...xs)); i++) for (let j = sq(Math.min(...zs)); j <= sq(Math.max(...zs)); j++) { const k = `${i},${j}`, l = squares.get(k); if (l) l.push(t); else squares.set(k, [t]); }
  }
}
/** Kind of the last triangle painted at a point, or null. */
function kindAt(x: number, y: number) {
  const { position: P, index: X, aKind } = d.ground, px = x - ox, pz = oy - y;
  let kind: number | null = null;
  for (const t of squares.get(`${Math.floor(px / 10)},${Math.floor(pz / 10)}`) ?? []) {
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
  it('paints some kerbs black and white, in runs that measure true along the stone', () => {
    const { position: P, aRun: R, index: X } = d.kerbs;
    let on = 0, all = 0, mixed = 0, wrong = 0;
    for (let t = 0; t < X.length; t += 6) {
      const [a, b] = [X[t], X[t + 1]], l = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 2] - P[b * 3 + 2]);
      all += l;
      if (R[a] < 0 !== R[b] < 0) mixed++;
      else if (R[a] >= 0) { on += l; if (t % 18 === 0 && Math.abs(Math.abs(R[a] - R[b]) - l) > 0.02) wrong++; } // the face, not the top or the back of a bend
    }
    expect([mixed, wrong]).toEqual([0, 0]);
    expect(on / all).toBeGreaterThan(0.2);
    expect(on / all).toBeLessThan(0.8);
  });
  it('shortens street names as their plates do', () => {
    expect(['Bukit Timah Road', 'New Punggol Road', 'Park Lane', 'Bras Basah Road', 'Broadway'].map(plateName)).toEqual(['Bt Timah Rd', 'New Punggol Rd', 'Park Lane', 'Bras Basah Rd', 'Broadway']);
  });
});

describe('wear', () => {
  const lanes = readLanes(parseContainer(new Uint8Array(gunzipSync(readFileSync(new URL('../../public/city/traffic/lanes_1_-5.bin', import.meta.url)))).buffer as ArrayBuffer));
  const used = buildStreets(bin('streets/1_-5.bin'), land, decks, ox, oy, { nav: bin('nav/1_-5.bin'), lanes });
  it('lies on the lanes, close to the ground, for few triangles', () => {
    const { position: P, aRoad: M, index } = used.detail;
    let on = 0, all = 0, off = 0; // one expect() for all points: one for each took over 5 seconds on a busy machine
    for (let i = 0; i < M.length / 4; i++) {
      if (M[i * 4 + 3] !== 6) continue;
      off = Math.max(off, Math.abs(P[i * 3 + 1] - land.at(P[i * 3] + ox, oy - P[i * 3 + 2])));
      if (i % 40 === 0) { all++; if (kindAt(P[i * 3] + ox, oy - P[i * 3 + 2]) === STREET.ROAD) on++; }
    }
    expect(off).toBeLessThan(0.6); expect(all).toBeGreaterThan(50); expect(on / all).toBeGreaterThan(0.85);
    expect((index.length - d.detail.index.length) / 3).toBeLessThan(40000);
  });
});

describe('arrows on a bridge ramp', () => {
  it('lie on the ramp and not on the bridge that crosses above it', () => {
    // Esplanade Drive, at the foot of the bridge
    const x = 2296.2, y = -8134.5, m = buildStreets(bin('streets/1_-6.bin'), land, decks, 2250, -8250).deckMarks.position, ramp = decks.top(x, y, -0.24, -0.97, 0, (a, b) => land.at(a, b))!;
    const near = Array.from({ length: m.length / 3 }, (_, i) => i * 3).filter((i) => Math.hypot(m[i] + 2250 - x, -m[i + 2] - 8250 - y) < 1);
    expect(near.length).toBeGreaterThan(3);
    for (const i of near) expect(Math.abs(m[i + 1] - ramp)).toBeLessThan(0.3);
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
    for (let t = 0; t < 200; t++) for (const g of [0, 5, 91]) for (const phases of [[0, 1], [2, 3, 4]]) expect(phases.filter((p) => signal(t, g, p) !== RED).length).toBeLessThan(2);
  });
});

describe('zigzag lines', () => {
  it('swing in even steps, wherever the surveyed points are', () => {
    const z = zigzag([0, 0, 0.3, 0, 0.5, 0, 7, 0, 18, 0]);
    const step = Array.from({ length: z.length / 2 - 1 }, (_, k) => z[k * 2 + 2] - z[k * 2]);
    for (const s of step) expect(s).toBeCloseTo(0.9, 1);
    for (let k = 1; k < z.length / 2; k++) expect(Math.sign(z[k * 2 + 1])).toBe(-Math.sign(z[k * 2 - 1]));
  });
});
