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
  /**
   * The lobby behind clear glass. h is the building's own number: it picks one of six walls, three ceilings, the floor, the metal of the
   * lift doors, the desk, the plants, and whether there are gates and a painting. All of it is made up.
   */
  vec3 lobby(vec2 p, vec4 box, float h, float along){
    vec3 q; int face = enter(p, box, 7., q);
    float kind = floor(h * 6.), h2 = fract(h * 23.7), h3 = fract(h * 57.1), h4 = fract(h * 91.3);
    vec3 panel = kind < 1. ? vec3(.42, .27, .15) : kind < 2. ? vec3(.66, .62, .55) : kind < 3. ? vec3(.20, .21, .22) : kind < 4. ? vec3(.80, .79, .77) : kind < 5. ? vec3(.17, .27, .13) : vec3(.46, .33, .25);
    vec3 metal = h3 < .5 ? vec3(.62, .63, .62) : h3 < .8 ? vec3(.50, .38, .22) : vec3(.12, .12, .13), col;
    if (face == 0) {
      if (kind < 1.) col = panel * (.62 + .5 * smoothstep(.02, .05, abs(fract(q.x / .16) - .5) * .16));                              // timber battens
      else if (kind == 3.) col = panel * (1. - .16 * smoothstep(.07, .0, abs(fract(q.x * .33 + q.y * .27 + .13 * sin(q.y * 2.9 + floor(q.x / 2.4) * 4.) + .05 * sin(q.x * 9.)) - .5))) * (.9 + .1 * step(.008, fract(q.x / 2.4))); // veined marble
      else if (kind == 4.) { vec2 g = q.xy * 4.; col = panel * (.55 + .9 * h21(floor(g + .35 * sin(g.yx * 2.3)))); }                 // a wall of plants
      else if (kind == 5.) col = panel * (.85 + .15 * step(.03, fract(q.y / .6)));                                                    // level bands
      else col = panel * (.85 + .15 * step(.02, fract(q.x / 1.2)));
      col *= 1.1 + .9 * smoothstep(3., .0, abs(q.y - 3.4)) * smoothstep(.5, .1, abs(fract(q.x / 1.8) - .5)); // washed by the downlights
      float d = abs(fract(q.x / 5.) - .5) * 5.;
      if (d < .75 && q.y < 2.5) col = metal * (d < .02 ? .3 : 1.); else if (d < .95 && q.y < 2.7) col = vec3(.12);
      vec2 art = vec2(fract((q.x + 2.5) / 10.) * 10. - 5., q.y - 2.1);  // between two pairs of lift doors
      if (h4 < .55 && kind != 4. && abs(art.x) < 1.15 && abs(art.y) < .85) { col = poster(art / vec2(2.3, 5.) + .5, fract(h4 * 5.3 + floor((q.x + 2.5) / 10.) * .31)); col = max(abs(art.x) - 1.09, abs(art.y) - .79) > 0. ? vec3(.10) : mix(vec3(dot(col, vec3(.33))), col, .35) * .8 + .06; }
    } else if (face == 3) {
      vec2 t = step(.02, fract(q.xz / 1.2)); col = (h2 < .4 ? vec3(.58, .55, .50) : h2 < .7 ? vec3(.34, .33, .33) : vec3(.72, .70, .67)) * (.85 + .15 * t.x * t.y);
      vec2 rug = vec2(mod(q.x + along + h * 40. + 7., 12.) - 6., q.z - 1.9); if (h4 > .4 && abs(rug.x) < 1.7 && abs(rug.y) < 1.1) col = mix(vec3(.30, .20, .17), vec3(.22, .28, .34), step(.7, h4)) * (max(abs(rug.x) - 1.55, abs(rug.y) - .95) > 0. ? 1.5 : 1.);
    } else if (face == 4) {
      vec2 c = fract(q.xz / vec2(1.8, 1.6)) - .5; vec3 lamp_ = vec3(3., 2.7, 2.2), sheet = h2 < .75 ? vec3(.72, .70, .66) : panel * .9 + .05;
      if (h2 < .4) col = mix(sheet, lamp_, smoothstep(.09, .06, length(c)));                                                          // downlights
      else if (h2 < .75) col = mix(sheet, lamp_, smoothstep(.045, .03, abs(fract(q.z / 1.7) - .5)));                                  // long strips
      else { vec2 k = abs(fract(q.xz / vec2(3.6, 3.)) - .5); col = mix(sheet, lamp_ * .55, smoothstep(.36, .35, max(k.x, k.y))); }     // glowing squares
    } else col = panel * .8;
    col *= mix(1., .55, clamp(q.z / 7., 0., 1.));
    // What stands on the floor, from back to front, as flat shapes 12 m apart: a reception desk with someone behind it, gates, armchairs, a plant
    vec2 a = mix(p, q.xy, min(1., 5. / max(q.z, .01))); float x = mod(a.x + along + h * 40., 12.) - 6., n = h21(vec2(floor((a.x + along + h * 40.) / 12.), floor(h * 60.)));
    if (q.z > 5.) {
      if (length(vec2(x + .4, (a.y - 1.58) * .85)) < .12) col = mix(vec3(.45, .28, .19), vec3(.66, .47, .36), n);
      else if (abs(x + .4) < .23 - .12 * smoothstep(1.3, 1.46, a.y) && a.y < 1.46) col = n < .5 ? vec3(.07, .08, .12) : vec3(.72, .74, .78);
      vec3 desk = h3 < .35 ? vec3(.34, .21, .12) : h3 < .65 ? vec3(.70, .69, .66) : vec3(.13, .14, .15);
      if (abs(x) < 1.3 + 1.2 * h2 && a.y < 1.12) col = a.y > 1.05 ? vec3(.80, .79, .76) : a.y < .1 && h4 > .5 ? vec3(1.6, 1.4, 1.) : desk * (h2 < .5 ? .75 + .25 * step(.03, fract(x / .85)) : .7 + .3 * step(.3, fract(x / .11)));
    }
    a = mix(p, q.xy, min(1., 3.4 / max(q.z, .01))); x = mod(a.x + along + h * 40. + 3.4, 12.) - 6.;
    if (h4 < .65 && q.z > 3.4 && abs(x) < 2.2 && a.y < 1.02) { float g = abs(fract(x / .88) - .5) * .88; if (g > .33) col = metal * (.7 + .4 * step(.9, a.y)); else if (a.y > .3 && a.y < .95) col = mix(col, vec3(.62, .74, .76), .45); }
    a = mix(p, q.xy, min(1., 1.6 / max(q.z, .01))); x = mod(a.x + along + h * 40. + 7., 12.) - 6.;
    if (q.z > 1.6) {
      float s = abs(abs(x) - .75); vec3 cloth = h3 < .2 ? vec3(.36, .18, .10) : h3 < .4 ? vec3(.16, .22, .28) : h3 < .6 ? vec3(.55, .52, .46) : h3 < .8 ? vec3(.17, .29, .22) : vec3(.50, .33, .12);
      if (h2 < .3) { if (abs(x) < 1.1 && a.y > .1 && a.y < (abs(x) > .98 ? .6 : .44)) col = cloth * (abs(x) > .98 ? .8 : 1.); }         // one sofa
      else if (s < .45 && a.y > .1 && a.y < (s > .33 ? .62 : .42)) col = cloth * (s > .33 ? .8 : 1.);
      vec2 leaf = vec2(x - 2.3, a.y - 1.35); float r = length(leaf * vec2(1.3, .85)), way = atan(leaf.y, leaf.x);
      vec3 green = mix(vec3(.05, .13, .05), vec3(.16, .32, .11), fract(way * 2.9));
      if (h4 < .35) { if (r < .34 + .22 * abs(sin(way * 4.5 + n * 6.))) col = green; }                                                 // a palm
      else if (h4 < .6) { leaf.y -= .55; if (abs(leaf.x) < .025 && leaf.y < 0. && leaf.y > -1.4) col = vec3(.25, .17, .10); if (length(leaf * vec2(1., 1.2)) < .5 + .07 * sin(way * 11.)) col = mix(vec3(.07, .16, .06), vec3(.20, .34, .13), h21(floor(leaf * 16.))); } // a small round tree
      else if (h4 < .8) { float up = a.y - .5; if (up > 0. && up < .95 && abs(fract(leaf.x * 6. + .5) - .5) < .42 * (1. - up / .95) && abs(leaf.x) < .28 + .1 * up) col = vec3(.12, .27, .10) + .1 * step(.4, fract(up * 6.)); } // snake plants
      if (h4 < .8 && abs(x - 2.3) < .2 + .06 * a.y && a.y < .55) col = h3 < .5 ? vec3(.74, .72, .68) : vec3(.16, .16, .17);
    }
    return col;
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
      if (va < 1.) { // 1990s: bay windows on planter ledges, solid balcony walls, and one strip in a strong colour
        float r_ = fract(seed * 3.9);
        if (n == 0.) { b.kind = BALCONY; b.box = vec4(.2, 1.02, w - .2, 2.8); b.depth = 1.5; }
        else if (n == 2.) { b.kind = WINDOW; b.box = vec4(w * .5 - .4, 1.35, w * .5 + .4, 2.4); b.wall = mix(b.wall, r_ < .3 ? dim * 1.35 : r_ < .5 ? vec3(.45, .19, .11) : r_ < .65 ? vec3(.13, .24, .31) : r_ < .8 ? vec3(.52, .34, .15) : vec3(.20, .30, .24), (r_ < .3 ? .5 : .62) * ink); }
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
        b.wall = mix(b.wall, out_ ? vec3(.86, .86, .84) : vec3(.66, .64, .61), .85 * ink);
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
