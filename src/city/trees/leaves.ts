import * as THREE from 'three';

/** One sheet of 4 by 4 pictures, painted once in code, apart from the scanned bark. The order is used by species.ts. */
export const CELL = { FINE: 0, BROAD: 1, GLOSSY: 2, DROOP: 3, YELLOW: 4, PINK: 5, FROND: 6, NEEDLE: 7, MANGROVE: 8, FOREST: 9, BARK: 10, LIGHT: 11, RINGS: 12, GRASS: 13, BLADE: 14, BLOOM: 15 } as const;
const S = 256; // the unit the pictures are painted in, whatever the size of the sheet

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
/** Blades of cut grass from one root at the bottom edge, some of them dry, with a few round leaves of the weeds that grow between them. */
function grass(c: CanvasRenderingContext2D, r: () => number) {
  for (let i = 0; i < 95; i++) {
    const x = S * (0.5 + (r() - 0.5) * 0.62), lean = (x - S / 2) * 0.75 + (r() - 0.5) * 95, h = S * (0.35 + 0.58 * r()) * (1 - Math.abs(x / S - 0.5)), w = 4 + 4.5 * r(), dry = r() < 0.12;
    c.fillStyle = dry ? `hsl(${48 + 10 * r()} 42% ${34 + 14 * r()}%)` : `hsl(${78 + 20 * r()} ${46 + 12 * r()}% ${17 + 23 * (i / 95) + 6 * r()}%)`;
    c.beginPath(); c.moveTo(x - w / 2, S); c.quadraticCurveTo(x + lean * 0.2 - w / 2, S - h * 0.6, x + lean, S - h); c.quadraticCurveTo(x + lean * 0.2 + w / 2, S - h * 0.55, x + w / 2, S); c.fill();
  }
  for (let i = 0; i < 16; i++) { c.fillStyle = `hsl(${88 + 16 * r()} 44% ${24 + 14 * r()}%)`; c.beginPath(); c.ellipse(S * (0.2 + 0.6 * r()), S * (0.72 + 0.24 * r()), 11, 7, r() * 3, 0, 7); c.fill(); }
}
/** One long leaf with a rib down its middle, base at the left. Pale, because every plant gives it its own colour. */
function blade(c: CanvasRenderingContext2D, r: () => number) {
  const m = S / 2, half = (t: number) => S * 0.46 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.05 + 0.95 * Math.pow(t, 0.72))), 0.62);
  c.beginPath(); c.moveTo(0, m - 6);
  for (let i = 0; i <= 40; i++) c.lineTo((i / 40) * S, m - half(i / 40));
  for (let i = 40; i >= 0; i--) c.lineTo((i / 40) * S, m + half(i / 40));
  c.closePath(); c.save(); c.clip();
  const g = c.createLinearGradient(0, 0, 0, S); g.addColorStop(0, '#93a56b'); g.addColorStop(0.47, '#aebd84'); g.addColorStop(0.5, '#7f9358'); g.addColorStop(1, '#a4b57b');
  c.fillStyle = g; c.fillRect(0, 0, S, S);
  for (let i = 0; i < 80; i++) for (const s of [-1, 1]) { const x = (i / 80) * S * 1.1 - 14; c.strokeStyle = r() < 0.5 ? 'rgb(120 138 82 / .55)' : 'rgb(196 208 158 / .4)'; c.lineWidth = 1 + 1.6 * r(); c.beginPath(); c.moveTo(x, m); c.quadraticCurveTo(x + 16, m + s * S * 0.24, x + 44, m + s * S * 0.5); c.stroke(); }
  c.fillStyle = 'rgb(150 120 60 / .4)'; for (let i = 0; i < 7; i++) { c.beginPath(); c.ellipse(S * r(), S * r(), 3 + 7 * r(), 2 + 4 * r(), 0, 0, 7); c.fill(); }
  c.restore();
  c.strokeStyle = '#dde3bd'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, m); c.lineTo(S * 0.93, m); c.stroke();
}
/** A round head of small flowers with four petals, pale for the same reason. */
function bloom(c: CanvasRenderingContext2D, r: () => number) {
  for (let i = 0; i < 74; i++) {
    const a = i * 2.39996, d = Math.sqrt((74 - i) / 74) * S * 0.38, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d, l = 150 + 90 * (i / 74) + 15 * r(), k = r() * 1.6, z = 15 + 5 * r();
    c.fillStyle = `rgb(${l} ${l} ${l})`;
    for (let j = 0; j < 4; j++) { const w = k + j * 1.5708; c.beginPath(); c.ellipse(x + Math.cos(w) * z * 0.62, y + Math.sin(w) * z * 0.62, z * 0.62, z * 0.36, w, 0, 7); c.fill(); }
    c.fillStyle = `rgb(${l * 0.6} ${l * 0.55} ${l * 0.45})`; c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.fill();
  }
}
let made: Promise<THREE.Texture> | undefined;
/** Shared by everything that grows. `lite` halves its size for phones and slow computers. */
export const leafSheet = (lite = false) => (made ??= new THREE.ImageLoader().loadAsync(new URL('./bark.webp', import.meta.url).href).catch(() => null).then((scans) => paint(scans, lite ? 1 : 2)));
function paint(scans: HTMLImageElement | null, sharp: number) {
  const c = document.createElement('canvas'), N = (c.width = c.height = 4 * S * sharp), g = c.getContext('2d')!;
  g.scale(sharp, sharp);
  for (let k = 0; k < 16; k++) {
    g.save(); g.beginPath(); g.rect((k % 4) * S, Math.floor(k / 4) * S, S, S); g.clip(); g.translate((k % 4) * S, Math.floor(k / 4) * S);
    const r = random(k * 977 + 5);
    if (SPRAYS[k]) spray(g, SPRAYS[k], r); else if (k === CELL.FROND) frond(g, r); else if (k === CELL.NEEDLE) needles(g, r);
    else if (k === CELL.GRASS) grass(g, r); else if (k === CELL.BLADE) blade(g, r); else if (k === CELL.BLOOM) bloom(g, r);
    else if (k === CELL.BARK || k === CELL.RINGS) {
      // Neutral grey, coloured per species. Plain grey if the scans did not arrive
      g.fillStyle = '#b0b0b0'; g.fillRect(0, 0, S, S);
      if (scans) g.drawImage(scans, k === CELL.RINGS ? scans.width / 2 : 0, 0, scans.width / 2, scans.height, 0, 0, S, S);
    }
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
