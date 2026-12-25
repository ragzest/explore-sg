import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Vehicles that serve aircraft. They face -z and stand on y = 0. */
const part = (g: THREE.BufferGeometry, colour: string) => {
  const n = g.getAttribute('position').count, a = new Float32Array(n * 3), c = new THREE.Color(colour);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.deleteAttribute('uv');
  // Tells the paint of the aircraft that this is a vehicle
  g.setAttribute('aDo', new THREE.BufferAttribute(new Float32Array(n * 3).fill(-1), 3));
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: string, tilt = 0) => part(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), colour);
const DARK = '#1e2022', GLASS = '#26343d', WHITE = '#eceded', YELLOW = '#e3b21f', STEEL = '#9aa1a5';
const wheels = (track: number, r: number, ...at: number[]) => at.flatMap((z) => [-1, 1].map((s) => part(new THREE.CylinderGeometry(r, r, 0.35, r < 0.3 ? 5 : 8).rotateZ(Math.PI / 2).translate(s * track, r, z), DARK)));
/** A truck cab at the front of a chassis of the given length. */
const cab = (length: number, colour: string) => [box(2.4, 1.5, 1.9, 0, 1.65, -length / 2 + 0.95, colour), box(2.42, 0.62, 1.3, 0, 2.05, -length / 2 + 0.85, GLASS), box(2.3, 0.3, length, 0, 0.8, 0, '#3a3e41'), ...wheels(1, 0.48, -length / 2 + 1.2, length / 2 - 1.6)];
/** Scissor legs, as two crossed bars on each side. */
const scissor = (top: number, reach: number, z: number) => [-1, 1].flatMap((s) => [-1, 1].map((d) => box(0.14, 0.2, Math.hypot(top, reach), s, 1 + top / 2, z, STEEL, d * Math.atan2(top, reach))));

const made: Record<string, THREE.BufferGeometry[]> = {
  tug: [box(2.9, 0.9, 7.6, 0, 1, 0, WHITE), box(1.5, 0.95, 1.6, -0.55, 1.9, -2.6, WHITE), box(1.54, 0.55, 1.4, -0.55, 2, -2.6, GLASS), box(2.94, 0.2, 7.64, 0, 0.75, 0, YELLOW), box(0.18, 0.18, 4, 0, 0.7, 5.6, YELLOW), ...wheels(1.25, 0.6, -2.4, 2.4)],
  belt: [box(2, 0.7, 6.4, 0, 0.8, 0, WHITE), box(1, 0.9, 1.1, -0.45, 1.5, 0.9, WHITE), box(0.95, 0.24, 8.4, 0.45, 2.05, -0.6, '#303437', 0.24), box(1.08, 0.12, 8.4, 0.45, 1.9, -0.6, YELLOW, 0.24), ...wheels(0.85, 0.42, -2.2, 2.2)],
  dollies: [box(1.5, 0.8, 2.7, 0, 0.85, -8.4, WHITE), box(1.4, 0.9, 1, 0, 1.6, -8, GLASS), box(1.5, 0.08, 1.4, 0, 2.1, -8, WHITE), ...wheels(0.65, 0.4, -9.3, -7.5),
    ...[0, 1, 2, 3].flatMap((i) => [box(1.7, 0.16, 3.3, 0, 0.5, -5 + i * 3.9, '#55595c'), box(1.55, 1.55, 2.9, 0, 1.38, -5 + i * 3.9, i % 3 === 1 ? '#8fa7bd' : '#c9cdcf'), box(1.58, 0.05, 2.95, 0, 1.1, -5 + i * 3.9, '#8a9094'), ...wheels(0.7, 0.24, -6 + i * 3.9, -4 + i * 3.9)])],
  catering: [...cab(8.4, WHITE), ...scissor(2.6, 4.6, 0.9), box(2.5, 2.3, 6.2, 0, 4.85, 0.9, WHITE), box(2.52, 0.35, 6.22, 0, 5.4, 0.9, '#3f78a8'), box(2.4, 0.12, 1.9, 0, 3.72, -3.1, STEEL), box(0.06, 1, 1.9, 1.17, 4.25, -3.1, YELLOW), box(0.06, 1, 1.9, -1.17, 4.25, -3.1, YELLOW)],
  fuel: [...cab(9.6, WHITE), box(2.2, 1.5, 5.2, 0, 1.7, 1.7, '#d5d8d9'), box(2.24, 0.3, 5.24, 0, 1.75, 1.7, '#2f7a4d'), box(2.2, 0.14, 2.2, 0, 3.3, 2.6, STEEL), box(0.1, 0.9, 2.2, 1.05, 2.85, 2.6, YELLOW)],
  power: [box(1.7, 1.3, 2.9, 0, 1.05, 0, YELLOW), box(1.72, 0.5, 1.6, 0, 1.2, 0, '#4a4e50'), box(0.1, 0.1, 1.6, 0, 0.5, -2.1, DARK), ...wheels(0.7, 0.32, -0.9, 0.9)],
  stairs: [box(1.8, 0.6, 5.6, 0, 0.75, 0.8, WHITE), box(1.5, 0.2, 6.4, 0, 2.15, 0.9, STEEL, 0.52), box(0.08, 1, 6.4, 0.78, 2.8, 0.9, '#d9dcdd', 0.52), box(0.08, 1, 6.4, -0.78, 2.8, 0.9, '#d9dcdd', 0.52), box(1.7, 0.16, 1.6, 0, 3.4, -2.6, STEEL), box(0.08, 1.1, 1.6, 0.8, 4, -2.6, WHITE), box(0.08, 1.1, 1.6, -0.8, 4, -2.6, WHITE), box(0.2, 2.8, 0.2, 0.7, 2, -2.2, STEEL), box(0.2, 2.8, 0.2, -0.7, 2, -2.2, STEEL), ...wheels(0.8, 0.4, -1.2, 2.8)],
  loader: [box(3.6, 0.5, 9, 0, 0.75, 0, '#d9dcdd'), box(3.3, 0.35, 5.4, 0, 2.75, 1.4, STEEL), ...scissor(1.8, 4, 1.4), box(3.4, 0.35, 2.7, 0, 3.05, -3.1, YELLOW), ...scissor(2, 1.8, -3.1), box(0.9, 1.6, 0.9, 1.9, 4, -3.4, WHITE), box(2.4, 1.6, 3, 0, 3.75, 1.2, '#c3c8cb'), ...wheels(1.5, 0.45, -3.4, 0, 3.4)],
};
export type Vehicle = 'tug' | 'belt' | 'dollies' | 'catering' | 'fuel' | 'power' | 'stairs' | 'loader';
export const VEHICLES = Object.fromEntries(Object.entries(made).map(([k, v]) => [k, mergeGeometries(v)!])) as Record<Vehicle, THREE.BufferGeometry>;
