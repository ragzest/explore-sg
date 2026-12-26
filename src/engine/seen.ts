import type { BuildingMeta } from '../data/schema';

/**
 * Paint and windows of HDB blocks that somebody has photographed. All other blocks get a scheme by rule, see facades-hdb.ts.
 *
 * To add a precinct: give it a line in PLANS with the colour of its walls, name its blocks in WHERE, and say in seenBay() what is
 * painted. Everything that sticks out of a wall is in estate.ts and asks seenBox() and seenFrame() where the windows are, so keep the
 * two versions of those rules here, TypeScript and GLSL, in step. The walls themselves come from the mapped outline: seenParts()
 * tells its edges apart by their length.
 */

/** Streets whose paint is known from a photograph: Block 717 is strong red with cream ends (S5A-0043, 2024, CC BY 4.0, Wikimedia Commons). Its neighbours are taken to match. */
export const SEEN: Record<string, number> = { 'Tampines Street 71': 0.045, 'Tampines Street 72': 0.045 };

/** Colours are what the paint looks like in daylight. `accent` marks windows, `trim` runs along the top. */
const PLANS = [
  { tone: '#f4f4f1', accent: '#40976a', trim: '#f4f4f1' }, // 1: white, with green, mint and grey frames and panels
  { tone: '#f0e7d0', accent: '#8f3440', trim: '#4f7695' }, // 2: cream, maroon under the windows, blue along the roof, folded pink panels
  { tone: '#ebebe8', accent: '#c3ccd3', trim: '#dd8a72' }, // 3: the same blocks in pale grey and coral
  { tone: '#f3f5f5', accent: '#4c9fbd', trim: '#dfe8ea' }, // 4: white and sky blue
  { tone: '#f4f5f5', accent: '#2f86a6', trim: '#2f86a6' }, // 5: white with teal fins and a teal frame on the roof
  { tone: '#f2f3f5', accent: '#86aed0', trim: '#f2f3f5' }, // 6: white with light blue dashes
  { tone: '#f0e4e0', accent: '#b4585f', trim: '#e9d5d1' }, // 7: pale pink with red columns
];
export const GREENS = 1, FOLDED = 2, CORAL = 3, FINS = 5;
/** Street, block numbers, plan. From the user's photographs of 26 December 2026, taken from Fernvale Link and Buangkok Drive. */
const WHERE: [string, RegExp, number][] = [
  ['Fernvale Link', /^41[456][A-C]$/, 1], ['Fernvale Link', /^41[23][AB]$/, 2],
  ['Fernvale Road', /^(408|409|410|411)[A-C]$/, 3], ['Fernvale Road', /^407[AB]$/, 4],
  ['Buangkok Crescent', /^99[67][A-D]$/, 5], ['Buangkok Link', /^99[56][A-D]$/, 5], ['Buangkok Crescent', /^99[89][AB]$/, 6],
  ['Buangkok Crescent', /^98[1-7][A-D]$/, 7], ['Buangkok Green', /^98[78][A-D]$/, 7],
];
/** The plan of a block, or 0. */
export const planOf = (m: BuildingMeta | undefined) => (m?.s && m.b ? WHERE.find(([s, b]) => s === m.s && b.test(m.b!))?.[2] ?? 0 : 0);

const srgb = (h: string) => [1, 3, 5].map((k) => { const c = parseInt(h.slice(k, k + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const bytes = (h: string) => srgb(h).map((v) => Math.round(v * 255));
/** Linear, 0 to 255, like all wall colours. */
export const planTone = PLANS.map((p) => bytes(p.tone)), planAccent = PLANS.map((p) => bytes(p.accent)), planTrim = PLANS.map((p) => bytes(p.trim));
const MINT = '#86c4b2', ASH = '#aab5b8';
export const mint = bytes(MINT), ash = bytes(ASH);

/** What an edge of the outline is. 2 and 8 are end walls with their window at the start or at the end. */
export const EDGE = { PLAIN: 0, FRAMES: 1, END: 2, CORNER: 3, MIDDLE: 4, CORRIDOR: 5, SMALL: 6, TOWER: 7, END_: 8, BLANK: 9 } as const;
/** Tells the walls of a photographed block apart by the lengths and directions of the mapped outline's edges, `angle` is its longest wall's. */
export function seenParts(plan: number, len: ArrayLike<number>, dir: ArrayLike<number>, angle: number): Uint8Array {
  const n = len.length, at = (j: number) => len[((j % n) + n) % n], out = new Uint8Array(n);
  for (let j = 0; j < n; j++) {
    const l = len[j], a = at(j - 1), b = at(j + 1), step = (v: number) => v < 1.3, room = (v: number) => v > 2.8 && v < 3.35;
    if (plan === GREENS) {
      out[j] = l < 1.4 ? EDGE.BLANK : l < 2.8 ? EDGE.SMALL : l < 3.35 ? EDGE.CORNER
        : l > 4.4 && l < 5.45 && (room(a) || room(b)) ? (room(a) && step(at(j - 2)) ? EDGE.END : EDGE.END_)
        : l < 5.4 ? EDGE.TOWER : l < 11.5 && step(a) && step(b) ? (l < 6.05 ? EDGE.FRAMES : EDGE.MIDDLE) : EDGE.CORRIDOR;
    } else if (plan === FOLDED || plan === CORAL) {
      const slant = Math.abs(Math.sin(2 * (dir[j] - angle))) > 0.18;
      out[j] = l < 1.3 ? EDGE.BLANK : slant && l > 1.9 && l < 3.6 ? EDGE.END : l > 5.4 ? EDGE.CORRIDOR : l > 3.4 && l < 3.6 ? EDGE.FRAMES : l < 2.2 ? EDGE.SMALL : EDGE.PLAIN;
    } else out[j] = l < 1.3 ? EDGE.BLANK : EDGE.PLAIN;
  }
  return out;
}
/** Which windows of plan 1 stand in a frame: 0 none, 1 green, 2 mint. */
export const seenFrame = (floor: number, bay: number) => [1, 2, 0, 1, 0][(floor + 2 * bay) % 5];
/** Left, sill, right and head of the window in a bay `w` wide, or null for a wall without one. */
export function seenBox(plan: number, part: number, bay: number, bays: number, w: number): [number, number, number, number] | null {
  const c = w / 2;
  if (part === EDGE.BLANK || part === EDGE.CORRIDOR || part === EDGE.TOWER) return null;
  if (plan === GREENS) {
    if (part === EDGE.END || part === EDGE.END_) return bay !== (part === EDGE.END ? 0 : bays - 1) ? null : part === EDGE.END ? [0.1, 0.85, 0.85, 2.2] : [w - 0.85, 0.85, w - 0.1, 2.2];
    if (part === EDGE.CORNER) return [0.35, 0.85, w - 0.35, 2.2];
    if (part === EDGE.SMALL) return [c - 0.5, 1.05, c + 0.5, 2.2];
    return part === EDGE.FRAMES ? [c - 0.88, 0.85, c + 0.88, 2.2] : [c - 1.08, 0.75, c + 1.08, 2.2];
  }
  if (plan === FOLDED || plan === CORAL) return part === EDGE.END ? null : part === EDGE.SMALL ? [c - 0.4, 0.95, c + 0.4, 2.2] : [c - 0.8, 0.95, c + 0.8, 2.25];
  return [c - 0.95, 0.9, c + 0.95, 2.2];
}

const vec = (h: string) => `vec3(${srgb(h).map((v) => v.toFixed(3)).join(', ')})`;
const pick = (k: 'accent' | 'trim') => PLANS.slice(1).reduceRight((rest, p, i) => `n == ${i + 2} ? ${vec(p[k])} : ${rest}`, vec(PLANS[0][k]));
export const SEEN_GLSL = /* glsl */ `
  vec3 seenAccent(int n){ return ${pick('accent')}; }
  vec3 seenTrim(int n){ return ${pick('trim')}; }
  float seenFrame(float floor_, float bay){ float k = mod(floor_ + 2. * bay, 5.); return k < .5 || abs(k - 3.) < .5 ? 1. : abs(k - 1.) < .5 ? 2. : 0.; }
  vec4 seenBox(int plan, int part, float bay, float bays, float w){
    float c = w * .5; vec4 none = vec4(0.);
    if (part == 9 || part == 5 || part == 7) return none;
    if (plan == 1) {
      if (part == 2) return bay < .5 ? vec4(.1, .85, .85, 2.2) : none;
      if (part == 8) return bay > bays - 1.5 ? vec4(w - .85, .85, w - .1, 2.2) : none;
      if (part == 3) return vec4(.35, .85, w - .35, 2.2);
      if (part == 6) return vec4(c - .5, 1.05, c + .5, 2.2);
      return part == 1 ? vec4(c - .88, .85, c + .88, 2.2) : vec4(c - 1.08, .75, c + 1.08, 2.2);
    }
    if (plan == 2 || plan == 3) return part == 2 ? none : part == 6 ? vec4(c - .4, .95, c + .4, 2.2) : vec4(c - .8, .95, c + .8, 2.25);
    return vec4(c - .95, .9, c + .95, 2.2);
  }
  /** Green or mint on one side of a slanting line, grey on the other. q runs from 0 to 1 both ways. */
  vec3 seenSplit(vec2 q, float sort, float turned, float w){
    if (turned > .5) q.x = 1. - q.x;
    return mix(sort > 1.5 ? ${vec(MINT)} : seenAccent(1), ${vec(ASH)}, smoothstep(-w, w, q.x - .62 + .28 * q.y));
  }
  /** Paint of a wall above the ground floor, and what kind of opening is in it: 0 none, 1 a window, 2 an open corridor. */
  int seenBay(int plan, int part, vec2 id, vec2 p, float w, float bays, float u, float L, float px, inout vec4 box, inout vec3 wall){
    box = seenBox(plan, part, id.x, bays, w);
    vec3 accent = seenAccent(plan);
    if (part == 5 || part == 7) { box = part == 5 ? vec4(-.01, 1.12, w + .01, 2.45) : vec4(w * .5 - .8, 1.15, w * .5 + .8, 2.3); return 2; }
    if (plan == 1) {
      if (part == 1) {
        float sort = seenFrame(id.y, id.x); vec2 q = (p - vec2(box.x - .34, .3)) / vec2(box.z - box.x + .68, 2.3);
        if (sort > .5) wall = mix(wall, seenSplit(q, sort, mod(id.x, 2.), px * .5), band(q.x, 0., 1., px * .4) * band(q.y, 0., 1., px * .4));
      } else if (part == 2 || part == 8) { // panels one floor high, in ones and twos up the end wall
        float k = mod(id.y, 5.), mid_ = L * (part == 2 ? .60 : .40); vec2 q = vec2((u - mid_) / 2.5 + .5, p.y / 2.8);
        float sort = k < .5 ? 1. : k < 1.5 ? 2. : abs(k - 3.) < .5 ? 1. + mod(floor(id.y / 5.), 2.) : 0.;
        if (sort > .5) { wall = mix(wall, seenSplit(q, sort, k < .5 ? 1. : 0., px * .4), band(q.x, 0., 1., px * .4)); wall *= 1. - .25 * band(q.x, 0., 1., px * .4) * line(abs(q.y - .5), .5, .008, px * .4); }
      }
    } else if (plan == 2 || plan == 3) {
      if (part == 2) { // panels folded like paper, two to a floor
        vec2 g = vec2(u / L * 2., p.y / 1.4), d = fract(g) - .5; float way = mod(floor(g.x) + floor(g.y), 2.) > .5 ? -1. : 1.;
        float lit = d.x * way + d.y > 0. ? 1.03 : .90; lit *= d.x * way - d.y > 0. ? 1. : .95;
        wall = (plan == 2 ? vec3(.80, .69, .68) : vec3(.60, .66, .70)) * lit;
      } else if (part == 1 || part == 0) wall = mix(wall, part == 1 || plan == 3 ? accent : wall * 1.06, band(p.y, .1, .88, px) * band(p.x, w * .5 - 1.25, w * .5 + 1.25, px));
    } else if (plan == 4) {
      if (mod(id.x, 4.) < 1.) wall = mix(wall, mod(id.y, 7.) < 4. ? accent * .5 + .42 : wall, .8);
      else if (mod(id.x, 4.) > 1.5 && mod(id.x, 4.) < 2.5) wall = mix(wall, accent, band(p.y, .1, .85, px) * band(p.x, box.x, box.z, px));
    } else if (plan == 5) wall = mix(wall, accent, max(line(p.x, 0., .22, px) * step(mod(id.x, 4.), .5), 0.));
    else if (plan == 6) wall = mix(wall, accent, band(p.y, .5, .82, px) * band(p.x, box.x, box.z, px) * step(.5, mod(id.x + id.y, 2.)));
    else if (plan == 7) wall = mix(wall, accent, mod(id.x, 3.) < 1. ? .85 : band(p.y, .1, .8, px) * band(p.x, box.x, box.z, px) * .55);
    return box.z > box.x ? 1 : 0;
  }`;
