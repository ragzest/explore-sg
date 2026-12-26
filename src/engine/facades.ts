import * as THREE from 'three';
import { CITY } from './facades-city';
import { TERRA, patch } from './materials';
import { HDB } from './facades-hdb';
import { SEEN_GLSL } from './seen';
import { TERRACE } from './facades-terrace';
import { TRADES } from './trades';
import { WALLS, wallTextures } from './walls';

/**
 * Buildings are plain walls. The fragment shader gives them depth: each wall is divided into bays, each bay has an
 * opening, and the view ray is followed into that opening to the glass, corridor, balcony or shop behind it.
 * Style numbers match STYLE in schema.ts, face numbers match FACE in solids.ts.
 */
const CULL = `if (uShow[int(aInfo.x + .5)] < .5) gl_Position = vec4(0., 0., 2., 1.);`;

const VERT_PARS = /* glsl */ `
  attribute vec4 aInfo, aWall, aStyle, aTone; attribute vec2 aSpan;
  uniform float uShow[14]; uniform vec3 uCat[14]; uniform float uData, uDataKind, uGlass; uniform vec3 uRamp[5], uTypeCol[14], uSourceCol[6];
  varying vec3 vBase, vWorldN, vWp; varying vec4 vW; flat varying vec4 vStyle; flat varying vec4 vMeta; varying float vSpan; flat varying float vFloor;
  vec3 ramp(float t){ t = clamp(t, 0., 1.) * 4.; int i = int(min(floor(t), 3.)); return mix(uRamp[i], uRamp[i+1], t - float(i)); }`;

const VERT = /* glsl */ `
  int cat = int(aInfo.x + .5);
  // The miniature leans on its pastel palette, the realistic view on the building's own colour
  vec3 c = mix(uCat[cat] * (.93 + .12 * min(aWall.z, 1.)), aTone.rgb / 255., mix(.62, 1., uGlass));
  if (uData > .001) {
    vec3 none = vec3(.80, .82, .83), d = none;
    if (uDataKind < .5) { if (aInfo.y > 0.) d = ramp((aInfo.y - 60.) / 60.); }
    else if (uDataKind < 1.5) d = ramp((aInfo.z - 1.) / 44.);
    else if (uDataKind < 2.5) d = uTypeCol[cat];
    else d = uSourceCol[int(aInfo.w + .5)];
    c = mix(c, d, uData);
  }
  vBase = c; vStyle = aStyle; vMeta = vec4(aInfo.x, aInfo.y, aSpan.y, aTone.w); vSpan = aSpan.x; vFloor = aWall.w;
  vW = vec4(aWall.x, position.y - aWall.w, aWall.y, aWall.z);
  vWorldN = normal; vWp = (modelMatrix * vec4(transformed, 1.)).xyz;`;

const FRAG_PARS = /* glsl */ `${TERRA}
  uniform float uNight, uData, uGlass; uniform vec3 uSky, uAccent[8], uSunDir; uniform sampler2D uSigns, uTrades;
  varying vec3 vBase, vWorldN, vWp; varying vec4 vW; flat varying vec4 vStyle; flat varying vec4 vMeta; varying float vSpan; flat varying float vFloor;
  // Results: emitted light, surface normal, direct sun, ambient light
  vec3 gGlow, gN; float gSun, gAo;
  // The ray, in wall axes: x along the wall, y up, z into the building. sR is towards the sun.
  vec3 rD, sR;

  #define WINDOW 1
  #define CORRIDOR 2
  #define BALCONY 3
  #define SHOP 4
  #define DECK 5
  #define CURTAIN 6
  #define ROLLER 7
  #define LOUVRE 8

  /** Follows the ray from p into a box. Gives the point it meets and which face: 0 back, 1 left, 2 right, 3 floor, 4 ceiling. */
  int enter(vec2 p, vec4 box, float depth, out vec3 q){
    float tx = rD.x > 0. ? (box.z - p.x) / max(rD.x, 1e-4) : (box.x - p.x) / min(rD.x, -1e-4);
    float ty = rD.y > 0. ? (box.w - p.y) / max(rD.y, 1e-4) : (box.y - p.y) / min(rD.y, -1e-4);
    float tz = depth / max(rD.z, 1e-3), t = min(tz, min(tx, ty));
    q = vec3(p + rD.xy * t, rD.z * t);
    return t == tz ? 0 : t == tx ? (rD.x > 0. ? 2 : 1) : (rD.y > 0. ? 4 : 3);
  }
  /** Is a point at depth q.z inside an opening reached by the sun? */
  float sunny(vec3 q, vec4 box){
    if (sR.z < .02) return 0.;
    vec2 o = q.xy + sR.xy * q.z / sR.z;
    float s = .02 + q.z * .03;
    return smoothstep(box.x - s, box.x + s, o.x) * (1. - smoothstep(box.z - s, box.z + s, o.x)) * smoothstep(box.y - s, box.y + s, o.y) * (1. - smoothstep(box.w - s, box.w + s, o.y));
  }
  vec3 skyIn(vec3 r){
    vec3 up = mix(uSky, uSky * vec3(.42, .62, .92), smoothstep(0., .7, r.y));
    up += .16 * (1. - uNight) * smoothstep(.45, .8, vnoise(r.xz / max(r.y + .25, .1) * 2.2)) * step(0., r.y);
    return mix(uSky * vec3(.42, .46, .44), up, smoothstep(-.06, .05, r.y));
  }
  /** What a wall of glass mirrors from far away: sky with clouds, and below the horizon the towers around, each pane tilted a little differently. */
  vec3 cityIn(vec3 r, float seed){
    float turn = atan(r.x, r.z) * 9., roofs = -.12 + .30 * h21(vec2(floor(turn), floor(seed * 91.))) * h21(vec2(floor(turn * .37), 3.));
    vec3 blocks = uSky * mix(vec3(.18, .27, .36), vec3(.42, .52, .60), h21(vec2(floor(turn), 7.)));
    return mix(skyIn(vec3(r.x, max(r.y, -.1) + .22, r.z)), blocks * (1. + .8 * clamp(r.y, -.5, 0.)), 1. - smoothstep(roofs - .05, roofs + .05, r.y));
  }
  /** Colour of the glass of an office tower. Which tower has which is made up, unless its colour is on record. */
  vec3 glassOf(float seed){
    float k = fract(seed * 7.7) * 6.;
    return k < 1. ? vec3(.62, .86, 1.12) : k < 2. ? vec3(.60, .96, .94) : k < 3. ? vec3(1.10, 1.14, 1.18) : k < 4. ? vec3(.30, .46, .66) : k < 5. ? vec3(.92, .80, .62) : vec3(.40, .62, .62);
  }
  /** How bright a floor of an office is lit in the evening: from a quarter to two thirds of the floors of a tower, mostly several in a row. */
  float evening(float floor_, float seed){
    float way = floor(seed * 251.), share = .24 + .40 * fract(seed * 43.), few = h21(vec2(floor(floor_ / 2.), way)), one = h21(vec2(floor_, way + 9.));
    return step(1. - share, few * .4 + one * .6 + (one - .5) * .25) * (.35 + .65 * fract(one * 23.));
  }
  /** Whether the room behind this window has its light on, how bright it is, and its colour. Set for each window by rooms(). */
  float lampOn_ = 0.; vec3 lampHue = vec3(1.);
  void rooms(int st, vec2 id, float r, float seed){
    float a = fract(r * 17.31), b = fract(r * 57.7), cool = step(.72, fract(r * 41.));
    if (st == 11 || st == 12) {
      // Offices after hours: whole floors are lit, but for a tenant's stretch here and there that has gone home
      float way = floor(seed * 251.), f = h21(vec2(id.y, way)), t = h21(vec2(floor(id.x / (6. + floor(f * 7.))), id.y * 3. + way));
      lampOn_ = evening(id.y, seed) * step(.22, t) * step(.05, a) * (.8 + .2 * b) + step(.975, a) * .4; cool = step(.55, h21(vec2(floor(id.y / 3.), way + 5.)));
    } else {
      // Homes: about a third, from a reading lamp or a television to a bright kitchen
      lampOn_ = step(.68, a) * (.18 + .82 * b * b);
    }
    lampHue = mix(vec3(1., .70, .36), vec3(.86, .93, 1.), cool);
  }
  /** Glass over a dim room, with curtains in some and lights in others after dark. */
  vec3 pane(vec2 q, vec4 box, float h, float strength, vec3 T){
    vec3 V = normalize(vWp - cameraPosition), n = normalize(vWorldN + (h - .5) * .03 * T + vec3(0., (fract(h * 7.) - .5) * .02, 0.));
    vec3 r = reflect(V, n);
    float f = strength + (1. - strength) * pow(1. - abs(dot(V, n)), 4.);
    vec2 g = (q - box.xy) / (box.zw - box.xy);
    vec3 room = mix(vec3(.035, .042, .048), vec3(.09, .085, .075), g.y);
    float side = fract(h * 13.), drawn = step(.45, h) * smoothstep(.02, .0, side < .5 ? g.x - .2 - .5 * fract(h * 5.) : .8 - .5 * fract(h * 5.) - g.x);
    vec3 cloth = mix(vec3(.62, .58, .50), vec3(.45, .50, .52), fract(h * 29.)) * (.75 + .25 * sin(q.x * 38.));
    room = mix(room, cloth * .55, drawn);
    gGlow += lampHue * lampOn_ * uNight * (.55 + .5 * g.y) * (1. - .45 * drawn);
    return mix(room, skyIn(r), f);
  }
  float line(float x, float at, float half_, float w){ return 1. - smoothstep(half_, half_ + w, abs(x - at)); }

  /** Lines of the lots along all four sides of a car park deck: "half_" is half its size. Cars are put in them by park() in estate.ts. */
  float lots(vec2 at, vec2 half_, float w){
    vec2 in_ = half_ - abs(at); bool ends = in_.x < in_.y;
    float rim = ends ? in_.x : in_.y, size = ends ? half_.y : half_.x, along = ends ? at.y * sign(at.x) : -at.x * sign(at.y), d = along + size - 5.25;
    if (d < -.1 || rim > 5.1 || d > floor((size * 2. - 12.5) / 2.5 + 1.) * 2.5 + .1) return 0.;
    return (1. - smoothstep(.05, .05 + w, abs(fract(d / 2.5 + .5) - .5) * 2.5)) * (1. - smoothstep(5., 5. + w, rim)) * (1. - smoothstep(.12, .5, w));
  }
  vec3 paint(float h){
    int i = int(h * 7.99);
    return i == 0 ? vec3(.52, .05, .05) : i == 1 ? vec3(.03, .20, .11) : i == 2 ? vec3(.03, .08, .24) : i == 3 ? vec3(.90, .88, .82) : i == 4 ? vec3(.86, .55, .08) : i == 5 ? vec3(.03, .27, .30) : i == 6 ? vec3(.05, .05, .055) : vec3(.72, .24, .06);
  }
  /** Part of the picture of shops from pipeline/shopart.py. band_: 0 signs, 1 backs of shops, 2 goods in front. at runs from 0 to 1, y up, wide is the size of a pixel in it. */
  vec4 shopArt(float slot, int band_, vec2 at, vec2 wide){
    vec2 cell = band_ == 0 ? vec2(0., 60.) : band_ == 1 ? vec2(360., 168.) : vec2(1368., 72.);
    vec2 size = vec2(256., cell.y), rim = min(max(wide, 1. / size) * .6, .2);
    vec2 px_ = (vec2(mod(slot, 8.), floor(slot / 8.)) + clamp(vec2(at.x, 1. - at.y), rim, 1. - rim)) * size + vec2(0., cell.x);
    vec2 g = min(wide * size, 12.) / vec2(2048., 1800.);
    return textureGrad(uSigns, vec2(px_.x / 2048., 1. - px_.y / 1800.), vec2(g.x, 0.), vec2(0., g.y));
  }
  /** What the shop in bay x of a wall sells, and a number from 0 to 1 of its own. Depends on the building, the number of the wall, the way it faces and its length. In whole numbers, so that pipeline/city/shopfronts.py works out the same. */
  float tradeOf(int st, float x, float seed, float bays, out float own){
    int s = int(seed * 255. + .5), b = int(bays) + (vWorldN.x * .8 + vWorldN.z * .6 > 0. ? 7 : 0) + (vWorldN.z * .8 - vWorldN.x * .6 > 0. ? 16 : 0) + int(vSpan * 2. + .01) * 3 + int(vMeta.w + .5) * 37 % 61, many = st == 13 ? 16 : 32, slot = (s * 13 + b * 5 + int(x) * (5 + s * 7 % 5 * 2) + many * 64) % many;
    own = (float((s * 37 + b * 11 + int(x) * 61 + 6464) % 101) + .5) / 101.;
    return float(slot + (st == 13 ? 32 : 0));
  }
  /** The same, unless it is on record what the shop there sells: see trades.ts. w is the width of a bay, and u where this pixel is along the wall. */
  bool gNamed;
  float tradeAt(int st, float x, float w, float u, float seed, float bays, out float own){
    float made = tradeOf(st, x, seed, bays, own);
    vec2 middle = vWp.xz + vec2(vWorldN.z, -vWorldN.x) * ((x + .5) * w - u);
    float real = floor(textureLod(uTrades, middle / 1024., 0.).r * 255. + .5);
    gNamed = real > .5;
    return gNamed ? real - 1. : made;
  }
  /** The sign of a shop without a name on record: the plain word for its trade, in colours of its own. ink is how much of this pixel is letters, up runs from 0 to 1. */
  vec3 signPaint(float ink, float own, float slot, float up){
    const vec3 board_[16] = vec3[16](vec3(.462, .015, .012), vec3(.462, .015, .012), vec3(.012, .068, .305), vec3(.009, .138, .045), vec3(.896, .863, .768), vec3(.871, .533, .025), vec3(.694, .141, .012), vec3(.896, .863, .768), vec3(.159, .012, .016), vec3(.006, .168, .188), vec3(.896, .863, .768), vec3(.012, .012, .010), vec3(.019, .032, .025), vec3(.147, .068, .030), vec3(.815, .761, .644), vec3(.018, .030, .047));
    const vec3 letters_[16] = vec3[16](vec3(1.000, 1.000, 1.000), vec3(.922, .638, .042), vec3(1.000, 1.000, 1.000), vec3(1.000, 1.000, 1.000), vec3(.462, .015, .012), vec3(.366, .012, .009), vec3(1.000, 1.000, 1.000), vec3(.012, .068, .305), vec3(.896, .694, .254), vec3(1.000, 1.000, 1.000), vec3(.009, .138, .045), vec3(.871, .533, .025), vec3(.863, .791, .631), vec3(.922, .839, .672), vec3(.025, .019, .014), vec3(.896, .863, .768));
    int i = int(mod(floor(own * 101.) * 7. + slot * 5., 16.));
    return mix(board_[i] * (.93 + .12 * up), letters_[i], pow(ink, .4545));
  }
  /** Trades that go by their number in shopart.py: open to the street without glass, and with goods along the side walls. */
  bool openShop(float slot){ return slot < 32. && (2179343265u >> uint(slot) & 1u) == 1u; }
  bool stocked(float slot){ return ((slot < 32. ? 3063513766u : 21551u) >> uint(mod(slot, 32.)) & 1u) == 1u; }
  /** And where people sit down to eat or drink. */
  bool eats(float slot){ return ((slot < 32. ? 155590913u : 192u) >> uint(mod(slot, 32.)) & 1u) == 1u; }
  /**
   * Round tables with four stools each, and people at some of them, in two rows from front to back. x is where the ray enters, y its height above
   * the floor, and depth how far it gets. Returns the colour, and how deep that is or 0.
   */
  vec4 tables(float x, float y, float depth, float w, float door, float slot, float h, float px){
    const float WIDE = 1.75, DEEP_ = 1.7, FIRST = 1.15;
    vec4 got = vec4(0., 0., 0., depth); vec2 per = rD.xy / max(rD.z, 1e-3); float n = max(1., floor((w - .5) / WIDE)), edge = (w - n * WIDE) * .5;
    vec3 top_ = fract(h * 5.) < .4 ? vec3(.78, .77, .72) : fract(h * 5.) < .7 ? vec3(.40, .25, .14) : vec3(.70, .62, .50), stool = uAccent[int(fract(h * 11.) * 7.99)] * .8;
    for (int k = 1; k >= 0; k--) {                     // someone behind the table, drawn flat, then the leg of the table
      float z = FIRST + float(k) * DEEP_, a = x + per.x * (z + .5) - edge, b = y + per.y * (z + .5), i = floor(a / WIDE);
      if (z + .5 < got.w && i >= 0. && i < n && b > 0. && b < 1.35 && abs(edge + (i + .5) * WIDE - door) > .9 && h21(vec2(i + h * 70., float(k))) < .62) {
        vec4 g = shopArt(slot, 2, vec2((mod(i + floor(h * 40.) + float(k), 2.) + fract(a / WIDE)) * .5, b / 1.35), px / vec2(WIDE * 2., 1.35));
        if (g.a > .5) got = vec4(g.rgb, z + .5);
      }
      a = x + per.x * z - edge; b = y + per.y * z; i = floor(a / WIDE);
      if (z < got.w && i >= 0. && i < n && b > 0. && b < .74 && abs(edge + (i + .5) * WIDE - door) > .9 && abs(fract(a / WIDE) - .5) * WIDE < (b < .04 ? .2 : .035)) got = vec4(vec3(.16), z);
      for (int j = 0; j < 3; j++) {                    // and what the four stools stand on
        float e = z + .62 * float(1 - j); a = x + per.x * e - edge; b = y + per.y * e; i = floor(a / WIDE);
        if (e < got.w && i >= 0. && i < n && b > 0. && b < .45 && abs(edge + (i + .5) * WIDE - door) > .9 && abs(abs(fract(a / WIDE) - .5) * WIDE - (j == 1 ? .62 : 0.)) < .13 - .1 * b) got = vec4(stool * .7, e);
      }
    }
    if (rD.y < -1e-3) for (int k = 0; k < 2; k++) {    // the seats, then the table tops, where the ray comes down to their height
      float up = k == 0 ? .45 : .74, z = (y - up) / -rD.y * rD.z; vec2 c = vec2((x + per.x * z - edge) / WIDE, (z - FIRST) / DEEP_ + .5), i = floor(c);
      if (y < up || z > got.w || i.x < 0. || i.x >= n || i.y < 0. || i.y > 1. || abs(edge + (i.x + .5) * WIDE - door) < .9) continue;
      vec2 o = (c - i - .5) * vec2(WIDE, DEEP_); float d;
      if (k == 0) { o = abs(o); d = min(length(o - vec2(.62, 0.)), length(o - vec2(0., .62))) - .16; if (d < 0.) got = vec4(stool * (d > -.02 ? .6 : 1.), z); }
      else { d = length(o) - .42; if (d < 0.) {
        vec2 plate = o - .2 * vec2(cos(h * 50. + i.x), sin(h * 50. + i.x)); float r = length(plate);
        got = vec4(d > -.02 ? top_ * .5 : r < .06 ? vec3(.62, .36, .16) : r < .11 ? vec3(.86) : length(plate + o) < .04 ? vec3(.35, .16, .08) : top_, z); } }
    }
    return got.w < depth ? vec4(got.rgb * mix(1., .55, clamp(got.w / 5.5, 0., 1.)), got.w) : vec4(0.);
  }
  /**
   * What stands along the side walls of shops without shelves: chairs to wait on, hairdressers' places, washing machines, glass cases, fish tanks
   * or sofas. Each is one box to a wall, and what it is made of is painted by where the ray meets it. Arguments and result as for tables().
   */
  vec4 fittings(float x, float y, float depth, float w, float slot, float h, float px){
    bool chairs = slot == 3. || slot == 11. || slot == 12., hair = slot == 4., wash = slot == 6., tank = slot == 14., sofa = slot == 30. || slot == 45., glass = slot == 10. || slot == 36. || slot == 41. || slot == 47., desk = slot == 43.;
    vec4 got = vec4(0., 0., 0., depth); if (!(chairs || hair || wash || tank || sofa || glass || desk)) return vec4(0.);
    vec2 per = rD.xy / max(rD.z, 1e-3); float unit = chairs ? .56 : hair ? 1.3 : wash ? .7 : tank ? 1. : sofa ? 1.9 : 1.2;
    vec3 tone = uAccent[int(fract(h * 11.) * 7.99)];
    for (int k = 0; k < 4; k++) {                      // the low part along either wall, then what rises behind it
      bool back_ = k > 1; if (back_ && !(chairs || hair || sofa)) break;
      float thick = back_ ? (sofa ? .28 : .07) : chairs ? .5 : hair ? .36 : wash ? .66 : sofa ? .85 : desk ? .75 : .5, high_ = back_ ? (hair ? 1.95 : .84) : chairs ? .46 : hair ? .8 : wash ? 1.8 : tank ? 1.9 : sofa ? .44 : glass ? 1.02 : .88;
      bool left = k % 2 == 0; vec3 lo = vec3(left ? .02 : w - .02 - thick, 0., .85), hi = vec3(lo.x + thick, high_, max(1.4, min(depth, 4.) - .5));
      vec2 a = (lo.xy - vec2(x, y)) / per, b = (hi.xy - vec2(x, y)) / per, near_ = min(a, b), far_ = max(a, b);
      float z = max(max(near_.x, near_.y), lo.z), out_ = min(min(far_.x, far_.y), hi.z); if (z >= out_ || z >= got.w) continue;
      vec3 at = vec3(vec2(x, y) + per * z, z); bool end = z == lo.z, top = !end && z == near_.y; float run_ = end ? (at.x - lo.x) / thick : (z - lo.z) / unit, i = floor(run_), f = fract(run_), n = h21(vec2(i + h * 31., float(k)));
      float line_ = 1. - smoothstep(.03, .1, px / unit); vec3 c;
      if (chairs) {
        if (!back_ && !top && at.y < .36) { if (!end && min(f, 1. - f) > .1 || end && min(f, 1. - f) > .1) continue; c = vec3(.30); } // legs, and room between them
        else if (min(f, 1. - f) < .06 * line_ && !end) continue;
        else c = tone * .75 + .04;
      } else if (hair) {
        if (!back_) c = top ? vec3(.60, .58, .54) : vec3(.40, .28, .19);
        else { if (at.y < .95) continue; bool rim = min(f, 1. - f) < .14 || at.y > 1.86 || at.y < 1.02; if (min(f, 1. - f) < .07) continue; c = rim ? vec3(1.1, 1.02, .85) : mix(vec3(.42, .48, .50), vec3(.62, .66, .66), smoothstep(-.1, .1, at.y - 1.4 + (f - .5) * .6)); }
      } else if (wash) {
        float up = at.y > .9 ? at.y - .9 : at.y; vec2 o = vec2((f - .5) * unit, up - .42); float d = length(o);
        c = vec3(.62, .64, .65); if (!top && !end) c = d < .19 ? mix(vec3(.05, .07, .09), tone * .6, step(o.y, -.02 + .08 * sin(o.x * 20. + n * 9.))) : d < .24 ? vec3(.30, .32, .34) : up > .74 ? (abs(o.x) < .1 ? vec3(.08, .22, .30) : vec3(.42)) : c;
        if (min(f, 1. - f) < .02 || abs(at.y - .9) < .015) c *= .5;
      } else if (tank) {
        float row = fract(at.y / .62), frame_ = min(min(f, 1. - f) * unit, min(row, 1. - row) * .62);
        c = mix(vec3(.03, .22, .30), vec3(.10, .48, .55), row); if (row < .22) c = mix(vec3(.45, .36, .24), vec3(.08, .30, .10), step(.55, vnoise(vec2(run_ * 9., row * 14.))));
        vec2 fish = fract(vec2(run_ * 5., row * 4. + n)) - .5; if (row > .3 && h21(floor(vec2(run_ * 5., row * 4. + n)) + i) < .4 && length(fish * vec2(1., 1.7)) < .2) c = vec3(.95, .34, .06);
        if (frame_ < .03 || top || end) c = vec3(.07);
      } else if (sofa) c = tone * (min(f, 1. - f) < .03 ? .3 : .6) + .05;
      else if (glass) {                                // rows of small shining things on pale cloth, lit from above
        vec2 g_ = vec2((end ? run_ * thick : z - lo.z) / .13, at.y / .16); bool pane = at.y > .48 && !top; if (top) g_ = vec2(z / .13, at.x / .14);
        c = pane || top ? vec3(.80, .74, .60) * 1.15 : mix(vec3(.16, .09, .06), vec3(.55, .54, .52), step(.5, fract(h * 13.)));
        if ((pane || top) && length(fract(g_) - .5) < .22 && h21(floor(g_) + h) < .75) c = mix(slot == 36. ? vec3(.75, .48, .10) : vec3(.10), c, smoothstep(.15, .5, px / .13));
        if (abs(at.y - .48) < .015 || abs(at.y - high_) < .02) c = vec3(.30, .29, .27);
      } else c = top ? (abs(f - .5) < .22 && fract(at.x / .28) < .6 ? vec3(.04, .05, .07) : vec3(.62, .52, .40)) : at.y > .8 ? vec3(.55, .45, .34) : vec3(.22, .19, .16);
      got = vec4(c * (top ? 1. : end ? .8 : .68), z);
    }
    return got.w < depth ? vec4(got.rgb * mix(1., .5, clamp(got.w / 5.5, 0., 1.)), got.w) : vec4(0.);
  }
  /** What a shop window mirrors: the sky, over a dark row of houses and trees. */
  vec3 street(vec3 r){
    float far = atan(r.z, r.x) * 5., roofs = .10 + .30 * vnoise(vec2(far, 3.)) + .10 * vnoise(vec2(far * 7., 9.));
    return mix(uSky * mix(vec3(.20, .23, .19), vec3(.34, .32, .29), vnoise(vec2(far * 2., r.y * 5.))), skyIn(r), smoothstep(-.03, .03, r.y - roofs));
  }
  /** A shop w metres wide and high metres to the ceiling, seen from its front, with goods near the window and a clear way in at door. */
  vec3 shop(vec2 p, float w, float high, float slot, float h, float door, float px){
    bool open_ = openShop(slot), stock = stocked(slot), eat = eats(slot);
    float deep = open_ && !stock ? 3.4 : 4.2 + 2. * fract(h * 17.), n = max(1., floor(w / 5. + .5)), run = w / n, far = length(vWp - cameraPosition);
    vec3 q; int face = enter(p, vec4(0., 0., w, high), deep, q);
    float foot = px * (1. + length(q - vec3(p, 0.)) / far);
    vec3 col;
    bool stalls = eat && slot != 13. && slot != 27. && slot != 38.;
    if (face > 0 && face < 3 && !stock && !stalls) { // side walls without goods: tiles to shoulder height, plain paint with a few framed notices above
      vec2 t = abs(fract(vec2(q.z, q.y) / .2) - .5); float near_ = 1. - smoothstep(.02, .08, foot), k = floor(q.z / 1.1), n_ = fract(h * 31. + k * .37);
      vec2 g = vec2(fract(q.z / 1.1) - .5, q.y - 1.95) / vec2(.27 + .1 * n_, .34);
      vec3 low_ = fract(h * 7.3) < .5 ? vec3(.62, .66, .62) : mix(vec3(.62, .58, .48), uAccent[int(h * 7.99)], .35);
      if (eat) low_ = mix(vec3(.26, .14, .07), vec3(.36, .22, .12), vnoise(vec2(q.z * 14. + h * 9., q.y * .8))) * (1. - .4 * near_ * step(.46, abs(fract(q.z / .4) - .5)) ); // boards in a cafe
      col = q.y < 1.4 ? low_ * (1. - .28 * near_ * step(.46, max(t.x, t.y)) * float(!eat)) : vec3(.60, .57, .50) * (.96 + .08 * vnoise(q.zy * 3.));
      float e_ = max(abs(g.x), abs(g.y));
      if (n_ > .55 && e_ < 1. && !(eat && q.z < 3.3)) col = e_ > .9 ? vec3(.10, .07, .05) : e_ > .66 ? vec3(.66, .63, .56) : mix(vec3(.42, .36, .28), uAccent[int(n_ * 53.) % 8] * .6, .4) * (.7 + .6 * vnoise(g * 3. + n_ * 40.));
      if (eat && abs(q.z - 1.75) < .95 && abs(q.y - 2.15) < .36) { // the menu, lit from behind: a dish and its price in every field
        vec2 m = vec2((q.z - .8) / .38, (q.y - 1.79) / .36), i_ = floor(m), f_ = fract(m) - .5; float c_ = h21(i_ + h * 60.);
        vec3 back_ = fract(h * 19.) < .5 ? vec3(.80, .74, .60) : uAccent[int(h * 7.99)] * .7;
        col = back_ * 1.25;
        if (length(f_ - vec2(0., .1)) < .27) col = mix(vec3(.95), mix(vec3(.75, .38, .12), vec3(.42, .52, .16), c_), step(length(f_ - vec2(0., .1)), .2)) * 1.2;
        else if (abs(f_.y + .33) < .06 && abs(f_.x) < .15 + .2 * c_) col = vec3(.16, .08, .05);
        col = mix(col, back_, smoothstep(.1, .3, foot / .38));
      }
    }
    else if (face < 3) col = q.y > 3.2 ? vec3(.46, .44, .41) : shopArt(slot, 1, vec2(fract((face == 0 ? q.x / run : q.z / 5.) + (slot == 32. || slot == 33. || slot == 37. ? fract(h * 61.) : 0.)), q.y / 3.2), foot / vec2(face == 0 ? run : 5., 3.2)).rgb * (face == 0 ? 1. : .8);
    else if (face == 3) { vec2 t = step(.03, fract(q.xz / .6)); col = vec3(.46, .43, .39) * (.85 + .15 * t.x * t.y); }
    else { vec2 t = fract(q.xz / vec2(1.8, 1.5)); col = mix(mix(vec3(.55), vec3(2.2, 2.1, 1.9), step(.35, t.y) * step(t.y, .5) * step(.2, t.x)), vec3(.75), smoothstep(.08, .45, foot / max(abs(rD.y), .05))); }
    col *= mix(1., .4, smoothstep(0., 5.5, q.z));
    // Racks half way in, then what stands near the window: dressed dummies, a film on the glass, or small goods on a low stage.
    // The goods are drawn four times, one behind the other, which gives them sides
    bool models = slot == 32. || slot == 33. || slot == 37., film = slot == 3. || slot == 4. || slot == 11. || slot == 12., bike = slot == 21.;
    if (face < 3 && (slot == 32. || slot == 33. || slot == 37.)) { float lum = dot(col, vec3(.3, .6, .1)); vec3 own_ = uAccent[int(fract(h * 17.) * 7.99)]; col = mix(mix(vec3(lum), col, .35 + .65 * fract(h * 29.)), (.25 + lum) * (own_ + .15), .45 * fract(h * 43.)); }
    vec2 per = max(rD.xy / max(rD.z, 1e-3), vec2(-60.)), stage = p + per * .22;
    float tall = models ? 1.9 : film ? 1.8 : bike ? 1.05 : .72, lift = models || film || bike ? 0. : .4, reps = models || film ? 1. : 2.;
    if (stock && !models && !film) {
      vec2 at = p + per * 2.1, t = vec2(at.x / run + .37, at.y / 1.4);
      if (q.z > 2.1 && t.y > 0. && t.y < 1. && abs(at.x - door) > 1.3) { vec4 goods = shopArt(slot, 2, vec2(fract(t.x), t.y), px * (1. + 2.1 / far) / vec2(run, 1.4)); col = mix(col, goods.rgb * .55, goods.a); }
    }
    if (!stock && !eat) { vec4 seat = fittings(p.x, p.y, q.z, w, slot, h, foot); if (seat.w > 0.) col = seat.rgb; }
    if (eat) { vec4 seat = tables(p.x, p.y, q.z, w, door, slot, h, foot); if (seat.w > 0.) col = seat.rgb; }
    if (stock && lift > 0. && shopArt(slot, 2, vec2(.03, .06), vec2(.05)).a > .3) {
      vec3 wood = mix(vec3(.62, .58, .50), vec3(.30, .20, .13), step(.5, fract(h * 13.))); float z = (lift - p.y) / min(rD.y, -1e-3) * rD.z, x = p.x + per.x * z;
      if (stage.y < lift) { if (abs(stage.x - door) > .8 && stage.x > 0. && stage.x < w) col = wood * .6 * mix(.7, 1., stage.y / lift); }
      else if (rD.y < 0. && z < .8 && abs(x - door) > .8 && x > 0. && x < w) col = wood;
    }
    for (int k = 3; k >= 0; k--) {
      if (film && k > 0 || eat) continue;
      float z = film ? .02 : (models ? .42 : .34) + float(k) * (bike ? .32 : .045); vec2 at = p + per * z, t = vec2(at.x / run * reps, (at.y - lift) / tall);
      if (z > q.z || t.y < 0. || t.y > 1. || abs(at.x - door) < .8 || at.x < 0. || at.x > w) continue;
      vec4 goods = shopArt(slot, 2, vec2(fract(t.x), t.y), px * (1. + z / far) / vec2(run / reps, tall));
      col = mix(col, goods.rgb * (k == 0 ? .95 : bike ? .85 - .1 * float(k) : .6), goods.a);
    }
    return mix(vec3(dot(col, vec3(.3, .6, .1))), col, .74);
  }
  /**
   * What shopkeepers put into the five-foot way before their shop: their goods on low stands, bolts of cloth and garlands on a rail, stools and
   * tables where people eat, pots of plants elsewhere. p is where the ray enters, reach how deep it gets. Returns the colour, and how deep that is or 0.
   */
  vec4 wayside(vec2 p, float reach, float w, float x, int st, float u, float seed, float bays, float px){
    vec2 per = max(rD.xy / max(rD.z, 1e-3), vec2(-60.)); vec4 got = vec4(0.); float n0 = floor((p.x + per.x * 1.6) / w);
    if (reach < 1.1 || abs(n0) > 6.) return got;
    float hs, slot = tradeAt(st, x + n0, w, u, seed, bays, hs), door = .22 + (w - .44) * (.2 + .6 * fract(hs * 7.)), rest = fract(hs * 23.), pick_ = fract(hs * 41.);
    if (rest < .10 + .22 * uNight) return got; // shut
    bool film = slot == 3. || slot == 4. || slot == 11. || slot == 12., eat = eats(slot), bike = slot == 21.;
    bool cloth = slot == 28. || slot == 19. || slot == 33., strings = slot == 7. || slot == 31., goods = stocked(slot) && !film && pick_ < .8, pots = !goods && !eat && pick_ > .35;
    float far = length(vWp - cameraPosition), foot = px * (1. + 1.6 / far);
    // Goods on a stand, drawn five times one behind the other, which gives them sides
    if (goods || pots) for (int k = 4; k >= 0; k--) {
      float z = 1.5 + float(k) * .08; if (z > reach) continue;
      vec2 at = p + per * z; at.x -= n0 * w;
      float side = at.x < door ? 0. : 1., lift = pots || bike ? .02 : .3 + .25 * fract(hs * 57. + side * .4), tall = pots ? .8 : bike ? 1.05 : .7;
      if (at.x < .32 || at.x > w - .32 || abs(at.x - door) < .95 || at.y < 0. || at.y > lift + tall || (pots && min(at.x - .32, w - .32 - at.x) > .75)) continue;
      if (at.y < lift) { float leg = pots ? 0. : step(.12, at.y) * step(.09, abs(fract(at.x / .62) - .5) * .62); got = vec4(mix(vec3(.24, .17, .11), k == 0 ? vec3(.45, .33, .21) : vec3(.05), leg * (k == 0 ? step(at.y, lift - .05) * .6 + .4 : 1.)), z); continue; }
      vec4 g = shopArt(pots ? 7. : slot, 2, vec2(fract(at.x / 2.1 + hs * 5.), (at.y - lift) / tall), foot / vec2(2.1, tall));
      if (g.a > .5) got = vec4(g.rgb * (k == 0 ? .95 : .55), z);
    }
    // Lengths of cloth, or strings of flowers and packets, on a rail under the ceiling
    if ((cloth || strings) && reach > 1.3) {
      vec2 at = p + per * 1.3; at.x -= n0 * w; float step_ = cloth ? .34 : .13, i = floor(at.x / step_), f = fract(at.x / step_), h = h21(vec2(i, hs * 90.)), end = cloth ? 1.25 + .3 * h : 1.75 + .35 * h;
      if (at.x > .4 && at.x < w - .4 && abs(at.x - door) > (cloth ? .8 : .5) && at.y < 2.62 && at.y > 2.58) got = vec4(vec3(.35), 1.3);
      else if (at.x > .4 && at.x < w - .4 && abs(at.x - door) > (cloth ? .8 : .5) && at.y < 2.58 && at.y > end) {
        if (cloth && f < .9) {
          vec3 dye = pow(.5 + .42 * cos(6.283 * (h * 5.3 + vec3(0., .33, .6))), vec3(1.6)); float hem = step(at.y, end + .16) + step(abs(at.y - end - .24), .02);
          got = vec4(mix(dye, vec3(.72, .5, .14), min(hem, 1.) * .8) * (.72 + .28 * cos(f * 21. + h * 6.)), 1.3);
        } else if (strings) {
          float bead = length(vec2((f - .5) * step_, (fract(at.y / .055) - .5) * .055));
          if (bead < .034) got = vec4((h < .4 ? vec3(.85, .36, .03) : h < .7 ? vec3(.86, .82, .70) : h < .85 ? vec3(.80, .58, .05) : vec3(.55, .05, .08)) * (1.1 - bead * 12.), 1.3);
        }
      }
    }
    // Plastic stools around small tables
    if (eat && pick_ < .75 && reach > 1.25) for (int k = 1; k >= 0; k--) {
      float z = 1.25 - .3 * float(1 - k); vec2 at = p + per * z; at.x -= n0 * w;
      if (at.x < .5 || at.x > w - .5 || abs(at.x - door) < .9 || at.y < 0. || at.y > .8) continue;
      float run = fract((at.x + hs * 3.) / 1.55) * 1.55 - .775; vec3 tint_ = pick_ < .3 ? vec3(.62, .05, .04) : pick_ < .5 ? vec3(.05, .16, .42) : vec3(.72, .42, .04);
      if (k == 1) { if (abs(run) < .32 && at.y > .71 && at.y < .75) got = vec4(vec3(.72, .70, .65), z); else if (abs(run) < .025 && at.y < .72 || abs(run) < .2 && at.y < .04) got = vec4(vec3(.16), z); }
      else { float s = abs(abs(run) - .5); if (at.y < .45 && (at.y > .40 ? s < .155 : abs(s - .11 - .05 * (1. - at.y / .45)) < .02 || at.y > .2 && at.y < .23 && s < .14)) got = vec4(tint_ * (at.y > .4 ? 1. : .75), z); }
    }
    return got;
  }
${CITY}${WALLS}${HDB}${SEEN_GLSL}${TERRACE}
  // Lit windows too far away to draw one by one. Each point of light stands for a block of 1, 2, 4... bays and floors, so that it never
  // gets smaller than a pixel or two, and a tower stays dark with single lights instead of glowing evenly
  vec3 lights(vec2 at, vec2 size, float many, float cool, float seed, float level){
    size *= exp2(level); vec2 g = at / size, id = floor(g), f = abs(fract(g) - .5);
    float k = h21(id + seed * 311. + level * 17.), hue = h21(id.yx + seed * 97. + level * 5.);
    float on = smoothstep(1. - many, 1. - many * .75, k) * (.25 + 1.1 * fract(k * 57.));
    return mix(vec3(1., .70, .36), vec3(.80, .90, 1.), step(1. - cool, hue)) * on * (1. - smoothstep(.22, .46, f.x)) * (1. - smoothstep(.22, .46, f.y));
  }
  /** The same for offices: whole floors, or bands of 2, 4... floors further off, with gaps where a stretch is dark. */
  vec3 floors(vec2 at, vec2 size, float seed, float level){
    float tall = size.y * exp2(level), way = floor(seed * 251.), i = floor(at.y / tall), v = abs(fract(at.y / tall) - .5);
    float wide = size.x * (6. + floor(7. * h21(vec2(i, way)))) * exp2(max(level - 1., 0.)), run = h21(vec2(floor(at.x / wide), i * 3. + way));
    float lit = level < .5 ? evening(i, seed) : smoothstep(.1, .7, evening(i * exp2(level), seed) * .6 + evening(i * exp2(level) + 1., seed) * .6);
    vec3 hue = mix(vec3(1., .74, .42), vec3(.84, .92, 1.), step(.55, h21(vec2(floor(at.y / size.y / 3.), way + 5.))));
    return hue * (lit * step(.22, run) * (.6 + .4 * fract(run * 31.)) * (1. - smoothstep(.22, .40, v)) + .012); // stairs and corridors stay lit
  }
  vec3 afar(int st, vec2 at, vec2 size, float seed, float px){
    if (st == 11 || st == 12) {
      float l = max(0., log2(px * 1.3 / size.y)), a = floor(l);
      return mix(floors(at, size, seed, a), floors(at, size, seed, a + 1.), smoothstep(.3, .7, l - a)) * .8 * exp2(-.3 * l);
    }
    // Homes: a quarter is lit, mostly warm. Malls: more. Sheds, factories and schools: hardly any
    float many = st == 13 ? .30 : st == 14 || st == 15 || st == 16 || st == 5 ? .08 : st == 19 || st == 20 ? 0. : .27, cool = .25;
    many *= .7 + .6 * fract(seed * 43.);
    float l = max(0., log2(px * 2.4 / min(size.x, size.y))), a = floor(l);
    return mix(lights(at, size, many, cool, seed, a), lights(at, size, many, cool, seed, a + 1.), smoothstep(.3, .7, l - a)) * .95 * exp2(-.35 * l);
  }
`;

const FRAG = /* glsl */ `
  vec3 col = vBase; gGlow = vec3(0.); gN = vWorldN; gSun = 1.; gAo = 1.;
  int st = int(vStyle.x + .5), role = int(vStyle.y + .5), cat = int(vMeta.x + .5);
  // Height and length are the same across a wall, but reach each pixel with a tiny error. A 14 m mall then passes "over 14 m" at some
  // pixels only, and its posters flicker, so both are rounded back to what the map says.
  float u = vW.x, y = vW.y, top = floor(vW.z * 10. + .5) / 10., plan_ = floor(vW.w * .1 + .001), tint = plan_ > .5 ? .5 : vW.w, seed = vStyle.w / 255., L = max(floor(vSpan * 100. + .5) / 100., .1), start = vMeta.z;
  float ink = 1. - uData, px = max(fwidth(u), fwidth(y)), fine = 1. - smoothstep(.015, .09, px), mid = 1. - smoothstep(.12, .6, px);
  int plan = int(plan_ + .5), part = plan > 0 ? int(vW.w - plan_ * 10. + .01) : 0; // blocks known from photos, see seen.ts
  vec3 accent = plan > 0 ? seenAccent(plan) : uAccent[int(tint * 7.99)], T = vec3(vWorldN.z, 0., -vWorldN.x), V = normalize(vWp - cameraPosition);
  bool hdb = st >= 1 && st <= 4;
  // HDB blocks pack what the ground floor is (0 void deck) with their commonest flat type
  float homes = hdb ? floor(vStyle.z / 4.) : 0., below = hdb ? vStyle.z - homes * 4. : vStyle.z;

  if (role < 9) {
    rD = normalize(vec3(dot(V, T), V.y / max(uLift, .2), -dot(V, vWorldN)));
    sR = normalize(vec3(dot(uSunDir, T), uSunDir.y / max(uLift, .2), dot(uSunDir, vWorldN)));

    // ---------------- how this wall is divided: bay width, floor height, ground floor height
    float bw = 3., fh = 3.3, gh = 0.;
    if (hdb) { bw = st == 1 ? 3.3 : 3.; fh = 2.8; gh = 3.6; }
    else if (st == 5) { bw = 7.5; fh = 2.9; if (below > .5) gh = 3.6; }
    else if (st == 8 || st == 9) { bw = 3.2; fh = 3.2; float room_ = top - .6; if (room_ > 2.) fh = min(room_ / max(1., floor(room_ / 2.68)), 4.); } // whole floors up to the eaves
    else if (st == 10) { bw = 5.; fh = 3.6; gh = 3.8; }
    else if (st == 14) { bw = 6.; fh = 5.2; }
    else if (st == 16) { bw = 4.; fh = 3.5; }
    else if (st == 17) { bw = 3.2; fh = 4.2; }
    else if (st == 18) { bw = 5.; fh = 3.4; gh = 3.6; }
    // Which of the five designs in facades-city.ts
    float va = floor(vStyle.z / 51.2);
    if (cityStyle(st)) cityBays(st, cat, va, top, bw, fh, gh);
    // No type on record and low: a kiosk, shelter, toilet or pump house rather than two floors of offices
    bool hut = st == 0 && top < 8.6;
    if (hut) fh = top;
    if (gh > top - 1.) gh = max(top - 1., 2.6);
    // Shophouses fill their height with whole floors
    int way = terraceKind(seed); bool upstairs = st == 10 && top - gh > 2.5;
    if (upstairs) fh = (top - gh) / max(1., floor((top - gh) / 3.7 + .5));
    bool ground_ = y < gh;
    bool shops = ground_ && start < .1 && (st == 10 || st == 13 || st == 18 || ((hdb || st == 5) && below > .5) || (st == 12 && cat != 13 && top < 32. && seed > .35) || (st == 6 && cat != 4) || (st == 11 && cat == 7));
    if (shops) bw = st == 13 ? 8. : 5.;
    float bays = max(1., floor(L / bw + .5)), w = L / bays;
    // On a slope the way in follows the pavement: the ground floor of each bay begins at the ground before it, up to 2.2 m under the building's own floor
    // Shops under flats do so where the pavement is over half a metre lower. Up to there the shopfronts part builds steps
    if (ground_ && start < .1 && ((cityStyle(st) && st != 7) || (shops && st != 10))) {
      vec2 mid_ = vWp.xz + T.xz * ((min(floor(u / w), bays - 1.) + .5) * w - u) + vWorldN.xz * .6;
      float fall = terra(mid_).x - vFloor + .04, drop = cityStyle(st) ? clamp(fall, -2.2, 0.) : fall < -.46 ? max(fall, -3.4) : 0.;
      y -= drop; gh -= drop; top -= drop;
    }
    float h = ground_ ? gh : fh;
    vec2 id = vec2(min(floor(u / w), bays - 1.), ground_ ? -1. : floor((y - gh) / fh)), p = vec2(u - id.x * w, ground_ ? y : y - gh - id.y * fh);
    float r = h21(id + seed * 311.), rc = h21(vec2(id.x, seed * 77.)), roomTop = top - (hdb || st == 5 ? 1.1 : .9);
    bool fits = hut || (upstairs && y > max(gh, start)) || (ground_ ? y > start : gh + (id.y + 1.) * fh < roomTop + .35 && gh + id.y * fh > start - .1);

    // ---------------- the opening in this bay
    vec4 box = vec4(0.); float depth = .15; int kind = 0;
    vec3 wall = col, trim = mix(col, vec3(1.), .35), dark = col * .82;
    float glassy = .10;
    if (role == 3) fits = false;                                         // party walls are blank
    else if (shops) { kind = SHOP; box = vec4(.18, .12, w - .18, gh - 1.15); depth = .25; if (st == 10) { depth = 2.2; box = vec4(.22, .0, w - .22, gh - .75); } }
    else if (hdb) {
      float bay = id.x + mod(floor(L * 1.7) + floor(vStyle.w / 51.), 12.), scheme = floor(fract(tint * 11.3) * 4.);
      int side = role == 1 ? lobbySide(st, id.x) : 2, type = hdbRoom(homes, bay); bool bold = hdbBold(st, tint); vec3 deep = accent * accent * .55 + accent * .28;
      if (ground_) { kind = role == 2 ? 0 : WINDOW; box = vec4(w * .2, 1.1, w * .8, 2.4); }
      else if (plan > 0) { int hole = seenBay(plan, part, id, p, w, bays, u, L, px, box, wall); wall = mix(col, wall, ink); kind = hole == 0 ? 0 : hole == 1 ? WINDOW : CORRIDOR; depth = hole == 1 ? .2 : 1.35; }
      else if (role == 2) { if (bays > 2. && id.x == floor(bays * .5)) { kind = WINDOW; box = vec4(w * .5 - .45, 1.1, w * .5 + .45, 2.2); } if (bold) { if (kind > 0) box = vec4(w * .5 - .28, 1.35, w * .5 + .28, 1.95); wall = mix(wall, vec3(.74, .68, .48), .8 * ink); } else if (id.x == floor(bays * .5) || bays < 2.) wall = mix(wall, accent, .75 * ink); }
      else if (side == 0) {
        kind = CORRIDOR; box = vec4(-.01, 1.08, w + .01, 2.52); depth = 1.35;
        if (p.y < 1.08) wall = bold ? mix(wall, deep, .92 * ink) : mix(wall, accent, (fract(tint * 3.) > .5 ? .7 : .12) * ink);
      } else if (side == 1) { // stairs and lifts: a column of vents
        kind = LOUVRE; box = vec4(w * .5 - min(.85, w * .3), .35, w * .5 + min(.85, w * .3), 2.5); depth = .16; wall = mix(wall, accent, .8 * ink);
      } else {
        kind = type == 3 && st < 4 ? BALCONY : WINDOW; box = hdbOpening(st, type, w); depth = type == 3 && st < 4 ? 1. : st == 4 ? .3 : .16;
        if (bold) wall = mix(wall, deep, .92 * ink * step(.24, p.y)); else wall = mix(wall, accent, hdbAccent(st, type, scheme, id.y, floor(bay / (homes < .5 ? 4. : homes + 1.))) * ink);
        if (st == 4 && type == 4) wall = mix(wall, vec3(.36, .38, .40), .7 * ink);
      }
      if (plan == 0 && !bold && !ground_ && side != 1) {
        vec2 more = hdbSecond(tint, role, id, p, bay, u, L, top, y, px) * ink;
        wall = mix(mix(wall, accent, more.x), uAccent[int(tint * 7.99) == 3 ? 2 : int(mod(floor(tint * 7.99) + 3., 8.))], side == 0 && p.y > 1.08 ? 0. : more.y);
      }
    }
    else if (st == 5) { kind = DECK; box = vec4(.25, 1.05, w - .25, 2.62); depth = 7.; }
    else if (cityStyle(st)) {
      Bay b = Bay(0, box, depth, glassy, wall);
      cityBay(st, cat, va, ground_, id, p, w, h, bays, L, y, top, seed, r, rc, ink, px, b);
      kind = b.kind; box = b.box; depth = b.depth; glassy = b.glassy; wall = b.wall;
    }
    else if (st == 8 || st == 9) {
      if (id.y < .5) { bool door = mod(id.x + floor(seed * 3.), 3.) < 1.; kind = door && L > 6. ? BALCONY : WINDOW; box = door ? vec4(.3, .05, w - .3, 2.6) : vec4(w * .2, .9, w * .8, 2.35); depth = door ? 1.1 : .16; }
      else { bool b = seed > .55 && mod(id.x, 2.) < 1.; kind = b ? BALCONY : WINDOW; box = b ? vec4(.15, .95, w - .15, 2.7) : vec4(w * .22, .8, w * .78, 2.3); depth = b ? 1.2 : .16; }
      box.w = min(box.w, h - .22);
    }
    else if (st == 10) { kind = way == 2 ? WINDOW : LOUVRE; box = terraceBox(way, p, w, h, depth); }
    else if (st == 14) { if (id.y < .5 && rc > .45) { kind = ROLLER; box = vec4(.8, 0., w - .8, 4.2); depth = .35; } else if (id.y > .5 || top < 6.) { kind = WINDOW; box = vec4(.4, h - 1.5, w - .4, h - .6); } }
    else if (st == 16) schoolBay(seed, accent, seed > .3 && mod(floor(dot(vWorldN.xz, vec2(3., 5.))), 2.) < 1., id, p, w, h, bays, L, y, top, ink, px, kind, box, depth, wall);
    else if (st == 17) { kind = WINDOW; box = vec4(w * .27, .5, w * .73, 3.2); depth = .3; }
    else if (st == 18) { kind = WINDOW; box = vec4(w * .15, .9, w * .85, 2.4); }
    else if (hut) hutBay(seed, id, p, w, top, ink, px, kind, box, depth, wall);
    else if (st == 19 || st == 20) kind = 0;
    else { kind = WINDOW; box = vec4(w * .2, .9, w * .8, 2.3); }
    if (!fits || (L < 1.4 && kind != CURTAIN && kind != CORRIDOR)) kind = 0;

    // ---------------- the wall surface: paint, slab lines, streaks, cladding joints
    float slab = hdb || st == 5 || st == 6 || st == 7 || st == 16 ? line(p.y, 0., .09, px) * step(gh, y) : 0.;
    wall = mix(wall, trim, slab * .6 * mid);
    wall *= 1. - .16 * mid * line(p.y, -.0 + h - .06, .05, px) * step(slab, .5);
    if (st == 12 || st == 17 || (st == 13 && va == 3.) || (st == 11 && va == 3.)) { // stone and panels
      bool laid = st == 17; vec2 c = vec2(u / 1.2 + (laid ? .5 * mod(floor(y / .6), 2.) : 0.), y / .6), g = fract(c); // cladding hangs in straight rows, masonry does not
      float joint = max(1. - smoothstep(.008, .008 + px, min(g.x, 1. - g.x) * 1.2), 1. - smoothstep(.008, .008 + px, min(g.y, 1. - g.y) * .6));
      wall *= mix(1., (laid ? .94 + .10 * h21(floor(c) + seed) : .985 + .03 * h21(floor(c) + seed)) * (1. - (laid ? .22 : .16) * joint), mid);
    } else if (st == 14 || st == 15) {
      float k = u * 25.; if (st == 14) { gN = normalize(vWorldN + T * cos(k) * .45 * fine); wall *= 1. - .10 * fine * step(.6, sin(k)); }
      if (st == 14) wall = mix(wall, accent * .9, .8 * ink * step(top - 1.2, y) * step(.4, seed));
    }
    wall *= 1. + mid * (.10 * (vnoise(vec2(u * .5, y * .4) + seed * 40.) - .5) - .09 * smoothstep(.55, .95, vnoise(vec2(u * 3.1, y * .16) + seed * 9.)));
    wall *= 1. + fine * .07 * (vnoise(vec2(u, y) * 18.) - .5);
    if ((st == 8 || st == 9) && role != 3) wall = houseWall(wall, id, p, w, h, u, y, box, kind == WINDOW, top, seed, rc, ink, mid, fine, px);
    if (hdb && y > top - 1.1) wall = mix(wall, plan > 0 ? seenTrim(plan) : accent, (plan > 0 ? 1. : .5) * ink);
    if (st == 10) {
      if (!ground_ && role != 3 && upstairs) wall = stucco(way, wall, p, w, h, box, seed, terraceTrim(seed, col), ink, px);
      else if (kind == SHOP) wall = mix(wall, pillar(vec3(0., p.y, p.x), wall, seed, px), mid * ink);
      if (role != 3 && start < .1 && L > 3.) wall = mix(wall, rainpipe(wall, fract(seed * 23.) < .6 ? col : vec3(.72), u, y, px), ink);
    }
    if (st == 17 && vStyle.z > .5 && kind == WINDOW) { // painted shutters, in a rainbow along the wall
      float leaf = (band(p.x, w * .05, box.x - .04, px) + band(p.x, box.z + .04, w * .95, px)) * band(p.y, box.y, box.w, px);
      vec3 hue = .42 + .28 * cos(6.283 * (id.x * .045 + id.y * .13 + vec3(0., .33, .67)));
      wall = mix(wall, hue * (.7 + .3 * mix(1., fract(p.y / .12), fine)), leaf * ink);
    }
    if (st == 17) wall = mix(wall, trim, max(line(p.y, 0., .2, px), line(p.y, h - .5, .06, px)) * .9);

    if (hdb && !ground_) { float bay = id.x + mod(floor(L * 1.7) + floor(vStyle.w / 51.), 12.); wall = mix(wall, aged(wall, st, role, role == 2 || (role == 1 && lobbySide(st, id.x) != 2) ? 0 : hdbRoom(homes, bay), vec2(u, y), p, id, w, h, top, seed, px), plan > 0 ? .3 * ink : ink); }
    if (st != 5) wall = weathered(st, va, seed, wall, vec2(u, y), p, w, h, box, kind, ground_, top, start, px, T, ink);
    if ((st == 12 && va < 4.) || ((st == 11 || st == 13) && va == 3.)) wall = mix(wall, street(reflect(V, vWorldN)), (.03 + .42 * pow(1. - abs(dot(V, vWorldN)), 3.)) * ink); // polished stone
    if (role == 3) wall = mix(wall, sidewall(wall, col, st != 10, u, y, L, top, start, seed, px), ink);
    if (y < 0. && !hdb && st != 5 && st != 10) wall = plinth(col, u, -y, seed, px, T, ink);

    // ---------------- what is seen through the opening
    vec3 view = wall; float mask = 0.;
    float near = 1. - smoothstep(.16, .5, px / 1.1);
    if (kind != 0) mask = band(p.x, box.x, box.z, px * .7) * band(p.y, box.y, box.w, px * .7) * (st == 10 && kind == LOUVRE && way == 1 ? arched(p, box, px) : 1.);
    vec3 paneFar = kind == CURTAIN ? mix(vBase * 1.25, uSky * .85, .42) : mix(vec3(.10, .12, .13), uSky * .62, glassy + .22);
    if (kind == CORRIDOR || kind == BALCONY || kind == DECK) paneFar = wall * (kind == DECK ? .16 : .42);
    rooms(st, id, r, seed);
    if (hdb && kind == WINDOW) { // no two flats look the same from far away either: curtains, blinds, a dark room
      float cloth = step(.45, r) * (.30 + .55 * fract(r * 5.3));
      paneFar = mix(paneFar * (.65 + .8 * fract(r * 11.7)), mix(vec3(.40, .36, .28), vec3(.24, .30, .33), fract(r * 29.)), cloth);
    }
    float litFar = kind == 0 ? 0. : kind == CORRIDOR ? .5 : kind == DECK ? .3 : .38;
    if (mask > 0. && near > 0.) {
      vec3 n = vWorldN, keepGlow = gGlow; float sun = 1., ao = 1.;
      if (kind == CURTAIN) {
        float pan = line(p.x, 0., .035, px) + line(p.x, w, .035, px), span_ = step(p.y, .9);
        view = pane(p, box, r, glassy, T); view = mix(view, view * vec3(.9, .97, 1.) * mix(vec3(1.), wall * 2.2, .55), .8);
        view = mix(view, mix(wall * .5, skyIn(reflect(V, vWorldN)), .3), span_ * .7); gGlow *= 1. - span_;
        view = mix(view, vec3(.55, .58, .60), clamp(pan + line(p.y, .9, .03, px) + line(p.y, 0., .05, px), 0., 1.) * .75);
      } else {
        vec3 q; int face = enter(p, box, depth, q); float next = 0.;
        // The five-foot way runs on past the pillars, in front of the neighbours
        if (kind == SHOP && st == 10 && (face == 1 || face == 2) && q.z > .42 && q.y < 2.7) {
          face = enter(p, box + vec4(-6. * w, 0., 6. * w, 0.), depth, q); next = floor(q.x / w);
        }
        sun = sunny(q, box);
        ao = mix(1., .55, clamp(q.z / 1.4, 0., 1.));
        view = face == 3 ? mix(wall, vec3(.6), .4) : wall * .92;
        n = face == 1 ? T : face == 2 ? -T : face == 3 ? vec3(0., 1., 0.) : face == 4 ? vec3(0., -1., 0.) : vWorldN;
        float lampOn = uNight * (kind == CORRIDOR || kind == DECK ? 1. : 0.);
        if (hdb && kind == CORRIDOR) { vec3 lamp = vec3(mod(id.x, 2.) * w + q.x - w, (q.y - 2.5) * 1.3, q.z - .7); lampOn *= .16 + .62 / (1. + .8 * dot(lamp, lamp)); } // one tube light for every two bays
        if (face == 0) {
          if (kind == WINDOW) {
            view = pane(q.xy, box, r, glassy, T); ao = 1.; n = vWorldN;
            float bars = max(max(line(q.x, box.x, .06, px), line(q.x, box.z, .06, px)), max(line(q.y, box.y, .06, px), line(q.y, box.w, .06, px)));
            float parts = max(2., floor((box.z - box.x) / .95 + .5)), m = fract((q.x - box.x) / (box.z - box.x) * parts);
            bars = max(bars, line(min(m, 1. - m) * (box.z - box.x) / parts, 0., .025, px)); if (hdb) bars = max(bars, line(q.y, box.w - .42, .022, px));
            view = mix(view, hdb ? vec3(.62, .64, .65) : vec3(.20, .21, .22), bars); gGlow *= 1. - bars;
            sun = mix(sun, 1., .0);
          } else if (kind == CORRIDOR) {
            float f = mod(id.x, 2.) * w + q.x, d = h21(vec2(floor(id.x * .5), id.y) + seed * 50.);
            view = mix(vBase, vec3(.9), .3) * .85;
            if (hdb) view = landing(vec2(f, q.y), 2. * w, d, mix(wall, vec3(.92, .91, .87), .6) * .86, px);
            else if (f > .5 && f < 1.45 && q.y < 2.1) { view = mix(vec3(.30, .19, .12), .25 + .3 * cos(6.283 * (d + vec3(0., .33, .67))), step(.6, d)); view = mix(view, vec3(.55), .55 * step(.6, fract(f * 9.)) * fine); }
            else if (f > 2. && f < 2. * w - .5 && q.y > .95 && q.y < 2.15) { view = mix(vec3(.12, .14, .15), vec3(.5, .55, .57), .5 * step(.5, fract(q.y * 8.))); gGlow += vec3(1., .75, .45) * uNight * step(.6, d) * .5; }
          } else if (kind == BALCONY) {
            view = hdb ? yard(q.xy, box, h21(id + floor(seed * 255.) + 7.), wall, px) : pane(q.xy, box, r, .12, T);
            bool home = (st == 8 || st == 9) && id.y < .5;
            if (home && start < .1 && fract(rc * 5.) < .55) { view = frontDoor(q.xy - vec2(w * .5, 0.), .8, fract(rc * 31.), wall, px); gGlow = keepGlow; }
            else if (!hdb) { float m = abs(q.x - (box.x + box.z) * .5); view = mix(view, vec3(.3), 1. - smoothstep(.03, .03 + px, m)); }
            if ((st == 6 || st == 7) && role != 3 && box.z - box.x > 1.8) { vec3 before = view; view = terraceLife(view, q.xy, box, h21(id + floor(seed * 255.) + 3.), wall, px); gGlow = mix(gGlow, keepGlow + view * .09 * uNight, step(.02, distance(before, view))); }
          } else if (kind == DECK) {
            view = vec3(.10); float c = fract(q.x / 2.5), k = h21(vec2(floor(q.x / 2.5) + id.x * 3., id.y + seed * 60.));
            if (k > .3 && c > .12 && c < .88 && q.y < 1.45) view = mix(vec3(.55), .4 + .35 * cos(6.283 * (k * 3. + vec3(0., .33, .67))), .6) * step(.35, q.y) * (q.y > .95 ? .25 : 1.) * .5;
          } else if (kind == ROLLER) {
            view = mix(vec3(.62, .65, .67), accent, .35 * step(.5, r)) * (.80 + .2 * smoothstep(.0, .5, abs(fract(q.y / .22) - .5) * 2.) * fine);
          } else if (kind == LOUVRE && hdb) {
            view = stairwell(q.xy - vec2(w * .5, 0.), box, id.y, seed, wall, px); sun *= .5;
          } else if (kind == LOUVRE && st == 16) {
            view = slats(wall * .42, q.y, .3, .7, px);
          } else if (kind == LOUVRE) {
            vec4 paint = terraceTrim(seed, col);
            vec3 wood = paint.a > .5 && fract(seed * 13.) < .6 ? paint.rgb * 1.1 : mix(uAccent[int(seed * 7.99)] * .75, vec3(.95, .92, .85), step(.75, fract(seed * 9.)));
            float half_ = abs(q.x - (box.x + box.z) * .5), slat = fract(q.y / .11);
            bool open_ = r > .6; view = wood * mix(1., .62 + .5 * slat, fine);
            if (open_ && half_ < (box.z - box.x) * .3) view = pane(q.xy, box, r, .1, T);
            view = mix(view, wood * .55, max(line(half_, 0., .015, px), line(q.y, .95, .03, px)));
            float r_ = (box.z - box.x) * .5; vec2 fan = q.xy - vec2(box.x + r_, box.w - r_);
            if (way == 1 && fan.y > -.05) { // a fanlight in the round head
              float spoke = abs(fract(atan(fan.y, fan.x) / 3.1416 * 5.) - .5) * length(fan) * .63;
              view = mix(pane(q.xy, box, r, .16, T), wood, max(max(line(fan.y, 0., .05, px), line(length(fan), r_, .05, px)), max(line(length(fan), r_ * .4, .02, px), (1. - smoothstep(.012, .012 + px, .315 * length(fan) - spoke)) * step(r_ * .4, length(fan)))));
            }
            float rail = balusters(p, box, px); view = mix(view, mix(wall, vec3(.88, .86, .80), .7), rail); gGlow *= 1. - rail;
          } else if (kind == LOBBY) {
            view = lobby(q.xy, vec4(-20., 0., w + 20., box.w), fract(vStyle.z * .37), id.x * w); ao = 1.; sun *= .25;
            gGlow += view * mix(.7, 1.1, uNight); view *= .25;
            float bars = max(line(q.x, box.x, .04, px), line(q.x, box.z, .04, px)), f = .08 + .7 * pow(1. - abs(dot(V, vWorldN)), 4.);
            bars = max(bars, max(line(q.y, 2.6, .04, px), line(q.y, box.w, .06, px)));
            view = mix(view, skyIn(reflect(V, vWorldN)), f); gGlow *= 1. - f; view = mix(view, vec3(.16), bars); gGlow *= 1. - bars;
          } else if (kind == SHOP) {
            vec2 g = q.xy - vec2(next * w, 0.); vec4 in_ = vec4(.0, .0, w, box.w); ao = 1.; sun *= .25;
            float hs, slot = tradeAt(st, id.x + next, w, u, seed, bays, hs), door = box.x + (box.z - box.x) * (.2 + .6 * fract(hs * 7.));
            bool open_ = openShop(slot);
            view = shop(g, w, max(3.1, box.w + .05), slot, hs, door, px);
            vec3 lampShop = view * mix(open_ ? .5 : .38, 1.05, uNight); gGlow += lampShop; view *= .25;
            if (!open_) { // Glass front: frames, a door, reflections
              float bars = max(max(line(g.x, box.x, .05, px), line(g.x, box.z, .05, px)), max(line(g.y, box.y, .1, px), line(g.y, 2.35, .035, px)));
              bars = max(bars, max(line(abs(g.x - door), .85, .04, px), line(g.x, door, .02, px)) * step(g.y, 2.35));
              float handle = line(abs(g.x - door), .12, .018, px) * step(.8, g.y) * step(g.y, 1.5);
              float f = .13 + .7 * pow(1. - abs(dot(V, vWorldN)), 4.);
              view = mix(view, street(reflect(V, vWorldN)), f); gGlow *= 1. - f;
              vec3 metal = mix(vec3(.10), vec3(.42, .27, .15), step(.5, fract(hs * 11.)));
              view = mix(view, metal, bars); gGlow *= 1. - bars; view = mix(view, vec3(.75, .6, .35), handle);
            }
            // Some are shut, more of them after dark, and some have the shutter half way down
            float rest = fract(hs * 23.), closed = st == 13 ? 0. : .10 + .22 * uNight, hang = rest < closed ? 0. : st != 13 && rest > .9 ? .9 + 9. * (rest - .9) : 9.;
            if (g.y > hang) { view = shut(g, st == 10 && hang == 0. ? fract(hs * 61.) : .1, px); view = mix(view, vec3(.16), hang > 0. ? line(g.y, hang, .04, px) : 0.); gGlow = keepGlow; sun = sunny(q, box); ao = .8; }
          }
        } else if (kind == SHOP && st == 10) { view = face == 3 ? mix(vec3(.55, .30, .24), vec3(.62, .58, .5), step(.5, fract(floor(q.x / .3) * .5 + floor(q.z / .3) * .5))) : face < 3 ? pillar(q, wall, seed, px) : wall * .8; gGlow += vec3(1., .8, .5) * view * .25 * uNight; }
        if (kind == SHOP && st == 10) {
          vec4 thing = wayside(p, q.z, w, id.x, st, u, seed, bays, px);
          if (thing.w > 0.) { vec3 at = vec3(p + rD.xy / max(rD.z, 1e-3) * thing.w, thing.w); view = thing.rgb; n = vWorldN; sun = sunny(at, box); ao = .75; gGlow = keepGlow + thing.rgb * vec3(1., .85, .6) * .4 * uNight; }
          else if (face == 3 && q.z > 1.4) view *= .7;
        }
        if (kind == DECK) { view *= face == 4 ? .5 : 1.; }
        gGlow += vec3(1., .93, .78) * view * lampOn * (kind == DECK ? .35 : .75) * (face == 4 ? 1.4 : 1.);
        // Glass balustrade on private balconies
        if (kind == BALCONY && !hdb && p.y < box.y + 1.1 && box.y < .5 && !((st == 8 || st == 9) && id.y < .5)) { float f = .16 + .6 * pow(1. - abs(dot(V, vWorldN)), 4.); view = mix(view * .85, skyIn(reflect(V, vWorldN)), f); view = mix(view, vec3(.7), line(p.y, box.y + 1.1, .03, px)); }
      }
      // Pixels that are part wall, part opening
      gGlow = mix(keepGlow, gGlow, mask);
      if (mask > .5) { gN = mix(vWorldN, n, near); gSun = mix(1., sun, near); gAo = mix(1., ao, near); }
      col = mix(wall, view, mask);
      vec3 farCol = mix(wall, paneFar, mask * .85);
      col = mix(farCol, col, near); gGlow *= near;
    } else {
      float cover = kind == 0 ? 0. : (box.z - box.x) * (box.w - box.y) / (w * h);
      cover = clamp(cover, 0., 1.);
      float shown = 1. - smoothstep(.3, .9, px / 1.1);
      col = mix(wall, paneFar, mix(cover, mask, shown) * .85);
    }
    if (near < 1. && kind != 0) {
      float shown = 1. - smoothstep(.3, 1.2, px / 1.1), cover = clamp((box.z - box.x) * (box.w - box.y) / (w * h), 0., 1.);
      gGlow += lampHue * uNight * (1. - near) * shown * mask * (kind == WINDOW || kind == CURTAIN || kind == BALCONY ? lampOn_ : step(1. - litFar, fract(r * 17.31))) * .8;
    }
    if (uNight > 0. && role != 3 && y > start && y < roomTop) {
      float away = uNight * smoothstep(.3, 1.2, px / 1.1); bool office = (st == 11 || st == 12) && cat != 13;
      gGlow += afar(st, vec2(u, office ? y - gh : y), vec2(w, h), seed, px) * away * (office ? step(gh, y) : 1.);
      if (office && top > 60. && start < .1) gGlow += vec3(1., .82, .55) * .55 * away * band(y, .5, gh - .8, px); // the lobby
      if (office && top > 100. && fract(seed * 9.1) < .4) gGlow += mix(vec3(1., .84, .6), vec3(.75, .88, 1.), step(.2, fract(seed * 9.1))) * .5 * uNight * band(y, top - 4.2, top - 1., px); // some light the screen round their roof
    }

    // ---------------- shop signs and awnings sit on the wall above the opening
    if (shops && fits && near > 0.) {
      float lo = st == 10 ? gh - .72 : gh - 1.05, hi = gh - .12;
      float board = band(p.x, .2, w - .2, px) * band(p.y, lo, hi, px), wide = min(w - .4, (hi - lo) * 5.2);
      vec2 t = vec2(clamp((p.x - w * .5) / wide + .5, .012, .988), (p.y - lo) / (hi - lo));
      float own, trade_ = tradeAt(st, id.x, w, u, seed, bays, own); float word = shopArt(trade_, 0, t, px / vec2(wide, hi - lo)).r; vec3 face_ = signPaint(word, own, trade_, t.y);
      // Shops of malls and offices have a name. Where none is on record, a plain board in a quiet colour claims less than the word for a trade
      if (cityStyle(st) && !gNamed) face_ = mix(vec3(.075, .070, .066), vec3(.56, .53, .48), step(.45, own)) * (.93 + .12 * t.y);
      col = mix(col, face_, board * near); gGlow = mix(gGlow, face_ * (.10 + .75 * uNight), board * near);
      if (board > .5) { gN = vWorldN; gSun = 1.; gAo = 1.; }
      col *= 1. - .45 * near * band(p.y, lo - .18, lo, .02) * (1. - board);
    }
    // Close up: window grilles on homes, and lamps beside the ways in
    bool barred = hdb && st < 4 && !ground_ && (kind == WINDOW || kind == BALCONY) && fract(r * 7.7) < (st == 3 ? .45 : .7);
    if (barred || ((st == 8 || st == 9 || (st == 10 && id.y < 1.)) && kind == WINDOW && seed > .25)) { float bars = grille(p, box, fract((barred ? r : seed) * 9.), px) * mask; col = mix(col, fract((barred ? r : seed) * 13.) < .6 ? vec3(.80, .79, .76) : vec3(.07), bars); gGlow *= 1. - bars; }
    if (fits && start < .1 && ((kind == LOBBY && mod(id.x, 4.) == 1.) || ((st == 8 || st == 9) && id.y < .5 && kind == BALCONY) || (st == 10 && ground_ && mod(id.x, 2.) < 1.))) {
      vec4 lamp = wallLamp(p, min(box.x * .5, .16), st == 10 ? 2.75 : 2.2, px);
      col = mix(col, lamp.rgb, lamp.a);
    }
    // Soft darkening where walls meet the ground
    gAo *= mix(.72, 1., smoothstep(0., 5., y - start));
    if (st == 11 && near < 1. && kind != 0) { // from far away a glass tower is mostly what it mirrors
      float cover = clamp((box.z - box.x) * (box.w - box.y) / (w * h), 0., 1.), shown = 1. - smoothstep(.3, .9, px / 1.1), tilt = 1. - smoothstep(1.5, 5., px);
      vec3 n = normalize(vWorldN + ((h21(floor(vec2(u / 3., y / h)) + seed * 50.) - .5) * T * .008 + vec3(0., (vnoise(vec2(u, y) * .06 + seed * 70.) - .5) * .10 + (h21(floor(vec2(u / 3., y / h)) + seed * 70.) - .5) * .008, 0.)) * tilt);
      float slope = 1. - abs(dot(V, n)), k = (1. - near) * ink * mix(cover, mask, shown);
      vec3 pane_ = cityIn(reflect(V, n), seed) * mix(glassOf(seed), min(vBase * 2., 1.2), .15);
      col = mix(col, pane_, (.72 + .22 * slope * slope) * k); col *= 1. - .10 * k * (1. - shown) * step(.5, fract(floor(y / h / 4.) * .5));
    }
    if (st == 11 || st == 6) { float glint = pow(max(dot(reflect(V, vWorldN), uSunDir), 0.), 90.); gGlow += vec3(1., .9, .7) * glint * .6 * (1. - uNight) * ink; }
  } else {
    // ---------------- roofs, columns and rooftop plant
    vec2 xz = vWp.xz; float grain = vnoise(xz * .35) * .5 + vnoise(xz * 2.3) * .5 * mid, w2 = max(fwidth(vWp.x), fwidth(vWp.z));
    float close = 1. - smoothstep(.03, .14, w2);
    // Floors and ceilings know where they are in the building, see cap3() in solids.ts: metres from its middle, its half size, and how far the open side is
    bool placed = vW.z < -.5; float packed_ = floor(-vW.z - .5); vec2 in_ = vec2(u, vSpan), room_ = vec2(mod(packed_, 512.), floor(packed_ / 512.)) * .25;
    float rim = min(room_.x - abs(in_.x), room_.y - abs(in_.y));
    if (role == 9) {
      // Flat roofs: concrete and waterproofing in sheets, dark where rain stands and dries, patched here and there
      float sort = fract(seed * 13.7);
      if (hdb) sort = sort < .6 ? .1 : .8; // HDB roofs are bare slabs: only the two grey concretes
      vec3 cover = sort < .38 ? vec3(.40, .40, .38) : sort < .60 ? vec3(.29, .30, .30) : sort < .76 ? vec3(.27, .34, .30) : sort < .90 ? vec3(.52, .51, .48) : vec3(.40, .29, .23);
      col = mix(col, cover * .86, .85 * ink) * (.86 + .24 * grain) * (.88 + .20 * fract(seed * 7.3));
      vec2 g = abs(fract(xz / 3.) - .5), sheet = floor(xz / vec2(6., 3.)); col *= 1. - .10 * close * step(.488, max(g.x, g.y));
      float pond = vnoise(xz * .13 + seed * 40.) * .7 + vnoise(xz * .55) * .3, some = ink * (1. - smoothstep(1.5, 5., w2));
      col *= 1. - some * (.20 * smoothstep(.52, .72, pond) + .12 * smoothstep(.03, .0, abs(pond - .53)) + .10 * (h21(sheet + floor(seed * 91.)) - .5));
      col = mix(col, vec3(.30, .31, .30), some * .5 * step(.955, h21(sheet * 1.7 + floor(seed * 37.))));
      if (hdb && placed) { // thin concrete slabs on stubs keep the sun off the roof below. Some were changed, some are dark with moss
        vec2 cell = in_ / vec2(1.2, .6), id = floor(cell), at = abs(fract(cell) - .5) * vec2(1.2, .6), size = vec2(.6, .3) - at;
        float seen = 1. - smoothstep(.15, .7, w2), shade = h21(id + floor(seed * 71.)), fine_ = 1. - smoothstep(.02, .10, w2);
        col *= 1. + seen * (.24 * shade - .12 + (shade > .97 ? .18 : 0.)); col *= 1. - .55 * fine_ * (1. - smoothstep(.012, .012 + w2, min(size.x, size.y)));
      }
    }
    else if (role == 10) {
      float s = fract(u / .28); gN = normalize(vWorldN + T * (s - .5) * .9 * close); float row = fract(vWp.y / .16);
      col *= (.88 + .24 * vnoise(vec2(u * 1.7, vWp.y * 3.))) * (1. - .28 * close * step(.82, row));
    } else if (role == 11 && placed) { // rows of panels, two deep, in pale frames, see SOLAR_ROW in solids.ts
      float q = (fract(in_.y / 2.6 + .5) - .5) * 2.6; vec2 at = vec2(abs(fract(in_.x / 1.7) - .5) * 1.7, abs(abs(q) - .475));
      float frame_ = 1. - smoothstep(.0, .03 + w2, min(.85 - at.x, .475 - at.y)), fine_ = 1. - smoothstep(.01, .05, w2);
      vec2 cells = abs(fract(vec2(in_.x, q) / .158) - .5);
      col = vec3(.018, .032, .07) * (.8 + .4 * h21(floor(vec2(in_.x / 1.7, q / .95 + 7.)))); col += .035 * fine_ * step(.47, max(cells.x, cells.y));
      col = mix(col, vec3(.42, .45, .48), frame_ * mix(.35, .9, close)); col = mix(col, skyIn(reflect(V, vWorldN)), .16);
    } else if (role == 11 && st != 13 && abs(vWorldN.y) < .5) { // under the panels: legs in front of deep shade
      col = mix(vec3(.05, .05, .048), vec3(.42, .43, .43), step(abs(fract(u / 1.7) - .5), .03) * close); gAo *= .6;
    } else if (role == 11) { vec2 g = abs(fract(vec2(dot(xz, vec2(.8, .6)), dot(xz, vec2(-.6, .8)))) - .5); col = mix(vec3(.030, .055, .11), vec3(.35, .40, .46), close * step(.47, max(g.x, g.y))); col = mix(col, skyIn(reflect(V, vWorldN)), .22); }
    else if (role == 12) { col = vec3(.62, .64, .63) * (.9 + .2 * grain); if (abs(vWorldN.y) < .1) col *= 1. - .35 * close * step(.5, fract(vWp.y * 7.));
      else if (placed) { // the fans of machines, one in each square, see machine() in solids.ts
        vec2 at = vec2(mod(in_.x + 1., 2.) - 1., in_.y); float far = length(at), blade = fract(atan(at.y, at.x) * .796);
        col = mix(col, vec3(.09) + .16 * step(.55, blade) + .3 * step(far, .16), (1. - smoothstep(.76, .82, far)) * ink); } }
    else if (role == 13) {
      col *= .92 + .12 * grain;
      if (st == 5) { // car park decks: painted concrete with rain marks under the top edge
        vec2 at = vec2(dot(xz, vec2(-vWorldN.z, vWorldN.x)), y);
        if (abs(vWorldN.y) < .5) { col *= skin(uPlaster, at, 1.8, .9, T, close); col *= 1. - .15 * close * smoothstep(.4, .95, vnoise(vec2(at.x * 3., y * .5))); }
        else col *= .7;
        if (vSpan < -.5 && ink > 0.) { // the outside of a parapet: a painted stripe, a steel rail, or plants that hang over it. Which one is made up
          float v = y + vSpan, way = fract(seed * 5.3), leaf = vnoise(vec2(u * 1.1, seed * 30.)) * .6 + vnoise(vec2(u * 6., v * 5.)) * .4;
          vec3 strong = mix(accent, accent * accent, .5);
          if (way < .4) col = mix(col, strong, .9 * band(v, way < .2 ? -.46 : .55, way < .2 ? .0 : .95, px));
          else if (way < .65) {
            float open_ = band(v, .28, .98, px), bar = mix(.28, step(.72, fract(u / .13)), 1. - smoothstep(.02, .06, px)), post = step(abs(fract(u / 1.9) - .5), .018);
            col = mix(col, mix(vec3(.035, .036, .036), mix(vec3(.55), strong, .6), max(max(bar, post), line(v, .98, .05, px))), open_);
          } else if (way < .85) {
            float bush = smoothstep(-.06, .06, v - 1.02 + 1.1 * leaf * step(.35, fract(floor(u / 7.6) * .37 + seed * 7.)));
            col = mix(col, mix(vec3(.035, .085, .02), vec3(.12, .20, .045), vnoise(vec2(u, v) * 13.)), bush * .95);
          }
          col *= 1. - .3 * mid * line(v, -.42, .04, px);
        }
        gGlow += col * uNight * .04;
      }
      if (hdb && y < .139 && abs(vWorldN.y) < .5) { // the plinth on a slope: small tiles under a pale edge, wet and dark at the foot
        vec2 at = vec2(dot(xz, vec2(-vWorldN.z, vWorldN.x)), y), t = abs(fract(at / vec2(.2, .1)) - .5); float edge = step(-.02, y);
        vec3 tile = fract(seed * 7.1) < .5 ? vec3(.34, .19, .12) : vec3(.36, .34, .30);
        col = mix(tile * (.85 + .3 * h21(floor(at / vec2(.2, .1)))) * (1. - .35 * close * step(.45, max(t.x, t.y))), vec3(.55, .54, .50), edge);
        col *= .92 + .12 * grain;
      } else if (hdb && y < 3.4) { // void deck columns: tiled or painted to shoulder height, scuffed at the foot
        vec2 at = vec2(dot(xz, vec2(-vWorldN.z, vWorldN.x)), y), t = abs(fract(at / vec2(.2, .1)) - .5); float way = fract(seed * 3.1), tiled = step(.62, way);
        if (way < .45) { // one colour from floor to ceiling, over a dark skirting
          float k = fract(seed * 5.7); vec3 warm = k < .4 ? vec3(.74, .66, .47) : k < .6 ? vec3(.72, .44, .22) : k < .75 ? vec3(.62, .68, .62) : k < .88 ? vec3(.50, .60, .68) : vec3(.74, .73, .69);
          col = mix(col, warm, .85); if (y < .30) col *= .5;
        } else if (y > .14 && y < 1.36) { col = mix(mix(accent, vec3(dot(accent, vec3(.33))), .25) * .8, vec3(.42, .36, .30), tiled); col *= 1. - tiled * .3 * close * step(.46, max(t.x, t.y)); }
        col *= skin(uPlaster, at, 1.4, 1.2, T, close) * (1. - .35 * smoothstep(.5, .0, y - .14 - .25 * vnoise(at * 6.)));
        gSun = 1. - smoothstep(1.9, 2.4, y);
        float pick = h21(floor(vWp.xz / 3.1) + floor(vWorldN.xz * 2.5) + seed * 9.);
        if (pick < .16 && vSpan > .5) { // a notice, or a sign that says what not to do here
          vec2 q = vec2(u - vSpan * .5, y - 1.72); float in_ = 1. - smoothstep(0., px, max(abs(q.x) - .15, abs(q.y) - .21));
          vec3 sheet = pick < .06 ? vec3(.80) : mix(vec3(.80, .79, .74), paint(pick * 6.), step(.02, q.y) * .8);
          sheet *= 1. - .5 * close * step(q.y, .0) * step(.5, fract(q.y / .035)) * step(abs(q.x), .12);
          if (pick < .06) { float r_ = length(q - vec2(0., .07)); sheet = mix(sheet, vec3(.62, .03, .03), max(line(r_, .095, .022, px), step(r_, .095) * line(q.x + q.y - .07, 0., .018, px))); }
          col = mix(col, sheet, in_);
        }
      }
    }
    else if (role == 14) {
      col = mix(col, vec3(.85), .4) * .85; gAo = .75; gGlow += vec3(1., .92, .75) * uNight * .22 * smoothstep(.6, .9, vnoise(xz * .35 + 3.));
      if (hdb || st == 5) {
        // Under the first floor: painted slab, beams, pipes and strip lights
        vec2 g = placed ? in_ : xz, b = abs(fract(g / vec2(6., 5.) + .5) - .5) * vec2(6., 5.); float beam = 1. - smoothstep(.16, .16 + w2, min(b.x, b.y));
        // Daylight reaches in from the open sides, by way of the floor
        float day = placed ? exp(-max(rim, 0.) / 4.5) : .3;
        if (st == 5) col *= .72; else { col = mix(col, vec3(.86, .85, .81), .6); gAo = .62 + .4 * day; }
        gGlow += col * (uNight * .25 + (1. - uNight) * vec3(.17, .165, .15) * (st == 5 ? .5 * day : .35 + day));
        col *= mix(1., .75 + .5 * texture2D(uPlaster, g / 3.4).b, close);
        // Beams hang below the slab: one side catches the light, and a soft line lies beside them
        float side_ = b.x < b.y ? fract(g.x / 6. + .5) - .5 : fract(g.y / 5. + .5) - .5;
        float soft = (1. - smoothstep(.16, .55, min(b.x, b.y))) * (1. - beam);
        float dim = (1. - .20 * soft * mid) * mix(1., side_ > 0. ? .92 : .80, beam * mid); col *= dim; gGlow *= dim;
        vec2 l = abs(fract(g / vec2(6., 5.)) - .5) * vec2(6., 5.); float strip = band(l.x, -1., .62, w2) * band(l.y, -1., .06, w2);
        col = mix(col, vec3(.92), strip); gGlow += vec3(1., .96, .86) * strip * mix(.25, 1.6, uNight);
        float pipe = abs(fract(g.y / 10. + .33) - .5) * 10.; col *= 1. - .22 * close * band(pipe, .035, .07, w2);
        if (hdb) { // gas in yellow, water in white, clipped under the slab
          float gas = abs(g.y - room_.y * .38), water = abs(abs(g.x) - room_.x * .55); if (!placed) gas = water = 9.;
          vec3 yellow = vec3(.70, .47, .05); float a = 1. - smoothstep(.035, .035 + w2, gas), b2 = 1. - smoothstep(.05, .05 + w2, water);
          col *= 1. - .35 * mid * max(band(gas, .03, .14, w2 + .03), band(water, .04, .17, w2 + .03));
          col = mix(col, vec3(.80, .80, .77), b2); col = mix(col, yellow, a); gGlow = mix(gGlow, col * (uNight * .25 + (1. - uNight) * (.06 + .15 * day)), max(a, b2));
        }
      }
    }
    else if (role == 15) {
      vec2 g = placed ? in_ : xz;
      if (st == 5) { // LOTS: bare concrete, darker where tyres run, white lines
        col = vec3(.42, .415, .40) * (.86 + .24 * grain) * mix(1., .6 + .8 * texture2D(uPlaster, g / 3.1).b, close);
        if (placed) { col *= 1. - .16 * smoothstep(4.6, 5.6, rim) * (1. - smoothstep(9., 11., rim)); col = mix(col, vec3(.86), lots(in_, room_, w2)); }
      } else {
        vec2 t = abs(fract(g / .6) - .5); col = vec3(.50, .48, .45) * (.92 + .14 * grain) * (1. - .14 * close * step(.475, max(t.x, t.y)));
        if (hdb && seed < .72) { // smooth screed, or pale tiles, in most decks
          bool screed = seed < .48; vec2 s2 = abs(fract(g / (screed ? 6. : .4)) - .5);
          col = (screed ? vec3(.46, .46, .44) : vec3(.58, .53, .45)) * (.93 + .12 * grain) * (1. - (screed ? .3 : .16) * close * step(screed ? .4975 : .485, max(s2.x, s2.y)));
          if (screed) col *= mix(1., .90 + .20 * vnoise(xz * 1.1), close);
        }
        if (hdb) col *= mix(1., (.5 + texture2D(uPlaster, g / 2.6).b) * (.93 + .14 * h21(floor(g / .6))) * (1. - .22 * smoothstep(.55, .8, vnoise(xz * .7))), close);
      }
      gAo = .8; gGlow += col * vec3(1., .88, .66) * uNight * .4;
    }
    else if (role == 16) { // the lift core of a void deck: lifts on one long side, a riser and hose reel on the other, stairs at the ends
      float c = u - vSpan * .5, v = y - .14; vec2 t = abs(fract(vec2(u, v) / .3) - .5);
      col = mix(col, accent, v < 1.2 ? .55 : .1) * (1. - .12 * close * step(.46, max(t.x, t.y)));
      if (hdb) {
        col *= skin(uPlaster, vec2(u, y), 2., .8, T, close) * (1. - .3 * smoothstep(.5, .0, v - .25 * vnoise(vec2(u, y) * 6.)));
        // No sun gets this far in at the height of the ceiling, and the shadow map is too coarse to know
        gSun = 1. - smoothstep(1.7, 2.2, y);
        gAo = .7 * mix(.72, 1., smoothstep(0., .5, 3.1 - v)); gGlow += col * (1. - uNight) * .07;
        if (vSpan > 5.6 && dot(vWorldN.xz, vec2(.83, .56)) > 0.) {
          float d = abs(abs(c) - .95), lift = band(d, -1., .45, px) * band(v, -1., 2.1, px), frame_ = band(d, -1., .54, px) * band(v, -1., 2.19, px);
          vec3 steel = vec3(.50, .52, .53) * (.9 + .16 * vnoise(vec2(u * 60., v * 1.5))) * (.85 + .3 * smoothstep(0., 2.1, v));
          col = mix(col, vec3(.33, .34, .35), frame_); col = mix(col, steel, lift); col *= 1. - .75 * lift * line(d, 0., .006, px);
          float call = band(abs(c), -1., .075, px) * band(v, .9, 1.3, px); col = mix(col, vec3(.45, .46, .47), call);
          float lamp = 1. - smoothstep(.018, .018 + px, min(length(vec2(c, v - 1.05)), length(vec2(c, v - 1.17)))); col = mix(col, vec3(1., .55, .2), lamp); gGlow += vec3(1., .45, .1) * lamp * .5;
          float shown = band(d, -1., .17, px) * band(v, 2.27, 2.42, px); col = mix(col, vec3(.02), shown);
          float digit = shown * band(d, .02, .05, px) * band(v, 2.30, 2.39, px); gGlow += vec3(1., .12, .05) * digit;
          // Notices in frames beside the lifts
          float e = abs(c) - 2.35, sheet = floor((v - 1.) / .42), paper = band(abs(e), -1., .16, px) * band(abs(v - 1.21 - sheet * .42), -1., .18, px) * step(0., sheet) * step(sheet, 1.);
          col = mix(col, mix(vec3(.84, .83, .78), paint(h21(vec2(sheet, seed * 50. + sign(c)))), .35 * step(.1, abs(v - 1.21 - sheet * .42))), paper);
        } else if (vSpan > 5.6) {
          float door = band(abs(c - 2.35), -1., .5, px) * band(v, .1, 2.1, px); col = mix(col, vec3(.40, .42, .42), door);
          col *= 1. - .6 * door * max(line(c, 2.35, .006, px), step(.5, fract(v / .05)) * step(v, .7) * step(.25, v) * step(.08, abs(c - 2.35)) * step(abs(c - 2.35), .42) * fine);
          float reel = band(abs(c + 2.35), -1., .42, px) * band(v, .35, 1.45, px), edge_ = band(abs(c + 2.35), -1., .37, px) * band(v, .4, 1.4, px);
          col = mix(col, mix(vec3(.30, .02, .02), vec3(.52, .035, .03), edge_), reel); col = mix(col, vec3(.85), edge_ * band(v, 1.12, 1.22, px) * band(abs(c + 2.35), -1., .24, px) * step(.35, fract(c / .075)));
        } else {
          // Stairs going up behind an open doorway
          float way = band(abs(c), -1., .62, px) * band(v, -1., 2.15, px);
          vec3 d = vec3(dot(V, T), V.y / max(uLift, .2), max(-dot(V, vWorldN), 1e-3));
          float side_ = ((d.x > 0. ? .62 : -.62) - c) / (abs(d.x) < 1e-4 ? 1e-4 : d.x), flight = max(v, 0.) / max(.6 * d.z - d.y, 1e-3), go = min(side_, flight), z = d.z * go, at_ = v + d.y * go;
          vec3 up = side_ < flight ? mix(vec3(.60, .60, .57), accent, at_ < z * .6 + 1. ? .4 : 0.) : mix(vec3(.40, .39, .37), vec3(.20, .195, .185), step(.45, fract(z / .28)));
          if (side_ >= flight) up = mix(up, vec3(.55, .43, .08), step(.86, fract(z / .28 + .41)) * .8);
          up *= mix(.75, .10, clamp(z / 3.2, 0., 1.)) * (d.y > 0. && at_ > 2.6 ? .4 : 1.);
          col = mix(col, up, way); gSun *= 1. - way;
          col = mix(col, vec3(.02, .22, .10), band(abs(c), -1., .24, px) * band(v, 2.27, 2.45, px));
          gGlow += vec3(.1, .8, .35) * band(abs(c), -1., .2, px) * band(v, 2.31, 2.41, px) * .35;
        }
      } else gAo = .7;
      gGlow += col * vec3(1., .9, .7) * uNight * .5;
    }
    else if (role == 17) { col = mix(col, vec3(.66, .69, .70), .5 * ink) * (.93 + .1 * grain); if (vWorldN.y > .5) { float k = dot(xz, vec2(.92, .39)) / .9; gN = normalize(vWorldN + vec3(.92, 0., .39) * cos(k * 6.283) * .22 * (1. - smoothstep(.12, .5, w2))); col = mix(col, vec3(.80, .86, .88), .5 * step(.93, fract(k / 9.)) * ink); } }
    else if (role == 18) { col = vec3(.40, .395, .38) * (.88 + .2 * grain); if (placed) col = mix(col, vec3(.9), .8 * lots(in_, room_, w2)); }
    else if (role == 19) { // the garden on a car park of a precinct: lawn, beds, winding paths and round play floors. Where they lie is made up
      vec2 q = in_ + seed * 40., bend = vec2(7. * sin(q.y * .07 + seed * 9.), 6. * sin(q.x * .09 + seed * 5.)), g = abs(fract((q.yx + bend.yx) / vec2(27., 41.)) - .5) * vec2(27., 41.);
      float n = vnoise(q * .8), bed = smoothstep(.58, .62, vnoise(q * .13 + 7.)), way = 1. - smoothstep(1.1, 1.1 + max(w2, .05), min(g.x, g.y));
      vec2 c = floor(q / 44.), o = (fract(q / 44.) - .5) * 44.; float h = h21(c + seed * 31.), play = step(.62, h) * (1. - smoothstep(6., 6. + max(w2, .05), length(o)));
      col = mix(vec3(.150, .225, .060), vec3(.200, .275, .085), n) * (.9 + .2 * grain);
      float fine = 1. - smoothstep(.03, .12, w2); col *= 1. + fine * (vnoise(q * 9.) * .22 + vnoise(q * vec2(41., 37.)) * .34 - .28);
      col = mix(col, vec3(.060, .125, .035) * (.6 + .9 * n) * (1. + fine * (vnoise(q * 14.) - .5)), bed);
      col = mix(col, vec3(.52, .49, .44) * (.9 + .2 * grain), way);
      col = mix(col, mix(vec3(.50, .16, .09), vec3(.08, .26, .36), step(.8, h)) * (.92 + .16 * grain), play);
    }
    if (role > 12 && role < 17) gAo *= mix(.8, 1., smoothstep(0., 2., y));
  }
  // The data view keeps the shapes but lets the colour speak
  col = mix(col, vBase * (.55 + .45 * clamp(dot(col, vec3(.4)) / max(dot(vBase, vec3(.4)), .05), 0., 1.15)), uData);
  gGlow *= 1. - .7 * uData;
  // Painted walls lose their warmth after dark, so lit windows stand out
  diffuseColor.rgb = mix(col, col * mix(vec3(.50, .56, .74), vec3(.60, .58, .56), uStreet), uNight);
  // Street lamps light the lowest floors, as they do the road
  gGlow += diffuseColor.rgb * vec3(1., .82, .58) * .5 * uNight * uStreet * (1. - .7 * uData) * exp(-max(y, 0.) / 7.);`;

export function buildingMaterial() {
  const m = patch(new THREE.MeshLambertMaterial(), 'building', { vertPars: VERT_PARS, vert: VERT, vertEnd: CULL, fragPars: FRAG_PARS, frag: FRAG, fragEnd: 'outgoingLight += gGlow;' });
  const inner = m.onBeforeCompile, skins = wallTextures();
  m.onBeforeCompile = (s, r) => {
    inner.call(m, s, r);
    Object.assign(s.uniforms, skins, TRADES);
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);')
      .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= gSun; reflectedLight.indirectDiffuse *= gAo;');
  };
  return m;
}

/** Keeps hidden building types out of the shadow map. */
export const buildingDepth = () => patch(new THREE.MeshDepthMaterial(), 'buildingDepth', { vertPars: 'attribute vec4 aInfo; uniform float uShow[14];', vertEnd: CULL });
