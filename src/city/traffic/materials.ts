import * as THREE from 'three';
import { patch } from '../../engine/materials';
import { shiny } from '../kit';
import { ON_SHEET, skins } from './car';
import { LIVERY, STRIP_OF } from './coach';
import { VERSION } from './truck';

/** Turns the wheels as far as the vehicle has driven. */
const ROLL = `vTall = position.y; vDust = .5 * fract(aLook.g * 617. + aLook.b * 311.) * fract(aLook.r * 419.); vDo = aDo; vBrake = aLook.w; vSkin = aSkin; ${STRIP_OF} ${VERSION}
  if (aDo > 6.5 && aDo < 7.5 && aLook.w < -.5) transformed = vec3(0.); // nobody sits in a parked car
  if (aHub.x > 0.) { float a = -aRun / aHub.x, c = cos(a), s = sin(a); vec2 q = transformed.yz - aHub; transformed.yz = aHub + vec2(c * q.x - s * q.y, s * q.x + c * q.y); }`;
/** What a shiny side sees in a street: open sky above, walls and trees along the horizon, and the road below. The pictures slide past as the vehicle moves. */
const STREET = /* glsl */ `
float skyline(vec3 d, vec3 from) {
  float a = atan(d.z, d.x) + dot(from.xz, vec2(.013, .017)), h = .15 + .07 * sin(a * 3.) + .06 * sin(a * 7. + 1.) + .1 * smoothstep(.4, .46, abs(fract(a * .9) - .5) * 1.8);
  return mix(.3, 1., smoothstep(h - .05, h + .07, d.y));
}`;
const PARS = { vertPars: 'attribute vec2 aSkin; varying vec2 vSkin; attribute float aDo; attribute vec4 aLook; attribute vec2 aHub; attribute float aRun; varying float vDo; varying float vBrake, vTall, vDust;', vert: ROLL, vertEnd: '#ifdef USE_COLOR\nif (aDo > .5 && aDo < 1.5) vColor.rgb = aLook.rgb;\n#endif', fragPars: `${STREET} varying float vTall, vDust; varying vec2 vSkin; uniform sampler2D uSkin, uCode; varying float vDo; varying float vBrake; uniform float uNight, uTime, uRain;`,
  // Cars wear a skin with their lamps, grilles and gaps, see skins() in car.ts
  frag: /* glsl */ `
    float does = vDo, sleek = 1., lamp = 0., cabin = step(8.5, vDo);
    if (cabin > .5) does = 4.;
    ${ON_SHEET}
    vec4 skin = texture2D(uSkin, onSheet), code = texture2D(uCode, onSheet);
    // The wheel arches of a bus
    if (vSkin.y > 1. && skin.a < .5) discard;
    ${LIVERY}
    if (vSkin.x >= 0.) {
      if (code.a < .5) { if (does > 7.5) discard; does = 4.; if (vSkin.y > 1.) cabin = 1.; diffuseColor.rgb = vec3(.0056, .0086, .0116); }
      else if (does < 7.5) { diffuseColor.rgb = diffuseColor.rgb * code.r + skin.rgb; sleek = code.g; lamp = code.b; if (code.r < .4 && does < 4.5) does = .2; }
    }
    // Film of road dust, thicker on some than on others
    if (vSkin.x >= 0. && vSkin.y < 1. && does < 4.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .145, .115), vDust * (1. - smoothstep(.15, .75, vTall + .1 * vnoise(vSkin * 40.))));
    // Little light reaches the lower half of a body, next to the road
    if (does < 1.5) diffuseColor.rgb *= mix(.5, 1., smoothstep(.08, .85, vTall));` };
let worn: ReturnType<typeof skins> | null = null;
/** Gives a material the skins, which are drawn once, or a picture of its own. */
const skinned = <T extends THREE.Material>(m: T, own?: ReturnType<typeof skins>) => {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, renderer) => { before.call(m, sh, renderer); const wears = own ?? (worn ??= skins()); sh.uniforms.uSkin = { value: wears.uSkin }; sh.uniforms.uCode = { value: wears.uCode }; };
  return m;
};
/** Lamps and lit signs. A parked vehicle, with a brake value below zero, has them off. */
const LIGHTS = /* glsl */ `
    float lit = max(smoothstep(.02, .3, uNight), step(.1, uRain)) * step(-.5, vBrake); // on from dusk, and in the rain
    if (cabin > .5) outgoingLight += vec3(1., .86, .6) * lit * .3;
    if (does > 1.5 && does < 2.5) outgoingLight += vec3(1., .95, .82) * lit * 2.4;
    else if (does > 2.5 && does < 3.5) outgoingLight += vec3(1., .06, .03) * (lit * .7 + max(vBrake, 0.) * 1.3);
    else if (does > 5.5 && does < 6.5) outgoingLight += diffuseColor.rgb * step(.5, fract(uTime * 1.6 + (diffuseColor.r > diffuseColor.b ? .5 : 0.))) * 2.2;
    else if (does > 4.5 && does < 5.5) outgoingLight += diffuseColor.rgb * lit * .9;
    if (lamp > .02) outgoingLight += diffuseColor.r > diffuseColor.b * 2. ? vec3(1., .06, .03) * lamp * (lit * .7 + max(vBrake, 0.) * 1.3) : vec3(1., .95, .82) * lamp * lit * 2.4;`;
export const paint = skinned(patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'traffic', { ...PARS,
  fragEnd: /* glsl */ `{
    float shine = pow(1. - abs(dot(normalize(vViewPosition), normal)), 4.), day = 1. - uNight * .93;
    vec3 sky = vec3(.62, .74, .86) * day;
    float up = smoothstep(-.1, .8, (vec4(normal, 0.) * viewMatrix).y);
    vec3 seen = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
    sky *= skyline(seen, cameraPosition);
    if (does > 3.5 && does < 4.5) outgoingLight += sky * (.06 + .75 * shine + .16 * up);
    else if (does > .5 && does < 1.5) outgoingLight += sky * (.45 * shine + .1 * up + .05) * sleek;
    ${LIGHTS}
  }`,
}));
/** The nearest few reflect the sky: lacquer over the paint, clear glass that mirrors more at a slant, smooth lamps, bright rims, dull rubber. */
let gloss: THREE.Material | null = null;
const RADIANCE = 'vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', COAT = 'clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );';
export const lacquer = () => (gloss ??= lacquered());
/** The same lacquer, for a car with a picture of its own. It shares the shader program. */
export const lacquerFor = (own: ReturnType<typeof skins>) => lacquered(own);
function lacquered(own?: ReturnType<typeof skins>) {
  const m = shiny(patch(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true }), 'traffic-close', { ...PARS, fragEnd: `{ ${LIGHTS} }
    if (does > 3.5 && does < 4.5 && vSkin.x >= 0.) diffuseColor.a = mix(vSkin.y > 1. ? .74 : .55, 1., pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.));` }));
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer);
    sh.fragmentShader = sh.fragmentShader
      // Walls and trees stand before the sky in the mirror, and lacquer shines more than a picture of the sky can show
      .replace(RADIANCE, `${RADIANCE}\niblRadiance *= skyline(inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix), cameraPosition);`)
      .replace(COAT, `${COAT}\nclearcoatRadiance *= 1.5 * skyline(inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix), cameraPosition);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nbool wears = vSkin.x >= 0., lacquered = does > .5 && does < 1.5, smoothed = does > 1.5 && does < 4.5, rim = !wears && does < .5 && diffuseColor.r > .3 && diffuseColor.r < .65; if (smoothed) roughnessFactor = .03; else if (rim) roughnessFactor = .28; else if (wears && !lacquered) roughnessFactor = mix(.85, .08, sleek); else if (!lacquered) roughnessFactor = .8;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (rim) metalnessFactor = .75;\nif (does > 3.5 && does < 4.5) { metalnessFactor = 1.; diffuseColor.rgb = vec3(.15, .17, .18); }') // tinted glass, as a dark mirror
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif (!lacquered) material.clearcoat = 0.;');
  };
  return skinned(m, own);
}
