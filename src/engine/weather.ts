import * as THREE from 'three';
import { live } from '../city/live';
import { U } from './materials';

const COUNT = 18000, BOX = new THREE.Vector3(32, 17, 32);
const { smoothstep, clamp } = THREE.MathUtils;
/** Moves a value towards another by at most `by`. */
const near = (v: number, to: number, by: number) => v + clamp(to - v, -by, by);

/** One more frame of rain: how much sky is covered, how hard it falls and how wet the ground is. All go from 0 to 1. */
export interface Storm { cloud: number; rain: number; wet: number }
/**
 * Clouds gather first, then it rains, then the ground gets wet. Afterwards the ground dries before the sun is back,
 * because the shadow map is lent to the rain for as long as the ground is wet (see `overhead`).
 */
export function pass(s: Storm, want: number, dt: number): Storm {
  const cloud = near(s.cloud, want > 0 || s.rain > 0 || s.wet > 0.02 ? 1 : 0, dt / 7);
  const rain = near(s.rain, s.cloud > 0.97 ? want : 0, dt / 7);
  const wet = near(s.wet, rain > 0.05 ? Math.min(1, 0.55 + rain) : 0, rain > 0.05 ? (dt * (0.3 + rain)) / 12 : dt / 40);
  return { cloud, rain, wet };
}

/**
 * Tropical rain. Falling drops are one instanced mesh in a box that moves with the camera, so their number never changes.
 * What stands under a roof, a tree or a flyover stays dry: while the sky is covered the sun goes out, and its shadow map
 * is drawn from straight above. Drops and ground both read it.
 */
export class Weather {
  /** How hard it should rain, from 0 to 1. */
  want = 0;
  now: Storm = { cloud: 0, rain: 0, wet: 0 };
  readonly drops: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private bolt: { id: number; distance: number } | null = null;
  private until = 14;
  private flash = 9;
  private power = 1;
  private mirror: THREE.FramebufferTexture | null = null;
  private none = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  private size = new THREE.Vector2();

  constructor(private sun: THREE.DirectionalLight) {
    const g = new THREE.InstancedBufferGeometry(), seeds = new Float32Array(COUNT * 4);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4)); g.instanceCount = 0;
    this.none.compareFunction = THREE.LessEqualCompare;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, // or three.js draws each side by itself, with a shader for each
      uniforms: { uTime: U.uTime, uPx: U.uPx, uRain: U.uRain, uNight: U.uNight, uSky: U.uSky, uFlash: U.uFlash, uRoof: { value: this.none as THREE.Texture }, uRoofAt: { value: new THREE.Matrix4() }, uOwn: { value: new THREE.Vector4() } },
      vertexShader: /* glsl */ `
        precision highp sampler2DShadow;
        attribute vec4 aSeed; uniform float uTime, uPx, uRain; uniform vec4 uOwn; uniform mat4 uRoofAt; uniform sampler2DShadow uRoof; varying vec2 vAt; varying float vPower;
        void main(){
          vec3 box = vec3(${BOX.x.toFixed(1)}, ${BOX.y.toFixed(1)}, ${BOX.z.toFixed(1)}); float fall = 8. + 2.5 * aSeed.w;
          vec3 way = vec3(.9, -fall, .35), p = aSeed.xyz * box + way * uTime;
          p = mod(p - cameraPosition, box) - box * vec3(.5, .4, .5) + cameraPosition;
          float d = max(distance(p, cameraPosition), .3), thin = .0018 + .0012 * aSeed.w, wide = max(thin, uPx * d * .55);
          vec3 along = normalize(way), side = normalize(cross(along, p - cameraPosition));
          vAt = position.xy;
          // A drop smears over a sixtieth of a second and a bit. Far ones are thinner than a pixel, so they fade instead
          vPower = min(1., thin / wide * 2.4) * smoothstep(1.2, 3.4, d) * (1. - smoothstep(11., 16., d));
          // Under cover, or inside the vehicle that you travel in
          vec4 r = uRoofAt * vec4(p, 1.); float open = all(lessThan(abs(r.xyz - .5), vec3(.5))) ? texture(uRoof, r.xyz) : 1.;
          bool inside = distance(p.xz, uOwn.xz) < uOwn.w && p.y < uOwn.y;
          p += along * position.y * fall * .04 + side * position.x * wide;
          gl_Position = open < .5 || inside ? vec4(0., 0., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSky; uniform float uNight, uFlash; varying vec2 vAt; varying float vPower;
        void main(){
          float a = (1. - vAt.x * vAt.x) * smoothstep(0., .3, vAt.y) * (1. - smoothstep(.5, 1., vAt.y));
          gl_FragColor = vec4(uSky * mix(1.2, 3.4, uNight) + uFlash * .5, a * vPower * mix(.62, .5, uNight));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.drops = new THREE.Mesh(g, m); this.drops.frustumCulled = false; this.drops.renderOrder = 18; this.drops.name = 'rain';
    live.weather = () => ({ rain: this.now.rain, bolt: this.bolt });
  }

  /** The sun is out, and its shadow map shows what is open to the sky. */
  get overhead() { return this.now.cloud > 0.97; }

  /** `own` is the middle of the vehicle, its height and its reach. `street` is 1 on a trip. */
  update(dt: number, street: number, own: THREE.Vector4, instant = false) {
    const before = this.now.wet > 0;
    this.now = instant ? { cloud: this.want > 0 ? 1 : 0, rain: this.want, wet: this.want > 0 ? Math.min(1, 0.55 + this.want) : 0 } : pass(this.now, this.want, dt);
    const { cloud, rain, wet } = this.now;
    U.uCloud.value = cloud; U.uRain.value = rain; U.uWet.value = this.overhead ? wet * street : 0;
    this.drops.geometry.instanceCount = street > 0.5 && this.overhead ? Math.round(COUNT * Math.min(1, 1.15 * rain)) : 0;
    const u = this.drops.material.uniforms, map = this.sun.shadow.map?.depthTexture;
    u.uRoof.value = map ?? this.none; u.uRoofAt.value = this.sun.shadow.matrix; u.uOwn.value = own;
    // Lightning in heavy rain: two or three flickers, and the thunder follows by its distance
    this.flash += dt; this.until -= rain > 0.6 ? dt : 0;
    if (this.until < 0) { this.until = 12 + 26 * Math.random(); this.flash = 0; const distance = 400 + 4200 * Math.random(); this.power = clamp(1200 / distance, 0.25, 1); this.bolt = { id: (this.bolt?.id ?? 0) + 1, distance }; }
    const t = this.flash;
    U.uFlash.value = t > 0.7 ? 0 : this.power * Math.max(Math.exp(-t * 14), t > 0.13 ? 0.7 * Math.exp(-(t - 0.13) * 18) : 0, t > 0.32 ? 0.9 * Math.exp(-(t - 0.32) * 9) : 0);
    return before !== wet > 0;
  }

  /** Keeps the finished picture for the wet ground of the next one. Nothing is copied while it is dry. */
  keep(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
    if (U.uWet.value < 0.02) { U.uMirror.value.w = 0; return; }
    renderer.getDrawingBufferSize(this.size); const w = Math.floor(this.size.x), h = Math.floor(this.size.y);
    if (!this.mirror || this.mirror.image.width !== w || this.mirror.image.height !== h) {
      this.mirror?.dispose(); this.mirror = new THREE.FramebufferTexture(w, h);
      this.mirror.minFilter = this.mirror.magFilter = THREE.LinearFilter; this.mirror.generateMipmaps = false;
    }
    renderer.copyFramebufferToTexture(this.mirror);
    const e = camera.projectionMatrix.elements;
    U.uSeen.value = this.mirror; U.uMirror.value.set(e[0], e[5], 1 / renderer.toneMappingExposure, 1);
  }
  dispose() { this.mirror?.dispose(); this.none.dispose(); this.drops.geometry.dispose(); this.drops.material.dispose(); live.weather = null; }
}

/** How much of the sun is left behind the clouds, 1 to 0. Once it is out, a weak light from above takes its place. */
export const sunLeft = (cloud: number) => 1 - smoothstep(cloud, 0.1, 0.9);
