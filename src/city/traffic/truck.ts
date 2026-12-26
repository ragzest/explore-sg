import * as THREE from 'three';
import { hull } from './heavy';
import { DARK, DO, PAINT, box, detail, limb, look, pebble, type Look } from './shapes';

/**
 * Lorry cabs, and the lettering that differs from one vehicle to the next. Both are painted on a strip of the sheet that the
 * cars use, right below them. Windows are cut out of the paint, so a driver shows behind the glass.
 */
/** Pixels of the car part of the sheet above this strip, and the height of the strip. */
export const ABOVE = 3072, STRIP = 384;
const WIDE = 2048, PX = 160, PAD = 6;
/** A cab: half its width, its floor and roof, its length, and where its wheel stands behind the front. `at` is where its pictures start. */
interface Cab { W: number; y0: number; top: number; long: number; wheel: number; r: number; at: number; big: boolean }
const HEAVY: Cab = { W: 1.13, y0: 0.55, top: 2.78, long: 1.75, wheel: 1.0, r: 0.5, at: PAD, big: true }, LIGHT: Cab = { W: 0.93, y0: 0.42, top: 2.2, long: 1.65, wheel: 0.9, r: 0.4, at: PAD * 3 + (2.26 + 1.75) * PX, big: false };
const sideAt = (c: Cab) => c.at + 2 * c.W * PX + PAD;
const spot = (x: number, y: number) => [x / WIDE, 1 - (ABOVE + y) / (ABOVE + STRIP)];
const low = STRIP - PAD;

/** Lettering in eight versions, one below the other: the names on box lorries, and the yellow plates behind motorcycles. */
const NAMES = ['HUP SENG MOVERS', 'KIM LEE HARDWARE', 'FRESH VEGETABLES', 'SENG HENG TRADING', 'AIRCON & ELECTRICAL', 'TROPICAL SEAFOOD', 'LIAN HUAT TILES', 'EASTERN LAUNDRY'];
const EACH = 47, TEXT = { names: [1300, 480], plates: [1300 + 480 + PAD, 96] } as const;
/** In the shader: a skin beyond 1.5 is lettering, and the shade of the vehicle picks the version. */
export const VERSION = /* glsl */ `if (aSkin.x > 1.5) vSkin = aSkin - vec2(2., floor(fract(aLook.r * 977. + aLook.g * 613.) * ${NAMES.length}.) * ${(EACH / (ABOVE + STRIP)).toFixed(7)});`;
/** A panel whose lettering differs from vehicle to vehicle. */
export function lettering(kind: keyof typeof TEXT, w: number, h: number, x: number, y: number, f: number, side: 'left' | 'right' | 'back', lean = 0) {
  const g = new THREE.PlaneGeometry(w, h).toNonIndexed(), uv = g.getAttribute('uv'), skin = new Float32Array(uv.count * 2), [from, wide] = TEXT[kind];
  for (let i = 0; i < uv.count; i++) { const [u, v] = spot(from + uv.getX(i) * wide, 2 + (1 - uv.getY(i)) * (EACH - 4)); skin.set([u + 2, v], i * 2); }
  g.setAttribute('aSkin', new THREE.BufferAttribute(skin, 2));
  return look(g.rotateX(-lean).rotateY({ back: 0, right: Math.PI / 2, left: -Math.PI / 2 }[side]).translate(x, y, -f), PAINT);
}

/** Heights of the sill and the top of the windows. */
const windows = (c: Cab) => { const tall = c.top - c.y0; return [c.y0 + tall * (c.big ? 0.5 : 0.49), c.y0 + tall * 0.86] as const; };

/** The cab of a lorry with its front at `F`, upright over the front wheels. */
export function cab(F: number, big: boolean, colour: Look = PAINT) {
  const c = big ? HEAVY : LIGHT, { W, y0, top } = c, fine = detail.fine, [sill, head] = windows(c), B = F - c.long, skin: number[] = [], out: THREE.BufferGeometry[] = [];
  const g = hull({
    F, B, W, rf: 0.2, rb: 0.07, bow: 0.08, along: fine ? [F - 0.5, F - 0.9, F - 1.3] : [], y: fine ? [y0, y0 + 0.2, y0 + 0.5, sill, (sill + head) / 2, head, top - 0.14, top - 0.05, top] : [y0, sill, head, top - 0.08, top],
    lean: big ? [[y0, 0.03], [y0 + 0.2, 0], [sill, 0.01], [head, 0.12], [top - 0.14, 0.17], [top, 0.32]] : [[y0, 0.02], [y0 + 0.2, 0], [sill - 0.1, 0.03], [sill, 0.06], [head, 0.24], [top - 0.14, 0.3], [top, 0.46]],
    inward: [[y0, 0], [sill, 0.01], [head, 0.055], [top - 0.14, 0.085], [top - 0.05, 0.13], [top, 0.23]], skin: () => colour, roof: colour,
    wear: (side, x, y, f) => { const [u, v] = side === 'front' ? spot(c.at + (x + W) * PX, low - (y - y0) * PX) : side === 'back' ? [-1, -1] : spot(sideAt(c) + Math.min(c.long, Math.max(0, F - f)) * PX, low - (y - y0) * PX); skin.push(u, v); },
  }), all = new Float32Array(g.getAttribute('position').count * 2).fill(-1);
  all.set(skin); g.setAttribute('aSkin', new THREE.BufferAttribute(all, 2));
  if (fine) {
    // Behind the windows: the floor, the back wall, three seats and the driver, on the right
    const inner: Look = ['#26292c'], cloth: Look = ['#3a3e42'], shirt: Look = ['#5d6f86', 7], face: Look = ['#8a5f43', 7], hair: Look = ['#15110e', 7], s = F - 0.95, y = sill - 0.12;
    out.push(box(W * 1.86, 0.03, c.long - 0.3, 0, sill - 0.35, (F + B) / 2, inner), box(W * 1.8, head - sill + 0.42, 0.03, 0, (sill + head) / 2 - 0.13, B + 0.09, inner), pebble(W * 1.8, 0.26, 0.42, 0, sill - 0.1, F - 0.32, inner));
    for (const x of [-0.5, 0, 0.5]) out.push(pebble(0.44, 0.6, 0.14, x * W * 0.98, y + 0.18, s - 0.22, cloth));
    out.push(look(new THREE.CapsuleGeometry(0.16, 0.3, 2, 8).scale(1.25, 1, 0.8).translate(W * 0.49, y + 0.18, -(s - 0.04)), shirt), pebble(0.17, 0.24, 0.2, W * 0.49, y + 0.56, s, face), pebble(0.19, 0.16, 0.21, W * 0.49, y + 0.63, s - 0.02, hair), look(new THREE.TorusGeometry(0.2, 0.016, 5, 14).rotateX(-0.85).translate(W * 0.49, sill + 0.02, -(F - 0.55)), DARK));
    for (const d of [1, -1]) out.push(limb([W * 0.49 + d * 0.2, y + 0.36, s], [W * 0.49 + d * 0.17, sill + 0.04, F - 0.57], 0.04, face));
  }
  out.push(g);
  // Mirrors on their brackets, a visor over the windscreen, wipers, steps
  const tall = big ? 0.46 : 0.34, my = sill + tall * 0.62, mx = W + 0.17, mf = F - 0.12;
  for (const s of [1, -1]) {
    out.push(...(fine ? [pebble(0.2, tall, 0.11, s * mx, my, mf, DARK), pebble(0.16, tall * 0.8, 0.02, s * mx, my, mf - 0.055, ['#aab6c0', DO.glass]), limb([s * mx, my + tall * 0.44, mf], [s * (W - 0.06), my + tall * 0.5, mf - 0.18], 0.017, DARK), limb([s * mx, my - tall * 0.44, mf], [s * (W - 0.02), my - tall * 0.5, mf - 0.18], 0.017, DARK)] : [box(0.18, tall, 0.1, s * mx, my, mf, DARK), box(0.24, 0.05, 0.05, s * (W + 0.02), my, mf - 0.05, DARK)]));
    if (fine && big) out.push(pebble(0.2, 0.2, 0.1, s * mx, my - tall * 0.78, mf, DARK), box(0.05, 0.05, 0.34, s * (W - 0.02), y0 + 0.02, F - 0.36, ['#8a8d8e']));
    if (fine) out.push(limb([s * W * 0.62, sill + 0.03, F + (big ? 0.03 : 0.005)], [s * W * 0.62 - 0.55, sill + 0.09, F + (big ? 0.055 : 0.03)], 0.01, DARK));
  }
  if (big) out.push(fine ? pebble(W * 1.72, 0.1, 0.2, 0, head + 0.09, F - 0.02, ['#15181a']) : box(W * 1.7, 0.08, 0.14, 0, head + 0.09, F - 0.05, ['#15181a']), box(W * 1.86, 0.17, 0.12, 0, y0 + 0.07, F + 0.045, ['#1b1e20']));
  return out;
}

type Fill = (way: (x: CanvasRenderingContext2D) => void, colour: string, code: string) => void;
/** Paints the strip. `code` says how much of the vehicle's own paint shows, how smooth it is and whether it lights up. */
export function truckSkins(A: CanvasRenderingContext2D, D: CanvasRenderingContext2D, fill: Fill, code: (paint: number, smooth: number, lamp?: number) => string) {
  const both = [A, D], black = code(0, 0.3), shiny = code(0, 0.92);
  for (const x of both) { x.save(); x.translate(0, ABOVE); }
  for (const c of [HEAVY, LIGHT]) {
    const { W, y0, big } = c, [sill, head] = windows(c), Y = (y: number) => low - (y - y0) * PX;
    const pane = (way: (x: CanvasRenderingContext2D) => void, frame: number) => {
      for (const [x, k] of [[A, '#0a0b0c'], [D, code(0, 0.7)]] as const) { x.beginPath(); way(x); x.strokeStyle = x.fillStyle = k; x.lineWidth = frame * 2; x.stroke(); x.fill(); }
      A.beginPath(); way(A); A.fillStyle = '#10161a'; A.fill();
      D.globalCompositeOperation = 'destination-out'; D.beginPath(); way(D); D.fill(); D.globalCompositeOperation = 'source-over';
    };
    const line = (p: [number, number][], w: number, colour: string, k: string) => { for (const [x, s] of [[A, colour], [D, k]] as const) { x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.strokeStyle = s; x.lineWidth = w; x.stroke(); } };
    const gap = (p: [number, number][]) => { line(p, 5, '#000', code(0.7, 1)); line(p, 2.2, '#050607', code(0, 0.3)); };
    // The front
    for (const x of both) { x.save(); x.beginPath(); x.rect(c.at - 3, 0, 2 * W * PX + 6, STRIP); x.clip(); }
    const X = (x: number) => c.at + (x + W) * PX, rect = (x0: number, a: number, x1: number, b: number, r = 0.03) => (x: CanvasRenderingContext2D) => x.roundRect(X(x0), Y(b), (x1 - x0) * PX, (b - a) * PX, r * PX), poly = (p: [number, number][]) => (x: CanvasRenderingContext2D) => { p.forEach(([a, b], i) => (i ? x.lineTo(X(a), Y(b)) : x.moveTo(X(a), Y(b)))); x.closePath(); };
    fill(rect(-W * 0.95, sill - (big ? 0.07 : 0.1), W * 0.95, sill + 0.05), '#0a0b0c', black);
    pane(rect(-W * 0.9, sill, W * 0.9, head, 0.07), 7);
    const lamp = (p: [number, number][], lenses: [number, number, number][]) => { for (const s of [1, -1]) { fill(poly(p.map(([a, b]) => [a * s, b])), '#59636a', code(0, 1, 0.12)); for (const [x, y, r] of lenses) { fill((k) => k.ellipse(X(x * s), Y(y), r * PX, r * PX, 0, 0, 7), '#d7dfe4', code(0, 1, 1)); fill((k) => k.ellipse(X(x * s), Y(y), r * 0.45 * PX, r * 0.45 * PX, 0, 0, 7), '#ffffff', code(0, 1, 1)); } } };
    if (big) {
      // Dark slots across a painted face, a grille in the bumper, and square lamps at its corners
      for (const [a, b, w] of [[sill - 0.31, sill - 0.17, 0.8], [sill - 0.55, sill - 0.4, 0.74]]) { fill(poly([[-w, b], [w, b], [w - 0.07, a], [-w + 0.07, a]]), '#0b0c0e', black); for (let i = 1; i < 4; i++) line([[X(-w + 0.06), Y(a + ((b - a) * i) / 4)], [X(w - 0.06), Y(a + ((b - a) * i) / 4)]], 1.6, '#33393d', code(0, 0.8)); }
      gap([[X(-W), Y(y0 + 0.52)], [X(W), Y(y0 + 0.52)]]);
      fill(poly([[-0.62, y0 + 0.42], [0.62, y0 + 0.42], [0.54, y0 + 0.16], [-0.54, y0 + 0.16]]), '#0c0d0f', black);
      lamp([[0.76, y0 + 0.42], [1.05, y0 + 0.46], [1.07, y0 + 0.2], [0.8, y0 + 0.17]], [[0.87, y0 + 0.31, 0.06], [0.99, y0 + 0.32, 0.05]]);
      for (const s of [1, -1]) gap([[X(s * 0.98), Y(sill - 0.08)], [X(s * 0.9), Y(y0 + 0.52)]]);
    } else {
      fill(poly([[-0.56, sill - 0.2], [0.56, sill - 0.2], [0.5, sill - 0.33], [-0.5, sill - 0.33]]), '#0b0c0e', black);
      line([[X(-0.52), Y(sill - 0.265)], [X(0.52), Y(sill - 0.265)]], 2.5, '#7d868b', shiny);
      gap([[X(-W), Y(y0 + 0.36)], [X(W), Y(y0 + 0.36)]]); gap([[X(-0.72), Y(sill - 0.1)], [X(-0.66), Y(y0 + 0.4)], [X(0.66), Y(y0 + 0.4)], [X(0.72), Y(sill - 0.1)]]);
      fill(rect(-0.48, y0 + 0.05, 0.48, y0 + 0.13, 0.02), '#0c0d0f', black);
      lamp([[0.56, y0 + 0.31], [0.88, y0 + 0.44], [0.91, y0 + 0.2], [0.58, y0 + 0.17]], [[0.66, y0 + 0.24, 0.055], [0.79, y0 + 0.28, 0.055]]);
      fill(rect(-W, y0, W, y0 + 0.05, 0), '#141618', black);
    }
    for (const x of both) x.restore();
    // The side, from the front backwards
    const from = sideAt(c), Z = (f: number) => from + f * PX;
    for (const x of both) { x.save(); x.beginPath(); x.rect(from, 0, c.long * PX, STRIP); x.clip(); }
    pane((x) => { x.moveTo(Z(0.42), Y(sill)); x.lineTo(Z(c.big ? 0.5 : 0.62), Y(head)); x.lineTo(Z(1.24), Y(head)); x.lineTo(Z(1.24), Y(sill + 0.05)); x.closePath(); }, 5);
    gap([[Z(0.3), Y(sill - 0.02)], [Z(big ? 0.42 : 0.54), Y(head + 0.07)], [Z(1.32), Y(head + 0.07)], [Z(1.34), Y(y0 + 0.62)], [Z(1.3), Y(y0 + 0.02)]]); gap([[Z(0.3), Y(sill - 0.02)], [Z(0.3), Y(y0 + 0.02)]]);
    fill((x) => x.ellipse(Z(c.wheel), Y(c.r), (c.r + 0.11) * PX, (c.r + 0.11) * PX, 0, 0, 7), '#0b0c0d', black);
    fill((x) => x.roundRect(Z(1.12), Y(sill - 0.13), 0.16 * PX, 0.045 * PX, 3), '#0c0d0e', code(0, 0.6)); fill((x) => x.roundRect(Z(0.12), Y(sill - 0.3), 0.1 * PX, 0.06 * PX, 3), '#c8752c', code(0, 1, 0.1));
    line([[Z(0.34), Y(sill - 0.24)], [Z(1.3), Y(sill - 0.2)]], 3, '#000', code(0.84, 1));
    for (const x of both) x.restore();
  }
  const words = (text: string, x: number, y: number, size: number, wide: number, colour: string, k: string) => { for (const [c, s] of [[A, colour], [D, k]] as const) { c.font = `800 ${size}px "Helvetica Neue", Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = s; c.fillText(text, x, y, wide); } };
  NAMES.forEach((name, i) => {
    const y = i * EACH, [n, w] = TEXT.names, [p, q] = TEXT.plates, colour = ['#1f3f8f', '#a51d1f', '#1d6b3c', '#1b1c1e'][i % 4];
    fill((x) => x.rect(n - 3, y, w + 6, EACH), '#dcddd9', code(0, 0.3)); words(name, n + w / 2, y + EACH / 2 + 1, 38, w - 12, colour, code(0, 0.5));
    // Two lines on yellow. The last letter is always the wrong checksum, so no plate belongs to a real motorcycle
    const a = 'BCDEFGHJ'[i], b = 'KQTAZMRV'[i], num = 1000 + ((i * 2749 + 811) % 8999), d = [...String(num)].map(Number), sum = (a.charCodeAt(0) - 64) * 9 + (b.charCodeAt(0) - 64) * 4 + d[0] * 5 + d[1] * 4 + d[2] * 3 + d[3] * 2;
    fill((x) => x.rect(p - 3, y, q + 6, EACH), '#d9a514', code(0, 0.5)); words(`F${a}${b}`, p + q / 2, y + EACH * 0.29, 21, q - 8, '#101112', code(0, 0.5)); words(`${num}${'ZYXUTSRPMLKJHGEDCBA'[(sum + 7) % 19]}`, p + q / 2, y + EACH * 0.74, 21, q - 8, '#101112', code(0, 0.5));
  });
  for (const x of both) x.restore();
}
