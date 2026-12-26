import * as THREE from 'three';
import type { Sections } from '../../data/schema';

/** Looks of walls and roofs, in the order of pipeline/city/terminals.py. The shader below knows them by number. */
const LOOKS = ['#cfd0cb', '#d3d6d6', '#d9d8d2', '#c9ccca', '#e4e5e2', '#c3c9cb', '#c6cacb', '#b4b3ab', '#a9aca9', '#7f969e', '#dfe1df', '#a4a9a9', '#243540', '#a9aaa8', '#bdbcb8', '#4c6b2c', '#b3202c', '#1f6f68', '#2f5f96', '#b08d5e', '#e6efec', '#f1f2f0'].map((c) => new THREE.Color(c));
/** `aDo.x` of these surfaces starts here. Below it are the looks of aircraft and vehicles. */
export const FIRST_LOOK = 10;
/** Direction in which the terminals lie, in radians clockwise from north. */
const TURN = (23 * Math.PI) / 180, ALONG = [Math.sin(TURN), Math.cos(TURN)];

/**
 * Colours for every look, from metres along the wall and up (or across and along a roof). It shares the shader of the
 * aircraft: `gDull` is how matt a spot is, `gLit` how much it shines at night.
 */
export const WALLS = /* glsl */ `
  else if (vDo.x > 9.5) {
    float look = floor(vDo.x - 9.5), a = vDo.y, z = vDo.z, wa = fwidth(a) + 1e-4, wz = fwidth(z) + 1e-4, glass = 0.;
    vec3 col = diffuseColor.rgb, pane = vec3(.075, .115, .13);
    #define LINE(x, every, half_, w) ((1. - smoothstep(half_, half_ + w, abs(fract((x) / every + .5) - .5) * every)) * min(1., 2.5 * half_ / w + .1))
    #define BAND(x, lo, hi, w) (smoothstep(lo - w, lo + w, x) * (1. - smoothstep(hi - w, hi + w, x)))
    float cell = floor(a / 9.), odd = fract(sin(cell * 12.99 + floor(z / 5.4) * 4.1) * 437.5);
    if (look < .5) {
      // Airside: open bays and shutters at apron level, a long window for the gate lounges, metal panels above
      float bay = BAND(abs(fract(a / 9.) - .5) * 9., -1., 3.7, wa) * BAND(z, -1., 4.2, wz);
      vec3 door = odd < .45 ? vec3(.10, .11, .115) : mix(vec3(.50, .53, .54), vec3(.36, .39, .40), LINE(z, .35, .06, wz));
      col = mix(col * .86, door, bay);
      glass = BAND(z, 5.9, 10.4, wz);
      col = mix(col, vec3(.55, .57, .57), LINE(z, 40., .16, wz) + BAND(z, 4.7, 5., wz));
      float seam = max(LINE(a, 3., .02, wa), LINE(z - 10.4, 1.5, .02, wz)) * step(10.4, z);
      col *= 1. - .28 * seam;
      float frame = max(LINE(a, 1.5, .035, wa), max(LINE(a, 9., .22, wa), LINE(z - 8.9, 20., .05, wz)));
      gLit += glass * (1. - frame) * (.35 + .5 * odd);
      col = mix(col, mix(pane * (.8 + .5 * odd), vec3(.62, .64, .64), frame), glass);
      glass *= 1. - frame;
    } else if (look < 1.5) {
      // Towards the city: glass from floor to roof on both levels, a floor edge between them
      float slab = BAND(z, 4.9, 6.1, wz), post = LINE(a, 9., .28, wa), frame = max(max(LINE(a, 3., .05, wa), LINE(z, 2.4, .035, wz)), post);
      glass = 1. - slab;
      float deep = .75 + .35 * smoothstep(8., 17., z) + .3 * (odd - .5);
      // Lamps of the ceiling inside, seen through the glass
      float lamp = LINE(a, 4.5, .5, wa) * LINE(z - 15.2, 9., .1, wz);
      // By night: bright under the ceilings, dimmer below, with people as dark shapes near the floor
      float level = z > 6. ? z - 6.1 : z, crowd = step(level, 1.7) * step(.6, vnoise(vec2(a * 2.2, floor(z / 6.))));
      gLit += glass * (1. - frame) * (.28 + .5 * smoothstep(0., 9., level) + .1 * odd + lamp) * (1. - .5 * crowd);
      col = mix(vec3(.86, .87, .86), mix(pane * deep * 1.5 + lamp * .25, vec3(.70, .72, .72), frame), glass);
      // Doors at the kerbs: a pale portal every 36 m, on both levels
      float side = abs(fract(a / 36.) - .5) * 36., foot = z > 6. ? 6.1 : 0., portal = BAND(side, -1., 3.6, wa) * BAND(z - foot, -1., 3.3, wz), inside = BAND(side, -1., 3.1, wa) * BAND(z - foot, -1., 2.7, wz);
      col = mix(col, vec3(.90, .91, .90), portal); col = mix(col, mix(vec3(.24, .29, .30), vec3(.75), LINE(a, 1.55, .04, wa)), inside);
      gLit = mix(gLit, .9, inside); glass *= 1. - portal + inside;
      glass *= 1. - frame;
    } else if (look < 2.5) {
      // Metal panels, a row of windows per floor
      col *= 1. - .22 * max(LINE(a, 3., .025, wa), LINE(z, 1.35, .025, wz));
      col *= .96 + .07 * fract(sin(floor(a / 3.) * 3.7 + floor(z / 1.35) * 9.1) * 71.);
      glass = BAND(fract(z / 5.4) * 5.4, 1.6, 3.9, wz) * step(1.2, z) * step(.22, odd);
      float frame = LINE(a, 1.5, .05, wa);
      gLit += glass * (1. - frame) * step(.5, odd) * .7;
      col = mix(col, mix(pane, vec3(.6), frame), glass); glass *= 1. - frame;
    } else if (look < 3.5) {
      // Dark glass behind upright blades
      float fin = LINE(a, 1.5, .1, wa), frame = max(fin, LINE(z, 3.2, .05, wz));
      glass = 1. - frame; gLit += glass * .12 * (.5 + odd);
      col = mix(pane * .8, mix(vec3(.17, .19, .20), vec3(.42, .44, .44), fin), frame);
    } else if (look > 12.5 && look < 13.5) {
      // The older wings: dark bays on the apron, then floors of grey panels with windows set back below a band of panels
      float up = z - 5., level = mod(up, 5.4), x = abs(fract(a / 9.) - .5) * 9., upper = smoothstep(-wz, wz, z - 4.6);
      float row = BAND(level, .3, 3.05, wz) * step(0., up), open = step(.62, odd), side = BAND(x, 1.3, 2.7, wa);
      float bay = BAND(x, -1., 3.9, wa) * (1. - upper);
      col *= 1. - .3 * max(LINE(a, 1.5, .02, wa), LINE(z, 1.8, .02, wz)) * upper;
      col = mix(col, odd < .5 ? vec3(.07, .08, .085) : mix(vec3(.40, .41, .41), vec3(.28, .29, .29), LINE(z, .35, .06, wz)), bay);
      glass = row * max(side, open * BAND(x, -1., 4.1, wa));
      float frame = LINE(a, 1.5, .04, wa);
      gLit += glass * (1. - frame) * step(.35, odd) * .6 + bay * step(odd, .5) * .12;
      col = mix(col, mix(pane * .7, vec3(.35), frame), glass); glass *= 1. - frame;
      // Shade below each band
      col *= 1. - .45 * smoothstep(1.4, 3.2, level) * step(0., up) - .35 * smoothstep(3.2, 4.8, z) * (1. - upper);
    } else if (look > 13.5 && look < 14.5) {
      // Panels of a roof edge or a floor, with a pale rib every 9 m and streaks of rain
      float rib = LINE(a, 9., .45, wa), sides = LINE(a, 9., .62, wa) - rib;
      col *= 1. - .25 * LINE(a, 1.5, .025, wa) - .5 * max(sides, 0.);
      col *= .90 + .12 * vnoise(vec2(a * 1.3, z * .15)); col = mix(col, vec3(.70, .70, .69), rib * .8);
    } else if (look > 14.5 && look < 15.5) {
      // Living plants in slanting waves of green, lime and purple
      float wave = (a * .45 + z * .8) * .2 + vnoise(vec2(a, z) * .3) * .8 + vnoise(vec2(a, z) * 2.4) * .16, k = fract(wave) * 5., leaf = vnoise(vec2(a, z) * 4.) * .75 + vnoise(vec2(a, z) * 11.) * .75;
      col = k < 1. ? vec3(.30, .42, .06) : k < 2. ? vec3(.10, .20, .04) : k < 3. ? vec3(.17, .30, .07) : k < 4. ? vec3(.10, .05, .055) : vec3(.20, .27, .08);
      col *= .3 + leaf; gLit += .10 + .1 * leaf;
    } else if (look > 15.5 && look < 16.5) { gLit = .1;
    } else if (look > 18.5 && look < 19.5) {
      col *= .82 + .3 * vnoise(vec2(a * .6, z * 9.)) - .3 * LINE(z, .5, .03, wz); gLit += .12;
    } else if (look > 20.5) { gLit = 1.1;
    } else if (look > 19.5) {
      // White glass between steel ribs
      float frame = max(LINE(a, 3., .09, wa), LINE(z, 2.5, .05, wz));
      col = mix(vec3(.62, .74, .73), vec3(.84, .85, .84), frame); gLit += .25; glass = .6 * (1. - frame);
    } else if (look > 16.5 && look < 18.5) {
    } else if (look > 4.5 && look < 5.5) {
      // Standing seams across the building, and panels laid end to end
      col *= 1. - .30 * LINE(z, .6, .03, wz) - .12 * LINE(a, 12., .04, wa);
      col *= .95 + .09 * fract(sin(floor(z / 6.) * 5.3) * 43.);
    } else if (look > 5.5 && look < 6.5) {
      // Rows of skylights, each between two raised blades, in every second bay turned by half a bay
      float row = floor(z / 8.1), x = a + mod(row, 2.) * 4.5, sky = BAND(abs(fract(x / 9.) - .5) * 9., -1., 1.25, wa) * BAND(abs(fract(z / 8.1) - .5) * 8.1, -1., 2.5, wz);
      float rim = BAND(abs(fract(x / 9.) - .5) * 9., -1., 1.6, wa) * BAND(abs(fract(z / 8.1) - .5) * 8.1, -1., 2.9, wz);
      col *= 1. - .16 * LINE(z, 1.2, .03, wz);
      col = mix(col, vec3(.86, .87, .87), rim); col = mix(col, pane * 1.9, sky);
      glass = sky; gLit += sky * .45;
    } else if (look > 6.5 && look < 7.5) {
      col *= .90 + .12 * vnoise(vec2(a, z) * .13) + .05 * vnoise(vec2(a, z) * 1.7);
      col *= 1. - .10 * max(LINE(a, 6., .05, wa), LINE(z, 12., .05, wz));
    } else if (look > 7.5 && look < 8.5) {
      // Undersides, with a grid of lamps
      float lamp = BAND(abs(fract(a / 6.) - .5) * 6., -1., .22, wa) * BAND(abs(fract(z / 6.) - .5) * 6., -1., .22, wz);
      col = mix(col * (1. - .2 * max(LINE(a, 3., .03, wa), LINE(z, 3., .03, wz))), vec3(.95, .94, .9), lamp); gLit += lamp * 1.6 + .12;
    } else if (look > 11.5 && look < 12.5) { col = mix(col, vec3(1.), uNight); gLit = 1.4;
    } else if (look > 8.5 && look < 9.5) {
      float frame = max(LINE(a, 2., .06, wa), LINE(z, 1.4, .04, wz)); glass = 1. - frame; gLit += glass * .8;
      col = mix(pane * 2., vec3(.8), frame);
    } else if (look > 10.5 && look < 11.5) {
      col *= 1. - .35 * LINE(z, .25, .06, wz) * step(.4, fract(a / 3.));
    }
    gDull = mix(1., .12, glass);
    diffuseColor.rgb = col;
  }`;

type V3 = [number, number, number];

/** One mesh for each terminal. Corners on the ground follow it, everything else stands level on the ground of its middle. */
export function terminals(s: Sections, metal: THREE.Material, shade: THREE.Material) {
  const out: THREE.Mesh[] = [];
  let w = 0, f = 0, x = 0;
  for (let t = 0; t * 2 < s.t_at.length; t++) {
    const X = s.t_at[t * 2] / 20, Y = s.t_at[t * 2 + 1] / 20, [walls, faces, boxes] = [0, 1, 2].map((k) => s.t_n[t * 3 + k]);
    // Boxes in the air have an underside too
    let hung = 0;
    for (let k = 0; k < boxes; k++) if (s.x_size[(x + k) * 4 + 2] > 60) hung++;
    const n = walls * 6 + faces * 3 + boxes * 30 + hung * 6, p = new Float32Array(n * 3), normal = new Int8Array(n * 4), colour = new Uint8Array(n * 4), at = new Float32Array(n * 2), look = new Float32Array(n * 3);
    let v = 0;
    // The turned frame of the pipeline: across to the right, along to the front
    const put = ([a, b, z]: V3, face: V3, kind: number, i: number, j: number) => {
      const e = a * ALONG[1] + b * ALONG[0], north = b * ALONG[1] - a * ALONG[0], c = LOOKS[kind];
      p.set([e, z, -north], v * 3);
      normal.set([(face[0] * ALONG[1] + face[1] * ALONG[0]) * 127, face[2] * 127, (face[0] * ALONG[0] - face[1] * ALONG[1]) * 127, 0], v * 4);
      colour.set([c.r * 255, c.g * 255, c.b * 255, 255], v * 4);
      if (z <= 0) at.set([e, -north], v * 2);
      look.set([FIRST_LOOK + kind, i, j], v * 3); v++;
    };
    const upright = (a: [number, number], b: [number, number], z0: number, z1: number, kind: number, from = 0) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, face: V3 = [(b[1] - a[1]) / l, (a[0] - b[0]) / l, 0], foot = z0 > 0 ? z0 : -0.5;
      for (const [q, z, i] of [[a, foot, 0], [b, foot, l], [b, z1, l], [a, foot, 0], [b, z1, l], [a, z1, 0]] as [[number, number], number, number][]) put([q[0], q[1], z], face, kind, from + i, z);
    };
    for (let k = 0; k < walls; k++, w++) {
      const [ax, ay, bx, by] = [0, 1, 2, 3].map((i) => s.w_xy[w * 4 + i] / 20);
      // Posts and panes run on past a corner between two pieces of the same wall
      const l = Math.hypot(bx - ax, by - ay) || 1;
      upright([ax, ay], [bx, by], s.w_z[w * 2] / 20, s.w_z[w * 2 + 1] / 20, s.w_look[w], (ax * (bx - ax) + ay * (by - ay)) / l);
    }
    for (let k = 0; k < faces; k++, f++) {
      const c = [0, 1, 2].map((i): V3 => [s.f_xy[f * 6 + i * 2] / 20, s.f_xy[f * 6 + i * 2 + 1] / 20, s.f_z[f * 3 + i] / 20]);
      const e = [0, 1, 2].map((i) => c[1][i] - c[0][i]), g = [0, 1, 2].map((i) => c[2][i] - c[0][i]);
      const m = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], l = Math.hypot(...m) || 1, turn = (m[2] < 0) === (s.f_up[f] === 1) ? -1 : 1;
      for (const i of turn > 0 ? [0, 1, 2] : [0, 2, 1]) put(c[i], [(m[0] / l) * turn, (m[1] / l) * turn, (m[2] / l) * turn], s.f_look[f], c[i][0], c[i][1]);
    }
    for (let k = 0; k < boxes; k++, x++) {
      const a = s.x_xy[x * 2] / 20, b = s.x_xy[x * 2 + 1] / 20, [wide, long, z0, z1] = [0, 1, 2, 3].map((i) => s.x_size[x * 4 + i] / 20), i = wide / 2, j = long / 2, kind = s.x_look[x];
      const c: [number, number][] = [[a - i, b - j], [a + i, b - j], [a + i, b + j], [a - i, b + j]];
      for (let q = 0; q < 4; q++) upright(c[q], c[(q + 1) % 4], z0, z1, kind);
      for (const q of [0, 1, 2, 0, 2, 3]) put([...c[q], z1], [0, 0, 1], kind, c[q][0], c[q][1]);
      if (z0 > 3) for (const q of [0, 2, 1, 0, 3, 2]) put([...c[q], z0], [0, 0, -1], kind, c[q][0], c[q][1]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(colour, 4, true));
    g.setAttribute('aAt', new THREE.BufferAttribute(at, 2)); g.setAttribute('aDo', new THREE.BufferAttribute(look, 3));
    // A single copy of itself, because the shader is made for copies
    const m = new THREE.InstancedMesh(g, metal, 1);
    m.setMatrixAt(0, new THREE.Matrix4()); m.position.set(X, 0, -Y);
    g.computeBoundingSphere(); g.boundingSphere!.radius += 800;
    m.customDepthMaterial = shade; m.castShadow = m.receiveShadow = true;
    out.push(m);
  }
  return out;
}
