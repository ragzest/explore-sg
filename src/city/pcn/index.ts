import * as THREE from 'three';
import { NEARER, SURFACE, patch } from '../../engine/materials';
import { on, spanOf } from '../span';
import type { Open } from '../types';

/**
 * Park connectors and cycling paths: concrete with a joint every three metres, grass that creeps in from the sides, fallen
 * leaves, and on park connectors a dashed line down the middle and a bicycle now and then. Lines and widths come from pcn.py.
 */
const PCN = 1;

const SLABS = /* glsl */ `
// h21 shows stripes on whole numbers
float scatter(vec2 id, float k){ return fract(sin(dot(id, vec2(12.9898, 78.233)) + k) * 43758.5453); }
float stroke(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
// Metres to the outline of a bicycle, 1.3 m long, seen from its side
float bicycle(vec2 p){
  float d = min(abs(length(p - vec2(-.4, -.25)) - .24), abs(length(p - vec2(.4, -.25)) - .24));
  d = min(d, min(stroke(p, vec2(-.4, -.25), vec2(-.05, -.25)), stroke(p, vec2(-.4, -.25), vec2(-.17, .12))));
  d = min(d, min(stroke(p, vec2(-.05, -.25), vec2(-.2, .25)), stroke(p, vec2(-.05, -.25), vec2(.27, .12))));
  d = min(d, min(stroke(p, vec2(-.17, .12), vec2(.27, .12)), stroke(p, vec2(.4, -.25), vec2(.24, .32))));
  return min(d, min(stroke(p, vec2(.24, .32), vec2(.4, .34)), stroke(p, vec2(-.32, .25), vec2(-.1, .25))));
}`;

/** aPath = metres along, metres to the left of the middle, the width to that side, and 1 on a park connector. */
const material = patch(new THREE.MeshLambertMaterial({ depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), 'pcn', {
  flat: true,
  vertPars: 'attribute vec4 aPath; uniform float uStreet; varying vec4 vP;',
  vert: 'transformed.y = terra((modelMatrix * vec4(transformed, 1.)).xz).x * uLift; vP = aPath;',
  vertEnd: `${NEARER} if (uStreet <= 0.) gl_Position = vec4(0., 0., 2., 1.);`,
  fragPars: `varying vec4 vP; uniform float uNight; ${SURFACE}${SLABS}`,
  frag: /* glsl */ `
    vec2 p = vec2(vGround.x, -vGround.y);
    float away = distance(cameraPosition.xz, vGround), px = max(.004, max(fwidth(vP.x), fwidth(vP.y))), close = 1. - smoothstep(25., 70., away);
    vec4 g = texture2D(uGrain, p / 2.6);
    gGrain = lean(g) * .35 * (1. - smoothstep(12., 45., away));
    float wide = texture2D(uWear, p / 19.).r, mid = texture2D(uWear, p.yx / 5.3).r, slab = floor(vP.x / 3.), q = abs(vP.x - (slab + .5) * 3.);
    vec3 col = vec3(.345, .335, .31) * (.74 + .52 * g.r) * (.78 + .3 * wide + .16 * mid) * (.94 + .12 * h21(vec2(slab, floor(vP.w * 3. + 1.))));
    // Damp, darker concrete beside each joint, and the joint itself
    col *= 1. - .1 * smoothstep(1.2, 1.5, q) * mid;
    col *= 1. - .62 * (1. - smoothstep(.009, .009 + px, 1.5 - q)) * min(1., .02 / px) * (1. - smoothstep(60., 110., away));
    float rim = vP.z - abs(vP.y);
    // Soil and moss along the side
    col = mix(col, vec3(.105, .1, .06), (1. - smoothstep(.02, .3, rim + .22 * (vnoise(p * 2.3) - .5))) * .6);
    if (vP.w > .5) {
      float rub = smoothstep(.3, .75, mid * .7 + g.r * .5), t = abs(fract(vP.x / 3.) - .5) * 3.;
      float line = (1. - smoothstep(.05, .05 + px, abs(vP.y))) * (1. - smoothstep(.75, .75 + px, t)) * min(1., .1 / px);
      // Each way has its own bicycle, on the left as traffic keeps in Singapore
      if (away < 90.) for (float s = -1.; s < 1.5; s += 2.) {
        vec2 at = vec2(fract(vP.x / 72.) * 72. - 36. - s * 6., vP.y);
        vec2 b = vec2(at.y - s * .78, at.x) * s * vec2(-1., 1.);
        if (abs(b.x) < .8 && abs(b.y) < .8 && vP.z > 1.4) line = max(line, 1. - smoothstep(.022, .022 + px, bicycle(b)));
      }
      col = mix(col, vec3(.74, .74, .7), line * mix(.45, .92, rub));
    }
    // Fallen leaves, more of them towards the sides
    if (close > 0.) {
      vec2 c = p * 7., id = floor(c), f = fract(c) - .5 - (vec2(scatter(id, 0.), scatter(id, 1.)) - .5) * .5; float a = scatter(id, 2.) * 6.3, h = scatter(id, 3.);
      f = mat2(cos(a), sin(a), -sin(a), cos(a)) * f;
      float often = .004 + .05 * (1. - smoothstep(.1, .8, rim)) * smoothstep(.35, .65, vnoise(p * .35));
      col = mix(col, mix(vec3(.15, .095, .04), vec3(.2, .16, .055), scatter(id, 4.)), step(h, often) * (1. - smoothstep(.8, 1.1, length(f / vec2(.36, .17)))) * close);
    }
    // Blades of grass break up the edge
    float blade = .07 * vnoise(p * 1.7) + .05 * vnoise(p * 9.) + .12 * texture2D(uGrass, p / 1.3).r;
    diffuseColor = vec4(col, uStreet * smoothstep(-px, px + .02, rim - blade * step(vP.z, 9.)) * (1. - smoothstep(520., 700., away)));`,
  fragEnd: 'outgoingLight += diffuseColor.rgb * LAMPLIGHT * uNight * uStreet;',
});

const open: Open = () => ({
  rings: [700],
  block(spots, tile) {
    const cx = spots[0].x, cy = spots[0].y, pos: number[] = [], path: number[] = [], index: number[] = [];
    for (const spot of spots) {
      const s = spanOf(spot, tile), i = spot.i, u = tile.p_u[i] / 10, long = s.half * 2, v = pos.length / 3, park = spot.kind === PCN ? 1 : 0;
      for (const [t, left, right] of [[0, tile.p_la[i] / 50, tile.p_ra[i] / 50], [1, tile.p_lb[i] / 50, tile.p_rb[i] / 50]]) {
        // Two points in the middle, because the width differs from side to side
        for (const [off, half] of [[left, left], [0, left], [0, right], [-right, right]]) {
          const [x, y] = on(s, t, off, 0), dx = (x - s.x) * s.dir[0] + (y - s.y) * s.dir[1];
          pos.push(x - cx, 0, cy - y); path.push(u + long / 2 + dx, off, half, park);
        }
      }
      for (const a of [v, v + 2]) index.push(a, a + 1, a + 4, a + 4, a + 1, a + 5);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aPath', new THREE.Float32BufferAttribute(path, 4)); g.setIndex(index);
    g.computeBoundingSphere(); g.boundingSphere!.radius += 800; // the ground is added in the shader
    const m = new THREE.Mesh(g, material);
    m.position.set(cx, 0, -cy); m.userData.own = true; m.receiveShadow = true;
    m.renderOrder = -12.1; // over the plain paths, under the paint of the streets
    return m;
  },
});
export default open;
