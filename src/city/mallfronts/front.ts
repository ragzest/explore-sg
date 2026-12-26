import type { Builder } from '../build';
import { CELL, PLAIN } from '../sheet';

/** The way into a mall, from pipeline/city/mallfronts.py. Lengths are metres. The wall is half a metre behind the point. */
export interface Front {
  x: number; y: number; heading: number;
  design: number; wide: number;
  /** How far the canopy reaches from the wall. 0 where there is no room for one. */
  deep: number;
  /** Top of the glass front above the mall's floor, or 0 if it ends over the doors. */
  tall: number;
  /** Top of the wall above the mall's floor. */
  top: number;
  /** Where the screen hangs: 1 left or 2 right for somebody who looks out, 0 for none. */
  side: number;
  /** The mall's floor above the ground in front of the doors. */
  lift: number;
}
export const DOORS = 6.6, CANOPY = 4.1;
const FLOOR = 5;
/** Frame, canopy and mullions. Real malls use bronze, white, dark metal or one strong colour. */
const LOOKS = [['#b9a27c', '#c9b691', '#4b443a'], ['#eceae4', '#f4f2ec', '#8b9296'], ['#4a4541', '#5b544d', '#2b2a29'], ['#a8322f', '#e8e4da', '#50555a']] as const;

const chance = (x: number, y: number, k: number) => { const v = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };

export function front(b: Builder, f: Front, lod: number) {
  const s = Math.sin(f.heading), c = Math.cos(f.heading), [frame, roof, bar] = LOOKS[f.design % LOOKS.length];
  /** A point `a` metres to the right of somebody who looks out, and `o` metres out from the wall. */
  const spot = (a: number, o: number) => [f.x + c * a + s * (o - 0.5), f.y - s * a + c * (o - 0.5)] as const;
  const box = (a: number, o: number, w: number, d: number, z0: number, z1: number, under = false) => { const [x, y] = spot(a, o); b.box(x, y, f.heading, w, d, z0, z1, under); };
  const post = (a: number, o: number, w: number, d: number, z1: number) => { const [x, y] = spot(a, o); b.post(x, y, f.heading, w, d, z1); };
  const panel = (a: number, o: number, w: number, z0: number, z1: number, uv: typeof PLAIN) => { const [x, y] = spot(a, 0); b.panel(x, y, f.heading, o, w, z0, z1, uv); };
  const top = f.top + f.lift, doors = Math.min(DOORS, top - 0.6), glass = f.wide - 1.2, tall = f.tall ? f.tall + f.lift : 0, open = tall > doors + 2.5;
  const lines = Math.max(2, Math.round(glass / 2.2));
  b.at(f.x + s, f.y + c);

  // ---- the hall behind the doors, in a deep frame
  b.paint('#c9d0cf', 0.95); panel(0, 0.3, glass + 0.1, 0, doors - 0.9, CELL.hall);
  b.paint(frame);
  for (const a of [-1, 1]) post((a * (f.wide - 0.6)) / 2, 0.45, 0.6, 0.9, open ? tall : doors);
  box(0, 0.45, glass, 0.9, doors - 0.9, doors, true);
  if (lod < 2) {
    b.paint(bar);
    for (let i = 1; i < lines; i++) box((i / lines - 0.5) * glass, 0.36, 0.09, 0.12, 0, doors - 0.9);
    box(0, 0.38, glass, 0.16, 2.6, 2.82);
  }
  if (!lod) { // sliding doors in the middle, with handles
    for (let i = -2; i <= 2; i++) box(i * 1.05, 0.36, 0.06, 0.1, 0, 2.6);
    b.paint('#d5d9d9'); for (const a of [-0.12, 0.12, 1.98, -1.98]) box(a, 0.44, 0.04, 0.05, 0.85, 1.5);
    b.paint('#54565a'); panel(0, 0.33, glass, 0, 0.12, PLAIN);
  }

  // ---- the glass front above them, floor by floor, up to under the name of the mall
  if (open) {
    const n = Math.max(1, Math.round((tall - 0.5 - doors) / FLOOR)), h = (tall - 0.5 - doors) / n;
    for (let i = 0; i < n; i++) { b.paint(i % 2 ? '#93a6ad' : '#9fb1b6', 1.2); panel(0, 0.3, glass + 0.1, doors + i * h, doors + (i + 1) * h, CELL.gallery); }
    b.paint(frame); box(0, 0.45, glass, 0.9, tall - 0.5, tall);
    if (lod < 2) {
      b.paint(bar);
      for (let i = 1; i < lines; i++) box((i / lines - 0.5) * glass, 0.36, 0.09, 0.12, doors, tall - 0.5);
      for (let i = 1; i < n * 2; i++) box(0, 0.36, glass, 0.1, doors + (i * h) / 2 - 0.05, doors + (i * h) / 2 + 0.05);
    }
  }

  // ---- the canopy hangs over the pavement, with lamps under it
  if (f.deep > 0 && doors > CANOPY + 1.2) {
    const w = f.wide + 1;
    b.paint(roof); box(0, f.deep / 2 + 0.45, w, f.deep - 0.9, CANOPY, CANOPY + 0.22, true);
    b.paint(frame); box(0, f.deep - 0.08, w + 0.1, 0.16, CANOPY - 0.14, CANOPY + 0.42, true);
    if (!lod) {
      b.paint('#fff1d2', -0.9);
      const many = Math.round(w / 1.8);
      for (let i = 0; i < many; i++) for (const o of f.deep > 3 ? [1.6, f.deep - 0.8] : [1.5]) {
        const [x, y] = spot(((i + 0.5) / many - 0.5) * w, o), q = 0.13, z = CANOPY - 0.01;
        b.quad([x - q, y - q, z], [x + q, y - q, z], [x + q, y + q, z], [x - q, y + q, z], [0, 0, -1]);
      }
    }
    if (lod < 2) { // rods that hold it up
      b.paint(bar);
      for (const a of [-1, 1]) {
        const p = spot(a * (f.wide / 2 - 0.3), 0.9), q = spot(a * (f.wide / 2 - 0.3), f.deep - 0.3), z0 = CANOPY + 0.2, z1 = doors - 0.35, [r0, r1] = [c * 0.05, -s * 0.05];
        for (const e of [-1, 1]) b.quad([p[0], p[1], z1 - 0.1], [q[0], q[1], z0], [q[0], q[1], z0 + 0.1], [p[0], p[1], z1], [e * r0 * 20, e * r1 * 20, 0]);
      }
    }
  }

  // ---- advertisements: one that sticks out from the wall, for people who come along the street, and a screen on the wall
  const ad = Math.floor(chance(f.x, f.y, 1) * 4);
  if (f.deep > 0 && top > 11) {
    const high = Math.min(top - 1.5, doors + 5.4), low = doors - 1.2, a = (f.side === 1 ? 1 : -1) * (f.wide / 2 + 0.25), [x, y] = spot(a, 1.2);
    b.paint('#2b2e31'); box(a, 1.1, 0.3, 2, low - 0.12, high + 0.12, true);
    b.paint('#ffffff', -0.35);
    for (const [n, turn] of [[ad, 1], [ad + 1, -1]]) b.panel(x, y, f.heading + (turn * Math.PI) / 2, 0.17, 1.7, low, high, CELL.advert(n % 4));
  }
  const over = top - 6.4;
  if (f.side && over > 8.4) {
    const z0 = Math.max(5.7, over - 5.4), w = 7.8, a = (f.side === 1 ? -1 : 1) * (f.wide / 2 + 4.6);
    b.paint('#1c1f22'); box(a, 0.2, w + 0.4, 0.4, z0 - 0.2, over + 0.2, true);
    b.paint('#ffffff', -0.5);
    for (let i = 0; i < 2; i++) panel(a + (i - 0.5) * (w / 2), 0.42, w / 2, z0, over, CELL.advert((ad + 2 + i) % 4));
  }
}
