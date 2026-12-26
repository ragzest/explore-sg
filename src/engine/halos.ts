import * as THREE from 'three';
import { LampMap, LAMP_U, WIDE } from './lamplight';
import { U } from './materials';

/** Lamp heads, one list for each tile: east, height of the ground, south, height of the lamp. */
const heads = new Set<Float32Array>();
let fresh = true;
/** Adds the lamps of a tile. The result takes them away again. */
export function lampHeads(list: Float32Array) { heads.add(list); fresh = true; return () => { heads.delete(list); fresh = true; }; }

/** Lit shops, lobbies and void decks, which shine on the pavement but have no glow in the air: east, height of the ground, south, brightness. */
const floors = new Set<Float32Array>();
/** Adds the lit ground floors of a tile or a hall. The result puts them out again. */
export function spills(list: Float32Array) { floors.add(list); fresh = true; return () => { floors.delete(list); fresh = true; }; }

const FAR = 900, MOST = 16000, /** half the lamp map, and the 60 m until the next look */ NEAR = WIDE / 2 + 70;

/** Lit street lamps: the glow in humid air round each, all in one draw call, and the light they cast (lamplight.ts). */
export class Halos {
  readonly points: THREE.Points;
  private at = new THREE.Vector3(1e9, 0, 0);
  private ratio = { value: 1 }; /** Metres in which a halo fades. */ private fade = { value: 420 }; private k = 1;
  private map: LampMap;

  constructor(private renderer: THREE.WebGLRenderer) {
    const g = new THREE.BufferGeometry(), a = new THREE.BufferAttribute(new Float32Array(MOST * 3), 3), h = new THREE.BufferAttribute(new Float32Array(MOST), 1);
    a.setUsage(THREE.DynamicDrawUsage); h.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', a); g.setAttribute('aHigh', h); g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      uniforms: { uPx: U.uPx, uNight: U.uNight, uStreet: U.uStreet, uLift: U.uLift, uRain: U.uRain, uRatio: this.ratio, uFade: this.fade },
      vertexShader: /* glsl */ `
        attribute float aHigh; /* below 0 for a lit ground floor, see gather() */ uniform float uPx, uLift, uRatio, uRain, uNight, uStreet, uFade; varying float vPower;
        void main(){
          vec4 p = viewMatrix * vec4(position.x, position.y * uLift + aHigh, position.z, 1.);
          float d = max(length(p.xyz), .1); p.xyz *= 1. - min(.5, .5 / d); // in front of its own housing
          gl_Position = projectionMatrix * p;
          float wide = (3.4 + 2.2 * uRain) / (uPx * d); // in pixels
          gl_PointSize = clamp(wide, 7., 260.) * uRatio;
          if (aHigh < 0.) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; }
          vPower = min(1., .35 + wide / 14.) * exp(-d / uFade) * uNight * uStreet;
        }`,
      fragmentShader: /* glsl */ `
        varying float vPower;
        void main(){
          float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard;
          float edge = 1. - r * r;
          gl_FragColor = vec4(vec3(1., .84, .60) * (exp(-r * r * 70.) * 1.1 + exp(-r * 6.5) * .42 * edge) * vPower, 1.);
        }`,
    });
    this.points = new THREE.Points(g, m); this.map = new LampMap(g, U.uLift);
    this.map.draw(renderer, this.at); // compiles its shader while the title screen is up
    this.points.frustumCulled = false; this.points.renderOrder = 20; this.points.name = 'halos';
  }
  /** Collects the lamps round the camera. Cheap to call often: it works only after a move of 60 m, or when a tile has arrived. */
  gather(eye: THREE.Vector3, on: boolean, above = 0) {
    // From a helicopter the whole street plan lies below, drawn in lamps
    const k = above > 330 ? 6 : above > 170 ? 4 : above > 60 ? 2.5 : 1;
    if (k !== this.k) { this.k = k; fresh = true; }
    this.fade.value = 420 + Math.max(0, above - 45) * 4;
    this.points.visible = on && U.uNight.value > 0.02;
    LAMP_U.uLampBox.value.w = this.points.visible ? 1.75 * U.uNight.value : 0;
    if (!this.points.visible) return;
    // The light is drawn anew each time, a few times a second. That is one small draw call, and a picture that was missed is soon made good
    if (!fresh && this.at.distanceTo(eye) < 60 * k) { this.map.draw(this.renderer, eye, k); return; }
    fresh = false; this.at.copy(eye);
    const g = this.points.geometry, a = g.getAttribute('position') as THREE.BufferAttribute, h = g.getAttribute('aHigh') as THREE.BufferAttribute;
    let n = 0;
    for (const l of heads) for (let i = 0; i < l.length && n < MOST; i += 4) {
      if (Math.hypot(l[i] - eye.x, l[i + 2] - eye.z) > FAR * k) continue;
      a.setXYZ(n, l[i], l[i + 1], l[i + 2]); h.setX(n++, l[i + 3]);
    }
    for (const l of floors) for (let i = 0; i < l.length && n < MOST; i += 4) {
      if (Math.abs(l[i] - eye.x) > NEAR * k || Math.abs(l[i + 2] - eye.z) > NEAR * k) continue;
      a.setXYZ(n, l[i], l[i + 1], l[i + 2]); h.setX(n++, -l[i + 3]);
    }
    a.needsUpdate = h.needsUpdate = true; g.setDrawRange(0, n);
    this.map.draw(this.renderer, eye, k);
  }
  tick(ratio: number) { this.ratio.value = ratio; }
}
