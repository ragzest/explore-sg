import * as THREE from 'three';

/** One 1024 px sheet, 4 by 4 pictures, painted once in code. The order is used by species.ts. */
export const CELL = { FINE: 0, BROAD: 1, GLOSSY: 2, DROOP: 3, YELLOW: 4, PINK: 5, FROND: 6, NEEDLE: 7, MANGROVE: 8, FOREST: 9, BARK: 10, LIGHT: 11, RINGS: 12 } as const;
const N = 1024, S = N / 4;

const random = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export { random };

interface Spray { leaves: number; long: number; wide: number; hue: [number, number]; sat: number; light: [number, number]; twigs: number; droop?: number; flowers?: { n: number; colours: string[]; size: number } }
const SPRAYS: Record<number, Spray> = {
  [CELL.FINE]: { leaves: 1500, long: 8, wide: 3.4, hue: [84, 104], sat: 46, light: [17, 40], twigs: 15 },
  [CELL.BROAD]: { leaves: 420, long: 18, wide: 8, hue: [88, 112], sat: 42, light: [15, 38], twigs: 11 },
  [CELL.GLOSSY]: { leaves: 300, long: 23, wide: 10, hue: [96, 122], sat: 40, light: [12, 34], twigs: 9 },
  [CELL.DROOP]: { leaves: 560, long: 15, wide: 7, hue: [78, 100], sat: 50, light: [18, 42], twigs: 12, droop: 0.9 },
  [CELL.YELLOW]: { leaves: 700, long: 9, wide: 4, hue: [82, 100], sat: 46, light: [18, 38], twigs: 11, flowers: { n: 230, colours: ['#e9b91c', '#f4cf3a', '#d9a010', '#f8de6a'], size: 5.5 } },
  [CELL.PINK]: { leaves: 170, long: 14, wide: 7, hue: [88, 106], sat: 38, light: [22, 40], twigs: 11, flowers: { n: 520, colours: ['#e7a9c4', '#f3cadb', '#d987ac', '#faE3ec'], size: 6.5 } },
  [CELL.MANGROVE]: { leaves: 380, long: 17, wide: 8.5, hue: [80, 98], sat: 38, light: [17, 40], twigs: 9 },
  [CELL.FOREST]: { leaves: 760, long: 12, wide: 6, hue: [90, 124], sat: 38, light: [11, 33], twigs: 13 },
  [CELL.LIGHT]: { leaves: 480, long: 15, wide: 6.5, hue: [74, 94], sat: 50, light: [24, 48], twigs: 11 },
};

/** A clump of twigs seen from outside the crown: dark leaves first, sunlit ones on top. */
function spray(c: CanvasRenderingContext2D, o: Spray, r: () => number) {
  const m = S / 2, reach = S * 0.45, tips: [number, number, number][] = [];
  c.lineCap = 'round';
  for (let i = 0; i < o.twigs; i++) {
    const a = ((i + r() * 0.8) / o.twigs) * Math.PI * 2, l = reach * (0.55 + 0.42 * r()), bend = (r() - 0.5) * 0.7;
    const x = m + Math.cos(a) * l, y = m + Math.sin(a) * l * 0.96 + (o.droop ?? 0) * l * 0.12;
    c.strokeStyle = 'rgb(74,62,42)'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(m, m); c.quadraticCurveTo(m + Math.cos(a + bend) * l * 0.5, m + Math.sin(a + bend) * l * 0.5, x, y); c.stroke();
    tips.push([x, y, a]);
  }
  const place = (inner: number): [number, number, number] => {
    const [x, y, a] = tips[Math.floor(r() * tips.length)], t = inner + (1 - inner) * Math.sqrt(r()), w = reach * 0.3 * (1.15 - 0.5 * t);
    return [m + (x - m) * t + (r() + r() - 1) * w, m + (y - m) * t + (r() + r() - 1) * w, a];
  };
  for (let i = 0; i < o.leaves; i++) {
    const [x, y, a] = place(0.12), k = i / o.leaves, up = 1 - y / S;
    if (Math.hypot(x - m, y - m) > S * 0.475) continue;
    const L = o.light[0] + (o.light[1] - o.light[0]) * Math.min(1, 0.72 * k + 0.2 * up + 0.24 * (r() - 0.4));
    c.save(); c.translate(x, y);
    c.rotate((o.droop ? a * 0.4 + Math.PI / 2 * 0.6 : a) + (r() - 0.5) * 2.1);
    const l = o.long * (0.65 + 0.6 * r()), w = o.wide * (0.6 + 0.6 * r());
    c.fillStyle = `hsl(${o.hue[0] + (o.hue[1] - o.hue[0]) * r()} ${o.sat + 10 * r()}% ${L}%)`;
    c.beginPath(); c.moveTo(-l / 2, 0); c.quadraticCurveTo(0, -w, l / 2, 0); c.quadraticCurveTo(0, w, -l / 2, 0); c.fill();
    if (o.long > 13) { c.strokeStyle = `hsl(${o.hue[0]} 40% ${L + 7}% / .55)`; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-l / 2, 0); c.lineTo(l / 2, 0); c.stroke(); }
    c.restore();
  }
  for (let i = 0; i < (o.flowers?.n ?? 0); i++) {
    const [x, y] = place(0.35), f = o.flowers!;
    if (Math.hypot(x - m, y - m) > S * 0.47) continue;
    c.fillStyle = f.colours[Math.floor(r() * f.colours.length)];
    c.beginPath(); c.ellipse(x, y, f.size * (0.5 + 0.6 * r()), f.size * (0.4 + 0.5 * r()), r() * 3, 0, 7); c.fill();
  }
}
/** A palm leaf, base at the left edge and tip at the right. */
function frond(c: CanvasRenderingContext2D, r: () => number) {
  for (const layer of [0, 1]) for (let i = 0; i < 74; i++) for (const s of [-1, 1]) {
    const t = (i + r() * 0.6) / 74, x = 6 + t * (S - 30), l = S * 0.46 * Math.sin(Math.PI * Math.min(1, 0.16 + 0.86 * t)) * (0.8 + 0.2 * r()), lean = 0.5 + 0.45 * t;
    c.fillStyle = `hsl(${84 + 18 * r()} ${40 + 8 * r()}% ${(layer ? 25 : 16) + 13 * r()}%)`;
    c.beginPath(); c.moveTo(x - 2, S / 2); c.quadraticCurveTo(x + l * lean * 0.45, S / 2 + s * l * 0.62, x + l * lean, S / 2 + s * l); c.quadraticCurveTo(x + l * lean * 0.62, S / 2 + s * l * 0.5, x + 3.4, S / 2); c.fill();
  }
  c.strokeStyle = '#8d9150'; c.lineWidth = 3.6; c.beginPath(); c.moveTo(0, S / 2); c.lineTo(S - 14, S / 2); c.stroke();
}
function needles(c: CanvasRenderingContext2D, r: () => number) {
  for (let i = 0; i < 900; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * S * 0.36, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d * 0.8, l = 16 + 24 * r(), b = Math.PI / 2 + (r() - 0.5) * 1.6;
    c.strokeStyle = `hsl(${92 + 22 * r()} ${24 + 10 * r()}% ${14 + 22 * (i / 900) + 6 * r()}%)`; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l * 0.9); c.stroke();
  }
}
/** Neutral grey, coloured per species. It repeats from left to right and from top to bottom. */
function bark(c: CanvasRenderingContext2D, r: () => number) {
  c.fillStyle = '#c4c4c4'; c.fillRect(0, 0, S, S);
  // Every mark is drawn again past each edge, so that no seam shows
  const mark = (x: number, y: number, draw: (x: number, y: number) => void) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) draw(x + dx, y + dy); };
  for (let i = 0; i < 260; i++) { const v = 150 + 100 * r(), w = 8 + 26 * r(), h = 14 + 44 * r(); mark(r() * S, r() * S, (x, y) => { c.fillStyle = `rgba(${v},${v},${v * 0.97},.2)`; c.beginPath(); c.ellipse(x, y, w, h, 0, 0, 7); c.fill(); }); }
  // Fissures: a dark crack with a lit edge beside it
  for (let i = 0; i < 150; i++) {
    const l = 26 + 60 * r(), a = (r() - 0.5) * 12, b = (r() - 0.5) * 12, w = 1.4 + 3 * r();
    mark(r() * S, r() * S, (x, y) => {
      for (const [dx, colour, k] of [[1.6, 'rgba(236,232,224,.5)', 0.8], [0, 'rgba(58,52,46,.62)', 1]] as [number, string, number][]) {
        c.strokeStyle = colour; c.lineWidth = w * k; c.lineCap = 'round';
        c.beginPath(); c.moveTo(x + dx, y); c.bezierCurveTo(x + dx + a, y + l / 3, x + dx + b, y + (2 * l) / 3, x + dx + a * 0.4, y + l); c.stroke();
      }
    });
  }
  for (let i = 0; i < 46; i++) { const w = 3 + 10 * r(), h = 3 + 8 * r(); mark(r() * S, r() * S, (x, y) => { c.fillStyle = r() < 0.5 ? 'rgba(214,226,200,.4)' : 'rgba(120,138,98,.3)'; c.beginPath(); c.ellipse(x, y, w, h, 0, 0, 7); c.fill(); }); } // lichen
}
/** A palm trunk, ringed where old leaves fell. */
function rings(c: CanvasRenderingContext2D, r: () => number) {
  c.fillStyle = '#cfccc4'; c.fillRect(0, 0, S, S);
  for (let i = 0; i < 500; i++) { const v = 120 + 120 * r(); c.fillStyle = `rgba(${v},${v},${v},.22)`; c.fillRect(r() * S, r() * S, 1 + 2 * r(), 8 + 22 * r()); }
  for (let k = 0; k < 8; k++) { const y = (k + 0.5) * (S / 8); c.fillStyle = 'rgba(70,62,52,.5)'; c.fillRect(0, y, S, 4); c.fillStyle = 'rgba(245,242,232,.4)'; c.fillRect(0, y + 4, S, 3); }
}

let made: THREE.Texture | undefined;
/** Shared by everything that grows. */
export const leafSheet = () => (made ??= paint());
function paint() {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  for (let k = 0; k < 16; k++) {
    g.save(); g.beginPath(); g.rect((k % 4) * S, Math.floor(k / 4) * S, S, S); g.clip(); g.translate((k % 4) * S, Math.floor(k / 4) * S);
    const r = random(k * 977 + 5);
    if (SPRAYS[k]) spray(g, SPRAYS[k], r); else if (k === CELL.FROND) frond(g, r); else if (k === CELL.NEEDLE) needles(g, r); else if (k === CELL.BARK) bark(g, r); else if (k === CELL.RINGS) rings(g, r);
    g.restore();
  }
  // Give clear pixels the colour of leaves, or smaller mip levels get pale edges
  const px = g.getImageData(0, 0, N, N), d = px.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 52; d[i + 1] = 72; d[i + 2] = 30; }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
