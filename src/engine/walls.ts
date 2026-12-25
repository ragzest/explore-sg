import * as THREE from 'three';

/** What walls are made of, seen from the pavement: textures from pipeline/walls.py, relief, weathering, sills and lamps. */
const names = { uPlaster: 'plaster', uBrick: 'brick', uGranite: 'granite' } as const;

export function wallTextures() {
  const loader = typeof document === 'undefined' ? null : new THREE.TextureLoader(), out: Record<string, { value: THREE.Texture }> = {};
  for (const [u, name] of Object.entries(names)) {
    const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); // until the picture is here
    blank.needsUpdate = true;
    const slot = (out[u] = { value: blank as THREE.Texture });
    loader?.load(`${import.meta.env.BASE_URL}textures/${name}.webp`, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      slot.value = t;
    });
  }
  return out;
}

export const WALLS = /* glsl */ `
  uniform sampler2D uPlaster, uBrick, uGranite; uniform float uStreet;
  /** Grey value of a material and, in gN, its relief. at is in metres along and up the wall. */
  float skin(sampler2D m, vec2 at, float size, float deep, vec3 T, float close){
    vec2 q = at / size; const float e = 1.5 / 512.;
    float g = texture2D(m, q).r;
    if (close > .01) {
      vec2 s = vec2(texture2D(m, q + vec2(e, 0.)).r - g, texture2D(m, q + vec2(0., e)).r - g) * deep * close;
      gN = normalize(gN - T * s.x - vec3(0., 1., 0.) * s.y);
    }
    return 1. + (g - .5) * 1.5 * mix(.45, 1., uStreet);
  }
  /**
   * The bare wall. box is the opening in this bay and p the place in the bay, both in metres.
   * Tropical rain leaves dark growth under the roof edge and streaks below sills, and splashes the foot of the wall.
   */
  vec3 weathered(int st, float va, float seed, vec3 wall, vec2 at, vec2 p, float w, float h, vec4 box, int kind, bool ground_, float top, float start, float px, vec3 T, float ink){
    float near = 1. - smoothstep(.03, .16, px), close = 1. - smoothstep(.006, .03, px);
    float alt = fract(seed * 5.7);
    bool stone = (st == 12 && va < 4.) || (st == 11 && va == 3.) || (st == 13 && va == 3.) || st == 17, bricks = (st == 8 || st == 9 || st == 16 || st == 7) && ground_ && alt < .22;
    if (bricks) wall = mix(wall, vec3(.40, .17, .11), .85 * ink);
    if (near < .01 || st == 14) return wall;
    vec3 before = wall;
    if (bricks) wall *= skin(uBrick, at, 2.4, 2.2, T, close);
    else if (stone) wall *= skin(uGranite, at, 1.2, .7, T, close);
    else wall *= skin(uPlaster, at, 3., 1.6, T, close);
    float drip = vnoise(vec2(at.x * 7., at.y * .35) + seed * 31.), patchy = vnoise(at * .45 + seed * 17.);
    // Under the roof edge, and at the foot
    float wet = smoothstep(2.6, .0, top - at.y - drip * 1.6) * .20 * smoothstep(.25, .75, patchy) + smoothstep(.55 + .3 * drip, .0, at.y - start) * .20;
    // Below the sill of a window
    if (kind == WINDOW && box.y > .4) {
      float below = (box.y - .1 - p.y) * step(p.y, box.y - .1), in_ = band(p.x, box.x - .05, box.z + .05, .05);
      wet += in_ * step(0.001, below) * exp(-below * 1.6) * smoothstep(.5, .95, drip) * .24;
      // The sill itself, with the shadow it throws
      float sill = band(p.x, box.x - .08, box.z + .08, px) * band(p.y, box.y - .1, box.y, px);
      wall = mix(wall, mix(before, vec3(.74, .73, .70), .6) * 1.12, sill);
      wall *= 1. - .42 * band(p.x, box.x - .06, box.z + .06, .02) * band(p.y, box.y - .2, box.y - .1, .015);
    }
    wall = mix(wall, wall * vec3(.42, .43, .38), clamp(wet, 0., .7) * mix(.5, 1., uStreet) * (st == 11 ? .4 : 1.) * ink);
    return mix(before, wall, near);
  }
  /** Window grilles: nearly every older home in Singapore has them. */
  float grille(vec2 p, vec4 box, float seed, float px){
    float a = abs(fract((p.x - box.x) / .13) - .5) * .13, b = seed < .5 ? abs(fract((p.y - box.y) / .42) - .5) * .42 : 1.;
    return (1. - smoothstep(.009, .009 + px, min(a, b))) * mix(.18, 1., 1. - smoothstep(.012, .045, px)) * (1. - smoothstep(.06, .14, px));
  }
  /** A pair of panelled timber doors, or an iron gate with bars, at x across the middle and y up. */
  vec3 frontDoor(vec2 q, float half_, float h, vec3 wall, float px){
    float m = abs(q.x), leaf = half_ * .5;
    if (m > half_ + .09 || q.y > 2.3) return wall * .92;
    if (m > half_ || q.y > 2.21) return vec3(.62, .60, .56);
    vec3 wood = mix(vec3(.24, .12, .06), vec3(.40, .24, .13), fract(h * 7.)) * (.9 + .2 * vnoise(vec2(q.x * 40., q.y * 2.5)));
    vec2 c = abs(vec2(abs(m - leaf), fract(q.y / .74) * .74 - .37)) - vec2(leaf - .13, .27);
    float edge = max(c.x, c.y);
    wood *= 1. - .45 * (1. - smoothstep(.012, .012 + px, abs(edge))) - .5 * (1. - smoothstep(.006, .006 + px, m));
    if (h > .5) { float bar = 1. - smoothstep(.009, .009 + px, abs(fract(q.x / .12) - .5) * .12); wood = mix(wood * .7, vec3(.72), max(bar, band(q.y, .95, 1.10, px)) * (1. - smoothstep(.03, .08, px))); }
    return mix(wood, vec3(.78, .66, .38), band(m, .05, .085, px) * band(q.y, .92, 1.16, px));
  }
  /** A shop that is shut: a steel roller shutter or folding timber doors. */
  vec3 shut(vec2 q, float h, float px){
    float fade = 1. - smoothstep(.02, .07, px);
    if (h < .55) return vec3(.50, .52, .53) * (1. - fade * .38 * smoothstep(.25, .5, abs(fract(q.y / .09) - .5))) * mix(1., .7, band(q.y, .0, .12, px));
    float f = fract(q.x / .55), g = fract(q.y / 1.05);
    vec3 wood = mix(uAccent[int(h * 7.99)] * .6, vec3(.30, .16, .09), .5);
    float rim = max(step(abs(f - .5), .36) * step(abs(g - .5), .42), 0.), slat = q.y > 1.05 ? .6 + .5 * fract(q.y / .06) : .92;
    return wood * mix(1., slat, rim * fade) * (1. - .6 * (1. - smoothstep(.02, .02 + px, min(f, 1. - f) * .55)));
  }
  /** A lamp on the wall beside a way in. Returns how much of this pixel is lamp and adds its light. */
  vec4 wallLamp(vec2 p, float x, float y, float px){
    vec2 d = p - vec2(x, y);
    gGlow += vec3(1., .74, .42) * uNight * .55 * exp(-dot(d * vec2(1.6, 1.), d) * 1.3) * step(d.y, .5);
    float body = band(d.x, -.07, .07, px) * band(d.y, -.16, .16, px), glass = band(d.x, -.05, .05, px) * band(d.y, -.11, .10, px);
    gGlow += vec3(1.6, 1.2, .75) * glass * uNight;
    return vec4(mix(vec3(.05), vec3(.85, .80, .68), glass), body * (1. - smoothstep(.05, .16, px)));
  }`;
