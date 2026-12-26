import * as THREE from 'three';
import { built, type Uv } from './build';

/**
 * One picture sheet and one material for petrol stations, chargers, walkways, street furniture and mall entrances. All of it is drawn here:
 * no logos, no real advertisements, and made-up goods and notices.
 */
const S = 1024, WIDE = 2048, HIGH = 1280;
/** Left, top, right, bottom in pixels. The bottom left corner of the sheet stays white, for plain colours. */
const cell = (l: number, t: number, r: number, b: number): Uv => [(l + 1.5) / WIDE, 1 - (b - 1.5) / HIGH, (r - 1.5) / WIDE, 1 - (t + 1.5) / HIGH];
export const PLAIN: Uv = [0.001, 0.001, 0.001, 0.001];
export const CELL = {
  brand: (i: number) => cell(0, i * 64, 256, i * 64 + 64),
  fuels: cell(256, 0, 512, 384), pump: cell(512, 0, 704, 384), vending: cell(704, 0, 896, 384),
  recycle: cell(896, 0, 1024, 128), ev: cell(896, 128, 1024, 256), screen: cell(896, 256, 1024, 320), letters: cell(896, 320, 1024, 384),
  shop: cell(0, 384, 1024, 640), map: cell(0, 640, 256, 832), notices: cell(256, 640, 512, 832), lift: cell(512, 640, 640, 896),
  leaves: cell(640, 640, 896, 768), blooms: cell(640, 768, 896, 896), roof: cell(896, 640, 1024, 896),
  // The right half: bridges, covered walkways, petrol station signs, substations
  girder: cell(1024, 0, 1536, 128), stamped: cell(1024, 128, 1536, 256), path: cell(1024, 256, 1536, 384), dismount: cell(1536, 0, 1792, 128),
  totem: (i: number) => cell(1024 + i * 128, 384, 1152 + i * 128, 768), banner: (i: number) => cell(1536 + i * 64, 128, 1600 + i * 64, 384),
  danger: cell(1792, 0, 1920, 128), plate: cell(1920, 0, 2048, 64), vent: cell(1920, 64, 2048, 128), door: cell(1792, 384, 2048, 768), tiles: cell(1024, 768, 1536, 1024),
  floor: cell(0, 832, 512, 960), timber: cell(512, 896, 1024, 960),
  // Under them: the inside of a mall and made-up advertisements
  hall: cell(1024, 1024, 1536, 1280), gallery: cell(1536, 1024, 2048, 1152), advert: (i: number) => cell(1536 + i * 128, 1152, 1664 + i * 128, 1280),
  grating: cell(736, 960, 800, 1024), cover: cell(800, 960, 864, 1024), glazed: cell(864, 960, 928, 1024), pebbles: cell(928, 960, 1024, 1024),
  /** White letters and figures on the dark blue of HDB's block boards. Figures are twice as large. */
  letter: (i: number) => cell(16 + (i % 14) * 24, 960 + Math.floor(i / 14) * 32, 40 + (i % 14) * 24, 992 + Math.floor(i / 14) * 32),
  figure: (i: number) => cell(352 + i * 36, 960, 388 + i * 36, 1024),
};
/** What CELL.letter() knows, in order. */
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ&-', BOARD_BLUE = '#1d2c5e';
/** Name, fascia, stripe, lettering, pump. In the order of BRANDS in pipeline/city/petrol.py. Plain names, no logos. */
export const BRANDS = [
  ['Shell', '#f6c800', '#d8201c', '#d8201c', '#f6c800'],
  ['Esso', '#f4f5f6', '#d6202a', '#d6202a', '#1447a4'],
  ['Caltex', '#c8202f', '#8f1420', '#ffffff', '#1d3246'],
  ['SPC', '#dfe3e4', '#d7261e', '#d7261e', '#d7261e'],
  ['Sinopec', '#d9261c', '#f4f5f6', '#ffffff', '#d9261c'],
  ['Cnergy', '#1f8f4e', '#f4f5f6', '#ffffff', '#1f8f4e'],
] as const;
const GOODS = ['#d8402f', '#e9b430', '#3c8a4e', '#2f6fb0', '#e7e3d6', '#8d3f7c', '#e07b2c', '#5fb3c4'];

function draw() {
  const c = document.createElement('canvas');
  c.width = WIDE; c.height = HIGH;
  const x = c.getContext('2d')!, font = '"Bricolage Grotesque Variable", Arial, sans-serif';
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const box = (col: string, l: number, t: number, w: number, h: number) => { x.fillStyle = col; x.fillRect(l, t, w, h); };
  const say = (t: string, col: string, size: number, cx: number, cy: number, most?: number) => { x.fillStyle = col; x.font = `800 ${size}px ${font}`; x.fillText(t, cx, cy, most); };
  /** Shelves of goods: rows of small coloured packs with a price strip under them. */
  const shelves = (l: number, t: number, w: number, h: number, rows: number) => {
    box('#8f897b', l, t, w, h);
    for (let r = 0; r < rows; r++) {
      const y = t + (r * h) / rows, high = h / rows;
      for (let i = l + 1; i < l + w - 4;) { const wide = 4 + rnd() * 6, up = high * (0.5 + rnd() * 0.32); box(pick(GOODS), i, y + high - 4 - up, Math.min(wide, l + w - i), up); box('rgba(255,255,255,.5)', i + 1, y + high - 2 - up * 0.7, wide - 2, 2); i += wide + 1; }
      box('#d9d6cc', l, y + high - 4, w, 3);
    }
    for (let i = l; i < l + w; i += 64) box('#6d685d', i, t, 2, h);
  };
  box('#fff', 0, 0, WIDE, HIGH);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  BRANDS.forEach(([name, back, , ink], i) => { box(back, 0, i * 64, 256, 64); say(name, ink, 50, 128, i * 64 + 35, 240); });
  // Fuels on the price sign. No prices, because none are recorded
  box('#1c2226', 256, 0, 256, 384);
  ['92', '95', '98', 'Diesel'].forEach((t, i) => { box(['#2f9a55', '#e0a92e', '#c8372d', '#30363a'][i], 266, 8 + i * 94, 236, 84); say(t, '#fff', 56, 384, 53 + i * 94, 210); });
  // Front of a pump: screen, card reader, grades, holsters
  box('#e9ebea', 512, 0, 192, 384); box('#c9cdcc', 512, 0, 6, 384); box('#c9cdcc', 698, 0, 6, 384);
  box('#22282b', 526, 14, 164, 92); box('#9fb89a', 536, 24, 144, 32); box('#9fb89a', 536, 64, 144, 32);
  say('000.00', '#24301f', 27, 620, 41); say('00.00', '#24301f', 27, 632, 81);
  box('#30373b', 526, 118, 58, 66); box('#6fb1cf', 532, 124, 46, 22); for (let i = 0; i < 9; i++) box('#d5d8d6', 534 + (i % 3) * 15, 151 + Math.floor(i / 3) * 10, 11, 7);
  box('#fff', 596, 118, 94, 66); box('#c8372d', 600, 122, 86, 14); for (let i = 0; i < 4; i++) box('#8b9194', 602, 143 + i * 10, 60 + rnd() * 20, 4);
  ['92', '95', '98', 'D'].forEach((t, i) => { const l = 524 + i * 43; box(['#2f9a55', '#e0a92e', '#c8372d', '#30363a'][i], l, 196, 38, 32); say(t, '#fff', 22, l + 19, 213); box('#15191b', l + 3, 234, 32, 78); });
  box('#b9bebc', 526, 324, 164, 2); box('#b9bebc', 526, 350, 164, 2); box('#e9b31c', 512, 366, 192, 18);
  // Vending machine
  box('#2a3135', 704, 0, 192, 384); box('#dce9ee', 716, 14, 124, 270);
  for (let r = 0; r < 5; r++) { for (let i = 0; i < 7; i++) { const col = pick(GOODS); box(col, 720 + i * 17, 22 + r * 53, 13, 34); box('#f4f4f0', 720 + i * 17, 32 + r * 53, 13, 9); box('#c5cbcc', 722 + i * 17, 19 + r * 53, 9, 3); } box('#8c9599', 716, 58 + r * 53, 124, 7); }
  box('#111517', 850, 40, 36, 28); box('#61d08a', 853, 44, 30, 9); box('#b7bdbe', 850, 84, 36, 60); for (let i = 0; i < 12; i++) box('#30373b', 854 + (i % 3) * 10, 90 + Math.floor(i / 3) * 12, 7, 8); box('#111517', 852, 160, 32, 5);
  box('#0c0f10', 722, 306, 112, 46); box('#3b4347', 722, 306, 112, 9);
  // Labels
  // What goes into a blue bin: four coloured fields with a sign and a thing each, and below them what does not
  box('#1d63b0', 896, 0, 128, 128);
  ['#3f9b52', '#2f5fae', '#d2382f', '#e2b53a'].forEach((col, i) => {
    const l = 900 + i * 30, m = l + 15; box(col, l, 6, 30, 82); x.strokeStyle = '#fff'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(m, 12); x.lineTo(m + 9, 28); x.lineTo(m - 9, 28); x.closePath(); x.stroke();
    if (i === 0) { box('#fff', m - 6, 44, 12, 26); box('#fff', m - 3, 36, 6, 9); } else if (i === 1) { box('#fff', m - 9, 42, 18, 24); for (let k = 0; k < 4; k++) box(col, m - 6, 46 + k * 5, 12, 1.5); } else if (i === 2) { box('#fff', m - 5, 48, 10, 22); box('#fff', m - 2, 38, 4, 10); } else { box('#fff', m - 7, 44, 14, 22); box(col, m - 7, 48, 14, 2); box(col, m - 7, 60, 14, 2); }
    box('rgba(255,255,255,.8)', l + 5, 76, 20, 2.5); box('rgba(255,255,255,.8)', l + 8, 81, 14, 2.5);
  });
  box('#15191b', 900, 90, 120, 30); for (let i = 0; i < 5; i++) { x.strokeStyle = '#d2382f'; x.lineWidth = 2; x.beginPath(); x.arc(914 + i * 23, 105, 9, 0, 7); x.moveTo(908 + i * 23, 99); x.lineTo(920 + i * 23, 111); x.stroke(); box('#e8e8e4', 911 + i * 23, 100, 6, 10); }
  box('#12805a', 896, 128, 128, 128); x.strokeStyle = '#fff'; x.lineWidth = 3; x.strokeRect(902, 134, 116, 116); say('EV', '#fff', 54, 960, 180); say('Charging', '#fff', 21, 960, 226, 104);
  box('#0f1a1f', 896, 256, 128, 64); box('#46e08c', 906, 266, 46, 44); box('#bfd4db', 962, 268, 50, 7); box('#7f979f', 962, 282, 40, 5); box('#7f979f', 962, 294, 46, 5);
  // Foot of a post box: houses, a bridge and a pillar box in blue and red
  box('#f4f5f5', 896, 320, 128, 64); box('#27408b', 896, 352, 128, 32);
  for (const [l, w, h, col] of [[896, 26, 46, '#27408b'], [924, 14, 30, '#d2232a'], [940, 20, 40, '#4f86c6'], [962, 12, 34, '#d2232a'], [974, 22, 42, '#7ea6d8'], [998, 10, 56, '#d2232a'], [1009, 15, 38, '#27408b']] as const) box(col, l, 384 - h, w, h);
  for (let i = 0; i < 4; i++) box('#f4f5f5', 900 + i * 5.5, 356, 3, 8); x.fillStyle = '#d2232a'; x.beginPath(); x.arc(950, 338, 6, 0, 7); x.fill(); box('#27408b', 896, 380, 128, 4);
  // A lit shop behind glass: 1,024 pixels for 11.6 m
  box('#f2efe4', 0, 384, S, 256); box('#fbfaf3', 0, 384, S, 40); for (let i = 0; i < 9; i++) box('#ffffff', 20 + i * 114, 396, 78, 7);
  shelves(6, 436, 318, 180, 5); shelves(610, 432, 220, 186, 5);
  box('#34525c', 842, 424, 176, 196); for (let i = 0; i < 3; i++) { box('#dcebee', 846 + i * 58, 430, 52, 184); shelves(848 + i * 58, 434, 48, 176, 6); }
  box('#cfc9ba', 336, 424, 262, 196); box('#7a6a55', 350, 548, 100, 72); box('#a08b6d', 346, 540, 108, 9); box('#2b3236', 380, 512, 34, 28); shelves(352, 440, 96, 60, 2);
  box('#8f8a7d', 0, 618, S, 22);
  for (let i = 0; i <= 8; i++) if (i !== 4) box('#5b6468', i * 127, 384, 6, 256);
  box('#5b6468', 0, 384, S, 7); box('#5b6468', 460, 384, 6, 256); box('#5b6468', 594, 384, 6, 256); box('#5b6468', 527, 384, 5, 256); box('#d8dcda', 514, 505, 5, 48); box('#d8dcda', 540, 505, 5, 48); box('#5b6468', 460, 424, 138, 5); say('OPEN', '#c8372d', 21, 529, 406);
  for (const [l, w] of [[30, 66], [160, 60], [660, 72]] as const) { const col = pick(GOODS); box('#fff', l, 510, w, 84); box(col, l + 3, 513, w - 6, 36); box('#30363a', l + 8, 558, w - 16, 7); box('#8b9194', l + 8, 572, w - 24, 5); }
  x.fillStyle = 'rgba(255,255,255,.13)'; for (const l of [80, 420, 700]) { x.beginPath(); x.moveTo(l, 640); x.lineTo(l + 130, 384); x.lineTo(l + 200, 384); x.lineTo(l + 70, 640); x.fill(); }
  // Park map
  box('#e9e4d2', 0, 640, 256, 192); box('#54483a', 0, 640, 256, 26); say('YOU ARE HERE', '#fff', 17, 128, 654);
  box('#b9cf9f', 8, 672, 176, 152); x.fillStyle = '#8fc3d6'; x.beginPath(); x.ellipse(70, 776, 42, 24, 0.4, 0, 7); x.fill();
  x.strokeStyle = '#fbf8ec'; x.lineWidth = 6; x.beginPath(); x.moveTo(8, 712); x.bezierCurveTo(80, 690, 90, 750, 184, 730); x.moveTo(120, 672); x.lineTo(136, 824); x.stroke();
  for (let i = 0; i < 26; i++) { x.fillStyle = '#7aa363'; x.beginPath(); x.arc(14 + rnd() * 164, 678 + rnd() * 140, 4, 0, 7); x.fill(); }
  x.fillStyle = '#d2322a'; x.beginPath(); x.arc(126, 724, 7, 0, 7); x.fill(); for (let i = 0; i < 9; i++) { box(pick(GOODS), 192, 676 + i * 16, 10, 10); box('#6f6a5d', 207, 678 + i * 16, 26 + rnd() * 16, 5); }
  // Notices pinned to a board
  box('#b79a6c', 256, 640, 256, 192);
  for (let i = 0; i < 8; i++) { const l = 262 + (i % 4) * 62, t = 646 + Math.floor(i / 4) * 94, col = pick(GOODS); box('#fbfaf5', l, t, 56, 84); box(col, l + 3, t + 3, 50, 14 + rnd() * 30); for (let k = 0; k < 4; k++) box('#80868a', l + 5, t + 53 + k * 7, 30 + rnd() * 16, 3); }
  // Lift doors
  box('#a9b0b1', 512, 640, 128, 256); box('#8b9395', 520, 650, 112, 246); for (const l of [524, 578]) { box('#c4cacb', l, 656, 50, 240); box('#48616b', l + 9, 676, 32, 150); box('#6f8d98', l + 9, 676, 14, 150); }
  // Leaves, and leaves with bougainvillea
  for (const t of [640, 768]) {
    x.save(); x.beginPath(); x.rect(640, t, 256, 128); x.clip(); box('#2c4a20', 640, t, 256, 128);
    for (let i = 0; i < 950; i++) { x.fillStyle = pick(['#3b6428', '#4d7f35', '#5f9440', '#38591f', '#719f4c']); x.beginPath(); x.ellipse(640 + rnd() * 256, t + rnd() * 128, 6, 3, rnd() * 3.1, 0, 7); x.fill(); }
    if (t > 640) for (let i = 0; i < 520; i++) { const cx = 640 + rnd() * 256, cy = t + rnd() * 128; if (Math.sin(cx * 0.05) + Math.sin(cy * 0.09 + cx * 0.02) < -0.5) continue; x.fillStyle = pick(['#c63a86', '#d8559b', '#b92f74', '#e27ab3']); x.beginPath(); x.ellipse(cx, cy, 5, 3.6, rnd() * 3.1, 0, 7); x.fill(); }
    x.restore();
  }
  // Ribbed metal roof, ribs across the path
  for (let i = 0; i < 16; i++) { box('#f4f5f4', 896, 640 + i * 16, 128, 16); box('#b9bfbe', 896, 640 + i * 16, 128, 3); box('#ffffff', 896, 643 + i * 16, 128, 2); }
  // Paving, 64 pixels a metre: slabs of 50 cm between plain edges
  box('#c4c0b6', 0, 832, 512, 128); for (let i = 0; i < 16; i++) for (let k = 0; k < 4; k++) { const v = 188 + Math.floor(rnd() * 26); box(`rgb(${v + 6},${v + 2},${v - 7})`, i * 32 + 1, 832 + k * 32 + 1, 30, 30); }
  // Planks, laid across the path: boards of 12.5 cm that weathered to grey, with a gap and two screws at each end
  for (let i = 0; i < 64; i++) {
    const l = 512 + i * 8, v = 150 + Math.floor(rnd() * 34), warm = 10 + rnd() * 14;
    box(`rgb(${Math.round(v + warm)},${v},${Math.round(v - warm)})`, l, 896, 8, 64); box('#3f382f', l, 896, 1, 64);
    for (let k = 0; k < 5; k++) { x.fillStyle = 'rgba(62,48,34,.2)'; x.fillRect(l + 2 + rnd() * 5, 896 + rnd() * 44, 1, 8 + rnd() * 26); }
    for (const t of [900, 954]) box('#6d675d', l + 4, t, 1, 2);
  }
  // Letters of block boards. Each fills its cell, so that a row of cells reads as a word
  box(BOARD_BLUE, 16, 960, 720, 64);
  [...LETTERS].forEach((t, i) => say(t, '#fff', 25, 28 + (i % 14) * 24, 978 + Math.floor(i / 14) * 32, 20));
  for (let i = 0; i < 10; i++) say(String(i), '#fff', 58, 370 + i * 36, 996, 32);
  // Steel grating in a concrete frame, chequered plate, glazed tiles, washed pebbles
  // One metre of the drain. Its bars are 3 cm apart, so from a few steps away it has to read as one even grey
  box('#b3aea3', 736, 960, 64, 64); for (let i = 0; i < 500; i++) { const g = 150 + Math.floor(rnd() * 50); box(`rgba(${g},${g - 3},${g - 12},.5)`, 736 + rnd() * 62, 960 + rnd() * 62, 2, 2); }
  box('#7c8081', 752, 960, 32, 64); for (let i = 0; i < 32; i++) box('#5d6162', 754, 960 + i * 2, 28, 1); box('#888c8d', 767, 960, 2, 64); box('#6b6e6d', 752, 960, 32, 1);
  box('#8e938f', 800, 960, 64, 64); for (let i = 0; i < 64; i++) { const l = 803 + (i % 8) * 8, t = 964 + Math.floor(i / 8) * 8; box('#a9aea9', l, t, (i + Math.floor(i / 8)) % 2 ? 5 : 2, (i + Math.floor(i / 8)) % 2 ? 2 : 5); } x.strokeStyle = '#5d625f'; x.lineWidth = 3; x.strokeRect(801.5, 961.5, 61, 61); box('#4b504d', 829, 960, 3, 64); for (const l of [812, 848]) box('#3c403e', l, 989, 7, 5);
  box('#d8d4cc', 864, 960, 64, 64); for (let i = 0; i < 16; i++) { const v = 232 + Math.floor(rnd() * 22); box(`rgb(${v},${v},${v})`, 865 + (i % 4) * 16, 961 + Math.floor(i / 4) * 16, 14, 14); }
  box('#a79c8a', 928, 960, 96, 64); for (let i = 0; i < 1500; i++) { x.fillStyle = pick(['#bdb5a6', '#a1968a', '#b5aa98', '#cbc5b8', '#978c7d', '#aea89f']); x.beginPath(); x.arc(928 + rnd() * 96, 960 + rnd() * 64, 0.8 + rnd() * 0.9, 0, 7); x.fill(); }
  // ---- right half. Concrete girder, 64 pixels a metre: rain draws dark streaks down from the top edge
  box('#cdcac1', 1024, 0, 512, 128);
  for (let i = 0; i < 260; i++) { const g = 150 + Math.floor(rnd() * 60); x.fillStyle = `rgba(${g},${g - 3},${g - 12},.16)`; x.beginPath(); x.ellipse(1034 + rnd() * 490, rnd() * 128, 8 + rnd() * 30, 4 + rnd() * 14, 0, 0, 7); x.fill(); }
  for (let i = 0; i < 150; i++) { const l = 1026 + rnd() * 504, h = 18 + rnd() * rnd() * 110, w = 1.5 + rnd() * 7, f = x.createLinearGradient(0, 0, 0, h); f.addColorStop(0, `rgba(58,56,48,${0.3 + rnd() * 0.3})`); f.addColorStop(1, 'rgba(58,56,48,0)'); x.fillStyle = f; x.fillRect(l, 0, w, h); }
  box('rgba(60,58,50,.35)', 1024, 0, 512, 5); for (let i = 1; i < 4; i++) box('rgba(70,68,60,.45)', 1024 + i * 128, 0, 1.5, 128);
  // Stamped concrete in brick red, as in many estates, and the grey path beside a road
  box('#8d6a58', 1024, 128, 512, 128);
  for (let i = 0; i < 12; i++) for (let k = 0; k < 5; k++) { const v = rnd() * 26, w = 512 / 12; box(`rgb(${150 + v},${108 + v},${88 + v})`, 1024 + i * w + 1, 128 + k * 25.6 + 1, w - 2, 23.6); }
  for (const t of [128, 246]) box('#77726b', 1024, t, 512, 10); box('#77726b', 1024, 128, 10, 128);
  box('#9d9b95', 1024, 256, 512, 128); for (let i = 0; i < 2600; i++) { const g = 120 + Math.floor(rnd() * 80); box(`rgba(${g},${g},${g - 5},.5)`, 1024 + rnd() * 510, 256 + rnd() * 126, 2, 2); } for (let i = 0; i < 4; i++) box('#85837d', 1024 + i * 128, 256, 2, 128);
  // Riders get off under a roof beside the road
  box('#fff', 1536, 0, 256, 128); box('#1d3f94', 1540, 4, 248, 120); say('Dismount', '#fff', 36, 1704, 46, 160); say('and Push', '#fff', 36, 1704, 86, 160);
  x.strokeStyle = '#f2c21b'; x.lineWidth = 4; for (const cx of [1564, 1602]) { x.beginPath(); x.arc(cx, 90, 13, 0, 7); x.stroke(); } x.beginPath(); x.moveTo(1564, 90); x.lineTo(1574, 68); x.lineTo(1596, 68); x.lineTo(1602, 90); x.moveTo(1574, 68); x.lineTo(1584, 90); x.lineTo(1596, 68); x.stroke();
  x.fillStyle = '#f2c21b'; x.beginPath(); x.arc(1583, 24, 8, 0, 7); x.fill(); x.lineWidth = 9; x.beginPath(); x.moveTo(1582, 36); x.lineTo(1580, 64); x.lineTo(1574, 100); x.moveTo(1580, 64); x.lineTo(1590, 100); x.stroke(); x.lineWidth = 5; x.beginPath(); x.moveTo(1582, 42); x.lineTo(1597, 62); x.stroke();
  // Tall signs of petrol stations: name, fuels, and what else there is
  BRANDS.forEach(([name, back, stripe, ink, pump], i) => {
    const l = 1024 + i * 128, base = i === 2 ? '#1d3246' : i === 1 || i === 3 ? '#f4f5f6' : back, text = i === 0 ? '#d8201c' : i === 1 || i === 3 ? stripe : '#fff';
    box(base, l, 384, 128, 384); box(stripe, l, 384, 128, 8); box(i === 2 ? '#c8202f' : back, l + 6, 400, 116, 62); say(name, i === 2 ? '#fff' : ink, 36, l + 64, 432, 104);
    ['92', '95', '98', 'Diesel'].forEach((f, k) => { box(['#2f9a55', '#e0a92e', '#c8372d', '#30363a'][k], l + 6, 470 + k * 38, 116, 34); say(f, '#fff', 25, l + 64, 488 + k * 38, 100); });
    box('#fff', l + 6, 628, 116, 36); say('SHOP', '#2f6fb0', 25, l + 64, 647); box(pump, l + 6, 670, 116, 36); say('AIR  WATER', i === 0 ? '#d8201c' : '#fff', 17, l + 64, 689, 106); say('24 hours', text, 21, l + 64, 730, 110);
  });
  // Banners on the verge
  ([['#c8372d', 'SAVE', 'MORE'], ['#2f6fb0', 'CAR', 'CARE'], ['#fff', 'FRESH', 'COFFEE'], ['#e9b430', 'EARN', 'POINTS']] as const).forEach(([col, p, q], i) => {
    const l = 1536 + i * 64; box(col, l, 128, 64, 256); const ink = i === 2 ? '#7a4a2a' : '#fff'; say(p, ink, 20, l + 32, 160, 56); say(q, ink, 20, l + 32, 184, 56); box('rgba(255,255,255,.85)', l + 8, 208, 48, 74); box(pick(GOODS), l + 14, 216, 36, 40); for (let k = 0; k < 3; k++) box(ink, l + 12, 300 + k * 14, 28 + rnd() * 14, 4);
  });
  // Substations: warning in four languages, a plate, louvres and steel doors
  box('#fff', 1792, 0, 128, 128); box('#c8201c', 1795, 3, 122, 122); box('#fff', 1799, 7, 114, 114); x.fillStyle = '#f2c21b'; x.beginPath(); x.moveTo(1826, 12); x.lineTo(1850, 54); x.lineTo(1802, 54); x.fill();
  x.fillStyle = '#15191b'; x.beginPath(); x.moveTo(1829, 22); x.lineTo(1819, 40); x.lineTo(1826, 40); x.lineTo(1822, 51); x.lineTo(1833, 35); x.lineTo(1826, 35); x.fill();
  say('DANGER', '#c8201c', 17, 1882, 34, 60); say('危险', '#c8201c', 20, 1828, 74); say('BAHAYA', '#c8201c', 15, 1880, 74, 58); say('அபாயம்', '#c8201c', 17, 1856, 104, 100);
  box('#2b6b4a', 1920, 0, 128, 64); say('SUBSTATION', '#fff', 18, 1984, 22, 116); say('Keep clear', '#dfe9e2', 15, 1984, 46, 110);
  box('#7d857f', 1920, 64, 128, 64); for (let i = 0; i < 8; i++) { box('#3d4541', 1924, 67 + i * 7.5, 120, 3); box('#a5ada7', 1924, 70 + i * 7.5, 120, 1.5); }
  box('#5d7468', 1792, 384, 256, 384); for (const l of [1798, 1922]) { box('#4c6156', l, 390, 120, 378); box('#66806f', l + 4, 394, 112, 370); for (const [t, h] of [[404, 92], [664, 88]] as const) { box('#2f3f37', l + 14, t, 92, h); for (let k = 0; k < h / 8 - 1; k++) box('#7f978a', l + 16, t + 3 + k * 8, 88, 4); } box('#54695e', l + 14, 512, 92, 136); } box('#22292a', 1918, 384, 4, 384); box('#c7cbc6', 1902, 556, 8, 40); box('#c7cbc6', 1930, 556, 8, 40); box('#e0a92e', 1908, 572, 24, 10);
  // Wall tiles, 5 by 23 cm
  box('#b8a898', 1024, 768, 512, 256); for (let r = 0; r < 32; r++) for (let k = -1; k < 16; k++) { const v = 196 + rnd() * 34, l = Math.max(1024, 1024 + k * 32 + (r % 2) * 16), w = Math.min(30, 1536 - l, 1024 + k * 32 + (r % 2) * 16 + 30 - l); if (w > 0) box(`rgb(${v},${v - 10},${v - 22})`, l, 768 + r * 8, w, 7); }
  // ---- under the right half: malls
  x.save(); x.translate(S, 64);
  // Inside a mall, seen through the doors: 512 pixels for 15 m. A pale floor, shops on both sides, escalators in the middle
  /** A row of lit shops behind glass, each with a blank coloured sign over it. */
  const units = (l: number, t: number, w: number, h: number, wide: number) => {
    for (let i = 0; i < w; i += wide) {
      const n = Math.min(wide, w - i);
      box(pick(['#fff3d6', '#f6efe2', '#ffe9c4', '#eef2f2']), l + i, t, n, h); box(pick(['#f4f1e8', '#2b2f33', '#8a6a44', '#a33a32', '#27506e', '#e6dfd0']), l + i + 2, t, n - 4, h * 0.2);
      for (let k = 0; k < n / 7; k++) box(pick(['#8d7f6c', '#c9bda8', '#5f6a70', '#a77b5a', '#d8d2c4', '#6f4f4a', '#8fa0a0']), l + i + 5 + rnd() * (n - 14), t + h * (0.42 + rnd() * 0.25), 3 + rnd() * 6, h * 0.26);
      box('#6b5f50', l + i, t, 2, h);
    }
  };
  box('#e9dfcc', 0, 960, 512, 256);
  units(0, 966, 512, 62, 64); box('#cfd8d8', 0, 1028, 512, 16); box('#f7f3ea', 0, 1044, 512, 16);
  for (let i = 0; i < 16; i++) box('#ffffff', 10 + i * 32, 1049, 14, 5);
  units(0, 1060, 176, 104, 58); units(336, 1060, 176, 104, 58); units(176, 1066, 160, 86, 54);
  x.fillStyle = '#d9cfbc'; x.beginPath(); x.moveTo(0, 1216); x.lineTo(0, 1172); x.lineTo(176, 1152); x.lineTo(336, 1152); x.lineTo(512, 1172); x.lineTo(512, 1216); x.fill();
  x.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 7; i++) { x.beginPath(); x.ellipse(40 + i * 72, 1188 + (i % 2) * 12, 24, 4, 0, 0, 7); x.fill(); }
  for (const s of [-1, 1]) { x.strokeStyle = '#8b979b'; x.lineWidth = 15; x.beginPath(); x.moveTo(256 + s * 20, 1178); x.lineTo(256 + s * 74, 1040); x.stroke(); x.strokeStyle = '#3a4246'; x.lineWidth = 5; x.stroke(); }
  for (let i = 0; i < 26; i++) { const l = rnd() * 500, foot = 1168 + rnd() * 40, up = 34 + (foot - 1168) * 0.3; box(pick(['#2d3a4a', '#6d7378', '#40382f', '#28323a']), l, foot - up * 0.5, up * 0.2, up * 0.5); box(pick(GOODS), l - 1, foot - up * 0.86, up * 0.26, up * 0.4); box('#a87b5c', l + up * 0.04, foot - up, up * 0.13, up * 0.14); }
  // One upper floor of a mall behind its glass front: shops, the rail of the gallery and the edge of the floor
  box('#e4dccb', 512, 960, 512, 128); box('#fffaf0', 512, 960, 512, 12); units(512, 976, 512, 74, 73); box('#b9cacc', 512, 1046, 512, 24); box('#7d8b8f', 512, 1044, 512, 3); box('#8d8a83', 512, 1070, 512, 18);
  for (let i = 0; i < 14; i++) { const l = 520 + rnd() * 490; box(pick(['#2d3a4a', '#6d7378', '#a33a32', '#d8d2c4', '#40382f']), l, 1020, 7, 26); box('#a87b5c', l + 1, 1012, 5, 7); }
  // Made-up advertisements, without names
  ([['#d9355b', '#ffd9a8', 'SALE'], ['#0f6f7d', '#f3e7c9', 'NEW'], ['#f0a51f', '#7a2234', 'EAT'], ['#2c2f6b', '#e79ac0', 'STYLE']] as const).forEach(([back, front, word], i) => {
    const l = 512 + i * 128, g = x.createLinearGradient(l, 1088, l + 128, 1216);
    g.addColorStop(0, back); g.addColorStop(1, front); x.fillStyle = g; x.fillRect(l, 1088, 128, 128);
    x.save(); x.beginPath(); x.rect(l, 1088, 128, 128); x.clip();
    x.fillStyle = front; x.beginPath(); x.arc(l + 78, 1146, 44, 0, 7); x.fill();
    if (i % 2) { x.fillStyle = '#8a5a41'; x.beginPath(); x.ellipse(l + 80, 1138, 13, 18, 0, 0, 7); x.fill(); x.fillStyle = '#221b1a'; x.beginPath(); x.ellipse(l + 80, 1126, 17, 13, 0, 0, 7); x.fill(); x.fillStyle = back; x.beginPath(); x.ellipse(l + 80, 1212, 38, 52, 0, 0, 7); x.fill(); }
    else { x.fillStyle = '#ffffff'; x.beginPath(); x.ellipse(l + 78, 1160, 34, 15, 0, 0, 7); x.fill(); for (let k = 0; k < 9; k++) { x.fillStyle = pick(GOODS); x.beginPath(); x.arc(l + 58 + rnd() * 40, 1142 + rnd() * 14, 8, 0, 7); x.fill(); } }
    say(word, '#ffffff', 34, l + 46, 1112, 84); box('#ffffff', l + 10, 1202, 44, 4);
    x.restore();
  });
  x.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

let made: Promise<THREE.Material> | undefined;
/** The shared material. The sheet is drawn once, when the first of these parts comes near. */
export const sheet = () => (made ??= (document.fonts?.load('800 50px "Bricolage Grotesque Variable"') ?? Promise.resolve([])).catch(() => []).then(() => built(draw())));
