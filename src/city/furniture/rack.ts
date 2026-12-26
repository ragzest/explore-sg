import type { Builder } from '../build';
import type { Spot } from '../types';
import { at } from './round';

/** Shared bicycles, green or blue, fill many racks. The rest are people's own. */
const BIKES = ['#3fae49', '#2b2f33', '#3fae49', '#d2452f', '#2f7fc4', '#3fae49', '#d9dcdd', '#2f7fc4', '#e0a92e'];
const hash = (x: number, y: number) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
const part = (b: Builder, s: Spot, r: number, f: number, w: number, d: number, z0: number, z1: number, under = false) => { const [x, y] = at(s, r, f); b.box(x, y, s.heading, w, d, z0, z1, under); };

/** A parked bicycle across a rack, its wheels as thin eight-sided rings seen from both sides. */
function bicycle(b: Builder, x: number, y: number, along: number, colour: string) {
  const d = [Math.sin(along), Math.cos(along)], n = [d[1], -d[0]];
  const at = (l: number, z: number, o = 0): [number, number, number] => [x + d[0] * l + n[0] * o, y + d[1] * l + n[1] * o, z];
  const bar = (l0: number, z0: number, l1: number, z1: number, t: number) => {
    const l = Math.hypot(l1 - l0, z1 - z0), a = (z1 - z0) / l * t, c = (l1 - l0) / l * t;
    for (const o of [-1, 1]) b.quad(at(l0 + a, z0 - c, o * 0.02), at(l1 + a, z1 - c, o * 0.02), at(l1 - a, z1 + c, o * 0.02), at(l0 - a, z0 + c, o * 0.02), [n[0] * o, n[1] * o, 0]);
  };
  b.paint('#24282a');
  for (const w of [-0.52, 0.52]) for (let k = 0; k < 14; k++) {
    const p = (k / 14) * Math.PI * 2, q = ((k + 1) / 14) * Math.PI * 2;
    for (const o of [-1, 1]) b.quad(at(w + Math.cos(p) * 0.33, 0.34 + Math.sin(p) * 0.33, o * 0.02), at(w + Math.cos(q) * 0.33, 0.34 + Math.sin(q) * 0.33, o * 0.02), at(w + Math.cos(q) * 0.295, 0.34 + Math.sin(q) * 0.295, o * 0.02), at(w + Math.cos(p) * 0.295, 0.34 + Math.sin(p) * 0.295, o * 0.02), [n[0] * o, n[1] * o, 0]);
  }
  b.paint(colour);
  bar(-0.52, 0.34, -0.2, 0.8, 0.02); bar(-0.2, 0.8, 0.38, 0.85, 0.025); bar(-0.05, 0.32, 0.38, 0.85, 0.025); bar(-0.05, 0.32, -0.22, 0.92, 0.02); bar(-0.52, 0.34, -0.05, 0.32, 0.018); bar(0.52, 0.34, 0.36, 1, 0.02);
  b.paint('#8d9598'); bar(-0.05, 0.32, 0.1, 0.18, 0.012); bar(-0.52, 0.34, -0.05, 0.3, 0.008); for (const w of [-0.52, 0.52]) for (let k = 0; k < 4; k++) { const c = Math.cos(k * 0.785) * 0.3, z = Math.sin(k * 0.785) * 0.3; bar(w - c, 0.34 - z, w + c, 0.34 + z, 0.003); }
  b.paint('#1d2022'); b.box(x + d[0] * 0.36, y + d[1] * 0.36, along, 0.5, 0.05, 0.98, 1.03); b.box(x - d[0] * 0.23, y - d[1] * 0.23, along, 0.13, 0.26, 0.92, 0.98);
}

/** A bicycle rack with `n` places, about half of them taken. */
export function rack(b: Builder, s: Spot, near: boolean, n: number, roof: boolean) {
  // Rows of up to 14 places, 0.6 m apart, with an aisle between the rows
  const places = Math.min(n, near ? 42 : 28), rows = Math.ceil(places / 14), across = [Math.cos(s.heading), -Math.sin(s.heading)], fwd = [Math.sin(s.heading), Math.cos(s.heading)];
  for (let r = 0; r < rows; r++) {
    const k = Math.min(14, places - r * 14), f = (r - (rows - 1) / 2) * 2.9, long = k * 0.6;
    b.paint('#8c9598'); part(b, s, 0, f + 0.52, long, 0.06, 0.02, 0.07); part(b, s, 0, f - 0.52, long, 0.06, 0.02, 0.07);
    if (near) for (let i = 0; i < k; i++) {
      const o = (i - (k - 1) / 2) * 0.6, x = s.x + across[0] * o + fwd[0] * f, y = s.y + across[1] * o + fwd[1] * f, h = hash(x, y);
      b.paint('#8c9598'); part(b, s, o + 0.17, f + 0.5, 0.04, 0.04, 0, 0.6); part(b, s, o + 0.17, f + 0.2, 0.04, 0.6, 0.56, 0.6, true);
      if (h < 0.55) bicycle(b, x, y, s.heading + (h < 0.27 ? 0 : Math.PI), BIKES[Math.floor(h * 100) % BIKES.length]);
    }
    if (roof) {
      b.paint('#cfd5d4'); part(b, s, 0, f, long + 0.6, 2.3, 2.45, 2.55, true);
      b.paint('#7d878a'); for (const e of [-1, 1]) part(b, s, e * long / 2, f - 0.9, 0.1, 0.1, 0, 2.45);
    }
  }
}
