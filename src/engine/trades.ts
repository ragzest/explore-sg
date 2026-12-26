import * as THREE from 'three';

/**
 * What the shops near the rider sell, where that is on record: a map of 512 x 512 cells of 2 m that repeats every 1,024 m.
 * The city part `shopnames` fills in the shops around the rider, and the wall shader looks up the middle of each bay.
 * 0 means that nothing is known, otherwise it is the number of the trade in pipeline/shopart.py plus one.
 */
export const SIDE = 512, CELL = 2;
export const cells = new Uint8Array(SIDE * SIDE);
const map = new THREE.DataTexture(cells, SIDE, SIDE, THREE.RedFormat);
map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = map.minFilter = THREE.NearestFilter; map.unpackAlignment = 1;
map.needsUpdate = true;
export const TRADES = { uTrades: { value: map } };

export interface Trade { x: number; y: number; slot: number }
const wrap = (v: number) => ((Math.floor(v / CELL) % SIDE) + SIDE) % SIDE;
/** The cells around a point. A point near the edge of a cell fills the next one too, because the shader finds it a few centimetres off. */
export function around(x: number, y: number) {
  const out = new Set<number>();
  for (const a of [-0.3, 0.3]) for (const b of [-0.3, 0.3]) out.add(wrap(-y + b) * SIDE + wrap(x + a));
  return out;
}
const held = new Map<number, number>();
/** Adds the shops of a block, or takes them away. A block that changes its detail is added again before the old one goes, so they are counted. */
export function trades(list: Trade[], on: boolean) {
  for (const t of list) for (const i of around(t.x, t.y)) {
    const n = (held.get(i) ?? 0) + (on ? 1 : -1);
    if (n > 0) held.set(i, n); else held.delete(i);
    if (on) cells[i] = t.slot + 1; else if (n <= 0) cells[i] = 0;
  }
  map.needsUpdate = true;
}
