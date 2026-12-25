import * as THREE from 'three';
import type { Uv } from '../build';

/** One picture for the whole part, drawn on first use: court lines at their official sizes, rubber floors, sand, a notice and mosaic tiles. */
const S = 2048;
type Px = readonly [number, number, number, number];
const uv = ([x, y, w, h]: Px): Uv => [(x + 1) / S, 1 - (y + h - 1) / S, (x + w - 1) / S, 1 - (y + 1) / S];
const PX = {
  basket: [2, 2, 1024, 549], tennis: [1030, 2, 1016, 469], futsal: [2, 560, 1024, 539], volley: [1032, 560, 500, 250], badminton: [1540, 560, 504, 229],
  worn: [1032, 820, 256, 256], sand: [2, 1624, 400, 400], sign: [412, 1624, 256, 340], tiles: [680, 1624, 256, 256],
} satisfies Record<string, Px>;
const RUBBER: Px[] = [0, 1, 2, 3].map((i) => [i * 512 + 2, 1108, 506, 506] as const);
export const UV = Object.fromEntries(Object.entries(PX).map(([k, v]) => [k, uv(v as Px)])) as unknown as Record<keyof typeof PX, Uv>;
export const FLOORS: Uv[] = [...RUBBER.map(uv), UV.sand];

type C = CanvasRenderingContext2D;
let seed = 7;
const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
/** Grain, scuffs and faded patches over a freshly painted area. */
function wear(x: C, [l, t, w, h]: Px, grain: number, marks: number) {
  for (let i = 0; i < w * h * grain; i++) { x.fillStyle = chance() < 0.5 ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.08)'; const s = 1 + chance() * 1.4; x.fillRect(l + chance() * (w - s), t + chance() * (h - s), s, s); }
  for (let i = 0; i < marks; i++) {
    const r = 12 + chance() * 60, a = l + chance() * w, b = t + chance() * h, g = x.createRadialGradient(a, b, 0, a, b, r), c = chance() < 0.55 ? '20,18,14' : '235,232,220';
    g.addColorStop(0, `rgba(${c},.10)`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(Math.max(l, a - r), Math.max(t, b - r), Math.min(l + w, a + r) - Math.max(l, a - r), Math.min(t + h, b + r) - Math.max(t, b - r));
  }
}
/** Draws a court in metres from its middle, x along it. */
function court(x: C, p: Px, long: number, wide: number, base: string, line: number, draw: (rect: (a: number, b: number, w: number, h: number) => void) => void) {
  x.save(); x.beginPath(); x.rect(...p); x.clip(); x.fillStyle = base; x.fillRect(...p);
  x.save(); x.translate(p[0] + p[2] / 2, p[1] + p[3] / 2); x.scale(p[2] / long, p[3] / wide); x.strokeStyle = '#e9e8e0'; x.lineWidth = line;
  draw((a, b, w, h) => x.strokeRect(a, b, w, h));
  x.lineWidth = line; x.strokeRect(-long / 2 + line / 2, -wide / 2 + line / 2, long - line, wide - line);
  x.restore(); wear(x, p, 0.12, 60); x.restore();
}

export function atlas() {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d')!, arc = (a: number, b: number, r: number, from = 0, to = 7) => { x.beginPath(); x.arc(a, b, r, from, to); x.stroke(); }, seg = (...v: number[]) => { x.beginPath(); x.moveTo(v[0], v[1]); x.lineTo(v[2], v[3]); x.stroke(); };
  x.fillStyle = '#8a8a86'; x.fillRect(0, 0, S, S);
  court(x, PX.basket, 28, 15, '#5f8a74', 0.06, (rect) => {
    for (const s of [-1, 1]) {
      x.fillStyle = '#b0685a'; x.fillRect(s > 0 ? 8.2 : -14, -2.45, 5.8, 4.9); rect(s > 0 ? 8.2 : -14, -2.45, 5.8, 4.9);
      arc(s * 8.2, 0, 1.8, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2);
      const turn = Math.asin(6.6 / 6.75); // the three-point arc meets straight lines 90 cm from the sides
      for (const y of [-6.6, 6.6]) seg(s * 14, y, s * (12.425 - 6.75 * Math.cos(turn)), y);
      arc(s * 12.425, 0, 6.75, s > 0 ? Math.PI - turn : -turn, s > 0 ? Math.PI + turn : turn);
      arc(s * 12.425, 0, 1.25, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2);
    }
    seg(0, -7.5, 0, 7.5); arc(0, 0, 1.8);
  });
  court(x, PX.tennis, 23.77, 10.97, '#5580a3', 0.07, () => { for (const y of [-4.115, 4.115]) seg(-11.885, y, 11.885, y); for (const v of [-6.4, 6.4]) seg(v, -4.115, v, 4.115); seg(-6.4, 0, 6.4, 0); for (const s of [-1, 1]) seg(s * 11.885, 0, s * 11.7, 0); });
  court(x, PX.futsal, 38, 20, '#6b9170', 0.09, () => { seg(0, -10, 0, 10); arc(0, 0, 3); for (const s of [-1, 1]) { const a = s > 0 ? Math.PI : 0; arc(s * 19, -1.5, 6, s > 0 ? a : -Math.PI / 2, s > 0 ? a + Math.PI / 2 : 0); arc(s * 19, 1.5, 6, s > 0 ? Math.PI / 2 : 0, s > 0 ? a : Math.PI / 2); seg(s * 13, -1.5, s * 13, 1.5); } });
  court(x, PX.volley, 18, 9, '#b57a5a', 0.06, () => { for (const v of [-3, 0, 3]) seg(v, -4.5, v, 4.5); });
  court(x, PX.badminton, 13.4, 6.1, '#5a8f74', 0.05, () => { for (const y of [-2.59, 2.59]) seg(-6.7, y, 6.7, y); for (const s of [-1, 1]) { seg(s * 1.98, -3.05, s * 1.98, 3.05); seg(s * 5.94, -3.05, s * 5.94, 3.05); seg(s * 1.98, 0, s * 6.7, 0); } });
  const fill = (p: Px, colour: string) => { x.fillStyle = colour; x.fillRect(p[0] - 2, p[1] - 2, p[2] + 4, p[3] + 4); };
  fill(PX.worn, '#d6d6d2'); wear(x, PX.worn, 0.25, 40);
  // Poured rubber: rounded shapes in a second and third colour. Tiles are mirrored, so shapes go on across the edge
  const inks = [['#bd7462', '#dcb27c', '#97a5ae'], ['#6a90b0', '#a0c0cd', '#dcc487'], ['#739a79', '#b1c68a', '#d0a57a'], ['#868f95', '#a9b2b6', '#82aaa6']];
  RUBBER.forEach((p, i) => {
    x.save(); x.beginPath(); x.rect(p[0] - 2, p[1] - 2, p[2] + 4, p[3] + 4); x.clip(); fill(p, inks[i][0]);
    for (const [k, n] of [[1, 3], [2, 2]] as const) for (let j = 0; j < n; j++) {
      const a = p[0] + chance() * p[2], b = p[1] + chance() * p[3], r = 50 + chance() * 80; x.fillStyle = inks[i][k]; x.beginPath();
      for (let s = 0; s <= 40; s++) { const t = (s / 40) * Math.PI * 2, q = r * (1 + 0.22 * Math.sin(2 * t + j) + 0.12 * Math.sin(3 * t + i)); x.lineTo(a + Math.cos(t) * q, b + Math.sin(t) * q); }
      x.fill();
    }
    wear(x, p, 0.4, 25); x.restore();
  });
  fill(PX.sand, '#d2ba8a'); wear(x, PX.sand, 0.5, 90);
  // A notice with house rules, in shapes: too small to read from a bicycle
  const [l, t, w] = PX.sign; fill(PX.sign, '#f3f1ea'); x.fillStyle = '#2b6a57'; x.fillRect(l - 2, t - 2, w + 4, 62);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 32px "Bricolage Grotesque Variable", Arial, sans-serif'; x.fillText('PLAY SAFE', l + w / 2, t + 31);
  for (let i = 0; i < 3; i++) { x.fillStyle = '#c23b2e'; x.beginPath(); x.arc(l + 46 + i * 82, t + 112, 28, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(l + 46 + i * 82, t + 112, 20, 0, 7); x.fill(); x.strokeStyle = '#c23b2e'; x.lineWidth = 6; seg(l + 32 + i * 82, t + 98, l + 60 + i * 82, t + 126); }
  x.fillStyle = '#4b5054'; for (let i = 0; i < 9; i++) x.fillRect(l + 20, t + 164 + i * 18, (w - 40) * (0.6 + chance() * 0.4), 6);
  fill(PX.tiles, '#8d8577');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { const v = 205 + chance() * 50; x.fillStyle = `rgb(${v},${v},${v * 0.98})`; x.fillRect(PX.tiles[0] + i * 16 + 1, PX.tiles[1] + j * 16 + 1, 14, 14); }
  // The corner that plain colours use
  x.fillStyle = '#fff'; x.fillRect(0, S - 12, 12, 12);
  const m = new THREE.CanvasTexture(c); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 8;
  return m;
}
