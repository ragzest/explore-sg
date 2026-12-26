import * as THREE from 'three';
import { picture } from './picture';

/** West edge, north edge, width and height in metres of public/data/shore.webp. Keep in step with pipeline/shoremap.py */
const SHORE = [-33000, 24000, 66000, 48000] as const;
const one = (r: number, g: number, b: number) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };

/** Uniforms of the water, merged into the shared block in materials.ts. */
export const WATER_U = {
  /** Red is distance to land, green is shallows, blue is mud, or city lights where there is land. Open sea until the file arrives. */
  uShore: { value: one(255, 0, 0) as THREE.Texture },
  uRipple: { value: one(128, 128, 0) as THREE.Texture },
};

/**
 * Slopes of a patch of small waves that repeats without a seam. Every wave runs a whole number of times across it.
 * Red and green are the slope east and south, 128 for flat.
 */
export function ripples(n = 256) {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, sx = new Float32Array(n * n), sy = new Float32Array(n * n);
  for (let w = 0; w < 56; w++) {
    const k = 2 + 30 * rnd() ** 1.8, a = (rnd() - 0.5) * 2.7, kx = Math.round(k * Math.cos(a)), ky = Math.round(k * Math.sin(a)), len = Math.hypot(kx, ky);
    if (!len) continue;
    const amp = 1 / len ** 0.75, phase = rnd() * Math.PI * 2, q = (2 * Math.PI) / n;
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      const c = Math.cos((kx * x + ky * y) * q + phase), s = amp * (c + 0.35 * c * Math.abs(c)); // crests a little sharper than troughs
      sx[i] += (s * kx) / len; sy[i] += (s * ky) / len;
    }
  }
  let sum = 0;
  for (let i = 0; i < sx.length; i++) sum += sx[i] ** 2 + sy[i] ** 2;
  const scale = 42 / Math.sqrt(sum / sx.length), out = new Uint8Array(n * n * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(128 + v * scale)));
  for (let i = 0; i < sx.length; i++) { out[i * 4] = byte(sx[i]); out[i * 4 + 1] = byte(sy[i]); out[i * 4 + 3] = 255; }
  return out;
}

export function loadWater(url: string) {
  const n = 256, r = new THREE.DataTexture(ripples(n), n, n);
  r.wrapS = r.wrapT = THREE.RepeatWrapping; r.generateMipmaps = true; r.minFilter = THREE.LinearMipmapLinearFilter; r.magFilter = THREE.LinearFilter; r.anisotropy = 8; r.needsUpdate = true;
  WATER_U.uRipple.value = r;
  void picture(url).then((t) => { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; WATER_U.uShore.value = t; }, () => console.warn('The map of shallow water did not load'));
}

/**
 * Look of the water. Needs HASH, SURFACE (for uStreet), and uTime, uSky, uSunDir, uNight, uData, uGlass and uAreaCol.
 * waterBody() is what is seen through the surface, waterTop() adds what the surface reflects.
 */
export const WATER = /* glsl */ `
uniform sampler2D uShore, uRipple; uniform vec3 uZenith; uniform float uCloud, uRain;
// p is x and z in scene metres. z grows southwards
vec2 shoreUv(vec2 p){ return vec2((p.x + ${-SHORE[0]}.) / ${SHORE[2]}., 1. - (p.y + ${SHORE[1]}.) / ${SHORE[3]}.); }
vec3 shoreAt(vec2 p){
  vec3 s = texture2D(uShore, shoreUv(p)).rgb;
  float in_ = 1. - smoothstep(.90, .985, max(abs(p.x) / 33000., abs(p.y) / 24000.));
  return vec3(mix(2000., s.r * s.r * 2000., in_), s.g * in_, s.b);
}
/** kind 5 is lakes and rivers, 8 is pools, 14 is the sea */
vec3 waterBody(int kind, vec2 p, float away, out vec2 slope){
  vec3 s = shoreAt(p);
  bool lake = kind == 5, pool = kind == 8;
  float near = 1. - smoothstep(60., 700., away), mid = 1. - smoothstep(500., 5000., away);
  // Small water is sheltered: rivers and ponds ripple, the open strait has a chop
  float open = pool ? .12 : lake ? .40 + .20 * smoothstep(20., 300., s.x) : .5 + .5 * smoothstep(30., 700., s.x);
  float gust = .65 + .7 * vnoise(p * .006 + uTime * vec2(.03, .02));
  vec2 a = texture2D(uRipple, p / 61. + uTime * vec2(.011, .017)).rg - .5, b = texture2D(uRipple, vec2(p.y, -p.x) / 23. + uTime * vec2(-.027, .021)).rg - .5, c = texture2D(uRipple, p / 6.7 + uTime * vec2(.071, -.055)).rg - .5;
  slope = (a * .55 + vec2(-b.y, b.x) * .55 + c * .5 * near) * open * gust;
  slope += (texture2D(uRipple, p / 410. + uTime * .003).rg - .5) * .16 * mid * open;

  // Every drop leaves a ring that widens and fades. One drop at a time falls in most squares of about half a metre
  if (uRain > .01 && away < 45.) {
    for (int i = 0; i < 2; i++) {
      vec2 g = (i == 0 ? mat2(.86, .5, -.5, .86) : mat2(.33, .94, -.94, .33)) * p / (i == 0 ? .45 : .62) + float(i) * 17.3, cell = floor(g); g.x += .5 * mod(cell.y, 2.); cell = floor(g); float beat = uTime * 1.6 + h21(cell) * 9., life = fract(beat);
      vec2 at = vec2(h21(cell + floor(beat)), h21(cell + floor(beat) + 5.)) * .64 + .18, o = fract(g) - at; float far = length(o) + 1e-4;
      slope += o / far * sin((far - life * .32) * 55.) * exp(-abs(far - life * .32) * 22.) * (1. - life) * uRain * step(h21(cell - floor(beat)), .8) * 1.7 * (1. - smoothstep(12., 45., away));
    }
  }
  // Two palettes: the map's own colours from above, and true ones at street level
  float real = max(uGlass, uStreet) * (1. - uData), big = vnoise(p * .0011 + uTime * .004) * .6 + vnoise(p * .0004) * .4;
  vec3 deep, shoal, mud;
  if (pool) {
    // Tiles seen through the ripples, and the net of light that the sun throws on the floor
    float close = 1. - smoothstep(25., 130., away);
    vec2 q = p + slope * 1.6, e = abs(fract(q / .5) - .5) * .5, w = q * 1.7 + slope * 6.;
    float line = smoothstep(.235, .25, max(e.x, e.y)) * (1. - smoothstep(8., 45., away)), web = 1. - abs(vnoise(w + uTime * .35) + vnoise(w * 1.9 - uTime * .28) - 1.) * 2.;
    vec3 floor_ = vec3(.10, .47, .56) * (.94 + .12 * vnoise(p * .09)) * (1. - .16 * line);
    return mix(uAreaCol[8], floor_ + vec3(.10, .17, .16) * pow(max(web, 0.), 5.) * close * (1. - uNight), real);
  }
  if (lake) {
    // Wide water is a reservoir: clear and dark green. Narrow water is a river or a canal, and carries silt
    float wide = smoothstep(18., 400., s.x);
    vec3 map = uAreaCol[5] * mix(vec3(.94, .97, .88), vec3(.86, .97, 1.), wide), eye = mix(vec3(.043, .060, .042), vec3(.037, .059, .043), wide);
    return mix(map, eye, real) * (.92 + .16 * big);
  }
  float edge = exp(-s.x / 120.), bed = clamp(max(edge * .75, s.y * .95), 0., 1.);
  bed *= .82 + .36 * vnoise(p * .019) * smoothstep(.05, .5, bed);
  // Map colours: the drawn shallows melt into deep water
  vec3 map = mix(mix(uAreaCol[14], uAreaCol[15], exp(-s.x / 420.) * .85), uAreaCol[16], clamp(bed, 0., 1.) * .85);
  map = mix(map, map * vec3(1.0, .97, .80), s.z * .8);
  // True colours: jade over sand in the south, olive in the Johor Strait
  vec3 eye = mix(mix(vec3(.018, .085, .092), vec3(.030, .115, .108), exp(-s.x / 600.)), vec3(.155, .270, .190), bed * .8);
  eye = mix(eye, mix(vec3(.050, .080, .052), vec3(.185, .175, .105), bed * .8), s.z);
  return mix(map, eye, real) * mix(1., .90 + .2 * big, 1. - uData);
}
vec3 waterTop(vec3 body, vec2 slope, vec3 at, float away, int kind){
  vec3 V = normalize(cameraPosition - at), N = normalize(vec3(-slope.x, 1., -slope.y));
  float real = max(uGlass, uStreet), up = max(dot(N, V), 0.);
  // Far waves are smaller than a pixel. The eye sees only the faces that lean towards it, and those mirror the sky well
  // above the horizon. Without this, distant water copies the white haze and looks like milk
  float rough = smoothstep(80., 2500., away), lean = kind == 8 ? 0. : (kind == 5 ? mix(.05, .13, smoothstep(10., 500., away)) : mix(.07, .17, smoothstep(10., 900., away)));
  float F = mix(.08 + mix(.98, .62, rough) * pow(1. - up, mix(5., 3.9, rough)), .02 + .98 * pow(1. - clamp(up + lean + dot(slope, V.xz) * -.9, 0., 1.), 5.), real);
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  float rise = R.y / max(length(R.xz), .001) + lean * 1.4;
  vec3 zenith = uSky * mix(vec3(.40, .60, .86), vec3(.55, .62, .82), uNight), sky = mix(uSky, mix(zenith, uZenith, real), mix(smoothstep(.02, .75, R.y), pow(smoothstep(0., .75, rise), .62), real));
  // Trees and buildings on the far bank stand upside down in the water. The map of distances to land leads there in a few steps
  if (real > .01 && uData < .5 && away < 6000. && kind != 8) {
    vec2 d = normalize(R.xz + vec2(1e-5, 0.)), hit = at.xz; float tip = dot(slope, d) * 3.5, t = max(shoreAt(at.xz).x, 8.), seen = 0., high = 0., town = 0.;
    for (int i = 0; i < 6; i++) {
      vec2 q = at.xz + d * t; vec3 s = texture2D(uShore, shoreUv(q)).rgb;
      float gap = s.r * s.r * 2000., lit = smoothstep(.15, .7, s.b);
      // The ground next to the water is lawn or a path more often than trees
      float tall = mix(9., 42., lit) * mix(.3 + .9 * vnoise(q * .021), 1., .5 * lit);
      // A single wave is too small to flick a far bank in and out of sight
      float wave = max(rise + tip / (1. + t / 90.), .01), cover = (1. - smoothstep(.2, 1., gap / (9. + t * .06))) * (1. - smoothstep(.25, 1.6, wave * (t + 6.) / tall)) * (1. - smoothstep(300., 1200., t));
      if (cover > seen) { seen = cover; hit = q; high = wave * t; town = lit; }
      t += max(gap, 8.);
    }
    vec3 leaf = vec3(.050, .078, .036) * (.6 + .8 * vnoise(hit * .09)), wall = mix(vec3(.13, .15, .16), vec3(.46, .42, .36), smoothstep(.2, .8, vnoise(hit * .033 + 7.))) * (.72 + .5 * smoothstep(.3, .7, abs(fract(high / 3.4) - .5) * 2.));
    // Below the roofs there is always a band of trees along the water
    vec3 bank = mix(leaf, wall, town * smoothstep(4., 11., high)) * mix(1., .10, uNight) * mix(vec3(1.), uSky * 1.15, .6);
    sky = mix(sky, bank, seen * .85 * real * (1. - rough * .5));
  }
  // Small waves show in the water itself too: a side that leans to the light is a little brighter
  body *= 1. + clamp(dot(slope, uSunDir.xz) * -3.2, -.35, .5) * real * (1. - rough);
  vec3 col = mix(body, sky, F * (1. - .6 * uData));
  // Sun on the wave tops: a hard sparkle close by, a soft sheen far off
  float h = max(dot(normalize(V + uSunDir), normalize(vec3(N.x, 1., N.z))), 0.);
  float glint = mix(pow(h, 900.) * 5., pow(h, 90.) * .30, smoothstep(150., 3500., away)) + pow(h, 160.) * .16;
  col += mix(vec3(1., .90, .70), vec3(.55, .65, .9) * .5, uNight) * glint * (1. - uCloud) * (1. - uData) * (kind == 8 ? .4 : 1.);
  // Rain breaks up the mirror: thousands of splashes give the surface one dull grey, most of all where it is seen at a low angle
  col = mix(col, uSky * mix(.34, .62, smoothstep(5., 160., away)), uRain * mix(.30, .62, smoothstep(5., 160., away)) * real * (1. - uData) * (kind == 8 ? .5 : 1.));
  // City lights stand on the water as long shaking streaks, wherever buildings line the far bank
  if (uNight > .05 && uData < .5 && away < 6000. && kind != 8) {
    vec2 d = -normalize(V.xz); float glow = 0.;
    for (int i = 1; i <= 4; i++) { float t = 60. * float(i * i); vec3 s = texture2D(uShore, shoreUv(at.xz + d * t)).rgb; glow = max(glow, s.b * (1. - smoothstep(.02, .12, s.r)) * (1. - t / 1400.)); }
    // A canal is too narrow for a long streak: its own walls hide the lamps
    glow *= mix(.12, 1., smoothstep(8., 70., shoreAt(at.xz).x));
    float tilt = dot(slope, d), sway = dot(slope, vec2(-d.y, d.x)) * 9., turn = atan(d.x, d.y); vec3 sum = vec3(0.);
    for (int i = 0; i < 2; i++) {
      float a = turn * (i == 0 ? 47. : 113.) + sway * (i == 0 ? .5 : 1.), c = floor(a) + float(i) * 500., r = h21(vec2(c, 3.)), x = abs(fract(a) - .5);
      vec3 lamp = r < .74 ? vec3(1., .64, .30) : r < .95 ? vec3(.92, .88, .80) : r < .98 ? vec3(.4, .6, 1.) : vec3(1., .35, .35);
      sum += lamp * smoothstep(.5, .0, x) * h21(vec2(c, 8.)) * h21(vec2(c, 5.));
    }
    // Only wave faces that lean the right way catch a lamp, which breaks a streak into dashes
    float dash = smoothstep(-.10, .16, tilt + (vnoise(at.xz * vec2(.9, .9)) - .5) * .14 * (1. - rough));
    col += (sum * mix(dash, .5, rough * .8) * (1. - .8 * uRain) * 1.9 + vec3(1., .72, .42) * .07) * glow * uNight * pow(1. - up, 3.6);
  }
  return col;
}`;
