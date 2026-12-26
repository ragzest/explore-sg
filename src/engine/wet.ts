/**
 * Wet surfaces, added by patch() after everything else has been lit. Ground gets darker, and mirrors the picture of the
 * frame before: points along the reflected ray are looked up in it, near ones and far ones, which smears lights
 * lengthwise as wet asphalt does. `cover` is 1 under the open sky, read from the shadow map (weather.ts).
 */
export const WET_PARS = /* glsl */ `
// Names of their own for shared values, because many materials declare uTime or uSky themselves
uniform float uSoak, uDrip, uClock; uniform vec3 uGloom; uniform sampler2D uSeen; uniform vec4 uMirror;
// Rings of falling drops, as a tilt of the water
vec2 drops(vec2 p, float t){
  vec2 cell = floor(p), q = fract(p) - .5; float a = h21(cell), age = fract(t * 1.7 + a * 7.); q -= (vec2(h21(cell + floor(t * 1.7 + a * 7.)), a) - .5) * .6;
  float r = length(q), ring = r - age * .42;
  return q / max(r, .02) * sin(ring * 60.) * exp(-ring * ring * 900.) * (1. - age);
}
vec3 wetten(vec3 lit, vec3 view, vec3 n, float cover, vec3 worldUp){
  float up = smoothstep(.55, .95, dot(n, worldUp)), w = uSoak * cover;
  if (w < .01) return lit;
#ifdef GRAINED
  lit *= 1. - w * mix(.10, .62, up) * min(1., gSlick * 8.);
  if (up < .01) return lit;
  vec3 at = (vec4(view, 0.) * viewMatrix).xyz + cameraPosition; float away = length(view);
  // Water stands in hollows, more of it on asphalt than between grass
  float hollow = vnoise(at.xz * .19) * .6 + vnoise(at.xz * .83 + 7.) * .4, hard = gSlick * max(gTar, .6);
  float pool = smoothstep(mix(.86, .47, w), mix(.95, .53, w), hollow) * smoothstep(.5, .9, hard), film = mix(.42, 1., pool) * w * smoothstep(.0, .6, hard);
  vec3 tilt = normalize(mix(n, worldUp, .55 + .45 * pool));
  if (away < 30. && uDrip > .01) { vec2 k = (drops(at.xz * 3.1, uClock) + drops(at.xz * 4.7 + 3.3, uClock + .37)) * uDrip * (1. - smoothstep(14., 30., away)); tilt = normalize(tilt + (viewMatrix * vec4(k.x, 0., k.y, 0.)).xyz * mix(.05, .22, pool)); }
  vec3 e = normalize(view), r = reflect(e, tilt);
  // A clouded sky is far brighter than wet asphalt, more than the screen can show, so puddles get more of it than clean water mirrors
  float f = mix(.05, .34, pool) + .84 * pow(1. - max(dot(-e, tilt), 0.), 4.);
  vec3 seen = vec3(0.); float sum = 0.;
  if (uMirror.w > .5) for (int i = 0; i < 5; i++) {
    float t = i == 0 ? 1.6 : i == 1 ? 5. : i == 2 ? 14. : i == 3 ? 40. : 160.;
    vec3 q = view + r * (t + away * .05); if (q.z > -.2) continue;
    vec2 s = q.xy * uMirror.xy / -q.z; float in_ = 1. - smoothstep(.8, 1., max(abs(s.x), abs(s.y)));
    vec3 c = texture2D(uSeen, s * .5 + .5).rgb; c = c * c * (.35 + .65 * c) * uMirror.z * 1.25; // about back to light, from what the screen shows
    seen += mix(uGloom, c, in_); sum += 1.;
  }
  seen = sum > 0. ? seen / sum : uGloom;
  lit = mix(lit * (1. - .35 * pool * w), seen, clamp(f * film, 0., .9));
  return lit;
#else
  return lit * (1. - w * mix(.10, .42, up));
#endif
}`;
export const WET = /* glsl */ `
#if NUM_DIR_LIGHTS > 0
if (uSoak > .01) outgoingLight = wetten(outgoingLight, geometryPosition, normal, clamp(directLight.color.g / max(directionalLights[0].color.g, 1e-4), 0., 1.), normalize(viewMatrix[1].xyz));
#endif`;
