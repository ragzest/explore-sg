import * as THREE from 'three';
import { patch } from '../../engine/materials';

/** What a face of the track is made of. */
export const FACE = { CONCRETE: 0, SLAB: 1, BALLAST: 2, TROUGH: 3, GUIDEWAY: 4, GRASS: 5, PANEL: 6, PIPE: 7, RAILING: 8 } as const;

/** Like grounded(), but heights stretch with the land and the flyovers, so what clears a road in one map style clears it in all. */
const TALL = /* glsl */ `
  #ifdef USE_INSTANCING
    transformed.y = transformed.y * uLift + (instanceMatrix[3].y * (uLift - 1.) + terra(instanceMatrix[3].xz).x * uLift) / length(instanceMatrix[1].xyz);
  #else
    transformed.y = (transformed.y + terra(position.xz).x) * uLift;
  #endif`;
export const tall = <T extends THREE.Material>(m: T) => patch(m, `tall-${m.type}`, { vert: TALL });

/**
 * One material for the whole track, so a stretch of the island is one draw call. Rails, sleepers and plinths are painted
 * on. A tunnel ramp is a flat strip on the ground: the shader follows the view down to its walls and floor, because the
 * ground itself cannot be cut open.
 *
 * aAt: metres across from the middle of the track, metres along, face, and metres above the rail. For a ramp the last is its
 * depth, and for a railing it runs from 0 at its foot to 1 at its top.
 * aSide: for a ramp, how far its walls are from the middle of the track, and the unit vector across it.
 */
export function trackMaterial() {
  return patch(new THREE.MeshLambertMaterial({ flatShading: true, side: THREE.DoubleSide }), 'track', {
    vertPars: 'attribute vec4 aAt; attribute vec4 aSide; varying vec4 vAt; varying vec4 vSide; varying vec3 vWp;',
    vert: TALL,
    vertEnd: 'vAt = aAt; vSide = aSide; vWp = (modelMatrix * vec4(transformed, 1.)).xyz;',
    fragPars: /* glsl */ `varying vec4 vAt; varying vec4 vSide; varying vec3 vWp;
      float strip(float x, float half_, float w){ return 1. - smoothstep(half_ - w * .5, half_ + w * .5, abs(x)); }
      vec3 permanentWay(vec2 p, float kind, vec2 w){
        float near = 1. - smoothstep(.25, .9, max(w.x, w.y)), rail = strip(abs(p.x) - .76, .045, w.x), n = vnoise(p * 9.);
        vec3 c;
        if (kind > 3.5) {
          // Rubber tyres on two concrete runways, with the guide rail between them
          c = mix(vec3(.34, .34, .33), vec3(.52, .51, .49), strip(abs(p.x) - .85, .3, w.x)) * (.9 + .2 * vnoise(p * vec2(2.5, .2)));
          c = mix(c, vec3(.33, .32, .31), .45 * strip(abs(p.x) - .85, .13, .12) * near); // worn by tyres
          return mix(c, vec3(.30, .28, .26), strip(p.x, .09, w.x) * near);
        }
        if (kind < 1.5) {
          c = mix(vec3(.38, .37, .35), vec3(.50, .49, .46), strip(abs(p.x) - .76, .28, w.x)) * (.9 + .2 * vnoise(p * vec2(1.6, .25)));
          c = mix(c, vec3(.36, .30, .25), .5 * strip(abs(p.x) - .76, .2, .2) * near); // rust from the rails
          float pad = strip(fract(p.y / .7) - .5, .16, w.y / .7) * strip(abs(p.x) - .76, .2, w.x);
          c = mix(c, vec3(.33, .32, .31), pad * near);
        } else {
          c = vec3(.40, .37, .34) * (.82 + .36 * n * near);
          c = mix(c, vec3(.60, .58, .55), strip(fract(p.y / .7) - .5, .19, w.y / .7) * strip(p.x, 1.3, w.x) * near);
        }
        c = mix(c, vec3(.36, .27, .22), strip(abs(p.x) - .76, .075, w.x) * near);
        c = mix(c, vec3(.74, .74, .75), rail * near);
        // The third rail under its yellow-grey cover
        return mix(c, vec3(.72, .69, .58), strip(p.x - 1.62, .1, w.x) * near);
      }`,
    frag: /* glsl */ `
      float face = floor(vAt.z + .5);
      vec2 grain = fwidth(vAt.xy);
      if (face < .5) {
        float d = distance(cameraPosition, vWp);
        diffuseColor.rgb = vec3(.70, .69, .65) * (1. + (vnoise(vec2(vAt.y * .35, vWp.y * 2.4)) - .5) * .16 * (1. - smoothstep(60., 400., d)));
        // Streaks where rain runs down, joints between the segments it was built from, and wider ones between spans
        bool pier = abs(vAt.y - 4.) < .001; vec3 out_ = normalize(cross(dFdx(vWp), dFdy(vWp)));
        float walk = pier ? vWp.x + vWp.z : vAt.y, close = 1. - smoothstep(60., 420., d), stain = vnoise(vec2(walk * 1.9, vWp.y * .22)) * vnoise(vec2(walk * .23, 7.));
        // Black growth on the parapet, heaviest at its top, that thins out on the way down
        if (!pier) diffuseColor.rgb *= 1. - .62 * smoothstep(-.7, .8, vAt.w) * smoothstep(.22, .72, vnoise(vec2(vAt.y * .7, vWp.y * 1.3)) * .6 + vnoise(vec2(vAt.y * .06, 3.)) * .5) * (1. - .75 * smoothstep(60., 500., d));
        diffuseColor.rgb *= 1. - .5 * smoothstep(.16, .66, stain) * close * (1. - abs(out_.y));
        if (!pier) {
          diffuseColor.rgb *= 1. - .22 * strip(fract(vAt.y / 3.2) - .5, .004, grain.y / 3.2) * (1. - smoothstep(.02, .12, grain.y));
          diffuseColor.rgb *= 1. - .35 * strip(fract(vAt.y / 32.) - .5, .0016, grain.y / 32.) * (1. - smoothstep(.1, .5, grain.y));
        }
      } else if (face > 7.5) {
        // Posts and two bars. They grow to the width of a pixel with distance, then thin out
        float far = distance(cameraPosition, vWp), y = vAt.w, bar = max(.05, fwidth(y) * .6), post = max(.02, grain.y * .35);
        if ((y < 1. - bar && abs(y - .5) > bar * .5 && abs(fract(vAt.y / 1.9) - .5) * 1.9 > post) || smoothstep(110., 220., far) > h21(floor(gl_FragCoord.xy))) discard;
        diffuseColor.rgb = vec3(.62, .62, .59);
      } else if (face > 6.5) diffuseColor.rgb = vec3(.50, .51, .50);
      else if (face > 5.5) {
        // Grey metal slats between posts
        float y = vWp.y * 5.;
        diffuseColor.rgb = vec3(.56, .59, .59) * (1. - .3 * strip(fract(y) - .5, .12, fwidth(y)) * (1. - smoothstep(.3, .9, fwidth(y))));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36, .38, .39), strip(fract(vAt.y / 2.) - .5, .035, grain.y / 2.) * (1. - smoothstep(.3, 1., grain.y)));
      } else if (face > 4.5) diffuseColor.rgb = vec3(.36, .49, .22) * (.88 + .24 * vnoise(vWp.xz * .6));
      else if (face > 2.5 && face < 3.5) {
        vec3 v = normalize(vWp - cameraPosition);
        vec2 across = normalize(vSide.zw);
        float deep = max(vAt.w, .05), side = dot(v.xz, across), down = max(-v.y, .02), t = deep / down;
        float x = vAt.x + side * t, wall = side > 0. ? vSide.x : -vSide.y;
        if (side > 0. ? x > wall : x < wall) {
          float at = down * (wall - vAt.x) / side;
          diffuseColor.rgb = vec3(.60, .59, .56) * mix(1., .34, clamp(at / 5.5, 0., 1.));
        } else diffuseColor.rgb = permanentWay(vec2(x, vAt.y + dot(v.xz, vec2(-across.y, across.x)) * t), 2., grain) * mix(.9, .28, clamp(deep / 5.5, 0., 1.));
      } else diffuseColor.rgb = permanentWay(vAt.xy, face, grain);`,
  });
}
