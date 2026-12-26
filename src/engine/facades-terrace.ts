/**
 * The upper floors of shophouses. Three kinds, after the styles that URA describes for conserved ones: the plain early front with timber
 * shutters and vents, the late front with arches, pilasters and swags, and the Art Deco front with steel windows and long ledges.
 * Which house has which is not on record, so it goes by the number of the building.
 */
export const TERRACE = /* glsl */ `
  int terraceKind(float seed){ float k = fract(seed * 5.31); return k < .38 ? 0 : k < .74 ? 1 : 2; }
  /**
   * The second colour of a house: cream, a darker shade of its walls, or a strong colour that is far from them. The last value is how much
   * of the mouldings it covers. It goes by the plain wall colour, before any dirt, or it would change from pixel to pixel.
   */
  vec4 terraceTrim(float seed, vec3 base){
    float k = fract(seed * 17.31); if (k < .34) return vec4(.92, .90, .85, 0.);
    if (k > .82) return vec4(base * .42, 1.);
    vec3 far = base; float best = -1.; int first = int(fract(seed * 41.7) * 5.99);
    for (int i = 0; i < 2; i++) {
      int c = (first + i * 2) % 6;
      vec3 t = c == 0 ? vec3(.03, .27, .27) : c == 1 ? vec3(.62, .13, .04) : c == 2 ? vec3(.04, .16, .09) : c == 3 ? vec3(.24, .045, .035) : c == 4 ? vec3(.05, .12, .30) : vec3(.68, .38, .06);
      float d = distance(t / (t.r + t.g + t.b), base / max(base.r + base.g + base.b, .01)) + distance(t, base) * .3; if (d > best) { best = d; far = t; }
    }
    return vec4(far, 1.);
  }
  /** The rain pipe from the gutter to the ground beside the party wall, painted with the house. */
  vec3 rainpipe(vec3 wall, vec3 paint, float u, float y, float px){
    float x = (u - .13) / .055, round_ = sqrt(max(0., 1. - x * x)), clip_ = step(fract(y / 1.7), .035);
    wall *= 1. - .3 * band(u, .17, .25, px);
    return mix(wall, paint * (.55 + .5 * round_) * (1. - .3 * clip_), band(u, .075, .185, px) * (1. - smoothstep(.08, .3, px)));
  }
  /** The opening at p in a bay w wide and h high: three shutters side by side, or one wide window. */
  vec4 terraceBox(int way, vec2 p, float w, float h, out float depth){
    float b = w / 3., i = clamp(floor(p.x / b), 0., 2.) * b; depth = way == 2 ? .2 : .18;
    return way == 2 ? vec4(w * .13, .95, w * .87, h - 1.05) : way == 1 ? vec4(i + b * .2, .3, i + b * .8, h - .62) : vec4(i + b * .17, .3, i + b * .83, h - 1.);
  }
  /** How much of p is under the round head of an opening. */
  float arched(vec2 p, vec4 box, float px){
    float r = (box.z - box.x) * .5; vec2 d = p - vec2(box.x + r, box.w - r);
    return d.y < 0. ? 1. : 1. - smoothstep(r - px, r + px * .3, length(d));
  }
  /** A moulding from a to b that stands out: light on top, a shadow under it. */
  vec3 ledge(vec3 wall, vec3 trim, float y, float a, float b, float drop, float px){
    wall *= 1. - .38 * smoothstep(a - drop - px, a, y) * step(y, a);
    return mix(wall, trim * mix(.86, 1.08, smoothstep(a, b, y)), band(y, a, b, px));
  }
  vec3 stucco(int way, vec3 wall, vec2 p, float w, float h, vec4 box, float seed, vec4 paint, float ink, float px){
    float near = 1. - smoothstep(.03, .14, px), b = w / 3.; vec3 bare = wall, trim = mix(wall, paint.rgb, paint.a > .5 ? .95 : way == 1 ? .8 : .5);
    vec2 at = vec2(mod(p.x, b), p.y);
    if (way == 2) {
      for (int k = 0; k < 3; k++) wall = ledge(wall, trim, p.y, .28 + .2 * float(k), .36 + .2 * float(k), .04, px);
      // A slab keeps the rain off the window
      wall = mix(wall, ledge(wall, trim, p.y, box.w + .12, box.w + .26, .3, px), band(p.x, w * .06, w * .94, px));
      float fin = band(p.x, -.2, .16, px) + band(p.x, w - .16, w + .2, px);
      wall = mix(wall, trim, fin * .8);
    } else {
      if (way == 1) {
        // Tiles beside the windows up to the sill rail, pilasters with capitals, and the arch with its keystone
        if (p.y > .3 && p.y < 1.1) wall = mix(wall, pillar(vec3(0., p.y, p.x), wall, seed, px), near);
        float x = min(at.x, b - at.x), r = (box.z - box.x) * .5; vec2 d = p - vec2(box.x + r, box.w - r);
        wall = mix(wall, trim * (1. - .22 * near * step(.5, abs(fract(x / .05) - .5) * 2.)), band(x, -.1, .12, px) * step(1.1, p.y));
        wall = mix(wall, ledge(wall, trim, p.y, h - 1.12, h - .92, .1, px), band(x, -.1, .2, px));
        float ring = d.y > 0. ? band(length(d), r, r + .1, px) : 0.; wall = mix(wall, trim, ring);
        wall = mix(wall, trim * 1.05, band(d.x, -.07, .07, px) * band(d.y, r - .02, r + .2, px));
      } else {
        // Small vents above the shutters
        float vent = band(fract(at.x / b * 5.) * b / 5., .06, b / 5. - .06, px) * band(p.y, h - .78, h - .56, px) * band(at.x, b * .2, b * .8, px);
        wall = mix(wall, wall * .22, vent * near);
        float frame = band(p.x, box.x - .08, box.z + .08, px) * band(p.y, box.y - .08, box.w + .1, px); wall = mix(wall, trim, frame);
      }
    }
    if (paint.a > .5) wall = mix(wall, trim * .9, band(p.y, h - .34, h, px)); // the frieze is painted too
    // Under the roof: a cornice in two steps, with small blocks between them
    wall = ledge(wall, trim, p.y, h - .34, h - .24, .06, px);
    wall = mix(wall, wall * .62, near * band(p.y, h - .22, h - .12, px) * step(.5, fract(p.x / .16)) * float(way != 2));
    wall = ledge(wall, trim, p.y, h - .11, h + .1, .05, px);
    wall = ledge(wall, trim, p.y, .0, .16, .0, px);
    return mix(bare, wall, ink * (1. - smoothstep(.15, .6, px)));
  }
  /**
   * The blind wall at the end of a row, where a neighbour used to stand or never came: patched plaster, pipes, air conditioners, a few small
   * shutters, and now and then a faded advertisement of a trade. Terrace houses are kept better and only get pipes and air conditioners.
   */
  vec3 sidewall(vec3 wall, vec3 base, bool house, float u, float y, float L, float top, float start, float seed, float px){
    float k = fract(seed * 29.3), near = 1. - smoothstep(.12, .6, px), fine = 1. - smoothstep(.015, .08, px); vec2 at = vec2(u, y);
    if (L < 4.) return wall;
    float mid_ = top - 2.1, long_ = min(L * .6, 6.4), tall = long_ / 4.27; bool advert = !house && fract(seed * 47.9) < .4 && L > 8. && top > 7.5;
    if (!house) {
      float light = dot(wall, vec3(.33)) / max(dot(base, vec3(.33)), .01);
      if (k > .5) wall = mix(wall, vec3(.60, .575, .51) * light, .8);     // often only the front is painted in colour
      float n = vnoise(at * .5 + seed * 71.) * .62 + vnoise(at * 2.1 + seed * 13.) * .3 + vnoise(at * 9.) * .08;
      vec2 b = vec2(u / .23 + .5 * mod(floor(y / .075), 2.), y / .075); vec2 g = abs(fract(b) - .5);
      vec3 brick = mix(vec3(.36, .15, .09) * (.8 + .4 * h21(floor(b))), vec3(.46, .42, .36), max(step(.45, g.x), step(.38, g.y)) * fine);
      float worn = fract(seed * 53.3), few = worn < .2 ? 0. : .05;           // one in five has lost its plaster, half have repairs in another tone
      wall = mix(wall, vec3(.43, .405, .355), smoothstep(.63 + few, .655 + few, n) * (worn < .2 ? .7 : worn < .65 ? .3 : 0.));
      if (worn < .2) wall = mix(wall, brick, smoothstep(.72, .735, n) * .9);
      wall *= 1. - .34 * smoothstep(.5, .9, vnoise(vec2(u * 2.2, y * .07) + seed * 91.)) * exp(-(top - y) * .3) * near;
      if (fract(seed * 37.7) < .4) wall = mix(wall, base * .4, .85 * band(y, start, start + 1.25, px));
      if (advert) {
        vec2 t = vec2((u - L * .5) / long_ + .5, (y - mid_) / tall + .5);
        if (t.x > .01 && t.x < .99 && t.y > .02 && t.y < .98) {
          vec3 ad = shopArt(floor(fract(seed * 61.) * 31.99), 0, t, px / vec2(long_, tall)).rgb;
          wall = mix(wall, ad * .6 + wall * .3, .62 * (1. - .75 * smoothstep(.42, .62, n)));
        }
      }
    }
    // One place about every 3.4 m on each floor above the ground: a small shutter, an air conditioner, or nothing
    float many = max(1., floor(L / 3.4)), w = L / many, floor_ = floor((y - 3.8) / 3.5), i = floor(clamp(u / w, 0., many - 1.));
    float r = h21(vec2(i + seed * 83., floor_ + seed * 19.)); vec2 p = vec2(u - (i + .5) * w, y - 3.8 - floor_ * 3.5);
    bool free = floor_ >= 0. && y > start + .3 && 3.8 + (floor_ + 1.) * 3.5 < top + 1. && !(advert && abs(3.8 + floor_ * 3.5 + 1.6 - mid_) < 1.3 + tall * .5);
    if (free && !house && r < .38) {
      float frame = band(p.x, -.5, .5, px) * band(p.y, 1.0, 2.35, px), in_ = band(p.x, -.42, .42, px) * band(p.y, 1.08, 2.27, px);
      vec3 wood = terraceTrim(seed, base).rgb;
      wall *= 1. - .35 * band(p.x, -.5, .6, .03) * band(p.y, .88, 1.0, .03);
      wall = mix(wall, vec3(.62, .60, .55), frame * near);
      wall = mix(wall, wood * mix(1., .6 + .5 * fract(p.y / .09), fine) * (1. - .6 * line(p.x, 0., .02, px)), in_ * near);
    } else if (free && r > (house ? .72 : .6)) {
      float body = band(p.x, -.41, .41, px) * band(p.y, 1.1, 1.66, px), ring = length(p - vec2(-.1, 1.38));
      wall *= 1. - .45 * near * band(p.x, -.38, .5, .04) * band(p.y, .82, 1.1, .1);
      wall = mix(wall, vec3(.55), near * line(p.x, .33, .035, px) * band(p.y, .62, 1.1, px));
      wall = mix(wall, vec3(.12), near * (1. - smoothstep(.04, .04 + px, length(p - vec2(.33, .6)))));      // its hose goes into the wall
      wall = mix(wall, vec3(.68, .67, .63) * (.86 + .2 * smoothstep(1.1, 1.66, p.y)), body * near);
      wall = mix(wall, vec3(.13) * (1. + .9 * step(.5, fract(ring / .05)) * fine), (1. - smoothstep(.22, .22 + px, ring)) * near);
    }
    wall = rainpipe(wall, k > .3 ? vec3(.66, .65, .62) : base * .8, u - L * .12 + .13, y, px);
    if (L > 9.) wall = rainpipe(wall, vec3(.30, .29, .27), L * (.78 + .1 * k) - u + .13, y, px);
    return wall;
  }
  /** The rail of balusters across the foot of a tall window, seen just in front of it. */
  float balusters(vec2 p, vec4 box, float px){
    float y = p.y - box.y; if (y > .84 || y < 0.) return 0.;
    float x = abs(fract((p.x - box.x) / .16) - .5) * .16, belly = .028 + .022 * smoothstep(.3, .0, abs(y - .3));
    return max(band(y, .74, .84, px) + band(y, 0., .08, px), (1. - smoothstep(belly, belly + px, x)) * (1. - smoothstep(.04, .12, px)) + .55 * smoothstep(.04, .12, px));
  }`;
