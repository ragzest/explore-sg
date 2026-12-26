import * as THREE from 'three';
import type { Solid } from '../../travel/solids';

/** Lamp posts of open car parks. Nothing records where they stand, so their places are an estimate. */
export interface Post { x: number; y: number; /** the way the lamp reaches, radians clockwise from north */ heading: number }
interface Row { x: number; y: number; heading: number; n: number }

const WIDE = 2.4;
export const HIGH = 8, REACH = 1.1;
/** Metres from the kerb to the post, on the line between two lots, where neither car comes. */
const IN = 0.2;
/** Metres between two posts at least, and lots a row must have to get any. */
const APART = 20, FEW = 4;

export function posts(rows: Row[]): Post[] {
  const out: Post[] = [];
  for (const { x, y, heading, n } of rows) {
    if (n < FEW) continue;
    const s = Math.sin(heading), c = Math.cos(heading), count = Math.max(1, Math.round((n * WIDE) / (APART * 1.2)));
    for (let k = 0; k < count; k++) {
      const u = Math.min(n - 1, Math.max(1, Math.round((n * (k + 0.5)) / count))) * WIDE, at = { x: x + c * u + s * IN, y: y - s * u + c * IN, heading };
      if (out.every((p) => Math.hypot(p.x - at.x, p.y - at.y) >= APART)) out.push(at);
    }
  }
  return out;
}

/** Where the light comes from: east, height of the ground (to be filled in), south, height of the lamp. */
export const headsOf = (list: Post[], ground: (x: number, y: number) => number) =>
  Float32Array.from(list.flatMap(({ x, y, heading }) => [x + Math.sin(heading) * REACH, ground(x, y), -(y + Math.cos(heading) * REACH), HIGH - 0.06]));

export const solidsOf = (list: Post[]): Solid[] => list.map(({ x, y, heading }) => ({ x, y, heading, w: 0.16, l: 0.16, z0: 0, z1: HIGH }));

/** Triangles of a post with its arm and lamp, in the form of the kerbs: scene axes, height above the ground. */
export function pole({ x, y, heading }: Post): number[] {
  const g = [
    new THREE.CylinderGeometry(0.05, 0.08, HIGH, 5, 1, true).translate(0, HIGH / 2, 0),
    new THREE.BoxGeometry(0.06, 0.06, REACH).translate(0, HIGH - 0.02, -REACH / 2),
    new THREE.BoxGeometry(0.24, 0.08, 0.5).translate(0, HIGH, -REACH),
  ];
  return g.flatMap((part) => { const flat = part.toNonIndexed().rotateY(-heading).translate(x, 0, -y); return Array.from(flat.getAttribute('position').array); });
}
