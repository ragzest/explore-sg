import type { Builder } from '../build';
import { PLAIN } from '../sheet';

/** The kinds in pipeline/city/schools.py. */
export const SIGN = 0, GATE = 1, HUT = 2, FLAGS = 3;
/** Heading is the way out to the street. `wide` is the length of the wall or the width of the gate in metres, `tone` picks the colours of one school. 8 more means that the wall is on the left of the gate for somebody who looks out. A gate is placed by its post on that side. */
export interface Item { x: number; y: number; heading: number; kind: number; wide: number; tone: number }
/** Wall, trim. Letters are dark, so the walls are pale. */
const LOOKS = [['#e6e0d2', '#8f3b2d'], ['#d8d9d4', '#2f5d86'], ['#e9e2cf', '#3f6b52'], ['#c9a58d', '#6d3a2c'], ['#dfe3e4', '#a8322f'], ['#d9cfb8', '#4b5a68']] as const;

/** The crescent and the five stars on the red half of the national flag, on both sides. */
function moon(b: Builder, x: number, y: number, along: readonly [number, number], out: readonly [number, number]) {
  const round = (u: number, z: number, r: number, off: number) => {
    for (const e of [1, -1]) for (let i = 0; i < 8; i++) {
      const at = (k: number, q: number) => { const v = u + Math.cos((k / 8) * 2 * Math.PI) * q; return [x + along[0] * v + out[0] * off * e, y + along[1] * v + out[1] * off * e, z + Math.sin((k / 8) * 2 * Math.PI) * q] as const; };
      b.tri(at(0, 0), at(i, r), at(i + 1, r), [out[0] * e, out[1] * e, 0]);
    }
  };
  b.paint('#f4f4f1'); round(0, 8.97, 0.2, 0.012);
  b.paint('#d1202f'); round(0.08, 8.96, 0.18, 0.02);
  b.paint('#f4f4f1'); for (let i = 0; i < 5; i++) { const k = (i / 5) * 2 * Math.PI + Math.PI / 2; round(0.17 + Math.cos(k) * 0.1, 8.95 + Math.sin(k) * 0.1, 0.03, 0.028); }
}

export function item(b: Builder, from: Item, lod: number) {
  const f = { ...from };
  const s = Math.sin(f.heading), c = Math.cos(f.heading), [wall, trim] = LOOKS[(f.tone % 8) % LOOKS.length];
  /** A point `a` metres to the right of somebody who looks out to the street, and `o` metres towards the street. */
  const spot = (a: number, o: number) => [f.x + c * a + s * o, f.y - s * a + c * o] as const;
  const box = (a: number, o: number, w: number, d: number, z0: number, z1: number, under = false) => { const [x, y] = spot(a, o); b.box(x, y, f.heading, w, d, z0, z1, under); };
  const post = (a: number, o: number, w: number, d: number, z1: number) => { const [x, y] = spot(a, o); b.post(x, y, f.heading, w, d, z1); };
  b.at(f.x, f.y);
  if (f.kind === SIGN) { // the wall with the name, on a planted foot
    b.paint(wall); post(0, 0, f.wide, 0.4, 1.75);
    b.paint(trim); post(-f.wide / 2 + 0.3, 0.02, 0.6, 0.5, 2.15); box(0, 0, f.wide + 0.1, 0.5, 1.75, 1.87);
    if (!lod) { b.paint('#6b6a63'); post(0, 0.26, f.wide - 0.8, 0.14, 0.3); b.paint('#fff3d8', -0.6); for (const a of [-0.25, 0.25]) box(a * f.wide, 0.36, 0.3, 0.08, 0.3, 0.38); }
  } else if (f.kind === GATE) { // a sliding gate that stands open beside its lane, between two posts
    const h = f.wide / 2 + 0.3, side = f.tone >= 8 ? 1 : -1;
    [f.x, f.y] = spot(side * h, 0);
    b.paint(wall); for (const a of [-1, 1]) post(a * h, 0, 0.6, 0.6, 2.3);
    b.paint(trim); for (const a of [-1, 1]) box(a * h, 0, 0.72, 0.72, 2.3, 2.42);
    const leaf = Math.min(f.wide * 0.5, 3.2), mid = side * (h + 0.35 + leaf / 2);
    b.paint('#4d565b'); box(mid, -0.5, leaf, 0.06, 0.15, 0.27); box(mid, -0.5, leaf, 0.06, 1.7, 1.8);
    if (lod) return;
    for (let i = 0; i <= leaf / 0.18; i++) box(mid - leaf / 2 + i * 0.18, -0.5, 0.03, 0.03, 0.2, 1.75);
    b.paint('#c8a63c'); box(0, 0, f.wide, 0.12, 0, 0.02);
  } else if (f.kind === HUT) {
    b.paint('#e4e1d8'); post(0, 0, 2.2, 2.2, 2.6);
    b.paint('#dfe3e4'); box(0, 0, 3, 3, 2.6, 2.78, true); b.paint(trim); box(0, 0, 3.06, 3.06, 2.62, 2.72);
    const [x, y] = spot(0, 0);
    b.paint('#3c4a50', 0.5); for (let k = 0; k < 3; k++) b.panel(x, y, f.heading + ((k - 1) * Math.PI) / 2, 1.115, 1.7, 1, 2.1, PLAIN);
    if (!lod) { b.paint('#8b9296'); for (let k = 0; k < 3; k++) b.panel(x, y, f.heading + ((k - 1) * Math.PI) / 2, 1.125, 0.06, 1, 2.1, PLAIN); }
  } else { // two or three flagpoles on a step, the national flag on the first
    b.paint('#c9c6bd'); post(0, 0, 4.6, 0.8, 0.22);
    [-1.6, 0, 1.6].forEach((a, i) => {
      b.paint('#eceeee'); box(a, 0, 0.09, 0.09, 0.2, 9.5); if (!lod) box(a, 0, 0.18, 0.18, 9.5, 9.62);
      const flag = (col: string, z0: number, z1: number) => { b.paint(col); const [x, y] = spot(a, 0), dx = c * 1.65, dy = -s * 1.65; for (const e of [1, -1]) b.quad([x + c * 0.06, y - s * 0.06, z0], [x + dx, y + dy, z0 - 0.35], [x + dx, y + dy, z1 - 0.35], [x + c * 0.06, y - s * 0.06, z1], [s * e, c * e, 0]); };
      if (i === 1) { flag('#d1202f', 8.75, 9.35); flag('#f4f4f1', 8.15, 8.75); if (!lod) moon(b, ...spot(a + 0.42, 0), [c, -s], [s, c]); } else if (i === 0) { flag(trim, 8.25, 9.25); }
    });
  }
}
