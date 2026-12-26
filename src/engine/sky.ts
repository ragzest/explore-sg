import * as THREE from 'three';
import { U } from './materials';

/**
 * Noise for the clouds, worked out once instead of in every pixel. It repeats without a seam. Red is broad shapes, green is
 * round billows, blue is fine wisps.
 */
export function puffs(n = 256) {
  const out = new Uint8Array(n * n * 4), sums = [0, 1, 2].map(() => new Float32Array(n * n));
  const add = (to: Float32Array, cells: number, amp: number, seed: number, round: boolean) => {
    const g = Float32Array.from({ length: cells * cells }, (_, i) => { const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return s - Math.floor(s); });
    for (let y = 0, i = 0; y < n; y++) {
      const v = (y / n) * cells, j = Math.floor(v), fy = v - j, sy = fy * fy * (3 - 2 * fy), a = j * cells, b = ((j + 1) % cells) * cells;
      for (let x = 0; x < n; x++, i++) {
        const u = (x / n) * cells, k = Math.floor(u), fx = u - k, sx = fx * fx * (3 - 2 * fx), k1 = (k + 1) % cells;
        const p = g[a + k] + (g[a + k1] - g[a + k]) * sx, q = g[b + k] + (g[b + k1] - g[b + k]) * sx, w = p + (q - p) * sy;
        to[i] += amp * (round ? 1 - Math.abs(2 * w - 1) : w);
      }
    }
  };
  for (let o = 0; o < 5; o++) add(sums[0], 4 << o, 0.5 ** o, o + 1, false);
  for (let o = 0; o < 4; o++) add(sums[1], 8 << o, 0.55 ** o, o + 11, true);
  for (let o = 0; o < 3; o++) add(sums[2], 32 << o, 0.6 ** o, o + 21, false);
  sums.forEach((s, c) => {
    let lo = Infinity, hi = -Infinity;
    for (const v of s) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < s.length; i++) out[i * 4 + c] = (255 * (s[i] - lo)) / (hi - lo);
  });
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  return out;
}

/** What the dome paints with. The engine mixes these for the hour and the weather. */
export interface Dome { zenith: THREE.Color; haze: THREE.Color; glow: THREE.Color; sun: THREE.Color }

/**
 * The sky at street level: blue that pales into haze, heaped clouds that drift, the sun, and the colours of dusk around it.
 * It fades in over the plain backdrop of the map as the camera comes down (uStreet).
 */
export function buildSky(c: Dome) {
  const n = 256, map = new THREE.DataTexture(puffs(n), n, n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uTime: U.uTime, uStreet: U.uStreet, uNight: U.uNight, uSunDir: U.uSunDir, uCloud: U.uCloud, uFlash: U.uFlash, uPuffs: { value: map }, uZenith: { value: c.zenith }, uHaze: { value: c.haze }, uGlow: { value: c.glow }, uSun: { value: c.sun } },
    vertexShader: /* glsl */ `varying vec3 vDir;
      void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir; uniform float uTime, uStreet, uNight, uCloud, uFlash; uniform vec3 uSunDir, uZenith, uHaze, uGlow, uSun; uniform sampler2D uPuffs;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      // How thick the cloud sheet is at a point: broad fields of cloud, bitten into round heaps, with ragged edges
      float sheet(vec2 p){ return texture2D(uPuffs, p * .085).r * .62 + texture2D(uPuffs, p * .21 + .37).g * .36 + (texture2D(uPuffs, p * .47).b - .5) * .17; }
      void main(){
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.), day = 1. - uNight, near = max(dot(d, uSunDir), 0.), clear = 1. - uCloud;
        // Blue overhead, paler with every degree further down, white with humidity at the horizon
        vec3 col = mix(uHaze, uZenith, 1. - exp(-up * 3.4)) ;
        // Low sun: warm around it, and a dusty rose on the other side
        float low = (1. - smoothstep(.12, .55, uSunDir.y)) * day, side = dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz + 1e-5)) * .5 + .5;
        float belt = exp(-up * 5.5);
        col = mix(col, uGlow, low * belt * (.12 + .88 * side * side) * clear);
        col += uSun * (pow(near, 6.) * .10 + pow(near, 48.) * .22) * day * clear;
        // Clouds lie on a sheet far above, which runs together towards the horizon and sinks into the haze there
        vec2 wind = vec2(uTime * .0022, uTime * .0008), p = d.xz / (up + .16) + wind * 3., lean = normalize(uSunDir.xz + 1e-5) * .16;
        float need = mix(.60, .16, uCloud) + .05 * (1. - smoothstep(.05, .4, up)) * clear, here = sheet(p), a = smoothstep(need, need + mix(.10, .22, uCloud), here) * smoothstep(.03, .30, up);
        float thick = smoothstep(need, need + .36, here), lit = clamp(.5 + (here - sheet(p + lean)) * 5.5, 0., 1.);
        // Tall heaps far off, seen from the side: flat at the foot, round at the top
        float round_ = atan(d.x, -d.z) / 6.2832; vec2 q = vec2(round_ * 7. + wind.x * .25, up * 2.6);
        vec3 h0 = textureLod(uPuffs, vec2(round_ * 2. + wind.x * .1, .31), 1.).rgb; float tall = .04 + .20 * smoothstep(.45, .85, h0.r);
        float body = textureLod(uPuffs, q, 0.).g * .62 + textureLod(uPuffs, q * 2. + .4, 0.).g * .38, bank = smoothstep(.0, .035, body * tall * 1.5 - (up - .035)) * smoothstep(.0, .07, up) * clear * smoothstep(.42, .60, h0.r);
        float under = textureLod(uPuffs, q + vec2(.02 * clamp((uSunDir.x * d.z - uSunDir.z * d.x) * 3., -1., 1.), .045), 0.).g;
        float crest = clamp(.18 + (up - .03) / tall * .55 + (body - under) * 2.4, 0., 1.);
        // White where the sun reaches, blue-grey below. At dusk they catch the glow, at night the light of the city
        vec3 bright = mix(uSun * mix(.93, 1.15, low) + uZenith * .06, uGlow * 1.15 + uZenith * .25, low * .6) * day + uHaze * 1.5 * uNight, shade = mix(uZenith, uHaze, .72) * mix(.68, 1.02, uNight);
        vec3 grey = uHaze * mix(1.12, .60, thick) * (.86 + .30 * lit);
        vec3 far = mix(uHaze, mix(shade, bright, crest), mix(.80, .4, uNight) * smoothstep(.0, .2, up + .04));
        col = mix(col, far, bank * .85);
        vec3 top = mix(mix(shade, bright, clamp(lit * 1.5 + .30 - 1.35 * thick, 0., 1.)), grey, uCloud);
        top = mix(uHaze, top, smoothstep(.0, .42, up));
        col = mix(col, top, a * mix(.94, .7, uNight * clear));
        col += uSun * (pow(near, 1500.) * 9. + pow(near, 260.) * .35) * day * clear * (1. - .85 * a);
        float star = step(.9988, h21(floor(d.xz / (up + .3) * 220.))) * smoothstep(.15, .6, up);
        col += star * smoothstep(.6, 1., uNight) * (1. - a) * (1. - bank) * clear * .22; // few get through the light of the city
        col += uFlash * vec3(.55, .6, .8) * (.35 + 1.2 * a * lit);
        gl_FragColor = vec4(col, uStreet);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const o = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), m);
  o.renderOrder = -30; o.frustumCulled = false;
  return o;
}
