/**
 * Walls of condominiums, offices, hotels, malls and factories. Used inside the shader in facades.ts.
 * Each kind has five designs that are common in Singapore. `va` picks one, and buildings of one estate share it (see kin() in solids.ts).
 */
export const CITY = /* glsl */ `
  #define LOBBY 9
  bool cityStyle(int st){ return st == 6 || st == 7 || st == 11 || st == 12 || st == 13 || st == 15; }

  /** Bay width, floor height, ground floor height. */
  void cityBays(int st, int cat, float va, float top, inout float bw, inout float fh, inout float gh){
    if (st == 6 || st == 7) { bw = va < 1. ? 3.6 : va < 2. ? 3.9 : va < 3. ? 4.4 : va < 4. ? 3. : 4.; fh = 3.2; gh = st == 6 ? 4.2 : 0.; }
    else if (st == 11) { bw = va < 1. ? 1.5 : va < 2. ? 3. : va < 3. ? 2.4 : va < 4. ? 4.2 : 1.5; fh = va == 3. ? 4. : 3.9; gh = top > 60. ? 8. : 5.5; }
    else if (st == 12) { bw = cat == 13 ? 3.9 : va < 1. ? 3.2 : va < 2. ? 4.5 : va < 3. ? 2.2 : va < 4. ? 3.6 : 6.; fh = cat == 13 ? 3.2 : 3.6; gh = cat == 13 ? 5.2 : 4.4; }
    else if (st == 13) { bw = va == 1. ? 4.5 : va == 2. ? 3. : 6.; fh = 5.; gh = 5.4; }
    else if (st == 15) { bw = va == 2. ? 8. : va == 4. ? 3. : 6.; fh = va == 2. ? 5.5 : 4.4; gh = 5.5; }
  }

  /** Metal slats, upright or level, that fade to their average colour far away. */
  vec3 slats(vec3 c, float x, float pitch, float dark, float px){
    float f = fract(x / pitch), k = smoothstep(.0, .12, f) * (1. - smoothstep(.55, .7, f));
    return c * mix(mix(1., dark, .45), mix(dark, 1., k), 1. - smoothstep(pitch * .25, pitch * .8, px));
  }
  /** An advertising panel: colour fields, a big shape and lines of text too small to read. */
  vec3 poster(vec2 g, float h){
    vec3 a = .5 + .45 * cos(6.283 * (h * 3. + vec3(0., .33, .67))), b = .5 + .45 * cos(6.283 * (h * 7. + .4 + vec3(0., .25, .5)));
    vec3 c = mix(a * a, b * b, smoothstep(.1, .9, g.y + .3 * sin(g.x * 3. + h * 20.)));
    float d = length((g - vec2(.3 + .4 * fract(h * 11.), .58)) * vec2(1., 1.3));
    c = mix(c, vec3(.92, .86, .78), smoothstep(.27, .25, d)); c = mix(c, a * .4, smoothstep(.15, .13, d));
    float rows = step(.35, fract(g.y * 22.)) * step(.08, g.y) * step(g.y, .21) * step(.1, g.x) * step(g.x, .55 + .35 * h21(vec2(floor(g.y * 22.), h)));
    return mix(c, vec3(.96), rows);
  }
  /** Stone floor, panelled wall with lift doors and rows of downlights, behind clear glass. */
  vec3 lobby(vec2 p, vec4 box, float h){
    vec3 q; int face = enter(p, box, 7., q);
    vec3 panel = h < .35 ? vec3(.42, .27, .15) : h < .7 ? vec3(.66, .62, .55) : vec3(.20, .21, .22), col;
    if (face == 0) {
      col = panel * (.85 + .15 * step(.02, fract(q.x / 1.2)));
      col *= 1.1 + .9 * smoothstep(3., .0, abs(q.y - 3.4)) * smoothstep(.5, .1, abs(fract(q.x / 1.8) - .5)); // washed by the downlights
      float d = abs(fract(q.x / 5.) - .5) * 5.;
      if (d < .75 && q.y < 2.5) col = vec3(.62, .63, .62) * (d < .02 ? .3 : 1.); else if (d < .95 && q.y < 2.7) col = vec3(.12);
    } else if (face == 3) { vec2 t = step(.02, fract(q.xz / 1.2)); col = vec3(.58, .55, .50) * (.85 + .15 * t.x * t.y); }
    else if (face == 4) { vec2 c = fract(q.xz / vec2(1.8, 1.6)) - .5; col = mix(vec3(.72, .70, .66), vec3(3., 2.7, 2.2), smoothstep(.09, .06, length(c))); }
    else col = panel * .8;
    return col * mix(1., .55, clamp(q.z / 7., 0., 1.));
  }

  /** What each sign in signs.ts sells: 0 goods on shelves, 1 food, 2 chairs and mirrors, 3 clothes, 4 round things in rows. */
  const int TRADE[48] = int[48](1,1,0,2, 2,0,4,0, 1,0,2,2, 1,1,4,0,  0,1,1,3, 0,4,1,0, 1,0,0,1, 3,1,2,0,  3,3,0,2, 2,3,1,1, 2,2,0,0, 0,2,3,2);
  /** Looks down on a round thing at height y, repeated every gap metres. Gives how far from its middle. */
  float discAt(vec2 p, float y, float gap, float far, out vec2 cell){
    float t = (y - p.y) / min(rD.y, -1e-3), z = rD.z * t, x = p.x + rD.x * t; cell = floor(vec2(x, z) / gap);
    return rD.y < 0. && t > 0. && z > .35 && z < far ? length(fract(vec2(x, z) / gap) - .5) * gap : 9.;
  }
  /** Legs and edges of the tables and stools that discAt lays out: seen from the side, row behind row. */
  vec3 legs(vec2 p, vec3 q, vec3 col, float gap, float tall, float half_, float far, vec3 tone){
    for (float z = gap * .5; z < far; z += gap) {
      if (z > q.z || z < .35) continue;
      vec2 a = p + rD.xy * z / max(rD.z, 1e-3); float x = abs(fract(a.x / gap) - .5) * gap;
      if (a.y > 0. && a.y < tall && (x < .035 || (a.y > tall - .045 && x < half_) || (a.y < .03 && x < half_ * .55))) return a.y > tall - .045 ? tone : vec3(.22);
    }
    return col;
  }
  /** Inside a shop, fitted out for its trade. */
  vec3 interior(vec2 p, vec4 box, float h, int trade){
    if (trade == 0) return shop(p, box, h);
    vec3 q; int face = enter(p, box, 5., q);
    vec3 theme = mix(vec3(.90, .87, .80), paint(fract(h * 7.)), trade == 1 ? .12 : .06), col; vec2 cell; float side = face == 0 ? q.x : q.z;
    if (face == 3) { vec2 t = step(.03, fract(q.xz / .6)); col = (trade == 3 ? vec3(.48, .36, .25) : vec3(.62, .60, .56)) * (.85 + .15 * t.x * t.y); }
    else if (face == 4) col = mix(vec3(.78), vec3(2.2, 2.1, 1.9), step(.35, fract(q.z / 1.5)) * step(fract(q.z / 1.5), .5) * step(.2, fract(q.x / 1.8)));
    else {
      col = theme * .82;
      if (trade == 1) { // tiled wall, a counter and lit pictures of the dishes above it
        col = theme * (q.y < 1.6 ? .7 + .1 * step(.06, fract(q.y / .2)) * step(.06, fract(side / .2)) : .8);
        if (q.y > 2.05 && q.y < 2.75 && face == 0) { vec2 c = fract(vec2(side / .9, (q.y - 2.05) / .7)); vec3 dish = mix(vec3(.75, .32, .08), vec3(.85, .68, .30), h21(vec2(floor(side / .9), h * 60.))); col = mix(vec3(.12, .05, .04), mix(vec3(.95), dish * 1.3, smoothstep(.3, .24, length(c - .5))), step(.06, c.x) * step(c.x, .94)) * 1.4; }
        else if (q.y < 1.05 && face == 0) col = q.y > .97 ? vec3(.8) : vec3(.45, .47, .48);
      } else if (trade == 2) { // mirrors with a light over each
        float c = fract(side / 1.6) * 1.6; if (c > .35 && c < 1.25 && q.y > .95 && q.y < 2.15) col = mix(vec3(.50, .56, .58), vec3(.72, .76, .77), fract((q.y + side) * .8)); if (c > .35 && c < 1.25 && q.y > 2.2 && q.y < 2.27) col = vec3(2.4, 2.2, 1.8); if (q.y > .8 && q.y < .88) col = vec3(.35, .25, .17);
      } else if (trade == 3) { // two rails of clothes
        float y2 = mod(q.y, 1.25), s = floor(side / .11), k = h21(vec2(s, floor(q.y / 1.25) + h * 70.)), group = h21(vec2(floor(s / 7.), h * 33. + floor(q.y / 1.25)));
        if (q.y < 2.5 && y2 > .28 + .25 * k && y2 < 1.08) col = mix(paint(group), vec3(.75, .72, .66), .35 + .3 * k) * (.6 + .4 * sin(fract(side / .11) * 3.14)); else if (q.y < 2.5 && y2 > 1.1 && y2 < 1.13) col = vec3(.25);
      } else { // washing machines, wheels, fish tanks: circles in rows
        vec2 g = fract(vec2(side / .8, q.y / .8)) - .5; float d = length(g) * .8;
        if (q.y < 2.4) { col = vec3(.74, .76, .77); if (max(abs(g.x), abs(g.y)) > .47) col *= .55; if (d < .27) col = mix(vec3(.10, .14, .17), paint(h21(floor(vec2(side / .8, q.y / .8)) + h)), .25); else if (d < .31) col = vec3(.35); }
      }
    }
    if (trade == 1) {
      col = legs(p + vec2(.42, 0.), q, col, .85, .45, .16, 3.6, vec3(.40, .08, .07)); col = legs(p, q, col, 1.7, .75, .42, 3.6, vec3(.50, .46, .40));
      float d = discAt(p, .75, 1.7, 3.6, cell); if (d < .42 && q.y < .75) col = mix(vec3(.72, .70, .66), paint(fract(h * 5.)), .25) * (d > .39 ? .7 : 1.);
      else { float s = discAt(p + vec2(.42, 0.), .45, .85, 3.6, cell); if (s < .16 && q.y < .45) col = mix(vec3(.65, .10, .08), vec3(.12, .25, .5), step(.5, fract(h * 9.))); }
    } else if (trade == 2) { float d = discAt(p, .52, 1.6, 4., cell); if (d < .27 && q.y < .52) col = vec3(.10, .09, .09) + .06 * step(d, .2); }
    else if (trade == 3) { float d = discAt(p, 1., 2.2, 3.6, cell); if (d < .5 && q.y < 1.) col = mix(paint(h21(cell + h * 9.)), vec3(.8), .4) * (.7 + .3 * step(.3, fract(d * 14.))); }
    return col * mix(1., .62, clamp(q.z / 5., 0., 1.));
  }

  struct Bay { int kind; vec4 box; float depth, glassy; vec3 wall; };

  /** One bay of wall. id counts bays and floors, p is the place within the bay, w and h its size. */
  void cityBay(int st, int cat, float va, bool ground_, vec2 id, vec2 p, float w, float h, float bays, float L, float y, float top, float seed, float r, float rc, float ink, float px, inout Bay b){
    float fine = 1. - smoothstep(.015, .09, px);
    vec3 plain = b.wall, white = mix(plain, vec3(.80, .79, .76), .7), dim = plain * .55;
    float alt = fract(seed * 7.3), light = mix(1., alt < .5 ? 1. : .62, ink);

    if (st == 6 || st == 7) {
      if (ground_) { b.kind = LOBBY; b.box = vec4(.2, .05, w - .2, h - .6); b.depth = .6; if (mod(id.x, 3.) == 2.) b.kind = 0; return; }
      if (L < 5. || bays < 2.) { // narrow returns: a bathroom window or an air-conditioner ledge behind slats
        if (mod(floor(L * 3.), 2.) < 1.) { b.kind = WINDOW; b.box = vec4(w * .5 - .35, 1.4, w * .5 + .35, 2.4); }
        else if (L > 1.6) { b.wall = mix(b.wall, slats(dim, p.y, .16, .5, px), band(p.x, w * .2, w * .8, px) * band(p.y, .35, 1.9, px)); }
        return;
      }
      float n = mod(id.x, va < 1. ? 4. : va < 3. ? 5. : 4.);
      if (va < 1.) { // 1990s: bay windows on planter ledges, solid balcony walls
        if (n == 0.) { b.kind = BALCONY; b.box = vec4(.2, 1.02, w - .2, 2.8); b.depth = 1.5; }
        else if (n == 2.) { b.kind = WINDOW; b.box = vec4(w * .5 - .4, 1.35, w * .5 + .4, 2.4); b.wall = mix(b.wall, dim * 1.35, .5 * ink); }
        else {
          b.kind = WINDOW; b.box = vec4(.35, .8, w - .35, 2.55); b.depth = .1; b.glassy = .2;
          float in_ = band(p.x, .15, w - .15, px);
          b.wall = mix(b.wall, white * 1.1, in_ * max(band(p.y, .5, .78, px), band(p.y, 2.58, 2.76, px)));
          b.wall *= 1. - .38 * in_ * max(band(p.y, .22, .5, px + .05), 0.);
        }
      } else if (va < 2.) { // 2000s: glass balconies, full-height windows, darker feature strips
        if (n == 0. || n == 3.) { b.kind = BALCONY; b.box = vec4(.1, .12, w - .1, 2.95); b.depth = 1.7; }
        else if (n == 2.) { b.wall = mix(b.wall, vec3(.30, .27, .24), .75 * ink); b.kind = WINDOW; b.box = vec4(w * .5 - .4, 1.2, w * .5 + .4, 2.5); }
        else { b.kind = WINDOW; b.box = vec4(.3, .3, w - .3, 2.8); b.glassy = .22; }
      } else if (va < 3.) { // 2010s: white floor slabs right across, deep shade between them, timber-coloured screens
        b.wall = mix(b.wall, vec3(.84, .84, .82), .8 * ink);
        if (n == 4.) { b.kind = WINDOW; b.box = vec4(.15, .2, w - .15, 2.95); b.glassy = .26; b.depth = .3; }
        else {
          b.kind = BALCONY; b.box = vec4(n == 0. ? .15 : -.01, .16, n == 3. ? w - .15 : w + .01, 2.9); b.depth = 1.9;
          float s = step(.55, h21(id + 3.)); // screens slide, so some are open
          if (n == 1. || n == 2.) { b.box.z = s > 0. ? w * .62 : b.box.z; b.wall = mix(b.wall, slats(alt < .5 ? vec3(.36, .26, .18) : vec3(.30, .29, .28), p.x, .14, .35, px), step(w * .62, p.x) * s * band(p.y, .16, 2.9, px)); }
        }
      } else if (va < 4.) { // all glass, with thin fins
        b.wall = mix(b.wall, alt < .5 ? vec3(.62, .62, .60) : vec3(.23, .22, .21), .8 * ink);
        b.kind = WINDOW; b.box = vec4(.09, .3, w - .09, 3.06); b.depth = .14; b.glassy = .3;
        if (n == 0.) { b.kind = BALCONY; b.depth = 1.6; b.box.y = .14; }
      } else { // white frames around pairs of floors, dark wall between
        float two = floor(id.y * .5), low = mod(id.y, 2.); bool out_ = mod(two + floor(id.x * .5), 2.) < 1.;
        b.wall = mix(b.wall, out_ ? vec3(.86, .86, .84) : vec3(.56, .54, .51), .85 * ink);
        float lx = mod(id.x, 2.) < 1. ? .28 : .06, rx = mod(id.x, 2.) < 1. ? w - .06 : w - .28;
        b.kind = out_ ? BALCONY : WINDOW; b.box = vec4(lx, low < 1. ? .28 : .1, rx, low < 1. ? 3.1 : 2.9); b.depth = out_ ? 1.8 : .25; b.glassy = .24;
      }
      return;
    }

    if (st == 11) {
      bool plant_ = (top > 110. && alt < .6 && mod(id.y, 23.) == 21.) || (top > 60. && y > top - 4.5);
      if (va == 1.) b.wall = mix(plain, vec3(.70, .71, .70) * light, .9 * ink);
      else if (va == 2.) b.wall = mix(plain, alt < .4 ? vec3(.62, .63, .63) : alt < .7 ? vec3(.33, .27, .20) : vec3(.74, .71, .65), .9 * ink);
      else if (va == 3.) b.wall = mix(plain, alt < .3 ? vec3(.56, .43, .36) : alt < .7 ? vec3(.68, .64, .56) : vec3(.44, .45, .46), .92 * ink);
      if (ground_) { b.kind = LOBBY; b.box = vec4(.05, .05, w - .05, h - .9); b.depth = va == 3. ? .8 : .1; if (mod(id.x, va == 0. || va == 4. ? 12. : 6.) == 5.) b.kind = 0; return; }
      if (plant_) { b.kind = 0; b.wall = mix(b.wall, vec3(.42, .45, .47), .55 * ink); b.wall = va == 2. || va == 4. ? slats(b.wall * .85, p.x, .3, .3, px) : slats(b.wall * .8, p.y, .24, .35, px); return; }
      b.kind = CURTAIN; b.depth = 0.; b.glassy = .34; b.box = vec4(0., 0., w, h);
      if (va == 1.) { b.box = vec4(-.01, 1.15, w + .01, h - .12); b.wall *= 1. - .35 * band(p.y, .0, .14, px); b.wall *= 1. + .12 * band(p.y, .95, 1.15, px); }
      else if (va == 2.) b.box = vec4(.32, -.01, w - .32, h + .01);
      else if (va == 3.) { b.kind = WINDOW; b.box = vec4(.5, .55, w - .5, h - .45); b.depth = .4; }
      return;
    }

    if (st == 12) {
      b.kind = WINDOW; b.glassy = .2;
      if (ground_) { b.kind = LOBBY; b.box = vec4(.25, .08, w - .25, h - .8); b.depth = .7; if (mod(id.x, 4.) == 3.) { b.kind = WINDOW; b.box.y = .9; } return; }
      if (cat == 13) { // hotels: one bay is one room
        if (va < 2.) { b.box = vec4(.3, .65, w - .3, 2.65); b.depth = .3; b.wall = mix(b.wall, dim * 1.2, .5 * ink * band(p.y, .1, .6, px) * band(p.x, .3, w - .3, px)); }
        else if (va < 3.) { b.kind = BALCONY; b.box = vec4(.16, .95, w - .16, 2.8); b.depth = 1.3; }
        else if (va < 4.) { b.box = vec4(.12, .4, w * .72, 2.85); b.glassy = .28; b.wall = mix(b.wall, vec3(.30, .24, .19), .8 * ink * step(w * .72, p.x)); }
        else { b.box = vec4(.5, .3, w - .5, 2.9); b.depth = .5; }
        return;
      }
      if (va < 1.) { b.box = vec4(-.01, 1., w + .01, 2.8); b.wall = mix(b.wall, white, band(p.y, 2.85, 3.05, px)); b.wall *= 1. - .3 * band(p.y, 2.72, 2.85, px); }
      else if (va < 2.) { b.box = vec4(.4, .75, w - .4, 2.95); b.depth = .6; }
      else if (va < 3.) { b.box = vec4(.38, -.01, w - .38, h + .01); b.depth = .35; b.glassy = .26; } // piers from top to bottom
      else if (va < 4.) { b.box = vec4(.14, .5, w - .14, 3.1); if (rc > .7) { b.wall = mix(b.wall, dim, .6 * ink); } }
      else { b.box = vec4(.12, .9, w - .12, 3.); b.depth = .9; b.wall = mix(b.wall, white, band(p.y, .75, .95, px) + band(p.y, 3., 3.2, px)); } // sunshade ledges
      return;
    }

    if (st == 13) {
      float n = h21(vec2(floor(id.x / 2.), seed * 61.));
      bool ads = L > 26. && mod(id.x + floor(seed * 7.), 7.) == 3. && id.y < 2.;
      if (ads && top > 14.) {
        float hh = 2. * h, yy = p.y + id.y * h; vec2 g = vec2((p.x - .4) / (w - .8), (yy - .6) / (hh - 1.4));
        float in_ = band(g.x, 0., 1., px / w) * band(g.y, 0., 1., px / hh), rim = band(g.x, -.03, 1.03, px / w) * band(g.y, -.015, 1.015, px / hh);
        vec3 ad = poster(g, h21(vec2(id.x, seed * 19.)));
        b.kind = 0; b.wall = mix(mix(b.wall, vec3(.08), rim * ink), ad, in_ * ink); gGlow += ad * in_ * ink * mix(.12, .95, uNight);
      }
      else if (va < 1.) { b.wall *= 1. - .16 * line(fract(p.y / 1.25) * 1.25, 0., .03, px); if (n > .5) { b.kind = CURTAIN; b.box = vec4(.0, .3, w, h - .3); b.glassy = .3; } }
      else if (va < 2.) { b.wall = slats(mix(b.wall, vec3(.72, .70, .66), .5 * ink), p.x, .75, .42, px); if (n > .75) { b.kind = CURTAIN; b.box = vec4(.0, .2, w, h - .2); } }
      else if (va < 3.) { b.kind = CURTAIN; b.box = vec4(-.01, .9, w + .01, h + .01); b.glassy = .32; b.wall = mix(b.wall, vec3(.80), .7 * ink); }
      else if (va < 4.) { if (mod(id.x, 3.) == 1.) { b.kind = WINDOW; b.box = vec4(.7, .7, w - .7, h - .7); b.depth = .8; b.glassy = .26; b.wall = mix(b.wall, white * 1.1, band(p.x, .3, w - .3, px) * band(p.y, .3, h - .3, px)); } }
      else { vec2 c = floor(vec2(p.x / 1.5 + id.x * 4., y / 1.25)); float k = h21(c + seed * 9.); vec3 tone = .5 + .2 * cos(6.283 * (seed + vec3(0., .3, .6))); b.wall = mix(b.wall, mix(b.wall * .82, tone, step(.8, k) * .6), .6 * ink * step(.35, k)); }
      return;
    }

    if (st == 15) {
      bool stair = bays > 7. && mod(id.x + floor(seed * 5.), 8.) == 4.;
      if (stair) { b.wall = mix(b.wall, white, .6 * ink); b.kind = WINDOW; b.box = ground_ ? vec4(w * .5 - 1., 0., w * .5 + 1., 2.4) : vec4(w * .5 - .5, .4, w * .5 + .5, h - .4); return; }
      if (ground_ || va == 2.) { bool dock = rc > (va == 2. ? .2 : .4); b.kind = dock ? ROLLER : WINDOW; b.box = dock ? vec4(.7, 0., w - .7, 4.1) : vec4(.4, 1., w - .4, 3.6); b.depth = va == 2. ? 1.6 : .4; return; }
      b.kind = WINDOW; b.depth = .2;
      if (va < 1.) b.box = vec4(-.01, 1.3, w + .01, 3.2);
      else if (va < 2.) { b.box = vec4(.25, 1.2, w - .25, 3.3); b.depth = .6; b.wall = mix(b.wall, white, band(p.y, .98, 1.18, px) + band(p.y, 3.3, 3.5, px)); }
      else if (va < 4.) { b.box = rc > .55 ? vec4(.12, .8, w - .12, 3.6) : vec4(.12, 1.5, w * .5, 3.); b.wall = mix(b.wall, h21(vec2(id.x, id.y + seed * 90.)) > .7 ? vec3(.22, .34, .44) : b.wall, .6 * ink); }
      else b.box = vec4(.5, .9, w - .5, 3.7);
    }
  }`;
