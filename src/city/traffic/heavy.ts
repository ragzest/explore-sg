import * as THREE from 'three';
import { DARK, PAINT, PLATE, REAR, RIM, TYRE, box, detail, look, rolls, solid, type Look } from './shapes';

/** Tall bodies with rounded corners, and what lorries and buses have below them. */
type Side = 'front' | 'back' | 'left' | 'right';
export interface Panel { side: Side; corner: boolean; /** Metres forward, to the right and up, in the middle of the panel. */ f: number; x: number; y: number }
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
  /** Called for every corner of every triangle, in the order they are drawn, to say where it shows on a skin. */
  wear?(side: Side, x: number, y: number, f: number): void;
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
  const tri = (a: number[], b: number[], c: number[], k: Look, side?: Side) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) < 1e-7) return;
    pos.push(...a, ...c, ...b); kind.push(k);
    if (side && h.wear) for (const q of [a, c, b]) h.wear(side, q[0], q[1], -q[2]);
  };
  for (let i = 1; i < h.y.length; i++) {
    const low = h.y[i - 1], high = h.y[i];
    loop.forEach((p, j) => {
      const q = loop[(j + 1) % loop.length], a = place(p, low), b = place(q, low), c = place(q, high), d = place(p, high);
      const k = h.skin({ side: p.side, corner: p.corner, f: (p.f + q.f) / 2, x: (p.x + q.x) / 2, y: (low + high) / 2 });
      if (!k) return;
      // Round a corner the front or back gives way to the side half way
      const side = !p.corner ? p.side : Math.abs(a[0] - b[0]) > Math.abs(a[2] - b[2]) * 0.9 ? (p.f > 0 ? 'front' : 'back') : p.x > 0 ? 'right' : 'left';
      tri(a, b, c, k, side); tri(a, c, d, k, side);
    });
  }
  // The roof is flat within a rim. One fan from the middle to the edge would shade as a fold on a long roof
  const top = h.y[h.y.length - 1], rim = detail.fine || h.wear ? Math.min(0.3, W * 0.25) : 0, edge = loop.map((p) => place(p, top)), z = edge.map((e) => e[2]), low = Math.min(...z), high = Math.max(...z), mid = [0, top + 0.02, (low + high) / 2];
  const flat = edge.map((e) => [Math.sign(e[0]) * Math.max(0, Math.abs(e[0]) - rim), rim ? top + 0.02 : top, Math.min(high - rim, Math.max(low + rim, e[2]))]);
  edge.forEach((a, j) => { const k = (j + 1) % edge.length, roof = h.roof ?? PAINT; tri(flat[j], a, edge[k], roof); tri(flat[j], edge[k], flat[k], roof); tri(mid, flat[j], flat[k], roof); });
  return solid(pos, kind);
}

/** Steel wheels of heavy vehicles: the front ones bulge, the driven ones behind are dished. With an `arch` they stand 7 cm out of a dark well. */
export function heavyWheels(x: number, r: number, width: number, axles: number[], arch = 0, driven = false, steel: Look = ['#c9ccca']) {
  return axles.flatMap((f, i) => [1, -1].flatMap((s) => {
    const put = (g: THREE.BufferGeometry, k: Look) => look(g.rotateY((s * Math.PI) / 2).translate(s * x, r, -f), k), deep = i || driven ? -1 : 1, n = detail.fine ? 24 : 9;
    const lathe = (p: [number, number][], k: Look) => rolls(put(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), n).rotateX(Math.PI / 2), k), r, f);
    if (!detail.fine) return [lathe([[r, -width], [r, -0.04], [r * 0.62, -0.02]], TYRE), lathe([[r * 0.62, -0.02], [r * 0.3, deep > 0 ? 0 : -0.06], [0, 0]], steel), ...(arch ? [put(new THREE.CircleGeometry(r * arch, 7, 0, Math.PI).translate(0, 0, -0.066), ['#0b0c0d'])] : [])];
    const out = [lathe([[r * 0.93, -width], [r, -width + 0.04], [r, -0.05], [r * 0.96, -0.012], [r * 0.62, -0.02]], TYRE)];
    out.push(lathe(deep > 0 ? [[r * 0.62, -0.02], [r * 0.56, -0.06], [r * 0.36, 0.0], [r * 0.2, 0.012], [r * 0.18, 0.06], [0, 0.07]] : [[r * 0.62, -0.02], [r * 0.56, -0.05], [r * 0.52, -0.062], [r * 0.24, -0.062], [r * 0.2, 0.0], [0, 0.0]], steel));
    out.push(put(new THREE.CircleGeometry(r * 0.94, n).rotateY(Math.PI).translate(0, 0, -width), ['#0b0c0d']));
    if (detail.fine) for (let k = 0; k < 10; k++) { const a = (k * Math.PI) / 5; out.push(rolls(put(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6).rotateX(Math.PI / 2).translate(Math.sin(a) * r * 0.29, Math.cos(a) * r * 0.29, deep > 0 ? 0.01 : -0.055), RIM), r, f)); }
    if (arch) out.push(put(new THREE.CircleGeometry(r * arch, n, 0, Math.PI).translate(0, 0, -0.066), ['#0b0c0d']));
    return out;
  }));
}
const tails = (x: number, y: number, f: number, w: number, h: number) => [1, -1].flatMap((s) => !detail.fine ? [box(w, h * 0.8, 0.05, s * x, y, f, REAR)] : [box(w + 0.04, h + 0.04, 0.04, s * x, y, f, DARK), box(w, h * 0.5, 0.05, s * x, y + h * 0.22, f - 0.01, REAR), box(w, h * 0.2, 0.05, s * x, y - h * 0.14, f - 0.01, ['#c9742a']), box(w, h * 0.18, 0.05, s * x, y - h * 0.36, f - 0.01, ['#c8cbc9'])]);
/** An axle between two wheels, on springs under a frame whose bottom is at height `y`. */
export const axle = (x: number, r: number, f: number, y: number) => [box(x * 2 - 0.14, 0.13, 0.13, 0, r, f, DARK), ...[1, -1].map((s) => box(0.07, y - r + 0.04, 0.55, s * 0.38, (y + r) / 2, f, DARK))];
/** What sits under and behind the load: frame, tank, side rails, rear lamps, bumper bar and the speed limit every lorry shows. */
export function frame(F: number, B: number, W: number, y: number, tank: number, rails: [number, number][]) {
  const parts = [...[1, -1].flatMap((s) => [box(0.09, 0.2, F + 1 - B, s * 0.38, y, (F + 1 + B) / 2, DARK), box(0.08, 0.3, 0.07, s * 0.38, y - 0.18, B + 0.06, DARK)]), box(W * 1.96, 0.1, 0.06, 0, y - 0.02, B + 0.01, DARK), box(W - 0.8, 0.07, 0.6, W / 2, y - 0.08, tank, DARK), ...tails(W * 0.82, y - 0.03, B - 0.02, 0.3, 0.15), box(W * 1.7, 0.1, 0.08, 0, y - 0.28, B + 0.06, ['#d9d9d4']), box(0.5, 0.11, 0.03, 0, y + 0.0, B - 0.03, PLATE),
    look(new THREE.CylinderGeometry(0.26, 0.26, 0.95, detail.fine ? 16 : 8).rotateX(Math.PI / 2).translate(W - 0.3, y - 0.14, -tank), ['#9aa0a2'])];
  for (const [a, b] of rails) for (const s of [1, -1]) { parts.push(box(W - 0.4, 0.05, 0.06, s * (W / 2 + 0.18), y - 0.05, (a + b) / 2, DARK)); for (const h of detail.fine ? [y - 0.05, y - 0.25] : [y - 0.15]) parts.push(box(0.03, 0.09, a - b, s * (W - 0.03), h, (a + b) / 2, ['#b9bcba'])); if (detail.fine) for (const f of [a - 0.15, b + 0.15]) parts.push(box(0.04, 0.42, 0.05, s * (W - 0.07), y - 0.08, f, DARK)); }
  if (detail.fine) parts.push(look(new THREE.CylinderGeometry(0.13, 0.13, 0.012, 20).rotateX(Math.PI / 2).translate(-W * 0.4, y + 0.02, -(B - 0.035)), ['#f2f2ee']), look(new THREE.TorusGeometry(0.115, 0.018, 4, 20).translate(-W * 0.4, y + 0.02, -(B - 0.045)), ['#b91d1a']));
  return parts;
}
