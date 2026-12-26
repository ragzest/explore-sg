import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseContainer } from '../data/container';
import { STYLE, type BuildingMeta, type Index, type SearchEntry } from '../data/schema';
import { SearchIndex, normalise, slip, type Addresses } from '../search';
import { toLatLon } from '../data/svy21';
import { Decks } from '../engine/decks';
import { chunks, dense, ground, packedLines, ribbons } from '../engine/geometry';
import { PART, estate } from '../engine/estate';
import { ROOM, lobbySide, room } from '../engine/facades-hdb';
import { fittings } from '../engine/fittings';
import { FACE, blockNumbers, extrude, footing, kin, runs } from '../engine/solids';
import { Terrain } from '../engine/terrain';

const read = (f: string) => readFileSync(new URL(`../../public/data/${f}`, import.meta.url));
const json = <T>(f: string) => JSON.parse(read(f).toString()) as T;
const bin = (f: string) => { const b = gunzipSync(read(f)); return parseContainer(new Uint8Array(b).buffer as ArrayBuffer); };
const index = { ...json<Index>('index.json'), stations: json<Index['stations']>('stations.json') };
const search = new SearchIndex(index, json<SearchEntry[]>('search.json'), json<Addresses>('addresses.json'));

describe('coordinates', () => {
  it('turns SVY21 metres back into latitude and longitude', () => {
    const [lat, lon] = toLatLon(28001.642, 38744.572);
    expect(lat).toBeCloseTo(1.366666, 5);
    expect(lon).toBeCloseTo(103.833333, 5);
    const m = index.landmarks.find((l) => l.id === 'merlion')!;
    const p = toLatLon(m.x + index.origin[0], m.y + index.origin[1]);
    expect(p[0]).toBeCloseTo(1.28679, 4);
    expect(p[1]).toBeCloseTo(103.8545, 4);
  });
});

describe('search', () => {
  it('expands the short forms people type', () => {
    expect(normalise('Blk 123 AMK Ave 3')).toBe('blk 123 ang mo kio avenue 3');
  });
  it('finds a block however it is typed', () => {
    for (const q of ['blk 121 ang mo kio avenue 3', '121 amk ave 3']) expect(search.find(q)[0].label).toBe('Blk 121 Ang Mo Kio Avenue 3');
  });
  it('puts towns, landmarks and stations first', () => {
    expect(search.find('tampines')[0]).toMatchObject({ kind: 'a', label: 'Tampines' });
    expect(search.find('mbs')[0].label).toBe('Marina Bay Sands');
    expect(search.find('ew16')[0].label).toBe('Outram Park');
    expect(search.find('560406')[0].label).toBe('Blk 406 Ang Mo Kio Avenue 10');
    expect(search.find('zzzz')).toEqual([]);
  });
  it('finds an address, a postal code and a shopping mall', () => {
    const near = (q: string, name: RegExp, x: number, y: number, m = 350) => { const h = search.find(q)[0]; expect(h?.label, q).toMatch(name); expect(Math.hypot(h.x - x, h.y - y), q).toBeLessThan(m); };
    const mbs = index.landmarks.find((l) => l.name === 'Marina Bay Sands')!, airport = index.stations.find((s) => s.name === 'Changi Airport')!;
    near('018956', /Bayfront Avenue/, mbs.x, mbs.y); near('10 Bayfront Ave, Singapore 018956', /Bayfront Avenue/, mbs.x, mbs.y); near('S(018956)', /Bayfront/, mbs.x, mbs.y);
    near('Jewel Changi Airport', /Jewel/, airport.x, airport.y, 700);
    expect(search.find('blk 121 ang mo kio ave 3 #04-12')[0].label).toBe('Blk 121 Ang Mo Kio Avenue 3');
  });
  it('forgives a slip of the finger', () => {
    expect(search.find('marnia bay sands')[0].label).toBe('Marina Bay Sands');
    expect(search.find('tampinse')[0].label).toBe('Tampines');
    expect([slip('orchard', 'orcard'), slip('orchard', 'orhcard'), slip('orchard', 'orchidd')]).toEqual([true, true, false]);
  });
  it('lists the same place once', () => {
    const names = search.find('marina bay sands').map((h) => normalise(h.label));
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('geometry', () => {
  const square = { b_xy: Int16Array.from([0, 0, 100, 0, 100, 100, 0, 100]), b_n: [4], b_rings: [1], b_base: [0], b_top: [300], b_cat: [6], b_year: [0], b_levels: [9], b_src: [2] } as never;
  it('extrudes with every face pointing outwards', () => {
    const g = extrude(square, 0.1, false), P = g.position;
    expect(Math.max(...P.filter((_, i) => i % 3 === 1))).toBe(30);
    for (let t = 0; t < g.index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => Array.from(P.slice(g.index[t + k] * 3, g.index[t + k] * 3 + 3)));
      const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const out = [(a[0] + b[0] + c[0]) / 3 - 5, (a[1] + b[1] + c[1]) / 3 - 15, (a[2] + b[2] + c[2]) / 3 + 5];
      expect(n[0] * out[0] + n[1] * out[1] + n[2] * out[2]).toBeGreaterThan(0);
    }
  });
  it('opens the void deck under HDB flats and keeps shops closed', () => {
    const block = (g: number) => extrude({ b_xy: Int16Array.from([0, 0, 600, 0, 600, 110, 0, 110]), b_n: [4], b_rings: [1], b_base: [0], b_top: [400], b_cat: [1], b_year: [80], b_levels: [13], b_src: [0], b_style: [2], b_ground: [g] } as never, 0.1, true);
    // A walker's eye height, halfway along the front: is there a wall face spanning it?
    const wall = (g: ReturnType<typeof block>) => { for (let t = 0; t < g.index.length; t += 3) { const v = [0, 1, 2].map((k) => g.index[t + k] * 3), xs = v.map((i) => g.position[i]), ys = v.map((i) => g.position[i + 1]), zs = v.map((i) => g.position[i + 2]); if (zs.every((z) => Math.abs(z) < 0.01) && Math.min(...xs) < 1 && Math.max(...xs) > 59 && Math.min(...ys) < 1.6) return true; } return false; };
    expect(wall(block(0))).toBe(false);
    expect(wall(block(1))).toBe(true);
  });
  it('cuts a way through every deck for the ramps of a car park', () => {
    // 80 x 40 m with four decks above the ground
    const g = extrude({ b_xy: Int16Array.from([0, 0, 800, 0, 800, 400, 0, 400]), b_n: [4], b_rings: [1], b_base: [0], b_top: [128], b_cat: [6], b_year: [90], b_levels: [4], b_src: [0], b_style: [STYLE.CARPARK], b_ground: [0] } as never, 0.1, true), P = g.position;
    /** Heights of every face that lies over a point, seen from above. */
    const over = (x: number, z: number) => { const out: number[] = []; for (let t = 0; t < g.index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => P.slice(g.index[t + k] * 3, g.index[t + k] * 3 + 3)), d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
      const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d, w = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d;
      if (Math.abs(d) > 1e-6 && u >= 0 && w >= 0 && u + w <= 1) out.push(a[1] + u * (b[1] - a[1]) + w * (c[1] - a[1])); } return out.sort((p, q) => p - q); };
    const pitch = 11.7 / 4, half = over(40.3, -20.4), beside = over(40.3, -8.1);
    // Halfway up, each ramp is half a deck above the last floor, and there is headroom to the next
    expect(half.filter((h) => h > 0.2).length).toBe(8);
    for (let l = 0; l < 4; l++) expect(half.some((h) => Math.abs(h - (l + 0.5) * pitch) < 0.1)).toBe(true);
    for (let l = 1; l <= 4; l++) { expect(half.some((h) => Math.abs(h - l * pitch) < 0.2)).toBe(false); expect(beside.some((h) => Math.abs(h - l * pitch) < 0.01)).toBe(true); }
  });
  it('measures walls from corner to corner, so windows never wrap one', () => {
    const r = runs([0, 0, 10, 0, 20, 0.5, 20, 10, 0, 10], 0, 5);
    expect(r.span[0]).toBeCloseTo(20.01, 1);
    expect(r.u[1]).toBeCloseTo(10, 5);
    expect(r.u[2]).toBe(0);
  });
  it('builds a ribbon with two vertices per point', () => {
    const r = ribbons([{ xy: [0, 0, 10, 0, 10, 10], cls: 2, half: 3 }]);
    expect(r.position.length).toBe(18);
    expect(r.index.length).toBe(12);
  });
});

describe('terrain', () => {
  const land = new Terrain(bin('terrain.bin'));
  const area = (p: number[], n: number) => { let a = 0; for (let i = 0; i < p.length; i += n) { const j = (i + n) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return a / 2; };
  it('cuts shapes along the grid without losing any of them', () => {
    // From the sea off the west coast, over Bukit Timah, to beyond the grid
    const tri = [-31000, -3000, 9000, -9000, 2000, 14500];
    let sum = 0, off = 0;
    land.drape([tri], (p) => {
      sum += area(p, 3);
      for (let i = 0; i < p.length; i += 3) off = Math.max(off, Math.abs(p[i + 2] - land.at(p[i], p[i + 1])));
    });
    expect(sum).toBeCloseTo(area(tri, 2), 0);
    expect(off).toBeLessThan(1e-6);
  });
  it('does not fill a whole square where parts overlap and leave a corner free', () => {
    // The same triangle three times covers more than the square, but only half of it. This drew blocks of sand in the sea
    const x = land.x0 + land.step * 80, y = land.y1 - land.step * 80, tri = [x, y, x, y - land.step * 8, x + land.step * 8, y];
    let far = -Infinity;
    land.drape([tri, tri, tri], (p) => { for (let i = 0; i < p.length; i += 3) far = Math.max(far, p[i] - x - (p[i + 1] - y + land.step * 8)); });
    expect(far).toBeLessThan(1e-3);
  });
  it('keeps water in the same square as the land under it, whichever corner comes first', () => {
    // One corner lies on the border at 0, the rest west of it. Land in a square that is drawn later covered the water
    const position = Float32Array.from([0, 0, -30, -30, 0, -10, -30, 0, -50]);
    for (const order of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) expect(chunks({ position, index: Uint32Array.from(order) }, 6000)[0].centre[0]).toBe(-15);
    const both = chunks({ position, index: Uint32Array.from([0, 1, 2, 1, 2, 0]) }, 6000);
    expect(both).toHaveLength(1);
  });
  it('hides nothing that lies on the ground', () => {
    const { position: P, index: X } = land.surface();
    let above = 0;
    for (let t = 0; t < X.length; t += 3) {
      const at = [0, 1, 2].map((k) => X[t + k] * 3), mid = (o: number) => (P[at[0] + o] + P[at[1] + o] + P[at[2] + o]) / 3;
      above = Math.max(above, mid(1) - land.at(mid(0), -mid(2)));
    }
    expect(above).toBeLessThan(0.1); // heights are stored in steps of 10 cm
  });
  it('stands buildings on the slope with their foundations in the ground', () => {
    const slope = (x: number) => 20 + x;
    const s = { b_xy: Int16Array.from([0, 0, 100, 0, 100, 100, 0, 100]), b_n: [4], b_rings: [1], b_base: [0], b_top: [300], b_cat: [6], b_year: [0], b_levels: [9], b_src: [2] } as never;
    const y = extrude(s, 0.1, false, [], undefined, 0, 0, slope).position.filter((_, i) => i % 3 === 1);
    expect(Math.min(...y)).toBe(19);
    expect(Math.max(...y)).toBe(58); // three metres above the middle of the slope, the most that a building is lifted
  });
  it('adds points to long straights only', () => {
    expect(Array.from(dense([0, 0, 100, 0, 110, 0], 45))).toEqual([0, 0, 100 / 3, 0, 200 / 3, 0, 100, 0, 110, 0]);
  });
});

describe('flyovers', () => {
  // 40 m of deck, 6 m up, heading east along y = 0
  const s = { d_xy: Int32Array.from([0, 0, 100, 0, 200, 0, 300, 0, 400, 0]), d_n: [5], d_lift: [600, 600, 600, 600, 600], d_left: [50, 50, 50, 50, 50], d_right: [50, 50, 50, 50, 50], d_fit: [3, 7, 3, 3, 3], d_cls: [2], d_open: [1] } as never;
  const decks = new Decks(s);
  it('gives the height of the deck to traffic on it, and none to traffic below', () => {
    expect(decks.at(15, 2, 1, 0)).toBeCloseTo(6);
    expect(decks.at(15, 2, -1, 0)).toBeCloseTo(6);
    expect(decks.at(15, 2, 0, 1)).toBe(0);
    expect(decks.at(15, 9, 1, 0)).toBe(0);
    expect(decks.at(15, 2, 1, 0, 0)).toBe(0);
    expect(decks.at(15, 2, 1, 0, 1)).toBeCloseTo(6);
  });
  it('builds closed decks whose faces and normals agree', () => {
    const { body, top } = decks.build(() => 10), P = body.position, N = body.normal;
    let up = 0, down = 0;
    for (let t = 0; t < body.index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => body.index[t + k] * 3), u = [0, 1, 2].map((k) => P[b + k] - P[a + k]), w = [0, 1, 2].map((k) => P[c + k] - P[a + k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], v = body.index[t] * 4;
      expect(n[0] * N[v] + n[1] * N[v + 1] + n[2] * N[v + 2]).toBeGreaterThanOrEqual(0);
      if (N[v + 1] > 120) { up++; expect(P[a + 1]).toBeGreaterThan(16.5); }
      if (N[v + 1] < -120) { down++; expect(P[a + 1]).toBeLessThan(15.9); }
    }
    expect(up).toBeGreaterThan(0); expect(down).toBeGreaterThan(0);
    expect(top.position[1]).toBeCloseTo(16.02);
  });
  it('ships decks that all clear the ground', () => {
    const real = new Decks(bin('decks.bin'));
    expect(real.stretches.length).toBeGreaterThan(3000);
    expect(Math.max(...real.lift)).toBeLessThan(30);
  });
});

describe('published assets', () => {
  const id = index.tiles.reduce((best, t, i, all) => (t[2] > all[best][2] ? i : best), 0);
  const tile = bin(`tiles/${id}.bin`), meta = json<BuildingMeta[]>(`tiles/${id}.json`);
  it('covers the island', () => {
    expect(index.buildings).toBeGreaterThan(200_000);
    expect(index.areas.length).toBe(55);
    expect(index.stations.filter((s) => s.open).length).toBeGreaterThan(150);
  });
  it('knows which stations take passengers', () => {
    const open = (n: string) => index.stations.find((s) => s.name === n)?.open;
    for (const n of ['Hougang', 'Bright Hill', 'Bedok South', 'Sungei Bedok', 'Xilin', 'Imbiah', 'Beach']) expect(open(n), n).toBe(true);
    for (const n of ['Toh Guan', 'Marina South', 'Mount Pleasant', 'Bukit Brown']) expect(open(n), n).toBe(false);
    expect(index.stations.find((s) => s.name === 'Choa Chu Kang')?.codes).toEqual(['NS4', 'BP1']);
  });
  it('has sane heights and a record for every building', () => {
    for (let i = 0; i < tile.b_top.length; i++) {
      expect(tile.b_top[i]).toBeGreaterThan(tile.b_base[i]);
      expect(tile.b_top[i]).toBeLessThanOrEqual(3200);
      expect(meta[tile.b_id[i]]).toBeDefined();
    }
  });
  it('produces only finite geometry', () => {
    const meshes = [extrude(tile, 0.1, true, meta), ground(tile, 0.1), ribbons(packedLines(tile, 'l', 0.1, (i) => ({ cls: tile.l_cls[i], half: 1 }))), blockNumbers(tile, 0.1, meta)];
    for (const m of meshes) {
      expect(m.position.every(Number.isFinite)).toBe(true);
      const n = m.position.length / 3;
      expect(m.index.every((v) => v < n)).toBe(true);
    }
  });
});

describe('shared designs', () => {
  // Two towers 60 m apart and one 400 m away, as squares of 20 m
  const at = (x: number) => [x, 0, x + 200, 0, x + 200, 200, x, 200];
  const s = (dx: number) => ({ b_xy: Int16Array.from([...at(dx), ...at(dx + 600), ...at(dx + 4000)]), b_n: [4, 4, 4], b_rings: [1, 1, 1], b_top: [900, 900, 900], b_style: [6, 6, 6] }) as never;
  it('gives towers of one estate the same design, and the same answer in any frame', () => {
    const a = kin(s(0), 0.1);
    expect(a[0]).toBe(a[1]);
    expect(a[2]).not.toBe(a[0]);
    expect([...kin(s(5000), 0.1, 500, 0)]).toEqual([...a]);
  });
});

describe('fittings', () => {
  const tower = (style: number, over = {}) => ({ b_xy: Int16Array.from([0, 0, 300, 0, 300, 200, 0, 200]), b_n: [4], b_rings: [1], b_base: [0], b_top: [600], b_cat: [4], b_style: [style], b_wall: [0], ...over }) as never;
  it('hangs balconies outside the walls and below the roof', () => {
    const tops = Array.from({ length: 12 }, (_, k) => fittings(tower(6, { b_xy: Int16Array.from([k * 400 - 2400, 0, k * 400 - 2100, 0, k * 400 - 2100, 200, k * 400 - 2400, 200]) }), 0.1));
    const f = tops.sort((a, b) => b.at.length - a.at.length)[0], x0 = Math.min(...f.at.filter((_, i) => i % 4 === 0));
    expect(f.at.length / 4).toBeGreaterThan(50);
    for (let i = 0; i < f.at.length; i += 4) {
      const [x, y, z] = f.at.subarray(i, i + 3), [, h, d, turn] = f.size.subarray(i, i + 4);
      expect(y + h).toBeLessThan(60);
      // The outer edge is on or beyond the outline, a box of 30 by 20 m
      const px = x + Math.sin(turn) * d, north = -z + Math.cos(turn) * d;
      expect(px < x0 + 2 || px > x0 + 28 || north < 0.01 || north > 19.99).toBe(true);
    }
    expect(f.start[9]).toBe(f.at.length / 4);
  });
  it('leaves HDB blocks alone', () => expect(fittings(tower(2), 0.1).at.length).toBe(0));
});

describe('HDB estates', () => {
  it('puts shops under a car park whose ground floor has them, and no cars', () => {
    const park = (g: number) => slab({ b_style: [STYLE.CARPARK], b_top: [157], b_ground: [g], b_year: [90], b_levels: [5], b_src: [0], b_xy: Int16Array.from([0, 0, 800, 0, 800, 320, 0, 320]) }), lowest = (g: number) => { const s = estate(park(g), 0.1, [], 0, 0).stand; let z = Infinity; for (let i = 2; i < s.length; i += 5) z = Math.min(z, s[i]); return z; };
    expect(lowest(0)).toBeLessThan(0.1);
    expect(lowest(1)).toBeCloseTo(3.62, 1);
    const g = extrude(park(1), 0.1, true), walls = Array.from({ length: g.aStyle.length / 4 }, (_, v) => v).filter((v) => g.aStyle[v * 4 + 1] === FACE.SIDE);
    expect(Math.max(...walls.map((v) => g.position[v * 3 + 1]))).toBeCloseTo(3.6, 1);
    expect(walls.some((v) => g.aSpan[v * 2] === 80)).toBe(true);
  });
  const slab = (over = {}) => ({ b_id: [0], b_xy: Int16Array.from([0, 0, 800, 0, 800, 120, 0, 120]), b_n: [4], b_rings: [1], b_base: [0], b_top: [380], b_cat: [0], b_style: [1], b_ground: [0], b_wall: [0], b_flat: [3], ...over }) as never;
  const meta = [{ n: 'Test block', s: 'Test Street', f: 12 }] as never;
  it('gives every home one living room and one service yard', () => {
    for (let flat = 1; flat <= 5; flat++) {
      const bays = [0, 2, 3, 4, 5, 6][flat], home = Array.from({ length: bays }, (_, k) => room(flat, k));
      expect(home.filter((r) => r === ROOM.YARD)).toHaveLength(1);
      expect(home).toContain(ROOM.LIVING);
      // Next door is the mirror image
      expect(Array.from({ length: bays }, (_, k) => room(flat, bays + k))).toEqual([...home].reverse());
    }
    expect(lobbySide(4, 0)).toBe(2);
  });
  it('hangs things on the walls, between the void deck and the roof', () => {
    const e = estate(slab(), 0.1, meta, 0, 0), n = e.at.length / 4;
    expect(n).toBeGreaterThan(100);
    const parts = new Set(Array.from({ length: n }, (_, i) => e.tone[i * 4 + 3]));
    expect(parts.has(PART.COOLER) && parts.has(PART.CONCRETE)).toBe(true);
    for (let i = 0; i < n; i++) {
      const x = e.at[i * 4], north = -e.at[i * 4 + 2];
      expect(x > -1 && x < 81 && north > -1 && north < 13).toBe(true);
      expect(e.at[i * 4 + 1] + e.size[i * 4 + 1]).toBeLessThan(38);
    }
    // Every box belongs to one square
    expect(e.cells[e.cells.length - 1]).toBe(n);
  });
  it('parks cars inside the walls of a car park, on every deck', () => {
    const e = estate(slab({ b_style: [5], b_top: [157], b_xy: Int16Array.from([0, 0, 800, 0, 800, 320, 0, 320]) }), 0.1, meta, 0, 0), decks = new Set<number>();
    for (let i = 0; i < e.stand.length; i += 5) {
      expect(e.stand[i] > 2 && e.stand[i] < 78 && -e.stand[i + 1] > 2 && -e.stand[i + 1] < 30).toBe(true);
      decks.add(Math.round(e.stand[i + 2] * 10));
    }
    expect(decks.size).toBe(6); // five storeys and the roof
  });
  it('stands on the higher side of a slope, with its foot in the ground on the lower side', () => {
    const hill = (x: number) => x / 20, { level, low } = footing(slab() as never, 0.1, hill);
    expect(level[0]).toBeCloseTo(4 - 0.3, 1); expect(low[0]).toBe(0);
    const y = extrude(slab({ b_year: [70], b_levels: [12], b_src: [1] }) as never, 0.1, true, meta, undefined, 0, 0, hill).position.filter((_, i) => i % 3 === 1);
    expect(y.reduce((a, b) => Math.min(a, b))).toBeLessThan(0);
  });
  it('lifts offices off a slope too, up to 3 m, and leaves shophouses at the street', () => {
    const at = (style: number, steep: number) => footing(slab({ b_style: [style] }) as never, 0.1, (x) => x * steep).level[0];
    expect(at(12, 1 / 20)).toBeCloseTo(4 - 0.3, 1); expect(at(12, 1 / 4)).toBeCloseTo(10 + 3, 1); expect(at(10, 1 / 20)).toBeCloseTo(2, 1);
  });
  it('lays a drain along the foot of a block, sloping with the ground, and ends the plinth there', () => {
    const hill = (x: number) => x / 60, block = slab({ b_year: [70], b_levels: [12], b_src: [1] }), e = estate(block, 0.1, meta, 0, 0, hill), drains = [...Array(e.at.length / 4).keys()].filter((i) => e.tone[i * 4 + 3] === PART.DRAIN);
    expect(drains.length).toBeGreaterThan(20);
    for (const i of drains) {
      const x = e.at[i * 4], tx = -Math.cos(e.size[i * 4 + 3]);
      expect(Math.abs(e.at[i * 4 + 1] + e.at[i * 4 + 3] - x / 60)).toBeLessThan(0.02);                        // on the ground, within the width of the strip
      expect(((e.tone[i * 4] - 128) / 100)).toBeCloseTo((tx * e.size[i * 4]) / 60, 1);
    }
    const { position } = extrude(block as never, 0.1, true, meta, undefined, 0, 0, hill);
    for (let i = 0; i < position.length; i += 3) expect(position[i + 1]).toBeGreaterThan(hill(position[i]) - 0.35);
  });
  it('gives the same estate each time, and nothing to other buildings', () => {
    expect([...estate(slab(), 0.1, meta, 0, 0).at]).toEqual([...estate(slab(), 0.1, meta, 0, 0).at]);
    expect(estate(slab({ b_style: [6] }), 0.1, meta, 0, 0).at.length).toBe(0);
  });
});
