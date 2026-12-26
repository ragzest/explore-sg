import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Boards, LETTERS, SECOND, look, rows, type Sign } from '../city/shopnames/sign';
import { parseContainer } from '../data/container';
import { around, cells, trades } from '../engine/trades';

const DIR = 'public/city/shopnames/';
const read = (f: string) => { const b = readFileSync(DIR + f), u = b[0] === 0x1f ? gunzipSync(b) : b; return parseContainer(new Uint8Array(u).buffer); };
const s = read('letters.bin'), sheet = { wide: s.wide as Uint8Array, latin: s.latin[0] };
const signs = readdirSync(DIR).filter((f) => /^-?\d+_-?\d+\.bin$/.test(f)).flatMap((f) => {
  const t = read(f), [tx, ty] = f.split('_').map((v) => (parseInt(v) + 0.5) * 1500), n = LETTERS + SECOND, text = (i: number, a: number, b: number) => Array.from(t.text.subarray(i * n + a, i * n + b)).filter(Boolean);
  return Array.from(t.p_kind, (kind, i): Sign => ({ x: tx + t.p_xy[i * 2] / 40, y: ty + t.p_xy[i * 2 + 1] / 40, heading: (t.p_turn[i] / 65536) * Math.PI * 2, wide: t.p_wide[i] / 20, high: t.p_high[i] / 20, floor: 0, slot: t.p_slot[i], own: (t.p_own[i] + 0.5) / 101, kind, name: text(i, 0, LETTERS), second: text(i, LETTERS, n) }));
});

describe('shop names', () => {
  it('has a name of known letters and a trade for every sign', () => {
    expect(signs.length).toBeGreaterThan(12_000);
    for (const q of signs) {
      expect(q.name.length + q.second.length).toBeGreaterThan(1); expect(q.slot).toBeLessThan(48);
      for (const c of [...q.name, ...q.second]) if (c !== sheet.latin + 1) expect(c > sheet.latin ? sheet.wide[3 * sheet.latin + c - sheet.latin - 2] : sheet.wide[c - 1]).toBeGreaterThan(0);
    }
  });
  it('keeps the letters on the board and off each other', () => {
    for (const q of signs) {
      const w = q.wide - 0.36, h = q.kind === 2 ? 0.62 : 0.95, list = rows(q, look(q).face, sheet, w, h);
      const box = list.map((r) => { const half = (r.line.long * r.cap) / 24.8 / 2; return [r.x - half, r.x + half, r.y, r.y + r.cap]; });
      for (const [l, r, lo, hi] of box) { expect(l).toBeGreaterThan(-w / 2); expect(r).toBeLessThan(w / 2); expect(lo).toBeGreaterThan(0.03); expect(hi).toBeLessThan(h - 0.03); }
      if (box.length === 2) expect(box[0][1] <= box[1][0] || box[0][2] >= box[1][3]).toBe(true);
    }
  });
  it('stays within the triangles that a block of 500 m may use', () => {
    const blocks = new Map<string, Sign[]>();
    for (const q of signs) { const k = `${Math.floor(q.x / 500)}_${Math.floor(q.y / 500)}`; if (!blocks.has(k)) blocks.set(k, []); blocks.get(k)!.push(q); }
    const full = [...blocks.values()].sort((a, b) => b.length - a.length)[0], count = (near: boolean) => { const b = new Boards(0, 0); for (const q of full) b.add(q, sheet, near); return b.size; };
    if (process.env.SHOW) console.log(full.length, count(true), count(false));
    expect(count(true)).toBeLessThan(40_000); expect(count(false)).toBeLessThan(14_000);
  });
  it('hangs above head height and stands less than 20 cm off the wall', () => {
    for (const q of signs.slice(0, 500)) {
      const b = new Boards(q.x, q.y); b.add({ ...q, heading: 0 }, sheet, true);
      const g = b.mesh(null as never).geometry; g.computeBoundingBox();
      expect(g.boundingBox!.min.y).toBeGreaterThan(1.5); expect(-g.boundingBox!.min.z).toBeLessThan(0.2); expect(g.boundingBox!.max.x).toBeLessThan(q.wide / 2);
    }
  });
  it('tells the walls what a shop sells, also while a block changes its detail', () => {
    const shop = [{ x: -1234.5, y: 987.6, slot: 7 }], [i] = around(shop[0].x, shop[0].y);
    trades(shop, true); trades(shop, true); trades(shop, false);
    expect(cells[i]).toBe(8);
    trades(shop, false);
    expect(cells[i]).toBe(0);
  });
});
