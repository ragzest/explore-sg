import { css, disc, fill, line, mix, rnd, TAU, type Ctx, type Palette, type RGB } from './brush';
import { palm } from './cast';

/**
 * The places the title screen travels through. Marina Bay is drawn from the city's own data in scene.ts. The others are
 * drawn by hand here, from what stands there. One unit is a third of a metre at the roadside. Buildings behind it are smaller.
 */
export interface Stage {
  c: Ctx; w: number; hgt: number;
  /** Where the land behind meets the sky, where the footpath begins, and the pixels in one unit. */
  horizon: number; walk: number; u: number;
  p: Palette; t: number;
  /** Metres travelled inside this place, in pixels. 0 is where the ride first stops. */
  x: number;
  /** Draws something still from a picture kept of it: w by h units, standing on y with x at its left. */
  put(key: string, w: number, h: number, x: number, y: number, paint: (c: Ctx, p: Palette) => void, scale?: number): void;
  /** Repeats something along the way. `depth` below 1 is further off and passes more slowly. */
  each(gap: number, pad: number, depth: number, draw: (x: number, n: number) => void): void;
  /** Railing, flowers and lamps along the water. */
  shore(): void;
}
export interface Place {
  id: string; name: string;
  /** Where rides start: metres in the city, and radians clockwise from north. */
  start: { x: number; y: number; heading: number };
  /** Rides that begin somewhere else, or that only this place has. */
  boat?: { x: number; y: number; heading: number }; cablecar?: { x: number; y: number; heading: number };
  /** Height in units, so that the place stays below the logo on every screen. */
  tall?: number;
  /** Units above the road at which boats pass, where it is not beside the railing. */
  water?: number;
  far?(s: Stage): void; near?(s: Stage): void;
}
const GOLD: RGB = [240, 186, 72], CREAM: RGB = [252, 244, 226], INK: RGB = [38, 44, 54], CLAY: RGB = [196, 92, 60];
/** Things go blue at night and warm at dusk. */
const tone = (p: Palette, r: RGB, k = 0.6) => css(raw(p, r, k));
const raw = (p: Palette, r: RGB, k = 0.6): RGB => mix(mix(r, p.deep, p.lit * k), p.low, p.lit > 0.2 && p.lit < 0.8 ? 0.14 : 0);
const lamp = (p: Palette, day: RGB) => (p.lit > 0.3 ? css(mix(day, [255, 214, 132], 0.45 + p.lit * 0.5)) : css(day));
const rect = (c: Ctx, s: string, x: number, y: number, w: number, h: number) => { c.fillStyle = s; c.fillRect(x, y, w, h); };
const round = (c: Ctx, s: string, x: number, y: number, w: number, h: number, r: number | number[]) => { c.fillStyle = s; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };

// ------------------------------------------------------------ trees
/** A rain tree: a short trunk that forks, and a crown like an umbrella. 26 by 17 units. */
export function rainTree(c: Ctx, p: Palette, seed: number) {
  const bark = css(raw(p, [104, 82, 66], 0.7)), dark = raw(p, [38, 104, 62], 0.72), mid = raw(p, [66, 146, 78], 0.7), light = raw(p, [140, 192, 88], 0.66);
  c.save(); c.translate(13, 0); c.lineCap = 'round';
  fill(c, bark, 'M-1.100 0Q-.6-3-.7-5.500L.7-5.500Q.55-3 1.200 0Z');
  for (const [x, y, w] of [[-7.5, -10.5, 0.55], [-3.6, -12, 0.6], [0.6, -12.6, 0.6], [4.4, -11.8, 0.6], [8, -10.4, 0.5]]) { c.strokeStyle = bark; c.lineWidth = w; c.beginPath(); c.moveTo(0, -4.8); c.quadraticCurveTo(x * 0.35, -7.6, x, y); c.stroke(); }
  const puff = (n: number, col: RGB, up: number, spread: number, r0: number) => { c.fillStyle = css(col); c.beginPath(); for (let i = 0; i < n; i++) { const a = rnd(i * 3 + seed) * 2 - 1, x = a * spread, y = -10.6 - Math.sqrt(Math.max(0, 1 - a * a)) * 4.1 * rnd(i * 7 + seed + 2) + up, r = r0 * (0.7 + rnd(i + seed * 2) * 0.6); c.moveTo(x + r * 1.5, y); c.ellipse(x, y, r * 1.5, r * 0.8, 0, 0, TAU); } c.fill(); };
  puff(44, dark, 0.7, 10.6, 1.35); puff(46, mid, -0.1, 10, 1.1); puff(34, light, -0.9, 8.8, 0.62);
  c.restore();
}
/** Coconut palm, leaning to the sea. */
const coconut = (s: Stage, x: number, y: number, h: number, n: number, lean = 0) => { const { c } = s; c.save(); c.translate(x, y); c.scale(s.u, s.u); c.rotate(lean); palm(c, s.p, h, s.t, n); c.restore(); };

// ------------------------------------------------------------ Kampong Glam
const HOUSES: [RGB, RGB, RGB][] = [
  [[122, 196, 178], CREAM, [38, 118, 108]], [[240, 146, 118], CREAM, [150, 58, 48]], [[246, 204, 108], [255, 252, 240], [44, 104, 126]], [[126, 180, 216], CREAM, [34, 74, 118]],
  [[238, 176, 188], [255, 250, 244], [146, 60, 92]], [[250, 240, 214], [206, 96, 66], [38, 112, 100]], [[160, 156, 208], CREAM, [70, 62, 126]], [[158, 200, 122], [255, 252, 236], [56, 102, 58]],
];
const SIGNS = ['TEXTILES', 'KOPI', 'CARPETS', 'PERFUME', 'TEH TARIK', 'BATIK', 'BOOKS', 'MURTABAK'];
/** One shophouse: shop and five-foot way below, one or two floors of shuttered windows above. 8.2 by 23 units. */
function shophouse(c: Ctx, p: Palette, n: number) {
  const [wall, trim, shut] = HOUSES[n % 8], W = 8.2, floors = n % 3 === 1 ? 2 : 1, F = 5.4, G = 6.6, top = -(G + F * floors), w1 = tone(p, wall), t1 = tone(p, trim), s1 = tone(p, shut), glow = p.lit > 0.3;
  // Ground floor
  rect(c, tone(p, mix(wall, INK, 0.62)), 0, -G, W, G); rect(c, lamp(p, [150, 190, 190]), 1.1, -4.6, 3.4, 4.1); rect(c, tone(p, shut), 5, -4.6, 1.7, 4.6); rect(c, lamp(p, [130, 172, 176]), 5.3, -4.2, 1.1, 2);
  for (let i = 0; i < 4; i++) round(c, tone(p, ([[214, 74, 54], GOLD, [60, 140, 136], [240, 226, 200]] as RGB[])[(i + n) % 4], 0.35), 1.35 + i * 0.78, -1.9 - rnd(n + i) * 1.3, 0.6, 1.4 + rnd(n + i) * 1.3, 0.1);
  rect(c, tone(p, [120, 96, 78]), 1.1, -0.6, 3.4, 0.6);
  if (glow) { const g = c.createRadialGradient(3, -3.4, 0.2, 3, -3.4, 5); g.addColorStop(0, 'rgb(255 206 120 / .5)'); g.addColorStop(1, 'rgb(255 206 120 / 0)'); c.fillStyle = g; c.fillRect(0, -G, W, G); }
  for (const x of [0, W - 0.75]) { rect(c, w1, x, -G, 0.75, G); rect(c, t1, x, -0.8, 0.75, 0.25); rect(c, t1, x, -5.4, 0.75, 0.25); }
  rect(c, w1, 0, -G, W, 1.15); rect(c, t1, 0, -G + 1, W, 0.16);
  round(c, tone(p, shut, 0.4), 1.3, -G + 0.16, W - 2.6, 0.78, 0.12); c.fillStyle = glow ? '#ffe2a0' : css(CREAM); c.font = '700 .62px "Bricolage Grotesque Variable", sans-serif'; c.textAlign = 'center'; c.fillText(SIGNS[n % 8], W / 2, -G + 0.78);
  if (n % 2) for (let i = 0; i < 8; i++) { const x = 0.7 + i * 0.85; fill(c, tone(p, i % 2 ? CREAM : shut, 0.45), `M${x}-5.100L${x + 0.85}-5.100 ${x + 0.92}-3.900Q${x + 0.46}-3.600 ${x + 0.02}-3.900Z`); }
  // Floors above
  for (let f = 0; f < floors; f++) {
    const y = -G - f * F; rect(c, w1, 0, y - F, W, F); fill(c, css(p.white, 0.1), `M0 ${y - F}L${W * 0.55} ${y - F} 0 ${y}Z`);
    for (const x of [0, W - 0.5]) rect(c, t1, x, y - F, 0.5, F);
    for (let i = 0; i < 3; i++) {
      const x = 0.95 + i * 2.2, open = rnd(n * 7 + i + f * 3) > 0.55, on = rnd(n + i * 5 + f) > 0.35;
      round(c, t1, x - 0.16, y - 4.72, 2.12, 4.02, [1.06, 1.06, 0, 0]); round(c, on ? lamp(p, [84, 106, 116]) : tone(p, [70, 88, 98]), x, y - 4.55, 1.8, 3.8, [0.9, 0.9, 0, 0]);
      rect(c, t1, x, y - 3.72, 1.8, 0.14);
      if (!open) { rect(c, s1, x, y - 3.58, 0.87, 2.83); rect(c, s1, x + 0.93, y - 3.58, 0.87, 2.83); } else { rect(c, s1, x - 0.42, y - 3.58, 0.46, 2.83); rect(c, s1, x + 1.76, y - 3.58, 0.46, 2.83); }
      c.fillStyle = css(p.white, 0.2); for (let q = 0; q < 8; q++) if (!open) { c.fillRect(x + 0.12, y - 3.4 + q * 0.32, 0.63, 0.07); c.fillRect(x + 1.05, y - 3.4 + q * 0.32, 0.63, 0.07); }
      rect(c, t1, x - 0.2, y - 0.78, 2.2, 0.16);
    }
    // Peranakan tiles under the windows
    for (let i = 0; i < 9; i++) { rect(c, tone(p, i % 2 ? shut : trim, 0.5), 0.72 + i * 0.76, y - 0.56, 0.68, 0.44); disc(c, tone(p, i % 2 ? GOLD : wall), 1.06 + i * 0.76, y - 0.34, 0.14); }
  }
  // Parapet or tiled roof
  if (n % 4 === 2) { rect(c, w1, 0, top - 0.9, W, 0.95); fill(c, w1, `M1.500 ${top - 0.85}Q2 ${top - 2.6} ${W / 2} ${top - 2.7}Q${W - 2} ${top - 2.6} ${W - 1.5} ${top - 0.85}Z`); disc(c, t1, W / 2, top - 1.6, 0.5); rect(c, t1, -0.05, top - 1.02, W + 0.1, 0.2); for (const x of [0.15, W - 0.65]) round(c, t1, x, top - 1.7, 0.5, 0.75, 0.2); }
  else {
    fill(c, tone(p, CLAY), `M-.1 ${top}L.45 ${top - 2.2} ${W - 0.45} ${top - 2.2} ${W + 0.1} ${top}Z`); c.strokeStyle = tone(p, mix(CLAY, INK, 0.35)); c.lineWidth = 0.09; c.beginPath(); for (let i = 1; i < 17; i++) { c.moveTo(i * 0.48, top - 0.03); c.lineTo(0.45 + (i / 17) * (W - 0.9), top - 2.15); } c.stroke();
    rect(c, tone(p, mix(CLAY, CREAM, 0.35)), 0.35, top - 2.35, W - 0.7, 0.28); rect(c, t1, 0, top - 0.12, W, 0.26);
  }
}
/** Sultan Mosque from Bussorah Street. 24 by 25 units. */
function mosque(c: Ctx, p: Palette) {
  const wall = tone(p, [250, 238, 208]), shade = tone(p, [226, 204, 162]), trim = tone(p, [196, 138, 74]), X = 12, gold = (x: number, r: number) => { const g = c.createLinearGradient(x - r, 0, x + r, 0); g.addColorStop(0, tone(p, [255, 226, 128], 0.22)); g.addColorStop(0.45, tone(p, [244, 184, 56], 0.22)); g.addColorStop(1, tone(p, [182, 112, 30], 0.3)); return g; };
  const onion = (x: number, y: number, r: number) => {
    c.fillStyle = tone(p, INK, 0.2); c.fillRect(x - r * 0.86, y - r * 0.2, r * 1.72, r * 0.22);
    c.fillStyle = gold(x, r); c.beginPath(); c.moveTo(x - r * 0.84, y - r * 0.2); c.bezierCurveTo(x - r * 1.35, y - r * 0.95, x - r * 0.75, y - r * 1.5, x, y - r * 2.05); c.bezierCurveTo(x + r * 0.75, y - r * 1.5, x + r * 1.35, y - r * 0.95, x + r * 0.84, y - r * 0.2); c.fill();
    c.strokeStyle = css([255, 246, 200], 0.4); c.lineWidth = r * 0.03; c.beginPath(); for (const k of [-0.6, -0.2, 0.2, 0.6]) { c.moveTo(x + k * r * 0.84, y - r * 0.22); c.bezierCurveTo(x + k * r * 1.35, y - r * 0.95, x + k * r * 0.75, y - r * 1.5, x, y - r * 2); } c.stroke();
    line(c, r * 0.07, tone(p, GOLD, 0.2), x, y - r * 2, x, y - r * 2.5); c.strokeStyle = tone(p, GOLD, 0.2); c.lineWidth = r * 0.09; c.beginPath(); c.arc(x, y - r * 2.62, r * 0.17, -0.9, Math.PI * 1.25); c.stroke();
  };
  rect(c, wall, 1.5, -10.5, 21, 10.5); rect(c, shade, 17, -10.5, 5.5, 10.5);
  for (let i = 0; i < 7; i++) { const x = 2.7 + i * 2.8; for (const [y, h] of [[-9, 2.7], [-5, 4.4]]) { round(c, trim, x - 0.14, y - 0.14, 1.88, h + 0.14, [0.94, 0.94, 0, 0]); round(c, lamp(p, [92, 128, 132]), x, y, 1.6, h, [0.8, 0.8, 0, 0]); line(c, 0.08, trim, x + 0.8, y + 0.1, x + 0.8, y + h); } }
  rect(c, trim, 1.3, -10.7, 21.4, 0.3); rect(c, trim, 1.3, -5.8, 21.4, 0.18);
  c.fillStyle = wall; for (let i = 0; i < 22; i++) { c.beginPath(); c.moveTo(1.5 + i * 0.96, -10.6); c.lineTo(1.98 + i * 0.96, -11.5); c.lineTo(2.46 + i * 0.96, -10.6); c.fill(); }
  // Drum and dome, corner towers with small domes
  rect(c, wall, X - 3.7, -13.2, 7.4, 2.9); for (let i = 0; i < 5; i++) round(c, lamp(p, [92, 128, 132]), X - 3.2 + i * 1.36, -12.7, 0.9, 1.6, [0.45, 0.45, 0, 0]);
  onion(X, -13.1, 4.1);
  for (const x of [1.9, 22.1]) { rect(c, wall, x - 1.1, -15, 2.2, 15); rect(c, shade, x + 0.3, -15, 0.8, 15); for (const y of [-14.2, -10.6, -6]) round(c, lamp(p, [92, 128, 132]), x - 0.42, y, 0.84, 1.8, [0.42, 0.42, 0, 0]); rect(c, trim, x - 1.3, -15.2, 2.6, 0.3); rect(c, trim, x - 1.2, -11.6, 2.4, 0.2); onion(x, -15.1, 1.25); }
  for (const x of [6.4, 17.6]) { rect(c, wall, x - 0.7, -13, 1.4, 2.5); onion(x, -13, 0.9); }
}

// ------------------------------------------------------------ Toa Payoh
const BLOCKS: [RGB, RGB, string][] = [[[228, 108, 78], [250, 196, 110], '28'], [[62, 148, 152], [170, 214, 186], '31'], [[236, 170, 66], [120, 170, 206], '56'], [[122, 112, 184], [240, 178, 180], '190']];
/** A slab block with corridors, washing on poles and a void deck. 36 by 19 units. */
function slab(c: Ctx, p: Palette, n: number) {
  const [a, b, no] = BLOCKS[n % 4], F = 1.42, floors = 11, W = 36, base = 2.1, wall = tone(p, [250, 246, 234]), shade = tone(p, [206, 208, 204]), top = -base - floors * F;
  rect(c, tone(p, [96, 104, 108]), 0.5, -base, W - 1, base); for (let i = 0; i < 13; i++) rect(c, wall, 0.4 + i * 2.88, -base, 0.62, base);
  for (let i = 0; i < 6; i++) if (rnd(i + n) > 0.4) { const x = 2 + i * 5.6; rect(c, tone(p, a), x, -0.85, 1.1, 0.16); rect(c, tone(p, [120, 120, 118]), x + 0.45, -0.7, 0.2, 0.7); }
  if (p.lit > 0.3) rect(c, 'rgb(255 236 180 / .3)', 0.5, -base, W - 1, base);
  rect(c, wall, 0, top, W, floors * F);
  for (let f = 0; f < floors; f++) {
    const y = -base - (f + 1) * F; rect(c, shade, 4.2, y + 0.08, W - 8.4, F * 0.55);
    for (let i = 0; i < 18; i++) {
      const x = 4.6 + i * 1.53, on = p.lit > 0.3 && rnd(n * 31 + f * 7 + i * 3) < 0.3 + p.lit * 0.3;
      rect(c, on ? css([255, 214, 136]) : tone(p, [112, 136, 146]), x, y + 0.2, 0.78, 0.5); if (i % 3 === 1) rect(c, tone(p, ([[150, 92, 60], [70, 110, 120], [196, 84, 64]] as RGB[])[(i + f) % 3]), x + 0.9, y + 0.14, 0.36, 0.72);
      // Washing
      if (rnd(n * 5 + f * 13 + i * 17) > 0.8) for (let q = 0; q < 3; q++) rect(c, tone(p, ([[226, 74, 62], CREAM, [66, 132, 196], GOLD, [92, 168, 122]] as RGB[])[Math.floor(rnd(i + q * 3 + f) * 5)], 0.5), x + q * 0.42, y + F * 0.62, 0.34, 0.62 + rnd(q + i) * 0.3);
    }
    rect(c, tone(p, f % 4 === 1 ? b : [244, 240, 228]), 4.2, y + F * 0.62, W - 8.4, F * 0.34); rect(c, css(p.near, 0.16), 4.2, y + F * 0.96, W - 8.4, 0.07);
  }
  // Coloured ends with the block number
  for (const x of [0, W - 4.2]) { rect(c, tone(p, a), x, top - 0.8, 4.2, floors * F + 0.8); rect(c, tone(p, b), x + 1.5, top - 0.8, 1.2, floors * F + 0.8); for (let f = 0; f < floors; f++) rect(c, p.lit > 0.3 ? css([255, 224, 156], 0.8) : tone(p, mix(a, INK, 0.45)), x + 0.4, -base - (f + 1) * F + 0.4, 0.6, 0.6); }
  c.fillStyle = css(CREAM); c.font = '800 2.900px "Bricolage Grotesque Variable", sans-serif'; c.textAlign = 'center'; for (const x of [0, W - 4.2]) { rect(c, tone(p, a), x, top + 0.6, 4.2, 3.2); c.fillStyle = tone(p, CREAM, 0.25); c.fillText(no, x + 2.1, top + 3.2, 3.9); }
  fill(c, css([255, 255, 255], 0.1), `M0 ${top}L${W * 0.5} ${top} ${W * 0.22} ${-base} 0 ${-base}Z`);
  rect(c, shade, 4, top - 0.3, W - 8, 0.4); rect(c, wall, 13, top - 1.5, 5, 1.3); rect(c, tone(p, a), 13, top - 1.5, 5, 0.25); rect(c, wall, 24, top - 1.1, 3, 0.9);
}
/** The dragon playground of Toa Payoh, 1979. 17 by 9.5 units. */
function dragon(c: Ctx, p: Palette) {
  const clay = tone(p, [232, 112, 58], 0.45), deep = tone(p, [196, 74, 40], 0.45), teal = tone(p, [46, 150, 146], 0.45), gold = tone(p, GOLD, 0.35);
  c.lineCap = c.lineJoin = 'round'; disc(c, tone(p, [236, 208, 152]), 8.5, -0.15, 8.4, 0.62);
  // Body: hoops of blue and gold bars, smaller towards the tail
  for (let i = 0; i < 8; i++) { const x = 7.2 + i * 1.12, h = 3.9 - i * 0.34 + Math.sin(i * 0.9) * 0.3; c.strokeStyle = i % 2 ? gold : teal; c.lineWidth = 0.3; c.beginPath(); c.moveTo(x - 0.55, -0.1); c.lineTo(x - 0.55, -h + 0.6); c.quadraticCurveTo(x - 0.5, -h, x, -h); c.quadraticCurveTo(x + 0.5, -h, x + 0.55, -h + 0.6); c.lineTo(x + 0.55, -0.1); c.stroke(); }
  line(c, 0.36, clay, 6.5, -3.9, 9, -4.1, 12, -3.2, 14.6, -2.1, 16.1, -3.1);
  // Head of terrazzo tiles, with a slide down its neck
  fill(c, deep, 'M3-.1L3.300-5.200 6.900-5.200 7.300-.1Z'); fill(c, clay, 'M.7-4.500Q.3-7.700 3-8.200L6.200-8.300Q7.700-7.900 7.500-5.900L7-4.200 3.900-4 3.500-3.200 1.200-3.300 1.500-4.200Z');
  c.strokeStyle = css([255, 236, 200], 0.35); c.lineWidth = 0.05; c.beginPath(); for (let i = 0; i < 12; i++) { c.moveTo(0.8 + i * 0.58, -8.1); c.lineTo(0.8 + i * 0.58, -4.3); c.moveTo(0.7, -8 + i * 0.32); c.lineTo(7.4, -8 + i * 0.32); } c.stroke();
  fill(c, gold, 'M2.900-8.200L3.500-9.300 4.200-8.300 5-9.400 5.700-8.300 6.600-9 7-7.900Z'); disc(c, css(CREAM), 3, -6.6, 0.85); disc(c, css(INK), 2.8, -6.6, 0.42); disc(c, css(CREAM), 2.65, -6.75, 0.13); disc(c, deep, 1.15, -5.6, 0.2);
  fill(c, css(CREAM), 'M1.300-4.200L1.700-3.500 2.100-4.150 2.500-3.500 2.900-4.100Z'); c.strokeStyle = teal; c.lineWidth = 0.22; c.beginPath(); c.moveTo(1.2, -5); c.quadraticCurveTo(-0.3, -4.6, 0.2, -3); c.stroke();
  c.fillStyle = tone(p, [206, 214, 210]); c.beginPath(); c.moveTo(3.9, -4.6); c.lineTo(5.1, -4.6); c.quadraticCurveTo(4.6, -1.2, 2.2, -0.2); c.lineTo(1, -0.2); c.quadraticCurveTo(3.4, -1.4, 3.9, -4.6); c.fill();
}

// ------------------------------------------------------------ rainforest
/** One slice of forest canopy, 60 by h units, that joins up with itself. */
function forest(c: Ctx, p: Palette, h: number, col: RGB, haze: number, seed: number) {
  const base = raw(p, col, 0.72), W = 60;
  for (let layer = 0; layer < 3; layer++) {
    c.fillStyle = css(mix(mix(base, [255, 246, 170], [0, 0.07, 0.17][layer] * (1 - p.lit * 0.8)), p.low, haze)); c.beginPath();
    for (let i = 0; i < 70; i++) for (const o of [-W, 0, W]) {
      const x = rnd(i + seed + layer * 90) * W + o, k = rnd(Math.floor((x + W) % W / 7) + seed), r = (1 + rnd(i * 3 + seed) * 1.5) * [1, 0.72, 0.45][layer], y = -h * (0.55 + 0.32 * k) - (rnd(i * 5 + seed + layer) - 0.35) * h * 0.2 + layer * 0.25;
      if (x < -4 || x > W + 4) continue; c.moveTo(x + r * 1.3, y); c.ellipse(x, y, r * 1.3, r, 0, 0, TAU);
    }
    if (!layer) c.rect(0, -h * 0.6, W, h * 0.6); c.fill();
  }
  c.fillStyle = css(mix(base, p.low, haze)); c.fillRect(0, -h * 0.42, W, h * 0.42);
}
/** A tall forest tree that carries the bridge. 16 by 22 units. */
function giant(c: Ctx, p: Palette, seed: number) {
  const bark = css(raw(p, [126, 106, 88], 0.66)), side = css(raw(p, [88, 74, 64], 0.66)); c.save(); c.translate(8, 0); c.lineCap = 'round';
  fill(c, bark, 'M-2.400 0Q-.9-1.300-.62-4L-.42-17 .42-17 .62-4Q.9-1.300 2.500 0L1.200 0Q.6-.9.3 0L-.5 0Q-.8-1-1.400 0Z'); fill(c, side, 'M.05-17L.42-17 .62-4Q.9-1.300 2.500 0L1.200 0Q.5-1.200.3-4Z');
  for (const [x, y] of [[-4.6, -18.4], [-2, -19.6], [2.2, -19.4], [4.8, -18.2]]) { c.strokeStyle = bark; c.lineWidth = 0.34; c.beginPath(); c.moveTo(0, -15.5); c.quadraticCurveTo(x * 0.4, -17, x, y); c.stroke(); }
  for (let l = 0; l < 3; l++) { c.fillStyle = css(raw(p, ([[34, 98, 60], [62, 140, 72], [136, 188, 84]] as RGB[])[l], 0.7)); c.beginPath(); for (let i = 0; i < 30; i++) { const a = rnd(i * 3 + seed + l) * 2 - 1, x = a * (7 - l * 0.5), y = -18 - Math.sqrt(1 - a * a) * 2.7 * rnd(i + seed) - l * 0.35, r = [1.05, 0.8, 0.42][l] * (0.7 + rnd(i + l) * 0.6); c.moveTo(x + r * 1.5, y); c.ellipse(x, y, r * 1.5, r * 0.8, 0, 0, TAU); } c.fill(); }
  // A bird's nest fern on the trunk
  c.strokeStyle = css(raw(p, [120, 186, 84], 0.68)); c.lineWidth = 0.34; for (let i = 0; i < 9; i++) { const a = -Math.PI * (0.08 + i * 0.105); c.beginPath(); c.moveTo(0, -7.6); c.quadraticCurveTo(Math.cos(a) * 1.2, -7.6 + Math.sin(a) * 1.6, Math.cos(a) * 2, -7.4 + Math.sin(a) * 1.4 + 0.4); c.stroke(); }
  c.restore();
}
/** A long-tailed macaque, sitting. */
function macaque(c: Ctx, p: Palette, t: number, small = false) {
  const fur = tone(p, [150, 126, 98], 0.5), face = tone(p, [222, 176, 146], 0.5), s = small ? 0.62 : 1; c.save(); c.scale(s, s); c.lineCap = 'round';
  c.strokeStyle = fur; c.lineWidth = 0.17; c.beginPath(); c.moveTo(-0.5, -0.2); c.bezierCurveTo(-1.2, 0.2, -1.3, 1.6 + Math.sin(t * 1.3) * 0.2, -0.8 + Math.sin(t * 1.3) * 0.2, 2.1); c.stroke();
  fill(c, fur, 'M-.75-.1Q-.95-1.400-.2-1.900.6-1.900.62-1Q.95-.5.7 0Z'); line(c, 0.24, fur, 0.35, -1.4, 0.75, -0.75, 0.62, -0.25);
  disc(c, fur, 0.18, -2.2, 0.55, 0.5); disc(c, face, 0.32, -2.12, 0.33, 0.35); disc(c, face, -0.36, -2.25, 0.16); disc(c, tone(p, INK), 0.24, -2.22, 0.06); disc(c, tone(p, INK), 0.48, -2.22, 0.06); fill(c, fur, 'M-.1-2.550L.2-2.950.45-2.550Z'); c.restore();
}

// ------------------------------------------------------------ the sea
/** Calm water from the horizon down, with a road of light on it. */
function sea(s: Stage, to: number) {
  const { c, w, horizon: y, p, t } = s, g = c.createLinearGradient(0, y, 0, to); g.addColorStop(0, css(mix(p.water, p.low, 0.4))); g.addColorStop(0.25, css(p.water)); g.addColorStop(1, css(mix(p.deep, p.water, 0.25)));
  c.fillStyle = g; c.fillRect(0, y, w, to - y);
  for (let i = 0; i < 64; i++) { const d = rnd(i + 40) ** 1.5, tw = Math.sin(t * (0.7 + rnd(i)) + i * 5); if (tw < 0) continue; const span = w + 200, x = (((rnd(i + 9) * span - s.x * (0.1 + d * 0.5)) % span) + span) % span - 100; c.fillStyle = css(p.white, tw * (0.2 + d * 0.3)); c.fillRect(x, y + 3 + d * (to - y - 6), 10 + d * 44, 1 + d * 1.5); }
}
/** A container ship at anchor. 22 by 6 units. */
function ship(c: Ctx, p: Palette, n: number) {
  const f = (r: RGB, k = 0.34) => css(mix(raw(p, r, 0.7), p.low, k)); fill(c, f(n % 2 ? [186, 62, 52] : [40, 74, 104]), 'M.4-2L21.500-2.200 20.400 0 1.600 0Z');
  for (let i = 0; i < 12; i++) for (let j = 0; j < 2 + Math.floor(rnd(i + n) * 2.6); j++) rect(c, f(([[214, 88, 60], [70, 130, 160], [228, 176, 82], [94, 150, 110], [200, 204, 200]] as RGB[])[Math.floor(rnd(i * 3 + j + n) * 5)]), 5.2 + i * 1.24, -2.85 - j * 0.68, 1.18, 0.62);
  rect(c, f(CREAM), 1.6, -5.6, 2.6, 3.5); for (let i = 0; i < 3; i++) rect(c, p.lit > 0.3 ? 'rgb(255 224 150)' : f(INK, 0.5), 1.8, -5.2 + i * 0.95, 2.2, 0.32); rect(c, f(RUST), 2.2, -6.6, 1, 1.1);
}
const RUST: RGB = [206, 78, 48];
function sail(c: Ctx, p: Palette, col: RGB, t: number) { c.save(); c.rotate(Math.sin(t * 0.8) * 0.05); fill(c, tone(p, CREAM), 'M-1.300-.1L1.500-.1 1.100.3-1 .3Z'); fill(c, tone(p, col, 0.4), 'M.1-4.600Q1.900-2.200 1.700-.4L.1-.4Z'); fill(c, tone(p, CREAM, 0.4), 'M-.05-4.100L-.05-.4-1.300-.4Q-1-2.400-.05-4.100Z'); c.restore(); }
/** Sentosa and the hills behind the harbour, 90 by 12 units. */
function island(c: Ctx, p: Palette) {
  const top = (x: number) => Math.sin((x / 90) * Math.PI) ** 0.7 * (6.2 + 2.3 * Math.sin(x * 0.12 - 1.2) + 0.7 * Math.sin(x * 0.31));
  for (let l = 0; l < 4; l++) {
    c.fillStyle = css(mix(raw(p, ([[44, 112, 78], [52, 130, 80], [78, 156, 86], [128, 188, 96]] as RGB[])[l], 0.72), p.low, [0.36, 0.28, 0.2, 0.18][l])); c.beginPath();
    for (let i = 0; i < 170; i++) { const x = 2 + rnd(i + l * 200) * 86, r = (0.7 + rnd(i) * 0.7) * [1.15, 0.95, 0.75, 0.36][l], y = -r * 0.5 - (top(x) - r) * (l ? rnd(i * 3 + l) * (1.02 - l * 0.09) : 0.8 + rnd(i) * 0.2); c.moveTo(x + r * 1.4, y); c.ellipse(x, y, r * 1.4, r, 0, 0, TAU); }
    if (!l) { c.moveTo(0, 0); for (let x = 1; x < 90; x++) c.lineTo(x, -top(x) * 0.92); c.lineTo(90, 0); } c.fill();
  }
  // Resort roofs among the trees, and the beach
  for (const [x, y, w] of [[22, -4.6, 5], [29, -3.2, 6.4], [57, -3.6, 7], [68, -2.4, 4.4]]) { rect(c, css(mix(raw(p, [250, 240, 222]), p.low, 0.2)), x, y, w, 2); fill(c, css(mix(raw(p, CLAY), p.low, 0.18)), `M${x - 0.5} ${y}L${x + 0.7} ${y - 1.1} ${x + w - 0.7} ${y - 1.1} ${x + w + 0.5} ${y}Z`); for (let i = 0; i < w - 0.6; i++) rect(c, p.lit > 0.3 ? 'rgb(255 218 140)' : css(p.steel), x + 0.4 + i, y + 0.6, 0.5, 0.8); }
  fill(c, css(mix(raw(p, [246, 222, 168], 0.55), p.low, 0.1)), 'M4 0Q8-.8 20-.7L72-.7Q84-.7 87 0Z');
}
/** A cruise ship leaving the harbour. 34 by 11 units. */
function cruise(c: Ctx, p: Palette) {
  const white = css(mix(raw(p, [255, 254, 248], 0.5), p.low, 0.1)), on = p.lit > 0.3 ? 'rgb(255 220 146)' : css(mix(p.steel, p.near, 0.3));
  fill(c, white, 'M.6-3.500L33.500-3.900Q32-1 30 0L3 0Q1.200-1 .6-3.500Z'); fill(c, tone(p, [28, 70, 112], 0.4), 'M1.700-1.300L31.700-1.300 30 0 3 0Z');
  for (let i = 0; i < 5; i++) { const x = 2 + i * 0.8, w = 27 - i * 2.5; rect(c, white, x, -4.5 - i * 1.05, w, 1.1); for (let q = 0; q < w - 0.9; q += 0.85) rect(c, on, x + 0.45 + q, -4.2 - i * 1.05, 0.5, 0.42); }
  fill(c, tone(p, [224, 60, 46], 0.35), 'M8.500-9.700L12-9.700 11.300-11.900 8.300-11.900Z'); rect(c, white, 8.45, -11.3, 3, 0.4); line(c, 0.12, white, 22, -9.4, 22, -11.4); for (let q = 0; q < 7; q++) round(c, tone(p, [240, 130, 50], 0.4), 6 + q * 2.8, -4.05, 1.7, 0.5, 0.2);
}

const lawn = (s: Stage, from: number) => { const { c, p } = s, g = c.createLinearGradient(0, from, 0, s.walk); g.addColorStop(0, css(mix(p.verge, p.low, 0.35))); g.addColorStop(1, css(p.verge)); c.fillStyle = g; c.fillRect(0, from, s.w, s.walk - from + 2); };
/** Lights on strings across the street. */
function strings(s: Stage, y: number, gap: number) {
  const { c, u, p, t } = s, bits: RGB[] = [[226, 64, 54], GOLD, [70, 160, 150], CREAM, [238, 124, 150]];
  s.each(gap, gap, 1, (x, n) => {
    const W = gap * u, dip = u * 1.7, X = (k: number) => x + k * W, Y = (k: number) => y + 4 * dip * k * (1 - k) + Math.sin(t * 0.9 + n + k * 3) * u * 0.08; c.strokeStyle = css(p.near, 0.7); c.lineWidth = Math.max(1, u * 0.05); c.beginPath(); c.moveTo(x, y); for (let k = 0.1; k <= 1.01; k += 0.1) c.lineTo(X(k), Y(k)); c.stroke();
    const N = Math.round(gap / 1.15); for (let i = 1; i < N; i++) { const k = i / N, bx = X(k), by = Y(k), sw = Math.sin(t * 2 + i + n) * u * 0.1; { c.fillStyle = tone(p, bits[(i + n * 3) % 5 < 0 ? 0 : Math.abs(i + n * 3) % 5], 0.32); c.beginPath(); c.moveTo(bx - u * 0.36, by); c.lineTo(bx + u * 0.36, by); c.lineTo(bx + sw, by + u * 0.85); c.fill(); }
      if (p.lit > 0.3 && i % 2) { const g = c.createRadialGradient(bx, by, 0, bx, by, u * 1.1); g.addColorStop(0, `rgb(255 236 180 / ${p.lit})`); g.addColorStop(0.22, `rgb(255 206 110 / ${0.5 * p.lit})`); g.addColorStop(1, 'rgb(255 206 110 / 0)'); c.fillStyle = g; c.fillRect(bx - u * 1.1, by - u * 1.1, u * 2.2, u * 2.2); } }
  });
}

export const PLACES: Place[] = [
  { id: 'marina', name: 'Marina Bay', start: { x: 2292, y: -8120, heading: -2.95 }, boat: { x: 2430, y: -8090, heading: 2.3 } },
  {
    id: 'glam', name: 'Kampong Glam', tall: 21.2, start: { x: 2838, y: -6432, heading: 0.6 },
    far(s) { const { c, p, u, horizon: y } = s; lawn(s, y); s.each(9, 20, 0.35, (x, n) => { const h = (5 + rnd(n + 4) * 9) * u, w = (4 + rnd(n) * 5) * u; rect(c, css(mix(p.far, p.low, 0.35)), x, y + 4 * u - h, w, h); rect(c, css(p.white, 0.12), x, y + 4 * u - h, w * 0.35, h); if (p.lit > 0.3) for (let i = 0; i < 22; i++) if (rnd(i + n * 9) > 0.55) rect(c, 'rgb(255 214 140 / .7)', x + rnd(i) * (w - 4), y + 4 * u - h + 6 + rnd(i * 3 + n) * (h - 10), 2, 2); }); lawn(s, y + 4 * u); },
    near(s) {
      const { c, u, walk } = s, H = 8.2, period = 8 * H + 27;
      s.each(period, period + 10, 1, (x0, m) => {
        // The mosque stands back at the end of its street, between two rows
        const M = x0 + 17 * u; rect(c, css(mix(s.p.path, s.p.low, 0.2)), M - 14 * u, walk - 1.4 * u, 28 * u, 1.6 * u);
        s.put('mosque', 24, 25, M - 12 * u * 0.82, walk - 1.1 * u, mosque, 0.82);
        for (const [o, hh] of [[-11.4, 9.4], [11.4, 10.2]]) coconut(s, M + o * u, walk, hh, m * 5 + o);
        for (let i = 0; i < 8; i++) s.put(`house${(i + 8) % 8}`, H, 23, M + (13.5 + i * H) * u, walk + 1, (q, p) => shophouse(q, p, i));
      });
      strings(s, walk - 12.4 * u, 13);
    },
  },
  {
    id: 'toapayoh', name: 'Toa Payoh', tall: 20, start: { x: 1905, y: -2560, heading: 0.4 },
    far(s) { const { c, p, u, horizon: y } = s; lawn(s, y); s.each(13, 26, 0.3, (x, n) => { const h = (8 + rnd(n + 2) * 6) * u, w = (9 + rnd(n) * 5) * u, Y = y + 5 * u - h; rect(c, css(mix(mix(p.far, p.warm, 0.35), p.low, 0.35)), x, Y, w, h); rect(c, css(mix(mix(p.far, raw(p, BLOCKS[Math.abs(n) % 4][0]), 0.35), p.low, 0.3)), x, Y - u * 0.6, u * 1.8, h); for (let i = 1; i * u * 0.95 < h; i++) rect(c, css(p.near, 0.14), x + u * 1.8, Y + i * u * 0.95, w - u * 1.8, u * 0.22); if (p.lit > 0.3) for (let i = 0; i < 26; i++) if (rnd(i + n * 9) > 0.45) rect(c, 'rgb(255 214 140 / .7)', x + u * 2 + rnd(i) * (w - u * 2.4), Y + (1 + Math.floor(rnd(i * 3 + n) * (h / u / 0.95 - 2))) * u * 0.95 - u * 0.4, u * 0.35, u * 0.3); }); lawn(s, y + 4.6 * u); },
    near(s) {
      const { c, u, walk, p } = s, P0 = 96;
      s.each(P0, P0, 1, (x, m) => {
        const at = (o: number) => x + o * u; disc(c, css(mix(p.verge, p.verge2, 0.3)), at(10), walk + u * 0.2, 60 * u, 1.5 * u);
        s.put('slab0', 36, 20.5, at(-34), walk - 1.5 * u, (q, r) => slab(q, r, 0)); s.put('slab1', 36, 20.5, at(21), walk - 1.5 * u, (q, r) => slab(q, r, 1), 0.92);
        s.put('tree1', 26, 18, at(-46), walk - 0.4 * u, (q, r) => rainTree(q, r, 3), 0.72); s.put('tree2', 26, 18, at(41), walk - 0.3 * u, (q, r) => rainTree(q, r, 8), 0.8);
        s.put('dragon', 17, 10, at(3), walk - 0.1 * u, dragon, 1.02);
        for (let i = 0; i < 9; i++) { const X = at(-30 + i * 3.6 + (i > 4 ? 26 : 0)); disc(c, css(i % 2 ? p.verge2 : mix(p.verge, p.verge2, 0.5)), X, walk, u * 1.4, u * 0.8); for (let k = 0; k < 4; k++) disc(c, css(raw(p, [250, 128, 90], 0.45)), X + (k - 1.5) * u * 0.55, walk - u * (0.45 + rnd(k + i) * 0.25), u * 0.13); }
        void m;
      });
    },
  },
  {
    id: 'eastcoast', name: 'East Coast', water: 6.4, start: { x: 8560, y: -7060, heading: 1.15 }, boat: { x: 8700, y: -7700, heading: 1.2 },
    far(s) {
      const { c, u, p, horizon: y, t } = s; s.each(300, 90, 0.12, (x) => { c.fillStyle = css(mix(p.far, p.low, 0.55)); c.beginPath(); c.ellipse(x + 40 * u, y + 1, 26 * u, 1.3 * u, 0, Math.PI, TAU); c.ellipse(x + 74 * u, y + 1, 18 * u, 0.9 * u, 0, Math.PI, TAU); c.fill(); });
      sea(s, s.walk); s.each(29, 24, 0.22, (x, n) => s.put(`ship${Math.abs(n) % 3}`, 22, 7, x + rnd(n) * 5 * u, y + (0.2 + rnd(n + 5) * 0.5) * u, (q, r) => ship(q, r, Math.abs(n) % 3), 0.42 + rnd(n + 3) * 0.24));
      s.each(23, 8, 0.45, (x, n) => { c.save(); c.translate(x + Math.sin(t * 0.13 + n) * 5 * u, y + (2.1 + rnd(n) * 2) * u); c.scale(u * (0.75 + rnd(n) * 0.25), u * (0.75 + rnd(n) * 0.25)); sail(c, p, ([[232, 74, 58], GOLD, [58, 150, 160], [240, 130, 150]] as RGB[])[Math.abs(n) % 4], t + n); c.restore(); });
    },
    near(s) {
      const { c, u, p, walk, t, w } = s, wash = Math.sin(t * 0.55) * 0.3;
      // Foam, wet sand, sand
      const edge = (o: number, col: string) => { c.fillStyle = col; c.beginPath(); c.moveTo(-5, walk + 3); for (let x = -5; x <= w + 12; x += 12) c.lineTo(x, walk - (o + 0.32 * Math.sin((x + s.x) / (u * 5.3)) + 0.16 * Math.sin((x + s.x) / (u * 2.1) + t * 0.4)) * u); c.lineTo(w + 12, walk + 3); c.fill(); };
      edge(4.3 + wash, css(p.white, 0.75)); edge(4.05 + wash, css(mix(raw(p, [206, 172, 124], 0.6), p.water, 0.25))); edge(3.4, tone(p, [246, 220, 166])); edge(1.5, tone(p, [238, 206, 148]));
      s.each(70, 40, 1, (x, m) => {
        const at = (o: number) => x + o * u, umb = (X: number, a: RGB, k: number) => { c.save(); c.translate(X, walk - 1.6 * u); c.scale(u * k, u * k); fill(c, tone(p, a), 'M-3.200.5L1.800.5 2.400 1.100-2.700 1.100Z'); line(c, 0.14, tone(p, CREAM), 0, 0.7, 0.5, -4.6); for (let i = 0; i < 6; i++) { c.fillStyle = tone(p, i % 2 ? CREAM : a, 0.4); c.beginPath(); c.moveTo(0.5, -5.4); c.quadraticCurveTo(-2.6 + i * 1.03, -5.1, -2.9 + i * 1.13, -3.6); c.lineTo(-1.77 + i * 1.13, -3.6); c.quadraticCurveTo(-1.57 + i * 1.03, -5.1, 0.5, -5.4); c.fill(); } c.restore(); };
        umb(at(-13), [230, 72, 56], 1); umb(at(33), [40, 140, 146], 0.9);
        // Tent, sandcastle, kite
        c.save(); c.translate(at(17), walk - 1.1 * u); c.scale(u, u); fill(c, tone(p, [74, 146, 196]), 'M-3.600 0Q-1-4.500 0-4.300 1.300-4.300 3.600 0Z'); fill(c, p.lit > 0.3 ? 'rgb(255 214 130)' : tone(p, [38, 86, 130]), 'M-1.400 0Q-.4-3 .1-3.300.8-2.900 1.500 0Z'); if (p.lit > 0.3) { const g = c.createRadialGradient(0, -1.4, 0, 0, -1.4, 7); g.addColorStop(0, `rgb(255 206 120 / ${0.42 * p.lit})`); g.addColorStop(1, 'rgb(255 206 120 / 0)'); c.fillStyle = g; c.fillRect(-7, -8.4, 14, 8.9); } c.restore();
        c.save(); c.translate(at(-4.5), walk - 1 * u); c.scale(u, u); c.fillStyle = tone(p, [222, 184, 122]); for (const [o, hh] of [[-0.8, 1.1], [0, 1.7], [0.8, 1.1]]) { c.fillRect(o - 0.38, -hh, 0.76, hh); c.beginPath(); c.moveTo(o - 0.48, -hh); c.lineTo(o, -hh - 0.7); c.lineTo(o + 0.48, -hh); c.fill(); } fill(c, tone(p, [230, 64, 52], 0.3), 'M0-2.900L.7-2.700 0-2.500Z'); line(c, 0.05, tone(p, INK), 0, -2.9, 0, -2.3); c.restore();
        const kx = at(9 + Math.sin(t * 0.6 + m) * 1.6), ky = s.horizon - (3.2 + Math.sin(t * 0.9 + m) * 0.7) * u; c.strokeStyle = css(p.white, 0.7); c.lineWidth = 1; c.beginPath(); c.moveTo(at(13), walk - 2 * u); c.quadraticCurveTo(at(12), s.horizon + u, kx, ky); c.stroke(); c.save(); c.translate(kx, ky); c.rotate(0.35 + Math.sin(t) * 0.12); c.scale(u, u); fill(c, tone(p, [238, 84, 60], 0.25), 'M0-1.500L1 0 0 0Z'); fill(c, tone(p, GOLD, 0.25), 'M0-1.500L-1 0 0 0Z'); fill(c, tone(p, [64, 160, 150], 0.25), 'M-1 0L0 1.700 1 0Z'); for (let i = 1; i < 5; i++) disc(c, tone(p, i % 2 ? GOLD : [238, 84, 60], 0.25), Math.sin(t * 3 + i) * 0.35, 1.7 + i * 0.7, 0.2); c.restore();
        coconut(s, at(-27), walk + 2, 13, m * 7 + 1, 0.1); coconut(s, at(-22.5), walk + 2, 10.4, m * 7 + 2, -0.07); coconut(s, at(26), walk + 2, 12.4, m * 7 + 3, -0.13); coconut(s, at(40), walk + 2, 10.2, m * 7 + 4, 0.09);
      });
    },
  },
  {
    id: 'macritchie', name: 'MacRitchie', tall: 20.5, start: { x: -26, y: -2092, heading: 0 },
    far(s) {
      const { c, u, p, horizon: y } = s; lawn(s, y); for (const [h, col, haze, d, o] of [[11.5, [70, 140, 112], 0.62, 0.12, 5.4], [11, [52, 130, 88], 0.4, 0.25, 7.2], [9.6, [42, 116, 68], 0.17, 0.5, 8.7]] as [number, RGB, number, number, number][]) {
        s.each(60, 62, d, (x) => s.put(`wood${h}`, 60, h + 3, x, y + o * u, (q, r) => forest(q, r, h, col, haze, h * 7)));
        const m = c.createLinearGradient(0, y + (o - 5) * u, 0, y + o * u); m.addColorStop(0, css(p.low, 0)); m.addColorStop(1, css(p.low, 0.34)); c.fillStyle = m; c.fillRect(0, y + (o - 5) * u, s.w, 5 * u);
      }
    },
    near(s) {
      const { c, u, walk, p, t } = s, gap = 44, deck = walk - 9.4 * u;
      c.fillStyle = css(mix(p.verge2, p.verge, 0.3)); c.fillRect(0, walk - 1.8 * u, s.w, 2 * u);
      s.each(gap, gap, 1, (x, m) => {
        const a = x - 14 * u, W = gap * u, X = (k: number) => a + k * W, Y = (k: number) => deck + 4 * 1.5 * u * k * (1 - k) + Math.sin(t * 0.8 + k * 6 + m) * u * 0.04;
        s.put(`giant${Math.abs(m) % 2}`, 16, 23, a - 7.2 * u, walk - 0.5 * u, (q, r) => giant(q, r, Math.abs(m) % 2 ? 4 : 11), 0.9);
        // TreeTop Walk, with people crossing
        const curve = (o: number, col: string, lw: number) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(X(0), Y(0) + o); for (let k = 0.05; k <= 1.001; k += 0.05) c.lineTo(X(k), Y(k) + o); c.stroke(); };
        for (let i = 0; i < 3; i++) { const k = ((i * 0.31 + t * 0.011 + rnd(m) * 0.4) % 0.94) + 0.03, px = X(k), py = Y(k); c.save(); c.translate(px, py); c.scale(u * 0.5, u * 0.5); const st = Math.sin(t * 3.2 + i * 2) * 0.5; c.lineCap = 'round'; line(c, 0.4, tone(p, [52, 62, 82]), 0, -2.4, st, 0); line(c, 0.4, tone(p, [40, 50, 68]), 0, -2.4, -st, 0); fill(c, tone(p, ([[230, 78, 56], GOLD, [56, 150, 160]] as RGB[])[i]), 'M-.6-2.300L-.55-4.300Q0-4.700.55-4.300L.6-2.300Z'); fill(c, tone(p, INK), 'M-.5-2.700L-1-2.800-.95-4.200-.5-4.300Z'); disc(c, tone(p, [196, 142, 104]), 0.05, -5.1, 0.46, 0.5); fill(c, tone(p, [240, 226, 190]), 'M-.8-5.300L.9-5.300.5-5.500Q.4-5.950 0-5.950-.4-5.950-.5-5.500Z'); c.restore(); }
        curve(-1.75 * u, tone(p, [60, 78, 82]), Math.max(1, u * 0.08)); curve(0, tone(p, [150, 124, 96]), u * 0.24); c.strokeStyle = tone(p, [60, 78, 82], 0.6); c.lineWidth = Math.max(0.7, u * 0.04); c.beginPath(); for (let k = 0.02; k < 1; k += 0.024) { c.moveTo(X(k), Y(k)); c.lineTo(X(k), Y(k) - 1.75 * u); } c.stroke();
        // Macaques by the path, on a fallen log
        const L = a + 26 * u; c.lineCap = 'round'; line(c, 1.1 * u, tone(p, [112, 88, 70]), L - 4 * u, walk - 0.55 * u, L + 4.4 * u, walk - 0.75 * u); disc(c, tone(p, [196, 160, 118]), L + 4.5 * u, walk - 0.75 * u, 0.42 * u, 0.55 * u);
        for (const [o, sm] of [[-2, 0], [-0.2, 1], [2.4, 0]]) { c.save(); c.translate(L + o * u, walk - 1.15 * u); c.scale(u * (o > 1 ? -1.1 : 1.1), u * 1.1); macaque(c, p, t + o, !!sm); c.restore(); }
        // Ferns
        for (let i = 0; i < 12; i++) { const fx = a + (2.6 + i * 3.55 + rnd(i + m) * 1.4) * u; if (Math.abs(fx - L) < 6 * u) continue; c.strokeStyle = css(mix(raw(p, [96, 172, 78], 0.7), p.verge2, rnd(i * 3) * 0.6)); c.lineWidth = u * 0.3; for (let q = 0; q < 7; q++) { const an = -Math.PI * (0.1 + q * 0.133) + Math.sin(t * 0.8 + i) * 0.02, R = (1.7 + rnd(i + q)) * u; c.beginPath(); c.moveTo(fx, walk); c.quadraticCurveTo(fx + Math.cos(an) * R * 0.6, walk + Math.sin(an) * R * 1.1, fx + Math.cos(an) * R * 1.25, walk + Math.sin(an) * R * 0.75); c.stroke(); } }
      });
      // Fireflies after dark
      if (p.lit > 0.3) for (let i = 0; i < 46; i++) {
        const span = s.w + 200, X = ((((rnd(i) * span - s.x * (0.6 + rnd(i + 3) * 0.4) + Math.sin(t * 0.5 + i * 3) * u * 1.6) % span) + span) % span) - 100, Y = walk - (0.6 + rnd(i + 60) * 8) * u + Math.sin(t * 0.8 + i) * u * 0.5, on = Math.max(0, Math.sin(t * (0.9 + rnd(i + 5)) + i * 2.3)) * p.lit;
        const g = c.createRadialGradient(X, Y, 0, X, Y, u * 0.75); g.addColorStop(0, `rgb(246 255 170 / ${on})`); g.addColorStop(0.25, `rgb(214 255 110 / ${on * 0.45})`); g.addColorStop(1, 'rgb(214 255 110 / 0)'); c.fillStyle = g; c.fillRect(X - u, Y - u, u * 2, u * 2);
      }
      // Sun through the leaves
      if (p.lit < 0.7) { c.save(); c.globalCompositeOperation = 'lighter'; s.each(17, 30, 0.7, (x, n) => { const g = c.createLinearGradient(0, s.horizon - 8 * u, 0, walk); g.addColorStop(0, css(p.glow, 0)); g.addColorStop(0.35, css(p.glow, 0.17 + 0.06 * Math.sin(t * 0.5 + n))); g.addColorStop(1, css(p.glow, 0)); c.fillStyle = g; c.beginPath(); c.moveTo(x, s.horizon - 8 * u); c.lineTo(x + 2.4 * u, s.horizon - 8 * u); c.lineTo(x - 6 * u, walk); c.lineTo(x - 11 * u, walk); c.fill(); }); c.restore(); }
    },
  },
  {
    id: 'sentosa', name: 'Sentosa', start: { x: -2068, y: -11699, heading: 1.2 }, boat: { x: -900, y: -10050, heading: 1.6 }, cablecar: { x: -1542, y: -9820, heading: Math.PI },
    far(s) {
      const { c, u, p, t, horizon: y } = s; sea(s, s.walk); s.each(98, 98, 0.2, (x) => s.put('island', 90, 13, x - 46 * u, y + 1.6 * u, island));
      s.each(150, 40, 0.42, (x, n) => { c.fillStyle = css(p.white, 0.35); const X = x + (22 - ((t * 0.25) % 60)) * u; s.put('cruise', 34, 13, X, y + 5.2 * u, cruise, 0.78); c.fillRect(X, y + 5.1 * u, 26 * u, 2); void n; });
      // The cable car line, over the harbour to the island
      const top = y - 5.6 * u, G = 46; s.each(G, G, 0.6, (x, n) => {
        c.strokeStyle = tone(p, [236, 238, 232]); c.lineWidth = u * 0.42; c.beginPath(); c.moveTo(x - 0.8 * u, y + 5 * u); c.lineTo(x, top); c.moveTo(x + 0.8 * u, y + 5 * u); c.lineTo(x, top); c.stroke(); c.lineWidth = u * 0.2; c.beginPath(); for (let i = 1; i < 6; i++) { c.moveTo(x - 0.8 * u * (i / 6), top + (y + 5 * u - top) * (i / 6)); c.lineTo(x + 0.8 * u * (i / 6), top + (y + 5 * u - top) * (i / 6)); } c.moveTo(x - 1.4 * u, top); c.lineTo(x + 1.4 * u, top); c.stroke();
        for (const o of [-0.25, 0.25]) { c.strokeStyle = css(mix(p.near, p.deep, 0.3), 0.85); c.lineWidth = Math.max(1, u * 0.06); c.beginPath(); c.moveTo(x, top + o * u); c.quadraticCurveTo(x + (G / 2) * u, top + (3.4 + o) * u, x + G * u, top + o * u); c.stroke(); }
        for (let i = 0; i < 4; i++) { const k = (((i / 4 + (i % 2 ? 1 : -1) * t * 0.012) % 1) + 1) % 1, cx = x + k * G * u, cy = top + 2 * 3.4 * u * k * (1 - k); c.save(); c.translate(cx, cy); c.scale(u * 0.62, u * 0.62); line(c, 0.16, tone(p, INK), 0, 0, 0, 1.1); round(c, tone(p, i % 2 ? [226, 64, 50] : [250, 250, 244], 0.35), -1.2, 1.1, 2.4, 2.2, 0.6); round(c, lamp(p, [120, 170, 182]), -0.95, 1.4, 1.9, 0.95, 0.25); c.restore(); void n; }
      });
    },
    near(s) { s.shore(); },
  },
];
/** Where a ride can go: boats need water, and the cable car has its own line. */
export const allows = (at: Place, ride: string) => (ride === 'boat' ? !!at.boat : ride === 'cablecar' ? !!at.cablecar : true);
