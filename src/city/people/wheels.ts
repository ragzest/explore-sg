import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BALL } from './hoops';
import { LOOKS } from './looks';

export type Wheels = 'pram' | 'chair';
/** Things that are drawn like people. */
export type Thing = Wheels | 'ball';
/** Their numbers among the bodies, after all the people. */
export const MODEL: Record<Thing, number> = { pram: LOOKS.length, chair: LOOKS.length + 1, ball: LOOKS.length + 2 };
/** Height of the handle of a pram, and how far it is behind the middle, metres. */
export const HANDLE = { y: 1, z: 0.42 };
/** How far in front of the shoulders the hands hold it, and how far whoever pushes is behind the middle of the pram. */
export const HOLD = 0.4, PUSH = HANDLE.z + HOLD;
/** At most this many wheelchairs at a time. */
export const CHAIRS = 6;
/** How much higher than on a bench people sit in a wheelchair, so that their feet are on the rest. */
export const RAISED = 0.09;

const DARK = [30, 31, 34], METAL = [135, 138, 142], RUBBER = [22, 22, 23], SHEET = [214, 205, 190], CLOTH = [255, 255, 255];
type Rgb = number[];
/** One piece in one colour. `cloth` takes the colour that is picked for each one. */
function piece(g: THREE.BufferGeometry, rgb: Rgb, cloth = false) {
  g = g.index ? g : g.clone();
  if (!g.index) g.setIndex([...Array(g.getAttribute('position').count).keys()]);
  const n = g.getAttribute('position').count, all = (...v: number[]) => Float32Array.from({ length: n * v.length }, (_, i) => v[i % v.length]);
  g.setAttribute('uv', new THREE.BufferAttribute(all(0, 0), 2)); g.setAttribute('aBone', new THREE.BufferAttribute(all(0, 0, 0), 3));
  g.setAttribute('aWeight', new THREE.BufferAttribute(Uint8Array.from(all(255, 0, 0)), 3, true)); g.setAttribute('aRgb', new THREE.BufferAttribute(Uint8Array.from(all(...rgb)), 3, true));
  g.setAttribute('aPart', new THREE.BufferAttribute(all(cloth ? 1 : 0), 1)); g.setAttribute('aNear', new THREE.BufferAttribute(all(0), 1));
  return g;
}
const box = (w: number, h: number, l: number, x: number, y: number, z: number, rgb: Rgb, cloth = false, tilt = 0) => piece(new THREE.BoxGeometry(w, h, l).rotateX(tilt).translate(x, y, z), rgb, cloth);
const wheel = (r: number, w: number, x: number, z: number) => piece(new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2).translate(x, r, z), RUBBER);
const hub = (r: number, w: number, x: number, z: number) => piece(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w, 8, 1).rotateZ(Math.PI / 2).translate(x, r, z), METAL);
/** A tube from one point to another. */
function tube(a: [number, number, number], b: [number, number, number], r: number, rgb: Rgb) {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), g = new THREE.CylinderGeometry(r, r, d.length(), 6, 1);
  return piece(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), rgb);
}
const both = (f: (side: number) => THREE.BufferGeometry[]) => [-1, 1].flatMap(f);

/** Both face -z, stand on the ground and are in metres. Sizes are those of ordinary models. */
export function wheels(kind: Thing) {
  if (kind === 'ball') { const g = piece(new THREE.SphereGeometry(BALL, 14, 10), [196, 92, 38]); g.computeBoundingBox(); g.computeBoundingSphere(); return g; }
  const parts = kind === 'pram' ? [
    ...both((s) => [
      wheel(0.12, 0.04, s * 0.24, 0.3), hub(0.12, 0.05, s * 0.24, 0.3), wheel(0.09, 0.04, s * 0.2, -0.34), hub(0.09, 0.05, s * 0.2, -0.34),
      tube([s * 0.23, HANDLE.y, HANDLE.z], [s * 0.21, 0.42, 0.02], 0.013, METAL), tube([s * 0.21, 0.42, 0.02], [s * 0.2, 0.1, -0.34], 0.013, METAL), tube([s * 0.21, 0.5, 0.08], [s * 0.23, 0.13, 0.3], 0.013, METAL),
    ]),
    tube([-0.24, HANDLE.y, HANDLE.z], [0.24, HANDLE.y, HANDLE.z], 0.018, DARK), tube([-0.23, 0.13, 0.3], [0.23, 0.13, 0.3], 0.01, METAL),
    // The seat, a blanket, the hood and the basket
    box(0.36, 0.05, 0.34, 0, 0.45, -0.1, DARK, false, 0.12), box(0.36, 0.5, 0.05, 0, 0.68, 0.13, DARK, false, 0.35), box(0.3, 0.13, 0.4, 0, 0.52, -0.12, SHEET, false, 0.2), box(0.3, 0.26, 0.04, 0, 0.36, -0.29, CLOTH, true, -0.15),
    piece(new THREE.CylinderGeometry(0.27, 0.27, 0.4, 10, 1, false, -0.5, 1.9).rotateZ(Math.PI / 2).translate(0, 0.78, 0.02), CLOTH, true),
    box(0.34, 0.14, 0.34, 0, 0.24, 0.08, DARK),
  ] : [
    ...both((s) => [
      wheel(0.17, 0.06, s * 0.26, 0.2), hub(0.17, 0.07, s * 0.26, 0.2), wheel(0.1, 0.05, s * 0.23, -0.3), hub(0.1, 0.06, s * 0.23, -0.3),
      tube([s * 0.23, 0.2, -0.3], [s * 0.23, 0.33, -0.14], 0.016, METAL),
      // Arm rests on posts
      box(0.06, 0.04, 0.34, s * 0.29, 0.76, 0, DARK), tube([s * 0.29, 0.45, 0.12], [s * 0.29, 0.75, 0.12], 0.014, METAL),
      tube([s * 0.13, 0.42, -0.24], [s * 0.13, 0.07, -0.5], 0.014, METAL),
    ]),
    tube([0.29, 0.77, -0.15], [0.29, 0.86, -0.16], 0.012, RUBBER),
    box(0.44, 0.2, 0.44, 0, 0.29, 0.1, DARK), box(0.46, 0.07, 0.46, 0, 0.475, 0, CLOTH, true), box(0.44, 0.5, 0.06, 0, 0.75, 0.24, CLOTH, true, 0.12), box(0.38, 0.025, 0.26, 0, 0.065, -0.55, DARK),
  ];
  const g = mergeGeometries(parts);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.75), new THREE.Vector3(0.4, 1.2, 0.6)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.55, 0), 0.95);
  return g;
}
