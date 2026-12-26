import * as THREE from 'three';
import type { Sections } from '../../data/schema';
import { patch, U } from '../../engine/materials';
import { bake, BONES, ROWS, WIDTH } from './gait';
import { LOOKS } from './looks';
import { UMBRELLA, withUmbrella } from './umbrella';
import { MODEL, wheels, type Thing } from './wheels';
import { corners, jointsOf, metres, picture, slices, smooth } from './rider';

const LEVELS = 4, TEXELS = 4;
/** Rows of the pose texture, which goes on in a second column. Some phones take no picture higher than 4096. */
const TALL = 4096;

/** Reads the pose of a person out of the baked texture. The four texels per person are written by Bodies.set(). */
const POSE = /* glsl */ `
attribute vec3 aBone, aWeight, aRgb; attribute float aPart, aNear;
uniform highp sampler2D uPose, uWho;
mat4 bone(float row, float b){
  int r = int(row + .5); ivec2 at = ivec2(int(b + .5) * 3 + r / ${TALL} * ${WIDTH}, r % ${TALL});
  vec4 x = texelFetch(uPose, at, 0), y = texelFetch(uPose, at + ivec2(1, 0), 0), z = texelFetch(uPose, at + ivec2(2, 0), 0);
  return mat4(x.x, y.x, z.x, 0., x.y, y.y, z.y, 0., x.z, y.z, z.z, 0., x.w, y.w, z.w, 1.);
}
mat4 skin(float row){ return bone(row, aBone.x) * aWeight.x + bone(row, aBone.y) * aWeight.y + bone(row, aBone.z) * aWeight.z; }
vec4 who(int k){ return texelFetch(uWho, ivec2(k, int(getIndirectIndex(gl_DrawID))), 0); }
mat4 posed(vec4 a, vec4 b){
  mat4 m = skin(a.x) * (1. - a.z) + skin(a.y) * a.z;
  return a.w > .001 ? m * (1. - a.w) + (skin(b.x) * (1. - b.z) + skin(b.y) * b.z) * a.w : m;
}
// Not everybody has an umbrella
bool folded(float some){ return aPart > ${UMBRELLA - 0.5} && mod(some, 8.) < 3.5; }`;

/** Cloth and hair close up. `vBody` is a place on the body before it is posed, in metres, so folds and prints stay where they are on the cloth. */
const CLOTH = /* glsl */ `
varying vec3 vBody; flat varying vec3 vWear; // part of the body, what is printed on the shirt, height of the chest
float lump(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  vec4 h = vec4(0., 1., 57., 58.) + dot(i, vec3(1., 57., 113.));
  vec4 a = fract(sin(h) * 4375.85), b = fract(sin(h + 113.) * 4375.85), c = mix(a, b, f.z);
  return mix(mix(c.x, c.y, f.x), mix(c.z, c.w, f.x), f.y);
}
/** Folds: they hang from the shoulders, and lie across at the waist and in the legs. */
float folds(vec3 p){
  float low = vWear.x > 1.5 ? .55 : smoothstep(.02, .3, vWear.z - p.y);
  float a = lump(vec3(p.x * 16. + p.y * 5., p.y * 5., p.z * 14.)), b = lump(vec3(p.x * 7. + 9., p.y * 26. + p.x * 12., p.z * 9.));
  a = 1. - abs(a * 2. - 1.); b = 1. - abs(b * 2. - 1.);
  return (a * a * .0085 * (1. - low * .5) + b * b * .008 * low) * (vWear.x > 1.5 ? .6 : 1.);
}
/** A line pattern that turns into its average before it would flicker. */
float bars(float x, float share){ float w = fwidth(x), f = abs(fract(x) - .5) * 2.; return mix(smoothstep(1. - share - w * 2., 1. - share + w * 2., f), share, smoothstep(.35, .8, w)); }
float spots(vec2 p, float r, float wild){
  vec2 i = floor(p), f = fract(p) - .5; float h = fract(sin(dot(i, vec2(12.99, 78.23))) * 43758.5), w = max(fwidth(p.x), fwidth(p.y));
  f += (vec2(h, fract(h * 37.)) - .5) * .5 * wild; float a = atan(f.y, f.x), d = length(f) * (1. + .17 * wild * cos(a * 5. + h * 6.));
  return mix(1. - smoothstep(r - w, r + w, d), r * r * 3.1, smoothstep(.35, .8, w));
}
vec3 cloth(vec3 c, vec3 p, float seed){
  float k = vWear.y, chest = p.y - vWear.z, lum = dot(c, vec3(.3, .59, .11));
  // Paler ink on dark cloth, darker or coloured ink on pale cloth
  vec3 ink = lum > .16 ? c * mix(vec3(.12, .2, .42), vec3(.55, .16, .14), step(.5, fract(seed * 7.))) : mix(c, vec3(.75, .72, .66), .7), hue = .5 + .45 * cos(6.283 * (seed * 3. + vec3(0., .33, .67)));
  bool arm = abs(p.x) > .19;
  float down = arm ? (abs(p.x) * .75 - p.y * .65) : p.y, across = atan(p.x, -p.z) * .16;
  if (k < .5 || (k > 6.5 && chest > .2)) return c; // a headscarf is plain
  if (k < 1.5) return mix(c, ink, bars(down / .062, .38));
  if (k < 2.5) {
    if (arm || p.z > 0.) return c;
    vec2 q = vec2(p.x, chest - .1); float w = max(fwidth(q.x), fwidth(q.y)) + 1e-4, on;
    float round = 1. - smoothstep(.062 - w, .062 + w, length(q)), line = 1. - smoothstep(.013 - w, .013 + w, abs(q.y)), band = (1. - smoothstep(.09 - w, .09 + w, abs(q.x))) * (1. - smoothstep(.028 - w, .028 + w, abs(q.y)));
    if (fract(seed * 11.) < .4) return mix(mix(c, hue * .7, round), ink, round * line);
    if (fract(seed * 11.) < .7) return mix(c, ink, band * bars(q.x / .032, .62));
    on = max(abs(q.x) * .87 + q.y * .5, -q.y); return mix(c, mix(ink, hue * .7, .5), 1. - smoothstep(.045 - w, .045 + w, on));
  }
  if (k < 3.5) return mix(c, ink, .55 * bars(down / .045, .3) + .4 * bars((arm ? p.z : across) / .045, .3));
  if (k < 4.5) { vec2 q = vec2(arm ? p.z : across, down); return mix(mix(c, mix(c, hue, .6), .85 * spots(q / .04, .3, 1.)), ink, .75 * spots(q / .031 + 7.5, .15, 1.)); }
  if (k < 5.5) return mix(c, ink, .35 * bars((arm ? p.z : across) / .016, .22));
  if (k < 6.5) return mix(c, ink, spots(vec2(arm ? p.z : across, down) / .03, .2, 0.));
  vec2 q = vec2(arm ? p.z : across, down); return mix(mix(c, ink, .45 * spots(q / .06, .38, 1.)), mix(c, hue, .5), .8 * spots(q / .06, .17, 1.));
}`;

/** Where getIndirectIndex() is known. */
const AFTER = '#include <batching_pars_vertex>';

function body(uniforms: Record<string, THREE.IUniform>) {
  const m = patch(new THREE.MeshLambertMaterial(), 'people', {
    vertPars: `// Mostly dark ones, and some that keep out more of the sun
      vec3 canopy(float k){ return k < .34 ? vec3(.012, .013, .016) : k < .52 ? vec3(.02, .035, .09) : k < .64 ? vec3(.33, .05, .07) : k < .76 ? vec3(.42, .5, .58) : k < .88 ? vec3(.55, .38, .42) : vec3(.05, .16, .13); }
      varying vec4 vTint; varying vec3 vRgb; varying vec2 vAt; varying float vSkin; varying vec4 vWell; uniform vec4 uPit; varying vec3 vBody; flat varying vec3 vWear;`,
    vert: /* glsl */ `transformed = (pose * vec4(position, 1.)).xyz;
      vec4 up = who(2), down = who(3);
      if (aPart > ${UMBRELLA - 0.5} ? mod(down.w, 8.) < 3.5 : aPart > 5.5 ? mod(down.w, 2.) < .5 : aPart > 4.5 && wB.w < .5) transformed = vec3(0., .9, 0.);
      vTint = vec4(aPart > .5 && aPart < 1.5 ? up.rgb : aPart > 1.5 && aPart < 2.5 ? down.rgb : aPart > 2.5 && aPart < 3.5 ? vec3(up.w) : aPart > ${UMBRELLA - 0.5} ? canopy(fract(up.w * 71.3)) : vec3(1.), aNear);
      vSkin = aPart > 2.5 && aPart < 3.5 ? 1. : 0.;
      vRgb = pow(aRgb, vec3(2.2)); vAt = uv;
      vBody = position; float wears = floor(down.w / 8.); vWear = vec3(floor(aPart + .5), aPart > .5 && aPart < 1.5 || wears > 6.5 ? wears : 0., fract(down.w) * 4.);`,
    // The ground cannot be cut open, so whoever is on the way down into a station is drawn over the opening in the floor
    // as if they lay in it, a little in front of it and still in the right order. pit() cuts off what is not in the opening
    vertEnd: /* glsl */ `vWell = vec4((modelMatrix * batchingMatrix * vec4(transformed, 1.)).xyz, mod(who(3).w, 4.) > 1.5 ? 1. : 0.);
      float eye = cameraPosition.y - uPit.y;
      if (vWell.w > .5 && vWell.y < uPit.y && eye > .3) gl_Position.z += projectionMatrix[3][2] * .98 * ((cameraPosition.y - vWell.y) / (eye - .15) - 1.);`,
    fragPars: /* glsl */ `${CLOTH}
      uniform sampler2D uPicture; varying vec4 vTint; varying vec3 vRgb; varying vec2 vAt; varying float vSkin; uniform vec3 uSunDir; uniform float uNight;
      varying vec4 vWell; uniform vec4 uPit, uPitSize;
      float pit(){
        float down = uPit.y - vWell.y;
        if (vWell.w < .5 || down < 0.) return 1.;
        vec3 ray = vWell.xyz - cameraPosition;
        vec2 at = cameraPosition.xz + ray.xz * ((uPit.y - cameraPosition.y) / ray.y) - uPit.xz;
        float a = dot(at, uPitSize.xy), b = dot(at, vec2(-uPitSize.y, uPitSize.x));
        if (cameraPosition.y < uPit.y || a < 0. || a > uPitSize.z || abs(b) > uPitSize.w) discard;
        return mix(1., .4, min(down / 5., 1.));
      }`,
    frag: `bool worn = vWear.x > .5 && vWear.x < 2.5; vec3 dye = vTint.rgb;
      // Not even black cloth is blacker than this
      if (worn) dye = cloth(max(dye, vec3(.055, .055, .06)), vBody, fract(vTint.r * 91.7 + vTint.b * 37.1));
      diffuseColor.rgb = (vTint.w > .5 ? texture2D(uPicture, vAt).rgb : vRgb) * dye;
      if (vWear.x > 3.5 && vWear.x < 4.5) diffuseColor.rgb *= .62 + .76 * lump(vec3(atan(vBody.x, vBody.z + .02) * 26., vBody.y * 9., 3.)); // strands
      if (worn && vTint.w > .5) diffuseColor.rgb *= .8 + 24. * folds(vBody);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3, .59, .11))), .22 * vSkin); diffuseColor.rgb *= pit();`,
    // By day light shines through skin and warms its shade. At night people stand in the light of street lamps, which comes from above, as the paving does
    fragEnd: `outgoingLight += diffuseColor.rgb * vSkin * vec3(.10, .035, .02) * (1. - uNight);
      outgoingLight += diffuseColor.rgb * vec3(1., .82, .58) * uNight * (.34 + .3 * (vec4(normal, 0.) * viewMatrix).y);`,
  });
  const own = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (s, r) => {
    own(s, r); Object.assign(s.uniforms, uniforms);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
      if (vTint.w > .5 && vWear.x > .5 && vWear.x < 2.5) {
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float h = folds(vBody), det = dot(px, r1);
        normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * .8);
      }`);
    s.vertexShader = s.vertexShader.replace(AFTER, `${AFTER}\n${POSE}`).replace('#include <beginnormal_vertex>', 'vec4 wA = who(0), wB = who(1); mat4 pose = posed(wA, wB); vec3 objectNormal = mat3(pose) * normal;');
  };
  return m;
}
/** The same bodies laid flat on the ground, away from the sun. The city's own shadow map is redrawn too seldom for people. */
function shade(uniforms: Record<string, THREE.IUniform>) {
  const m = patch(new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -8,
    // Where shadows overlap only the first one counts. Bit 4 of the stencil belongs to this part, see docs/STANDARDS.md
    stencilWrite: true, stencilRef: 4, stencilFuncMask: 4, stencilWriteMask: 4, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp }), 'people-shade', {
    vertPars: 'uniform vec3 uSunDir; varying float vFar;',
    vert: /* glsl */ `vec4 wA = who(0), wB = who(1);
      vec3 foot = batchingMatrix[3].xyz, land = terra(foot.xz), rel = mat3(batchingMatrix) * (posed(wA, wB) * vec4(position, 1.)).xyz;
      if (folded(who(3).w)) rel = vec3(0.);
      float high = max(0., rel.y);
      rel.xz -= uSunDir.xz / max(uSunDir.y, .22) * high;
      // Paler away from the feet, by place and not by height, so parts of the body that fall on the same spot agree
      vFar = length(rel.xz) / (1.8 * length(uSunDir.xz) / max(uSunDir.y, .22) + .4);
      // On the slope under the feet, as one exact plane
      rel.y = dot(land.yz, rel.xz) * uLift + .035;
      transformed = inverse(mat3(batchingMatrix)) * rel;`,
    // Exact far from the middle of the city as well, and a little in front of the ground
    vertEnd: /* glsl */ `mvPosition = viewMatrix * vec4(foot, 1.) + vec4(mat3(viewMatrix) * rel, 0.); gl_Position = projectionMatrix * mvPosition;
      gl_Position.z -= 6e-4 * gl_Position.w;`,
    fragPars: 'varying float vFar; uniform float uNight;',
    // Gone where a building already shades the ground
    fragEnd: 'diffuseColor.a = (.5 - .16 * min(vFar, 1.)) * (1. - uNight) * getShadowMask(); outgoingLight = vec3(.01, .015, .03);',
  });
  const own = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (s, r) => { own(s, r); Object.assign(s.uniforms, uniforms); s.vertexShader = s.vertexShader.replace(AFTER, `${AFTER}\n${POSE}`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);'); s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>'); };
  return m;
}
const spot = () => patch(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, color: '#05070a', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }), 'people-spot', {
  vertPars: 'varying vec2 vP;', vert: 'vP = uv * 2. - 1.;', fragPars: 'varying vec2 vP;', frag: 'diffuseColor.a = pow(max(0., 1. - dot(vP, vP)), 1.4) * .5;',
});

export interface Pose { /** Two rows of the pose texture within the person, and how far between them. */ a: number; b: number; f: number }

/** One person, ready to be put in the shared buffers. */
interface Made { made: THREE.BufferGeometry[]; low: THREE.BufferGeometry; data: Float32Array; stride: number; running: number; chest: number }
/** Lets the browser draw a frame before going on. */
const rest = () => new Promise<void>((done) => setTimeout(done, 0));

/** Everybody in one draw call, their shadows in a second and a soft spot under their feet in a third. */
export class Bodies {
  readonly root = new THREE.Group();
  /** Metres walked in a stride of two steps, by model. */
  readonly stride: number[] = []; /** And at a run. */ readonly running: number[] = [];
  private main: THREE.BatchedMesh; private flat: THREE.BatchedMesh; private spots: THREE.InstancedMesh;
  private chest: number[] = []; private ids: number[][] = []; private low: number[] = [];
  private opening = { uPit: { value: new THREE.Vector4(0, -1e4) }, uPitSize: { value: new THREE.Vector4(1, 0) } };
  private who: Float32Array; private table: THREE.DataTexture; private shown = 0;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private k = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0);

  static async load(files: Promise<Sections>[], sheet: Promise<Sections>, most: number) {
    const [map, ...casts] = await Promise.all([sheet.then(picture), ...files]);
    // One level of one person at a time with room for frames in between, so that the picture never freezes
    const all: Made[] = [];
    for (const s of casts) {
      const q = slices(s);
      for (let i = 0; i < q.length / LEVELS; i++) {
        const levels = q.slice(i * LEVELS, i * LEVELS + LEVELS), made: THREE.BufferGeometry[] = [];
        await rest();
        const joints = jointsOf(s, i), { data, stride, running } = LOOKS[all.length].suit ? bake(joints, undefined, 0.74) : bake(joints);
        for (const [level, l] of levels.entries()) { await rest(); made.push(withUmbrella(geometry(s, l, all.length, level), data, joints)); }
        all.push({ made, low: outline(made[3]), data, stride, running, chest: joints[2].y });
      }
    }
    // Prams and wheelchairs are drawn like bodies that never move a limb
    const still = new Float32Array(ROWS * WIDTH * 4);
    for (let o = 0; o < still.length; o += 12) still[o] = still[o + 5] = still[o + 10] = 1;
    for (const kind of Object.keys(MODEL) as Thing[]) { const g = wheels(kind); all.push({ made: [g], low: outline(g), data: still, stride: 1, running: 1, chest: 0 }); }
    await rest();
    return new Bodies(all, map, most);
  }
  constructor(all: Made[], map: THREE.Texture, most: number) {
    let v = 0, t = 0, v3 = 0, t3 = 0;
    for (const { made, low } of all) { for (const g of made) { v += g.getAttribute('position').count; t += g.index!.count; } v3 += low.index!.count; t3 += low.index!.count; }
    const rows = all.length * ROWS, columns = Math.ceil(rows / TALL), high = Math.min(rows, TALL), pose = new Float32Array(high * columns * WIDTH * 4);
    all.forEach((b, n) => {
      for (let i = 0; i < ROWS; i++) { const r = n * ROWS + i; pose.set(b.data.subarray(i * WIDTH * 4, (i + 1) * WIDTH * 4), ((r % TALL) * columns + Math.floor(r / TALL)) * WIDTH * 4); }
      this.stride.push(b.stride); this.running.push(b.running); this.chest.push(b.chest); });
    const data = (a: Float32Array, w: number, h: number) => { const x = new THREE.DataTexture(a, w, h, THREE.RGBAFormat, THREE.FloatType); x.needsUpdate = true; return x; };
    this.who = new Float32Array(most * TEXELS * 4); this.table = data(this.who, TEXELS, most);
    const uniforms = { uPose: { value: data(pose, WIDTH * columns, high) }, uWho: { value: this.table }, uPicture: { value: map }, ...this.opening };
    this.main = new THREE.BatchedMesh(most, v, t, body(uniforms)); this.flat = new THREE.BatchedMesh(most, v3, t3, shade(uniforms));
    for (const { made, low } of all) { this.ids.push(made.map((g) => this.main.addGeometry(g))); this.low.push(this.flat.addGeometry(low)); }
    this.spots = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), spot(), most);
    for (const m of [this.main, this.flat]) { for (let i = 0; i < most; i++) { m.addInstance(m === this.main ? this.ids[0][0] : this.low[0]); m.setVisibleAt(i, false); } m.sortObjects = false; m.frustumCulled = false; }
    // A body can reach out of the shape it was modelled in, and its shadow lies beside it
    this.flat.perObjectFrustumCulled = false;
    this.main.receiveShadow = this.flat.receiveShadow = true;
    this.spots.frustumCulled = false; this.spots.count = 0; this.spots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // After the halls of the interchanges (15), which wipe what was drawn behind their doorways, and before the rider's vehicle (20)
    this.main.renderOrder = 16;
    this.spots.renderOrder = 1; this.flat.renderOrder = 2;
    this.root.add(this.main, this.flat, this.spots);
  }

  /** Puts person `n` somewhere. `mix` goes from pose `one` (0) to `two` (1). */
  set(n: number, model: number, level: number, x: number, up: number, y: number, heading: number, tall: number, one: Pose, two: Pose, mix: number, phone: boolean, bag: boolean, well: boolean, umbrella: boolean, print: number, top: THREE.Color, bottom: THREE.Color, skin: number, air?: number) {
    const o = n * TEXELS * 4, r = model * ROWS;
    this.who.set([r + one.a, r + one.b, one.f, mix, r + two.a, r + two.b, two.f, phone ? 1 : 0, top.r, top.g, top.b, skin, bottom.r, bottom.g, bottom.b, (bag ? 1 : 0) + (well ? 2 : 0) + (umbrella ? 4 : 0) + print * 8 + this.chest[model] / 4], o);
    this.m4.compose(this.p.set(x, up, -y), this.q.setFromAxisAngle(this.up, -heading), this.k.setScalar(tall));
    if (this.main.getGeometryIdAt(n) !== this.ids[model][level]) this.main.setGeometryIdAt(n, this.ids[model][level]);
    if (this.flat.getGeometryIdAt(n) !== this.low[model]) this.flat.setGeometryIdAt(n, this.low[model]);
    this.main.setMatrixAt(n, this.m4);
    // No shadow under the ground
    if (well || air !== undefined) this.m4.setPosition(x, up - 500, -y);
    this.flat.setMatrixAt(n, this.m4);
    this.spots.setMatrixAt(n, this.m4.compose(this.p.setY(up - (air ?? 0) + 0.03), this.q, this.k.set(well ? 0 : air === undefined ? 0.85 : 0.3, 1, well ? 0 : air === undefined ? 0.85 : 0.3)));
  }
  /** The opening in the floor of a station where people go down: the middle of its upper edge, the way down, its length and half its width. */
  pit(x: number, y: number, floor: number, dx: number, dy: number, l: number, w: number) { this.opening.uPit.value.set(x, floor, -y, 0); this.opening.uPitSize.value.set(dx, -dy, l, w); }
  /** Call after placing `count` people. */
  finish(count: number, shadows: number) {
    for (let i = Math.min(count, this.shown); i < Math.max(count, this.shown); i++) this.main.setVisibleAt(i, i < count);
    for (let i = 0; i < Math.max(count, this.shown); i++) if (this.flat.getVisibleAt(i) !== i < shadows) this.flat.setVisibleAt(i, i < shadows);
    this.shown = count; this.spots.count = count; this.spots.instanceMatrix.needsUpdate = true; this.table.needsUpdate = true;
    this.main.visible = this.spots.visible = count > 0; this.flat.visible = shadows > 0 && U.uNight.value < 0.9;
  }
}

/** Only what a shadow needs of a body. */
function outline(g: THREE.BufferGeometry) {
  const o = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'aBone', 'aWeight', 'aPart']) o.setAttribute(k, g.getAttribute(k));
  o.setIndex(g.index); o.boundingBox = g.boundingBox; o.boundingSphere = g.boundingSphere;
  return o;
}
const LEG = (['L', 'R'] as const).map((s) => [BONES.indexOf(`upperLeg.${s}`), BONES.indexOf(`lowerLeg.${s}`), BONES.indexOf(`foot.${s}`)]);
/** A long robe follows the thighs, both of them a little, and hardly the knees. Otherwise it would bend like a trouser leg. */
function hang(bones: Uint8Array, weight: Uint8Array, part: Uint8Array) {
  const all = new Float32Array(BONES.length);
  for (let i = 0; i < part.length; i++) {
    if (part[i] !== 1 && part[i] !== 2) continue;
    all.fill(0);
    for (let k = 0; k < 3; k++) all[bones[i * 3 + k]] += weight[i * 3 + k];
    const own = LEG.map(([a, b, c]) => { const knee = all[b] + all[c]; all[b] = knee * KNEE; all[c] = 0; return all[a] + knee * (1 - KNEE); });
    LEG.forEach(([a], s) => { all[a] = own[s] * (1 - BOTH) + own[1 - s] * BOTH; });
    const most = [...all.keys()].sort((a, b) => all[b] - all[a]).slice(0, 3), sum = most.reduce((v, b) => v + all[b], 0), w = most.map((b) => Math.round((all[b] / sum) * 255));
    w[0] += 255 - w[0] - w[1] - w[2];
    for (let k = 0; k < 3; k++) { bones[i * 3 + k] = most[k]; weight[i * 3 + k] = w[k]; }
  }
}
const KNEE = 0.35, BOTH = 0.27;
/** One level of detail of one person. Only the first uses the picture, the others carry their colours. */
function geometry(s: Sections, l: ReturnType<typeof slices>[number], person: number, level: number) {
  const g = new THREE.BufferGeometry(), n = l.corners, a = l.corner, p = metres(s, l), index = Uint32Array.from(corners(s, l));
  const some = (k: string, w: number) => s[k].slice(a * w, (a + n) * w) as Uint8Array;
  const uv = new Float32Array(n * 2), weight = some('c_weight', 3), bones = some('c_bone', 3);
  for (let i = 0; i < n; i++) {
    weight[i * 3] = 255 - weight[i * 3 + 1] - weight[i * 3 + 2];
    uv[i * 2] = (s.c_uv[(a + i) * 2] / 16 + (person % 4) * 512) / 2048; uv[i * 2 + 1] = (s.c_uv[(a + i) * 2 + 1] / 16 + Math.floor(person / 4) * 512) / 2048;
  }
  if (LOOKS[person].suit) hang(bones, weight, some('c_part', 1));
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(smooth(p, index), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aBone', new THREE.BufferAttribute(Float32Array.from(bones), 3)); g.setAttribute('aWeight', new THREE.BufferAttribute(weight, 3, true)); g.setAttribute('aRgb', new THREE.BufferAttribute(some('c_rgb', 3), 3, true));
  g.setAttribute('aPart', new THREE.BufferAttribute(Float32Array.from(some('c_part', 1)), 1)); g.setAttribute('aNear', new THREE.BufferAttribute(new Float32Array(n).fill(level ? 0 : 1), 1));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  // Wide enough for a stride and a raised arm
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.8, -0.1, -0.8), new THREE.Vector3(0.8, 2, 0.8)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.3);
  return g;
}
