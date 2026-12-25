import * as THREE from 'three';
import { ACCENTS, PALETTES, RAMPS, SOURCE_COLOURS, TYPE_COLOURS, vecs } from './palette';

const clone = (v: THREE.Vector3[]) => v.map((x) => x.clone());

/** One uniform block shared by every material. The engine eases these to change mode or time of day. */
export const U = {
  uTime: { value: 0 },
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
  /** One texel per tile that has its own street surfaces, see street-layer.ts */
  uPaved: { value: null as THREE.Texture | null },
  uGrain: { value: null as THREE.Texture | null },
  uWear: { value: null as THREE.Texture | null },
  uPaving: { value: null as THREE.Texture | null },
  uGrass: { value: null as THREE.Texture | null },
  /** Where the camera is, also in shadow passes. Base trees nearer to it than uBare are left to a city part. */
  uEye: { value: new THREE.Vector3() },
  uBare: { value: 0 },
};

const TERRA = /* glsl */ `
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
vec3 asphalt(vec2 p, float away){
  float n = texture2D(uGrain, p / 3.).r, w = texture2D(uWear, p / 24.).r - .5, w2 = texture2D(uWear, vec2(p.y, -p.x) / 71.).r - .5;
  float big = vnoise(p * .021) - .5;
  n = mix(n, .5, smoothstep(30., 140., away) * .7);
  return vec3(.196, .197, .199) * (1. + 1.15 * (n - .5)) * (1. + 1.7 * w + .8 * w2 + .34 * big);
}
vec3 paving(vec2 p, float away, bool plain){
  float n = plain ? .5 + (texture2D(uGrain, p / 4.).r - .5) * .6 : texture2D(uPaving, p / 4.8).r, w = texture2D(uWear, p / 31.).r - .5;
  vec3 tone = mix(vec3(.36, .335, .30), vec3(.40, .385, .36), smoothstep(.35, .65, vnoise(p * .012)));
  return tone * (.42 + 1.16 * n) * (1. + .4 * w);
}
vec3 lawn(vec2 p, float away){
  float n = texture2D(uGrass, p / 3.7).r, m = texture2D(uGrass, vec2(p.y, p.x) / 23.).r;
  float dry = smoothstep(.45, .8, vnoise(p * .06) * .6 + vnoise(p * .31) * .4);
  return mix(vec3(.105, .175, .045), vec3(.215, .215, .085), dry * .7) * (.35 + 1.3 * n) * (.6 + .8 * m);
}`;
/** True where a point lies on a tile that has its own street surfaces. */
export const PAVED = /* glsl */ `uniform sampler2D uPaved; bool paved(vec2 xz){ return texture2D(uPaved, (floor(vec2(xz.x, -xz.y) / 1500.) + 32.5) / 64.).r > .5; }`;

export type Patch = { flat?: boolean; vertPars?: string; vert?: string; vertEnd?: string; fragPars?: string; frag?: string; fragEnd?: string };
export function patch<T extends THREE.Material>(m: T, key: string, p: Patch): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${TERRA}${p.flat ? 'varying vec2 vGround;' : ''}\n${p.vertPars ?? ''}`)
      // Ground layers carry no normals: the fragment shader reads the slope instead
      .replace('#include <beginnormal_vertex>', p.flat ? 'vec3 objectNormal = vec3(0., 1., 0.);' : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${p.vert ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${p.flat ? 'vGround = (modelMatrix * vec4(transformed, 1.)).xz;' : ''}\n${p.vertEnd ?? ''}`);
    if (p.flat) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec2 slope = terra(vGround).yz * uLift * RELIEF; vec3 normal = normalize((viewMatrix * vec4(-slope.x, 1., -slope.y, 0.)).xyz); vec3 nonPerturbedNormal = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${HASH}\n${p.flat ? `${TERRA}varying vec2 vGround;` : ''}\n${p.fragPars ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${p.frag ?? ''}`)
      .replace('#include <opaque_fragment>', `${p.fragEnd ?? ''}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

export function groundMaterial() {
  const m = new THREE.MeshLambertMaterial({ depthWrite: false });
  return patch(m, 'ground', {
    flat: true,
    vertPars: `attribute float aKind; flat varying float vKind; varying vec3 vWp;`,
    vertEnd: NEARER,
    vert: `transformed.y *= uLift; vKind = aKind; vWp = (modelMatrix * vec4(transformed, 1.)).xyz;`,
    fragPars: `flat varying float vKind; varying vec3 vWp; uniform vec3 uAreaCol[18], uSky, uSunDir; uniform float uAreaShow[18], uTime, uNight, uData, uGlass; ${SURFACE}`,
    frag: /* glsl */ `
      int k = int(vKind + .5);
      if (uAreaShow[k] < .5) discard;
      vec3 col = uAreaCol[k];
      float dist = distance(cameraPosition, vWp);
      if (k == 1) col = mix(col, mix(uAreaCol[14], uSky, .10 + .75 * pow(1. - max(normalize(cameraPosition - vWp).y, 0.), 4.)), smoothstep(.72, .97, max(abs(vWp.x) / 32700., abs(vWp.z) / 24000.)));
      bool wet = k == 5 || k == 8 || k == 14 || k == 15 || k == 16;
      if (wet) {
        vec2 p = vWp.xz;
        float fade = 1. - smoothstep(600., 5200., dist);
        float n = vnoise(p * .045 + uTime * vec2(.22, .13)) + .5 * vnoise(p * .12 - uTime * vec2(.18, .3));
        float big = vnoise(p * .0011 + uTime * .006) * .6 + vnoise(p * .0004) * .4;
        col *= .95 + .10 * big;
        col += (n - .75) * .10 * fade * (1. - uData);
        vec3 V = normalize(cameraPosition - vWp);
        col = mix(col, uSky, (.10 + .75 * pow(1. - max(V.y, 0.), 4.)) * (1. - .6 * uData));
        float s = pow(max(dot(normalize(V + uSunDir + vec3(n - .75, 0., big - .5) * .25), vec3(0., 1., 0.)), 0.), 260.);
        col += vec3(1., .92, .75) * s * .55 * (1. - uNight * .7) * (1. - uData);
      } else {
        float g = (k == 2 || k == 3 || k == 4 || k == 11 || k == 12) ? .16 : .04;
        float far = 1. - smoothstep(2500., 14000., dist);
        col *= 1. + g * (1. - uData) * ((vnoise(vWp.xz * .03) - .5) * far + (vnoise(vWp.xz * .0035) - .5) * 1.1);
        if (k == 3) col *= .94 + .12 * vnoise(vWp.xz * .012);
        // Greenery brightens towards the hilltops, so high ground reads even with the sun behind it
        if (g > .1) col *= mix(vec3(1.), vec3(1.16, 1.10, .88), smoothstep(25., 150., terra(vGround).x) * (1. - uData));
        float close = uStreet * (1. - smoothstep(350., 1600., dist));
        if (close > 0.) {
          vec2 p = vec2(vGround.x, -vGround.y);
          vec3 real;
          if (k == 2 || k == 4 || k == 12 || k == 17) real = lawn(p, dist);
          else if (k == 3 || k == 11) real = lawn(p, dist) * vec3(.62, .60, .55); // leaf litter in shade
          else if (k == 7) real = mix(col, lawn(p, dist), .55);
          else if (k == 9) real = paving(p, dist, false);
          else if (k == 6) real = col * (.8 + .4 * texture2D(uGrain, p / 3.).r);
          else real = paving(p, dist, true) * .92;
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
    fragPars: `varying vec3 vR; flat varying float vCls; uniform vec3 uRoadCol[8]; uniform float uTime, uNight, uTraffic, uData; ${kind === 'case' ? '' : 'varying float vD;'} vec3 gGlow; ${PAVED} ${deck ? SURFACE : ''}`,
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
      gGlow += vec3(1., .62, .28) * uNight * ${deck ? '(1. - .85 * uStreet) *' : ''} (vCls < 1.5 ? .34 : vCls < 3.5 ? .20 : vCls < 5.5 ? .09 : .02);
      diffuseColor.rgb = col;`,
    fragEnd: `outgoingLight += gGlow;`,
  });
  return deck ? m : withRibbon(m, kind === 'case' ? 1.1 : 0, kind === 'case' ? 1.35 : 1.0);
}

/** Per-material ribbon settings that sit beside the shared uniforms. */
function withRibbon<T extends THREE.Material>(m: T, grow: number, minPx: number): T {
  const inner = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { inner.call(m, s, r); s.uniforms.uGrow = { value: grow }; s.uniforms.uMinPx = { value: minPx }; };
  return m;
}

export function shoreMaterial(kind: number, width: number) {
  const m = new THREE.MeshLambertMaterial({ depthWrite: false, side: THREE.DoubleSide });
  patch(m, `shore-${kind}`, { flat: true, vertPars: RIBBON_PARS + 'varying float vEdge;', vert: RIBBON_VERT + 'transformed.y = 0.; vEdge = max(abs(position.x) / 32700., abs(position.z) / 24000.);', fragPars: 'varying float vEdge; uniform vec3 uAreaCol[18], uSky;', frag: `diffuseColor.rgb = mix(mix(uAreaCol[${kind}], uAreaCol[14], smoothstep(.72, .97, vEdge)), uSky, .12);` });
  return withRibbon(m, width, 0);
}

export function lineMaterial(colours: THREE.Vector3[], opts: { minPx: number; opacity?: number; grow?: number; depthTest?: boolean; key: string }) {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, depthTest: opts.depthTest ?? true, opacity: opts.opacity ?? 1, toneMapped: false });
  const vert = RIBBON_VERT.replace(/float wantPx[^;]*;/, 'float wantPx = uMinPx;');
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

const TREE_PARS = `attribute vec2 aPos; uniform float uTime, uBare; uniform vec3 uSunDir, uEye; varying float vT, vShade; float th(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`;
const TREE_VERT = /* glsl */ `
  float r1 = th(aPos), r2 = th(aPos.yx + 1.7);
  vT = r2;
  float sz = 2.6 + 3.1 * r1 * r1 + 1.2 * r2;
  float ca = cos(r1 * 6.28), sa = sin(r1 * 6.28);
  transformed.xz = mat2(ca, sa, -sa, ca) * transformed.xz;
  transformed *= vec3(sz, sz * (.85 + .4 * r2), sz);
  transformed.y += sz * .95;
  transformed.x += sin(uTime * 1.1 + aPos.x * .05) * .05 * transformed.y;
  transformed.xz += aPos;
  vec3 land = terra((modelMatrix * vec4(aPos.x, 0., aPos.y, 1.)).xz);
  transformed.y += land.x * uLift;
  if (uBare > 0. && distance((modelMatrix * vec4(aPos.x, land.x * uLift, aPos.y, 1.)).xyz, uEye) < uBare) transformed = vec3(0., -1e5, 0.);
  land.yz *= uLift * RELIEF;
  vShade = clamp(dot(normalize(vec3(-land.y, 1., -land.z)), uSunDir) / max(uSunDir.y, .2), .35, 1.35);`;
export const treeMaterial = () => patch(new THREE.MeshLambertMaterial({ flatShading: true }), 'tree', {
  vertPars: TREE_PARS, vert: TREE_VERT,
  fragPars: 'varying float vT, vShade; uniform vec3 uAreaCol[18]; uniform float uData;',
  frag: `diffuseColor.rgb = mix(mix(uAreaCol[3] * .84, uAreaCol[2] * .93, vT), vec3(.93, .70, .72), step(.985, vT) * .8 * (1. - uData)) * mix(1., vShade, .75);`,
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
export const lifted = <T extends THREE.Material>(m: T) => patch(m, `lifted-${m.type}`, { vert: 'transformed.y *= uLift;' });
