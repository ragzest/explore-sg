import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseContainer } from '../data/container';
import type { BuildingMeta, Index, SearchEntry } from '../data/schema';
import { SearchIndex, normalise } from '../data/search';
import { toLatLon } from '../data/svy21';
import { blockNumbers, extrude, ground, packedLines, ribbons } from '../engine/geometry';

const read = (f: string) => readFileSync(new URL(`../../public/data/${f}`, import.meta.url));
const json = <T>(f: string) => JSON.parse(read(f).toString()) as T;
const bin = (f: string) => { const b = gunzipSync(read(f)); return parseContainer(new Uint8Array(b).buffer as ArrayBuffer); };
const index = json<Index>('index.json');
const search = new SearchIndex(index, json<SearchEntry[]>('search.json'));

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
  it('builds a ribbon with two vertices per point', () => {
    const r = ribbons([{ xy: [0, 0, 10, 0, 10, 10], cls: 2, half: 3 }]);
    expect(r.position.length).toBe(18);
    expect(r.index.length).toBe(12);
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
