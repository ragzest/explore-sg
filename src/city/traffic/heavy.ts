import * as THREE from 'three';
import { DARK, DO, FRONT, GLASS, PAINT, PLATE, REAR, RIM, TYRE, box, detail, limb, look, pebble, rolls, solid, type Look } from './shapes';

/** Vans, lorries and buses: tall bodies with rounded corners, whose windows and doors are panels in the skin. */
type Side = 'front' | 'back' | 'left' | 'right';
interface Panel { side: Side; corner: boolean; /** Metres forward, to the right and up, in the middle of the panel. */ f: number; x: number; y: number }
interface Hull {
  /** Front and back in metres forward, and half the width. */
  F: number; B: number; W: number;
  /** Radius of the corners in front and behind, seen from above. */
  rf: number; rb: number;
  /** Heights where one band of panels ends and the next begins, from the floor to the roof. */
  y: number[];
  /** Places along the sides, and across front and back, where panels meet. */
  along: number[]; across?: number[];
  /** How far the front leans back at a height, and how far the sides lean in. */
  lean?: [number, number][]; inward?: [number, number][];
  /** How far the middle of the front bulges out. */
  bow?: number;
  /** Null leaves a hole. */
  skin(p: Panel): Look | null;
  roof?: Look;
}
const at = (p: [number, number][] | undefined, y: number) => {
  if (!p) return 0;
  let i = 1;
  while (i < p.length - 1 && p[i][0] < y) i++;
  const [a, u] = p[i - 1], [b, v] = p[i];
  return u + (v - u) * Math.min(1, Math.max(0, (y - a) / (b - a)));
};

export function hull(h: Hull) {
  const arc = detail.fine ? 5 : 1, { F, B, W, rf, rb } = h, across = h.across ?? [];
  interface Post { f: number; x: number; side: Side; corner: boolean; /** Cosine of the corner, which leans less towards the side. */ c: number }
  const loop: Post[] = [], sides = [...h.along].sort((a, b) => b - a);
  // Clockwise seen from above: front, right, back, left. Each post begins the panel that follows it
  const turn = (cx: number, cf: number, r: number, from: number, side: Side) => { for (let i = 0; i < arc; i++) { const a = from + (i / arc) * (Math.PI / 2); loop.push({ x: cx + r * Math.sin(a), f: cf + r * Math.cos(a), side, corner: true, c: 1 }); } };
  const face = (list: number[], f: number, side: Side) => { for (const x of list) loop.push({ x, f, side, corner: false, c: 1 }); };
  const flank = (list: number[], x: number, side: Side) => { for (const f of list) loop.push({ x, f, side, corner: false, c: 0 }); };
  const wide = [...new Set([-(W - rf), ...across.filter((x) => Math.abs(x) < W - rf - 0.01), 0, W - rf])].sort((a, b) => a - b), rear = [...new Set([-(W - rb), ...across.filter((x) => Math.abs(x) < W - rb - 0.01), 0, W - rb])].sort((a, b) => b - a);
  const inner = sides.filter((f) => f < F - rf - 0.01 && f > B + rb + 0.01);
  face(wide.slice(0, -1), F, 'front'); turn(W - rf, F - rf, rf, 0, 'front');
  flank([F - rf, ...inner], W, 'right'); turn(W - rb, B + rb, rb, Math.PI / 2, 'back');
  face(rear.slice(0, -1), B, 'back'); turn(-(W - rb), B + rb, rb, Math.PI, 'back');
  flank([B + rb, ...[...inner].reverse()], -W, 'left'); turn(-(W - rf), F - rf, rf, Math.PI * 1.5, 'front');
  const place = (p: Post, y: number) => {
    const back = at(h.lean, y), inw = at(h.inward, y), limit = F - back, bow = p.side === 'front' && !p.corner ? (h.bow ?? 0) * (1 - (p.x / W) ** 2) : p.side === 'front' ? (h.bow ?? 0) * (1 - (Math.min(W, Math.abs(p.x)) / W) ** 2) : 0;
    const f = p.side === 'front' ? p.f - back + bow : Math.min(p.f, limit - rf), t = p.side === 'back' ? inw * 0.5 : 0;
    return [p.x * (1 - inw / W), y, -(Math.min(f, limit + bow) + t)];
  };
  const pos: number[] = [], kind: Look[] = [];
  const tri = (a: number[], b: number[], c: number[], k: Look) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) < 1e-7) return;
    pos.push(...a, ...c, ...b); kind.push(k);
  };
  for (let i = 1; i < h.y.length; i++) {
    const low = h.y[i - 1], high = h.y[i];
    loop.forEach((p, j) => {
      const q = loop[(j + 1) % loop.length], a = place(p, low), b = place(q, low), c = place(q, high), d = place(p, high);
      const k = h.skin({ side: p.side, corner: p.corner, f: (p.f + q.f) / 2, x: (p.x + q.x) / 2, y: (low + high) / 2 });
      if (!k) return;
      tri(a, b, c, k); tri(a, c, d, k);
    });
  }
  const top = h.y[h.y.length - 1], mid = [0, top + 0.02, -(F - at(h.lean, top) + B) / 2];
  loop.forEach((p, j) => tri(mid, place(p, top), place(loop[(j + 1) % loop.length], top), h.roof ?? PAINT));
  return solid(pos, kind);
}

/** Steel wheels of heavy vehicles: the front ones bulge, the driven ones behind are dished. With an `arch` they stand 7 cm out of a dark well. */
export function heavyWheels(x: number, r: number, width: number, axles: number[], arch = 0, driven = false) {
  return axles.flatMap((f, i) => [1, -1].flatMap((s) => {
    const put = (g: THREE.BufferGeometry, k: Look) => look(g.rotateY((s * Math.PI) / 2).translate(s * x, r, -f), k), deep = i || driven ? -1 : 1, n = detail.fine ? 24 : 9;
    const lathe = (p: [number, number][], k: Look) => rolls(put(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), n).rotateX(Math.PI / 2), k), r, f);
    if (!detail.fine) return [lathe([[r, -width], [r, -0.04], [r * 0.62, -0.02]], TYRE), lathe([[r * 0.62, -0.02], [r * 0.3, deep > 0 ? 0 : -0.06], [0, 0]], ['#c9ccca']), ...(arch ? [put(new THREE.CircleGeometry(r * arch, 7, 0, Math.PI).translate(0, 0, -0.066), ['#0b0c0d'])] : [])];
    const out = [lathe([[r * 0.93, -width], [r, -width + 0.04], [r, -0.05], [r * 0.96, -0.012], [r * 0.62, -0.02]], TYRE)];
    out.push(lathe(deep > 0 ? [[r * 0.62, -0.02], [r * 0.56, -0.06], [r * 0.36, 0.0], [r * 0.2, 0.012], [r * 0.18, 0.06], [0, 0.07]] : [[r * 0.62, -0.02], [r * 0.56, -0.05], [r * 0.52, -0.062], [r * 0.24, -0.062], [r * 0.2, 0.0], [0, 0.0]], ['#c9ccca']));
    out.push(put(new THREE.CircleGeometry(r * 0.94, n).rotateY(Math.PI).translate(0, 0, -width), ['#0b0c0d']));
    if (detail.fine) for (let k = 0; k < 10; k++) { const a = (k * Math.PI) / 5; out.push(rolls(put(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6).rotateX(Math.PI / 2).translate(Math.sin(a) * r * 0.29, Math.cos(a) * r * 0.29, deep > 0 ? 0.01 : -0.055), RIM), r, f)); }
    if (arch) out.push(put(new THREE.CircleGeometry(r * arch, n, 0, Math.PI).translate(0, 0, -0.066), ['#0b0c0d']));
    return out;
  }));
}
/** A mirror on an arm that hangs ahead of the windscreen, as on buses, or beside the door. */
const mirror = (x: number, y: number, f: number, tall: number, arm: [number, number]) => [1, -1].flatMap((s) => detail.fine ? [pebble(0.17, tall, 0.1, s * x, y, f, DARK), limb([s * (x - 0.03), y + tall * 0.42, f], [s * arm[0], y + tall * 0.5, arm[1]], 0.018, DARK)] : [box(0.17, tall, 0.1, s * x, y, f, DARK)]);
const lampUnit = (x: number, y: number, f: number, w: number, h: number) => [1, -1].flatMap((s) => !detail.fine ? [box(w, h, 0.1, s * x, y, f, FRONT)] : [box(w + 0.05, h + 0.05, 0.05, s * x, y, f, DARK), pebble(w * 0.6, h * 0.9, 0.09, s * (x - w * 0.18), y, f + 0.02, FRONT), pebble(w * 0.3, h * 0.8, 0.07, s * (x + w * 0.32), y, f + 0.01, ['#c9742a'])]);
const tails = (x: number, y: number, f: number, w: number, h: number) => [1, -1].flatMap((s) => !detail.fine ? [box(w, h * 0.8, 0.05, s * x, y, f, REAR)] : [box(w + 0.04, h + 0.04, 0.04, s * x, y, f, DARK), box(w, h * 0.5, 0.05, s * x, y + h * 0.22, f - 0.01, REAR), box(w, h * 0.2, 0.05, s * x, y - h * 0.14, f - 0.01, ['#c9742a']), box(w, h * 0.18, 0.05, s * x, y - h * 0.36, f - 0.01, ['#c8cbc9'])]);
const AMBER: Look = ['#f0a531', DO.sign], BLACK: Look = ['#101214'], SEAM: Look = ['#1a1d1f'], GREY: Look = ['#74777a'], CABIN: Look = ['#11171c', DO.cabin];
const near = (v: number, list: number[], by: number) => list.some((q) => Math.abs(q - v) < by);

/** City buses of 12 m, with one deck or two. Doors are on the left, the side of the kerb. `bare` is for the bus one rides: without wheels, signs and plates, and with holes for doors that open. */
export function cityBus(decks: 1 | 2, bare = false) {
  const F = 5.95, B = -5.95, W = 1.25, top = decks > 1 ? 4.38 : 3.05, fine = detail.fine, two = decks > 1;
  const sill = two ? 1.12 : 1.08, head = two ? 2.12 : 2.3, sill2 = 2.78, head2 = 3.78, DOORS = [[5.42, 4.22], [0.95, -0.35]], gap = fine ? 0.022 : 0;
  const pillars = [3.9, 2.55, 1.2, -0.6, -2.0, -3.4, -4.7], seams = DOORS.map(([a, b]) => (a + b) / 2), engine = -4.6;
  const along = [...DOORS.flat(), ...DOORS.flatMap(([a, b]) => [a - 0.07, b + 0.07]), engine, 5.3, -5.45, ...(fine ? [...pillars, ...seams].flatMap((f) => [f - gap, f + gap]) : [])];
  const y = [0.3, 0.42, 0.62, sill, ...(two ? [head, 2.22, 2.34, 2.43, 2.61, 2.7, sill2, head2, 3.86] : [head, 2.42, 2.54, 2.72, 2.84]), top - 0.12, top - 0.04, top].filter((v, i, a) => (!i || v > a[i - 1] + 0.01) && (fine || ![0.62, 2.43, 2.61, 2.54, 2.72, top - 0.04].includes(v)));
  const body = hull({
    F, B, W, rf: 0.3, rb: 0.16, y, along, across: [-0.86, -0.34, -0.22, 0.86], bow: 0.12, lean: [[0.3, 0.03], [0.7, 0], [1.1, 0.02], [top, two ? 0.24 : 0.2]], inward: [[0, 0], [top - 0.5, 0.015], [top - 0.12, 0.05], [top - 0.04, 0.12], [top, 0.26]],
    roof: ['#d9dcd8'],
    skin({ side, corner, f, x, y }) {
      if (y < 0.42) return DARK;
      const lower = y > sill && y < head, upper = two && y > sill2 && y < head2;
      if (side === 'front') {
        if (y > 0.95 && (two ? y < 2.34 : y < 2.42)) return corner && y < sill ? PAINT : GLASS;
        if (two ? y > 2.34 && y < 2.7 : y > 2.42 && y < 2.84) return !bare && !corner && Math.abs(x) < 0.86 && (x > -0.22 || x < -0.34) && (two ? y > 2.43 && y < 2.61 : y > 2.54 && y < 2.72) ? AMBER : BLACK;
        return upper ? CABIN : PAINT;
      }
      if (side === 'back') return !corner && upper && Math.abs(x) < 0.9 ? CABIN : !corner && !two && lower && Math.abs(x) < 0.9 ? CABIN : !corner && y > 0.62 && y < sill ? SEAM : PAINT;
      if (side === 'left') for (const [a, b] of DOORS) if (f < a && f > b && y < (two ? 2.22 : 2.42)) return bare && f < a - 0.07 && f > b + 0.07 && y < (two ? 2.12 : 2.3) ? null : f > a - 0.07 || f < b + 0.07 || y > (two ? 2.12 : 2.3) || (fine && near(f, seams, gap)) ? SEAM : GLASS;
      if (lower && f > engine) return fine && near(f, pillars, gap) ? SEAM : CABIN;
      if (upper && f > -5.45) return fine && near(f, pillars, gap) ? SEAM : CABIN;
      return PAINT;
    },
  });
  const parts = [body, ...(bare ? [] : [...heavyWheels(W + 0.07, 0.48, 0.3, [3.3, -2.75], 1.2), box(0.02, 0.2, 1.1, -W - 0.006, two ? 2.45 : 2.68, 3.4, AMBER), box(0.42, 0.24, 0.02, 0.45, two ? 2.45 : 2.68, B - 0.005, AMBER), box(0.5, 0.11, 0.03, 0, 0.52, B - 0.015, PLATE), box(0.5, 0.11, 0.03, 0, 0.46, F + 0.1, PLATE)]),
    ...lampUnit(0.9, 0.7, F + 0.035, 0.34, 0.2), ...tails(1.06, 0.95, B - 0.005, 0.2, 0.62), ...mirror(1.34, two ? 1.95 : 2.05, F + 0.2, 0.46, [1.1, F - 0.15]),
    box(1.5, 0.09, 0.04, 0, two ? 4.1 : 2.62, B + 0.01, REAR)];
  if (!fine) parts.push(box(1.1, 0.18, 0.05, 0, two ? 2.52 : 2.63, F, AMBER));
  if (!two) for (const [w, h, l, f] of [[1.9, 0.34, 3.2, 0.6], [1.7, 0.26, 1.6, -3.6]]) parts.push((fine ? pebble : box)(w, h, l, 0, 3.11, f, ['#d3d6d2']));
  if (fine) {
    // Wipers, louvres of the engine, seams of the flaps, handrails behind the doors and the lamps above them
    parts.push(limb([-0.75, 1.02, F + 0.08], [0.02, 1.32, F + 0.12], 0.012, DARK), limb([0.1, 1.02, F + 0.12], [0.8, 1.3, F + 0.07], 0.012, DARK));
    for (let i = 0; i < 7; i++) parts.push(box(1.5, 0.025, 0.03, 0, 0.68 + i * 0.06, B - 0.01, GREY), box(0.02, 0.03, 0.8, W + 0.004, 0.62 + i * 0.06, -5.0, SEAM));
    for (const s of [1, -1]) for (const f of [2.2, 1.1, -0.6, -1.7, -4.2]) if (s > 0 || !(f < 0.95 && f > -0.7)) parts.push(box(0.012, 0.56, 0.016, s * W, 0.72, f, SEAM));
    for (const s of [1, -1]) for (const f of [4, 1.9, -1.2, -4.8]) parts.push(pebble(0.03, 0.05, 0.1, s * W, 0.98, f, ['#c9742a']));
    if (!bare) for (const [a, b] of DOORS) parts.push(...[a - 0.2, b + 0.2].map((f) => limb([-W + 0.02 - 0.03, 0.75, f], [-W - 0.012, 1.7, f], 0.014, ['#d8b400'])));
  }
  return parts;
}

/** A one-box van like the ones most tradesmen here drive. */
export function panelVan() {
  const F = 2.36, B = -2.36, W = 0.9, fine = detail.fine, g = fine ? 0.012 : 0, seams = [0.62, -0.5];
  const y = [0.24, 0.34, 0.52, 0.86, 1.08, 1.2, 1.72, 1.8, 1.9, 1.96, 1.98];
  return [hull({
    F, B, W, rf: 0.24, rb: 0.1, y, along: [1.45, 0.72, 0.56, -0.56, ...(fine ? seams.flatMap((f) => [f - g, f + g]) : [])], across: [-0.72, 0.72], bow: 0.1,
    lean: [[0.24, 0.1], [0.36, 0.02], [0.52, 0], [0.86, 0.05], [1.08, 0.24], [1.2, 0.36], [1.72, 0.82], [1.9, 1.05], [1.98, 1.3]], inward: [[0, 0.03], [0.4, 0], [1.1, 0.01], [1.72, 0.1], [1.9, 0.18], [1.96, 0.28], [1.98, 0.42]],
    skin({ side, corner, f, x, y }) {
      if (y < 0.34) return DARK;
      if (side === 'front') return y > 1.08 && y < 1.8 ? (corner ? SEAM : GLASS) : !corner && y > 0.52 && y < 0.86 && Math.abs(x) < 0.5 ? BLACK : y < 0.52 && !corner ? DARK : PAINT;
      if (side === 'back') return !corner && y > 1.08 && y < 1.72 && Math.abs(x) < 0.72 ? GLASS : y < 0.34 ? DARK : PAINT;
      if (fine && near(f, seams, g) && y < 1.8) return SEAM;
      return y > 1.08 && y < 1.72 && f > 0.72 ? GLASS : PAINT;
    },
  }), ...[1, -1].flatMap((s) => [...(fine ? [pebble(0.34, 0.24, 0.16, s * 0.68, 0.82, F - 0.06, FRONT, -s * 0.4), pebble(0.15, 0.2, 0.14, s * 1.0, 1.2, 1.55, DARK)] : [box(0.3, 0.2, 0.14, s * 0.66, 0.82, F - 0.06, FRONT), box(0.15, 0.2, 0.14, s * 1.0, 1.2, 1.55, DARK)]), box(0.03, 0.02, 0.12, s * W, 0.98, 0.75, SEAM),
    // Upright lamps at the corners: red above, then amber and white
    ...(fine ? [pebble(0.15, 0.3, 0.12, s * 0.805, 0.98, B + 0.03, REAR), pebble(0.14, 0.1, 0.12, s * 0.812, 0.79, B + 0.03, ['#c9742a']), pebble(0.13, 0.08, 0.12, s * 0.815, 0.71, B + 0.03, ['#d9dcdc'])] : [box(0.12, 0.4, 0.03, s * 0.8, 0.94, B - 0.005, REAR)])]),
  box(0.72, 0.05, 0.04, 0, 0.8, F + 0.08, RIM), box(0.72, 0.03, 0.04, 0, 0.64, F + 0.09, GREY), box(1.5, 0.14, 0.1, 0, 0.43, B - 0.02, GREY), ...(fine ? vanTrim(B, W) : [])];
}

/** The tailgate of a van with its wiper and handle, and the rail, flap and handles on its sides. */
const vanTrim = (B: number, W: number) => [
  box(1.46, 0.012, 0.02, 0, 0.53, B - 0.002, SEAM), ...[1, -1].map((s) => box(0.012, 0.5, 0.02, s * 0.72, 0.78, B - 0.002, SEAM)), box(0.5, 0.05, 0.03, 0, 0.99, B - 0.012, RIM), box(0.3, 0.05, 0.03, 0, 1.79, B + 0.06, REAR),
  limb([0.05, 1.1, B - 0.02], [0.5, 1.16, B - 0.012], 0.009, DARK), pebble(0.07, 0.05, 0.04, 0.03, 1.09, B - 0.015, DARK), box(0.16, 0.05, 0.012, -0.46, 0.93, B - 0.006, GREY),
  // The door behind the driver's slides back along a rail; panels are pressed in where a minibus has windows
  ...[1, -1].flatMap((s) => [box(0.014, 0.03, 1.45, s * (W - 0.002), 1.02, -1.3, SEAM), box(0.016, 0.03, 0.13, s * W, 0.98, 0.42, SEAM), ...[[0.06, 0.84], [-1.32, 1.3]].flatMap(([f, l]) => [1.14, 1.62].map((y) => box(0.012, 0.012, l, s * (W - 0.012 - (y - 1.1) * 0.145), y, f, GREY)))]),
  box(0.012, 0.17, 0.17, -W, 0.86, -1.85, SEAM), box(0.014, 0.15, 0.15, -W - 0.001, 0.86, -1.85, PAINT)];

/** The cab of a lorry: upright, with the windscreen above the engine flap. `W` is half its width and `y0` its floor. */
export function cab(F: number, B: number, W: number, y0: number, top: number) {
  const tall = top - y0, sill = y0 + tall * 0.47, head = y0 + tall * 0.87, fine = detail.fine, door = F - 0.42, g = 0.012, rear = Math.max(B + 0.2, F - 1.55);
  const y = [y0, y0 + 0.16, y0 + 0.4, sill - 0.08, sill, head, head + 0.05, top - 0.07, top - 0.02, top];
  return [hull({
    F, B, W, rf: 0.17, rb: 0.08, y, along: [door, rear, ...(fine ? [door + 0.02, rear - 0.02] : [])], across: [-W * 0.68, W * 0.68], bow: 0.07,
    lean: [[y0, 0.02], [y0 + 0.3, 0], [sill, 0.04], [head, 0.2], [top - 0.07, 0.26], [top, 0.42]], inward: [[y0, 0], [sill, 0.01], [head, 0.06], [top - 0.07, 0.09], [top - 0.02, 0.16], [top, 0.26]],
    skin({ side, corner, f, x, y }) {
      const pane = y > sill && y < head;
      if (side === 'front') return pane ? (corner ? SEAM : GLASS) : y < y0 + 0.4 ? (y < y0 + 0.16 || Math.abs(x) < W * 0.68 ? DARK : PAINT) : PAINT;
      if (side === 'back') return pane && !corner && Math.abs(x) < W * 0.68 ? GLASS : PAINT;
      if (fine && (Math.abs(f - door - 0.01) < g || Math.abs(f - rear + 0.01) < g) && y < head + 0.05) return SEAM;
      return pane && f < door && f > rear ? GLASS : y < y0 + 0.16 ? DARK : PAINT;
    },
  }), ...lampUnit(W * 0.76, y0 + 0.28, F + 0.0, W * 0.32, 0.17), ...mirror(W + 0.2, sill + 0.3, F - 0.16, 0.42, [W * 0.96, F - 0.3]),
  box(W * 1.1, 0.03, 0.03, 0, y0 + 0.52, F + 0.07, SEAM), box(W * 1.1, 0.03, 0.03, 0, y0 + 0.6, F + 0.07, SEAM), box(0.5, 0.11, 0.03, 0, y0 + 0.08, F + 0.075, PLATE),
  ...[1, -1].flatMap((s) => [box(0.03, 0.03, 0.14, s * W, sill - 0.14, rear + 0.16, SEAM), ...(fine ? [limb([s * 0.7 * W, sill + 0.02, F + 0.02], [s * 0.05, sill + 0.09, F + 0.05], 0.01, DARK)] : [])])];
}
/** What sits under and behind the load: frame, tank, side rails, rear lamps, bumper bar and the speed limit every lorry shows. */
export function frame(F: number, B: number, W: number, y: number, tank: number, rails: [number, number][]) {
  const parts = [...[1, -1].map((s) => box(0.09, 0.2, F - B, s * 0.38, y, (F + B) / 2, DARK)), ...tails(W * 0.82, y - 0.03, B - 0.02, 0.3, 0.15), box(W * 1.7, 0.1, 0.08, 0, y - 0.28, B + 0.06, ['#d9d9d4']), box(0.5, 0.11, 0.03, 0, y + 0.0, B - 0.03, PLATE),
    look(new THREE.CylinderGeometry(0.26, 0.26, 0.95, detail.fine ? 16 : 8).rotateX(Math.PI / 2).translate(W - 0.3, y - 0.14, -tank), ['#9aa0a2'])];
  for (const [a, b] of rails) for (const s of [1, -1]) { for (const h of detail.fine ? [y - 0.05, y - 0.25] : [y - 0.15]) parts.push(box(0.03, 0.09, a - b, s * (W - 0.03), h, (a + b) / 2, ['#b9bcba'])); if (detail.fine) for (const f of [a - 0.15, b + 0.15]) parts.push(box(0.04, 0.42, 0.05, s * (W - 0.07), y - 0.08, f, DARK)); }
  if (detail.fine) parts.push(look(new THREE.CylinderGeometry(0.13, 0.13, 0.012, 20).rotateX(Math.PI / 2).translate(-W * 0.4, y + 0.02, -(B - 0.035)), ['#f2f2ee']), look(new THREE.TorusGeometry(0.115, 0.018, 4, 20).translate(-W * 0.4, y + 0.02, -(B - 0.045)), ['#b91d1a']));
  return parts;
}
