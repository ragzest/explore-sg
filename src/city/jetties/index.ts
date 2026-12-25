import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patch } from '../../engine/materials';
import type { Open, Spot } from '../types';

// Keep in step with pipeline/city/jetties.py
const PIPES = 1, ARM = 2, MAST = 3;
/** Top of the deck above still water, as in src/city/piers. */
const DECK = 2.6;

function tinted(g: THREE.BufferGeometry, colour: string) {
  const out = g.index ? g.toNonIndexed() : g, n = out.getAttribute('position').count, a = new Float32Array(n * 3), c = new THREE.Color(colour);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.deleteAttribute('uv'); out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: string) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour);
/** A round bar from one point to another, in the plane of the arm unless x differs. */
function bar(a: [number, number, number], b: [number, number, number], r: number, colour: string, seg = 7) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), way = to.clone().sub(from), g = new THREE.CylinderGeometry(r, r, way.length(), seg, 1, true);
  return tinted(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), colour);
}

/** One metre of rack, stretched along x: four pipes on low sleepers. */
const PIPE: [number, number, string][] = [[-0.5, 0.17, '#c9cccb'], [-0.05, 0.22, '#b9bfc0'], [0.4, 0.13, '#d8d2bf'], [0.68, 0.09, '#a8543c']];
const pipes = mergeGeometries([
  ...PIPE.map(([z, r, c]) => bar([-0.5, 0.35 + r, z], [0.5, 0.35 + r, z], r, c)), box(0.03, 0.35, 1.5, -0.3, 0.175, 0, '#8b8982'), box(0.03, 0.35, 1.5, 0.3, 0.175, 0, '#8b8982'),
])!.translate(0, DECK, 0);
const pipesFar = box(1, 0.45, 1.4, 0, DECK + 0.42, 0, '#bfc2c0');

/** A marine loading arm at rest, folded upright: riser, inner arm, outer arm hanging back down, and the counterweight. The sea is at -z. */
const arm = mergeGeometries([
  bar([0, 0, 0], [0, 6.2, 0], 0.27, '#d9d9d3'), box(1.1, 0.25, 1.1, 0, 0.12, 0, '#8b8982'), bar([0, 6.2, 0], [0, 14, -1.6], 0.19, '#e2b93b'), bar([0.35, 14, -1.6], [0.35, 6.6, -2.3], 0.16, '#e2b93b'),
  bar([-0.1, 14, -1.6], [0.5, 14, -1.6], 0.42, '#b98f22'), bar([0, 6.2, 0], [0, 3.6, 1.5], 0.16, '#c7a234'), box(0.9, 1.1, 0.9, 0, 3.5, 1.6, '#6e7376'), box(0.5, 0.7, 0.5, 0.35, 6.3, -2.3, '#b5452f'),
])!.translate(0, DECK, 0);
const armFar = mergeGeometries([box(0.5, 6.2, 0.5, 0, 3.1, 0, '#d9d9d3'), box(0.6, 8, 1.1, 0.1, 10.2, -1, '#d6b043')])!.translate(0, DECK, 0);

/** A mast with floodlights, a platform and a fire monitor. */
const mast = mergeGeometries([
  ...[[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]].map(([x, z]) => bar([x, 0, z], [x * 0.5, 16, z * 0.5], 0.07, '#aab0b2', 4)),
  ...[2, 5, 8, 11, 14].map((y) => box(1.4 - y * 0.045, 0.07, 1.4 - y * 0.045, 0, y, 0, '#98a0a3')), box(2.4, 0.15, 2.4, 0, 9, 0, '#8d9698'), bar([0, 9.1, 0], [0, 10.2, 0], 0.12, '#b5452f'), bar([0, 10.2, 0.2], [0, 10.7, -1.1], 0.13, '#b5452f'),
])!.translate(0, DECK, 0);
const mastFar = box(0.9, 16, 0.9, 0, DECK + 8, 0, '#a2a9ab');
const lamps = mergeGeometries([-0.8, 0, 0.8].flatMap((x) => [box(0.6, 0.35, 0.3, x, 16.2, -0.4, '#f4efdf'), box(0.6, 0.35, 0.3, x, 16.2, 0.4, '#f4efdf')]))!.translate(0, DECK, 0);

/** Stands on the deck, which is level above the sea and climbs with the land at the shore. */
const VERT = '#ifdef USE_INSTANCING\n transformed.y += max(terra(instanceMatrix[3].xz).x * uLift - 2.4, 0.);\n #endif';
const steel = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'jetties', { vert: VERT, fragPars: 'uniform float uData;', frag: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78), uData * .8);' });
const light = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'jetties-light', { vert: VERT, fragPars: 'uniform float uNight;', fragEnd: 'outgoingLight += vec3(1.6, 1.4, 1.05) * uNight;' });
const shade = patch(new THREE.MeshDepthMaterial(), 'jetties-depth', { vert: VERT });

function lay(model: THREE.BufferGeometry, material: THREE.Material, spots: Spot[], long: (s: Spot) => number, shadow: boolean) {
  const m = new THREE.InstancedMesh(model, material, spots.length), at = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), k = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach((s, i) => m.setMatrixAt(i, at.compose(p.set(s.x, 0, -s.y), q.setFromAxisAngle(up, -s.heading), k.set(long(s), 1, 1))));
  m.computeBoundingSphere(); m.boundingSphere!.radius += 60;
  m.castShadow = shadow; m.receiveShadow = true; m.customDepthMaterial = shade;
  return m;
}

const open: Open = () => ({
  rings: [600, 2600],
  block(spots, tile, lod) {
    const g = new THREE.Group(), one = () => 1;
    const put = (kind: number, model: THREE.BufferGeometry, material: THREE.Material, long: (s: Spot) => number, shadow = !lod) => { const l = spots.filter((s) => s.kind === kind); if (l.length) g.add(lay(model, material, l, long, shadow)); };
    put(PIPES, lod ? pipesFar : pipes, steel, (s) => tile.p_len[s.i] / 8, false);
    put(ARM, lod ? armFar : arm, steel, one);
    put(MAST, lod ? mastFar : mast, steel, one);
    put(MAST, lamps, light, one, false);
    return g;
  },
});
export default open;
