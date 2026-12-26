import * as THREE from 'three';
import { batched } from '../../engine/batch';
import { NEARER, SURFACE, patch } from '../../engine/materials';
import { on, spanOf } from '../span';
import type { Open } from '../types';

/**
 * Park connectors in bleached grey asphalt and other cycling paths in concrete slabs, with grass that creeps in from the
 * sides and fallen leaves. Lines and widths come from pcn.py, the look from photos, see docs/city/pcn.md.
 */
const PCN = 1;

const SLABS = /* glsl */ `
// h21 shows stripes on whole numbers
float scatter(vec2 id, float k){ return fract(sin(dot(id, vec2(12.9898, 78.233)) + k) * 43758.5453); }
float stroke(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
`;

/** aPath = metres along, metres to the left of the middle, the width to that side, and 1 on a park connector. */
const material = batched(patch(new THREE.MeshLambertMaterial({ depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), 'pcn', {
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
    vec3 col;
    if (vP.w > .5) {
      // Asphalt that the sun has bleached, with sealed patches and hairline cracks
      col = vec3(.2, .193, .178) * (.5 + 1. * g.r) * (.74 + .4 * wide + .2 * mid);
      float id = floor(vP.x / 17.), h = scatter(vec2(id, 7.), 0.);
      if (h < .4) {
        vec2 size = vec2(.5 + 5. * h, .35 + .9 * scatter(vec2(id, 7.), 1.)), e = abs(vec2(vP.x - (id + .5) * 17., vP.y - (h * 5. - 1.) * .7)) - size + (vnoise(p * 2.) - .5) * .05;
        float d = max(e.x, e.y);
        col = mix(col, vec3(h < .25 ? .105 : .3) * (.5 + g.r), (1. - smoothstep(-px, px, d)) * .55);
        col *= 1. - .4 * (1. - smoothstep(.015, .015 + px, abs(d))) * min(1., .03 / px);
      }
      vec2 lid = cover(p, away, 31., .3);
      col = mix(col, vec3(lid.y), lid.x);
      float crack = abs(vP.x - (floor(vP.x / 11.) + .5) * 11. + (vnoise(vec2(vP.y * 1.8, floor(vP.x / 11.))) - .5) * 1.4 + (vnoise(vP.yx * 7.) - .5) * .12);
      col *= 1. - .5 * (1. - smoothstep(.004, .004 + px, crack)) * min(1., .012 / px) * step(.5, scatter(vec2(floor(vP.x / 11.), 3.), 0.));
    } else {
      // Concrete slabs, damp and darker beside each joint
      col = vec3(.345, .335, .31) * (.74 + .52 * g.r) * (.78 + .3 * wide + .16 * mid) * (.94 + .12 * scatter(vec2(slab, 1.), 0.));
      col *= 1. - .1 * smoothstep(1.2, 1.5, q) * mid;
      col *= 1. - .62 * (1. - smoothstep(.009, .009 + px, 1.5 - q)) * min(1., .02 / px) * (1. - smoothstep(60., 110., away));
    }
    float rim = vP.z - abs(vP.y);
    // Soil and moss along the side
    col = mix(col, vec3(.105, .1, .06), (1. - smoothstep(.02, .3, rim + .3 * (vnoise(p * 2.3) - .5))) * .6);
    // Fallen leaves, more of them towards the sides
    if (close > 0.) {
      vec2 c = p * 7., id = floor(c), f = fract(c) - .5 - (vec2(scatter(id, 0.), scatter(id, 1.)) - .5) * .5; float a = scatter(id, 2.) * 6.3, h = scatter(id, 3.);
      f = mat2(cos(a), sin(a), -sin(a), cos(a)) * f;
      float often = .001 + .028 * (1. - smoothstep(.1, .8, rim)) * smoothstep(.35, .65, vnoise(p * .35));
      col = mix(col, mix(vec3(.15, .095, .04), vec3(.2, .16, .055), scatter(id, 4.)), step(h, often) * (1. - smoothstep(.8, 1.1, length(f / vec2(.27, .13)))) * close);
    }
    // Blades of grass break up the edge
    float blade = .16 * vnoise(p * 1.7) + .05 * vnoise(p * 9.) + .12 * texture2D(uGrass, p / 1.3).r;
    diffuseColor = vec4(col, uStreet * smoothstep(-px, px + .02, rim - blade * step(vP.z, 9.)) * (1. - smoothstep(520., 700., away)));`,
  fragEnd: 'outgoingLight += diffuseColor.rgb * LAMPLIGHT * uNight * uStreet;',
}));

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
