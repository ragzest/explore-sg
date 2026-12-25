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
};

const TERRA = /* glsl */ `
uniform highp sampler2D uTerrain; uniform vec4 uTerrainBox; uniform float uLift;
#define RELIEF 1.9 // slopes are lit as if steeper, as on a printed relief map
vec3 terra(vec2 xz){ return texture2D(uTerrain, (vec2(xz.x - uTerrainBox.x, xz.y + uTerrainBox.y) / uTerrainBox.z + .5) / vec2(textureSize(uTerrain, 0))).xyz; }
`;
/** Ground layers share one surface and are painted in order, so each is tested a few metres nearer than it is. */
const NEARER = /* glsl */ `{
  float L = length(mvPosition.xyz); vec4 q = projectionMatrix * vec4(mvPosition.xyz * (1. - min(.5, (3. + .004 * L) / L)), 1.);
  gl_Position.z = q.z / q.w * gl_Position.w; }`;

/** The same for flyovers, whose surface sits exactly on its own deck: just enough to win against that. */
const CLOSER = NEARER.replace('(3. + .004 * L)', '(.15 + .0012 * L)');

const HASH = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
// Anti-aliased 0/1 band between a and b
float band(float x, float a, float b, float w){ return smoothstep(a-w, a+w, x) * (1. - smoothstep(b-w, b+w, x)); }
`;

type Patch = { flat?: boolean; vertPars?: string; vert?: string; vertEnd?: string; fragPars?: string; frag?: string; fragEnd?: string };
function patch<T extends THREE.Material>(m: T, key: string, p: Patch): T {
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

const CULL = `if (uShow[int(aInfo.x + .5)] < .5) gl_Position = vec4(0., 0., 2., 1.);`;

export function buildingMaterial() {
  return patch(new THREE.MeshLambertMaterial(), 'building', {
    vertPars: /* glsl */ `
      attribute vec4 aInfo, aWall;
      uniform float uShow[14]; uniform vec3 uCat[14]; uniform float uData, uDataKind; uniform vec3 uRamp[5], uTypeCol[14], uSourceCol[6];
      varying vec3 vBase; varying vec4 vW; varying vec3 vWorldN; varying vec3 vWp; flat varying float vCat;
      vec3 ramp(float t){ t = clamp(t, 0., 1.) * 4.; int i = int(min(floor(t), 3.)); return mix(uRamp[i], uRamp[i+1], t - float(i)); }`,
    vert: /* glsl */ `
      int cat = int(aInfo.x + .5);
      vec3 c = uCat[cat] * (.93 + .12 * aWall.z);
      if (uData > .001) {
        vec3 none = vec3(.80, .82, .83), d = none;
        if (uDataKind < .5) { if (aInfo.y > 0.) d = ramp((aInfo.y - 60.) / 60.); }
        else if (uDataKind < 1.5) d = ramp((aInfo.z - 1.) / 44.);
        else if (uDataKind < 2.5) d = uTypeCol[cat];
        else d = uSourceCol[int(aInfo.w + .5)];
        c = mix(c, d, uData);
      }
      vBase = c; vCat = aInfo.x; vW = vec4(aWall.x, position.y - aWall.w, aWall.y, aWall.z);
      vWorldN = normal; vWp = (modelMatrix * vec4(transformed, 1.)).xyz;`,
    vertEnd: CULL,
    fragPars: /* glsl */ `
      uniform float uNight, uData, uGlass; uniform vec3 uSky, uAccent[8], uSunDir;
      varying vec3 vBase; varying vec4 vW; varying vec3 vWorldN; varying vec3 vWp; flat varying float vCat;
      vec3 gGlow;`,
    frag: /* glsl */ `
      vec3 col = vBase; gGlow = vec3(0.);
      int cat = int(vCat + .5);
      float u = vW.x, y = vW.y, top = vW.z, tint = vW.w;
      vec3 accent = uAccent[int(tint * 7.99)];
      float ink = 1. - .8 * uData;
      if (abs(vWorldN.y) < .015) {
        float fh = cat == 1 ? 2.8 : cat == 5 ? 3. : cat == 8 ? 4.5 : 3.4;
        float ww = cat == 1 ? 3.1 : cat == 6 || cat == 13 ? 1.9 : cat == 8 ? 6. : cat == 2 ? 7.5 : 2.7;
        float gy = cat == 1 ? y - 3.6 : y;
        float fu = fwidth(u) / ww, fv = fwidth(y) / fh;
        float near = 1. - smoothstep(.22, .75, max(fu, fv));
        vec2 cell = vec2(floor(u / ww), floor(gy / fh)), f = vec2(fract(u / ww), fract(gy / fh));
        float inside = step(0., gy) * step(gy, top - 1.4);
        float win = 0.; vec3 pane = mix(vec3(.30, .37, .42), uSky * .75, .35);
        vec3 wall = col;
        if (cat == 1) {
          // Corridor slabs, recessed windows and a painted pilaster every fifth bay
          float slab = band(f.y, -.1, .3, fv);
          win = band(f.y, .36, .84, fv) * band(f.x, .16, .84, fu);
          float bay = step(4., mod(cell.x + floor(tint * 5.), 5.));
          wall = mix(wall * .95, wall * 1.05, slab);
          wall = mix(wall, accent, bay * .8 * ink * mix(.35, 1., near));
          win *= 1. - bay;
          pane = mix(pane, wall, .42);
          float deck = band(fract(u / 4.2), .22, 1.1, fwidth(u) / 4.2);
          if (y < 3.6) { wall = mix(wall, vec3(.33, .33, .35), deck * .72 * ink * step(0., y)); win = 0.; }
          wall = mix(wall, accent, step(top - 1.3, y) * .55 * ink);
        } else if (cat == 6 || cat == 13) {
          win = band(f.y, .1, .92, fv) * band(f.x, .05, .95, fu);
          pane = mix(vBase * .55, uSky, .30 + .35 * smoothstep(0., 160., y));
        } else if (cat == 2) {
          win = band(f.y, .34, .92, fv) * band(f.x, .05, .95, fu); pane = vec3(.27, .28, .3);
        } else if (cat == 4) {
          win = band(f.y, .2, .88, fv) * band(f.x, .1, .78, fu);
          wall = mix(wall, wall * .86, step(.5, fract(cell.x * .25)) * near);
        } else if (cat == 8) {
          win = band(f.y, .55, .8, fv) * band(f.x, .08, .92, fu) * .8;
          wall *= .97 + .03 * sin(u * 5.) * near;
        } else if (cat != 12) {
          win = band(f.y, .28, .78, fv) * band(f.x, .2, .8, fu);
        }
        win *= inside * near * ink;
        float cover = cat == 1 ? .16 : cat == 6 || cat == 13 ? .62 : cat == 12 ? 0. : .30;
        vec3 flatCol = mix(wall, pane, cover * .55 * ink * inside);
        col = mix(flatCol, mix(wall, pane, win * .82), near);
        // Soft darkening where walls meet the ground, in place of ambient occlusion
        col *= mix(.8, 1., smoothstep(0., 13., y));
        float lit = step(.56, h21(cell + floor(tint * 997.)));
        vec3 lamp = mix(vec3(1., .72, .38), vec3(.85, .92, 1.), step(.78, h21(cell.yx + 3.)) * .7);
        gGlow = lamp * uNight * mix(cover * .15 * inside, win * lit * 1.25, near);
        if (cat == 6 || cat == 13 || cat == 4) {
          vec3 V = normalize(cameraPosition - vWp);
          float fres = pow(1. - abs(dot(V, vWorldN)), 3.);
          float glint = pow(max(dot(reflect(-V, vWorldN), uSunDir), 0.), 60.);
          col = mix(col, uSky, (.18 + .4 * uGlass) * fres * ink);
          gGlow += vec3(1., .9, .7) * glint * .5 * (1. - uNight) * ink;
        }
      } else if (vWorldN.y < .999 || cat == 5) {
        if (cat == 5) col = mix(col, mix(vec3(.80, .42, .30), vec3(.62, .36, .30), tint), .8 * ink);
      } else {
        col *= .97 + .05 * tint;
        if (cat == 8) col = mix(col, vec3(.62, .72, .76), .35 * ink * step(.55, tint));
      }
      // Painted walls lose their warmth after dark, so lit windows stand out
      diffuseColor.rgb = mix(col, col * vec3(.50, .56, .74), uNight);`,
    fragEnd: `outgoingLight += gGlow;`,
  });
}

/** Keeps hidden building types out of the shadow map. */
export const buildingDepth = () => patch(new THREE.MeshDepthMaterial(), 'buildingDepth', { vertPars: 'attribute vec4 aInfo; uniform float uShow[14];', vertEnd: CULL });

export function groundMaterial() {
  const m = new THREE.MeshLambertMaterial({ depthWrite: false });
  return patch(m, 'ground', {
    flat: true,
    vertPars: `attribute float aKind; flat varying float vKind; varying vec3 vWp;`,
    vertEnd: NEARER,
    vert: `transformed.y *= uLift; vKind = aKind; vWp = (modelMatrix * vec4(transformed, 1.)).xyz;`,
    fragPars: `flat varying float vKind; varying vec3 vWp; uniform vec3 uAreaCol[18], uSky, uSunDir; uniform float uAreaShow[18], uTime, uNight, uData, uGlass;`,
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
    fragPars: `varying vec3 vR; flat varying float vCls; uniform vec3 uRoadCol[8]; uniform float uTime, uNight, uTraffic, uData; ${kind === 'case' ? '' : 'varying float vD;'} vec3 gGlow;`,
    frag: kind === 'case'
      ? `gGlow = vec3(0.); diffuseColor.rgb = uRoadCol[int(vCls + .5)] * .80; if (vCls > 6.5) discard;`
      : /* glsl */ `
      gGlow = vec3(0.);
      vec3 col = uRoadCol[int(vCls + .5)];
      float w = fwidth(vR.y);
      if (vCls < 4.5) {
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
      gGlow += vec3(1., .62, .28) * uNight * (vCls < 1.5 ? .34 : vCls < 3.5 ? .20 : vCls < 5.5 ? .09 : .02);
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

const TREE_PARS = `attribute vec2 aPos; uniform float uTime; uniform vec3 uSunDir; varying float vT, vShade; float th(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`;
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
    transformed.y += terra(instanceMatrix[3].xz).x * uLift;
  #else
    transformed.y += terra(position.xz).x * uLift;
  #endif`;
export const raised = <T extends THREE.Material>(m: T) => patch(m, `raised-${m.type}`, { vert: RAISE });
/** Writes depth only. Half a metre low, so wheels never sink into it. */
export const surfaceMaterial = () => patch(new THREE.MeshBasicMaterial({ colorWrite: false }), 'surface', { vert: 'transformed.y = transformed.y * uLift - .5;' });
/** Solid shapes whose heights are measured from the sea, stretched with the land. */
export const lifted = <T extends THREE.Material>(m: T) => patch(m, `lifted-${m.type}`, { vert: 'transformed.y *= uLift;' });
