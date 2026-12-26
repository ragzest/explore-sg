import * as THREE from 'three';
import { bar, type Pile, v } from './landmark-kit';
import { Lettering } from './lettering';
import { hall, swallow } from './worship';

/**
 * The gate of Haw Par Villa on its hill road, and in the Chinese Garden the long hall at the entrance, the stone boat and the
 * white bridge. On their mapped outlines; heights and details are by eye after photographs, see docs/LANDMARKS.md.
 * Local axes: x along the longer side, y up, z to the right of it.
 */
const GRANITE = '#6f716f', PALE = '#8d8f8b', TILES = '#d3b3a6', SLATE = '#5f6b70', MARBLE = '#eeeae0', SKY = '#4f9fc4', GOLD = '#d9b04a', CORAL = '#c9543c';

/** Four granite posts under three roofs, with the tiger over the way through. */
export function tigergate(p: Pile) {
  for (const s of [-1, 1]) {
    p.box(s * 3.7, 0, 0, 1.1, 8.2, 1.1, GRANITE).box(s * 3.7, 0, 0, 1.5, 1.1, 1.9, PALE).box(s * 3.7, 5.2, 0, 1.4, 0.3, 1.4, PALE);
    p.box(s * 8.1, 0, 0, 0.9, 5.6, 0.9, GRANITE).box(s * 8.1, 0, 0, 1.3, 0.9, 1.6, PALE);
    p.box(s * 5.9, 3.9, 0, 3.6, 0.45, 0.6, GRANITE).box(s * 5.9, 4.35, 0, 3.5, 1.1, 0.35, SKY).box(s * 5.9, 5.45, 0, 4.6, 0.4, 0.7, GRANITE);
    for (const z of [-1, 1]) {
      // Painted panels, and a golden line of writing down each post
      p.add(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 14).rotateX(Math.PI / 2).translate(s * 5.9, 4.9, z * 0.2), CORAL).add(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 10).rotateX(Math.PI / 2).translate(s * 5.9, 4.9, z * 0.22), GOLD);
      p.box(s * 3.7, 5.7, z * 0.56, 0.7, 1.5, 0.06, SKY).box(s * 3.7, 6.1, z * 0.6, 0.35, 0.7, 0.06, CORAL);
      for (let k = 0; k < 6; k++) p.box(s * 3.7, 1.6 + k * 0.6, z * 0.57, 0.34, 0.36, 0.05, GOLD);
    }
    swallow(p, s * 6.7, 6, 0, 2.9, 1.7, 1.3, false, TILES);
    p.box(s * 6.3, 5.8, 0, 4.6, 0.3, 1.6, CORAL);
  }
  p.box(0, 4.35, 0, 6.6, 0.75, 0.7, '#3d4c58').box(0, 5.2, 0, 6.4, 0.3, 0.8, GRANITE).box(0, 5.5, 0, 6.4, 1.8, 0.4, SKY).box(0, 7.3, 0, 6.6, 0.4, 0.9, GRANITE);
  for (const z of [-1, 1]) {
    // The tiger walks to the left over green rocks
    const at = z * 0.24, tiger = '#e08a2c';
    p.box(0, 5.5, at, 5, 0.3, 0.1, '#6f9a56').add(new THREE.SphereGeometry(0.42, 10, 6).scale(2.2, 0.75, 0.3).translate(0.1, 6.42, at), tiger).add(new THREE.SphereGeometry(0.33, 8, 6).scale(1, 1, 0.45).translate(-1.05, 6.68, at), tiger);
    for (const x of [-0.75, -0.4, 0.55, 0.85]) p.box(x, 5.78, at, 0.17, 0.55, 0.14, tiger);
    for (const x of [-0.5, -0.2, 0.1, 0.4, 0.7]) p.box(x, 6.2, at + z * 0.1, 0.07, 0.42, 0.08, '#3a2a1c');
    bar(p, v(0.95, 6.5, at), v(1.7, 6.95, at), 0.1, 0.12, tiger);
    for (const s of [-1, 1]) p.box(s * 2.5, 5.75, at, 0.8, 1.2, 0.1, CORAL).box(s * 2.5, 6, at + z * 0.05, 0.45, 0.7, 0.08, GOLD);
  }
  for (let k = 0; k < 7; k++) p.box(-3.6 + k * 1.2, 7.7, 0, 0.35, 0.7, 2, k % 2 ? SKY : CORAL);
  p.box(0, 8.4, 0, 9.2, 0.3, 2.6, CORAL);
  for (const z of [-1, 1]) for (let k = 0; k < 4; k++) p.add(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 14).rotateX(Math.PI / 2).translate(-1.8 + k * 1.2, 8.1, z * 1.34), CORAL).add(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 10).rotateX(Math.PI / 2).translate(-1.8 + k * 1.2, 8.1, z * 1.34), GOLD);
  swallow(p, 0, 8.6, 0, 5.3, 2.5, 2, false, TILES);
}

/** The name on the beam, towards both sides. */
export const gatename = () => new Lettering().add('HAW PAR VILLA', [0, 4.73, 0.38], [0, 1], 0.5).add('HAW PAR VILLA', [0, 4.73, -0.38], [0, -1], 0.5).mesh();

/** A long hall in five parts, the middle one higher, behind rows of red posts. */
export function longhall(p: Pile) {
  for (const [x, w, bays, h] of [[-33, 11, 5, 5], [33, 11, 5, 5], [-15.4, 6, 3, 5.6], [15.4, 6, 3, 5.6], [0, 9, 5, 7.4]] as const) hall(p, x, 0, w, h > 7 ? 7.8 : 6.6, h, bays, 1.1, h > 7 ? 4.4 : 3.3, [1], h > 7, SLATE);
}

/** A pavilion shaped like a boat of white stone, and a hall beside it on the bank. */
export function stoneboat(p: Pile) {
  const bow = new THREE.Shape([[-13.4, -4.6], [9.4, -4.6], [13.6, -2.2], [13.6, 2.2], [9.4, 4.6], [-13.4, 4.6]].map(([x, z]) => new THREE.Vector2(x, z)));
  p.add(new THREE.ExtrudeGeometry(bow, { depth: 2.6, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -1.4, 0), MARBLE);
  for (const z of [-4.4, 4.4]) { p.box(-2, 1.9, z, 22.6, 0.14, 0.2, '#faf7f0'); for (let k = 0; k <= 12; k++) p.box(-13.2 + k * 1.88, 1.2, z, 0.2, 0.95, 0.24, '#faf7f0'); }
  const lift = (x: number, w: number, d: number, h: number, bays: number, rise: number) => { hall(p, x, 0, w, d, h + 1.2, bays, 0.9, rise, [1], false, SLATE); };
  lift(-7.2, 5, 3.2, 5.6, 3, 2.6); lift(1.4, 3.2, 2.9, 3, 3, 1.8); lift(8, 2.4, 2.6, 3.9, 1, 2);
  hall(p, -14.7, -13, 6.2, 9.2, 5, 3, 1.1, 3.4, [1], false, SLATE);
}

/** White stone sides with posts and carved panels along the bridge to the garden, and arches down to the water. */
export function rainbow(p: Pile, half: number) {
  const n = 26, step = (half * 2) / n;
  for (const s of [-1, 1]) {
    const z = s * 2.1;
    p.box(0, -0.7, s * 1.75, half * 2, 1.12, 0.9, MARBLE).box(0, 1.22, z, half * 2, 0.16, 0.34, '#faf7f0');
    for (let k = 0; k <= n; k++) {
      const x = -half + k * step;
      p.box(x, 0.3, z, 0.34, 1.25, 0.4, '#faf7f0').add(new THREE.SphereGeometry(0.2, 7, 5).translate(x, 1.7, z), '#faf7f0');
      if (k < n) p.box(x + step / 2, 0.42, z, step - 0.4, 0.62, 0.16, MARBLE);
      if (k < n && k % 2 === 0) p.add(new THREE.CylinderGeometry(step * 0.72, step * 0.72, 0.1, 16, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 0.36).rotateX(-Math.PI / 2).translate(x + step, -0.68, s * 2.18), '#4a5552');
    }
  }
}
export const COURTS: Record<string, { draw: (p: Pile) => void; turn: number }> = { hawpar: { draw: tigergate, turn: 0 }, longhall: { draw: longhall, turn: Math.PI }, stoneboat: { draw: stoneboat, turn: 0 } };
