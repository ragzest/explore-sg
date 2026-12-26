import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CLOSER, NEARER, patch } from './materials';
import type { RoadsideData, Spots } from './roadside';
import { SIGNAL } from './signals';
import { CELL_ASPECT, cellBox, cellOf, iconAtlas, textAtlas } from './sign-atlas';
import type { Chunk, Mesh } from './geometry';

/** Instances stand at a height above the sea, which is stretched with the land when drawn. */
const STAND = /* glsl */ `transformed.y += instanceMatrix[3].y * (uLift - 1.) / instanceMatrix[1].y;`;
const beyond = (m: number) => `if (distance(instanceMatrix[3].xz + modelMatrix[3].xz, cameraPosition.xz) > ${m}.) gl_Position = vec4(0., 0., 2., 1.);`;

/** A part with one colour, and how brightly it shines after dark. */
function part(g: THREE.BufferGeometry, colour: string, glow = 0) {
  const n = g.getAttribute('position').count, c = new THREE.Color(colour), col = new Float32Array(n * 3), gl = new Float32Array(n).fill(glow);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aGlow', new THREE.BufferAttribute(gl, 1)); g.deleteAttribute('uv');
  return g;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** A steel post with an arm over the road, about 10 m on main roads and 6.5 m elsewhere. */
function lampModel(high: number, reach: number, twin: boolean) {
  const steel = '#9aa0a3', parts = [part(new THREE.CylinderGeometry(0.055, 0.1, high, 7, 1, true).translate(0, high / 2, 0), steel), part(new THREE.CylinderGeometry(0.13, 0.14, 0.9, 7, 1, true).translate(0, 0.45, 0), steel)];
  for (const s of twin ? [1, -1] : [1]) {
    parts.push(part(new THREE.CylinderGeometry(0.035, 0.05, reach, 5, 1, true).rotateX(Math.PI / 2 - 0.12).translate(0, high + reach * 0.06, 0).translate(0, 0, reach / 2).rotateY(s > 0 ? 0 : Math.PI), steel));
    parts.push(part(box(0.26, 0.09, 0.62, 0, high + reach * 0.12, reach + 0.2).rotateY(s > 0 ? 0 : Math.PI), '#c9cdce'), part(box(0.2, 0.02, 0.5, 0, high + reach * 0.12 - 0.055, reach + 0.2).rotateY(s > 0 ? 0 : Math.PI), '#fff6e2', 3));
  }
  return mergeGeometries(parts);
}

/** Black boxes with round lenses. aLens says which light a vertex belongs to: 1 red, 2 amber, 3 green. */
function headModel(kind: number) {
  const lens: number[] = [], parts: THREE.BufferGeometry[] = [], add = (g: THREE.BufferGeometry, l: number) => { parts.push(g); for (let i = 0; i < g.getAttribute('position').count; i++) lens.push(l); };
  const disc = (y: number, r: number, l: number) => add(part(new THREE.CircleGeometry(r, 14).translate(0, y, 0.13), '#222'), l);
  const hood = (y: number, r: number) => add(part(new THREE.CylinderGeometry(r * 1.12, r * 1.12, 0.16, 10, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, y, 0.2), '#15171a'), 0);
  if (kind === 4) {
    add(part(new THREE.SphereGeometry(0.17, 10, 7).translate(0, 0.2, 0), '#e8a21c'), 2);
    for (let i = 0; i < 9; i++) add(part(new THREE.CylinderGeometry(0.05, 0.05, 0.33, 7, 1, true).translate(0, 0.165 - 2.9 + i * 0.33, 0), i % 2 ? '#e3b21a' : '#17191c'), 0);
  } else if (kind === 1 || kind === 3) {
    add(part(box(0.32, kind === 1 ? 0.62 : 0.34, 0.2, 0, kind === 1 ? 0.31 : 0.17, 0.02), '#17191c'), 0);
    if (kind === 1) { disc(0.46, 0.11, 1); disc(0.16, 0.11, 3); } else disc(0.17, 0.12, 3);
  } else {
    add(part(box(0.62, 1.16, 0.03, 0, 0.5, -0.03), '#e9e9e4'), 0); add(part(box(0.62, 1.16, 0.01, 0, 0.5, -0.055), '#2b2e31'), 0); add(part(box(0.56, 1.1, 0.04, 0, 0.5, -0.02), '#15171a'), 0); add(part(box(0.34, 0.98, 0.2, 0, 0.5, 0.02), '#17191c'), 0);
    [0.82, 0.5, 0.18].forEach((y, i) => { disc(y, 0.125, i + 1); hood(y, 0.125); });
  }
  const g = mergeGeometries(parts);
  g.setAttribute('aLens', new THREE.Float32BufferAttribute(lens, 1));
  return g;
}

const steel = () => patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'roadside-steel', {
  vertPars: 'attribute float aGlow; varying float vGlow;', vert: `${STAND} vGlow = aGlow;`, vertEnd: beyond(1100),
  fragPars: 'varying float vGlow; uniform float uNight;', fragEnd: 'outgoingLight += vec3(1., .86, .62) * vGlow * uNight;',
});
const lights = () => patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'roadside-lights', {
  vertPars: `attribute float aLens; attribute vec3 aSignal; uniform float uTime; varying vec4 vLit; ${SIGNAL}`,
  vert: /* glsl */ `${STAND}
    float now = signalAt(uTime, aSignal.z, aSignal.y); vLit = vec4(0.);
    if (aSignal.x > 3.5) vLit = vec4(1., .55, .05, aLens * step(.5, fract(uTime * .8)) * .35);
    else if (aSignal.x > .5 && aSignal.x < 1.5) {
      // Walkers stop for the last seconds of green
      bool go = now < .5 && signalAt(uTime + 6., aSignal.z, aSignal.y) < .5;
      if (aLens > 2.5) vLit = vec4(.1, 1., .45, now < .5 ? (go ? 1. : step(.5, fract(uTime * 1.5))) : 0.); else if (aLens > .5) vLit = vec4(1., .12, .06, now < .5 ? 0. : 1.);
    }
    else if (aLens > .5) vLit = abs(3. - aLens - now) < .5 ? vec4(aLens < 1.5 ? vec3(1., .1, .05) : aLens < 2.5 ? vec3(1., .6, .05) : vec3(.1, 1., .5), 1.) : vec4(0.);`,
  vertEnd: beyond(700), fragPars: 'varying vec4 vLit;', fragEnd: 'outgoingLight += vLit.rgb * vLit.a * 1.6;',
});
const signs = (map: THREE.Texture | null, key: string, green: boolean) => patch(new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: green ? 0 : 0.5 }), key, {
  vertPars: `attribute vec4 aCell; ${green ? 'varying vec4 vPlate;' : ''}`,
  vert: green
    // The cell is as high as the plate and wider than most of them, so that letters keep their shape
    ? `${STAND} vec2 size = vec2(length(instanceMatrix[0]), length(instanceMatrix[1])); vPlate = vec4((uv - .5) * size, size / 2.); vMapUv = aCell.xy + vec2(.5 + (uv.x - .5) * size.x / size.y / ${CELL_ASPECT.toFixed(4)}, uv.y) * aCell.zw;`
    : `${STAND} vMapUv = aCell.xy + uv * aCell.zw;`,
  vertEnd: beyond(450), fragPars: `uniform float uNight; ${green ? 'varying vec4 vPlate;' : ''}`,
  frag: green ? /* glsl */ `
    vec2 q = abs(vPlate.xy) - vPlate.zw + .11;
    float edge = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .11, px = fwidth(vPlate.y);
    if (edge > 0.) discard;
    float white = max(texture2D(map, vMapUv).a, (1. - smoothstep(.006, .006 + px, abs(edge + .02))) * (1. - smoothstep(.008, .03, px)));
    diffuseColor = vec4(mix(vec3(.008, .17, .085), vec3(.85), white), 1.);` : `if (!gl_FrontFacing) diffuseColor.rgb = vec3(.33, .345, .36);`,
  fragEnd: 'outgoingLight += diffuseColor.rgb * uNight * .35;', // reflective film in the light of lamps
});
/** Flat things on the road, painted straight after its markings. */
const flat = (deck: boolean) => {
  const m = new THREE.MeshLambertMaterial({ map: new THREE.Texture(), depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  return patch(m, `roadside-words-${deck}`, {
    vertPars: 'attribute vec4 aCell; varying float vGone;', vert: `${STAND} vMapUv = aCell.xy + uv * aCell.zw; vGone = distance(instanceMatrix[3].xz + modelMatrix[3].xz, cameraPosition.xz);`, vertEnd: (deck ? CLOSER.replace('(.15 + .0012 * L)', '(.3 + .0024 * L)') : NEARER) + beyond(400),
    fragPars: 'uniform sampler2D uWear; varying float vGone;', frag: `diffuseColor = vec4(vec3(.8, .8, .77), texture2D(map, vMapUv).a * (1. - smoothstep(250., 400., vGone)) * .9);`,
  });
};
/** Lamplight brightens what is already there, so the texture of the road stays visible. */
const pool = (deck: boolean) => patch(new THREE.MeshBasicMaterial({ depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide, toneMapped: false }), `roadside-pool-${deck}`, {
  vertPars: 'varying vec2 vP; varying float vGone; uniform float uNight;', vert: `${STAND} vP = uv * 2. - 1.; vGone = distance(instanceMatrix[3].xz + modelMatrix[3].xz, cameraPosition.xz);`,
  vertEnd: `if (uNight < .02) gl_Position = vec4(0., 0., 2., 1.); else ${deck ? CLOSER.replace('(.15 + .0012 * L)', '(.3 + .0024 * L)') : NEARER} ${beyond(1500)}`,
  fragPars: 'varying vec2 vP; varying float vGone; uniform float uNight;',
  frag: `float r = length(vP); if (r > 1.) discard; float f = 1. - r * r; diffuseColor.rgb = vec3(1., .8, .5) * f * f * uNight * (1. - smoothstep(1000., 1500., vGone));`,
});

const mats = () => ({ steel: steel(), lights: lights(), icons: signs(iconAtlas(), 'roadside-icons', false), plates: signs(new THREE.Texture(), 'roadside-plates', true), words: flat(false), deckWords: flat(true), pool: pool(false), deckPool: pool(true) });
const shapes = () => ({
  lamps: [lampModel(6.5, 1, false), lampModel(10, 2, false), lampModel(10, 2, true)],
  heads: [0, 1, 2, 3, 4].map(headModel),
  post: part(new THREE.CylinderGeometry(1, 1, 1, 6, 1).translate(0, 0.5, 0), '#a7abac'),
  arm: part(new THREE.CylinderGeometry(0.06, 0.06, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), '#8d9396'),
  sheet: new THREE.PlaneGeometry(1, 1), lie: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI),
});

/** Turns the lists from the worker into instanced meshes for one tile. */
export class RoadsideKit {
  private mat = mats();
  private shape = shapes();
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0); private p = new THREE.Vector3(); private s = new THREE.Vector3();

  build(d: Omit<RoadsideData, 'rails'> & { rails: { mesh: Mesh; parts: Chunk[] } }, group: THREE.Group, lay: (m: { mesh: Mesh; parts: Chunk[] }, material: THREE.Material, order: number, far: number) => void, size: number) {
    const { mat, shape } = this, none: (i: number) => [number, number, number] = () => [1, 1, 1];
    const put = (g: THREE.BufferGeometry, m: THREE.Material, spots: Spots, order: number, scale = none, shadow = false, pick?: (i: number) => boolean, extra?: [string, number, (i: number) => ArrayLike<number>]) => {
      const list: number[] = [];
      for (let i = 0; i < spots.n; i++) if (!pick || pick(i)) list.push(i);
      if (!list.length) return;
      let geo = g;
      if (extra) {
        // Same vertices, with a list of its own for each instance
        geo = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(g.attributes)) geo.setAttribute(k, a);
        geo.setIndex(g.index);
        const v = new Float32Array(list.length * extra[1]);
        list.forEach((i, k) => v.set(extra[2](i), k * extra[1]));
        geo.setAttribute(extra[0], new THREE.InstancedBufferAttribute(v, extra[1]));
      }
      const o = new THREE.InstancedMesh(geo, m, list.length);
      list.forEach((i, k) => {
        const [x, y, z, t] = spots.at.subarray(i * 4, i * 4 + 4);
        o.setMatrixAt(k, this.m4.compose(this.p.set(x, y, z), this.q.setFromAxisAngle(this.up, Math.PI - t), this.s.set(...scale(i))));
      });
      o.renderOrder = order; o.castShadow = shadow; o.receiveShadow = false;
      o.userData.far = (m === mat.steel ? 1000 : m === mat.lights ? 600 : m === mat.icons ? 450 : m === mat.pool || m === mat.deckPool ? 1500 : 400);
      o.userData.dark = m === mat.pool || m === mat.deckPool;
      o.boundingSphere = new THREE.Sphere(new THREE.Vector3(), size * 0.75);
      group.add(o);
    };
    d.lamps.forEach((l, i) => put(shape.lamps[i], mat.steel, l, 0, undefined, true));
    const m = (l: Spots, i: number, k: number, w: number) => l.more[i * w + k];
    put(shape.post, mat.steel, d.posts, 0, (i) => { const r = m(d.posts, i, 0, 2); return [r, m(d.posts, i, 1, 2), r]; }, true);
    put(shape.arm, mat.steel, d.arms, 0, (i) => [1, 1, d.arms.more[i]], true);
    for (let k = 0; k < 5; k++) put(shape.heads[k], mat.lights, d.heads, 0, undefined, false, (i) => m(d.heads, i, 0, 3) === k, ['aSignal', 3, (i) => d.heads.more.subarray(i * 3, i * 3 + 3)]);
    const wh = (l: Spots) => (i: number): [number, number, number] => [m(l, i, 0, 3), m(l, i, 1, 3), 1];
    put(shape.sheet, mat.icons, d.signs, 0, wh(d.signs), false, undefined, ['aCell', 4, (i) => { const [u, v, s] = cellBox(cellOf(m(d.signs, i, 2, 3))); return [u, v, s, s]; }]);
    if (d.names.length > 1) {
      const text = textAtlas(d.names), cell = (l: Spots): [string, number, (i: number) => ArrayLike<number>] => ['aCell', 4, (i) => text.box(m(l, i, 2, 3))];
      const own = (base: THREE.MeshLambertMaterial) => { const c = base.clone(); c.onBeforeCompile = base.onBeforeCompile; c.customProgramCacheKey = base.customProgramCacheKey; c.map = text.map; (group.userData.own ??= []).push(c, text.map); return c; };
      put(shape.sheet, own(mat.plates), d.plates, 0, wh(d.plates), false, undefined, cell(d.plates));
      const lie = (l: Spots) => (i: number): [number, number, number] => [m(l, i, 0, 3), 1, m(l, i, 1, 3)];
      put(shape.lie, own(mat.words), d.words, -11.9, lie(d.words), false, undefined, cell(d.words));
      put(shape.lie, own(mat.deckWords), d.deckWords, -7.4, lie(d.deckWords), false, undefined, cell(d.deckWords));
    }
    const wide = (l: Spots) => (i: number): [number, number, number] => [l.more[i] * 2, 1, l.more[i] * 2];
    put(shape.lie, mat.pool, d.pools, -11.5, wide(d.pools)); put(shape.lie, mat.deckPool, d.deckPools, -7.3, wide(d.deckPools));
    lay(d.rails, this.rail, -1, 350);
  }
  private rail = patch(new THREE.MeshLambertMaterial({ color: '#a9aeb0', side: THREE.DoubleSide }), 'roadside-rail', { vert: 'transformed.y *= uLift;' });
}
