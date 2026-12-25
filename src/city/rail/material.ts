import * as THREE from 'three';
import { patch } from '../../engine/materials';

/** What a face of the track is made of. */
export const FACE = { CONCRETE: 0, SLAB: 1, BALLAST: 2, TROUGH: 3, GUIDEWAY: 4, GRASS: 5 } as const;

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
 * aAt: metres across from the middle of the track, metres along, face, and for a ramp its depth.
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
          c = mix(vec3(.36, .36, .35), vec3(.66, .65, .62), strip(abs(p.x) - .85, .3, w.x));
          return mix(c, vec3(.30, .28, .26), strip(p.x, .09, w.x) * near);
        }
        if (kind < 1.5) {
          c = mix(vec3(.47, .46, .44), vec3(.62, .61, .58), strip(abs(p.x) - .76, .28, w.x));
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
        // A joint between spans
        diffuseColor.rgb *= 1. - .35 * strip(fract(vAt.y / 32.) - .5, .0016, grain.y / 32.) * (1. - smoothstep(.1, .5, grain.y));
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
