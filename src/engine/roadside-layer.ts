import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NEARER, patch } from './materials';
import type { RoadsideData, Spots } from './roadside';
import { lampHeads } from './halos';
import { SIGNAL } from './signals';
import { CELL_ASPECT, cellBox, cellOf, iconAtlas, textAtlas } from './sign-atlas';
import { batched } from './batch';
import { Crowd, type Look } from './crowd';
import type { Piece } from './geometry';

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

/** Height and length of the arm for each kind of lamp post. The last has two arms. */
const LAMPS = [[6.5, 1], [10, 2], [10, 2]];
/** A steel post with an arm over the road, about 10 m on main roads and 6.5 m elsewhere. */
function lampModel(high: number, reach: number, twin: boolean, fine = true) {
  const steel = '#9aa0a3', parts = [part(new THREE.CylinderGeometry(0.055, 0.1, high, fine ? 7 : 3, 1, true).translate(0, high / 2, 0), steel)];
  if (fine) parts.push(part(new THREE.CylinderGeometry(0.13, 0.14, 0.9, 7, 1, true).translate(0, 0.45, 0), steel));
  for (const s of twin ? [1, -1] : [1]) {
    parts.push(part(new THREE.CylinderGeometry(0.035, 0.05, reach, fine ? 5 : 3, 1, true).rotateX(Math.PI / 2 - 0.12).translate(0, high + reach * 0.06, 0).translate(0, 0, reach / 2).rotateY(s > 0 ? 0 : Math.PI), steel));
    parts.push(part(box(0.26, 0.09, 0.62, 0, high + reach * 0.12, reach + 0.2).rotateY(s > 0 ? 0 : Math.PI), '#c9cdce'), part(box(0.2, 0.02, 0.5, 0, high + reach * 0.12 - 0.055, reach + 0.2).rotateY(s > 0 ? 0 : Math.PI), '#fff6e2', 3));
  }
  return mergeGeometries(parts);
}

/** Black boxes with round lenses. aLens says which light a vertex belongs to: 1 red, 2 amber, 3 green. */
function headModel(kind: number, fine = true) {
  const lens: number[] = [], parts: THREE.BufferGeometry[] = [], add = (g: THREE.BufferGeometry, l: number) => { parts.push(g); for (let i = 0; i < g.getAttribute('position').count; i++) lens.push(l); };
  const disc = (y: number, r: number, l: number) => add(part(new THREE.CircleGeometry(r, fine ? 20 : 5).translate(0, y, 0.13), '#222'), l);
  const hood = (y: number, r: number) => fine && add(part(new THREE.CylinderGeometry(r * 1.2, r * 1.2, 0.11, 14, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, y, 0.175), '#15171a'), 0);
  if (kind === 4) {
    add(part(new THREE.SphereGeometry(0.17, fine ? 10 : 5, fine ? 7 : 3).translate(0, 0.2, 0), '#e8a21c'), 2);
    for (let i = 0; i < 9; i++) add(part(new THREE.CylinderGeometry(0.05, 0.05, 0.33, fine ? 7 : 3, 1, true).translate(0, 0.165 - 2.9 + i * 0.33, 0), i % 2 ? '#e3b21a' : '#17191c'), 0);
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
      if (aLens > 2.5) vLit = vec4(.1, 1., .45, now < .5 ? (go ? 1. : step(.5, fract(uTime * 1.5))) : 0.); else if (aLens > .5) vLit = vec4(1., .02, .01, now < .5 ? 0. : 1.);
    }
    else if (aLens > .5) vLit = abs(3. - aLens - now) < .5 ? vec4(aLens < 1.5 ? vec3(1., .02, .01) : aLens < 2.5 ? vec3(1., .42, .01) : vec3(.1, 1., .5), 1.) : vec4(0.);`,
  vertEnd: beyond(700), fragPars: 'varying vec4 vLit;', fragEnd: 'outgoingLight += vLit.rgb * vLit.a * 1.15;',
});
const signs = (map: THREE.Texture | null, key: string, green: boolean) => patch(new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: green ? 0 : 0.5 }), key, {
  vertPars: `attribute vec4 aCell; ${green ? 'varying vec4 vPlate;' : 'varying vec2 vFace;'}`,
  vert: green
    // The cell is as high as the plate and wider than most of them, so that letters keep their shape
    ? `${STAND} vec2 size = vec2(length(instanceMatrix[0]), length(instanceMatrix[1])); vPlate = vec4((uv - .5) * size, size / 2.); vMapUv = aCell.xy + vec2(.5 + (uv.x - .5) * size.x / size.y / ${CELL_ASPECT.toFixed(4)}, uv.y) * aCell.zw;`
    : `${STAND} vMapUv = aCell.xy + uv * aCell.zw; vFace = uv;`,
  vertEnd: beyond(450), fragPars: `uniform float uNight; ${green ? 'varying vec4 vPlate;' : 'varying vec2 vFace;'}`,
  frag: green ? /* glsl */ `
    vec2 q = abs(vPlate.xy) - vPlate.zw + .11;
    float edge = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .11, px = fwidth(vPlate.y);
    if (edge > 0.) discard;
    float white = max(texture2D(map, vMapUv).a, (1. - smoothstep(.006, .006 + px, abs(edge + .02))) * (1. - smoothstep(.008, .03, px)));
    diffuseColor = vec4(mix(vec3(.008, .17, .085), vec3(.85), white), 1.);` : /* glsl */ `
    if (!gl_FrontFacing) {
      // Bare aluminium, with the two rails that clamp it to the post
      float rail = abs(abs(vFace.y - .5) - .2), px = fwidth(vFace.y);
      diffuseColor.rgb = vec3(.36, .375, .39) * (1. + .16 * sin(vFace.x * 9. + vFace.y * 3.)) * mix(1., mix(1.35, .5, smoothstep(.03, .045, rail)), 1. - smoothstep(.05, .05 + px, rail));
    }`,
  fragEnd: 'outgoingLight += diffuseColor.rgb * uNight * .35;', // reflective film in the light of lamps
});
/** Just above the ground, or just above a flyover. A number decides, not the text of the shader, so that both share one shader. */
const LAID = NEARER.replace('(3. + .004 * L)', 'mix(3. + .004 * L, .3 + .0024 * L, uDeck)');
const laid = <T extends THREE.Material>(m: T, deck: boolean) => {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.uniforms.uDeck = { value: deck ? 1 : 0 }; };
  return m;
};
/** Flat things on the road, painted straight after its markings. */
const flat = (deck: boolean) => {
  const m = new THREE.MeshLambertMaterial({ map: new THREE.Texture(), depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  return laid(patch(m, 'roadside-words', {
    vertPars: 'uniform float uDeck; attribute vec4 aCell; varying float vGone;', vert: `${STAND} vMapUv = aCell.xy + uv * aCell.zw; vGone = distance(instanceMatrix[3].xz + modelMatrix[3].xz, cameraPosition.xz);`, vertEnd: LAID + beyond(400),
    fragPars: 'uniform sampler2D uWear; varying float vGone;', frag: `diffuseColor = vec4(vec3(.8, .8, .77), texture2D(map, vMapUv).a * (1. - smoothstep(250., 400., vGone)) * .9);`,
  }), deck);
};
/** Lamplight brightens what is already there, so the texture of the road stays visible. At street level this is for lamps beyond the reach of lamplight.ts. */
const pool = (deck: boolean) => laid(patch(new THREE.MeshBasicMaterial({ depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide, toneMapped: false }), 'roadside-pool', {
  vertPars: 'uniform float uDeck; varying vec2 vP; varying float vGone; uniform float uNight;', vert: `${STAND} vP = uv * 2. - 1.; vGone = distance(instanceMatrix[3].xz + modelMatrix[3].xz, cameraPosition.xz);`,
  vertEnd: `if (uNight < .02) gl_Position = vec4(0., 0., 2., 1.); else ${LAID} ${beyond(1500)}`,
  fragPars: 'varying vec2 vP; varying float vGone; uniform float uNight, uStreet;',
  frag: `float r = length(vP); if (r > 1.) discard; float f = 1. - r * r; diffuseColor.rgb = vec3(1., .8, .5) * f * f * uNight * mix(1., smoothstep(190., 270., vGone), uStreet) * (1. - smoothstep(1000., 1500., vGone));`,
}), deck);

const mats = () => ({ steel: steel(), lights: lights(), icons: signs(iconAtlas(), 'roadside-icons', false), plates: signs(new THREE.Texture(), 'roadside-plates', true), words: flat(false), deckWords: flat(true), pool: pool(false), deckPool: pool(true) });
const shapes = () => ({
  lamps: LAMPS.map(([high, reach], i) => lampModel(high, reach, i === 2)), farLamps: LAMPS.map(([high, reach], i) => lampModel(high, reach, i === 2, false)),
  heads: [0, 1, 2, 3, 4].map((k) => headModel(k)), farHeads: [0, 1, 2, 3, 4].map((k) => headModel(k, false)),
  post: part(new THREE.CylinderGeometry(1, 1, 1, 6, 1).translate(0, 0.5, 0), '#a7abac'), farPost: part(new THREE.CylinderGeometry(1, 1, 1, 3, 1, true).translate(0, 0.5, 0), '#a7abac'),
  arm: part(new THREE.CylinderGeometry(0.06, 0.06, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), '#8d9396'),
  sheet: new THREE.PlaneGeometry(1, 1), lie: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI),
});

interface Extra { name: string; size: number; of(i: number): ArrayLike<number> }
type Size = (i: number) => [number, number, number];

/** Draws the lists from the worker. What looks the same in every tile is one crowd. Names have a picture for each tile, so they are instanced meshes there. */
export class RoadsideKit {
  readonly root = new THREE.Group();
  private mat = mats();
  private shape = shapes();
  private crowds = new Map<string, Crowd>();
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0); private p = new THREE.Vector3(); private s = new THREE.Vector3();

  /** Call when the camera moves. */
  follow(eye: THREE.Vector3, night: boolean) { for (const c of this.crowds.values()) c.follow(eye, night); }

  private stand(spots: Spots, i: number, scale: Size, dx = 0, dz = 0) {
    const [x, y, z, t] = spots.at.subarray(i * 4, i * 4 + 4);
    return this.m4.compose(this.p.set(x + dx, y, z + dz), this.q.setFromAxisAngle(this.up, Math.PI - t), this.s.set(...scale(i)));
  }

  /** East, ground, south and height of each lit head in a tile. */
  private lit(d: Pick<RoadsideData, 'lamps'>, at: THREE.Vector3) {
    const list: number[] = [];
    d.lamps.forEach((l, kind) => {
      const [high, reach] = LAMPS[kind], out = reach + 0.2;
      for (let i = 0; i < l.n; i++) for (const side of kind === 2 ? [out, -out] : [out]) {
        const [x, y, z, t] = l.at.subarray(i * 4, i * 4 + 4);
        list.push(at.x + x + Math.sin(t) * side, y, at.z + z - Math.cos(t) * side, high + reach * 0.12 - 0.05);
      }
    });
    return Float32Array.from(list);
  }

  /** Adds what stands in one tile, whose centre is `at` in the scene. What this makes only for the tile goes into `group`. The result takes the rest away again. */
  build(d: Omit<RoadsideData, 'rails'> & { rails: Piece[] }, group: THREE.Group, at: THREE.Vector3, lay: (m: Piece[], material: THREE.Material, order: number, far: number) => void) {
    const { mat, shape } = this, plain: Size = () => [1, 1, 1], gone: (() => void)[] = [], m = (l: Spots, i: number, k: number, w: number) => l.more[i * w + k];
    const all = (spots: Spots, pick?: (i: number) => boolean) => { const list: number[] = []; for (let i = 0; i < spots.n; i++) if (!pick || pick(i)) list.push(i); return list; };
    const many = (look: Omit<Look, 'more'>, spots: Spots, scale = plain, pick?: (i: number) => boolean, extra?: Extra) => {
      const list = all(spots, pick), key = look.near.uuid + look.material.uuid;
      if (!list.length) return;
      let c = this.crowds.get(key);
      if (!c) { this.crowds.set(key, (c = new Crowd({ ...look, more: extra && [extra.name, extra.size] }))); this.root.add(c.root); }
      const matrices = new Float32Array(list.length * 16), more = extra && new Float32Array(list.length * extra.size);
      list.forEach((i, k) => { this.stand(spots, i, scale, at.x, at.z).toArray(matrices, k * 16); more?.set(extra!.of(i), k * extra!.size); });
      gone.push(c.add({ matrices, more }));
    };
    const steel = { material: mat.steel, reach: 1000, shadow: true, apart: 160 };
    d.lamps.forEach((l, i) => many({ ...steel, near: shape.lamps[i], far: shape.farLamps[i] }, l));
    gone.push(lampHeads(this.lit(d, at)));
    many({ ...steel, near: shape.post, far: shape.farPost }, d.posts, (i) => { const r = m(d.posts, i, 0, 2); return [r, m(d.posts, i, 1, 2), r]; });
    many({ ...steel, near: shape.arm }, d.arms, (i) => [1, 1, d.arms.more[i]]);
    for (let k = 0; k < 5; k++) many({ material: mat.lights, reach: 600, near: shape.heads[k], far: shape.farHeads[k], apart: 120 }, d.heads, plain, (i) => m(d.heads, i, 0, 3) === k, { name: 'aSignal', size: 3, of: (i) => d.heads.more.subarray(i * 3, i * 3 + 3) });
    const wh = (l: Spots): Size => (i) => [m(l, i, 0, 3), m(l, i, 1, 3), 1];
    many({ material: mat.icons, reach: 450, near: shape.sheet }, d.signs, wh(d.signs), undefined, { name: 'aCell', size: 4, of: (i) => { const [u, v, s] = cellBox(cellOf(m(d.signs, i, 2, 3))); return [u, v, s, s]; } });
    const wide = (l: Spots): Size => (i) => [l.more[i] * 2, 1, l.more[i] * 2];
    many({ material: mat.pool, reach: 1500, near: shape.lie, order: -11.5, night: true }, d.pools, wide(d.pools));
    many({ material: mat.deckPool, reach: 1500, near: shape.lie, order: -7.3, night: true }, d.deckPools, wide(d.deckPools));

    if (d.names.length > 1) {
      const text = textAtlas(d.names);
      const put = (model: THREE.BufferGeometry, base: THREE.MeshLambertMaterial, spots: Spots, order: number, scale: Size) => {
        const own = base.clone();
        own.onBeforeCompile = base.onBeforeCompile; own.customProgramCacheKey = base.customProgramCacheKey; own.map = text.map; (group.userData.own ??= []).push(own);
        if (!spots.n) return;
        // The same corners, with a list of its own for each copy
        const g = new THREE.BufferGeometry(), cells = new Float32Array(spots.n * 4), o = new THREE.InstancedMesh(g, own, spots.n);
        for (const [k, a] of Object.entries(model.attributes)) g.setAttribute(k, a);
        g.setIndex(model.index); g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 4));
        for (let i = 0; i < spots.n; i++) { o.setMatrixAt(i, this.stand(spots, i, scale)); cells.set(text.box(m(spots, i, 2, 3)), i * 4); }
        o.renderOrder = order; o.userData.far = 400; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1200);
        group.add(o);
      };
      const lie = (l: Spots): Size => (i) => [m(l, i, 0, 3), 1, m(l, i, 1, 3)];
      put(shape.sheet, mat.plates, d.plates, 0, wh(d.plates));
      put(shape.lie, mat.words, d.words, -11.9, lie(d.words)); put(shape.lie, mat.deckWords, d.deckWords, -7.4, lie(d.deckWords));
      group.userData.own.push(text.map);
    }
    lay(d.rails, this.rail, -1, 350);
    return () => { for (const g of gone) g(); };
  }
  private rail = batched(patch(new THREE.MeshLambertMaterial({ color: '#a9aeb0', side: THREE.DoubleSide }), 'roadside-rail', { vert: 'transformed.y *= uLift;' }));
}
