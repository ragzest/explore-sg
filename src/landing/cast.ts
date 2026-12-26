import { css, disc, fill, joint, line, mix, rnd, TAU, type Ctx, type Palette, type RGB } from './brush';

/**
 * Everything that moves on the title screen: the seven rides somebody can choose, and the people, dogs and otters along
 * the bay. All of it is drawn facing right, standing on y = 0. One unit is a third of a metre. The bus is drawn at two thirds of its size.
 */
export interface Ride {
  /** Rolled distance, turn of the pedals, clock. */
  roll: number; crank: number; t: number; speed: number; facing: number;
  /** Where the bus says it goes. */
  sign?: string;
}
interface Kind { /** Half its length. */ half: number; /** Top speed in pixels a second. */ speed: number; on: 'road' | 'water' | 'air'; draw(c: Ctx, p: Palette, r: Ride): void }
const RED: RGB = [224, 60, 38], CREAM: RGB = [250, 248, 240], DARK: RGB = [24, 34, 42], NAVY: RGB = [28, 48, 74], TEAL: RGB = [22, 138, 134];
/** Colours sink into the night. */
const dim = (p: Palette, r: RGB, k = 0.38) => css(mix(r, p.deep, p.lit * k));
const glass = (p: Palette) => (p.lit > 0.3 ? css(mix([150, 190, 200], [255, 222, 150], p.lit)) : css([176, 216, 222]));

function wheel(c: Ctx, p: Palette, x: number, y: number, r: number, roll: number, spokes = 5) {
  disc(c, dim(p, DARK), x, y, r); disc(c, dim(p, [196, 206, 210]), x, y, r * 0.6); disc(c, dim(p, [120, 134, 142]), x, y, r * 0.52);
  c.save(); c.translate(x, y); c.rotate(roll / r); for (let i = 0; i < spokes; i++) { c.rotate(TAU / spokes); line(c, r * 0.15, dim(p, [214, 222, 224]), 0, 0, 0, r * 0.52); } c.restore();
}
function beam(c: Ctx, p: Palette, x: number, y: number, far = 7) {
  if (p.lamp < 0.3) return;
  const l = c.createLinearGradient(x, 0, x + far, 0); l.addColorStop(0, `rgb(255 240 190 / ${0.5 * p.lamp})`); l.addColorStop(1, 'rgb(255 240 190 / 0)');
  c.fillStyle = l; c.beginPath(); c.moveTo(x, y - 0.1); c.lineTo(x + far, Math.min(-0.1, y + 0.4)); c.lineTo(x + far, 0.5); c.lineTo(x, y + 0.1); c.fill();
}
/** Head with a cycling helmet, x and y at the neck. */
function head(c: Ctx, p: Palette, x: number, y: number, skin: string) {
  c.save(); c.translate(x, y);
  line(c, 0.26, skin, 0, 0, 0.16, -0.35); disc(c, skin, 0.36, -0.6, 0.37, 0.42);
  fill(c, dim(p, CREAM, 0.2), 'M-.13-.6Q-.17-1.3.43-1.24.83-1.14.83-.76.4-.9-.13-.6Z');
  line(c, 0.045, dim(p, DARK), 0.21, -0.76, 0.25, -0.26); line(c, 0.05, dim(p, TEAL, 0.25), 0.05, -1.02, 0.63, -1.08);
  c.restore();
}
const bag = 'M-1.02-2.4Q-1.42-3.2-.72-3.72-.3-3.78-.28-3.4-.55-2.900-.7-2.350Z';

function bicycle(c: Ctx, p: Palette, r: Ride) {
  c.save(); c.translate(0, -1);
  const hip = [-0.62, -2.08], bb = [-0.12, 0.02], skin = dim(p, [170, 112, 78]), frame = dim(p, TEAL, 0.25), dark = dim(p, DARK);
  const leg = (ph: number, s1: string, s2: string) => {
    const f = [bb[0] + Math.cos(ph) * 0.44, bb[1] + Math.sin(ph) * 0.44], k = joint(hip[0], hip[1], f[0] - 0.08, f[1] - 0.16, 1.3, 1.34, -1);
    line(c, 0.33, s1, k[0], k[1], f[0] - 0.08, f[1] - 0.16); line(c, 0.5, s2, hip[0], hip[1], hip[0] + (k[0] - hip[0]) * 0.82, hip[1] + (k[1] - hip[1]) * 0.82);
    line(c, 0.24, dim(p, CREAM), f[0] - 0.14, f[1] - 0.05, f[0] + 0.26, f[1] - 0.03); line(c, 0.12, dark, bb[0], bb[1], f[0], f[1]);
  };
  leg(r.crank + Math.PI, dim(p, [140, 88, 62]), dim(p, [20, 36, 58]));
  for (const wx of [-1.5, 1.5]) {
    c.lineWidth = 0.13; c.strokeStyle = dark; c.beginPath(); c.arc(wx, 0, 0.94, 0, TAU); c.stroke();
    c.lineWidth = 0.022; c.strokeStyle = css(p.rail, 0.8); c.beginPath(); for (let i = 0; i < 14; i++) { const q = r.roll + (i / 14) * TAU; c.moveTo(wx, 0); c.lineTo(wx + Math.cos(q) * 0.88, Math.sin(q) * 0.88); } c.stroke();
  }
  line(c, 0.13, frame, -1.5, 0, bb[0], bb[1], -0.55, -1.35, -1.5, 0); line(c, 0.15, frame, bb[0], bb[1], 1.02, -1.28, -0.55, -1.32); line(c, 0.12, dark, -0.55, -1.32, -0.66, -1.74); line(c, 0.2, dark, -0.95, -1.78, -0.38, -1.76);
  line(c, 0.13, frame, 1.02, -1.28, 0.96, -1.52); line(c, 0.12, dark, 1.03, -1.25, 1.5, 0); line(c, 0.1, dark, 0.96, -1.5, 0.92, -1.82, 1.2, -1.9);
  disc(c, dark, bb[0], bb[1], 0.24);
  c.save(); c.translate(0, 1); beam(c, p, 1.2, -2.6); c.restore();
  if (p.lamp > 0.3) disc(c, '#ff4d3d', -1, -1.55, 0.11);
  leg(r.crank, skin, dim(p, NAVY));
  const sh = [0.18, -3.42], hand = [1.14, -1.98], e = joint(sh[0], sh[1], hand[0], hand[1], 0.88, 0.86, 1), cuff = [sh[0] + (e[0] - sh[0]) * 0.6, sh[1] + (e[1] - sh[1]) * 0.6];
  fill(c, dim(p, RED), 'M-.9-2Q-.85-3.1-.12-3.68.35-3.720.4-3.3.1-2.500-.28-1.920Z'); fill(c, dim(p, [22, 44, 60]), bag);
  head(c, p, 0.2, -3.6, skin);
  line(c, 0.3, dim(p, RED), sh[0], sh[1], ...cuff); line(c, 0.21, skin, ...cuff, e[0], e[1], hand[0], hand[1]);
  c.restore();
}

function scooter(c: Ctx, p: Palette, r: Ride) {
  const lime = dim(p, [139, 208, 22], 0.25), dark = dim(p, DARK), skin = dim(p, [170, 112, 78]), bob = Math.sin(r.t * 2.2) * 0.02;
  for (const x of [-1.55, 1.62]) wheel(c, p, x, -0.34, 0.34, r.roll, 3);
  fill(c, dark, 'M-1.700-.75Q-1.500-.95-1.200-.62L.95-.62 1.200-.45.95-.38-1.250-.38Z'); line(c, 0.1, lime, -1.15, -0.55, 0.95, -0.55);
  line(c, 0.17, lime, 1.6, -0.75, 1.08, -3.15); line(c, 0.12, dark, 1.6, -0.34, 1.52, -0.95); line(c, 0.13, dark, 1.08, -3.1, 0.82, -3.28);
  fill(c, lime, 'M1.150-.95Q1.700-1.050 2-.55L1.850-.5Q1.600-.85 1.200-.75Z');
  beam(c, p, 1.35, -2.4); if (p.lamp > 0.3) disc(c, '#ff4d3d', -1.7, -0.78, 0.1);
  const hip = [-0.35, -3.35 + bob], leg = (fx: number, a: string, b: string) => { const k = joint(hip[0], hip[1], fx, -0.85, 1.32, 1.32, -1); line(c, 0.33, a, k[0], k[1], fx, -0.85); line(c, 0.48, b, hip[0], hip[1], hip[0] + (k[0] - hip[0]) * 0.9, hip[1] + (k[1] - hip[1]) * 0.9); line(c, 0.25, dim(p, CREAM), fx - 0.1, -0.73, fx + 0.34, -0.71); };
  leg(-0.85, dim(p, [140, 88, 62]), dim(p, [20, 36, 58])); leg(0.2, skin, dim(p, NAVY));
  c.save(); c.translate(0.32, -1.42 + bob);
  fill(c, dim(p, RED), 'M-1.020-1.850Q-1.050-3.050-.62-3.620-.15-3.850.02-3.350-.05-2.500-.3-1.800Z');
  c.save(); c.translate(0.02, 0.06); fill(c, dim(p, [22, 44, 60]), 'M-1.050-2.250Q-1.550-3-.95-3.620-.6-3.700-.55-3.300-.7-2.800-.75-2.200Z'); c.restore();
  head(c, p, -0.32, -3.62, skin); c.restore();
  const sh = [0.02, -4.75 + bob], hand = [0.86, -3.32], e = joint(sh[0], sh[1], hand[0], hand[1], 0.86, 0.9, 1), q = [sh[0] + (e[0] - sh[0]) * 0.65, sh[1] + (e[1] - sh[1]) * 0.65];
  line(c, 0.3, dim(p, RED), sh[0], sh[1], ...q); line(c, 0.21, skin, ...q, e[0], e[1], hand[0], hand[1]);
}

function car(c: Ctx, p: Palette, r: Ride) {
  const paint = dim(p, [212, 45, 37], 0.32), low = dim(p, [158, 28, 26], 0.32), pane = css(mix([176, 216, 222], [92, 104, 122], p.lit)), trim = dim(p, DARK);
  beam(c, p, 6.7, -1.9, 11);
  c.save(); if (Math.abs(r.speed) > 6) c.translate(0, Math.sin(r.roll * 1.3) * 0.02);
  fill(c, paint, 'M-6.600-.75 -6.750-2.150Q-6.700-2.900-5.700-3.050L-4.450-3.150Q-3.050-4.650-1.300-4.700L.55-4.650Q2-4.500 3.350-3.150L5.350-2.850Q6.650-2.600 6.850-1.700L6.850-.75Z');
  fill(c, low, 'M-6.750-1.650 6.850-1.500 6.850-.75-6.600-.75Z'); fill(c, css(p.white, 0.4), 'M-6.500-2.750Q0-2.850 5.900-2.500L6.100-2.400Q0-2.700-6.550-2.600Z');
  fill(c, pane, 'M-3.950-3.150Q-2.700-4.350-1.300-4.400L-1.100-4.400-1.100-3.100ZM-.8-4.400L.5-4.380Q1.700-4.250 2.800-3.100L-.8-3.100Z');
  // Driver, on the right as in Singapore
  disc(c, dim(p, [150, 98, 70]), 0.45, -3.72, 0.33, 0.38); fill(c, dim(p, [30, 30, 36]), 'M.1-3.750Q.05-4.200.5-4.200.8-4.150.78-3.950.45-4.020.3-3.600Z'); fill(c, dim(p, CREAM), 'M-.1-3.100Q0-3.450.45-3.420.85-3.400.95-3.100Z');
  fill(c, css([255, 255, 255], 0.22), 'M1.100-4.300 1.550-4.150.5-3.100-.05-3.100ZM-2-4.250-1.650-4.350-2.700-3.150-3.100-3.150Z');
  line(c, 0.05, trim, -0.95, -4.4, -0.95, -1.2); line(c, 0.05, trim, 2.7, -3.05, 2.75, -1.3); line(c, 0.1, trim, -0.6, -2.55, -0.1, -2.55); line(c, 0.1, trim, -3.3, -2.6, -2.8, -2.6);
  fill(c, paint, 'M2.250-3.200Q2.700-3.600 3-3.200L2.950-3Z'); line(c, 0.16, trim, -6.6, -0.8, 6.8, -0.8);
  fill(c, p.lamp > 0.3 ? '#fff3cf' : dim(p, CREAM), 'M5.700-2.600Q6.500-2.450 6.720-2 L6-2.050Z'); fill(c, '#ff5a48', 'M-6.720-2.600-6-2.750-6.150-2.200-6.740-2.100Z');
  for (const x of [-4.15, 4.25]) disc(c, trim, x, -1.05, 1.2);
  c.restore();
  for (const x of [-4.15, 4.25]) wheel(c, p, x, -0.95, 0.95, r.roll);
}

function bus(c: Ctx, p: Palette, r: Ride) {
  const green = dim(p, [112, 183, 52], 0.32), deep = dim(p, [58, 132, 52], 0.32), pane = glass(p), trim = dim(p, DARK);
  beam(c, p, 11.2, -1.5, 13);
  c.save(); if (Math.abs(r.speed) > 6) c.translate(0, Math.sin(r.roll * 0.9) * 0.03);
  c.fillStyle = green; c.beginPath(); c.roundRect(-11.4, -9.1, 22.8, 8.5, [0.8, 1.3, 0.3, 0.5]); c.fill();
  fill(c, deep, 'M-11.400-1.900 11.400-1.900 11.400-.6-11.400-.6Z'); fill(c, css([255, 255, 255], 0.25), 'M-10.700-8.950 10.500-8.950 10.900-8.650-11.100-8.650Z');
  c.fillStyle = pane; c.beginPath(); c.roundRect(-10.8, -8.2, 21.9, 2.1, [0.4, 0.9, 0.3, 0.3]); c.roundRect(-9.4, -4.75, 20.6, 2.25, [0.3, 0.3, 0.2, 0.2]); c.fill();
  // Passengers
  const shirts: RGB[] = [RED, TEAL, [244, 180, 60], [92, 96, 170], CREAM];
  for (let i = 0; i < 17; i++) if (rnd(i + 3) > 0.36) {
    const x = i < 9 ? -9.4 + i * 2.25 : -8.2 + (i - 9) * 2.2, y = i < 9 ? -6.1 : -2.5;
    fill(c, dim(p, shirts[i % 5]), `M${x - 0.5} ${y}Q${x - 0.45}${y - 0.6} ${x}${y - 0.6} ${x + 0.45}${y - 0.6} ${x + 0.5} ${y}Z`); disc(c, dim(p, [[170, 112, 78], [214, 160, 120], [120, 76, 54]][i % 3] as RGB), x + 0.05, y - 0.88, 0.32, 0.37); disc(c, dim(p, [34, 28, 30]), x - 0.04, y - 1.06, 0.34, 0.27);
  }
  c.strokeStyle = green; c.lineWidth = 0.2; c.beginPath(); for (let i = 1; i < 8; i++) { const x = -10.8 + i * 2.72; c.moveTo(x, -8.2); c.lineTo(x, -6.1); if (i > 1) { c.moveTo(x, -4.75); c.lineTo(x, -2.5); } } c.stroke();
  c.fillStyle = css([255, 255, 255], 0.16); for (const x of [-7.6, -1, 6.4]) { c.beginPath(); c.moveTo(x, -8.2); c.lineTo(x + 1, -8.2); c.lineTo(x - 0.3, -6.1); c.lineTo(x - 1.3, -6.1); c.moveTo(x - 0.6, -4.75); c.lineTo(x + 0.4, -4.75); c.lineTo(x - 0.9, -2.5); c.lineTo(x - 1.9, -2.5); c.fill(); }
  // The side with the doors shows when it goes left, because it keeps left
  if (r.facing < 0) for (const x of [8.4, 0.2]) { c.fillStyle = trim; c.fillRect(x, -4.8, 2, 4.1); c.fillStyle = pane; c.fillRect(x + 0.12, -4.65, 0.8, 3.7); c.fillRect(x + 1.08, -4.65, 0.8, 3.7); }
  c.fillStyle = trim; c.beginPath(); c.roundRect(-3.7, -5.85, 7.4, 0.95, 0.15); c.fill();
  c.save(); c.scale(r.facing, 1); c.fillStyle = '#ffb52e'; c.font = '700 .74px "Bricolage Grotesque Variable", sans-serif'; c.textAlign = 'center'; c.fillText((r.sign ?? 'Marina Bay').toUpperCase(), 0, -5.12); c.restore();
  fill(c, p.lamp > 0.3 ? '#fff3cf' : dim(p, CREAM), 'M10.500-2.200 11.400-2.200 11.400-1.500 10.700-1.500Z'); c.fillStyle = '#ff5a48'; c.fillRect(-11.4, -2.6, 0.35, 0.9);
  line(c, 0.14, trim, 11.2, -5, 11.9, -4.9, 11.9, -4.2); line(c, 0.16, trim, -11.2, -0.65, 11.3, -0.65);
  for (const x of [-6.6, 7]) disc(c, trim, x, -1.15, 1.4);
  c.restore();
  for (const x of [-6.6, 7]) wheel(c, p, x, -1.1, 1.1, r.roll, 6);
}

/** A bumboat, eyes and all. */
export function bumboat(c: Ctx, p: Palette, r: Ride, people = true) {
  const wood = dim(p, [122, 62, 38], 0.5), go = Math.min(1, Math.abs(r.speed) / 200);
  c.save(); c.scale(0.21, 0.21); c.translate(0, -7 + Math.sin(r.t * 1.6) * 0.8); c.rotate(Math.sin(r.t * 1.2) * 0.01 - go * 0.025);
  if (people) {
    const crowd: RGB[] = [RED, TEAL, [244, 180, 60], CREAM, [92, 96, 170]];
    for (let i = 0; i < 5; i++) { const x = -27 + i * 9.8; disc(c, dim(p, [[170, 112, 78], [214, 160, 120], [120, 76, 54]][i % 3] as RGB), x, -12.2, 1.9, 2.2); disc(c, dim(p, [34, 28, 30]), x - 0.5, -13.3, 2, 1.5); disc(c, dim(p, crowd[i]), x, -6.6, 3, 3.9); }
    c.fillStyle = css(mix([190, 226, 226], [255, 216, 140], p.lit), 0.32 + p.lit * 0.2);
  } else c.fillStyle = p.lit > 0.4 ? '#ffd88c' : css([190, 226, 226]);
  c.fillRect(-33, -17, 50, 11);
  fill(c, wood, 'M-44-5Q-46 7-34 8L34 8Q48 4 52-11 30-4 0-4Z'); fill(c, dim(p, [38, 128, 92], 0.5), 'M24 3Q44 0 52-11 38-6 24-5Z');
  c.fillStyle = dim(p, [224, 52, 43], 0.5); c.fillRect(-44, -6, 68, 2.4); disc(c, '#fff', 41, -4, 2.7); disc(c, '#122', 41.8, -4, 1.3);
  fill(c, dim(p, [240, 196, 88], 0.5), 'M-38-17Q-8-25 22-17L22-15.500-38-15.500Z'); line(c, 0.6, css(CREAM, 0.6), -34, -17.6, -8, -20, 18, -17.6);
  c.fillStyle = wood; for (let i = 0; i < 6; i++) c.fillRect(-33 + i * 9.8, -16, 1.3, 11);
  for (let i = 0; i < 4; i++) { disc(c, dim(p, DARK), -28 + i * 16, 1.5, 2.6); disc(c, wood, -28 + i * 16, 1.5, 1.2); }
  line(c, 0.6, wood, -42, -6, -42, -20); fill(c, dim(p, [224, 52, 43], 0.3), `M-42-20Q-47${-20 + Math.sin(r.t * 5)}-52-19.5L-52-16.500-42-16.500Z`); fill(c, dim(p, CREAM, 0.3), 'M-52-16.500-42-16.500-42-13.500-52-13.500Z');
  c.restore();
  // Bow wave and wake
  c.fillStyle = css(p.white, 0.5); for (let i = 0; i < 5; i++) { const s = 1 + go * 1.4; c.fillRect(-8 - i * 1.6 * s + Math.sin(r.t * 2 + i) * 0.4, 0.1 + i * 0.16, (17 - i * 2.6) * (0.6 + go * 0.5), 0.1); }
  if (go > 0.1) { c.fillStyle = css(p.white, 0.75 * go); c.beginPath(); c.moveTo(6, 0.3); c.quadraticCurveTo(9.5, 0.1, 10.8, -0.75 * go); c.quadraticCurveTo(10.3, 0.35, 11.6, 0.35); c.closePath(); c.fill(); }
}

function cablecar(c: Ctx, p: Palette, r: Ride) {
  const red = dim(p, [212, 45, 37], 0.3), trim = dim(p, DARK), sway = Math.sin(r.t * 1.1) * 0.015 - r.speed * 0.00012;
  c.save(); c.rotate(sway * r.facing);
  line(c, 0.22, dim(p, [120, 134, 142]), 0, 0, 0, 1.5, -0.9, 2.1, -0.9, 2.4); line(c, 0.22, dim(p, [120, 134, 142]), 0, 1.5, 0.9, 2.1, 0.9, 2.4);
  for (const x of [-0.7, 0.7]) disc(c, trim, x, 0, 0.26);
  line(c, 0.3, trim, -0.7, 0.1, 0.7, 0.1);
  c.fillStyle = red; c.beginPath(); c.roundRect(-3.2, 2.3, 6.4, 5.4, [1.5, 1.5, 1.2, 1.2]); c.fill();
  c.fillStyle = glass(p); c.beginPath(); c.roundRect(-2.8, 3, 5.6, 2.7, [0.8, 0.8, 0.2, 0.2]); c.fill();
  ([[-1.7, RED, 0], [-0.2, [244, 180, 60], 1], [1.6, TEAL, 2]] as [number, RGB, number][]).forEach(([x, s, i]) => { disc(c, dim(p, s), x, 5.7, 0.62, 0.95); disc(c, dim(p, [[170, 112, 78], [214, 160, 120], [120, 76, 54]][i] as RGB), x, 4.35, 0.4, 0.45); disc(c, dim(p, [34, 28, 30]), x - 0.06, 4.12, 0.42, 0.32); });
  c.fillStyle = red; c.fillRect(-3.2, 5.6, 6.4, 0.5); c.fillRect(-0.98, 2.8, 0.18, 3); c.fillRect(0.8, 2.8, 0.18, 3); c.fillStyle = dim(p, CREAM); c.fillRect(-3.2, 6.3, 6.4, 0.22);
  fill(c, css([255, 255, 255], 0.25), 'M-2.300 3-1.600 3-2.500 5.600-2.800 5.600-2.800 4.500ZM2 3 2.500 3 1.500 5.600 1 5.600Z');
  c.restore();
}

function helicopter(c: Ctx, p: Palette, r: Ride) {
  const red = dim(p, [212, 45, 37], 0.3), low = dim(p, CREAM, 0.3), dark = dim(p, DARK), go = Math.min(1, Math.abs(r.speed) / 400);
  c.save(); c.translate(0, 3.4 + Math.sin(r.t * 1.7) * 0.18); c.rotate(go * 0.09);
  // Tail with its fin and small rotor, then the cabin
  fill(c, red, 'M-1.500-2.100-8.800-1.850-9.700-3.700-10.500-3.700-10.100-1.500-9.700-.6-9.200-.7-9-1.300-1.800.4Z'); line(c, 0.16, low, -7.4, -1.6, -5.9, -1.6);
  c.fillStyle = css(DARK, 0.28); c.beginPath(); c.arc(-9.75, -1.7, 1.15, 0, TAU); c.fill(); line(c, 0.12, dark, -9.75 + Math.cos(r.t * 31) * 1.1, -1.7 + Math.sin(r.t * 31) * 1.1, -9.75 - Math.cos(r.t * 31) * 1.1, -1.7 - Math.sin(r.t * 31) * 1.1);
  fill(c, red, 'M-3-2.200Q-2.200-3.300-.6-3.400L1.200-3.300Q3.800-2.900 4.900-.6 5.200.6 4 1.100L-.8 1.250Q-2.800.9-3.400-.9Z'); fill(c, low, 'M-3.200-.2Q0 .5 5 .05 5 .8 4 1.100L-.8 1.250Q-2.600.9-3.200-.2Z');
  fill(c, dark, 'M-2.400-2.900Q-1.900-4-.6-4L.6-3.900 1-3.300-.6-3.400Z'); line(c, 0.3, dark, -0.4, -3.9, -0.4, -4.7);
  fill(c, glass(p), 'M1.500-2.900Q3.500-2.500 4.600-.4L4.600-.1 1.700-.2Q1.300-1.500 1.500-2.900ZM-1.500-2.700 1-2.900Q.8-1.500 1.200-.2L-1.500-.4Z');
  disc(c, dim(p, [150, 98, 70]), 2.5, -1.35, 0.36, 0.42); disc(c, dark, 2.4, -1.6, 0.4, 0.26); disc(c, dark, 2.35, -1.3, 0.16); fill(c, dim(p, CREAM), 'M1.800-.2Q1.900-.95 2.500-.95 3-.9 3.100-.2Z');
  line(c, 0.16, dark, -1.3, 1.2, -1.7, 2.3); line(c, 0.16, dark, 2.4, 1.1, 2.8, 2.3); line(c, 0.2, dark, -3.2, 2.35, 4, 2.35, 4.7, 1.95);
  const w = 8.6 * (0.55 + 0.45 * Math.abs(Math.cos(r.t * 23))); c.fillStyle = css(DARK, 0.24); c.beginPath(); c.ellipse(-0.4, -4.75, 8.7, 0.26, 0, 0, TAU); c.fill(); line(c, 0.17, dark, -0.4 - w, -4.72, -0.4 + w, -4.78);
  if (p.lamp > 0.3) { if (Math.sin(r.t * 5) > 0.4) disc(c, '#ff4d3d', -10.2, -3.8, 0.24); disc(c, '#fff3cf', 4.4, 0.7, 0.24); }
  c.restore();
}

export const RIDES: Record<string, Kind> = {
  bicycle: { half: 2.5, speed: 560, on: 'road', draw: bicycle },
  scooter: { half: 2.1, speed: 480, on: 'road', draw: scooter },
  car: { half: 6.9, speed: 980, on: 'road', draw: car },
  bus: { half: 11.6, speed: 760, on: 'road', draw: bus },
  boat: { half: 11, speed: 420, on: 'water', draw: bumboat },
  cablecar: { half: 3.4, speed: 340, on: 'air', draw: cablecar },
  helicopter: { half: 9.5, speed: 1150, on: 'air', draw: helicopter },
};

// ------------------------------------------------------------ people along the bay
interface Look { skin: RGB; top: RGB; legs: RGB; hair: RGB; run?: boolean; umbrella?: RGB; dog?: boolean; long?: boolean }
export const WALKERS: (Look & { v: number })[] = [
  { v: 3.9, skin: [176, 118, 84], top: [38, 128, 210], legs: [32, 38, 52], hair: [34, 28, 30], run: true },
  { v: -1.5, skin: [226, 178, 140], top: [250, 244, 230], legs: [232, 120, 96], hair: [40, 30, 30], umbrella: [244, 180, 60], long: true },
  { v: 1.35, skin: [122, 78, 56], top: [244, 160, 60], legs: [52, 66, 92], hair: [28, 24, 26], dog: true },
  { v: -3.5, skin: [224, 172, 132], top: [232, 74, 130], legs: [36, 40, 56], hair: [48, 32, 28], run: true, long: true },
  { v: 1.6, skin: [214, 160, 120], top: [92, 150, 110], legs: [198, 178, 146], hair: [206, 206, 206] },
];
/** Walks or runs v units a second; the legs keep up with the ground. */
export function walker(c: Ctx, p: Palette, a: Look & { v: number }, t: number) {
  const run = a.run ? 1 : 0, reach = run ? 1.0 : 0.62, ph = (Math.abs(a.v) * Math.PI * t) / (2 * reach) / (1 + run * 0.35), bob = Math.abs(Math.sin(ph)) * (run ? 0.2 : 0.07), lean = run * 0.32, hy = -2.55 - bob, sy = -4.25 - bob;
  const skin = dim(p, a.skin), legs = dim(p, a.legs), top = dim(p, a.top), back = css(mix(mix(a.legs, DARK, 0.3), p.deep, p.lit * 0.38));
  c.lineCap = c.lineJoin = 'round'; disc(c, 'rgb(0 0 0 / .15)', 0, 0.02, 1.1, 0.12);
  if (a.umbrella) { line(c, 0.08, dim(p, DARK), 0.6, -3.4, 0.35, -6.5); }
  const leg = (f: number, s: string) => { const x = Math.sin(f) * reach, y = -0.14 - Math.max(0, Math.cos(f)) * (run ? 0.85 : 0.28), k = joint(0, hy, x, y, 1.3, 1.34, -1); line(c, 0.38, s, 0, hy, k[0], k[1], x, y); line(c, 0.23, dim(p, CREAM), x - 0.06, y + 0.04, x + 0.28, y + 0.05); };
  const arm = (f: number, s: string) => { const x = lean + Math.sin(f) * 0.7, y = sy + (run ? 0.95 : 1.4), e = joint(lean, sy + 0.15, x + run * 0.45, y, 0.78, 0.78, 1); line(c, 0.2, s, lean, sy + 0.15, e[0], e[1], x + run * 0.45, y); };
  arm(ph, skin); leg(ph + Math.PI, back); leg(ph, legs);
  if (a.long && !run) fill(c, legs, `M-.42${hy - 0.35}Q-.9${hy + 0.9}-.72${hy + 1.35}L.72${hy + 1.35}Q.8${hy + 0.8}.4${hy - 0.35}Z`);
  fill(c, top, `M-.4${hy + 0.05}Q${lean - 0.55}${sy + 0.7} ${lean - 0.42}${sy - 0.05}Q${lean}${sy - 0.35} ${lean + 0.4}${sy - 0.02}Q${lean + 0.4}${sy + 0.9}.4${hy + 0.05}Z`);
  const hx = lean * 1.35 + 0.08;
  line(c, 0.24, skin, lean, sy - 0.1, hx, sy - 0.5); if (a.long) { const s = run ? Math.sin(ph * 2) * 0.12 : 0; fill(c, dim(p, a.hair), run ? `M${hx - 0.3}${sy - 0.95}Q${hx - 1.1}${sy - 0.9 + s} ${hx - 1.15}${sy - 0.3 + s}Q${hx - 0.8}${sy - 0.6} ${hx - 0.2}${sy - 0.6}Z` : `M${hx - 0.42}${sy - 0.9}L${hx - 0.5}${sy + 0.25} ${hx - 0.05}${sy + 0.1} ${hx + 0.1}${sy - 0.8}Z`); }
  disc(c, skin, hx + 0.05, sy - 0.78, 0.35, 0.41); fill(c, dim(p, a.hair), `M${hx - 0.36}${sy - 0.62}Q${hx - 0.5}${sy - 1.32} ${hx + 0.08}${sy - 1.3}Q${hx + 0.48}${sy - 1.25} ${hx + 0.4}${sy - 0.92}Q${hx}${sy - 1.05}${hx < 0.1 ? ' ' : ' '}${hx - 0.1}${sy - 0.6}Z`);
  if (a.umbrella) {
    line(c, 0.2, skin, lean, sy + 0.15, 0.45, -3.3, 0.58, -3.6);
    const u = dim(p, a.umbrella, 0.3); fill(c, u, 'M-1.750-6Q-1.500-7.200.35-7.250 2.200-7.200 2.450-6 1.900-6.300 1.400-6 .85-6.300.35-6-.2-6.300-.7-6-1.250-6.300-1.750-6Z'); line(c, 0.05, css(CREAM, 0.5), 0.35, -7.25, -0.7, -6); line(c, 0.05, css(CREAM, 0.5), 0.35, -7.25, 1.4, -6); line(c, 0.1, dim(p, DARK), 0.35, -7.25, 0.33, -7.5);
  } else arm(ph + Math.PI, skin);
  if (a.dog) {
    const d = ph * 1.7, coat = dim(p, [206, 146, 84]), x = 3.1; line(c, 0.05, dim(p, RED), lean + Math.sin(ph + Math.PI) * 0.7, sy + 1.4, x + 0.6, -1.25);
    for (const [o, k] of [[-0.55, 0], [0.5, 2], [-0.4, 3.1], [0.62, 5]]) line(c, 0.17, coat, x + o, -0.75, x + o + Math.sin(d + k) * 0.28, -0.07);
    line(c, 0.55, coat, x - 0.5, -0.95, x + 0.5, -1); line(c, 0.16, coat, x - 0.75, -1.05, x - 1.1, -1.5 + Math.sin(t * 11) * 0.12); disc(c, coat, x + 0.95, -1.4, 0.32, 0.28); line(c, 0.2, coat, x + 1.05, -1.32, x + 1.38, -1.28); disc(c, dim(p, DARK), x + 1.45, -1.33, 0.07); line(c, 0.2, dim(p, [150, 98, 54]), x + 0.78, -1.52, x + 0.7, -1.2);
  }
}

/** The otters of Marina Bay, swimming in a line. */
export function otters(c: Ctx, p: Palette, t: number) {
  for (let i = 0; i < 4; i++) {
    const s = i === 3 ? 0.65 : 1, fur = dim(p, i % 2 ? [104, 74, 56] : [122, 88, 66], 0.5), dive = Math.sin(t * 0.9 + i * 1.3);
    c.save(); c.translate(-i * 3.1, Math.sin(t * 2.4 + i) * 0.06); c.scale(s, s);
    c.fillStyle = css(p.white, 0.45); c.beginPath(); c.moveTo(0.9, 0.02); c.lineTo(-3, 0.34); c.lineTo(-2.6, 0.08); c.fill();
    c.save(); c.beginPath(); c.rect(-5, -3, 9, 3); c.clip();
    disc(c, fur, -0.75, 0.12 + dive * 0.08, 0.85, 0.36); line(c, 0.16, fur, -1.7, -0.02, -2.4, 0.02 - Math.max(0, dive) * 0.25); disc(c, fur, 0.42, -0.24, 0.4, 0.34); disc(c, dim(p, [206, 176, 148], 0.5), 0.68, -0.14, 0.24, 0.18); disc(c, dim(p, DARK), 0.88, -0.24, 0.07); disc(c, dim(p, DARK), 0.52, -0.36, 0.05); disc(c, fur, 0.2, -0.54, 0.1);
    c.restore(); c.restore();
  }
}

/** A royal palm, h units tall. */
export function palm(c: Ctx, p: Palette, h: number, t: number, seed: number) {
  const bend = (rnd(seed) - 0.5) * 1.6, trunk = dim(p, [176, 160, 136], 0.6);
  c.lineCap = 'round'; c.fillStyle = trunk; c.beginPath(); c.moveTo(-0.34, 0); c.quadraticCurveTo(-0.3, -h * 0.5, bend - 0.16, -h); c.lineTo(bend + 0.16, -h); c.quadraticCurveTo(0.4, -h * 0.5, 0.36, 0); c.fill();
  c.strokeStyle = css(p.near, 0.25); c.lineWidth = 0.06; c.beginPath(); for (let i = 1; i < h * 1.1; i++) { const x = bend * (i / h / 1.1) ** 2; c.moveTo(x - 0.24, (-i / 1.1)); c.lineTo(x + 0.26, -i / 1.1); } c.stroke();
  line(c, 0.42, css(p.tree2), bend, -h + 0.1, bend, -h - 0.9);
  for (let i = 0; i < 11; i++) {
    const a = -Math.PI * (0.02 + (0.96 * i) / 10) + Math.sin(t * 0.9 + i * 1.7 + seed) * 0.035, L = 3.6 + rnd(i + seed) * 0.9, x = bend, y = -h - 0.8, mx = x + Math.cos(a) * L * 0.62, my = y + Math.sin(a) * L * 0.8, ex = x + Math.cos(a) * L * 1.12, ey = y + Math.sin(a) * L * 0.55 + 1.5;
    c.fillStyle = css(mix(p.tree2, i % 2 ? p.verge : p.tree, i % 2 ? 0.5 : 0.75)); c.beginPath(); c.moveTo(x, y);
    // Leaflets hang from the rib
    const n = 9, at = (k: number): [number, number] => [(1 - k) ** 2 * x + 2 * k * (1 - k) * mx + k * k * ex, (1 - k) ** 2 * y + 2 * k * (1 - k) * my + k * k * ey];
    c.quadraticCurveTo(mx, my - 0.12, ex, ey); for (let k = n; k > 0; k--) { const [px, py] = at((k - 0.35) / n), [qx, qy] = at((k - 1) / n), d = 0.75 * Math.sin((Math.PI * (k + 1)) / (n + 2)) + 0.12; c.lineTo(px - Math.cos(a) * 0.1, py + d); c.lineTo(qx, qy + 0.1); } c.fill();
  }
}

/** A big banana-like leaf from the root at 0, 0, pointing up and leaning by `a`. */
export function leaf(c: Ctx, body: string, rib: string, L: number, a: number) {
  c.save(); c.rotate(a); const W = L * 0.17;
  c.fillStyle = body; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -L * 0.18); c.bezierCurveTo(-W * 1.5, -L * 0.35, -W * 1.2, -L * 0.8, W * 0.5, -L); c.bezierCurveTo(W * 1.6, -L * 0.72, W * 1.3, -L * 0.32, 0, -L * 0.18); c.fill();
  c.strokeStyle = rib; c.lineCap = 'round'; c.lineWidth = L * 0.014; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-W * 0.12, -L * 0.6, W * 0.5, -L);
  c.stroke(); c.lineWidth = L * 0.005; c.beginPath(); for (let i = 2; i < 9; i++) { const y = -L * (0.12 + i * 0.09); for (const s of [-1, 1]) { c.moveTo(0, y); c.quadraticCurveTo(s * W * 0.5, y - L * 0.02, s * W * (s < 0 ? 0.85 : 0.98) * Math.sin(Math.PI * (0.2 + i * 0.075)), y - L * 0.09); } } c.stroke();
  c.restore();
}
