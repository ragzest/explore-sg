import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patch } from '../../engine/materials';
import { buildShip, vesselMaterial } from '../../travel/ships';
import type { Open, Spot } from '../types';

// Keep in step with pipeline/city/ports.py
const CRANE = 1, GANTRY = 2, STACK = 3, CONTAINER_SHIP = 4, BULK_SHIP = 5;
const ROW = 2.75, TIER = 2.6, BAY = 13.2;

type V = [number, number, number];
/** A square beam between two points. */
function beam(a: V, b: V, w: number, colour: string, h = w) {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), g = new THREE.BoxGeometry(w, h, p.distanceTo(q));
  const up = Math.abs(q.y - p.y) > 0.99 * p.distanceTo(q) ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  return paint(g.applyMatrix4(new THREE.Matrix4().lookAt(p, q, up).setPosition(p.add(q).multiplyScalar(0.5))), colour);
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: string) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour);
function paint(g: THREE.BufferGeometry, colour: string) {
  const out = g.toNonIndexed(), n = out.getAttribute('position').count, a = new Float32Array(n * 3), c = new THREE.Color(colour);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.deleteAttribute('uv'); out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}

/** Ship-to-shore crane: 31 m between the rails, boom at 44 m reaching 56 m over the water at -z. White parts take the colour of each crane. */
function quayCrane(near: boolean) {
  const S = '#ffffff', D = '#5b6468', out: THREE.BufferGeometry[] = [], leg = near ? 1.5 : 2, top = 44, x = 9, f = -15.5, b = 15.5;
  for (const s of [-x, x]) {
    out.push(beam([s, 1.5, f], [s, top, f], leg, S), beam([s, 1.5, b], [s, top, b], leg, S), beam([s, 14, f], [s, 14, b], leg, S), beam([s, top, f], [s, top, b], leg, S));
    out.push(beam([s, 14, b], [s, top, f], 0.9, S));
    out.push(beam([s * 0.45, top + 1, 24], [s * 0.45, top + 1, -68], near ? 1.1 : 1.8, S, 1.9));
    out.push(beam([s, top, f], [s * 0.4, 72, f + 3], 1.2, S), beam([s * 0.4, 72, f + 3], [s, top, b], 0.9, S));
    if (!near) continue;
    out.push(beam([s * 0.4, 72, f + 3], [s * 0.45, top + 2, -40], 0.45, S), beam([s * 0.4, 72, f + 3], [s * 0.45, top + 2, -64], 0.45, S), beam([s * 0.4, 72, f + 3], [s * 0.45, top + 2, 23], 0.45, S));
    for (const z of [f, b]) for (const w of [-3, 3]) out.push(box(2.2, 1.6, 1.1, s + w * 0.8, 0.8, z, D));
  }
  out.push(beam([-x, 15, f], [x, 15, f], 1.3, S), beam([-x, 15, b], [x, 15, b], 1.3, S), beam([-x, top, f], [x, top, f], 1.4, S), beam([-x, top, b], [x, top, b], 1.4, S));
  out.push(box(9, 5, 11, 0, top + 4.8, 16, '#e9ebe8'));                                         // machine house
  if (near) {
    out.push(beam([-3.6, 72, f + 3], [3.6, 72, f + 3], 0.9, S));
    for (let z = -64; z <= 20; z += 12) out.push(beam([-4, top + 1, z], [4, top + 1, z], 0.5, S));
    out.push(box(5, 1.6, 5, 0, top - 0.6, -34, D), box(2.2, 2.4, 2.4, 2.6, top - 2.8, -31, '#dfe8ec'));                     // trolley and cab
    for (const w of [-1.6, 1.6]) out.push(box(0.1, 18, 0.1, w, top - 10, -34, '#30383c'));
    out.push(box(12.2, 0.6, 2.4, 0, top - 19.2, -34, '#d9a429'));                         // spreader
    for (let y = 2; y < 42; y += 5) out.push(beam([x + 1.4, y, b - 2], [x + 1.4, y + 5, b + (y % 10 ? 2 : -2)], 0.3, D));    // stairs
  }
  return mergeGeometries(out)!;
}
/** Yard crane that straddles six rows and a lorry lane, on rubber tyres. */
function yardCrane() {
  const S = '#ffffff', out: THREE.BufferGeometry[] = [], w = 11.8, t = 21;
  for (const s of [-w, w]) { for (const z of [-3.6, 3.6]) out.push(beam([s, 1.4, z], [s, t, z], 0.8, S), box(0.9, 1.5, 1.6, s, 0.75, z * 1.3, '#23282b')); out.push(beam([s, 2, -5], [s, 2, 5], 0.9, S), beam([s, t, -4], [s, t, 4], 0.9, S)); }
  for (const z of [-3.6, 3.6]) out.push(beam([-w, t, z], [w, t, z], 0.9, S, 1.6));
  out.push(box(3, 2, 6, -3, t + 1.4, 0, '#c9cfd0'), box(2, 2.2, 1.8, -5.5, t - 1.8, 0, '#dfe8ec'), box(2.4, 0.5, 12.2, -3, t - 6, 0, '#d9a429'), box(2, 2.4, 4, w + 0.4, 3.6, 0, '#e9ebe8'));
  return mergeGeometries(out)!;
}
const MODEL = { crane: quayCrane(true), craneFar: quayCrane(false), gantry: yardCrane() };
const LIFT = 'transformed.y += terra(instanceMatrix[3].xz).x * uLift;';
/** Floodlights on masts and cranes light a working port all night. */
const FLOOD = 'outgoingLight += diffuseColor.rgb * vec3(1., .80, .52) * uNight * flood;';
const steel = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'ports-steel', {
  vertPars: 'varying float vTall; flat varying float vUp;', vert: `vTall = position.y; vUp = normal.y; ${LIFT}`,
  fragPars: 'varying float vTall; flat varying float vUp; uniform float uNight;', fragEnd: `float flood = .20 + .28 * smoothstep(50., 30., vTall) + .2 * vUp; ${FLOOD}`,
}), steelDepth = patch(new THREE.MeshDepthMaterial(), 'ports-steel-depth', { vert: LIFT });

/** Boxes stacked side by side. One cube without a floor for each run of bays, and the shader draws the containers in it. */
const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
cube.setIndex([...cube.index!.array].filter((_, i) => i < 18 || i >= 24));
const SIZE = /* glsl */ `transformed.y += terra(instanceMatrix[3].xz).x * uLift / length(instanceMatrix[1].xyz);`;
const stackMaterial = patch(new THREE.MeshLambertMaterial(), 'ports-stack', {
  vertPars: 'varying vec3 vBox; flat varying vec2 vAt; flat varying vec3 vFace;',
  vert: `vBox = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vAt = instanceMatrix[3].xz; vFace = normal; ${SIZE}`,
  fragPars: 'varying vec3 vBox; flat varying vec2 vAt; flat varying vec3 vFace; uniform float uData, uNight;',
  frag: /* glsl */ `
    vec3 b = vBox - vFace * .02; float w = max(fwidth(vBox.x) + fwidth(vBox.y), fwidth(vBox.z) + fwidth(vBox.y));
    vec2 id = floor(vec2(b.x / ${ROW} + 20., b.y / ${TIER})); float bay = floor(b.z / ${BAY} + 8.), h = h21(id + bay * 7. + fract(vAt * .137) * 91.);
    // Paint of the big shipping lines, without their names
    vec3 col = h < .2 ? vec3(.33, .075, .045) : h < .34 ? vec3(.045, .10, .22) : h < .47 ? vec3(.62, .17, .035) : h < .58 ? vec3(.055, .22, .13) : h < .70 ? vec3(.42, .45, .46) : h < .80 ? vec3(.10, .34, .44) : h < .88 ? vec3(.62, .60, .55) : h < .95 ? vec3(.42, .30, .05) : vec3(.40, .06, .16);
    col *= .8 + .35 * h21(id.yx + bay + vAt * .31);
    float near = 1. - smoothstep(.05, .28, w), ribs = .5 + .5 * sin(6.283 * (abs(vFace.x) > .5 ? vBox.z / .28 : vBox.x / .28));
    if (vFace.y < .5) col *= mix(1., .80 + .28 * ribs, near); else col *= 1. - .12 * near * step(.5, fract(vBox.z / .5));
    vec2 cell = abs(fract(vec2(b.x / ${ROW}, b.y / ${TIER})) - .5) * vec2(${ROW}, ${TIER});
    float gapX = smoothstep(${(ROW / 2 - 0.16).toFixed(3)} - w, ${(ROW / 2 - 0.1).toFixed(3)} + w * .2, cell.x) * step(abs(vFace.x), .5), gapY = smoothstep(${(TIER / 2 - 0.09).toFixed(3)} - w, ${(TIER / 2 - 0.02).toFixed(3)} + w * .2, cell.y) * step(vFace.y, .5);
    col *= 1. - .62 * max(gapX, gapY) * (1. - smoothstep(.6, 2.6, w));
    diffuseColor.rgb = mix(col, vec3(.8), uData * .85);`,
  fragEnd: `float flood = vFace.y > .5 ? .42 : .30; ${FLOOD}`,
});
const stackDepth = patch(new THREE.MeshDepthMaterial(), 'ports-stack-depth', { vert: SIZE });

const PAINT = ['#2f6fa8', '#c8ccc9', '#d4702b', '#2f6fa8'].map((c) => new THREE.Color(c)), RTG = ['#d8a02c', '#e2e3df', '#3b78ad'].map((c) => new THREE.Color(c)), HULL = ['#27466b', '#23272b', '#7a2f2b', '#2f5e4e', '#1f5f86'].map((c) => new THREE.Color(c));
const vessel = vesselMaterial(), built = new Map<number, THREE.BufferGeometry>(), up = new THREE.Vector3(0, 1, 0);
const ship = (kind: number) => built.get(kind) ?? built.set(kind, buildShip(kind === CONTAINER_SHIP ? 'container' : 'bulk')).get(kind)!;

function lay<S extends Spot>(model: THREE.BufferGeometry, material: THREE.Material, depth: THREE.Material | null, spots: S[], scale: (s: S, k: THREE.Vector3) => void, colours?: THREE.Color[]) {
  const m = new THREE.InstancedMesh(model, material, spots.length), at = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), k = new THREE.Vector3(1, 1, 1);
  spots.forEach((s, i) => {
    scale(s, k);
    m.setMatrixAt(i, at.compose(p.set(s.x, 0, -s.y), q.setFromAxisAngle(up, -s.heading), k));
    // Cranes on one quay come from one maker, so the colour goes with the place
    if (colours) m.setColorAt(i, colours[Math.abs(Math.floor(s.x / 700) + Math.floor(s.y / 700)) % colours.length]);
  });
  m.computeBoundingSphere(); m.boundingSphere!.radius += 60;
  m.castShadow = m.receiveShadow = true;
  if (depth) m.customDepthMaterial = depth;
  return m;
}

/** From afar, neighbouring bays of about the same height become one box. */
function runs(l: Stack[], most: number) {
  const out: Stack[] = [];
  for (const s of [...l].sort((a, b) => a.heading - b.heading || a.rows - b.rows || a.line - b.line || a.along - b.along)) {
    const last = out[out.length - 1];
    if (last && last.n < most && last.heading === s.heading && last.rows === s.rows && last.line === s.line && Math.abs(last.tiers - s.tiers) < 2 && Math.abs(s.along - last.end - BAY) < 1) {
      last.end = s.along; last.n++; last.tiers = Math.max(last.tiers, s.tiers);
      last.x += Math.sin(s.heading) * BAY / 2; last.y += Math.cos(s.heading) * BAY / 2;
    } else out.push({ ...s });
  }
  return out;
}
interface Stack extends Spot { rows: number; tiers: number; along: number; line: number; end: number; n: number }

const open: Open = () => ({
  rings: [450, 1000, 2400],
  block(spots, tile, lod) {
    const g = new THREE.Group(), of = (k: number) => spots.filter((s) => s.kind === k), same = () => {};
    const cranes = of(CRANE), yard = of(GANTRY), stacks = of(STACK);
    if (cranes.length) g.add(lay(lod ? MODEL.craneFar : MODEL.crane, steel, steelDepth, cranes, same, PAINT));
    if (yard.length && lod < 2) g.add(lay(MODEL.gantry, steel, steelDepth, yard, same, RTG));
    if (stacks.length) {
      const all = stacks.map((s) => {
        const v = tile.p_box[s.i], e = Math.sin(s.heading), n = Math.cos(s.heading), along = s.x * e + s.y * n;
        return { ...s, rows: v % 16, tiers: v >> 4, along, end: along, line: Math.round((s.x * n - s.y * e) / 2), n: 1 };
      });
      g.add(lay(cube, stackMaterial, stackDepth, lod ? runs(all, lod * 3) : all, (s, k) => k.set(s.rows * ROW - 0.12, s.tiers * TIER, s.n * BAY - 1)));
    }
    for (const kind of [CONTAINER_SHIP, BULK_SHIP]) {
      const l = of(kind);
      if (!l.length) continue;
      const own = ship(kind).clone(), tint = new Float32Array(l.length * 3);
      l.forEach((s, i) => HULL[Math.abs(Math.round(s.x)) % HULL.length].toArray(tint, i * 3));
      own.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
      const m = lay(own, vessel, null, l, same);
      m.userData.own = true;
      g.add(m);
    }
    return g.children.length ? g : null;
  },
});
export default open;
