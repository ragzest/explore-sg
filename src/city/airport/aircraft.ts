import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Solid } from '../../travel/solids';
import { WALLS } from './terminals';

/**
 * Aircraft made in code: x right, y up, nose at -z, wheels on y = 0, in metres. Sizes are those of common types. No model
 * carries a name or logo. aDo says how a surface is painted: 0 its own colour, 1 fuselage, 2 the airline's colour, 3 lamp.
 */
export type Plane = 'narrow' | 'wide' | 'super' | 'freighter' | 'prop' | 'jet' | 'light';
/** Across from the middle, up, back from the nose, depth, thickness. */
type Section = [number, number, number, number, number];
interface Shape {
  length: number; radius: number; tall: number; middle: number; nose: number; tail: number; /** rows of cabin windows */ rows: number;
  wing: Section[]; /** height of the wing tip fence */ fence: number; stab: Section[]; fin: Section[]; /** across, up, from, to, radius */ engines: [number, number, number, number, number][];
  /** from the nose, across, wheel radius */ gear: [number, number, number][]; blades?: number; hump?: boolean;
}
export const SHAPES: Record<Plane, Shape> = {
  narrow: { length: 37.6, radius: 1.98, tall: 2.07, middle: 3.8, nose: 5.6, tail: 12.5, rows: 1, fence: 2.3,
    wing: [[0, 2.5, 12, 7.6, 0.95], [6.4, 3.05, 15.6, 4.1, 0.55], [17, 4.2, 20.7, 1.6, 0.2]], stab: [[0, 4.7, 31, 4, 0.4], [6.2, 5.2, 34.6, 1.5, 0.15]], fin: [[0, 5.2, 28.4, 6.8, 0.6], [0, 11.8, 34, 2.2, 0.25]],
    engines: [[5.75, 1.85, 10.9, 15.2, 1.2]], gear: [[5.1, 0, 0.38], [17.8, 3.8, 0.58]] },
  wide: { length: 66.8, radius: 2.98, tall: 3.05, middle: 5.3, nose: 8.5, tail: 21, rows: 1, fence: 2.4,
    wing: [[0, 3.5, 20.5, 14.5, 1.7], [10.4, 4.6, 28.4, 8, 0.9], [30.6, 7.4, 41, 2.2, 0.25]], stab: [[0, 6.4, 56.3, 7.6, 0.7], [9.6, 7.2, 62.6, 2.6, 0.2]], fin: [[0, 7.6, 51.5, 12, 1], [0, 17.1, 60.8, 3.8, 0.35]],
    engines: [[10, 2.75, 19.6, 26.6, 1.85]], gear: [[5.9, 0, 0.55], [33.6, 5.3, 0.7], [35.4, 5.3, 0.7]] },
  super: { length: 72.7, radius: 3.57, tall: 4.2, middle: 6.1, nose: 9, tail: 22, rows: 2, fence: 1.2,
    wing: [[0, 3.8, 19.5, 18.5, 2.3], [14, 5.6, 30.5, 10.6, 1.2], [39.4, 9, 48, 3.4, 0.35]], stab: [[0, 7.6, 57, 11, 0.9], [15.2, 8.9, 66.5, 4, 0.3]], fin: [[0, 9.4, 50, 16.5, 1.3], [0, 24.1, 63.6, 5.6, 0.5]],
    engines: [[14.9, 2.9, 25.6, 32, 1.75], [25.7, 4.1, 33.6, 40, 1.75]], gear: [[5.8, 0, 0.6], [34.5, 6.2, 0.7], [36.3, 6.2, 0.7], [38, 2.6, 0.7]] },
  freighter: { length: 70.6, radius: 3.25, tall: 3.5, middle: 5.4, nose: 8.5, tail: 23, rows: 0, fence: 1.8, hump: true,
    wing: [[0, 3.6, 19, 16.5, 1.9], [12, 4.9, 28.4, 9.2, 1], [31.8, 7, 42.6, 3.6, 0.35]], stab: [[0, 6.8, 58.5, 9, 0.8], [11, 7.8, 65.6, 2.8, 0.25]], fin: [[0, 8.3, 53.5, 13, 1.1], [0, 19.4, 64, 4.4, 0.4]],
    engines: [[11.7, 2.7, 24, 29.8, 1.4], [20.8, 3.4, 31.4, 37, 1.4]], gear: [[7.6, 0, 0.6], [31.5, 5.5, 0.62], [34.5, 2, 0.62]] },
  prop: { length: 27.2, radius: 1.4, tall: 1.4, middle: 2.15, nose: 4, tail: 10, rows: 1, fence: 0,
    wing: [[0, 3.7, 10.4, 2.7, 0.45], [5, 3.75, 10.4, 2.6, 0.42], [13.5, 4, 11, 1.5, 0.2]], stab: [[0, 7.4, 23.8, 2.2, 0.25], [3.7, 7.45, 24.4, 1.2, 0.12]], fin: [[0, 3, 20.6, 4.8, 0.4], [0, 7.6, 23.6, 2.5, 0.25]],
    engines: [[4.05, 3.35, 8.5, 13, 0.62]], gear: [[2.3, 0, 0.25], [12.6, 2.05, 0.42]], blades: 1.96 },
  jet: { length: 24, radius: 1.18, tall: 1.2, middle: 2.15, nose: 4, tail: 8.5, rows: 1, fence: 1.1,
    wing: [[0, 1.35, 10.2, 5.6, 0.6], [4, 1.6, 12.4, 3.1, 0.35], [10.6, 2.1, 16.4, 1.2, 0.12]], stab: [[0, 6.8, 21.6, 2, 0.2], [4.2, 6.75, 23, 1, 0.1]], fin: [[0, 2.9, 17.6, 4.6, 0.35], [0, 6.85, 21.4, 2.2, 0.2]],
    engines: [[2.05, 2.75, 15.6, 19.6, 0.66]], gear: [[2.7, 0, 0.24], [12.6, 1.9, 0.36]] },
  light: { length: 8.2, radius: 0.56, tall: 0.62, middle: 1.15, nose: 1.9, tail: 4.6, rows: 0, fence: 0,
    wing: [[0, 0.78, 2.35, 1.5, 0.2], [5.5, 1.1, 2.6, 0.95, 0.1]], stab: [[0, 2.05, 7.1, 0.85, 0.08], [1.65, 2.05, 7.2, 0.65, 0.06]], fin: [[0, 1.2, 6.5, 1.5, 0.1], [0, 2.1, 7.2, 0.9, 0.08]],
    engines: [], gear: [[1.1, 0, 0.19], [3.3, 1.25, 0.21]], blades: 0.95 },
};

const BODY = 1, LIVERY = 2, LAMP = 3, METAL = '#b9bec2', WING = '#aeb4b8';
type V = [number, number, number];

/** A tube through rings of points, with its ends closed. Every ring has the same number of points. */
function skin(rings: V[][], colour: string, what: number, middle = 0): THREE.BufferGeometry {
  const n = rings[0].length, pos = rings.flat(2), ix: number[] = [];
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + ((i + 1) % n); ix.push(a, a + n, b, b, a + n, b + n); }
  const close = (r: number, flip: boolean) => { for (let i = 1; i + 1 < n; i++) ix.push(r * n, r * n + (flip ? i : i + 1), r * n + (flip ? i + 1 : i)); };
  close(0, false); close(rings.length - 1, true);
  return finish(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(ix), colour, what, middle, true);
}
function finish(g: THREE.BufferGeometry, colour: string, what: number, middle = 0, normals = false) {
  if (normals) g.computeVertexNormals();
  const p = g.getAttribute('position'), c = new THREE.Color(colour), col = new Float32Array(p.count * 3), look = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { c.toArray(col, i * 3); look.set([what, p.getZ(i), p.getY(i) - middle], i * 3); }
  g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aDo', new THREE.BufferAttribute(look, 3));
  return g;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: string, what = 0) => finish(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour, what);
const drum = (r0: number, r1: number, length: number, x: number, y: number, z: number, sides: number, colour: string, what = 0, open = false) =>
  finish(new THREE.CylinderGeometry(r0, r1, length, sides, 1, open).rotateX(-Math.PI / 2).translate(x, y, z), colour, what);

/** Wing, tailplane or fin through its sections. */
function blade(sections: Section[], side: number, upright: boolean, colour: string, what: number, fine: boolean) {
  const foil = fine ? [[0, 0], [0.08, 0.32], [0.3, 0.55], [0.65, 0.36], [1, 0.02], [0.65, -0.18], [0.3, -0.4], [0.08, -0.28]] : [[0, 0], [0.35, 0.55], [1, 0], [0.35, -0.4]];
  const rings = sections.map(([x, y, z, chord, thick]) => foil.map(([a, t]): V => (upright ? [t * thick, y, z + a * chord] : [side * x, y + t * thick, z + a * chord])));
  // The tube is built for the right side, so the left one is walked the other way round
  return skin(side < 0 && !upright ? rings.map((r) => [...r].reverse()) : rings, colour, what);
}

/** Detail 2 up close, 1 across the apron, 0 from far away. */
export function aircraft(kind: Plane, detail: 0 | 1 | 2): THREE.BufferGeometry {
  const fine = detail === 2;
  const s = SHAPES[kind], out: THREE.BufferGeometry[] = [], sides = [7, 12, 20][detail], { length: L, radius: R, tall: H } = s;
  const ring = (z: number, k: number, lift: number): V[] => Array.from({ length: sides }, (_, i) => { const a = (i / sides) * Math.PI * 2; return [Math.sin(a) * R * k, s.middle + lift + Math.cos(a) * H * k, z]; });
  const front = detail ? [0, 0.04, 0.12, 0.25, 0.42, 0.62, 0.82, 1] : [0, 0.12, 0.5, 1], back = detail ? [0.12, 0.28, 0.45, 0.62, 0.8, 0.94, 1] : [0.5, 1];
  out.push(skin([
    ...front.map((t) => { const k = Math.max(0.03, Math.sqrt(1 - (1 - t) ** 2) ** 1.15); return ring(t * s.nose, k, -(1 - k) * H * 0.32); }),
    ...back.map((t) => { const k = Math.max(0.07, 1 - 0.93 * t ** 1.55); return ring(L - s.tail * (1 - t), k, (1 - k) * H * 0.62); }),
  ], '#f4f5f5', BODY, s.middle));
  if (s.hump) out.push(finish(new THREE.SphereGeometry(1, fine ? 14 : 6, fine ? 9 : 4).scale(2.35, 2.5, 11).translate(0, s.middle + 2.5, 12.5), '#f4f5f5', BODY, s.middle));
  for (const side of [1, -1]) {
    out.push(blade(s.wing, side, false, WING, 0, fine), blade(s.stab, side, false, WING, 0, fine));
    const tip = s.wing[s.wing.length - 1];
    if (s.fence) out.push(blade([[tip[0], tip[1], tip[2], tip[3], tip[4]], [tip[0] + s.fence * 0.35, tip[1] + s.fence, tip[2] + tip[3] * 0.75, tip[3] * 0.45, 0.06]], side, false, '#ffffff', LIVERY, fine));
    if (fine) out.push(box(0.16, 0.16, 0.3, side * (tip[0] + 0.05), tip[1] + 0.05, tip[2] + 0.1, side > 0 ? '#22ff66' : '#ff2a1c', LAMP));
    for (const [x, y, z0, z1, r] of s.engines) {
      const l = z1 - z0, n = [6, 9, 16][detail];
      out.push(drum(r * 0.98, r * 0.93, l * 0.35, side * x, y, z0 + l * 0.175, n, '#eceeef', 0, true), drum(r * 0.98, r * 0.62, l * 0.65, side * x, y, z0 + l * 0.675, n, '#eceeef', 0));
      out.push(drum(r * 0.86, r * 0.86, 0.04, side * x, y, z0 + 0.12, n, '#1a1d20', 0));
      if (fine) {
        out.push(drum(0.02, r * 0.26, r * 0.6, side * x, y, z0 + 0.35, 8, '#8d9499', 0), drum(r * 0.36, r * 0.18, l * 0.26, side * x, y, z1 + l * 0.1, 8, '#7b7f82', 0));
        if (!s.blades && kind !== 'jet') out.push(box(0.3, 1.5, l * 0.8, side * x, y + r * 0.95, z0 + l * 0.72, WING));
        if (kind === 'jet') out.push(box(1.2, 0.18, l * 0.5, side * (x - 1), y - 0.1, z0 + l * 0.5, '#e4e6e7'));
      }
      if (s.blades) for (let i = 0; i < 3; i++) out.push(finish(new THREE.BoxGeometry(0.2, s.blades * 2, 0.05).rotateZ((i * Math.PI) / 3).translate(side * x, y, z0 - 0.15), '#2a2d30', 0));
    }
    if (detail) for (const [z, x, r] of s.gear) {
      if (!x && side < 0) continue;
      out.push(box(r * 0.4, s.middle - H * 0.5, r * 0.4, side * x, (s.middle - H * 0.5) / 2 + r, z, METAL));
      for (const o of fine ? [-1, 1] : [0]) out.push(finish(new THREE.CylinderGeometry(r, r, r * (fine ? 0.6 : 2.2), fine ? 10 : 5).rotateZ(Math.PI / 2).translate(side * x + o * r * 0.8, r, z), '#1b1c1e', 0));
    }
  }
  if (!s.engines.length && s.blades) out.push(box(0.1, s.blades * 2, 0.05, 0, s.middle - 0.1, -0.06, '#2a2d30'));
  out.push(blade(s.fin, 1, true, '#ffffff', LIVERY, fine));
  if (fine) out.push(box(0.2, 0.2, 0.2, 0, s.middle + H * 0.62, L + 0.05, '#ffffff', LAMP), box(0.22, 0.22, 0.4, 0, s.middle + H + 0.08, L * 0.45, '#ff2a1c', LAMP));
  if (kind === 'light') out.push(finish(new THREE.SphereGeometry(1, 10, 6).scale(0.5, 0.42, 1.25).translate(0, 1.72, 3.15), '#1f2c35', 0));
  const g = mergeGeometries(out)!.translate(0, 0, -L / 2);
  // What the paint shader needs to know about the whole body: length, radius, nose, rows of windows
  g.setAttribute('aBody', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 4).map((_, i) => [L, H, s.nose, s.rows][i % 4]), 4));
  return g;
}

/** Cabin windows, cockpit, belly and the airline's colour, painted by position on the body. aDo is -1 on vehicles, and 4 and up on what stands
 * on the ground at aAt, such as jet bridges: 4 plus how much it lights up at night. Both are matt. From 10 on it is a look of terminals.ts. */
const STAND = 'if (aDo.x > 3.5) transformed.y += terra(aAt + modelMatrix[3].xz).x * uLift;';
/** The same shapes in the shadow map. */
export const SHADE = { vertPars: 'attribute vec3 aDo; attribute vec2 aAt;', vert: STAND };
export const PAINT = {
  vertPars: 'attribute vec3 aDo, aTint; attribute vec4 aBody; attribute vec2 aAt; varying vec3 vDo, vTint; varying vec4 vBody;',
  vert: `${STAND} vDo = aDo; vTint = aTint; vBody = aBody;`,
  fragPars: 'varying vec3 vDo, vTint; varying vec4 vBody; uniform float uNight; float gLit, gDull;',
  frag: /* glsl */ `
    gLit = 0.; gDull = 1.;
    if (vDo.x > 1.5 && vDo.x < 2.5) diffuseColor.rgb = vTint;
    else if (vDo.x > .5 && vDo.x < 1.5) {
      float z = vDo.y, h = vDo.z / vBody.y, wz = fwidth(z) + 1e-4, wh = fwidth(vDo.z) + 1e-4, L = vBody.x, small = min(1., vBody.y / 2.);
      vec3 col = mix(vec3(.56, .59, .61), diffuseColor.rgb, smoothstep(-.62, -.56, h));
      float slant = z - L * .80 + vDo.z * -1.1; col = mix(col, vTint, smoothstep(-wz, wz, slant) * step(.5, vBody.x / 20.));
      if (vBody.w > .5) for (int i = 0; i < 2; i++) {
        if (float(i) > vBody.w - .5) break;
        float y = vDo.z - (vBody.w > 1.5 ? (i == 0 ? .1 : 2.55) : .26 * vBody.y);
        float run = smoothstep(vBody.z * 1.05, vBody.z * 1.05 + .1, z) * (1. - smoothstep(L * .84, L * .84 + .1, z));
        float across = abs(fract(z / (.56 * small)) - .5) * .56 * small, up = abs(y);
        float pane = (1. - smoothstep(.13 * small - wz, .13 * small + wz, across)) * (1. - smoothstep(.19 * small - wh, .19 * small + wh, up));
        float far = smoothstep(.15, .5, wz), strip = (1. - smoothstep(.2 * small, .2 * small + wh, up)) * .4 * min(1., .4 / wh);
        float w = mix(pane, strip, far) * run;
        col = mix(col, vec3(.05, .07, .09), w); gLit += w;
        // Doors
        float d = min(min(abs(z - vBody.z * .82), abs(z - L * .28)), min(abs(z - L * .55), abs(z - L * .8))), e = max(abs(d - .5), 0.);
        float frame = (1. - smoothstep(.03, .03 + wz, e)) * step(abs(y + .1), 1.) + (1. - smoothstep(.03, .03 + wh, abs(abs(y + .1) - 1.))) * step(d, .5);
        col = mix(col, vec3(.45), clamp(frame, 0., 1.) * .8 * (1. - far));
      }
      float pilot = step(vBody.z * .17, z) * step(z, vBody.z * .40) * step(.12, h) * step(h, .52) * step(.5, vBody.x / 12.);
      float bar = step(.1, fract((z / vBody.z - .17) / .115));
      col = mix(col, vec3(.03, .04, .05), pilot * mix(bar, 1., smoothstep(.1, .3, wz)));
      diffuseColor.rgb = col;
    }${WALLS}`,
  fragEnd: /* glsl */ `{
    outgoingLight += vec3(1., .86, .6) * gLit * uNight * .55;
    if (vDo.x > 2.5 && vDo.x < 9.5) outgoingLight += diffuseColor.rgb * uNight * (vDo.x < 3.5 ? 2.5 : vDo.x - 4.);
  }`,
};

/**
 * What a rider at ground level runs into: the body, the engines and the wheels. Wings and tail are
 * overhead. The body counts from 1 m up, so nobody rides under its belly either. */
export function hulls(kind: Plane, x: number, y: number, heading: number, up = 0): Solid[] {
  const s = SHAPES[kind], sin = Math.sin(heading), cos = Math.cos(heading);
  /** `across` to the right, from `a` to `b` metres behind the nose. */
  const part = (across: number, a: number, b: number, w: number, z0: number, z1: number): Solid => { const f = s.length / 2 - (a + b) / 2; return { x: x + cos * across + sin * f, y: y - sin * across + cos * f, heading, w, l: b - a, z0: up + z0, z1: up + z1 }; };
  const both = (across: number) => (across ? [across, -across] : [0]);
  return [
    part(0, s.nose * 0.15, s.length - s.tail, s.radius * 1.7, 1, s.middle + s.tall),
    ...s.engines.flatMap(([o, h, a, b, r]) => both(o).map((v) => part(v, a, b, r * 2, h - r, h + r))),
    ...s.gear.flatMap(([a, o, r]) => both(o).map((v) => part(v, a - r - 0.3, a + r + 0.3, 1.2, 0, s.middle - s.tall + 0.3))),
  ];
}
