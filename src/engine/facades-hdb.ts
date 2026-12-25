/**
 * How the walls of HDB blocks are divided into homes. The wall shader and the things that stick out of the wall (estate.ts)
 * both use these rules, so an air conditioner hangs below a real window. Keep the two versions here in step.
 *
 * Each home takes a few bays: living room, bedrooms, bathroom, service yard. Neighbours are mirrored, as in real blocks.
 * The number of bays follows the block's commonest flat type on record. The layout itself is an estimate.
 */
export const ROOM = { LIVING: 1, BED: 2, YARD: 3, BATH: 4 } as const;
/** Bays per home for each flat type: unknown, one or two-room, three, four, five, executive. */
const BAYS = [4, 2, 3, 4, 5, 6];
export const FLOOR = 2.8, GROUND = 3.6;
export const bayWidth = (style: number) => (style === 1 ? 3.3 : 3);
/** Bays to skip at the start of a wall, so that repeated short walls do not all begin with a living room. */
export const shift = (span: number, seed: number) => (Math.floor(span * 1.7) + Math.floor(seed / 51)) % 12;

export function room(flat: number, bay: number) {
  const n = BAYS[flat] ?? 4, home = Math.floor(bay / n), k = home % 2 ? n - 1 - (bay % n) : bay % n;
  if (k === 0 || (n === 6 && k === 1)) return ROOM.LIVING;
  if (k === n - 1) return ROOM.YARD;
  return (n === 5 && k === 2) || (n === 6 && k === 3) ? ROOM.BATH : ROOM.BED;
}
/** Left, sill, right and head of the opening, in metres within the bay. */
export function opening(style: number, type: number, w: number): [number, number, number, number] {
  const c = w / 2;
  if (type === ROOM.BATH) return [c - 0.3, 1.5, c + 0.3, 2.2];
  if (type === ROOM.YARD) return style === 4 ? [c - 0.6, 1.1, c + 0.6, 2.4] : [0.3, 0.95, w - 0.3, 2.55];
  if (type === ROOM.LIVING) return style === 4 ? [0.2, 0.3, w - 0.2, 2.5] : style === 3 ? [0.25, 0.5, w - 0.25, 2.4] : [c - 1.15, 0.95, c + 1.15, 2.35];
  return style === 4 ? [c - 0.95, 0.6, c + 0.95, 2.45] : style === 3 ? [c - 1.05, 0.75, c + 1.05, 2.35] : [c - 0.8, 0.95, c + 0.8, 2.3];
}
/** On the lift side: 0 an open corridor, 1 a stair and lift bay, 2 homes. Later blocks have corridors only in stretches. */
export function lobbySide(style: number, bay: number) {
  if (style === 1) return bay % 11 === 5 ? 1 : 0;
  if (style !== 2) return 2;
  return bay % 7 === 3 ? 1 : Math.floor(bay / 7) % 2 ? 2 : 0;
}

export const HDB = /* glsl */ `
  int hdbRoom(float kind, float bay){
    float n = kind < .5 ? 4. : kind < 5.5 ? kind + 1. : 4., home = floor(bay / n), k = bay - home * n;
    if (mod(home, 2.) > .5) k = n - 1. - k;
    if (k < .5 || (n > 5.5 && k < 1.5)) return 1;
    if (k > n - 1.5) return 3;
    return (abs(n - 5.) < .5 && abs(k - 2.) < .5) || (n > 5.5 && abs(k - 3.) < .5) ? 4 : 2;
  }
  vec4 hdbOpening(int st, int type, float w){
    float c = w * .5;
    if (type == 4) return vec4(c - .3, 1.5, c + .3, 2.2);
    if (type == 3) return st == 4 ? vec4(c - .6, 1.1, c + .6, 2.4) : vec4(.3, .95, w - .3, 2.55);
    if (type == 1) return st == 4 ? vec4(.2, .3, w - .2, 2.5) : st == 3 ? vec4(.25, .5, w - .25, 2.4) : vec4(c - 1.15, .95, c + 1.15, 2.35);
    return st == 4 ? vec4(c - .95, .6, c + .95, 2.45) : st == 3 ? vec4(c - 1.05, .75, c + 1.05, 2.35) : vec4(c - .8, .95, c + .8, 2.3);
  }
  int lobbySide(int st, float bay){
    if (st == 1) return mod(bay, 11.) == 5. ? 1 : 0;
    if (st != 2) return 2;
    return mod(bay, 7.) == 3. ? 1 : mod(floor(bay / 7.), 2.) > .5 ? 2 : 0;
  }
  /** Where a precinct puts its accent colour: whole columns of rooms, bands of floors, or frames. The scheme is shared by a street. */
  float hdbAccent(int st, int type, float scheme, float floor_, float home){
    if (scheme < 1.) return type == 1 ? .85 : 0.;
    if (scheme < 2.) return type == 3 || type == 4 ? .8 : 0.;
    if (scheme < 3.) return mod(home, 3.) < 1. ? .7 : 0.;
    return type == 2 && st > 1 ? .45 : 0.;
  }`;
