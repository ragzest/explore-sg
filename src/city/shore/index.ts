import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patch } from '../../engine/materials';
import type { Open, Spot } from '../types';

/** What the edge of the water is made of. Keep in step with pipeline/city/shore.py */
const BUND = 1, ROCKS = 2, BEACH = 3, WALL = 4, BANK = 5, PROMENADE = 6, CANAL = 7, GATE = 8;
/** Every model is one step of the shore: 9 m along x, land at +z, water at -z. */
const STEP = 9;

let seed = 5;
const rnd = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);

function tinted(g: THREE.BufferGeometry, colour: string, vary = 0) {
  const out = g.index ? g.toNonIndexed() : g, n = out.getAttribute('position').count, a = new Float32Array(n * 3), c = new THREE.Color(colour).multiplyScalar(1 + rnd(-vary, vary));
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.deleteAttribute('uv'); out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: string) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour);

function boulder(size: number, x: number, y: number, z: number, colour: string, detail = 0) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute('position'), seen = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
    if (!seen.has(key)) seen.set(key, rnd(0.72, 1.12));
    const k = seen.get(key)!;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.72, p.getZ(i) * k);
  }
  g.rotateY(rnd(0, 6)).rotateX(rnd(-0.4, 0.4)).scale(size * rnd(0.85, 1.25), size, size).translate(x, y, z);
  g.computeVertexNormals();
  return tinted(g, colour, 0.14);
}

/** Granite blocks tipped on a slope, as along East Coast Park and the reclaimed coast. */
function heap(colours: string[], rows: number, size: number, reach: number, top: number) {
  const out: THREE.BufferGeometry[] = [];
  for (let r = 0; r < rows; r++) {
    const n = Math.round(STEP / (size * 1.55)), t = r / (rows - 1);
    for (let i = 0; i < n; i++) out.push(boulder(size * rnd(0.75, 1.2), ((i + 0.5 + (r % 2 ? 0.35 : 0)) / n - 0.5) * STEP + rnd(-0.2, 0.2), top * (1 - t) - 0.1, 0.6 - t * reach + rnd(-0.3, 0.3), colours[Math.floor(rnd(0, colours.length))]));
  }
  return mergeGeometries(out)!;
}
/** The same slope as one bumpy strip. */
function slope(colour: string, reach: number, top: number) {
  const g = new THREE.PlaneGeometry(STEP * 1.04, reach, 5, 2).rotateX(-Math.PI / 2).translate(0, 0, 0.6 - reach / 2), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, Math.max(0.05, top * (1 + (p.getZ(i) - 0.6) / reach) + rnd(-0.25, 0.35)));
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return tinted(flat, colour);
}
const GRANITE = ['#8f8b84', '#a39d93', '#7b7872', '#b0a89b'], NATURAL = ['#8a6a4f', '#9c7f63', '#6f5a48', '#a68f74'];

function promenade() {
  const parts = [box(STEP + 0.1, 2.4, 1.1, 0, -0.95, -0.2, '#c9c3b8'), box(STEP + 0.1, 0.12, 1.3, 0, 0.3, -0.2, '#ddd8cd')];
  for (let x = -STEP / 2; x < STEP / 2 - 0.1; x += 1.8) parts.push(box(0.07, 1.05, 0.07, x, 0.85, -0.5, '#4d5458'));
  parts.push(box(STEP + 0.05, 0.08, 0.1, 0, 1.4, -0.5, '#6b7276'));
  for (const y of [0.62, 0.88, 1.14]) parts.push(box(STEP + 0.05, 0.03, 0.03, 0, y, -0.5, '#6b7276'));
  return mergeGeometries(parts)!;
}
function bank() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) parts.push(boulder(rnd(0.22, 0.5), rnd(-STEP / 2, STEP / 2), 0.02, rnd(-1, 0.4), GRANITE[i % 4]));
  // Tufts of reed and sedge
  for (let i = 0; i < 12; i++) { const h = rnd(0.6, 1.5); parts.push(tinted(new THREE.ConeGeometry(rnd(0.12, 0.26), h, 3, 1, true).rotateZ(rnd(-0.25, 0.25)).translate(rnd(-STEP / 2, STEP / 2), h / 2 - 0.1, rnd(-0.5, 1.4)), ['#6f8a3c', '#587a35', '#8a9a4c'][i % 3], 0.15)); }
  return mergeGeometries(parts)!;
}
/** Low concrete wall with a grass verge behind it, a sloping side down to the water and the green railing of every town canal. */
function canal(near: boolean) {
  const side = tinted(new THREE.PlaneGeometry(STEP + 0.1, 1.5).rotateX(-Math.PI / 2 - 0.36).translate(0, 0.27, -0.75), '#a7a397'), w = STEP + 0.1;
  const parts = [side, box(w, 0.7, 0.35, 0, 0.23, 0.12, '#bdb8ac')];
  if (!near) return mergeGeometries([...parts, box(w, 0.5, 0.05, 0, 1.2, 0.12, '#7d9184')])!;
  for (let x = -STEP / 2 + 0.75; x < STEP / 2; x += 1.5) parts.push(box(0.06, 1, 0.06, x, 1.05, 0.12, '#56705f'));
  for (const y of [0.8, 1.05, 1.3, 1.55]) parts.push(box(w, y > 1.5 ? 0.06 : 0.035, y > 1.5 ? 0.06 : 0.035, 0, y, 0.12, '#6a8674'));
  return mergeGeometries(parts)!;
}
/** One bay of a tidal gate: a concrete pier, a steel gate, a walkway and the hoist above. */
function gate(near: boolean) {
  const w = STEP + 0.05, parts = [box(1.3, 5.2, 9, -STEP / 2, 2, 0, '#bbb5a8'), box(STEP - 1.3, 3, 0.4, 0, 1, 0, '#4f6f86'), box(w, 0.45, 3.2, 0, 4.6, 2.2, '#cbc6ba'), box(w, 0.6, 1.4, 0, 7.4, 0, '#8f9aa0'), box(0.5, 3, 0.9, -STEP / 2, 6, 0, '#8f9aa0')];
  if (near) {
    parts.push(box(2, 1.3, 1.5, 0, 8.3, 0, '#d9d6cc'));
    for (const z of [0.7, 3.7]) { parts.push(box(w, 0.06, 0.06, 0, 5.9, z, '#6b7276'), box(w, 0.04, 0.04, 0, 5.4, z, '#6b7276')); for (let x = -4; x <= 4; x += 2) parts.push(box(0.06, 1.1, 0.06, x, 5.35, z, '#4d5458')); }
    for (const y of [0.4, 1.2, 2]) parts.push(box(STEP - 1.4, 0.2, 0.7, 0, y, 0, '#435f73'));
  }
  return mergeGeometries(parts)!;
}
const wall = () => mergeGeometries([box(STEP + 0.1, 2.6, 1.2, 0, -0.9, -0.3, '#a9a499'), box(STEP + 0.1, 0.35, 1.5, 0, 0.42, -0.3, '#c6c1b6')])!;

const NEAR: Record<number, THREE.BufferGeometry> = {
  [BUND]: heap(GRANITE, 4, 1.05, 6, 0.9), [ROCKS]: heap(NATURAL, 5, 0.8, 8, 0.5), [WALL]: wall(), [BANK]: bank(), [PROMENADE]: promenade(), [CANAL]: canal(true), [GATE]: gate(true),
};
const FAR: Record<number, THREE.BufferGeometry> = {
  [BUND]: slope('#97928a', 6, 1.2), [ROCKS]: slope('#8a7159', 8, 0.7), [WALL]: box(STEP + 0.1, 2.9, 1.4, 0, -0.85, -0.3, '#c0bbb0'), [PROMENADE]: box(STEP + 0.1, 2.6, 1.3, 0, -0.95, -0.2, '#d2cdc2'), [CANAL]: canal(false), [GATE]: gate(false),
};

/** Every corner follows the ground below it, so the pieces join up on a slope. */
const DRAPE = /* glsl */ `
  #ifdef USE_INSTANCING
    transformed.y = max(transformed.y + terra((instanceMatrix * vec4(transformed, 1.)).xz).x * uLift, .02);
  #endif`;
const solid = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'shore-solid', { vert: DRAPE });
const depth = patch(new THREE.MeshDepthMaterial(), 'shore-depth', { vert: DRAPE });

/** Wet sand and foam. x runs along the shore, and the strip reaches 4 m up the beach and 14 m out. */
const strip = new THREE.PlaneGeometry(STEP * 1.02, 18, 1, 3).rotateX(-Math.PI / 2).translate(0, 0.05, -5);
const surf = patch(new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false }), 'shore-surf', {
  vertPars: 'attribute float aSwash; varying vec3 vSurf; varying float vSwash;',
  vert: `${DRAPE}\n vSwash = aSwash; vSurf = vec3((instanceMatrix * vec4(position, 1.)).xz, -position.z);`,
  fragPars: 'varying vec3 vSurf; varying float vSwash; uniform float uTime, uData;',
  frag: /* glsl */ `
    vec2 p = vSurf.xy; float out_ = vSurf.z, bend = (vnoise(p * .035) - .5) * 5. + (vnoise(p * .16) - .5) * 1.6;
    float froth = vnoise(p * 1.9 + uTime * .15) * .55 + vnoise(p * 4.7 - uTime * .2) * .45, foam = 0., reach = 0.;
    // Three waves on their way in. Each breaks, runs up the sand and drains away
    for (int i = 0; i < 3; i++) {
      float t = fract(uTime * .085 + float(i) / 3. + vnoise(p * .008) * .8), at = mix(12., -2.6 * vSwash, 1. - pow(1. - t, 1.7)) + bend * (.35 + .65 * (1. - t));
      float line = smoothstep(at + 1.7 + 2.2 * t, at + .4, out_) * smoothstep(at - .35, at, out_), power = smoothstep(0., .35, t) * (1. - smoothstep(.82, 1., t));
      foam = max(foam, line * power * smoothstep(.30, .62, froth + .22 * power));
      reach = max(reach, 1. - smoothstep(.0, .5, at - out_));
    }
    foam = max(foam, (1. - smoothstep(.2, 2.8, abs(out_ + .2 + bend * .2))) * smoothstep(.52, .74, froth) * .8);
    foam *= mix(.5 * smoothstep(-.3, .6, out_), 1., vSwash) * (1. - smoothstep(10., 13., out_)) * smoothstep(-3.8, -2.5, out_) * (1. - uData);
    float wet = vSwash * (1. - smoothstep(-.5, 1.2, out_)) * smoothstep(-3.6, -1.6, out_ + bend * .15) * .42 * (1. - uData);
    diffuseColor.rgb = mix(vec3(.30, .235, .145), vec3(.93, .96, .95), foam / max(foam + wet, .001));
    diffuseColor.a = clamp(foam * .92 + wet, 0., 1.);`,
});

function lay(model: THREE.BufferGeometry, material: THREE.Material, spots: Spot[], size: ArrayLike<number>, shadow = false) {
  const m = new THREE.InstancedMesh(model, material, spots.length), at = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), k = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach((s, i) => m.setMatrixAt(i, at.compose(p.set(s.x, 0, -s.y), q.setFromAxisAngle(up, -s.heading), k.set(size[s.i] / 10 / STEP, 1, 1))));
  m.computeBoundingSphere(); m.boundingSphere!.radius += 200;
  m.castShadow = shadow; m.receiveShadow = true; m.customDepthMaterial = depth;
  return m;
}

const open: Open = ({ lite }) => ({
  rings: [170, 900],
  block(spots, tile, lod) {
    const g = new THREE.Group(), size = tile.p_len, models = lod ? FAR : NEAR;
    for (const kind of [BUND, ROCKS, WALL, BANK, PROMENADE, CANAL, GATE]) {
      const own = spots.filter((s) => s.kind === kind);
      if (own.length && models[kind]) g.add(lay(models[kind], solid, own, size, !lod && !lite));
    }
    const sea = spots.filter((s) => s.kind <= WALL);
    if (sea.length) {
      // Its own copy of the strip, because the strength of the waves differs from step to step
      const s = strip.clone().setAttribute('aSwash', new THREE.InstancedBufferAttribute(Float32Array.from(sea, (v) => (v.kind === BEACH ? 1 : 0.1)), 1)), m = lay(s, surf, sea, size);
      m.userData.own = true; m.renderOrder = -7;
      g.add(m);
    }
    return g.children.length ? g : null;
  },
});
export default open;
