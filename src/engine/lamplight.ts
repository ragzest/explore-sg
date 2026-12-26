import * as THREE from 'three';

/**
 * The light of street lamps, for everything that is lit: road, grass, walls, people, vehicles. A small picture seen from
 * above holds the lamps around the camera, and each lit material reads it once. So any number of lamps costs the same, no
 * light is added to the scene, and no shader is added either. By day `w` is 0 and nothing is read.
 */
export const WIDE = 560, SIZE = 512;
/** Red: light. Green: light times the height of the ground under the lamp. Blue: light times the height of the lamp. Alpha: how much of the light comes from shops and lobbies, which are whiter. */
export const lampMap = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
/** Part of the shared uniforms U. The box is: centre east and south, one over the width, brightness. */
export const LAMP_U = { uLamps: { value: lampMap.texture as THREE.Texture }, uLampBox: { value: new THREE.Vector4(0, 0, 1 / WIDE, 0) } };

// patch() in materials.ts sets USE_LAMPLIGHT, so materials without the shared uniforms stay as they are
THREE.ShaderChunk.lights_pars_begin += /* glsl */ `
#if defined( USE_LAMPLIGHT )
uniform sampler2D uLamps; uniform vec4 uLampBox;
vec3 lamplight(vec3 at, vec3 n){
  vec2 q = (at.xz - uLampBox.xy) * uLampBox.z;
  float rim = 1. - smoothstep(.38, .49, max(abs(q.x), abs(q.y)));
  if (rim <= 0.) return vec3(0.);
  vec4 l = texture2D(uLamps, vec2(q.x, -q.y) + .5);
  if (l.r < .002) return vec3(0.);
  float up = at.y - l.g / l.r, high = l.b / l.r;
  // Nothing under a flyover from the lamps on it, and nothing above the lamps
  rim *= smoothstep(-4., -1.5, up) * (1. - smoothstep(.4 * high, 1. * high, up));
  // Seen from the air, whole streets shine at once, and an eye that takes them all in finds them dimmer and more golden
  vec3 eye = uLampBox.z < .0015 ? vec3(.42, .33, .21) : vec3(1.);
  return eye * mix(/* LED street lamps */ vec3(1., .89, .71), vec3(1., .95, .87), l.a / l.r) * (l.r * l.r / ((.14 + l.r) * (1. + .3 * l.r))) * rim * /* where many lamps overlap, an eye gets used to it */ uLampBox.w * (.62 + .38 * n.y);
}
#endif`;
THREE.ShaderChunk.lights_fragment_end = `
#if defined( RE_IndirectDiffuse ) && defined( USE_LAMPLIGHT )
if (uLampBox.w > 0.) irradiance += PI * lamplight((vec4(geometryPosition, 0.) * viewMatrix).xyz + cameraPosition, (vec4(geometryNormal, 0.) * viewMatrix).xyz);
#endif
${THREE.ShaderChunk.lights_fragment_end}`;

/** Draws the lamps into the picture from above, with the ones already collected for their halos. */
export class LampMap {
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private clear = new THREE.Color();
  constructor(lamps: THREE.BufferGeometry, lift: { value: number }) {
    const p = new THREE.Points(lamps, new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { uLampBox: LAMP_U.uLampBox, uLift: lift },
      vertexShader: /* glsl */ `
        attribute float aHigh; uniform vec4 uLampBox; uniform float uLift; varying vec2 vHeights; varying float vFloor;
        void main(){
          // Below 0 it is a lit ground floor (spill.ts): that bright, as high as a shop window and 9 m wide each way
          vFloor = max(-aHigh, 0.); float high = aHigh < 0. ? 4. : aHigh;
          vHeights = vec2(position.y * uLift, high);
          vec2 q = (position.xz - uLampBox.xy) * uLampBox.z * 2.;
          gl_Position = vec4(q.x, -q.y, 0., 1.); gl_PointSize = (aHigh < 0. ? 18. : aHigh * 8.) * uLampBox.z * ${SIZE}.;
        }`,
      // A street lamp spreads its light along the road, so it falls off more slowly than that of a bare bulb
      fragmentShader: /* glsl */ `
        varying vec2 vHeights; varying float vFloor;
        void main(){
          float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard;
          float e = 1. / (1. + 11. * r * r); e *= e * (1. - r * r);
          if (vFloor > 0.) e *= vFloor;
          gl_FragColor = vec4(e, e * vHeights, vFloor > 0. ? e : 0.);
        }`,
    }));
    p.frustumCulled = false; this.scene.add(p);
  }
  /** `k` times as wide for somebody who looks down on the city from a helicopter. */
  draw(r: THREE.WebGLRenderer, eye: THREE.Vector3, k = 1) {
    // Whole texels, so that the pools keep still when the picture moves along
    const step = (WIDE * k) / SIZE, box = LAMP_U.uLampBox.value;
    box.z = 1 / (WIDE * k);
    box.x = Math.round(eye.x / step) * step; box.y = Math.round(eye.z / step) * step;
    const before = r.getRenderTarget(), alpha = r.getClearAlpha(); r.getClearColor(this.clear);
    r.setRenderTarget(lampMap); r.setClearColor(0, 0); r.clear(); r.render(this.scene, this.camera);
    r.setRenderTarget(before); r.setClearColor(this.clear, alpha);
  }
}
