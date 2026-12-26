import * as THREE from 'three';

/**
 * Haze between the eye and everything it looks at. Every material gets it through the fog that it already has, so this adds
 * no shader. `x` is how much light each metre takes away; at 0 only the far edge of the map fades, as it always did.
 */
export const AIR = { x: 0, y: 0 };

// A plain object, not a Vector2: three.js copies vectors for each material, and this one has to stay shared
for (const lib of Object.values(THREE.ShaderLib)) if (lib.uniforms?.fogColor) lib.uniforms.uAir = { value: AIR };
THREE.ShaderChunk.fog_pars_fragment = THREE.ShaderChunk.fog_pars_fragment.replace('uniform float fogFar;', 'uniform float fogFar; uniform vec2 uAir;');
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );', 'float fogFactor = 1. - (1. - smoothstep( fogNear, fogFar, vFogDepth )) * exp( - vFogDepth * uAir.x );');

/**
 * Smooth edges for shadows. three.js spreads five samples at random for each pixel, which shows as a mesh of dots on
 * pavements. These nine lie on a fixed grid and are weighted so that they blend without steps (a 5 by 5 tent filter).
 */
const SOFT = /* glsl */ `
				vec2 at = shadowCoord.xy * shadowMapSize, texel = 1. / shadowMapSize, base = floor(at + .5), f = at + .5 - base;
				base = (base - .5) * texel;
				vec3 wx = vec3(4. - 3. * f.x, 7., 1. + 3. * f.x), wy = vec3(4. - 3. * f.y, 7., 1. + 3. * f.y);
				vec3 ox = (vec3((3. - 2. * f.x) / wx.x - 2., (3. + f.x) / 7., f.x / wx.z + 2.)) * texel.x, oy = (vec3((3. - 2. * f.y) / wy.x - 2., (3. + f.y) / 7., f.y / wy.z + 2.)) * texel.y;
				#define TAP(i, j) wx[i] * wy[j] * texture( shadowMap, vec3( base + vec2( ox[i], oy[j] ), shadowCoord.z ) )
				shadow = ( TAP(0, 0) + TAP(1, 0) + TAP(2, 0) + TAP(0, 1) + TAP(1, 1) + TAP(2, 1) + TAP(0, 2) + TAP(1, 2) + TAP(2, 2) ) / 144.;
				#undef TAP`;
const shadows = THREE.ShaderChunk.shadowmap_pars_fragment, from = shadows.indexOf('vec2 texelSize = vec2( 1.0 ) / shadowMapSize;'), to = shadows.indexOf(') * 0.2;', from);
if (from > 0 && to > from) THREE.ShaderChunk.shadowmap_pars_fragment = shadows.slice(0, from) + SOFT + shadows.slice(to + 8);
