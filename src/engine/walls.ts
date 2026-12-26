import * as THREE from 'three';
import { picture } from './picture';

/** What walls are made of, seen from the pavement: textures from pipeline/walls.py (scans from Poly Haven), the shops from pipeline/shopart.py, relief, weathering, sills and lamps. */
const names = { uPlaster: 'plaster', uBrick: 'brick', uGranite: 'granite', uSigns: 'shops' } as const;

export function wallTextures() {
  const out: Record<string, { value: THREE.Texture }> = {};
  for (const [u, name] of Object.entries(names)) {
    const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); // until the picture is here
    blank.needsUpdate = true;
    const slot = (out[u] = { value: blank as THREE.Texture });
    if (typeof document !== 'undefined') void picture(`${import.meta.env.BASE_URL}textures/${name}.webp`).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (name === 'shops') t.colorSpace = THREE.SRGBColorSpace;
      slot.value = t;
    }, () => console.warn(`The ${name} texture did not load`));
  }
  return out;
}

export const WALLS = /* glsl */ `
  uniform sampler2D uPlaster, uBrick, uGranite; uniform float uStreet;
  /** How light a material is here and, in gN, its relief. at is in metres along and up the wall. */
  float skin(sampler2D m, vec2 at, float size, float deep, vec3 T, float close){
    vec3 t = texture2D(m, at / size).rgb;
    vec2 s = (t.rg * 2. - 1.) * deep * close;
    gN = normalize(gN + T * s.x + vec3(0., s.y, 0.));
    return 1. + (t.b - .5) * 2. * mix(.45, 1., uStreet);
  }
  /**
   * The bare wall. box is the opening in this bay and p the place in the bay, both in metres.
   * Tropical rain leaves dark growth under the roof edge and streaks below sills, and splashes the foot of the wall.
   */
  vec3 weathered(int st, float va, float seed, vec3 wall, vec2 at, vec2 p, float w, float h, vec4 box, int kind, bool ground_, float top, float start, float px, vec3 T, float ink){
    float near = 1. - smoothstep(.03, .16, px), close = 1. - smoothstep(.006, .03, px);
    float alt = fract(seed * 5.7);
    bool home = st == 8 || st == 9; // owners repaint their houses every few years
    bool stone = (st == 12 && va < 4.) || (st == 11 && va == 3.) || (st == 13 && va == 3.) || st == 17, clad = stone && st != 17, bricks = (st == 8 || st == 9 || st == 16 || st == 7) && ground_ && alt < .22;
    if (bricks) wall = mix(wall, vec3(.40, .17, .11), .85 * ink);
    // From across the street and beyond: slabs of slightly different tone with joints between them, and rain marks from the roof edge
    float far = 1. - smoothstep(.25, 1.1, px);
    if (far > .01 && st != 14 && !home) {
      vec2 slab = clad ? vec2(1.2, .6) : stone ? vec2(1.2, .8) : vec2(w, h), n = at / slab, e = abs(fract(n) - .5) * slab;
      if (stone && !clad) n.x += .5 * mod(floor(n.y), 2.), e.x = abs(fract(n.x) - .5) * slab.x;
      float tone = (h21(floor(n) + floor(seed * 97.)) - .5) * (clad ? .05 : stone ? .17 : .09) * (1. - smoothstep(slab.y * .3, slab.y, px));
      float gap = max(step(slab.x * .5 - max(.012, px * .5), e.x), step(slab.y * .5 - max(.012, px * .5), e.y)) * min(1., .03 / px) * (clad ? .15 : stone ? .30 : .34);
      float run = vnoise(vec2(at.x * 1.3, at.y * .045) + seed * 53.), under = exp(-max(top - at.y, 0.) * .22);
      float mark = smoothstep(.45, .9, run) * (.08 + .20 * under) + (vnoise(at * .11 + seed * 7.) - .5) * .12;
      wall *= 1. + far * ink * (tone - gap - mark * (st == 11 || clad ? .4 : 1.));
    }
    if (near < .01 || st == 14) return wall;
    vec3 before = wall;
    if (bricks) wall *= skin(uBrick, at, 1.5, 1.1, T, close);
    else if (clad) { // polished granite: a fine grain without relief, that mirrors the street at a low angle
      wall *= mix(1., skin(uGranite, at, .9, .05, T, close), .45);
    }
    else if (stone) wall *= skin(uGranite, at, 1.2, .8, T, close);
    else { float k = skin(uPlaster, at, 2.6, .9, T, close); wall *= home ? mix(1., k, .45) : k; }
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
    wall = mix(wall, wall * vec3(.42, .43, .38), clamp(wet, 0., .7) * mix(.5, 1., uStreet) * (st == 11 || home || clad ? .4 : 1.) * ink);
    return mix(before, wall, near);
  }
  /** The foundation of a building on a slope, under its ground floor: blocks of stone below a coping, with stains from the weep holes. deep is in metres below the floor. */
  vec3 plinth(vec3 wall, float u, float deep, float seed, float px, vec3 T, float ink){
    vec3 tone = mix(fract(seed * 9.1) < .5 ? vec3(.40, .38, .34) : vec3(.31, .31, .31), wall, .12);
    float coping = step(deep, .16), far = 1. - smoothstep(.12, .6, px);
    vec2 slab = vec2(.9, .45), n = vec2(u, deep - .16) / slab; n.x += .5 * mod(floor(n.y), 2.);
    vec2 e = (.5 - abs(fract(n) - .5)) * slab;
    float joint = (1. - smoothstep(.008, .008 + px, min(e.x, e.y))) * min(1., .03 / max(px, .001));
    vec3 stone = tone * (1. + far * ((h21(floor(n) + seed * 97.) - .5) * .20 - joint * .32));
    if (px < .16) stone *= mix(1., skin(uGranite, vec2(u, -deep), 1.4, 1., T, 1. - smoothstep(.006, .03, px)), 1. - smoothstep(.03, .16, px));
    float hole = abs(fract(u / 2.7) - .5) * 2.7, run = max(deep - .8, 0.);
    stone *= 1. - far * (.5 * step(length(vec2(hole, deep - .8)), .05) + .35 * step(.8, deep) * exp(-run * 1.3) * smoothstep(.10 + .1 * run, 0., hole));
    stone *= 1. - .35 * smoothstep(.45, .16, deep) * (1. - coping);
    return mix(wall, mix(stone, vec3(.56, .54, .50), coping), ink);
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
  /** The inner side of a shophouse pillar: glazed tiles to waist height, painted render above. */
  vec3 pillar(vec3 q, vec3 wall, float seed, float px){
    vec2 at = vec2(q.z, q.y); wall *= .84 * skin(uPlaster, at, 2.6, 0., vec3(1., 0., 0.), 0.);
    if (q.y > 1.12 || fract(seed * 11.) < .35) return wall;
    vec2 c = fract(at / .15) - .5; float d = length(c), near = 1. - smoothstep(.02, .08, px);
    vec3 a = uAccent[int(seed * 7.99)], tile = mix(vec3(.86, .83, .74), a, .25);
    tile = mix(tile, a * .8, near * (step(abs(d - .3), .05) + step(d, .11))); tile = mix(tile, vec3(.75, .32, .30), near * step(.62, d));
    tile *= 1. - .35 * near * step(.47, max(abs(c.x), abs(c.y)));
    return mix(tile * .9, a * .55, step(1.05, q.y));
  }
  /** Walls of small buildings without a type on record. One storey, whatever the height says. */
  void hutBay(float seed, vec2 id, vec2 p, float w, float top, float ink, float px, inout int kind, inout vec4 box, inout float depth, inout vec3 wall){
    float k = min(top - .9, 3.), way = fract(seed * 3.7); depth = .14;
    if (way < .3) { // rendered, with a steel door here and there and vents under the roof
      if (mod(id.x, 5.) == 1.) { kind = ROLLER; box = vec4(w * .5 - .5, 0., w * .5 + .5, min(k, 2.15)); }
      else if (mod(id.x, 2.) < 1.) { float v = band(p.x, .5, w - .5, px) * band(p.y, k - .5, k, px); wall = mix(wall, slats(wall * .55, p.y, .09, .5, px), v); }
    } else if (way < .6) wall = mix(wall, slats(mix(vec3(.40, .26, .15), vec3(.30, .24, .19), fract(seed * 9.)), p.x, .12, .35, px), ink * step(.12, p.y) * step(p.y, top - .45)); // timber screen
    else if (way < .8) { kind = WINDOW; box = vec4(.05, .12, w - .05, k); } // glass pavilion
    else { kind = WINDOW; box = vec4(w * .28, 1.1, w * .72, min(k, 2.2)); }
  }
  /** A bay of a school. One long side has open corridors, the other classroom windows under a concrete sunshade. Stairs stand out as a column of vents, and short ends are blank with a band of the school's colour. */
  void schoolBay(float seed, vec3 accent, bool corridor, vec2 id, vec2 p, float w, float h, float bays, float L, float y, float top, float ink, float px, inout int kind, inout vec4 box, inout float depth, inout vec3 wall){
    vec3 hue = mix(accent, vec3(dot(accent, vec3(.33))), .22) * .8; float look = fract(seed * 5.3), step_ = floor(8. + 4. * fract(seed * 9.1));
    bool low = top < 5.; // a store, a guard post or a covered way
    if (low) { kind = WINDOW; box = vec4(.5, 1.2, w - .5, 2.2); return; }
    bool stair = bays > 5. && mod(id.x + floor(step_ * .5), step_) < 1.;
    if (L < 15. && !corridor) {
      kind = 0; if (L < 6.) return;
      float stripe = look < .4 ? step(1.2, p.x + id.x * w) * step(p.x + id.x * w, 2.6) : look < .75 ? step(top - 3.2, y) : step(.5, fract(id.y * .5));
      wall = mix(wall, hue, stripe * .85 * ink); return;
    }
    if (stair) { // vents between two fins
      kind = LOUVRE; box = vec4(w * .5 - .75, .5, w * .5 + .75, h - .45); depth = .18; wall = mix(wall, hue, .85 * ink); return;
    }
    if (corridor) {
      kind = CORRIDOR; box = vec4(.16, id.y < .5 ? .02 : 1.08, w - .16, h - .42); depth = id.y < .5 ? 2.6 : 1.9;
      float rail = step(p.y, 1.08) * step(.5, id.y);
      wall = mix(wall, hue, rail * ink * (look < .5 ? .85 : look < .8 ? .85 * step(.5, fract(id.y * .5)) : 0.));
      if (look >= .8) wall *= 1. - .22 * rail * line(fract(p.x / .5) * .5, .25, .05, px); // an open pattern of blocks
      return;
    }
    kind = WINDOW; box = vec4(.3, 1., w - .3, 2.65); depth = .24;
    wall = mix(wall, hue, .8 * ink * step(p.y, 1.) * step(.5, id.y) * step(.55, look));
    float shade = band(p.y, 2.78, 2.96, px) * band(p.x, .1, w - .1, px);
    wall = mix(wall, vec3(.86, .85, .80), shade * ink); wall *= 1. - .3 * band(p.y, 2.65, 2.78, px); // the ledge, and its shadow
    wall *= 1. - .12 * line(min(p.x, w - p.x), 0., .14, px); // columns
  }
  /** What stands on the balcony of a private flat, in front of its glass doors: a piece of wall, blinds, plants, a table with chairs. Made up for each flat. */
  vec3 terraceLife(vec3 view, vec2 q, vec4 box, float k, vec3 wall, float px){
    float wide = box.z - box.x, x = q.x - box.x, fine = 1. - smoothstep(.03, .14, px), side = step(.5, fract(k * 3.7)); if (side > .5) x = wide - x;
    view = mix(view, mix(wall, vec3(.80, .78, .73), .5) * .72, step(x, wide * .24)); // the wall beside the doors
    view = mix(view, vec3(.42, .43, .43), line(x, wide * .24, .045, px)); view = mix(view, vec3(.42, .43, .43), line(q.y, 2.3, .035, px) * step(wide * .24, x));
    if (fract(k * 7.1) < .28) { // roller blinds, let down as far as each family likes
      float low = box.w - .5 - 1.3 * fract(k * 11.3); vec3 cloth = mix(vec3(.62, .55, .43), vec3(.74, .73, .69), step(.5, fract(k * 19.)));
      view = mix(view, cloth * (1. - .12 * step(.5, fract(q.y / .09)) * fine), step(low, q.y)); view *= 1. - .4 * line(q.y, low, .03, px);
    }
    if (fract(k * 13.7) < .55) { // plants in pots
      for (int i = 0; i < 2; i++) {
        float f = fract(k * (17.3 + 9. * float(i))), at = wide * (.14 + .62 * float(i) * f + .06 * f), tall = .7 + .9 * f; if (i == 1 && f < .45) break;
        vec2 d = (vec2(x - at, q.y - tall)) / vec2(.36 + .16 * f, .52 + .2 * f); float leaf = vnoise(vec2(x, q.y) * 13. + k * 90.);
        view = mix(view, mix(vec3(.05, .11, .035), vec3(.17, .29, .09), leaf), step(length(d) + .55 * (leaf - .5), .82));
        view = mix(view, mix(vec3(.42, .21, .13), vec3(.66, .65, .62), step(.5, f)), band(abs(x - at), -1., .17, px) * step(q.y, tall - .32));
      }
    }
    if (fract(k * 23.9) < .4) { // a round table between two chairs
      float a = abs(x - wide * .6); vec3 wood = mix(vec3(.24, .15, .09), vec3(.62, .61, .58), step(.55, fract(k * 29.)));
      float seat = max(line(q.y, .74, .025, px) * step(a, .32), line(a, 0., .025, px) * step(q.y, .74));
      seat = max(seat, max(band(a, .46, .92, px) * band(q.y, .40, .48, px), max(band(a, .86, .92, px) * step(q.y, .92), line(a, .48, .02, px) * step(q.y, .42))));
      view = mix(view, wood, seat);
    }
    return view;
  }
  /** The wall of a landed house: frames and ledges round the windows, and stone, brick, timber or a second colour. Which one a house has is made up. */
  vec3 houseWall(vec3 wall, vec2 id, vec2 p, float w, float h, float u, float y, vec4 box, bool window_, float top, float seed, float rc, float ink, float mid, float fine, float px){
    float look = fract(seed * 7.7) * 5., tone = fract(seed * 17.3); vec3 white = vec3(.88, .87, .83), shaded = wall * .62;
    if (look < 1.) { // a darker ground floor under a white band
      wall = mix(wall, shaded, step(y, h) * .75 * ink); wall = mix(wall, white, band(y, h - .1, h + .16, px) * ink);
    } else if (look < 2.) { // rough stone on the ground floor
      float row = floor(y / .22), at = u / .55 + .37 * row; vec2 g = vec2(fract(at), fract(y / .22)); float one = h21(vec2(floor(at), row) + floor(seed * 90.));
      vec3 stone = mix(vec3(.30, .26, .21), vec3(.42, .40, .36), tone) * (.72 + .5 * mix(.5, one, mid));
      stone *= 1. - .4 * mid * max(1. - smoothstep(.02, .02 + px / .55, min(g.x, 1. - g.x)), 1. - smoothstep(.06, .06 + px / .22, min(g.y, 1. - g.y)));
      wall = mix(wall, stone, step(y, h - .05) * ink);
    } else if (look < 3.) { // upright timber battens beside the windows upstairs
      vec3 wood = mix(vec3(.15, .095, .06), vec3(.27, .18, .115), tone); float slat = fract(u / .13);
      wall = mix(wall, wood * (1. - .55 * step(.68, slat) * fine), step(.5, id.y) * step(2.2, top - y + p.y) * step(.5, mod(id.x + floor(tone * 7.), 2.)) * band(p.y, .12, h - .12, px) * ink);
    } else if (look < 4.) { // brick between the floors
      float row = floor(y / .075); vec2 g = vec2(fract(u / .23 + .5 * mod(row, 2.)), fract(y / .075));
      vec3 brick = vec3(.36, .16, .10) * (.85 + .3 * h21(vec2(floor(u / .23 + .5 * mod(row, 2.)), row))) * (1. + .5 * fine * step(.86, g.y));
      wall = mix(wall, brick, band(y, h - .9, h + .8, px) * step(.3, tone) * ink);
    }
    if (window_) {
      vec4 o = box + vec4(-.11, -.11, .11, .11); float hood = band(p.x, box.x - .28, box.z + .28, px), rim = band(p.x, o.x, o.z, px) * band(p.y, o.y, o.w, px);
      if (look > 3.5 || look < 1.) wall = mix(wall, white, rim * ink);
      wall *= 1. - .34 * hood * band(p.y, box.w, box.w + .16, px) * step(1., look); // the shadow of the ledge over the window
      wall = mix(wall, white, hood * band(p.y, box.w + .16, box.w + .27, px) * ink);
      wall = mix(wall, white * .92, band(p.x, box.x - .1, box.z + .1, px) * band(p.y, box.y - .09, box.y, px) * ink);
      wall *= 1. - .13 * mid * band(p.x, box.x, box.z, .25) * smoothstep(box.y - .8, box.y - .1, p.y) * step(p.y, box.y - .09) * vnoise(vec2(u * 7., 3.));
      if (id.y > .5 && rc > .62 && box.y > .75) { // the outdoor unit of an air conditioner under the sill
        vec2 q = p - vec2(mix(box.x + .5, box.z - .5, step(.8, rc)), box.y - .43), e = abs(q); float far = length(q - vec2(-.13, 0.));
        wall *= 1. - .3 * step(e.x, .44) * step(abs(q.y + .06), .33);
        vec3 unit = vec3(.74, .74, .71) * (1. - .55 * step(far, .21) * (.7 + .3 * step(.5, fract(far * 22.)) * fine)); wall = mix(wall, unit, band(e.x, -1., .39, px) * band(e.y, -1., .27, px) * ink);
      }
    }
    wall *= 1. - .22 * mid * (1. - smoothstep(.05, .5, y)); // splashed by rain at the foot
    return wall;
  }
  /** A lamp on the wall beside a way in. Returns how much of this pixel is lamp and adds its light. */
  vec4 wallLamp(vec2 p, float x, float y, float px){
    vec2 d = p - vec2(x, y);
    gGlow += vec3(1., .74, .42) * uNight * .55 * exp(-dot(d * vec2(1.6, 1.), d) * 1.3) * step(d.y, .5);
    float body = band(d.x, -.07, .07, px) * band(d.y, -.16, .16, px), glass = band(d.x, -.05, .05, px) * band(d.y, -.11, .10, px);
    gGlow += vec3(1.6, 1.2, .75) * glass * uNight;
    return vec4(mix(vec3(.05), vec3(.85, .80, .68), glass), body * (1. - smoothstep(.05, .16, px)));
  }`;
