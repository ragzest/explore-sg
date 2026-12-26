import * as THREE from 'three';
import { PLATE_HIGH, plateName, plateWide, WIDE } from './sign-sizes';

const N = 12, S = 128;
/** Arrow heading in degrees for signs that are mostly an arrow, or null for a two-headed one. */
const ARROW: Record<number, number | null> = {
  5005: -90, 5006: 90, 5007: -135, 5011: null, 3006: -90, 3080: 90, 4006: 90, 4028: null, 3035: 0, 3110: -90, 3178: -90, 3109: 90, 3179: 90, 1001: 90, 2007: -40, 2006: 40,
};
const TEXT: Record<number, string> = {
  1004: '50', 1017: '60', 1029: '40', 1019: '70', 1018: '90', 1007: '4.5m', 2031: '4.5m', 2043: 'SLOW', 2035: 'REDUCE\nSPEED\nNOW', 3012: 'P', 3134: 'SCHOOL\nZONE', 3064: 'END\nSCHOOL\nZONE', 3027: 'STRIPS\nAHEAD',
  4004: 'EXCEPT\nAUTHORISED\nVEHICLES', 4007: 'NOT OVER\n2500 kg', 4002: 'OVER\n2500 kg', 4013: 'OVER\n1500 kg', 4150: 'WHEN\nLIGHTS\nFLASH', 3030: 'CONCEALED\nEXIT',
};
const CODES = [
  1014, 4006, 5001, 2043, 3113, 5007, 2036, 3035, 5011, 1003, 5002, 1007, 3005, 5005, 3012, 3439, 3008, 3002, 1004, 3110, 1017, 1008, 4004, 2025, 2056, 3178, 2026, 2035, 4028, 2007, 1029, 3064, 2006, 1011, 1001, 1019, 2053, 2024, 2048, 3006,
  3109, 4007, 5006, 3134, 4002, 3080, 1018, 3027, 2090, 2051, 3114, 4150, 2031, 3179, 4013, 3030,
];
/** Plain signs for the codes that are not drawn one by one. */
const REST = [1000, 2000, 3000, 4000, 5000];
export const cellOf = (code: number) => { const i = CODES.indexOf(code); return i >= 0 ? i : CODES.length + Math.min(4, Math.max(0, Math.floor(code / 1000) - 1)); };
export const cellBox = (i: number): [number, number, number] => [(i % N) / N, 1 - (Math.floor(i / N) + 1) / N, 1 / N];

type Pen = CanvasRenderingContext2D;
function arrow(x: Pen, deg: number | null, size = 34, wide = 11) {
  x.save(); x.translate(64, 64);
  for (const a of deg === null ? [-90, 90] : [deg]) {
    x.save(); x.rotate((a * Math.PI) / 180);
    x.fillRect(-wide / 2, -size * 0.3, wide, size * (deg === null ? 0.3 : 1.15));
    x.beginPath(); x.moveTo(0, -size); x.lineTo(size * 0.62, -size * 0.25); x.lineTo(-size * 0.62, -size * 0.25); x.fill();
    x.restore();
  }
  x.restore();
}
function words(x: Pen, text: string, most = 88) {
  const lines = text.split('\n');
  let size = Math.min(70, 96 / lines.length);
  for (; size > 10; size -= 2) { x.font = `700 ${size}px "Helvetica Neue", Arial, sans-serif`; if (Math.max(...lines.map((l) => x.measureText(l).width)) < most) break; }
  lines.forEach((l, i) => x.fillText(l, 64, 66 + (i - (lines.length - 1) / 2) * size * 1.05));
}
function walker(x: Pen, scale = 1, cx = 64, cy = 64) {
  x.save(); x.translate(cx, cy); x.scale(scale, scale); x.lineCap = x.lineJoin = 'round';
  x.beginPath(); x.arc(2, -28, 7, 0, 7); x.fill();
  x.lineWidth = 9; x.beginPath(); x.moveTo(1, -16); x.lineTo(-1, 6); x.lineTo(12, 30); x.moveTo(-1, 6); x.lineTo(-13, 30); x.stroke();
  x.lineWidth = 6; x.beginPath(); x.moveTo(-14, 0); x.lineTo(0, -14); x.lineTo(13, -2); x.stroke();
  x.restore();
}
const disc = (x: Pen, r: number, fill: string) => { x.fillStyle = fill; x.beginPath(); x.arc(64, 64, r, 0, 7); x.fill(); };
const poly = (x: Pen, p: number[], fill: string) => { x.fillStyle = fill; x.beginPath(); for (let i = 0; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.fill(); };
const plate = (x: Pen, fill: string, y = 4, h = 120, edge = '#fff') => { x.fillStyle = edge; x.beginPath(); x.roundRect(4, y, 120, h, 8); x.fill(); x.fillStyle = fill; x.beginPath(); x.roundRect(8, y + 4, 112, h - 8, 6); x.fill(); };

function paint(x: Pen, code: number) {
  const group = Math.floor(code / 1000), text = TEXT[code], ink = (c: string) => { x.fillStyle = x.strokeStyle = c; };
  if (code === 5001) { const p: number[] = []; for (let i = 0; i < 8; i++) { const a = ((i + 0.5) * Math.PI) / 4; p.push(64 + 62 * Math.cos(a), 64 + 62 * Math.sin(a)); } poly(x, p, '#c3151d'); ink('#fff'); words(x, 'STOP', 96); return; }
  if (code === 5002) { poly(x, [2, 10, 126, 10, 64, 120], '#c3151d'); poly(x, [24, 23, 104, 23, 64, 94], '#fff'); return; }
  if (code === 1003) { disc(x, 62, '#c3151d'); ink('#fff'); x.fillRect(20, 53, 88, 22); return; }
  if (group === 1) {
    disc(x, 62, '#c3151d'); disc(x, 49, code === 1008 ? '#1d4f9c' : '#fff'); ink('#111');
    if (text) { words(x, text, 74); return; }
    if (code === 1014) walker(x, 0.95); else if (code === 1001) arrow(x, 90, 32, 10); else if (code === 1011) { x.fillRect(32, 48, 38, 28); x.fillRect(73, 56, 20, 20); }
    if (code !== 1000) { x.save(); x.translate(64, 64); x.rotate(-Math.PI / 4); ink('#c3151d'); x.fillRect(-6, -52, 12, 104); x.restore(); }
    return;
  }
  if (group === 2) {
    if (code === 2035) { plate(x, '#c3151d'); ink('#fff'); words(x, text); return; }
    poly(x, [64, 6, 126, 118, 2, 118], '#c3151d'); poly(x, [64, 32, 104, 106, 24, 106], '#fff'); ink('#111');
    x.save(); x.translate(0, 16);
    if (text) words(x, text, 58);
    else if (code === 2036 || code === 2053) { x.beginPath(); x.ellipse(64, 82, 28, 15, 0, Math.PI, 0); x.fill(); }
    else if ([2025, 2026, 2090, 2051].includes(code)) walker(x, 0.68, 64, 64);
    else if (code === 2024) { for (const [y, c] of [[42, '#d11'], [58, '#eb0'], [74, '#194']] as const) { x.fillStyle = c; x.beginPath(); x.arc(64, y, 7, 0, 7); x.fill(); } }
    else if (ARROW[code] !== undefined) arrow(x, ARROW[code], 26, 9);
    else { x.fillRect(59, 34, 10, 32); x.beginPath(); x.arc(64, 78, 6, 0, 7); x.fill(); }
    x.restore();
    return;
  }
  if (group === 5) { disc(x, 62, '#fff'); disc(x, 58, '#1d4f9c'); ink('#fff'); arrow(x, ARROW[code] ?? 0, 40, 14); return; }
  if (code === 3113 || code === 4006 || code === 4028) {
    plate(x, '#111', 4, 120, '#111'); ink('#f4c400');
    if (code === 4028) arrow(x, null, 50, 14); else for (const o of code === 3113 ? [0] : [-22, 22]) { x.save(); x.translate(o, 0); x.beginPath(); x.moveTo(40, 22); x.lineTo(66, 22); x.lineTo(92, 64); x.lineTo(66, 106); x.lineTo(40, 106); x.lineTo(66, 64); x.fill(); x.restore(); }
    return;
  }
  if (WIDE.has(code)) { plate(x, '#0d6b3f', 34, 60); ink('#fff'); x.fillRect(52, 46, 58, 9); x.fillRect(52, 62, 44, 9); x.fillRect(52, 76, 50, 6); x.save(); x.translate(-10, 18); x.scale(0.72, 0.72); arrow(x, ARROW[code] ?? 0, 30, 9); x.restore(); return; }
  if (code === 3005 || code === 3439) { plate(x, '#1d4f9c'); poly(x, [64, 18, 112, 108, 16, 108], '#fff'); ink('#111'); walker(x, 0.82, 64, 74); return; }
  if (code === 3002) { plate(x, '#1d4f9c'); ink('#fff'); x.fillRect(56, 44, 16, 68); x.fillStyle = '#c3151d'; x.fillRect(32, 24, 64, 20); return; }
  if (code === 3008) { plate(x, '#1d4f9c'); ink('#fff'); x.lineWidth = 13; x.beginPath(); x.moveTo(86, 106); x.lineTo(86, 54); x.arc(64, 54, 22, 0, Math.PI, true); x.lineTo(42, 72); x.stroke(); x.beginPath(); x.moveTo(42, 100); x.lineTo(22, 70); x.lineTo(62, 70); x.fill(); return; }
  if (group === 4) { plate(x, '#fff', 34, 60, '#111'); ink('#111'); if (text) words(x, text, 104); else { x.fillRect(24, 52, 80, 7); x.fillRect(24, 68, 60, 7); } return; }
  plate(x, code === 3134 || code === 3064 ? '#c3151d' : '#1d4f9c'); ink('#fff');
  if (text) words(x, text); else if (ARROW[code] !== undefined) arrow(x, ARROW[code], 44, 14); else { x.fillRect(26, 40, 76, 9); x.fillRect(26, 60, 60, 9); x.fillRect(26, 80, 68, 9); }
}

export function iconAtlas() {
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = c.height = N * S;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  [...CODES, ...REST].forEach((code, i) => { x.save(); x.translate((i % N) * S, Math.floor(i / N) * S); x.beginPath(); x.rect(0, 0, S, S); x.clip(); paint(x, code); x.restore(); });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const CELL_W = 341, CELL_H = 48;
export const CELL_ASPECT = CELL_W / CELL_H;
/** White lettering for one tile: street names, and the words painted on its roads. */
export function textAtlas(names: string[]) {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, cols = 3, W = CELL_W, H = CELL_H, rows = Math.max(1, Math.ceil(names.length / cols));
  c.width = 1024; c.height = rows * H;
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = x.strokeStyle = '#fff'; x.font = '700 38px "Helvetica Neue", Arial, sans-serif';
  names.forEach((n, i) => {
    const cx = ((i % cols) + 0.5) * W, cy = (Math.floor(i / cols) + 0.5) * H, w = x.measureText(n).width, painted = n === n.toUpperCase() && n !== '';
    x.save(); x.translate(cx, cy);
    if (n === 'LOOK') { x.font = '700 30px Arial'; x.fillText('← LOOK →', 0, 2, W - 8); }
    // Words on the road fill the cell; their true proportions come from the quad
    else if (painted) { x.scale((W - 10) / Math.max(w, 1), 1.2); x.fillText(n, 0, 2); }
    else {
      const text = plateName(n), room = (plateWide(n) / PLATE_HIGH) * H - 26;
      x.font = '700 31px "Helvetica Neue", Arial, sans-serif'; x.letterSpacing = '1px';
      x.scale(Math.min(1, room / Math.max(x.measureText(text).width, 1)), 1); x.fillText(text, 0, 2); x.letterSpacing = '0px';
    }
    x.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return { map: t, box: (i: number): [number, number, number, number] => [((i % cols) * W) / 1024, 1 - (Math.floor(i / cols) + 1) / rows, W / 1024, 1 / rows] };
}
