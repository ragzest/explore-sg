import * as THREE from 'three';
import { picture } from '../../engine/picture';
import type { Uv } from '../build';

/** Places in atlas.webp, the one picture of this part. paint.ts draws it, too slowly to do during a ride, and `node tools/play-atlas.mjs` saves it. */
export const S = 2048;
export type Px = readonly [number, number, number, number];
const uv = ([x, y, w, h]: Px): Uv => [(x + 1) / S, 1 - (y + h - 1) / S, (x + w - 1) / S, 1 - (y + 1) / S];
export const PX = {
  basket: [2, 2, 1024, 549], tennis: [1030, 2, 1016, 469], futsal: [2, 560, 1024, 539], volley: [1032, 560, 500, 250], badminton: [1540, 560, 504, 229],
  worn: [1032, 820, 256, 256], sand: [2, 1624, 400, 400], sign: [412, 1624, 256, 340], tiles: [680, 1624, 256, 256],
} satisfies Record<string, Px>;
export const RUBBER: Px[] = [0, 1, 2, 3].map((i) => [i * 512 + 2, 1108, 506, 506] as const);
export const UV = Object.fromEntries(Object.entries(PX).map(([k, v]) => [k, uv(v as Px)])) as unknown as Record<keyof typeof PX, Uv>;
export const FLOORS: Uv[] = [...RUBBER.map(uv), UV.sand];

/** Unpacked away from the main thread. */
export async function atlas() {
  const m = await picture(new URL('./atlas.webp', import.meta.url).href);
  m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 8;
  return m;
}
