import * as THREE from 'three';
import { DARK, DO, PAINT, box, detail, limb, look, pebble, solid, type Look } from './shapes';
import { heavyWheels, hull, type Panel } from './heavy';

/**
 * City buses as they look in Singapore, after photos of the MAN A95 and A22 and the Enviro500 (see docs/city/traffic.md):
 * 12 m long, bright green, dark glass from end to end, two axles close together under the back of a double decker.
 * Windows, doors, lamps and lettering are painted on a skin, on the upper half of the sheet that the cars use.
 */
export type Decks = 1 | 2;
const F = 5.95, B = -5.95, W = 1.25, R = 0.48;
/** Pixels in a metre, and the width of the whole sheet. */
const PX = 128, SIZE = 2048;
/** Height in pixels of the part of the sheet that the buses have, at its top. */
export const BUS_SHEET = SIZE;
/** Rows of the sheet: where each side begins, and how many metres high it is. */
const TALL: Record<Decks, number> = { 1: 3.12, 2: 4.4 };
const ROW = (decks: Decks, right: boolean) => (decks > 1 ? (right ? 4.4 : 0) : 8.8 + (right ? 3.12 : 0)) * PX;
/** The front lies beside the left side, the back beside the right one. */
const END = 12.2 * PX, HALF = 1.3;
const LONG = 6.1;
export const AXLES: Record<Decks, number[]> = { 1: [3.3, -2.75], 2: [3.3, -2.35, -3.72] };
const DOORS = [[5.42, 4.22], [0.95, -0.35]];
/** Heights of the doors, the windows and the display over the windscreen. */
const Y = {
  1: { door: 2.42, hole: 2.3, sill: 1.16, head: 2.52, sign: [2.5, 2.8], side: [2.2, 2.44], top: 3.05 },
  2: { door: 2.24, hole: 2.12, sill: 1.2, head: 2.16, sign: [2.4, 2.72], side: [1.88, 2.12], top: 4.38 },
} as const;
/** The middle and the size of the displays, for the bus one rides, which shows its own service. */
export const DISPLAY = (decks: Decks) => { const y = Y[decks]; return { face: (y.sign[0] + y.sign[1]) / 2, tall: y.sign[1] - y.sign[0], side: (y.side[0] + y.side[1]) / 2, rear: decks > 1 ? 2.52 : 2.68, door: y.hole - 0.36 }; };
/** Services on the displays of buses in traffic: strips at the foot of the sheet, picked by the shade of the paint. */
const STRIPS = 8, STRIP = [250, 52], FOOT = 1928;
const SERVICES = [['14', 'BEDOK INT', '> CLEMENTI INT'], ['65', 'BEDOK RESERVOIR', '> HARBOURFRONT INT'], ['190', 'CHOA CHU KANG', 'VIA HILL STREET'], ['143', 'TOA PAYOH INT', '> JURONG EAST INT'], ['174', 'BOON LAY INT', '> NEW BRIDGE RD'], ['36', 'TOMLINSON RD', '> CHANGI AIRPORT'], ['858', 'WOODLANDS INT', '> CHANGI AIRPORT'], ['2', 'CHANGI VILLAGE', '> NEW BRIDGE RD'],
  ['48', 'BUONA VISTA TER', '> BEDOK NTH DEPOT'], ['105', 'JURONG EAST INT', '> SERANGOON INT'], ['99', 'CLEMENTI INT', '> JOO KOON INT'], ['80', 'SENGKANG INT', '> HARBOURFRONT INT'], ['12', 'PASIR RIS INT', '> KAMPONG BAHRU'], ['169', 'ANG MO KIO INT', '> WOODLANDS INT'], ['61', 'EUNOS INT', '> BT BATOK INT'], ['0', 'OFF SERVICE', '']];

/** A place on the sheet, from pixels. The buses lie above the cars, at heights from 1 to 2. */
const spot = (x: number, y: number) => [x / SIZE, 2 - y / SIZE];
/** Where a point of the body shows on the sheet. */
function wear(decks: Decks, side: Panel['side'], x: number, y: number, f: number) {
  const at = side === 'left' ? LONG - f : side === 'right' ? f + LONG : END / PX + HALF + (side === 'front' ? -x : x);
  return spot(at * PX, ROW(decks, side === 'right' || side === 'back') + (TALL[decks] - y) * PX);
}

/** The flat middle of the roof, painted beside the ends: metres from its middle to its edge, and forward to its front and back. Both halves show the same picture. */
const ROOF = { x: 0.64, front: 5.1, back: -5.55, left: 1900, wide: 144, metre: 88 };
const roofRow = (decks: Decks) => (decks > 1 ? 4 : 962);
function roofSkin(decks: Decks) {
  const up = Y[decks].top + 0.031, { x, front, back, left, wide, metre } = ROOF, at = (e: number, f: number) => spot(left + e * wide, roofRow(decks) + (front - f) * metre);
  return patchOf([[[0, up, back], [x, up, back], [x, up, front], [0, up, front]], [[-x, up, back], [0, up, back], [0, up, front], [-x, up, front]]], [[at(0, back), at(1, back), at(1, front), at(0, front)], [at(1, back), at(0, back), at(0, front), at(1, front)]], DO.paint);
}
/** Lean of the front and of the sides at a height. */
const LEAN = (two: boolean): [number, number][] => (two ? [[0.3, 0.05], [0.7, 0], [1.05, 0.015], [2.75, 0.05], [4.05, 0.17], [4.28, 0.26], [4.38, 0.42]] : [[0.3, 0.05], [0.7, 0], [1.1, 0.02], [2.8, 0.13], [2.95, 0.2], [3.05, 0.34]]), BOW = 0.13;
const lean = (two: boolean, y: number) => { const l = LEAN(two); let i = 1; while (i < l.length - 1 && l[i][0] < y) i++; const [a, u] = l[i - 1], [b, v] = l[i]; return u + ((v - u) * (y - a)) / (b - a); };

/** A flat piece just proud of the body that shows part of the sheet. Corners from the bottom left as seen from outside. */
function patchOf(corners: number[][][], uv: number[][][], does: number) {
  const pos: number[] = [], skin: number[] = [], kind: Look[] = [];
  corners.forEach((c, k) => { for (const [i, j, l] of [[0, 1, 2], [0, 2, 3]]) { for (const q of [i, j, l]) { pos.push(c[q][0], c[q][1], -c[q][2]); skin.push(...uv[k][q]); } kind.push(['#ffffff', does]); } });
  const g = solid(pos, kind);
  g.setAttribute('aSkin', new THREE.BufferAttribute(new Float32Array(skin), 2));
  return g;
}
/** The displays: each vehicle moves these to its own strip, see materials.ts. */
function displays(decks: Decks) {
  const y = Y[decks], two = decks > 1, n = detail.fine ? 8 : 2, [w, h] = STRIP, strip = (a: number, b: number) => [[a, h], [b, h], [b, 0], [a, 0]].map(([u, v]) => { const [p, q] = spot(u * w, FOOT + v); return [p, q + 2]; });
  const front = (x: number, up: number) => [x, up, F - lean(two, up) + BOW * (1 - (x / W) ** 2) + 0.012], half = 0.82, at = (i: number) => half - (2 * half * i) / n;
  const corners = Array.from({ length: n }, (_, i) => [front(at(i), y.sign[0]), front(at(i + 1), y.sign[0]), front(at(i + 1), y.sign[1]), front(at(i), y.sign[1])]), uv = corners.map((_, i) => strip(i / n, (i + 1) / n));
  const s = -W - 0.012 + (two ? 0 : 0.01), { rear } = DISPLAY(decks), [a, b] = y.side;
  corners.push([[s, a, 3.95], [s, a, 2.95], [s, b, 2.95], [s, b, 3.95]], [[-0.3, rear - 0.13, B - 0.012], [0.3, rear - 0.13, B - 0.012], [0.3, rear + 0.13, B - 0.012 + 0.01], [-0.3, rear + 0.13, B - 0.012 + 0.01]]);
  uv.push(strip(0, 1), strip(0.67, 1));
  return patchOf(corners, uv, DO.sign);
}

const SEATS: Look[] = [['#2f5f86'], ['#2f5f86'], ['#8a2f35']], HAIR: Look = ['#17130f'], FACE: Look = ['#a9795a'], SHIRTS: Look[] = [['#8d99a6'], ['#c9c4b8'], ['#5b7a94'], ['#a8574c']];
/** What shows through the glass: rows of seats, some people, handrails and a driver, before a dark middle. */
function inside(decks: Decks, bare: boolean) {
  const out: THREE.BufferGeometry[] = [], deck = (floor: number, tall: number, from: number, to: number, key: number) => {
    out.push(box(1.3, tall, from - to + 0.3, 0, floor + tall / 2, (from + to) / 2 - 0.3, ['#3a4044']), box(W * 1.92, 0.04, from - to + 0.8, 0, floor + 0.02, (from + to) / 2, ['#4a4f52']), box(W * 1.86, 0.04, from - to + 0.8, 0, floor + tall - 0.02, (from + to) / 2, ['#d5d8d4']));
    for (let f = from, i = 0; f > to; f -= 0.82, i++) for (const s of [1, -1]) {
      const seat = SEATS[(i + key) % 3], x = s * 0.93;
      out.push(box(0.46, 0.72, 0.09, x, floor + 0.82, f - 0.22, seat), box(0.46, 0.1, 0.42, x, floor + 0.46, f, seat));
      if ((i * 7 + key * 5 + (s > 0 ? 3 : 0)) % 5 < 2) out.push(pebble(0.4, 0.56, 0.24, x, floor + 0.8, f, SHIRTS[(i + key + (s > 0 ? 1 : 0)) % 4]), pebble(0.17, 0.23, 0.2, x, floor + 1.18, f + 0.01, FACE), pebble(0.19, 0.17, 0.21, x, floor + 1.25, f - 0.015, HAIR));
      if (i % 2) out.push(limb([s * 0.7, floor + 0.5, f + 0.3], [s * 0.7, floor + tall, f + 0.3], 0.016, ['#d8a900']));
    }
  };
  if (!bare) {
    deck(0.62, decks > 1 ? 1.62 : 1.98, 3.4, -5, 0);
    // The driver sits on the right, behind a wide dashboard
    out.push(box(2.1, 0.45, 0.5, 0, 1.0, F - 0.42, ['#3b4043']), look(new THREE.TorusGeometry(0.22, 0.018, 5, 16).rotateX(-0.9).translate(0.55, 1.36, -(F - 0.68)), DARK), box(0.5, 0.8, 0.12, 0.55, 1.42, 4.55, ['#23272a']), pebble(0.46, 0.62, 0.26, 0.55, 1.42, 4.75, ['#7f98ad']), pebble(0.18, 0.24, 0.21, 0.55, 1.86, 4.77, FACE), pebble(0.2, 0.17, 0.22, 0.55, 1.94, 4.75, HAIR), box(W * 1.9, decks > 1 ? 1.6 : 1.95, 0.05, 0, decks > 1 ? 1.45 : 1.62, 3.72, ['#2b3033']), box(0.9, 1.5, 0.05, 0.7, 1.4, 4.25, ['#33383b']));
  }
  if (decks > 1) { deck(2.44, 1.7, 4.6, -5, 1); out.push(box(2.2, 0.3, 0.4, 0, 2.6, 5.45, ['#3b4043'])); }
  return out;
}

/** City buses of 12 m, with one deck or two. Doors are on the left, the side of the kerb. `bare` is for the bus one rides: without wheels, displays and plates, and with holes for doors that open. */
export function cityBus(decks: Decks, bare = false) {
  const fine = detail.fine, two = decks > 1, v = Y[decks], top = v.top, skin: number[] = [], cut = (a: number, b: number) => [a - 0.07, b + 0.07];
  const y = (two ? [0.3, 0.42, 0.75, 1.1, v.hole, 2.75, 3.5, 4.0, 4.2, 4.3, 4.35, top] : [0.3, 0.42, 0.75, 1.1, v.hole, 2.75, 2.88, 2.98, top]).filter((q) => fine || ![0.75, 1.1, 3.5, 4.3].includes(q));
  const body = hull({
    F, B, W, rf: 0.24, rb: 0.14, y, along: DOORS.flatMap(([a, b]) => cut(a, b)), bow: BOW, lean: LEAN(two), across: fine ? [-0.8, -0.4, 0.4, 0.8] : [],
    inward: [[0, 0], [top - 0.7, 0.012], [top - 0.38, 0.03], [top - 0.18, 0.06], [top - 0.08, 0.12], [top - 0.03, 0.18], [top, 0.3]],
    skin: ({ side, f, y: up }) => (bare && side === 'left' && up > 0.42 && up < v.hole && DOORS.some((d) => { const [a, b] = cut(d[0], d[1]); return f < a && f > b; }) ? null : PAINT),
    wear: (side, x, up, f) => skin.push(...wear(decks, side, x, up, f)),
  });
  body.setAttribute('aSkin', new THREE.BufferAttribute(Float32Array.from({ length: body.getAttribute('position').count * 2 }, (_, i) => skin[i] ?? -1), 2));
  const parts: THREE.BufferGeometry[] = [];
  // What is behind the glass is drawn first
  // and stays coarse, since the tinted glass hides the difference
  if (fine) { detail.fine = false; parts.push(...inside(decks, bare)); detail.fine = true; }
  parts.push(body);
  if (!bare) parts.push(...busWheels(decks), displays(decks));
  parts.push(roofSkin(decks));
  if (fine) {
    // Escape hatches that double as vents, the aerial, and on a single decker the fans of the air conditioning
    const up = top + 0.03;
    for (const f of two ? [2.75, -2.6] : [-1.35, -5.1]) parts.push(box(0.78, 0.05, 0.78, 0, up + 0.025, f, ['#8f9593']), pebble(0.68, 0.12, 0.68, 0, up + 0.06, f, ['#c9cecb']), box(0.16, 0.03, 0.05, 0, up + 0.125, f - 0.2, DARK));
    parts.push(limb([0.35, up, 4.35], [0.35, up + 0.24, 4.2], 0.012, DARK), box(0.09, 0.04, 0.14, 0.35, up + 0.02, 4.35, DARK), pebble(0.2, 0.07, 0.2, -0.3, up + 0.02, 4.2, ['#e6e8e4']));
    if (!two) {
      for (const f of [3.05, 2.15, 1.25, 0.35]) parts.push(look(new THREE.CylinderGeometry(0.33, 0.33, 0.03, 18).translate(0, 3.285, -f), ['#1c1f20']), look(new THREE.TorusGeometry(0.33, 0.022, 4, 18).rotateX(Math.PI / 2).translate(0, 3.3, -f), ['#7c8280']), box(0.62, 0.012, 0.03, 0, 3.306, f, ['#6b716f']), box(0.03, 0.012, 0.62, 0, 3.306, f, ['#6b716f']));
      for (const f of [-3.3, -4.1]) parts.push(box(1.1, 0.02, 0.05, 0, 3.21, f, ['#33393a']));
    }
  }
  // Big mirrors on arms that reach forward from the corners, with the yellow warning about blind spots
  const m = two ? 2.02 : 2.12;
  for (const s of [1, -1]) {
    if (!fine) { parts.push(box(0.17, 0.5, 0.12, s * 1.4, m, F + 0.24, DARK)); continue; }
    parts.push(pebble(0.2, 0.52, 0.14, s * 1.4, m, F + 0.26, DARK), box(0.15, 0.4, 0.01, s * 1.4, m, F + 0.185, ['#aab6c0', DO.glass]), box(0.1, 0.09, 0.012, s * 1.4, m - 0.14, F + 0.335, ['#e9c21f']));
    parts.push(limb([s * 1.4, m + 0.22, F + 0.26], [s * 1.34, m + 0.36, F + 0.2], 0.035, DARK), limb([s * 1.34, m + 0.36, F + 0.2], [s * 1.12, m + 0.4, F - 0.1], 0.04, DARK));
    // Rails that push branches aside
    if (two) parts.push(limb([s * 1.17, 2.95, F + 0.0], [s * 1.13, 3.95, F - 0.08], 0.018, ['#d9dcda']), limb([s * 1.13, 3.95, F - 0.08], [s * 1.04, 4.36, F - 0.34], 0.018, ['#d9dcda']), limb([s * 1.04, 4.36, F - 0.34], [s * 1.04, 4.36, F - 0.75], 0.018, ['#d9dcda']));
  }
  // Air conditioning and batteries on the roof, painted like the rest
  if (!two) for (const [w, h, l, f] of [[1.95, 0.4, 4.2, 1.7], [1.7, 0.26, 1.7, -3.7]]) parts.push((fine ? pebble : box)(w, h, l, 0, 3.08, f, PAINT));
  if (fine) parts.push(limb([-0.8, 1.0, F + 0.07], [-0.05, 1.14, F + 0.15], 0.013, DARK), limb([-0.05, 1.0, F + 0.14], [0.75, 1.14, F + 0.09], 0.013, DARK), box(1.9, 0.2, 0.3, 0, 0.32, F - 0.22, DARK));
  parts.push(box(W * 1.8, 0.1, 10.6, 0, 0.36, 0, DARK));
  return parts;
}
/** The face of the tyres lies just inside the skin, in the round holes of the wheel arches. */
export const TRACK = W - 0.015;
export const busWheels = (decks: Decks) => heavyWheels(TRACK, R, 0.3, AXLES[decks], 1.36, false, STEEL);
/** Dulled by brake dust. */
export const STEEL: Look = ['#8d8a84'];

type Pen = CanvasRenderingContext2D;
type Way = (x: Pen) => void;
/** Draws the skins of both buses. `A` is the picture and `D` says what it does, see `skins` in car.ts. */
export function busSkins(A: Pen, D: Pen) {
  const grey = (v: number) => Math.round(v * 255), code = (paint: number, smooth: number, lamp = 0) => `rgb(${grey(paint)},${grey(smooth)},${grey(lamp)})`;
  const fill = (way: Way, colour: string, k: string) => { for (const [x, c] of [[A, colour], [D, k]] as const) { x.beginPath(); way(x); x.fillStyle = c; x.fill(); } };
  const line = (way: Way, w: number, colour: string, k: string) => { for (const [x, c] of [[A, colour], [D, k]] as const) { x.beginPath(); way(x); x.strokeStyle = c; x.lineWidth = w; x.stroke(); } };
  const clear = (way: Way, x: Pen) => { x.save(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); way(x); x.fill(); x.restore(); };
  const BLACK = '#0a0c0d', SMOOTH = code(0, 0.95), MATT = code(0, 0.3), WHITE = '#dfe3e2', SILVER = '#a9aeb0', font = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  A.fillStyle = '#000'; A.fillRect(0, 0, SIZE, SIZE); D.fillStyle = 'rgb(255,255,0)'; D.fillRect(0, 0, SIZE, SIZE);
  const text = (s: string, x: number, y: number, size: number, colour: string, k: string, weight = 700, align: CanvasTextAlign = 'center', most?: number) => { for (const [p, c] of [[A, colour], [D, k]] as const) { p.font = `${weight} ${size}px ${font}`; p.textAlign = align; p.textBaseline = 'middle'; p.fillStyle = c; p.fillText(s, x, y, most); } };
  /** The mark on every public bus: SG, a red heart, BUS. `h` is the height of the letters. */
  const mark = (x: number, y: number, h: number) => {
    const size = h * 1.36;
    text('SG', x - h * 0.42, y, size, '#0b0d0c', MATT, 700, 'right', h * 1.25); text('BUS', x + h * 0.42, y, size, '#0b0d0c', MATT, 700, 'left', h * 1.8);
    const r = h * 0.44;
    fill((p) => { p.moveTo(x, y + r * 1.35); p.bezierCurveTo(x - r * 0.5, y + r * 0.6, x - r * 1.15, y + r * 0.1, x - r * 0.95, y - r * 0.65); p.bezierCurveTo(x - r * 0.75, y - r * 1.3, x - r * 0.1, y - r * 1.15, x, y - r * 0.5); p.bezierCurveTo(x + r * 0.1, y - r * 1.15, x + r * 0.75, y - r * 1.3, x + r * 0.95, y - r * 0.65); p.bezierCurveTo(x + r * 1.15, y + r * 0.1, x + r * 0.5, y + r * 0.6, x, y + r * 1.35); }, '#e0201f', code(0, 0.9));
  };
  for (const decks of [2, 1] as const) {
    const two = decks > 1, v = Y[decks], tall = TALL[decks];
    for (const right of [false, true]) {
      const row = ROW(decks, right), X = (f: number) => (right ? f + LONG : LONG - f) * PX, H = (y: number) => row + (tall - y) * PX;
      for (const p of [A, D]) { p.save(); p.beginPath(); p.rect(0, row, END, tall * PX); p.clip(); }
      const rect = (f0: number, y0: number, f1: number, y1: number, r = 0.03): Way => (p) => p.roundRect(Math.min(X(f0), X(f1)), H(Math.max(y0, y1)), Math.abs(X(f0) - X(f1)), Math.abs(y1 - y0) * PX, r * PX);
      const poly = (q: number[][]): Way => (p) => { q.forEach(([f, y], i) => (i ? p.lineTo(X(f), H(y)) : p.moveTo(X(f), H(y)))); p.closePath(); };
      const seam = (f0: number, y0: number, f1: number, y1: number) => line((p) => { p.moveTo(X(f0), H(y0)); p.lineTo(X(f1), H(y1)); }, 2, '#000', code(0.55, 0.9));
      const pane = (f0: number, y0: number, f1: number, y1: number, r = 0.05) => { fill(rect(f0, y0, f1, y1, r), '#10161a', code(0, 1)); clear(rect(f0, y0, f1, y1, r), D); };
      /** A band of dark glass, with its thin posts. */
      const band = (from: number, to: number, y0: number, y1: number, posts: number[]) => {
        fill(rect(from, y0 - 0.03, to, y1 + 0.03, 0.09), BLACK, SMOOTH);
        const at = [from - 0.05, ...posts, to + 0.05];
        for (let i = 1; i < at.length; i++) pane(at[i - 1] - 0.025, y0 + 0.02, at[i] + 0.025, y1 - 0.02);
        // Vents along the top of some panes
        for (let i = 2; i < at.length; i += 2) line((p) => { p.moveTo(X(at[i - 1] - 0.04), H(y1 - 0.27)); p.lineTo(X(at[i] + 0.04), H(y1 - 0.27)); }, 3, BLACK, SMOOTH);
      };
      // Panels, flaps and the dark edge at the bottom
      fill(rect(7, 0, -7, 0.35, 0), '#141617', MATT);
      for (const f of [2.45, 1.25, -0.7, -1.62, -4.45]) seam(f, 0.35, f, v.sill - 0.1);
      seam(5.8, 0.5, -5.9, 0.5);
      if (two) for (const f of [2.4, -0.7, -3.4]) seam(f, 2.26, f, 2.78);
      for (const f of [1.9, -1.2, -4.75]) fill(rect(f + 0.06, 0.95, f - 0.06, 0.985, 0.01), '#d07a24', code(0, 1));
      // Long bands of glass from end to end
      if (two) band(4.05, -5.72, 2.92, 3.88, [2.75, 1.4, 0.05, -1.3, -2.65, -4.0]);
      if (right) band(4.05, two ? -4.7 : -5.05, v.sill, v.head, [2.6, 1.15, -0.3, -1.75, -3.2]);
      else { band(4.1, 1.05, v.sill, v.head, [2.6]); band(-0.45, two ? -4.7 : -5.05, v.sill, v.head, [-1.8, -3.2]); }
      // The dark front, cut off by a silver strip that leans forward
      const high = two ? 3.93 : v.head + 0.04, low = right ? v.sill - 0.06 : v.door;
      fill(poly([[6.1, low], [4.22, low], [4.22, high], [6.1, high]]), BLACK, SMOOTH);
      if (two) pane(5.62, 3.0, 4.36, 3.8);
      if (right) pane(5.55, v.sill + 0.06, 4.4, v.head - 0.05);
      fill(poly([[4.42, low], [4.2, low], [3.98, high], [4.2, high]]), SILVER, code(0, 0.95));
      line((p) => { if (right) { p.moveTo(X(6), H(v.sill - 0.13)); p.lineTo(X(4.6), H(v.sill - 0.1)); } p.moveTo(X(4.2), H(v.sill - 0.07)); p.lineTo(X(two ? -4.7 : -5.05), H(v.sill - 0.07)); if (two) { p.moveTo(X(4.0), H(2.86)); p.lineTo(X(-5.75), H(2.86)); } }, 5, WHITE, code(0, 0.95));
      // Doors: two leaves of glass each, with yellow rails behind them
      if (!right) {
        seam(4.12, v.sill - 0.07, 4.12, 0.35);
        for (const [a, b] of DOORS) {
          fill(rect(a, 0.34, b, v.door, 0.04), BLACK, SMOOTH);
          const mid = (a + b) / 2;
          for (const [p, q] of [[a - 0.09, mid + 0.03], [mid - 0.03, b + 0.09]]) { pane(p, 0.5, q, v.door - 0.12, 0.06); line((x) => { x.moveTo(X((p + q) / 2 + 0.12), H(0.85)); x.lineTo(X((p + q) / 2 + 0.12), H(1.75)); }, 5, '#d8a900', code(0, 0.8)); }
        }
        if (two) { text('ENTRANCE', X(4.85), H(v.door + 0.08), 11, '#c9201c', MATT); text('EXIT', X(0.3), H(v.door + 0.08), 11, '#c9201c', MATT); } else text('EXIT', X(0.3), H(v.head + 0.12), 11, '#c9201c', MATT);
      } else { seam(4.1, v.sill - 0.1, 4.1, 0.35); fill(rect(2.2, 0.72, 1.95, 0.8, 0.01), BLACK, MATT); }
      // Engine: grilles at the corner and low behind the wheels
      for (const [y0, y1] of two ? [[0.62, 1.35], [1.5, 2.3]] : [[0.62, 1.5], [1.75, 2.4]]) { fill(rect(-5.25, y0, -5.62, y1, 0.02), BLACK, MATT); for (let y = y0 + 0.05; y < y1; y += 0.06) line((p) => { p.moveTo(X(-5.27), H(y)); p.lineTo(X(-5.6), H(y)); }, 2, '#3a3f41', MATT); }
      if (two) for (let i = 0; i < 4; i++) line((p) => { p.moveTo(X(-4.55), H(0.66 + i * 0.05)); p.lineTo(X(-5.1), H(0.66 + i * 0.05)); }, 2, '#000', code(0.35, 0.6));
      // Wheel arches: a dark lip round a hole
      for (const a of AXLES[decks]) { const ring = (r: number): Way => (p) => p.arc(X(a), H(R), r * PX, 0, 7); fill(ring(R + 0.13), '#0d0f10', MATT); clear(ring(R + 0.085), A); }
      mark(X(two ? (right ? 0.3 : -0.4) : right ? 0.4 : -1.18), H(two ? 2.54 : 0.76), (two ? 0.36 : 0.32) * PX);
      for (const p of [A, D]) p.restore();
    }
    // Front and back
    for (const back of [false, true]) {
      const row = ROW(decks, back), X = (x: number) => END + (HALF + x) * PX, H = (y: number) => row + (tall - y) * PX;
      for (const p of [A, D]) { p.save(); p.beginPath(); p.rect(END, row, HALF * 2 * PX, tall * PX); p.clip(); }
      const rect = (x0: number, y0: number, x1: number, y1: number, r = 0.03): Way => (p) => p.roundRect(X(x0), H(y1), (x1 - x0) * PX, (y1 - y0) * PX, r * PX);
      const pane = (x0: number, y0: number, x1: number, y1: number, r = 0.08) => { fill(rect(x0, y0, x1, y1, r), '#10161a', code(0, 1)); clear(rect(x0, y0, x1, y1, r), D); };
      const poly = (q: number[][]): Way => (p) => { q.forEach(([a, y], i) => (i ? p.lineTo(X(a), H(y)) : p.moveTo(X(a), H(y)))); p.closePath(); };
      const both = (go: (s: number) => void) => { go(1); go(-1); };
      const seam = (x0: number, y0: number, x1: number, y1: number) => line((p) => { p.moveTo(X(x0), H(y0)); p.lineTo(X(x1), H(y1)); }, 2, '#000', code(0.55, 0.9));
      fill(rect(-2, 0, 2, 0.35, 0), '#141617', MATT);
      // White plates in front and yellow ones behind
      const number = (y: number, c: string) => { fill(rect(-0.27, y - 0.065, 0.27, y + 0.065, 0.02), c, code(0, 0.7)); };
      if (!back) {
        // One dark mask from the bumper to the roof, with the display between the panes
        const roof = two ? 4.14 : 2.88;
        fill((p) => { p.moveTo(X(-1.14), H(1.08)); p.quadraticCurveTo(X(0), H(0.86), X(1.14), H(1.08)); p.lineTo(X(1.17), H(roof - 0.2)); p.quadraticCurveTo(X(1.15), H(roof), X(0.95), H(roof)); p.lineTo(X(-0.95), H(roof)); p.quadraticCurveTo(X(-1.15), H(roof), X(-1.17), H(roof - 0.2)); p.closePath(); }, BLACK, SMOOTH);
        const screen: Way = (p) => { const t = v.sign[0] - 0.08; p.moveTo(X(-1.06), H(1.2)); p.quadraticCurveTo(X(0), H(1.0), X(1.06), H(1.2)); p.lineTo(X(1.08), H(t)); p.lineTo(X(-1.08), H(t)); p.closePath(); };
        fill(screen, '#10161a', code(0, 1)); clear(screen, D);
        if (two) { pane(-1.07, 2.86, 1.07, 4.02, 0.12); line((p) => { p.moveTo(X(-1.05), H(3.12)); p.lineTo(X(1.05), H(3.12)); }, 4, '#a9aeb0', code(0, 0.9)); }
        line((p) => { p.moveTo(X(-1.25), H(1.07)); p.quadraticCurveTo(X(-1.1), H(1.0), X(-0.9), H(0.965)); p.quadraticCurveTo(X(0), H(0.83), X(0.9), H(0.965)); p.quadraticCurveTo(X(1.1), H(1.0), X(1.25), H(1.07)); }, 5, WHITE, code(0, 0.95));
        // Priority for wheelchairs, on the glass at the door side
        fill(rect(0.8, 1.25, 0.94, 1.39, 0.01), '#1d5fb4', code(0, 0.8)); fill((p) => p.arc(X(0.86), H(1.3), 4, 0, 7), '#fff', code(0, 0.8)); fill(rect(0.85, 1.31, 0.87, 1.37, 0.005), '#fff', code(0, 0.8));
        // Bumper: the middle part steps out, lamps in dark slanted housings
        for (const s of [1, -1]) { seam(s * 0.62, 0.83, s * 0.7, 0.52); seam(s * 0.7, 0.52, s * 1.25, 0.6); }
        both((s) => {
          fill(poly([[s * 0.72, 0.62], [s * 0.7, 0.72], [s * 1.2, 0.93], [s * 1.23, 0.72], [s * 1.12, 0.63]]), '#15191c', code(0, 1));
          fill((p) => p.ellipse(X(s * 0.86), H(0.7), 8, 7.5, 0, 0, 7), '#e8eef2', code(0, 1, 1)); fill((p) => p.ellipse(X(s * 1.02), H(0.745), 9, 8.5, 0, 0, 7), '#e8eef2', code(0, 1, 1));
          line((p) => { p.moveTo(X(s * 0.76), H(0.765)); p.lineTo(X(s * 1.17), H(0.9)); }, 3, '#e8eef2', code(0, 1, 0.7));
          fill(rect(s > 0 ? 1.1 : -1.18, 0.7, s > 0 ? 1.18 : -1.1, 0.8, 0.02), '#d9862c', code(0, 1));
        });
        line((p) => { p.moveTo(X(-0.5), H(0.66)); p.quadraticCurveTo(X(0), H(0.6), X(0.5), H(0.66)); }, 6, '#1a1d1e', MATT);
        mark(X(0), H(0.785), 0.085 * PX); number(0.47, '#e9ebe8'); text('SG 5968', X(0), H(0.465), 15, '#121415', MATT);
      } else {
        const lampsUp = two ? 0 : 0.05;
        if (two) { fill(rect(-1.0, 2.9, 1.0, 3.9, 0.1), BLACK, SMOOTH); pane(-0.93, 2.97, 0.93, 3.83); mark(X(0), H(2.02), 0.24 * PX); } else { fill(rect(-1.0, 1.7, 1.0, 2.86, 0.1), BLACK, SMOOTH); pane(-0.93, 1.77, 0.93, 2.46); mark(X(0), H(1.2), 0.2 * PX); fill((p) => { p.moveTo(X(-0.72), H(1.6)); p.lineTo(X(0.72), H(1.6)); p.quadraticCurveTo(X(0), H(1.36), X(-0.72), H(1.6)); }, BLACK, MATT); }
        // The speed limit every bus shows
        fill((p) => p.arc(X(-0.84), H(two ? 1.86 : 1.6), 0.075 * PX, 0, 7), '#eceeea', code(0, 0.7)); text('60', X(-0.84), H(two ? 1.86 : 1.6), 11, '#121415', MATT);
        fill(rect(-0.4, (two ? 2.52 : 2.68) - 0.17, 0.4, (two ? 2.52 : 2.68) + 0.17, 0.04), BLACK, SMOOTH);
        // Engine flap with its louvres
        const e = two ? 1.66 : 1.02; seam(-0.92, 0.6, -0.92, e); seam(0.92, 0.6, 0.92, e); seam(-0.92, e, 0.92, e); seam(-0.92, 0.6, 0.92, 0.6);
        fill(rect(-0.78, 0.7, 0.78, e - 0.12 - (two ? 0.24 : 0), 0.03), BLACK, MATT);
        for (let y = 0.74; y < e - 0.14 - (two ? 0.24 : 0); y += 0.055) line((p) => { p.moveTo(X(-0.76), H(y)); p.lineTo(X(0.76), H(y)); }, 2.5, '#3a3f41', MATT);
        both((s) => {
          fill(rect(s > 0 ? 0.98 : -1.18, 0.78 + lampsUp, s > 0 ? 1.18 : -0.98, 1.52 + lampsUp, 0.05), '#16181a', code(0, 1));
          for (const [y, c, k] of [[1.42, '#a01512', 1], [1.24, '#a01512', 1], [1.06, '#d07a24', 0], [0.89, '#d9dee0', 0]] as const) fill((p) => p.arc(X(s * 1.08), H(y + lampsUp), 0.075 * PX, 0, 7), c, code(0, 1, k));
          fill(rect(s > 0 ? 0.7 : -1.1, 0.4, s > 0 ? 1.1 : -0.7, 0.46, 0.01), '#a01512', code(0, 1, 0.25));
        });
        fill(rect(-0.35, two ? 4.0 : 2.9, 0.35, two ? 4.04 : 2.94, 0.01), '#a01512', code(0, 1, 0.5));
        number(0.5, '#e8bd1c'); text('SG 5968', X(0), H(0.495), 15, '#121415', MATT);
      }
      for (const p of [A, D]) p.restore();
    }
  }
  // The roof: sheets that overlap, two long ribs, and the grey film and streaks that rain leaves there
  for (const decks of [2, 1] as const) {
    const { left, wide, metre, front, back } = ROOF, top = roofRow(decks), long = (front - back) * metre;
    let seed = decks * 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, soft = (way: Way, by: number) => { for (const [x, c] of [[A, '#15120c'], [D, code(0.45, 0.3)]] as const) { x.globalAlpha = by; x.beginPath(); way(x); x.fillStyle = c; x.fill(); x.globalAlpha = 1; } };
    for (const p of [A, D]) { p.save(); p.beginPath(); p.rect(left - 2, top - 2, wide + 4, long + 4); p.clip(); }
    soft((p) => p.rect(left - 2, top - 2, wide + 4, long + 4), 0.34);
    for (let i = 0; i < 260; i++) { const r = 4 + rnd() * 26, x = left + rnd() * wide, y = top + rnd() * long; soft((p) => p.ellipse(x, y, r * 0.7, r, 0, 0, 7), 0.07); }
    for (let i = 0; i < 70; i++) { const x = left + rnd() * wide, y = top + rnd() * long, l = 20 + rnd() * 130; soft((p) => p.rect(x, y, 1.5 + rnd() * 3, l), 0.2); }
    for (let f = front - 1.2; f > back + 0.4; f -= 1.32) { const y = top + (front - f) * metre; line((p) => { p.moveTo(left - 2, y); p.lineTo(left + wide + 2, y); }, 2.5, '#000', code(0.42, 0.6)); soft((p) => p.rect(left - 2, y, wide + 4, 9), 0.22); }
    for (const e of [0.42, 0.86]) { const x = left + e * wide; line((p) => { p.moveTo(x, top - 2); p.lineTo(x, top + long + 2); }, 4, '#000', code(0.5, 0.6)); line((p) => { p.moveTo(x + 5, top - 2); p.lineTo(x + 5, top + long + 2); }, 3, '#0d0d0c', code(1, 0.8)); }
    for (const p of [A, D]) p.restore();
  }
  // The displays: orange dots in two lines, and the number of the service
  const [w, h] = STRIP;
  SERVICES.forEach(([no, a, b], i) => {
    const x = (i % STRIPS) * w, y = FOOT + Math.floor(i / STRIPS) * h, on = '#ff8a24', K = code(0, 0.6);
    fill((p) => p.rect(x, y, w, h), '#0b0c0c', K);
    if (b) { text(a, x + 8, y + h * 0.29, 21, on, K, 700, 'left', 158); text(b, x + 8, y + h * 0.75, 21, on, K, 700, 'left', 158); text(no, x + w - 8, y + h * 0.54, 44, on, K, 700, 'right', 74); } else text(a, x + w / 2, y + h * 0.54, 34, on, K, 700, 'center', 220);
    A.fillStyle = 'rgba(6,6,6,.3)'; for (let k = 0; k < w; k += 3) A.fillRect(x + k, y, 1, h); for (let k = 0; k < h; k += 3) A.fillRect(x, y + k, w, 1);
  });
}

/**
 * For the fragment shader of the vehicles: two older liveries that are still on the road, laid over the same body.
 * White buses have a red wave above and a purple one below, grey ones have red and yellow stripes. Neither wears the green
 * bus's lettering. `diffuseColor` is the paint, `code` and `skin` are the parts of the sheet.
 */
export const LIVERY = /* glsl */ `if (vSkin.y > 1. && diffuseColor.g < diffuseColor.r * 1.25 && vSkin.y > ${(2 - FOOT / SIZE).toFixed(4)} && vSkin.x < ${((ROOF.left - 4) / SIZE).toFixed(4)}) {
  vec2 at = vec2(vSkin.x, 2. - vSkin.y) * ${(SIZE / PX).toFixed(1)}; // metres on the sheet
  bool two = at.y < 8.8, right = two ? at.y > 4.4 : at.y > ${(8.8 + 3.12).toFixed(2)}, ends = at.x > 12.2, white = diffuseColor.r > .5;
  float up = two ? (right ? 8.8 : 4.4) - at.y : ${(8.8 + 3.12).toFixed(2)} + (right ? 3.12 : 0.) - at.y, tail = right ? at.x : 12.2 - at.x;
  if (!ends && code.a > .5) {
    vec2 m = two ? vec2(right ? 6.4 : 6.5, 2.54) : vec2(right ? 6.5 : 7.28, .76);
    if (abs(at.x - m.x) < 1. && abs(up - m.y) < (two ? .25 : .23)) { code = vec4(1., 1., 0., 1.); skin.rgb = vec3(0.); }
  }
  vec3 red = vec3(.78, .075, .02), purple = vec3(.12, .012, .13), yellow = vec3(.85, .42, .02);
  if (white) {
    if (ends ? up > (two ? 4.13 : 2.9) : up > (two ? 3.9 : 2.58) || (two && up > 2.2 && tail < 3. + (up - 2.2) * 5.)) diffuseColor.rgb = red;
    if (ends ? up < .6 : up < 1.12 && tail < 8.6 - (up - .3) * 7. || (tail > 10.2 && up < .6)) diffuseColor.rgb = purple;
  } else {
    if (up < .52 || (two && !ends && up > 2.3 && up < 2.5)) diffuseColor.rgb = red;
    else if (up < .6 || (two && !ends && up > 2.5 && up < 2.58)) diffuseColor.rgb = yellow;
  }
}`;
/** For the vertex shader: moves a display to the strip of this vehicle. */
export const STRIP_OF = /* glsl */ `if (aSkin.y > 2.5) { float k = floor(fract(aLook.r * 977. + aLook.g * 613.) * ${SERVICES.length}.); vSkin = aSkin - vec2(0., 2.) + vec2(mod(k, ${STRIPS}.) * ${STRIP[0]}., -floor(k / ${STRIPS}.) * ${STRIP[1]}.) / ${SIZE}.; }`;
