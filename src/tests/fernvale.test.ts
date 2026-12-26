import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Builder } from '../city/build';
import { barrier } from '../city/fernvale/barrier';
import { condo } from '../city/fernvale/condo';
import { Deck, drive, street } from '../city/fernvale/deck';
import { tiled } from '../city/fernvale/surface';
import { parseContainer } from '../data/container';

const s = parseContainer(new Uint8Array(gunzipSync(readFileSync(new URL('../../public/city/fernvale/place.bin', import.meta.url)))).buffer as ArrayBuffer);
const box = (b: Builder) => { const p = b.mesh(new THREE.MeshBasicMaterial()).geometry.getAttribute('position'), o = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute); return { o, p }; };

describe('Fernvale Link', () => {
  it('covers a whole surface with a picture, without gaps', () => {
    const b = new Builder(0, 0);
    tiled(b, [[0, 0, 0], [13, 0, 0], [13, 6, 6], [0, 6, 6]], [0, -Math.SQRT1_2, Math.SQRT1_2], [0, 0, 1, 1], 5, 4);
    const { p } = box(b), a = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
    let area = 0;
    for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); c.fromBufferAttribute(p, i + 1).sub(a); d.fromBufferAttribute(p, i + 2).sub(a); area += c.cross(d).length() / 2; }
    expect(area).toBeCloseTo(13 * 6 * Math.SQRT2, 3);
  });
  it('keeps the condominium within its mapped outline, but for the eaves, and in its budget', () => {
    for (let i = 0; i < s.h_at.length; i += 6) for (const [lod, most] of [[0, 14000], [1, 9000], [2, 2200]]) {
      const [x, y, heading, long, wide, up] = Array.from(s.h_at.subarray(i, i + 6)), b = new Builder(0, 0);
      condo(b, { x: 0, y: 0, heading: 0, long, wide, up }, lod);
      const { o } = box(b);
      expect(Math.hypot(x, y)).toBeGreaterThan(1000); expect(heading).toBeLessThan(Math.PI);
      expect(o.max.z).toBeLessThan(long / 2 + 2); expect(o.max.x).toBeLessThan(wide / 2 + 3); expect(o.max.y).toBeLessThan(24 + up); expect(o.min.y).toBeGreaterThan(-1);
      expect(b.size).toBeLessThan(most);
    }
  });
  it('builds the deck without a number missing', () => {
    const b = new Builder(0, 0), d = new Deck(b, 0, 0, 0);
    d.floor(s); d.edge(s, () => -2); d.playground(0, 0, 0); d.shelter(9, 0, 0, 1); d.vent(0, 20, 0, 1); street(b, s, 0, 0, 0);
    const { p } = box(b);
    expect((p.array as Float32Array).every(Number.isFinite)).toBe(true);
    expect(b.size).toBeLessThan(80_000);
  });
  it('keeps Buangkok Drive light, and its trees on the median', () => {
    const b = new Builder(0, 0); drive(b, s, 0, 0, 0);
    const { o, p } = box(b);
    expect((p.array as Float32Array).every(Number.isFinite)).toBe(true); expect(b.size).toBeLessThan(6000); expect(o.max.y).toBeLessThan(11);
    // Triangles of grass, in centimetres: every tree of the road stands inside one
    const inside = (x: number, y: number) => Array.from(s.t_kind).some((k, i) => { if (k) return false; const q = Array.from(s.t_xy.subarray(i * 6, i * 6 + 6)), side = (a: number, c: number) => (q[c] - q[a]) * (y - q[a + 1]) - (q[c + 1] - q[a + 1]) * (x - q[a]), d = [side(0, 2), side(2, 4), side(4, 0)]; return d.every((v) => v >= 0) || d.every((v) => v <= 0); });
    // The trees of the median come first, those in front of the condominium after them
    const trees = Array.from(s.g_kind, (k, i) => [k, i]).filter(([k]) => k === 8).slice(0, 6);
    expect(trees.length).toBe(6);
    for (const [, i] of trees) expect(inside(s.g_xyz[i * 3], s.g_xyz[i * 3 + 1])).toBe(true);
  });
  it('stands the noise barrier on both sides of the bridge, on its parapets', () => {
    const [x, y] = [s.n_at[0], s.n_at[1]], b = new Builder(x, y); barrier(b, s, 0);
    const { o, p } = box(b);
    expect((p.array as Float32Array).every(Number.isFinite)).toBe(true); expect(b.size).toBeLessThan(6000);
    expect(o.min.y).toBeGreaterThan(0); expect(o.max.y).toBeLessThan(10);
    // Both ways: one side runs east, the other west
    const ways = Array.from({ length: s.n_at.length / 6 }, (_, i) => Math.sign(s.n_at[i * 6 + 3] - s.n_at[i * 6]));
    expect(new Set(ways)).toEqual(new Set([1, -1]));
  });
});
