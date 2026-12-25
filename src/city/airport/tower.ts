import type * as THREE from 'three';
import { Builder } from '../build';

/** Seletar's control tower. The spot is read from the aerodrome chart (AIP Singapore, AD-2-WSSL-ADC-1) and laid on the mapped
 * building. The top is 32 m above the sea (CAAS). Its shape is made up, except for the glass all around the cab. */
const X = 3957.3, Y = 5905.2, HEADING = (33.33 * Math.PI) / 180;
/** Height of the roof. The ground lies 9 m above the sea here, and the mast on the roof takes the last 2 m. */
const TOP = 21;
/** East, north, and metres above the ground. */
export const BEACON = [X, Y, TOP + 0.9] as const;

export function tower(material: THREE.Material) {
  const b = new Builder(X, Y).at(X, Y), SIDES = 8;
  /** A ring of eight walls between two heights, each with its own half width. */
  const ring = (r0: number, r1: number, z0: number, z1: number) => {
    const at = (i: number, r: number, z: number) => { const a = HEADING + ((i + 0.5) / SIDES) * Math.PI * 2, d = r / Math.cos(Math.PI / SIDES); return [X + Math.sin(a) * d, Y + Math.cos(a) * d, z] as const; };
    for (let i = 0; i < SIDES; i++) { const a = HEADING + ((i + 1) / SIDES) * Math.PI * 2; b.quad(at(i + 1, r0, z0), at(i, r0, z0), at(i, r1, z1), at(i + 1, r1, z1), [Math.sin(a), Math.cos(a), 0]); }
  };
  const lid = (r: number, z: number, up: 1 | -1) => {
    const at = (i: number) => { const a = HEADING + ((i + 0.5) / SIDES) * Math.PI * 2, d = r / Math.cos(Math.PI / SIDES); return [X + Math.sin(a) * d, Y + Math.cos(a) * d, z] as const; };
    for (let i = 0; i < SIDES; i++) b.tri([X, Y, z], at(i), at(i + 1), [0, 0, up]);
  };
  b.paint('#e4e2da'); ring(4.2, 4.2, 0, TOP - 7.6);
  // Dark slits on the shaft, one for each landing of the stairs
  b.paint('#39444c', 0.25); for (let z = 3; z < TOP - 9; z += 3.2) for (const side of [0, 1]) b.panel(X, Y, HEADING + side * Math.PI, 4.23, 1.5, z, z + 1.3, [0.001, 0.001, 0.001, 0.001]);
  b.paint('#d5d3ca'); ring(4.2, 6.4, TOP - 7.6, TOP - 6.2); ring(6.4, 6.4, TOP - 6.2, TOP - 4.4); lid(6.4, TOP - 4.4, 1);
  // The glass leans outwards, so that lamps inside do not mirror in it
  b.paint('#2c4a57', 0.35); ring(4.9, 5.7, TOP - 4.4, TOP - 1);
  b.paint('#eceae3'); lid(6.3, TOP - 1, -1); ring(6.3, 6.3, TOP - 1, TOP - 0.3); lid(6.3, TOP - 0.3, 1);
  // Posts between the panes, and a rail around the walkway
  for (let i = 0; i < SIDES; i++) {
    const a = HEADING + ((i + 0.5) / SIDES) * Math.PI * 2, d = 5.75;
    b.paint('#d5d3ca').box(X + Math.sin(a) * d, Y + Math.cos(a) * d, a, 0.22, 0.6, TOP - 4.4, TOP - 1);
  }
  b.paint('#8d9498'); ring(6.35, 6.35, TOP - 3.5, TOP - 3.4);
  b.paint('#c9c9c4').box(X, Y, HEADING, 1.6, 1.6, TOP - 0.3, TOP + 0.6);
  b.box(X, Y, HEADING, 0.14, 0.14, TOP + 0.6, TOP + 2);
  return b.mesh(material);
}
