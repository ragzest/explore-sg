import * as THREE from 'three';
import { U } from './materials';

/**
 * The sky at street level: a blue dome, drifting clouds and the disc of the sun. It fades in over the plain backdrop
 * of the map as the camera comes down (uStreet), and takes its colours from the time of day.
 */
export function buildSky(top: THREE.Color, horizon: THREE.Color, sun: THREE.Color) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uTime: U.uTime, uStreet: U.uStreet, uNight: U.uNight, uSunDir: U.uSunDir, uTop: { value: top }, uHorizon: { value: horizon }, uSun: { value: sun } },
    vertexShader: /* glsl */ `varying vec3 vDir;
      void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir; uniform float uTime, uStreet, uNight; uniform vec3 uSunDir, uTop, uHorizon, uSun;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.), day = 1. - uNight, near = max(dot(d, uSunDir), 0.);
        // A humid tropical sky: strong blue overhead, milky towards the horizon
        vec3 deep = mix(uTop * .55, uTop * vec3(.34, .60, .98), day);
        vec3 col = mix(uHorizon, deep, pow(smoothstep(0., .75, up), .62));
        col += uSun * (pow(near, 900.) * 6. + pow(near, 24.) * .14) * day;
        // Clouds lie on a sheet far above; closer to the horizon they crowd together and sink into the haze
        vec2 p = d.xz / (up + .12) * 1.15 + vec2(uTime * .0035, uTime * .0012);
        float shape = fbm(p + .35 * fbm(p * 2.3)), cover = smoothstep(.47, .74, shape + .05 * vnoise(p * .3)) * smoothstep(.015, .16, up);
        float lee = fbm(p + uSunDir.xz * .16 + .35 * fbm(p * 2.3));
        float bright = clamp(.72 + (shape - lee) * 2.6, .35, 1.15);
        vec3 cloud = mix(uHorizon * .55 + uTop * .12, vec3(1.) * mix(.75, 1., day) + uSun * .12, bright);
        cloud = mix(uHorizon * .9, cloud, mix(.35, 1., day));
        col = mix(col, cloud, cover * mix(.45, .92, day));
        col += uSun * pow(near, 1400.) * 5. * day * cover * (1. - .6 * cover); // the disc shows through thin cloud
        float star = step(.9985, h21(floor(d.xz / (up + .3) * 220.))) * smoothstep(.1, .5, up);
        col += star * smoothstep(.6, 1., uNight) * (1. - cover) * .5;
        gl_FragColor = vec4(col, uStreet);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const o = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), m);
  o.renderOrder = -30; o.frustumCulled = false;
  return o;
}
