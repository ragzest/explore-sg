import * as THREE from 'three';
import { LAMP_U } from './lamplight';
import { WET, WET_PARS } from './wet';
import { WATER, WATER_U } from './water';
import { ACCENTS, PALETTES, RAMPS, SOURCE_COLOURS, TYPE_COLOURS, vecs } from './palette';

const clone = (v: THREE.Vector3[]) => v.map((x) => x.clone());

/** One uniform block shared by every material. The engine eases these to change mode or time of day. */
const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;
const even = new THREE.DataTexture(new Uint8Array([128, 128, 90, 128]), 1, 1);
even.needsUpdate = true;

export const U = {
  uTime: { value: 0 },
  ...LAMP_U,
  uNight: { value: 0 },
  uGlass: { value: 0 },
  uPx: { value: 0.001 },
  uSky: { value: new THREE.Color('#dcebe8') },
  uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4) },
  uCat: { value: clone(PALETTES.mini.cat) },
  uShow: { value: new Array(14).fill(1) as number[] },
  uAreaCol: { value: clone(PALETTES.mini.area) },
  uAreaShow: { value: new Array(18).fill(1) as number[] },
  uRoadCol: { value: clone(PALETTES.mini.road) },
  uData: { value: 0 },
  uDataKind: { value: 0 },
  uRamp: { value: vecs(RAMPS.year.stops) },
  uTypeCol: { value: vecs(TYPE_COLOURS) },
  uSourceCol: { value: vecs(SOURCE_COLOURS) },
  uAccent: { value: vecs(ACCENTS) },
  uTraffic: { value: 1 },
  /** Ground height, slope east, slope south. The box is west edge, north edge, metres per texel, unused. */
  uTerrain: { value: null as THREE.Texture | null },
  uTerrainBox: { value: new THREE.Vector4(0, 0, 1, 0) },
  uLift: { value: 1 },
  /** How much street surfaces look like real materials: 1 at street level, 0 on the map. */
  uStreet: { value: 0 },
  ...WATER_U,
  /** One texel per tile that has its own street surfaces, see street-layer.ts */
  uPaved: { value: null as THREE.Texture | null },
  uGrain: { value: null as THREE.Texture | null },
  uWear: { value: null as THREE.Texture | null },
  uPaving: { value: null as THREE.Texture | null },
  uGrass: { value: null as THREE.Texture | null },
  /** Where the camera is, also in shadow passes. Base trees nearer to it than uBare are left to a city part. */
  uEye: { value: new THREE.Vector3() },
  uBare: { value: 0 },
  /** The sky straight above. uSky is the horizon. Both follow the hour and the weather. */
  uZenith: { value: new THREE.Color('#a9d3e6') },
  /** 0 clear to 1 overcast, 0 dry to 1 downpour, 0 dry to 1 soaked ground, and the light of a lightning flash. */
  uCloud: { value: 0 }, uRain: { value: 0 }, uWet: { value: 0 }, uFlash: { value: 0 },
  /** The picture of the frame before, for wet ground. The first two of uMirror are the lens, then one over the exposure, and 1 if there is a picture. */
  uSeen: { value: null as THREE.Texture | null }, uMirror: { value: new THREE.Vector4() },
  /** Share of grass, trees and bare soil, on plain land and lawns. Set by the city part `cover`; all built up until then. */
  uCover: { value: blank as THREE.Texture },
  /** Fallen leaves, in colour. Also set by `cover`. */
  uLitter: { value: blank as THREE.Texture },
  /** Tree crowns from above, painted by `cover`: slope east and south, depth of the gaps, and a steady random number per crown. */
  uCrowns: { value: even as THREE.Texture },
};

/** Grass, trees and soil from pipeline/city/cover.py. p is x and z in scene metres. */
const CANOPY = /* glsl */ `uniform sampler2D uCrowns;
// A closed forest from above: crowns about ten metres wide, lit from the sun's side, with dark gaps between them. 1 is the plain colour.
// Here and there a taller tree with a crown twice as wide stands over the rest, and some trees flush with young leaves
vec3 canopy(vec2 p, vec2 sun){
  vec4 c = texture2D(uCrowns, p / 160.), e = texture2D(uCrowns, (mat2(.8, .6, -.6, .8) * p) / 330.);
  float patchy = vnoise(p * .018) * .6 + vnoise(p * .0052) * .4, wild = vnoise(p * .0023 + 11.);
  float tall = .7 * smoothstep(.8 - .16 * wild, .84 - .16 * wild, e.a) * (1. - smoothstep(.25, .5, e.b));
  vec3 low = (1.12 - .95 * c.b - .55 * dot(c.rg * 2. - 1., sun)) * (.66 + .5 * c.a) * mix(vec3(.84, .97, .9), vec3(1.24, 1.08, .76), c.a);
  low *= mix(vec3(1.), vec3(1.3, .98, .72), step(.93, c.a)) * mix(vec3(1.), vec3(.78, .9, 1.02), step(c.a, .12));
  // The shadow of the tall crown falls on its neighbours, away from the sun
  low *= 1. - .3 * smoothstep(.7, .8, texture2D(uCrowns, (mat2(.8, .6, -.6, .8) * (p + sun * 9.)) / 330.).a);
  vec3 high = (1.3 - 1.1 * e.b - .75 * dot((e.rg * 2. - 1.) * mat2(.8, .6, -.6, .8), sun)) * mix(vec3(.98, 1.05, .82), vec3(1.2, 1.12, .8), fract(e.a * 17.)) * (.9 + .25 * c.a);
  return mix(low, high, tall) * (.68 + .6 * patchy);
}`;
const LITTER = /* glsl */ `uniform sampler2D uLitter;
// Fallen leaves with thin grass coming through. Two scales, so the scan does not show as tiles
vec3 forestFloor(vec2 p, float away){
  vec3 a = texture2D(uLitter, p / 2.3).rgb, b = texture2D(uLitter, vec2(-p.y, p.x) / 5.3).rgb;
  vec3 leaves = pow(mix(a, b, .35), vec3(2.1)) * .82;
  float green = smoothstep(.36, .66, vnoise(p * .13) * .6 + vnoise(p * .7) * .4);
  return mix(leaves, lawn(p, away) * vec3(.74, .74, .7), .1 + .62 * green);
}`;
const COVER = /* glsl */ `uniform sampler2D uCover;
vec3 coverAt(vec2 p){ vec2 uv = vec2((p.x + 26400.) / 55680., 1. - (p.y + 13200.) / 36000.); return texture2D(uCover, uv).rgb * step(abs(uv.x - .5), .5) * step(abs(uv.y - .5), .5); }`;

export const TERRA = /* glsl */ `
uniform highp sampler2D uTerrain; uniform vec4 uTerrainBox; uniform float uLift;
#define RELIEF 1.9 // slopes are lit as if steeper, as on a printed relief map
vec3 terra(vec2 xz){ return texture2D(uTerrain, (vec2(xz.x - uTerrainBox.x, xz.y + uTerrainBox.y) / uTerrainBox.z + .5) / vec2(textureSize(uTerrain, 0))).xyz; }
`;
/** Ground layers share one surface and are painted in order, so each is tested a few metres nearer than it is. */
export const NEARER = /* glsl */ `{
  float L = length(mvPosition.xyz); vec4 q = projectionMatrix * vec4(mvPosition.xyz * (1. - min(.5, (3. + .004 * L) / L)), 1.);
  gl_Position.z = q.z / q.w * gl_Position.w; }`;

/** The same for flyovers, whose surface sits exactly on its own deck: just enough to win against that. */
export const CLOSER = NEARER.replace('(3. + .004 * L)', '(.15 + .0012 * L)');

const HASH = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
// Anti-aliased 0/1 band between a and b
float band(float x, float a, float b, float w){ return smoothstep(a-w, a+w, x) * (1. - smoothstep(b-w, b+w, x)); }
`;

/** Road, paving and lawn at true scale. `p` is scene metres, `away` metres from the camera. Needs HASH. */
export const SURFACE = /* glsl */ `
uniform sampler2D uGrain, uWear, uPaving, uGrass; uniform float uStreet;
// Even light from the lamps along a street, which the pools under each post stand out from
#define LAMPLIGHT (vec3(1., .88, .72) * .075)
// The grain of a scanned surface tilts the ground a little, which patch() adds to the slope of a flat layer
#define GRAINED
vec2 gGrain = vec2(0.);
// How much of a pixel is asphalt seen from the street. patch() takes some of the yellow sun off it: real tar in full sun is a neutral dark grey
float gTar = 0.;
// How well a wet surface mirrors: 1 on hard ground, little between blades of grass, 0 on water, which has waves of its own
float gSlick = 1.;
vec2 lean(vec4 t){ vec2 n = t.gb * 2. - 1.; return vec2(-n.x, n.y); }
// A round iron cover here and there, 65 cm across. Returns how far to blend, and its brightness
vec2 cover(vec2 p, float away, float cell, float often){
  if (away > 70.) return vec2(0.);
  vec2 id = floor(p / cell), q = (fract(p / cell) - .5) * cell - (vec2(h21(id + 3.7), h21(id + 8.1)) - .5) * cell * .7;
  float r = length(q);
  if (r > .4 || h21(id + 1.3) > often) return vec2(0.);
  float a = 1.3 * h21(id), w = fwidth(r) + .004; vec2 g = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
  float grip = smoothstep(.3, .7, abs(fract(g.x * 14.) - .5) * 2.) * smoothstep(.3, .7, abs(fract(g.y * 14.) - .5) * 2.);
  float ring = smoothstep(.31 - w, .31, r) * (1. - smoothstep(.325, .325 + w, r));
  float tone = mix(.075 + .06 * grip * (1. - smoothstep(12., 35., away)), .02, ring);
  if (r > .325) tone = .17;
  return vec2((1. - smoothstep(.375 - w, .375, r)) * (1. - smoothstep(45., 70., away)), tone);
}
vec3 asphalt(vec2 p, float away){
  // The same scan twice, turned and at another size, so that it does not repeat
  vec4 a = texture2D(uGrain, p / 2.08), b = texture2D(uGrain, (mat2(.8, .6, -.6, .8) * p) / 3.7);
  gGrain = (lean(a) + .5 * lean(b)) * 1.1 * (1. - smoothstep(12., 45., away));
  float n = a.r * .62 + b.r * .5 - .06, w = texture2D(uWear, p / 24.).r - .5, w2 = texture2D(uWear, vec2(p.y, -p.x) / 71.).r - .5;
  gTar = uStreet;
  float big = vnoise(p * .021) - .5;
  n = mix(n, .5, smoothstep(30., 140., away) * .7);
  vec2 lid = cover(p, away, 23., .4);
  // Old asphalt is pale and grey, a new layer dark: as light in the sun as in photos of four streets
  return mix(vec3(.262, .261, .256) * (1. + 1.05 * (n - .5)) * (1. + 1.25 * w + .7 * w2 + .62 * big), vec3(lid.y), lid.x);
}
vec3 paving(vec2 p, float away, bool plain){
  vec4 t = plain ? texture2D(uGrain, p / 2.7) : texture2D(uPaving, p / 1.8);
  gGrain = lean(t) * (plain ? .5 : 1.) * (1. - smoothstep(12., 45., away));
  float n = plain ? .5 + (t.r - .5) * .6 : t.r, w = texture2D(uWear, p / 31.).r - .5, seam = 0., slab = 0.;
  if (plain && away < 130.) {
    // Concrete is cast in bays: joints every 3 m, no two bays quite alike, with the stains that rain leaves along the joints
    vec2 bay = p / 3., q = abs(fract(bay) - .5) * 3., px = fwidth(p) + .001;
    vec2 cut = (1. - smoothstep(vec2(.009), .009 + px, 1.5 - q)) * min(vec2(1.), .02 / px);
    float keep = 1. - smoothstep(60., 130., away);
    seam = max(cut.x, cut.y) * .5 * keep;
    slab = (h21(floor(bay)) - .5) * .13 * keep - .1 * keep * smoothstep(1.15, 1.5, max(q.x, q.y)) * texture2D(uWear, p.yx / 5.).r;
  }
  vec3 tone = mix(vec3(.36, .335, .30), vec3(.40, .385, .36), smoothstep(.35, .65, vnoise(p * .012)));
  return tone * (.42 + 1.16 * n) * (1. + (plain ? .6 : .4) * w + slab) * (1. - seam);
}
// Cow grass, as on most verges and lawns here: broad short blades, yellow where it is dry, worn to the soil in places, with fallen leaves on it
vec3 lawn(vec2 p, float away){
  gSlick = .1;
  float n = texture2D(uGrass, p / 2.).r * .6 + texture2D(uGrass, (mat2(.8, .6, -.6, .8) * p) / 3.1).r * .4, m = texture2D(uGrass, vec2(p.y, p.x) / 23.).r;
  float dry = smoothstep(.45, .8, vnoise(p * .06) * .6 + vnoise(p * .31) * .4), tint = vnoise(p * 1.1 + 40.);
  vec3 c = mix(mix(vec3(.112, .178, .043), vec3(.158, .205, .05), tint), vec3(.225, .215, .092), dry * .75) * (.16 + 1.75 * n) * (.7 + .62 * m);
  float bare = smoothstep(.74, .86, vnoise(p * .55 + 9.) * .62 + vnoise(p * 1.9) * .38);
  c = mix(c, vec3(.19, .145, .095) * (.5 + n), bare * .75);
  if (away < 45.) {
    vec2 q = p * 3.2, id = floor(q); vec3 h = fract(sin(vec3(dot(id, vec2(12.9898, 78.233)), dot(id, vec2(39.346, 11.135)), dot(id, vec2(73.156, 52.235)))) * 43758.5453);
    q = fract(q) - .5 - (h.xy - .5) * .5; float a = h.z * 6.283; q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
    float leaf = step(fract(h.x * 57.31), .05 + .16 * smoothstep(.5, .8, vnoise(p * .09 + 3.))) * (1. - smoothstep(.75, 1.05, length(q / vec2(.2, .105))));
    c = mix(c, mix(vec3(.2, .115, .05), vec3(.33, .25, .12), fract(h.y * 31.7)) * (.7 + .5 * n), leaf * (1. - smoothstep(25., 45., away)));
  }
  return c;
}`;
/** The same values under the names that wet.ts uses. */
Object.assign(U, { uSoak: U.uWet, uDrip: U.uRain, uClock: U.uTime, uGloom: U.uSky });
/** True where a point lies on a tile that has its own street surfaces. */
export const PAVED = /* glsl */ `uniform sampler2D uPaved; bool paved(vec2 xz){ return texture2D(uPaved, (floor(vec2(xz.x, -xz.y) / 1500.) + 32.5) / 64.).r > .5; }`;

export type Patch = { flat?: boolean; vertPars?: string; vert?: string; /** changes `slope`, the tilt of a flat layer, before it is lit */ normal?: string; vertEnd?: string; fragPars?: string; frag?: string; fragEnd?: string };
/** In a batch (src/engine/batch.ts) each piece has a matrix of its own as well. */
const placed = (glsl = '') => (glsl.includes('batchingMatrix') ? glsl : glsl.replace(/\bmodelMatrix\b/g, 'PLACED'));
const PLACED = '#ifdef USE_BATCHING\n#define PLACED (modelMatrix * batchingMatrix)\n#else\n#define PLACED modelMatrix\n#endif\n';

export function patch<T extends THREE.Material>(m: T, key: string, p: Patch): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${PLACED}${TERRA}${p.flat ? 'varying vec2 vGround;' : ''}\n${p.vertPars ?? ''}`)
      // Ground layers carry no normals: the fragment shader reads the slope instead
      .replace('#include <beginnormal_vertex>', p.flat ? 'vec3 objectNormal = vec3(0., 1., 0.);' : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${placed(p.vert)}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${p.flat ? 'vGround = (PLACED * vec4(transformed, 1.)).xz;' : ''}\n${placed(p.vertEnd)}`);
    if (p.flat) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', `vec2 slope = terra(vGround).yz * uLift * RELIEF; ${p.normal ?? ''}\n#ifdef GRAINED\nslope += gGrain;\n#endif\nvec3 normal = normalize((viewMatrix * vec4(-slope.x, 1., -slope.y, 0.)).xyz); vec3 nonPerturbedNormal = normal;`);
    const lit = s.fragmentShader.includes('#include <lights_fragment_begin>');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n#define USE_LAMPLIGHT\n${HASH}\n${p.flat ? `${TERRA}varying vec2 vGround;` : ''}\n${p.fragPars ?? ''}\n${lit ? WET_PARS : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${p.frag ?? ''}`)
      .replace('#include <opaque_fragment>', `#ifdef GRAINED\noutgoingLight -= reflectedLight.directDiffuse * gTar * vec3(.32, .28, .2);\n#endif\n${p.fragEnd ?? ''}\n${lit ? WET : ''}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

/** Gives a material numbers of its own. Two that differ only by a number then share one shader, so give both the same key. */
export function own<T extends THREE.Material>(m: T, values: Record<string, unknown>): T {
  const before = m.onBeforeCompile, uniforms = Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value }]));
  m.onBeforeCompile = (s, r) => { before.call(m, s, r); Object.assign(s.uniforms, uniforms); };
  return m;
}

export function groundMaterial() {
  const m = new THREE.MeshLambertMaterial({ depthWrite: false });
  return patch(m, 'ground', {
    flat: true,
    vertPars: `attribute float aKind; flat varying float vKind; varying vec3 vWp;`,
    vertEnd: NEARER,
    vert: `transformed.y *= uLift; vKind = aKind; vWp = (modelMatrix * vec4(transformed, 1.)).xyz;`,
    fragPars: `flat varying float vKind; varying vec3 vWp; uniform vec3 uAreaCol[18], uSky, uSunDir; uniform float uAreaShow[18], uTime, uNight, uData, uGlass; float gWet; vec3 gBody; vec2 gSlope; ${SURFACE} ${WATER} ${COVER} ${CANOPY} ${LITTER}`,
    normal: 'if (gWet > .99) slope = vec2(0.);',
    fragEnd: /* glsl */ `
      if (gWet > 0.) {
        // Water lets light in, so shadows on it are faint
        vec3 light = reflectedLight.indirectDiffuse;
        #if NUM_DIR_LIGHTS > 0
          light += directionalLights[0].color * max(uSunDir.y, 0.) * diffuseColor.rgb * RECIPROCAL_PI;
        #endif
        outgoingLight = mix(outgoingLight, waterTop(mix(outgoingLight, light, .65), gSlope, vWp, distance(cameraPosition, vWp), int(vKind + .5)), gWet);
      }
      // Paved ground is lit like the footpaths beside it, parks less, forests not at all
      int g = int(vKind + .5);
      outgoingLight += diffuseColor.rgb * LAMPLIGHT * uNight * uStreet * (1. - gWet) * (1. - smoothstep(350., 1600., distance(cameraPosition, vWp))) * (g == 3 || g == 11 ? 0. : g == 2 || g == 4 || g == 12 || g == 17 ? .35 : 1.);`,
    frag: /* glsl */ `
      int k = int(vKind + .5);
      if (uAreaShow[k] < .5) discard;
      vec3 col = uAreaCol[k];
      float dist = distance(cameraPosition, vWp);
      bool wet = k == 5 || k == 8 || k == 14;
      // Johor and Batam end at the edge of the map, where they turn into sea
      gWet = wet ? 1. : k == 1 ? smoothstep(.72, .97, max(abs(vWp.x) / 32700., abs(vWp.z) / 24000.)) : 0.;
      gSlick *= 1. - gWet;
      if (gWet > 0.) gBody = waterBody(wet ? k : 14, vWp.xz, dist, gSlope);
      if (wet) {
        col = gBody;
      } else {
        // Plain land: the soft edge of the picture is broken up, so it does not show as a blur
        vec3 grown = k == 0 ? coverAt(vWp.xz) : vec3(0.);
        if (k == 0) {
          grown += (vnoise(vWp.xz * .11) + vnoise(vWp.xz * .4) - 1.) * .22 * step(.02, grown);
          float tuft = (texture2D(uGrass, vec2(vGround.x, -vGround.y) / 3.7).r - .5) * uStreet * (1. - smoothstep(60., 200., dist)), soft = mix(.15, .035, uStreet * (1. - smoothstep(20., 200., dist)));
          grown = smoothstep(.45 - soft, .45 + soft, grown + tuft * .3 * step(.02, grown));
          col = mix(mix(mix(col, uAreaCol[6], grown.b * .6), uAreaCol[4], grown.r), uAreaCol[3], grown.g);
        }
        float g = (k == 2 || k == 3 || k == 4 || k == 11 || k == 12) ? .16 : .04;
        float far = 1. - smoothstep(2500., 14000., dist);
        col *= 1. + g * (1. - uData) * ((vnoise(vWp.xz * .03) - .5) * far + (vnoise(vWp.xz * .0035) - .5) * 1.1);
        if (k == 3) col *= .94 + .12 * vnoise(vWp.xz * .012);
        // Greenery brightens towards the hilltops, so high ground reads even with the sun behind it
        if (g > .1) col *= mix(vec3(1.), vec3(1.16, 1.10, .88), smoothstep(25., 150., terra(vGround).x) * (1. - uData));
        float close = uStreet * (1. - smoothstep(350., 1600., dist));
        float wood = (k == 3 || k == 11 ? 1. : grown.g) * uGlass * (1. - uData) * (1. - close);
        if (wood > 0.) col = mix(col, uAreaCol[3] * vec3(.62, .68, .60) * canopy(vWp.xz, normalize(uSunDir.xz + 1e-4)), wood);
        if (close > 0.) {
          vec2 p = vec2(vGround.x, -vGround.y);
          vec3 real;
          if (k == 2 || k == 4 || k == 12 || k == 17) real = lawn(p, dist);
          else if (k == 3 || k == 11) real = forestFloor(p, dist);
          else if (k == 7) real = mix(col, lawn(p, dist), .55);
          else if (k == 9) real = paving(p, dist, false);
          else if (k == 6) {
            // Imported sand: pale and dry in patches, trodden into small hollows
            float trod = texture2D(uGrain, p / 1.7).r - .5, dry = smoothstep(.3, .7, vnoise(p * .09) * .6 + vnoise(p * .5) * .4);
            real = mix(vec3(.43, .335, .215), vec3(.60, .495, .345), dry) * (.86 + .28 * texture2D(uGrain, p / 5.3).r + trod * .5 * (1. - smoothstep(15., 90., dist)));
          }
          else real = paving(p, dist, true) * .92;
          if (k == 0) {
            real = mix(real, vec3(.34, .25, .165) * (.7 + .6 * texture2D(uGrain, p / 3.).r) * (.8 + .4 * vnoise(p * .15)), grown.b);
            real = mix(mix(real, lawn(p, dist), grown.r), forestFloor(p, dist), grown.g);
          }
          col = mix(col, real, close * (k == 6 ? 1. : .92));
        }
      }
      diffuseColor.rgb = col;`,
  });
}

const RIBBON_PARS = `attribute vec2 aOff; attribute vec4 aRoad; uniform float uPx, uGrow, uMinPx; varying vec3 vR; flat varying float vCls;`;
const RIBBON_VERT = /* glsl */ `
  vec3 centre = (modelMatrix * vec4(position, 1.)).xyz; centre.y += terra(centre.xz).x * uLift;
  float dcam = distance(centre, cameraPosition);
  float wantPx = uMinPx * (aRoad.x < .5 ? 1. : aRoad.x < 1.5 ? .85 : aRoad.x < 2.5 ? .62 : aRoad.x < 4.5 ? .42 : .2);
  float hw = max(aRoad.y + uGrow, wantPx * uPx * dcam);
  transformed.xz += aOff * hw;
  transformed.y += terra((modelMatrix * vec4(transformed, 1.)).xz).x * uLift;
  vR = vec3(aRoad.z, aRoad.w * hw, hw); vCls = aRoad.x;`;

/** `deck` is a finished surface with its own heights, for flyovers. The others are ribbons that lie on the ground. */
export function roadMaterial(kind: 'case' | 'fill' | 'deck') {
  const m = new THREE.MeshLambertMaterial({ depthWrite: false, side: THREE.DoubleSide });
  const deck = kind === 'deck';
  patch(m, `road-${kind}`, {
    flat: true,
    vertPars: deck ? 'attribute vec4 aRoad; varying vec3 vR; flat varying float vCls; varying float vD;' : RIBBON_PARS + (kind === 'case' ? '' : 'varying float vD;'),
    vert: deck ? 'transformed.y *= uLift; vR = vec3(aRoad.z, aRoad.w, aRoad.y); vCls = aRoad.x; vD = 0.;' : RIBBON_VERT + (kind === 'case' ? '' : 'vD = dcam;'),
    vertEnd: deck ? CLOSER : NEARER,
    fragPars: `varying vec3 vR; flat varying float vCls; uniform vec3 uRoadCol[8]; uniform float uTime, uNight, uTraffic, uData; ${kind === 'case' ? '' : 'varying float vD;'} vec3 gGlow; ${PAVED} ${deck ? SURFACE : 'uniform float uStreet;'}`,
    frag: kind === 'case'
      ? `gGlow = vec3(0.); if (paved(vGround)) discard; diffuseColor.rgb = uRoadCol[int(vCls + .5)] * .80; if (vCls > 6.5) discard;`
      : /* glsl */ `
      gGlow = vec3(0.);
      vec3 col = uRoadCol[int(vCls + .5)];
      bool own = paved(vGround);
      ${deck ? 'col = mix(col, asphalt(vec2(vGround.x, -vGround.y), distance(cameraPosition.xz, vGround)), uStreet);' : 'if (own) discard;'}
      float w = fwidth(vR.y);
      if (vCls < 4.5 && !own) {
        float near = 1. - smoothstep(.35, 1.3, w);
        float dash = step(.5, fract(vR.x / 9.));
        float line = (1. - smoothstep(.12, .12 + w, abs(abs(vR.y) - vR.z * .5))) * dash;
        col = mix(col, vec3(1.), line * .75 * near);
        // Stylised traffic: Singapore drives on the left
        float dir = vR.y > 0. ? 1. : -1., lane = floor(abs(vR.y) / 3.2), id = lane + (dir > 0. ? 10. : 0.);
        float gap = vCls < 1.5 ? 46. : 70., s = vR.x * dir + uTime * (vCls < 1.5 ? 21. : 12.) * (1. + .13 * lane) + id * 17.;
        float slot = floor(s / gap), along = (fract(s / gap) - .5) * gap + (h21(vec2(slot, id)) - .5) * gap * .5;
        float on = step(.42, h21(vec2(slot, id + 5.))) * uTraffic * (1. - uData);
        float carNear = 1. - smoothstep(.9, 3.2, w);
        float across = abs(fract(abs(vR.y) / 3.2) - .5) * 3.2;
        float car = (1. - smoothstep(2.1, 2.1 + w, abs(along))) * (1. - smoothstep(.9, .9 + w, across)) * on * carNear;
        vec3 paint = .35 + .6 * cos(6.283 * (h21(vec2(slot, id + 9.)) + vec3(0., .33, .67)));
        col = mix(col, mix(vec3(.93), max(paint, .1), .55), car);
        float beam = (1. - smoothstep(1., 9., abs(along - 3.))) * (1. - smoothstep(.4, 2.2, across)) * on * (1. - smoothstep(1.5, 7., w));
        gGlow += (dir > 0. ? vec3(1., .88, .62) : vec3(1., .16, .10)) * beam * uNight * 1.1;
      }
      float off = smoothstep(350., 1100., distance(cameraPosition.xz, vGround)); // where the light of single lamps ends
      gGlow += vec3(1., .62, .28) * uNight * (1. - ${deck ? '' : '.6 * '}uStreet * (1. - off)) * (1. + .9 * uStreet * off) * (vCls < 1.5 ? .34 : vCls < 3.5 ? .20 : vCls < 5.5 ? .09 : .02);
      diffuseColor.rgb = col;`,
    fragEnd: `outgoingLight += gGlow; ${deck ? 'outgoingLight += diffuseColor.rgb * LAMPLIGHT * uNight * uStreet;' : ''}`,
  });
  return deck ? m : withRibbon(m, kind === 'case' ? 1.1 : 0, kind === 'case' ? 1.35 : 1.0);
}

/** Per-material ribbon settings that sit beside the shared uniforms. */
function withRibbon<T extends THREE.Material>(m: T, grow: number, minPx: number): T {
  const inner = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { inner.call(m, s, r); s.uniforms.uGrow = { value: grow }; s.uniforms.uMinPx = { value: minPx }; };
  return m;
}

export function lineMaterial(colours: THREE.Vector3[], opts: { minPx: number; opacity?: number; grow?: number; depthTest?: boolean; key: string }) {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, depthTest: opts.depthTest ?? true, opacity: opts.opacity ?? 1, toneMapped: false });
  const vert = RIBBON_VERT.replace(/float wantPx[^;]*;/, 'float wantPx = uMinPx;');
  m.forceSinglePass = true; // flat lines have no back to draw first, and that would take a second shader
  patch(m, `line-${opts.key}`, {
    vertPars: RIBBON_PARS, vert, vertEnd: NEARER,
    fragPars: `varying vec3 vR; flat varying float vCls; uniform vec3 uLine[10];`,
    frag: `if (vCls > 8.5 && fract(vR.x / 260.) > .55) discard; diffuseColor.rgb = uLine[int(vCls + .5)];`,
  });
  const inner = m.onBeforeCompile;
  const padded = [...colours, ...Array.from({ length: 10 - colours.length }, () => new THREE.Vector3(1, 1, 1))];
  m.onBeforeCompile = (s, r) => { inner.call(m, s, r); s.uniforms.uLine = { value: padded }; };
  return withRibbon(m, opts.grow ?? 0, opts.minPx);
}

const TREE_PARS = `attribute vec2 aPos; uniform float uTime, uBare, uGlass; uniform vec3 uSunDir, uEye; varying float vT, vShade; ${COVER} float th(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`;
const TREE_VERT = /* glsl */ `
  float r1 = th(aPos), r2 = th(aPos.yx + 1.7);
  vT = r2;
  float sz = 2.6 + 3.1 * r1 * r1 + 1.2 * r2;
  // In the realistic view some trees stand over the rest
  sz *= 1. + uGlass * (.38 * smoothstep(.8, .98, r2) - .1);
  float ca = cos(r1 * 6.28), sa = sin(r1 * 6.28);
  transformed.xz = mat2(ca, sa, -sa, ca) * transformed.xz;
  transformed *= vec3(sz, sz * (.85 + .4 * r2), sz);
  transformed.y += sz * .95;
  transformed.x += sin(uTime * 1.1 + aPos.x * .05) * .05 * transformed.y;
  transformed.xz += aPos;
  vec3 land = terra((modelMatrix * vec4(aPos.x, 0., aPos.y, 1.)).xz);
  transformed.y += land.x * uLift;
  // The base map scatters trees over every lawn. Where satellites saw open ground, such as an airfield, there are none
  vec3 seen = coverAt((modelMatrix * vec4(aPos.x, 0., aPos.y, 1.)).xz);
  if (seen.r + seen.b > .75 && seen.g < .15) transformed = vec3(0., -1e5, 0.);
  if (uBare > 0. && distance((modelMatrix * vec4(aPos.x, land.x * uLift, aPos.y, 1.)).xyz, uEye) < uBare) transformed = vec3(0., -1e5, 0.);
  land.yz *= uLift * RELIEF;
  vShade = clamp(dot(normalize(vec3(-land.y, 1., -land.z)), uSunDir) / max(uSunDir.y, .2), .35, 1.35);`;
export const treeMaterial = () => patch(new THREE.MeshLambertMaterial({ flatShading: true }), 'tree', {
  vertPars: TREE_PARS, vert: TREE_VERT,
  fragPars: 'varying float vT, vShade; uniform vec3 uAreaCol[18]; uniform float uData, uGlass;',
  // Pink trees belong to the miniature. In the realistic view crowns are as dark as the forest around them
  frag: `diffuseColor.rgb = mix(mix(uAreaCol[3] * .84, uAreaCol[2] * .93, vT), vec3(.93, .70, .72), step(.985, vT) * .8 * (1. - uData) * (1. - uGlass)) * mix(1., vShade, .75);
    diffuseColor.rgb = mix(uAreaCol[3] * vec3(.62, .68, .60) * (.62 + .8 * vT) * mix(vec3(.86, 1., 1.02), vec3(1.3, 1.05, .76), fract(vT * 13.7)) * mix(1., vShade, .5), diffuseColor.rgb, max(1. - uGlass, uData));`,
});
export const treeDepth = () => patch(new THREE.MeshDepthMaterial(), 'treeDepth', { vertPars: TREE_PARS, vert: TREE_VERT });

/** Raises plain meshes by the ground below each vertex, or below each instance. */
const RAISE = /* glsl */ `
  #ifdef USE_INSTANCING
    transformed.y += terra(instanceMatrix[3].xz).x * uLift / length(instanceMatrix[1].xyz);
  #else
    transformed.y += terra(position.xz).x * uLift;
  #endif`;
export const raised = <T extends THREE.Material>(m: T) => patch(m, `raised-${m.type}`, { vert: RAISE });
/** Writes depth only. Half a metre low, so wheels never sink into it. */
export const surfaceMaterial = () => patch(new THREE.MeshBasicMaterial({ colorWrite: false }), 'surface', { vert: 'transformed.y = transformed.y * uLift - .5;' });
/** Solid shapes whose heights are measured from the sea, stretched with the land. */
/** Cast concrete of flyovers and bridges: pitted, with darker streaks where rain runs down the sides, as in photos of older ones. */
export const concreteMaterial = () => patch(new THREE.MeshLambertMaterial({ color: '#cfccc4', side: THREE.DoubleSide }), 'bridge-concrete', {
  vertPars: 'varying vec3 vAt; flat varying vec3 vOut;', vert: 'transformed.y *= uLift; vAt = (modelMatrix * vec4(transformed, 1.)).xyz; vOut = normal;',
  fragPars: `varying vec3 vAt; flat varying vec3 vOut; uniform float uNight; ${SURFACE}`,
  frag: /* glsl */ `
    float away = distance(vAt, cameraPosition), seen = uStreet * (1. - smoothstep(150., 420., away));
    if (seen > 0.) {
      bool level = abs(vOut.y) > .75;
      // In steps, so that both triangles of a panel agree on the direction
      float way = level ? 0. : floor(atan(vOut.x, -vOut.z) * 24. + .5) / 24.;
      vec2 at = level ? vAt.xz : vec2(dot(vAt.xz, vec2(cos(way), sin(way))), vAt.y);
      float n = texture2D(uGrain, at / 2.9).r, w = texture2D(uWear, at / 13.).r - .5;
      vec3 stone = diffuseColor.rgb * (.72 + .56 * n) * (1. + .7 * w);
      if (!level) {
        float run = vnoise(vec2(at.x * .8, at.y * .03)) * .55 + vnoise(vec2(at.x * 2.9, at.y * .11)) * .45;
        stone *= mix(vec3(1.), vec3(.42, .43, .40), smoothstep(.45, .85, run) * (.45 + .5 * n));
        // Joints between the panels, every four metres
        float px = fwidth(at.x), joint = abs(fract(at.x / 4.) - .5) * 4.;
        stone *= 1. - .55 * (1. - smoothstep(.012, .012 + px, joint)) * min(1., .03 / px);
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, stone, seen);
    }`,
  fragEnd: 'outgoingLight += diffuseColor.rgb * LAMPLIGHT * .5 * uNight * uStreet;',
});
export const lifted = <T extends THREE.Material>(m: T) => patch(m, `lifted-${m.type}`, { vert: 'transformed.y *= uLift;' });
