import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Traffic, readLanes, type Kind, type Vehicle } from '../../city/traffic/drive';
import { parseContainer } from '../../data/container';
import { Decks } from '../../engine/decks';
import { Terrain } from '../../engine/terrain';
import { Network } from '../../travel/network';
import { RAMP, Tunnels } from '../../travel/tunnels';

const file = (p: string) => new URL(`../../../public/${p}`, import.meta.url);
export const read = (p: string) => { const b = gunzipSync(readFileSync(file(p))); return parseContainer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const names = JSON.parse(readFileSync(file('data/nav/index.json'), 'utf8')).names, index = JSON.parse(readFileSync(file('data/index.json'), 'utf8'));
let land: Terrain, decks: Decks, holes: Tunnels;
export const ROAD = 1, BUILT = 2, KERBED = 4;

/** Real streets around a point: the lanes, and a map of 25 cm squares of what is road, building or pavement. */
export function streetWorld(cx: number, cy: number, kinds: Kind[], seed = 7, half = 420) {
  land ??= new Terrain(read('data/terrain.bin')); decks ??= new Decks(read('data/decks.bin')); holes ??= new Tunnels(read('city/tunnels/roads.bin'));
  const net = new Network((p) => p, 1500), random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const flow = new Traffic(net, { ground: (x, y) => land.at(x, y), deck: (x, y, a, b, l) => decks.at(x, y, a, b, l), below: (x, y, a, b) => { const h = holes.find(x, y, a, b, 1.2); return h ? { down: h.down, covered: h.cover !== RAMP } : null; } }, kinds, () => Promise.reject(new Error('given below')), random);
  const C = 0.25, N = Math.ceil((half * 2) / C), grid = new Uint8Array(N * N), x0 = cx - half, y0 = cy - half;
  /** Fills the squares inside rings, odd and even. */
  const fill = (rings: number[][], bit: number) => {
    let lo = Infinity, hi = -Infinity;
    for (const r of rings) for (let i = 1; i < r.length; i += 2) { lo = Math.min(lo, r[i]); hi = Math.max(hi, r[i]); }
    for (let j = Math.max(0, Math.floor((lo - y0) / C)); j <= Math.min(N - 1, Math.ceil((hi - y0) / C)); j++) {
      const y = y0 + (j + 0.5) * C, xs: number[] = [];
      for (const r of rings) for (let i = 0, n = r.length, p = n - 2; i < n; p = i, i += 2) if (r[i + 1] > y !== r[p + 1] > y) xs.push(r[i] + ((y - r[i + 1]) * (r[p] - r[i])) / (r[p + 1] - r[i + 1]));
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil((xs[k] - x0) / C - 0.5)), e = Math.min(N - 1, Math.floor((xs[k + 1] - x0) / C - 0.5)); i <= e; i++) grid[j * N + i] |= bit;
    }
  };
  const rings = (xy: ArrayLike<number>, n: ArrayLike<number>, r: ArrayLike<number>, scale: number, ox: number, oy: number, go: (shape: number[][], i: number) => void) => {
    let c = 0, q = 0;
    for (let i = 0; i < r.length; i++) { const shape: number[][] = []; for (let k = 0; k < r[i]; k++) { const ring: number[] = []; for (let m = n[q++]; m > 0; m--) ring.push(xy[c++] * scale + ox, xy[c++] * scale + oy); shape.push(ring); } go(shape, i); }
  };
  const tx = Math.floor(cx / 1500), ty = Math.floor(cy / 1500);
  for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
    const k = `${x}_${y}`, ox = (x + 0.5) * 1500, oy = (y + 0.5) * 1500;
    if (existsSync(file(`data/nav/${k}.bin`))) { net.add(k, x, y, read(`data/nav/${k}.bin`), names); flow.give(k, readLanes(read(`city/traffic/lanes_${k}.bin`))); }
    if (existsSync(file(`data/streets/${k}.bin`))) { const s = read(`data/streets/${k}.bin`); rings(s.a_xy, s.a_n, s.a_rings, 1 / 40, ox, oy, (r) => fill(r, ROAD)); rings(s.p_xy, s.p_n, s.p_rings, 1 / 40, ox, oy, (r, i) => { if (s.p_kind[i] !== 4) fill(r, KERBED); else fill(r, ROAD); }); }
    const t = index.tiles.findIndex((q: number[]) => q[0] === x && q[1] === y);
    if (t >= 0) { const s = read(`data/tiles/${t}.bin`); rings(s.b_xy, s.b_n, s.b_rings, 0.1, ox, oy, (r, i) => { if (!s.b_base[i]) fill(r, BUILT); }); }
  }
  const what = (x: number, y: number) => { const i = Math.floor((x - x0) / C), j = Math.floor((y - y0) / C); return i < 0 || j < 0 || i >= N || j >= N ? 0 : grid[j * N + i]; };
  return { net, flow, what, land, decks, random };
}

export interface Box { x: number; y: number; heading: number; length: number; width: number }
/** How deep two boxes on the ground overlap, in metres; 0 when they are apart. */
export function overlap(a: Box, b: Box) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.hypot(dx, dy) > (a.length + b.length + a.width + b.width) / 2) return 0;
  let least = Infinity;
  for (const h of [a.heading, a.heading + Math.PI / 2, b.heading, b.heading + Math.PI / 2]) {
    const ux = Math.sin(h), uy = Math.cos(h), reach = (q: Box) => (q.length / 2) * Math.abs(Math.sin(q.heading) * ux + Math.cos(q.heading) * uy) + (q.width / 2) * Math.abs(Math.cos(q.heading) * ux - Math.sin(q.heading) * uy);
    const d = reach(a) + reach(b) - Math.abs(dx * ux + dy * uy);
    if (d <= 0) return 0;
    least = Math.min(least, d);
  }
  return least;
}
export const corners = (b: Box, in_ = 0.15) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([l, w]) => { const f = l * (b.length / 2 - in_), s = w * (b.width / 2 - in_), a = Math.sin(b.heading), c = Math.cos(b.heading); return [b.x + a * f + c * s, b.y + c * f - a * s]; });
export type { Vehicle };
