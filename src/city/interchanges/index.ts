import * as THREE from 'three';
import { paint } from '../parked';
import { PAINTS } from '../traffic';
import { standing, touch, type Standing } from '../traffic/standing';
import type { Open, Spot } from '../types';

/** Bus interchanges: paving and marked bays in the yard, and buses that wait in most of them. The traffic part draws the buses. */
const TAKEN = 0.6, DOUBLE = 0.55;
/** A piece of paving is a triangle, in centimetres from its middle. */
const CORNERS = ['p_ax', 'p_ay', 'p_bx', 'p_by', 'p_cx', 'p_cy'];
const chance = (x: number, y: number, k: number) => { const v = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };

/** The bus in a bay, always the same for the same bay. It faces the road. */
export function waiting({ x, y }: Pick<Spot, 'x' | 'y'>, way: number): Standing | null {
  if (chance(x, y, 1) > TAKEN) return null;
  const name = chance(x, y, 2) < DOUBLE ? 'bus' : 'single', c = new THREE.Color(PAINTS[name][Math.floor(chance(x, y, 3) * PAINTS[name].length)]), back = chance(x, y, 4) * 0.35;
  return { name, x: x - Math.sin(way) * back, y: y - Math.cos(way) * back, heading: way + (chance(x, y, 5) - 0.5) * 0.02, colour: [c.r, c.g, c.b], tone: chance(x, y, 6) };
}

const open: Open = (city) => {
  // Blocks come and go without a word, so buses are kept by block until the rider is far away
  const at = new Map<string, Spot>();
  return {
    rings: [420],
    block(spots, tile) {
      const all = spots.filter((s) => !s.kind).map((s) => ({ ...s, way: (tile.p_way[s.i] / 65536) * Math.PI * 2, wide: tile.p_wide[s.i] / 20, long: tile.p_long[s.i] / 10 }));
      const key = `interchange ${Math.floor(spots[0].x / 500)}_${Math.floor(spots[0].y / 500)}`;
      standing.set(key, all.flatMap((s) => waiting(s, s.way) ?? []));
      at.set(key, spots[0]);
      for (const [k, s] of at) if (Math.hypot(s.x - city.eye.x, s.y + city.eye.z) > 2500) { at.delete(k); standing.delete(k); }
      touch();
      const ground = spots.filter((s) => s.kind).flatMap((s) => CORNERS.map((c, k) => tile[c][s.i] / 100 + (k % 2 ? s.y : s.x)));
      return paint(all, ground);
    },
  };
};
export default open;
