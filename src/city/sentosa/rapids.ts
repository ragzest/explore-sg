import * as THREE from 'three';
import { Pile } from '../../engine/landmark-kit';
import type { Builder } from '../build';
import { bar, lid, unit, walls, type P2, type P3 } from './kit';

/**
 * The rapids ride of Universal Studios and the houses around it. The river and the outlines are mapped; rocks, white water,
 * roofs and heights are by eye, see docs/city/sentosa.md.
 */
const ROCK = ['#7a7069', '#89817a', '#75645a', '#928a83', '#6a5e57', '#857769'], THATCH = ['#877a62', '#7a6e58', '#91846b'], TIMBER = '#5d4532', DARK = '#23211d';
const NEAR = 4.6;       // half the river, as the map draws it, with a hand's breadth of bank
/** The same number between 0 and 1 for the same seed. */
const chance = (k: number) => { const v = Math.sin(k * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const gap = (line: P3[], x: number, y: number) => line.reduce((d, p) => Math.min(d, Math.hypot(p[0] - x, p[1] - y)), Infinity);
const shade = new THREE.Color();
const heading = (n: P2) => Math.atan2(n[0], n[1]);

/** A boulder: two rings of corners and a blunt top, every corner on its own ground. */
function boulder(b: Builder, x: number, y: number, size: number, tall: number, seed: number) {
  const N = 6, turn = chance(seed) * 6, ring = (r: number, z: number, s: number) => Array.from({ length: N }, (_, k): P3 => { const a = turn + (k / N) * Math.PI * 2, w = size * r * (0.78 + 0.4 * chance(seed + s + k)); return [x + Math.cos(a) * w, y + Math.sin(a) * w, z * (0.85 + 0.3 * chance(seed + s + k + 40))]; });
  const low = ring(1, 0, 1).map((p): P3 => [p[0], p[1], 0]), mid = ring(0.86, tall * 0.62, 11), top = ring(0.45, tall, 23), stone = ROCK[Math.floor(chance(seed + 5) * ROCK.length)];
  const face = (k: number, z: number): P3 => { const a = turn + ((k + 0.5) / N) * Math.PI * 2; return unit([Math.cos(a), Math.sin(a), z]); };
  b.at(x, y);
  for (let k = 0; k < N; k++) {
    const j = (k + 1) % N, tint = 0.9 + 0.2 * chance(seed + k * 3);
    b.paint(shade.set(stone).multiplyScalar(0.74 * tint)).quad(low[k], low[j], mid[j], mid[k], face(k, 0.25), undefined, true);
    b.paint(shade.set(stone).multiplyScalar(tint)).quad(mid[k], mid[j], top[j], top[k], face(k, 1.1), undefined, true);
  }
  b.paint(stone); for (let k = 1; k + 1 < N; k++) b.tri(top[0], top[k], top[k + 1], [0, 0, 1], undefined, true);
}

/** Rocks along both banks and in the still water, low walls beside the stream, and white water where it runs over them. */
export function river(b: Builder, line: P3[], open: number[]) {
  const n = line.length, way = line.map((_, i): P2 => { const a = line[(i + n - 1) % n], c = line[(i + 1) % n], d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[0] - a[0]) / d, (c[1] - a[1]) / d]; });
  /** Whether a spot lies in another bend of the river. */
  const wet = (x: number, y: number, i: number) => line.some((p, k) => Math.min(Math.abs(k - i), n - Math.abs(k - i)) > 3 && Math.hypot(p[0] - x, p[1] - y) < NEAR + 0.6);
  for (let i = 0; i < n; i++) {
    if (!open[i]) continue;
    const [x, y] = line[i], [u, v] = way[i], wild = Math.max(0, Math.sin(i * 0.21) + 0.45 * Math.sin(i * 0.47 + 1));
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      const seed = i * 8 + k * 2 + (s + 1) / 2, along = (k - 1) * 1.05 + chance(seed) - 0.5, size = 0.45 + chance(seed + 0.3) ** 2 * 0.85, off = s * (NEAR - 0.35 + size * 0.35 + k * 0.5 * chance(seed + 0.6));
      const px = x + u * along + v * off, py = y + v * along - u * off;
      if (!wet(px, py, i)) boulder(b, px, py, size, size * (0.6 + chance(seed + 0.9)), seed);
    }
    // The low brown walls that keep the rafts in the fast water, with still water behind them
    const j = (i + 1) % n;
    if (open[j]) for (const s of [-1, 1]) {
      const at = (k: number, o: number, z: number): P3 => [line[k][0] + way[k][1] * s * o, line[k][1] - way[k][0] * s * o, z], side = (o: number, f: number) => b.quad(at(i, o, 0), at(j, o, 0), at(j, o, 0.34), at(i, o, 0.34), [v * s * f, -u * s * f, 0], undefined, true);
      b.paint('#574a40'); side(2.75, -1); side(3.05, 1); b.paint('#6f6053').quad(at(i, 2.75, 0.34), at(j, 2.75, 0.34), at(j, 3.05, 0.34), at(i, 3.05, 0.34), [0, 0, 1], undefined, true);
    }
    if (wild < 0.35) continue;
    // Patches of foam, drawn out with the stream: broad pale ones with a white crest on some
    for (let k = 0; k < 9; k++) {
      const seed = i * 31 + k * 7 + 5, off = (chance(seed) - 0.5) * 4.6, at = (chance(seed + 1) - 0.5) * 3, l = 0.35 + chance(seed + 2) * 1.1 * wild, w = 0.12 + chance(seed + 3) * 0.3 * wild, bend = (chance(seed + 4) - 0.5) * 0.9;
      const q = (t: number, size: number, z: number): P3 => { const c = Math.cos(t) * l * size, o = Math.sin(t) * w * size + bend * (c / l) ** 2; return [x + u * (at + c) + v * (off + o), y + v * (at + c) - u * (off + o), z]; };
      for (const [size, z, colour] of k % 3 ? ([[1, 0.08, '#8fa39f']] as const) : ([[1.35, 0.08, '#9db0ac'], [0.75, 0.11, '#e3eae8']] as const)) { b.paint(colour); for (let j = 1; j < 6; j++) b.tri(q(0, size, z), q((j / 7) * Math.PI * 2, size, z), q(((j + 1) / 7) * Math.PI * 2, size, z), [0, 0, 1], undefined, true); }
    }
    if (wild > 0.8 && i % 3 === 0) { const off = i % 2 ? 3.7 : -3.7; boulder(b, x + v * off, y - u * off, 0.7, 0.7, i + 900); }
  }
}

/** A hipped roof over a rectangle of four corners, `over` metres wider all round. */
function hip(b: Builder, ring: P3[], over: number, z: number, rise: number, colour: string) {
  const long = Math.hypot(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]) >= Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]), r = long ? ring : [ring[1], ring[2], ring[3], ring[0]];
  const mx = (r[0][0] + r[2][0]) / 2, my = (r[0][1] + r[2][1]) / 2, l = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), w = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]), u = [(r[1][0] - r[0][0]) / l, (r[1][1] - r[0][1]) / l], v = [-u[1], u[0]];
  const hl = l / 2 + over, hw = w / 2 + over, keep = Math.max(0.4, hl - hw), q = (s: number, t: number, h: number): P3 => [mx + u[0] * s + v[0] * t, my + u[1] * s + v[1] * t, h], n = (s: number, t: number, h: number) => unit([u[0] * s + v[0] * t, u[1] * s + v[1] * t, h]);
  for (const s of [-1, 1]) {
    // In courses, each a little lighter or darker
    for (let k = 0, N = 5; k < N; k++) {
      const e = (t: number) => ({ l: hl + (keep - hl) * t, w: hw * (1 - t), z: z + rise * t }), i = e(k / N), j = e((k + 1) / N);
      b.paint(shade.set(colour).multiplyScalar(k % 2 ? 0.86 : 1)).quad(q(-i.l, s * i.w, i.z), q(i.l, s * i.w, i.z), q(j.l, s * j.w, j.z), q(-j.l, s * j.w, j.z), n(0, s * rise, hw));
      b.quad(q(s * i.l, -i.w, i.z), q(s * i.l, i.w, i.z), q(s * j.l, j.w, j.z), q(s * j.l, -j.w, j.z), n(s * rise, 0, hl - keep));
    }
    b.paint('#6f5d3e').quad(q(-hl, s * hw, z - 0.3), q(hl, s * hw, z - 0.3), q(hl, s * hw, z), q(-hl, s * hw, z), n(0, s, 0));
    b.quad(q(s * hl, -hw, z - 0.3), q(s * hl, hw, z - 0.3), q(s * hl, hw, z), q(s * hl, -hw, z), n(s, 0, 0));
  }
  b.paint('#5a4a33').quad(q(-hl, -hw, z - 0.3), q(hl, -hw, z - 0.3), q(hl, hw, z - 0.3), q(-hl, hw, z - 0.3), [0, 0, -1]);
  b.paint(TIMBER); bar(b, q(-keep, 0, z + rise + 0.05), q(keep, 0, z + rise + 0.05), 0.16);
}

/** Calls back for every stretch of an outline: its middle, the way out, its length, and a number. */
function along(ring: P3[], step: number, each: (x: number, y: number, out: P2, length: number, k: number) => void) {
  let k = 0;
  ring.forEach((a, i) => {
    const c = ring[(i + 1) % ring.length], d = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.max(1, Math.round(d / step)), u = [(c[0] - a[0]) / d, (c[1] - a[1]) / d];
    if (d > 0.5) for (let j = 0; j < n; j++) each(a[0] + (u[0] * d * (j + 0.5)) / n, a[1] + (u[1] * d * (j + 0.5)) / n, [u[1], -u[0]], d / n, k++);
  });
}
/** Where the river crosses an outline: the spot, the way along the wall, and the room to the nearer corner. */
function mouths(ring: P3[], line: P3[]) {
  const out: { x: number; y: number; u: P2; room: number }[] = [];
  ring.forEach((a, i) => {
    const c = ring[(i + 1) % ring.length], d = Math.hypot(c[0] - a[0], c[1] - a[1]), u: P2 = [(c[0] - a[0]) / d, (c[1] - a[1]) / d], side = (r: P3) => (r[0] - a[0]) * u[1] - (r[1] - a[1]) * u[0];
    line.forEach((p, k) => {
      const q = line[(k + 1) % line.length], s = side(p), e = side(q); if (s * e > 0 || s === e) return;
      const t = s / (s - e), x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t, f = (x - a[0]) * u[0] + (y - a[1]) * u[1];
      if (f >= 0 && f <= d) out.push({ x, y, u, room: Math.min(f, d - f) });
    });
  });
  return out;
}
const turned = (ring: P3[]) => ring.reduce((s, a, i) => { const c = ring[(i + 1) % ring.length]; return s + a[0] * c[1] - c[0] * a[1]; }, 0) > 0 ? ring : [...ring].reverse();
const PLAIN = [0.001, 0.001, 0.001, 0.001] as const;

/** A small house of the park: plaster below, timber frame, a thatched roof. */
export function hut(b: Builder, corners: P3[]) {
  const ring = turned(corners), HIGH = 3.6;
  b.paint('#cdb893'); walls(b, ring, 0, HIGH); b.paint('#7d6a52'); walls(b, ring, 0, 0.9);
  along(ring, 3.2, (x, y, o, d, k) => {
    const h = heading(o);
    b.paint(TIMBER).panel(x - o[1] * d * 0.5, y + o[0] * d * 0.5, h, 0.08, 0.22, 0, HIGH, PLAIN);
    if (k % 3 === 1) b.paint('#4a3626').panel(x, y, h, 0.07, 1.3, 0, 2.3, PLAIN); else { b.paint(TIMBER).panel(x, y, h, 0.05, 1.7, 1, 2.5, PLAIN); b.paint('#39424a', 0.45).panel(x, y, h, 0.08, 1.4, 1.15, 2.35, PLAIN); }
  });
  const w = Math.min(Math.hypot(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]), Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]));
  hip(b, ring, 1, HIGH + 0.2, w * 0.42 + 0.6, THATCH[0]);
}

/** The round house beside the ride: stone piers, glass between them, and two rings of thatch. */
export function rotunda(b: Builder, ring: P3[], x: number, y: number) {
  const HIGH = 4.4, R = ring.reduce((s, p) => s + Math.hypot(p[0] - x, p[1] - y) / ring.length, 0), p = new Pile();
  b.paint('#c4ae88'); walls(b, ring, 0, HIGH);
  along(ring, 3.4, (px, py, o, d, k) => {
    const h = heading(o);
    b.paint('#8f7f66').box(px - o[1] * d * 0.5 + o[0] * 0.1, py + o[0] * d * 0.5 + o[1] * 0.1, h, 0.7, 0.7, 0, HIGH);
    b.paint(k % 4 ? '#39424a' : '#4a3626', k % 4 ? 0.5 : 0).panel(px, py, h, 0.06, d - 1.1, k % 4 ? 0.8 : 0, 3.2, PLAIN);
  });
  const cone = (r0: number, z0: number, r1: number, z1: number, c: string) => p.add(new THREE.CylinderGeometry(r1, r0, z1 - z0, 28, 1, true).translate(0, (z0 + z1) / 2, 0), c);
  cone(R + 1.3, HIGH, R * 0.42, HIGH + 4.2, THATCH[0]); cone(R * 0.4, HIGH + 4, R * 0.4, HIGH + 5.4, '#6b5038'); cone(R * 0.52, HIGH + 5.3, 0.2, HIGH + 8, THATCH[1]);
  p.lathe(0, 0, 0, [[R + 1.3, HIGH - 0.3], [R + 1.3, HIGH]], '#6f5d3e', 28).lathe(0, 0, 0, [[0.2, HIGH + 7.9], [0.12, HIGH + 9.2]], TIMBER, 6);
  return p;
}

/** Where people board: an open steel hall across the river, white walls between its columns, beams striped yellow and black, and a pale metal roof with a raised middle. */
export function station(b: Builder, ring: P3[], line: P3[]) {
  const HIGH = 3.6;
  along(ring, 3.6, (x, y, o, d, k) => {
    if (gap(line, x, y) < NEAR + 0.6) return;
    const h = heading(o), px = x - o[0] * 0.5, py = y - o[1] * 0.5;
    b.paint('#b9bfc0').post(px, py, h, 0.34, 0.34, HIGH);
    if (k % 4 === 2) { b.paint('#dcdcd6').box(px, py, h, d, 0.2, 0, HIGH); return; }
    if (k % 4 === 0) { b.paint('#d9a521').box(px - o[0] * 0.7, py - o[1] * 0.7, h, d * 0.7, 0.7, 0, 2.3); return; }
    b.paint('#a9b0b2'); for (const z of [0.55, 1.1]) b.box(px, py, h, d, 0.09, z - 0.06, z + 0.06, true);
  });
  along(ring, 1.1, (x, y, o, d, k) => b.paint(k % 2 ? '#26251f' : '#cda233').panel(x, y, heading(o), 0.05, d, HIGH, HIGH + 0.45, PLAIN));
  b.paint('#9aa19e'); walls(b, ring, HIGH, HIGH + 0.45); lid(b, ring, HIGH + 0.45);
  // The underside
  b.paint('#8c9394', 0.35); for (const t of THREE.ShapeUtils.triangulateShape(ring.map(([x, y]) => new THREE.Vector2(x, y)), [])) { const [p, q, r] = t.map((i): P3 => [ring[i][0], ring[i][1], HIGH]); b.tri(p, q, r, [0, 0, -1]); }
  const mx = ring.reduce((s, p) => s + p[0] / ring.length, 0), my = ring.reduce((s, p) => s + p[1] / ring.length, 0);
  let far = 0, a = 0; ring.forEach((p, i) => { const c = ring[(i + 1) % ring.length], d = Math.hypot(c[0] - p[0], c[1] - p[1]); if (d > far) { far = d; a = Math.atan2(c[1] - p[1], c[0] - p[0]); } });
  const spread = (t: number) => { const w = ring.map((p) => p[0] * Math.cos(t) + p[1] * Math.sin(t)); return (Math.max(...w) - Math.min(...w)) / 2; }, hl = spread(a) * 0.6, hw = spread(a + Math.PI / 2) * 0.6;
  // The name on the longest side without water, above the beam
  const doors = mouths(ring, line), [p, q] = ring.map((r, i) => [r, ring[(i + 1) % ring.length]]).filter(([r, e]) => doors.every((m) => Math.abs((m.x - r[0]) * (e[1] - r[1]) - (m.y - r[1]) * (e[0] - r[0])) > 1)).sort((r, e) => gap([r[0]], r[1][0], r[1][1]) - gap([e[0]], e[1][0], e[1][1])).pop()!, d = gap([p], q[0], q[1]);
  const o: P2 = [(q[1] - p[1]) / d, -(q[0] - p[0]) / d], cx = (p[0] + q[0]) / 2, cy = (p[1] + q[1]) / 2, high = Math.min(0.45, (d - 1) / 25);
  b.paint('#e9e8e2').box(cx + o[0] * 0.05, cy + o[1] * 0.05, heading(o), high * 24 + 0.6, 0.16, HIGH + 0.5, HIGH + 0.75 + high * 1.5, true);
  hip(b, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): P3 => [mx + Math.cos(a) * hl * i - Math.sin(a) * hw * j, my + Math.sin(a) * hl * i + Math.cos(a) * hw * j, 0]), 0, HIGH + 1.3, 3, '#a6aeab');
  return { at: [cx + o[0] * 0.16, cy + o[1] * 0.16, HIGH + 0.62 + high * 0.75] as P3, out: o, high };
}

/** The covered bend: a ridge of rock with a dark mouth wherever the river goes in or out. */
export function cave(b: Builder, ring: P3[], line: P3[]) {
  const HIGH = 5.2, STEP = 2.2, pts: { p: P2; o: P2 }[] = [];
  ring.forEach((a, i) => { const c = ring[(i + 1) % ring.length], d = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.max(1, Math.round(d / STEP)), o: P2 = [(c[1] - a[1]) / d, -(c[0] - a[0]) / d]; for (let k = 0; k < n; k++) pts.push({ p: [a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n], o }); });
  const rows = [0, 1.7, 3.6, HIGH], n = pts.length, doors = mouths(ring, line), at = (i: number, r: number): P3 => { const k = i % n, { p, o } = pts[k], e = [0.55, 0.35, 0.15, -0.5][r] * (0.4 + 1.2 * chance(k * 4 + r)); return [p[0] + o[0] * e, p[1] + o[1] * e, r ? rows[r] + (chance(k * 4 + r + 0.5) - 0.5) * 0.9 : 0]; };
  for (let i = 0; i < n; i++) {
    const o = pts[i].o, mouth = doors.some((m) => Math.hypot(m.x - pts[i].p[0], m.y - pts[i].p[1]) < 3.6);
    for (let r = 0; r < 3; r++) {
      if (mouth && r < 2) { b.paint(DARK); const back = (q: P3): P3 => [q[0] - o[0] * 2.5, q[1] - o[1] * 2.5, q[2]]; b.quad(back(at(i, r)), back(at(i + 1, r)), back(at(i + 1, r + 1)), back(at(i, r + 1)), [o[0], o[1], 0]); continue; }
      const tilt = (chance(i * 9 + r) - 0.5) * 0.7; b.paint(shade.set(ROCK[Math.floor(chance((i >> 2) + r * 50) * ROCK.length)]).multiplyScalar(0.88 + 0.2 * chance(i * 5 + r))).quad(at(i, r), at(i + 1, r), at(i + 1, r + 1), at(i, r + 1), unit([o[0] - o[1] * tilt, o[1] + o[0] * tilt, 0.15 + r * 0.25]), undefined, r === 0);
    }
  }
  const top = Array.from({ length: n }, (_, i) => at(i, 3)), c = new THREE.Color();
  THREE.ShapeUtils.triangulateShape(top.map(([x, y]) => new THREE.Vector2(x, y)), []).forEach((t, k) => { const [p, q, r] = t.map((i) => top[i]); b.paint(c.set(['#59603f', '#666a4b', '#4f5839', ROCK[k % 5]][Math.floor(chance(k) * 4)])).tri(p, q, r, [0, 0, 1]); });
}

/** A round raft: a yellow tub on a black tyre, green seat backs, nine people. */
export function raftModel() {
  const p = new Pile(), SHIRT = ['#c8453b', '#3f73b0', '#e6c04a', '#f0f0ea', '#4d9367', '#d77f3a', '#6c5a9c', '#ececec', '#2f3b48'], SKIN = ['#c99a72', '#a9764f', '#e0b48c'];
  p.add(new THREE.TorusGeometry(1.7, 0.3, 6, 20).rotateX(Math.PI / 2).translate(0, 0.22, 0), '#1d1f20').lathe(0, 0, 0, [[1.72, 0.35], [1.66, 1.1], [1.52, 1.14], [1.5, 0.45], [0, 0.45]], '#dfa414', 18);
  p.add(new THREE.CylinderGeometry(0.3, 0.4, 0.5, 10).translate(0, 0.7, 0), '#4c5750').add(new THREE.TorusGeometry(0.5, 0.05, 4, 14).rotateX(Math.PI / 2).translate(0, 1, 0), '#d9d9d4');
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), put = (g: THREE.BufferGeometry, colour: string) => p.add(g.rotateY(-a).translate(c * 1.3, 0, s * 1.3), colour);
    put(new THREE.BoxGeometry(0.2, 0.34, 0.74).translate(0.32, 1.24, 0), '#2f9a4c'); put(new THREE.BoxGeometry(0.24, 0.52, 0.42).translate(0.02, 1, 0), SHIRT[i]);
    put(new THREE.BoxGeometry(0.5, 0.16, 0.36).translate(-0.24, 0.72, 0), '#3d4a5c'); put(new THREE.SphereGeometry(0.13, 7, 5).translate(0, 1.41, 0), SKIN[i % 3]); put(new THREE.SphereGeometry(0.14, 7, 3, 0, Math.PI * 2, 0, 1.5).translate(0.02, 1.43, 0), '#1f1b19');
  }
  return p.geometry();
}

/** The ride's big hall, dressed as a power station: pale panels without a window, and a wide low gate under a tall front wherever the river runs through. */
export function hall(b: Builder, ring: P3[], line: P3[]) {
  const HIGH = 11, PALE = ['#c9c6bc', '#c2bfb5', '#cfccc3'], ROW = HIGH / 4;
  b.paint('#8e8b82'); lid(b, ring, HIGH - 0.7);
  walls(b, ring, 0, 0.6);
  along(ring, 4, (x, y, o, d, k) => {
    const h = heading(o);
    for (let r = 0; r < 4; r++) b.paint(PALE[Math.floor(chance(k * 7 + r) * 3)]).panel(x, y, h, 0, d, r * ROW, (r + 1) * ROW, PLAIN);
    b.paint('#8f8c82'); for (let r = 1; r < 4; r++) b.panel(x, y, h, 0.03, d, r * ROW - 0.04, r * ROW + 0.04, PLAIN);
    b.panel(x - o[1] * d * 0.5, y + o[0] * d * 0.5, h, 0.03, 0.08, 0, HIGH, PLAIN);
    // Streaks where rain runs down
    for (let s = 0; s < 3; s++) { const t = (chance(k * 5 + s) - 0.5) * d * 0.8; b.paint('#b3afa3').panel(x - o[1] * t, y + o[0] * t, h, 0.02, 0.2 + chance(k + s) * 0.4, HIGH - 1.5 - chance(k * 3 + s) * 3, HIGH, PLAIN); }
  });
  b.paint('#a5a298'); ring.forEach((a, i) => { const c = ring[(i + 1) % ring.length]; bar(b, [a[0], a[1], HIGH], [c[0], c[1], HIGH], 0.28); });
  const signs: { at: P3; out: P2 }[] = [];
  for (const { x, y, u, room } of mouths(ring, line)) {
    const w = Math.min(10, 2 * room), o = [u[1], -u[0]], h = heading([o[0], o[1]]), at = (s: number, e: number, z: number): P3 => [x + u[0] * s + o[0] * e, y + u[1] * s + o[1] * e, z]; if (w < 4) continue;
    // The front is narrower at the top and stands a little higher than the hall
    const T = HIGH + 2.4, G = 4, g = w * 0.42, E = 0.7, n: P3 = [o[0], o[1], 0], wide = (z: number) => (w / 2) * (z > 8.5 ? 1 - ((z - 8.5) / (T - 8.5)) * 0.22 : 1);
    b.paint('#d3d0c7').quad(at(-w / 2, E, G), at(w / 2, E, G), at(w / 2, E, 8.5), at(-w / 2, E, 8.5), n); b.quad(at(-w / 2, E, 8.5), at(w / 2, E, 8.5), at(wide(T), E, T), at(-wide(T), E, T), n);
    b.quad(at(-wide(T), E, T), at(wide(T), E, T), at(wide(T), -0.4, T), at(-wide(T), -0.4, T), [0, 0, 1]); b.quad(at(-wide(T), -0.4, HIGH), at(wide(T), -0.4, HIGH), at(wide(T), -0.4, T), at(-wide(T), -0.4, T), [-o[0], -o[1], 0]);
    for (const s of [-1, 1]) { b.quad(at(s * g, E, 0), at(s * w / 2, E, 0), at(s * w / 2, E, G), at(s * g, E, G), n); b.quad(at(s * w / 2, 0, 0), at(s * w / 2, E, 0), at(s * w / 2, E, 8.5), at(s * w / 2, 0, 8.5), [u[0] * s, u[1] * s, 0]); b.quad(at(s * w / 2, -0.4, 8.5), at(s * w / 2, E, 8.5), at(s * wide(T), E, T), at(s * wide(T), -0.4, T), [u[0] * s, u[1] * s, 0.2]); }
    b.paint(DARK).quad(at(-g, 0.08, 0), at(g, 0.08, 0), at(g, 0.08, G), at(-g, 0.08, G), n); b.quad(at(-g, 0, G), at(g, 0, G), at(g, E, G), at(-g, E, G), [0, 0, -1]);
    b.paint('#9b988e'); for (const z of [5.6, 7.4, 9.2]) b.panel(x, y, h, E + 0.02, wide(z) * 2, z - 0.03, z + 0.03, PLAIN);
    // A round teal plate
    b.paint('#2f7f7d'); for (let k = 0; k < 20; k++) { const p = (t: number, r: number): P3 => at(Math.cos((t / 20) * Math.PI * 2) * r, E + 0.05, 6.6 + Math.sin((t / 20) * Math.PI * 2) * r); b.tri(at(0, E + 0.05, 6.6), p(k, 1), p(k + 1, 1), n); }
    signs.push({ at: at(0, E + 0.08, 9.9), out: [o[0], o[1]] });
  }
  return signs;
}
