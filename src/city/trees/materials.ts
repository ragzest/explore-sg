import * as THREE from 'three';
import { patch } from '../../engine/materials';
import { SIZES } from './species';

type Kinds = typeof SIZES;
/** Every tree is lighter, darker or yellower than its neighbour, and one in sixteen has a flush of young, coppery leaves. The shader for the cards does the same sum. */
export const tint = (seed: number, c: THREE.Color) => { const t = 0.76 + 0.44 * seed, young = seed * 23.7 % 1 > 0.94 ? 1 : 0; return c.setRGB(t * (1 + 0.34 * (((seed * 7.3) % 1) - 0.36) + 0.3 * young), t, t * (0.94 - 0.2 * young)); };

/** The look of the map view: real greens at street level, lighter in the miniature, pale in the data view. */
const MOOD = /* glsl */ `
vec3 mood(vec3 c, float leaf){
  float g = dot(c, vec3(.3, .6, .1));
  c = mix(c, mix(c, vec3(g), .22), leaf);
  // The miniature is seen from afar, where strong light and dark within a crown would only flicker
  c = mix(mix(c, mix(c, c * (.11 / max(g, .02)), .6) * vec3(1.4, 1.5, 1.25) + vec3(.02, .035, .012), leaf), c, uGlass);
  return mix(c, uAreaCol[3] * .8 * (.75 + 2. * c.g), uData); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;

const RAISE = /* glsl */ `vec4 foot = instanceMatrix[3]; foot.y += terra(foot.xz).x * uLift;`;

/** Smooth edges from several samples per pixel. The picture itself must stay solid, or the web page behind it would show through. */
const SMOOTH = { alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

/** Whoever is out on the road, in scene units, and 1 while there is somebody. */
export const RIDER = { value: new THREE.Vector4() };

/** Leaves and wood of a tree drawn in full. `far` is 0 for the nearest ring and 1 for the one after it. */
export function near(sheet: THREE.Texture, far: 0 | 1, clear = [3.5, 8.5], pruned = true) {
  const ring = { value: new THREE.Vector2() };
  const m = patch(new THREE.MeshLambertMaterial({ map: sheet, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, ...SMOOTH }), `tree-near-${far}-${clear}-${pruned}`, {
    vertPars: 'attribute float aLeaf; uniform float uTime; uniform vec3 uEye; varying float vLeaf, vAway, vUp; varying vec3 vAt; varying vec2 vFoot;',
    vert: /* glsl */ `
      ${RAISE}
      float tall = length(instanceMatrix[1].xyz);
      vLeaf = aLeaf; vAway = distance(foot.xyz, uEye); vFoot = foot.xz;
      float gust = sin(uTime * .9 + foot.x * .06 + foot.z * .04) + .5 * sin(uTime * 2.3 + foot.x * .2);
      transformed.x += gust * .0011 * position.y * position.y / max(tall, .5);
      transformed += aLeaf * .035 * sin(uTime * vec3(2.1, 2.7, 1.9) + position.yzx * 2.3 + foot.x);
      transformed.y += terra(foot.xz).x * uLift / tall;
      vAt = (instanceMatrix * vec4(transformed, 1.)).xyz; vUp = vAt.y - terra(vAt.xz).x * uLift;`,
    fragPars: `varying float vLeaf, vAway, vUp; varying vec3 vAt; varying vec2 vFoot; uniform vec4 uRider; float gKeep; uniform vec2 uRing; uniform vec3 uAreaCol[18]; uniform float uGlass, uData; ${MOOD}`,
    frag: /* glsl */ `
      float grain = ign(gl_FragCoord.xy);
      ${far ? 'if (vAway < uRing.x - 12. || grain > smoothstep(uRing.x - 12., uRing.x - 2., vAway) || grain < smoothstep(uRing.y - 12., uRing.y - 2., vAway)) discard;' : 'if (grain < smoothstep(uRing.x - 12., uRing.x - 2., vAway)) discard;'}
      // The ground does not hide what lies below it
      if (vUp < -.03) discard;
      // Whatever is right in front of the camera, or between it and the rider, gives way evenly, so nothing hides the road
      float seen = distance(cameraPosition, vAt), keep = vLeaf > .5 ? smoothstep(${clear[0].toFixed(1)}, ${clear[1].toFixed(1)}, seen) : smoothstep(1.5, 4., seen);
      if (uRider.w > .5) {
        vec3 way = uRider.xyz - cameraPosition; float t = clamp(dot(vAt - cameraPosition, way) / max(dot(way, way), .01), 0., 1.);
        float off = distance(vAt, cameraPosition + way * t), past = 4. * smoothstep(.75, 1., t);
        if (vLeaf > .5) keep = min(keep, smoothstep(2.2, 3.4, off + past));
        else {
          // A trunk goes as a whole or stays as a whole, so no stump is left in the grass. Its limbs go with the leaves around them
          vec2 line = way.xz; float u = clamp(dot(vFoot - cameraPosition.xz, line) / max(dot(line, line), .01), 0., 1.);
          keep = smoothstep(.8, 1.5, distance(vFoot, cameraPosition.xz + line * u) + 4. * smoothstep(.75, 1., u));
          float limb = step(1.6, vUp) * smoothstep(.45, 1., distance(vAt.xz, vFoot));
          keep = min(keep, mix(1., min(smoothstep(2.5, 6.5, seen), smoothstep(2.2, 3.4, off + past)), limb));
        }
        // Street trees are pruned to let people pass. Farther off, the tips stay
        ${pruned ? 'if (vLeaf > .5) keep = min(keep, max(smoothstep(2.2, 3.2, vUp), smoothstep(14., 26., seen)));' : ''}
      }
      gKeep = floor(keep * STEPS + fract(grain + .37)) / STEPS;
      if (gKeep <= 0.) discard;
      if (vLeaf > .5) {
        vec2 px = vMapUv * vec2(textureSize(map, 0)); float lod = .5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px))));
        diffuseColor.a *= 1. + max(0., lod) * .22;
      } else diffuseColor.a = 1.;
      diffuseColor.rgb = mood(diffuseColor.rgb, vLeaf);`,
  });
  finish(m, { uRing: ring, uRider: RIDER }, (s, r) => {
    // Where the screen has several samples per pixel, half-faded means half the samples, which is far smoother than leaving out whole pixels
    const gl = r.getContext(), steps = Math.max(1, gl.getParameter(gl.SAMPLES) as number);
    s.fragmentShader = `#define STEPS ${steps.toFixed(1)}\n${s.fragmentShader}`.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\ndiffuseColor.a *= gKeep;');
    // Leaves are lit by the shape of the crown, whichever side of the card is seen
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  });
  m.userData.ring = ring;
  return m;
}
/** Adds to what patch() did. */
function finish(m: THREE.Material, uniforms: Record<string, THREE.IUniform>, change: (s: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => void) {
  const inner = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { inner.call(m, s, r); Object.assign(s.uniforms, uniforms); change(s, r); };
}

/** Heights of the camera above the horizon, in radians, that each tree is pictured from. */
const VIEWS = [0.06, 0.6, 1.3], CELL = 192;
export interface Bake { texture: THREE.Texture; half: number[]; run(r: THREE.WebGLRenderer): void }

/** Pictures of every shape from three heights, taken from the full models, so the cards match them. */
export function baker(kinds: Kinds, models: THREE.BufferGeometry[], sheet: THREE.Texture): Bake {
  const target = new THREE.WebGLRenderTarget(CELL * kinds.length, CELL * VIEWS.length, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
  // Radius around the middle of the tree that holds all of it
  const half = models.map((g, k) => { const p = g.getAttribute('position'); let d = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) d = Math.max(d, Math.hypot(p.getX(i), p.getY(i) - kinds[k].h / 2, p.getZ(i))); return d * 1.03; });
  return {
    texture: target.texture, half,
    run(r) {
      const m = new THREE.ShaderMaterial({
        uniforms: { map: { value: sheet } }, side: THREE.DoubleSide,
        vertexShader: 'attribute vec3 color; attribute float aLeaf; varying vec2 vUv; varying vec3 vC; varying float vL; void main(){ vUv = uv; vC = color; vL = aLeaf; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        // Square roots keep the dark greens apart in 8 bits
        fragmentShader: 'uniform sampler2D map; varying vec2 vUv; varying vec3 vC; varying float vL; void main(){ vec4 t = texture2D(map, vUv); if (vL > .5 && t.a < .4) discard; gl_FragColor = vec4(sqrt(t.rgb * vC), 1.); }',
      });
      const mesh = new THREE.Mesh(models[0], m), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400), old = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), auto = r.autoClear;
      mesh.frustumCulled = false;
      const scene = new THREE.Scene(); scene.add(mesh);
      r.setRenderTarget(target); r.autoClear = false;
      r.setClearColor(new THREE.Color(0.2, 0.27, 0.12), 0); r.clear();
      kinds.forEach((k, i) => VIEWS.forEach((e, v) => {
        mesh.geometry = models[i];
        cam.left = cam.bottom = -half[i]; cam.right = cam.top = half[i]; cam.updateProjectionMatrix();
        cam.position.set(0, k.h / 2 + Math.sin(e) * 200, Math.cos(e) * 200); cam.lookAt(0, k.h / 2, 0);
        target.viewport.set(i * CELL, v * CELL, CELL, CELL); target.scissor.copy(target.viewport); target.scissorTest = true;
        r.setRenderTarget(target); r.render(scene, cam);
      }));
      target.scissorTest = false;
      r.setRenderTarget(old); r.setClearColor(clear, alpha); r.autoClear = auto;
      m.dispose();
    },
  };
}

/** Turns a square towards `dir` and picks the picture for that height. instanceColor holds height, crown radius, shape and seed. */
const CARD = (dir: string) => /* glsl */ `
  ${RAISE}
  float shape = floor(instanceColor.z), seed = fract(instanceColor.z);
  vec4 K = uKind[int(shape)]; // model height, model radius, half size of the picture
  vec3 grow = vec3(instanceColor.y / K.y, instanceColor.x / K.x, instanceColor.y / K.y);
  vec3 D = ${dir};
  float e = clamp(asin(clamp(D.y, 0., 1.)), 0., 1.45), pick = e + (seed - .5) * .16, view = pick < .33 ? 0. : pick < .95 ? 1. : 2.;
  vec2 f = length(D.xz) > 1e-4 ? normalize(D.xz) : vec2(0., 1.);
  vec3 right = vec3(f.y, 0., -f.x), high = vec3(-sin(e) * f.x, cos(e), -sin(e) * f.y);
  float mirror = fract(seed * 17.) < .5 ? -1. : 1.;
  vPic = (vec2(shape, view) + .5 + vec2(position.x * mirror, position.y) * .497) / vec2(${SIZES.length}., ${VIEWS.length}.);
  vec3 stand = (vec3(0., K.x * .5, 0.) + (right * position.x + high * position.y) * K.z) * grow;`;
const CARD_PARS = `uniform vec4 uKind[${SIZES.length}]; uniform vec3 uEye, uSunDir; varying vec2 vPic;`;
const shapes = (b: Bake) => ({ uPic: { value: b.texture }, uKind: { value: SIZES.map((k, i) => new THREE.Vector4(k.h, k.r, b.half[i], 0)) } });

/** Trees farther away: one flat card each, turned to the camera. */
export function card(b: Bake) {
  const ring = { value: new THREE.Vector2() };
  const m = patch(new THREE.MeshLambertMaterial({ alphaTest: 0.4, ...SMOOTH, shadowSide: THREE.DoubleSide }), 'tree-card', {
    vertPars: `${CARD_PARS} varying float vAway, vSeed;`,
    vert: 'transformed = stand; transformed.y += foot.y; vAway = distance(foot.xyz, uEye); vSeed = seed;',
    fragPars: `uniform sampler2D uPic; uniform vec2 uRing; varying vec2 vPic; varying float vAway, vSeed; uniform vec3 uAreaCol[18]; uniform float uGlass, uData; ${MOOD}`,
    frag: /* glsl */ `
      if (vAway < uRing.y - 12. || ign(gl_FragCoord.xy) > smoothstep(uRing.y - 12., uRing.y - 2., vAway)) discard;
      vec4 pic = texture2D(uPic, vPic);
      vec2 px = vPic * vec2(textureSize(uPic, 0)); float lod = .5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px))));
      float t = .76 + .44 * vSeed, young = step(.94, fract(vSeed * 23.7));
      vec3 c = pic.rgb * pic.rgb * vec3(t * (1. + .34 * (fract(vSeed * 7.3) - .36) + .3 * young), t, t * (.94 - .2 * young));
      diffuseColor = vec4(mood(c, 1.), pic.a * (1. + max(0., lod) * .15));`,
  });
  finish(m, { uRing: ring, ...shapes(b) }, (s) => {
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `${CARD('normalize(cameraPosition - foot.xyz - vec3(0., instanceColor.x * .5, 0.))')}
      vec3 objectNormal = normalize(right * position.x * .8 + high * position.y * .8 + D * .55 + vec3(0., .25, 0.));`);
  });
  m.userData.ring = ring;
  return m;
}

/** Shadows of all trees, near and far, come from the same cards, turned to the sun. */
export function cardDepth(b: Bake) {
  const m = patch(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), 'tree-card-depth', {
    vertPars: CARD_PARS,
    // Moved away from the sun, which leaves the shadow on the ground where it is and the crown's own front in the light
    vert: `${CARD('uSunDir')} transformed = stand - uSunDir * min(instanceColor.y * .55, max(stand.y, 0.) / max(uSunDir.y, .2) * .85); transformed.y += foot.y;`,
  });
  finish(m, shapes(b), (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uPic; varying vec2 vPic;').replace('#include <map_fragment>', 'if (texture2D(uPic, vPic).a < .45) discard;');
  });
  return m;
}
