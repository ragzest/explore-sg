/**
 * How the walls of HDB blocks are divided into homes. The wall shader and the things that stick out of the wall (estate.ts)
 * both use these rules, so an air conditioner hangs below a real window. Keep the two versions here in step.
 *
 * Each home takes a few bays: living room, bedrooms, bathroom, service yard. Neighbours are mirrored, as in real blocks.
 * The number of bays follows the block's commonest flat type on record. The layout itself is an estimate.
 */
export const ROOM = { LIVING: 1, BED: 2, YARD: 3, BATH: 4 } as const;
/** Bays per home for each flat type: unknown, one or two-room, three, four, five, executive. */
const BAYS = [4, 2, 3, 4, 5, 6];
export const FLOOR = 2.8, GROUND = 3.6;
export const bayWidth = (style: number) => (style === 1 ? 3.3 : 3);
/** Bays to skip at the start of a wall, so that repeated short walls do not all begin with a living room. */
export const shift = (span: number, seed: number) => (Math.floor(span * 1.7) + Math.floor(seed / 51)) % 12;

export function room(flat: number, bay: number) {
  const n = BAYS[flat] ?? 4, home = Math.floor(bay / n), k = home % 2 ? n - 1 - (bay % n) : bay % n;
  if (k === 0 || (n === 6 && k === 1)) return ROOM.LIVING;
  if (k === n - 1) return ROOM.YARD;
  return (n === 5 && k === 2) || (n === 6 && k === 3) ? ROOM.BATH : ROOM.BED;
}
/** Left, sill, right and head of the opening, in metres within the bay. */
export function opening(style: number, type: number, w: number): [number, number, number, number] {
  const c = w / 2;
  if (type === ROOM.BATH) return [c - 0.3, 1.5, c + 0.3, 2.2];
  if (type === ROOM.YARD) return style === 4 ? [c - 0.6, 1.1, c + 0.6, 2.4] : [0.3, 0.95, w - 0.3, 2.55];
  if (type === ROOM.LIVING) return style === 4 ? [0.2, 0.3, w - 0.2, 2.5] : style === 3 ? [0.25, 0.5, w - 0.25, 2.4] : [c - 1.15, 0.95, c + 1.15, 2.35];
  return style === 4 ? [c - 0.95, 0.6, c + 0.95, 2.45] : style === 3 ? [c - 1.05, 0.75, c + 1.05, 2.35] : [c - 0.8, 0.95, c + 0.8, 2.3];
}
/** On the lift side: 0 an open corridor, 1 a stair and lift bay, 2 homes. Later blocks have corridors only in stretches. */
export function lobbySide(style: number, bay: number) {
  if (style === 1) return bay % 11 === 5 ? 1 : 0;
  if (style !== 2) return 2;
  return bay % 7 === 3 ? 1 : Math.floor(bay / 7) % 2 ? 2 : 0;
}
/** Some slabs of the 1980s and 1990s are painted one strong colour from end to end, with pale floor bands, cream blank ends and sunshades in a second colour, like Block 717 in Tampines. */
export const bold = (style: number, tint: number) => (style === 2 || style === 3) && (tint * 23.7) % 1 < 0.2;

export const HDB = /* glsl */ `
  bool hdbBold(int st, float tint){ return (st == 2 || st == 3) && fract(tint * 23.7) < .2; }
  int hdbRoom(float kind, float bay){
    float n = kind < .5 ? 4. : kind < 5.5 ? kind + 1. : 4., home = floor(bay / n), k = bay - home * n;
    if (mod(home, 2.) > .5) k = n - 1. - k;
    if (k < .5 || (n > 5.5 && k < 1.5)) return 1;
    if (k > n - 1.5) return 3;
    return (abs(n - 5.) < .5 && abs(k - 2.) < .5) || (n > 5.5 && abs(k - 3.) < .5) ? 4 : 2;
  }
  vec4 hdbOpening(int st, int type, float w){
    float c = w * .5;
    if (type == 4) return vec4(c - .3, 1.5, c + .3, 2.2);
    if (type == 3) return st == 4 ? vec4(c - .6, 1.1, c + .6, 2.4) : vec4(.3, .95, w - .3, 2.55);
    if (type == 1) return st == 4 ? vec4(.2, .3, w - .2, 2.5) : st == 3 ? vec4(.25, .5, w - .25, 2.4) : vec4(c - 1.15, .95, c + 1.15, 2.35);
    return st == 4 ? vec4(c - .95, .6, c + .95, 2.45) : st == 3 ? vec4(c - 1.05, .75, c + 1.05, 2.35) : vec4(c - .8, .95, c + .8, 2.3);
  }
  int lobbySide(int st, float bay){
    if (st == 1) return mod(bay, 11.) == 5. ? 1 : 0;
    if (st != 2) return 2;
    return mod(bay, 7.) == 3. ? 1 : mod(floor(bay / 7.), 2.) > .5 ? 2 : 0;
  }
  /**
   * Paint between two coats: panels that dried differently, rain streaks below every slab, stains under air conditioners, bleaching towards the top.
   * p is the place in the bay and id the bay and floor. Blocks are repainted every few years, so how dirty one is does not follow its age.
   */
  vec3 aged(vec3 wall, int st, int role, int type, vec2 at, vec2 p, vec2 id, float w, float h, float top, float seed, float px){
    float dirt = mix(.35, 1., fract(seed * 13.7)), mid = 1. - smoothstep(.10, .5, px), fine = 1. - smoothstep(.04, .16, px);
    wall = mix(wall, vec3(dot(wall, vec3(.33))) * .85 + .15, .16 * dirt * smoothstep(.2, 1., at.y / top));
    wall *= 1. + mid * .07 * (h21(id + seed * 91.) - .5);
    float below = h - p.y, run = vnoise(vec2(at.x * 4.3, id.y * 7.1 + below * .25) + seed * 57.), thin = vnoise(vec2(at.x * 17., id.y * 3.7 + below * .4) + seed * 23.);
    float wet = smoothstep(.48, .92, run) * exp(-below * .85) * .50 + smoothstep(.55, .95, thin) * exp(-below * 1.7) * .32 * fine;
    if (role == 2) { // the blank ends catch the weather: long streaks from the roof down
      float far_ = vnoise(vec2(at.x * 1.7, at.y * .05) + seed * 71.);
      wet += smoothstep(.45, .85, far_) * (.10 + .26 * smoothstep(12., 0., top - at.y)) * (.7 + .5 * vnoise(at * vec2(6., .5)));
    }
    float x = p.x - w * .5 - (mod(id.x, 2.) > .5 ? .25 : -.25), under = (st == 3 ? .75 : .95) - .78 - p.y;
    if (type == 2 && st < 4) wet += step(0., under) * exp(-under * .9) * smoothstep(.34, .05, abs(x + .12 * (vnoise(vec2(at.y * 2., id.x)) - .5))) * step(.3, h21(id + seed * 7.)) * .42;
    wall = mix(wall, wall * mix(vec3(.40, .40, .36), vec3(.46, .36, .26), step(.7, h21(id.yx + seed * 3.)) * .6), clamp(wet * dirt * 1.5, 0., .7) * mid);
    return wall;
  }
  /** The wall of a home along an open corridor, 'wide' metres of it: a door behind its steel gate, the unit number, a window with a grille. d is the home's own number. */
  vec3 landing(vec2 p, float wide, float d, vec3 wall, float px){
    float fine = 1. - smoothstep(.012, .05, px), k = fract(d * 17.), g = fract(d * 29.), m = fract(d * 41.);
    vec3 v = wall, dark = vec3(.10, .09, .08);
    float x = p.x - 1.;
    if (abs(x) < .53 && p.y < 2.14) {
      v = vec3(.50, .49, .46);
      if (abs(x) < .46 && p.y < 2.08) {
        vec3 wood = k < .34 ? vec3(.22, .125, .075) : k < .60 ? vec3(.34, .205, .12) : k < .76 ? vec3(.56, .52, .45) : k < .90 ? vec3(.21, .21, .22) : vec3(.36, .13, .095);
        v = wood * mix(1., .86 + .28 * vnoise(p * vec2(26., 2.2) + d * 60.), fine);
        v *= 1. - .4 * fine * max(line(abs(x), .27, .012, px), max(line(p.y, 1.05, .014, px), line(p.y, 1.86, .014, px)) * step(abs(x), .27));
        if (m < .13) { v = vec3(.20, .15, .10) * (.5 + p.y * .3); gGlow += vec3(1., .74, .45) * uNight * .55; } // left open
        if (m > .86) { float r = abs(x) + abs(p.y - 1.55); v = mix(v, mix(vec3(.62, .07, .05), vec3(.80, .58, .20), step(abs(r - .10), .02) * fine), step(r, .17)); } // a red paper for luck
        if (g < .84) {
          vec3 steel = g < .30 ? vec3(.66, .66, .63) : g < .58 ? vec3(.07, .07, .075) : g < .72 ? vec3(.27, .20, .13) : vec3(.40, .42, .43);
          float bars = max(line(fract(p.x / .115) * .115, .0575, .016, px), max(line(p.y, 1.02, .05, px), max(line(p.y, 2.04, .05, px), line(abs(x), .43, .045, px))));
          if (g > .44) bars = max(bars, line(fract((p.y + abs(x)) / .46) * .46, .23, .014, px));
          v = mix(v, steel, max(bars, .16 * (1. - fine)));
        }
      }
    }
    // Unit number, and a pipe under the ceiling
    v = mix(v, mix(vec3(.88), vec3(.12, .14, .18), step(abs(p.y - 1.86), .032) * step(abs(p.x - 1.76), .085) * step(.35, fract(p.x * 23.)) * fine), step(abs(p.x - 1.76), .13) * step(abs(p.y - 1.86), .062));
    v = mix(v, vec3(.62, .63, .62), line(p.y, 2.44, .045, px));
    float l = 2.05, r = wide - .45;
    if (p.x > l - .05 && p.x < r + .05 && p.y > .9 && p.y < 2.2) {
      v = vec3(.74, .75, .74);
      if (p.x > l && p.x < r && p.y > .95 && p.y < 2.15) {
        float drawn = step(.35, k), fold = .82 + .18 * sin(p.x * 34. + d * 40.), slat = fract(p.y / .13);
        v = g < .45 ? mix(vec3(.13, .16, .17), vec3(.52, .57, .58), smoothstep(.1, .9, slat) * .8) : mix(vec3(.09, .11, .12), mix(vec3(.62, .58, .50), vec3(.42, .47, .52), step(.7, m)) * fold, drawn * .85);
        gGlow += vec3(1., .75, .45) * uNight * step(.55, fract(d * 7.)) * .5;
        float n = max(2., floor((r - l) / .75 + .5)), bars = max(line(fract((p.x - l) / (r - l) * n) * (r - l) / n, 0., .035, px), line(p.y, 1.80, .03, px));
        v = mix(v, vec3(.70, .71, .71), bars);
        if (m > .25) v = mix(v, m > .6 ? vec3(.72, .72, .69) : dark, max(line(fract(p.x / .125) * .125, .0625, .011, px), line(fract(p.y / .4) * .4, .2, .013, px)) * .9);
      }
    }
    return v;
  }
  /** A stair bay seen from outside: a landing and a flight behind vent blocks, concrete fins, or a parapet with a rail, one kind for each block. x is from the middle of the bay. */
  vec3 stairwell(vec2 p, vec4 box, float floor_, float seed, vec3 wall, float px){
    float way = mod(floor_, 2.) < .5 ? 1. : -1., rise = p.y - .3 - (way * p.x + .85) * .95, half_ = (box.z - box.x) * .5;
    // Behind: a wall, the underside of the flight in shadow, its edge, and a tube light
    vec3 v = vec3(.50, .49, .46) * mix(.55, .85, smoothstep(.3, 2.5, p.y));
    v = mix(v, vec3(.20, .195, .185), step(abs(rise - .1), .16)); v = mix(v, vec3(.26), step(rise, -.06) * .6);
    gGlow += vec3(.95, 1., .92) * v * uNight * .55;
    float k = fract(seed * 31.7), bar;
    if (k < .4) { vec2 f = abs(fract(vec2(p.x / .22, p.y / .22)) - .5) * .22; bar = 1. - smoothstep(.078, .078 + px, max(f.x, f.y)); bar = 1. - bar; bar = mix(bar, .5, smoothstep(.10, .25, px)); }
    else if (k < .72) { float f = abs(fract(p.y / .24) - .5) * .24; bar = mix(smoothstep(.062, .062 + px, f), .45, smoothstep(.10, .25, px)); }
    else { bar = 1. - smoothstep(1.12, 1.12 + px, p.y); bar = max(bar, max(line(p.y, 1.3, .025, px), line(abs(p.x), half_, .04, px))); }
    vec3 cast_ = mix(wall, vec3(.86, .85, .81), .7);
    v = mix(v, cast_, bar); gGlow *= 1. - bar;
    return v;
  }
  /** A second colour on blocks that are not painted boldly, one design for each street: x how strong the accent is, y how strong the second colour. role 2 is a blank end, u metres along it. */
  vec2 hdbSecond(float tint, int role, vec2 id, vec2 p, float bay, float u, float L, float top, float y, float px){
    float k = floor(fract(tint * 17.9) * 5.);
    if (role == 2) { // blank ends: the accent from edge to edge with two stripes, or a band at the head
      if (k == 1. || k == 3.) return vec2(.85, .9 * band(abs(u - L * .5), L * .30, L * .30 + .7, px));
      return vec2(k == 2. ? .8 * step(top - 9.5, y) : k == 4. ? .5 : 0., 0.);
    }
    if (top > 78.) { // tall new blocks: a fin in the second colour, a belt every eleven floors, and a tint that starts higher in some columns than in others
      float from = floor(h21(vec2(floor(bay / 4.), floor(tint * 97.))) * 5.) * 6.;
      return vec2(mod(id.y, 11.) > 9.5 ? .7 : id.y > from ? .30 : 0., mod(bay, 9.) < .5 ? .65 : 0.);
    }
    if (k == 0.) { float r = mod(floor(bay / 2.), 5.); return vec2(r < .5 ? .5 : r > 2.5 && r < 3.5 ? .22 : 0., 0.); }
    if (k == 1.) return vec2(0., .9 * step(mod(bay, 4.), .5) * band(p.x, -.1, .55, px));
    if (k == 2.) return vec2(id.y < 3. ? .5 : 0., y > top - 9.5 ? .55 : 0.);
    if (k == 3.) return vec2(0., .75 * step(mod(id.y, 3.), .5) * (1. - smoothstep(.92, .92 + px, p.y)));
    return vec2(0., k == 4. ? .6 * step(mod(floor(bay / 4.), 3.), .5) : 0.);
  }
  /** The service yard behind its opening, b as in hdbOpening(): tiles, a kitchen door or window, a washing machine, and clothes on a pole. d is the home's own number. */
  vec3 yard(vec2 q, vec4 b, float d, vec3 wall, float px){
    float wide = b.z - b.x, x = q.x - b.x, fine = 1. - smoothstep(.02, .07, px);
    if (fract(d * 13.) > .5) x = wide - x;
    vec2 tile = abs(fract(vec2(x, q.y) / .2) - .5);
    vec3 v = mix(wall, vec3(.70, .70, .66), .6) * .62; v *= 1. - .16 * fine * step(.46, max(tile.x, tile.y));
    float door = wide - 1.05;
    if (x > door && x < door + .85 && q.y < 2.1) { // the kitchen, lit after dark in some homes
      v = mix(vec3(.10, .11, .11), vec3(.42, .43, .42), .5 * step(q.y, 1.15)); v = mix(v, vec3(.60, .61, .60), max(line(x, door + .02, .04, px), max(line(x, door + .83, .04, px), line(q.y, 1.15, .05, px))));
      gGlow += vec3(1., .9, .72) * uNight * step(.6, fract(d * 7.)) * step(1.15, q.y) * .5;
    }
    if (fract(d * 5.) < .7) { // a washing machine or a shelf, whose top shows over the wall
      float m = abs(x - .42); if (m < .31 && q.y < 1.18) v = vec3(.58, .59, .59) * (1. - .35 * fine * line(q.y, 1.08, .02, px));
      if (fract(d * 11.) < .5 && m < .14 && q.y > 1.18 && q.y < 1.42) v = mix(vec3(.10, .28, .42), vec3(.55, .20, .12), step(.5, fract(d * 19.)));
    }
    if (fract(d * 3.) < .62) {
      float n = floor(x / .46), h = h21(vec2(n, d * 90.)), c = (fract(x / .46) - .5) * .46, below = 2.18 - q.y, sort = fract(h * 7.), long_ = sort < .45 ? .66 : sort < .75 ? .92 : .72;
      float half_ = sort < .45 ? (below < .20 ? .21 - .25 * abs(below - .08) : .145) : sort < .75 ? .13 : .19;
      float on = step(abs(c), half_) * step(0., below) * step(below, long_) * step(.18, fract(h * 23.));
      if (sort < .45) on *= step(.055, length(vec2(c, below)));                       // a shirt has a neck,
      else if (sort < .75) on *= 1. - step(abs(c), .018) * step(.22, below);        // trousers have two legs, and the rest are towels
      float dye = fract(h * 41.);
      vec3 cloth = dye < .30 ? vec3(.62, .61, .58) : dye < .45 ? vec3(.055, .065, .10) : dye < .58 ? vec3(.12, .20, .34) : dye < .68 ? vec3(.42, .10, .09) : dye < .78 ? vec3(.33, .42, .46) : dye < .88 ? vec3(.50, .36, .28) : vec3(.18, .30, .22);
      if (sort > .75) cloth *= 1. - .3 * step(.5, fract(below / .16)) * step(.5, fract(h * 61.));
      v = mix(v, cloth * (.86 + .22 * sin(c * 62. + h * 30.)), on * fine + .35 * (1. - fine) * step(0., below) * step(below, .8));
      v = mix(v, vec3(.66, .60, .46), line(q.y, 2.2, .025, px));
    }
    return v;
  }
  /** Where a precinct puts its accent colour: whole columns of rooms, bands of floors, or frames. The scheme is shared by a street. */
  float hdbAccent(int st, int type, float scheme, float floor_, float home){
    if (scheme < 1.) return type == 1 ? .85 : 0.;
    if (scheme < 2.) return type == 3 || type == 4 ? .8 : 0.;
    if (scheme < 3.) return mod(home, 3.) < 1. ? .7 : 0.;
    return type == 2 && st > 1 ? .45 : 0.;
  }`;
