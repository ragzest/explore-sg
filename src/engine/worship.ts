import * as THREE from 'three';
import { Pile } from './landmark-kit';

/**
 * Thian Hock Keng Temple, CHIJMES Hall, the Cathedral of the Good Shepherd, and the pagoda of the Chinese Garden.
 * Drawn on their mapped outlines; heights and details are by eye after photographs, see docs/LANDMARKS.md.
 * Local axes: x along the longer side as mapped (shapes.json), y up, z to the right of it.
 */
const TILE = '#86604c', RIDGE = '#5f8079', TIMBER = '#5e2a20', RED = '#a32c22', STONE = '#b8afa0', GOLD = '#c99a3b', DARK = '#3c4a52';
const WHITE = '#f4f1e9', CREAM = '#ece5d4', SLATE = '#8d8f8c', BRICK = '#74402f';
type V = [number, number, number];

/** Four-sided faces with their own corners, so that every edge stays sharp. */
function faces(p: Pile, quads: V[][], color: string) {
  const at: number[] = [];
  for (const [a, b, c, d] of quads) at.push(...a, ...b, ...c, ...a, ...c, ...d);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  p.add(g, color);
}
/** A tiled roof of southern Fujian: hollow slopes to the front (+z) and back, and a ridge that sags in the middle and ends in swallowtails. Half sizes w and d. */
function swallow(p: Pile, x: number, y: number, z: number, w: number, d: number, rise: number, dragons = false) {
  const N = dragons ? 10 : 6, K = dragons ? 5 : 3, lift = (s: number) => rise * 0.42 * Math.abs(s) ** 3;
  const at = (i: number, k: number, side: number, drop = 0): V => { const s = (i / N) * 2 - 1, t = k / K; return [x + s * w, y + rise * (1 - t) ** 1.35 + lift(s) * (1 - t * 0.55) - drop, z + side * d * t]; };
  const top: V[][] = [], under: V[][] = [];
  for (const side of [-1, 1]) for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) {
    const q = [at(i, k, side), at(i, k + 1, side), at(i + 1, k + 1, side), at(i + 1, k, side)], u = [at(i, k, side, 0.3), at(i, k + 1, side, 0.3), at(i + 1, k + 1, side, 0.3), at(i + 1, k, side, 0.3)];
    top.push(side > 0 ? q : q.reverse()); under.push(side > 0 ? u.reverse() : u);
  }
  faces(p, top, TILE); faces(p, under, TIMBER);
  // Rolls of tiles down the slope, and a green edge at the eaves
  const n = Math.round(w * 2 / 1.1);
  for (const side of [-1, 1]) {
    for (let j = 0; j <= n; j++) {
      const i = (j / n) * N;
      for (let k = 0; k < K; k += 1) { const a = at(i, k, side), b = at(i, k + 1, side), e = 0.14; faces(p, [side > 0 ? [[a[0] - e, a[1] + 0.12, a[2]], [b[0] - e, b[1] + 0.12, b[2]], [b[0] + e, b[1] + 0.12, b[2]], [a[0] + e, a[1] + 0.12, a[2]]] : [[a[0] + e, a[1] + 0.12, a[2]], [b[0] + e, b[1] + 0.12, b[2]], [b[0] - e, b[1] + 0.12, b[2]], [a[0] - e, a[1] + 0.12, a[2]]]], '#6d4b3b'); }
    }
    for (let i = 0; i < N; i++) { const a = at(i, K, side), b = at(i + 1, K, side), o = side * 0.06; const q: V[] = [[a[0], a[1] - 0.32, a[2] + o], [b[0], b[1] - 0.32, b[2] + o], [b[0], b[1] + 0.12, b[2] + o], [a[0], a[1] + 0.12, a[2] + o]]; faces(p, [side > 0 ? q : q.reverse()], RIDGE); }
  }
  // Gable ends and the ridge
  for (const e of [0, N]) for (const side of [-1, 1]) for (let k = 0; k < K; k++) {
    const a = at(e, k, side), b = at(e, k + 1, side), base = y - 0.2, q: V[] = [a, b, [b[0], base, b[2]], [a[0], base, a[2]]];
    faces(p, [(e ? 1 : -1) * side > 0 ? q.reverse() : q], '#c9bfae');
  }
  const M = 14;
  for (let i = 0; i < M; i++) {
    const s0 = (i / M) * 2 - 1, s1 = ((i + 1) / M) * 2 - 1, over = 1.04, a = y + rise + lift(s0), b = y + rise + lift(s1), g = new THREE.BoxGeometry(Math.hypot((s1 - s0) * w * over, b - a) + 0.05, 0.62, 0.42);
    p.add(g.rotateZ(Math.atan2(b - a, (s1 - s0) * w * over)).translate(x + ((s0 + s1) / 2) * w * over, (a + b) / 2 + 0.25, z), i % 2 ? RIDGE : '#71938b');
  }
  for (const s of [-1, 1]) {
    const e = x + s * w * 1.03, h = y + rise + lift(1);
    p.add(new THREE.ConeGeometry(0.22, 1.9, 5).rotateZ(-s * 0.9).translate(e + s * 0.6, h + 0.85, z), RIDGE);
    if (dragons) {
      // A curled body on the ridge
      p.add(new THREE.TorusGeometry(0.6, 0.17, 5, 12, Math.PI * 1.35).rotateZ(s > 0 ? -0.5 : 1.6).translate(x + s * w * 0.72, y + rise + lift(0.72) + 1.25, z), '#4f7d6c').add(new THREE.IcosahedronGeometry(0.32, 0).translate(x + s * w * 0.72 - s * 0.7, y + rise + lift(0.72) + 1.5, z), GOLD);
    }
  }
}
/** A hall: stone steps, red posts and panels, gilded beams, and a roof. Its front looks to +z. */
function hall(p: Pile, x: number, z: number, w: number, d: number, h: number, bays: number, over: number, rise: number, parts: number[], dragons = false) {
  p.box(x, 0, z, w * 2 + 2.4, 0.45, d * 2 + 2.4, STONE).box(x, 0.45, z - 0.5, w * 2, h - 0.45, d * 2 - 3, '#b5a792');
  for (let i = 0; i <= bays; i++) for (const s of [-1, 1]) { const q = x + ((i / bays) * 2 - 1) * w; p.add(new THREE.CylinderGeometry(0.27, 0.3, h - 0.6, 8).translate(q, h / 2 + 0.15, z + s * d), i % 2 || s < 0 ? RED : STONE).box(q, 0.45, z + s * d, 0.9, 0.35, 0.9, STONE); }
  const wide = (w * 2) / bays;
  for (let i = 0; i < bays; i++) {
    const q = x + (((i + 0.5) / bays) * 2 - 1) * w, door = i === (bays - 1) / 2 || bays > 4 && i % 2 === 0;
    p.box(q, 0.45, z + d - 1.95, wide * 0.62, h - 1.7, 0.16, door ? '#2c2220' : TIMBER);
    if (door) for (const s of [-1, 1]) p.box(q + s * wide * 0.15, 0.75, z + d - 1.84, wide * 0.2, h - 2.4, 0.06, GOLD); else p.add(new THREE.CylinderGeometry(wide * 0.2, wide * 0.2, 0.12, 14).rotateX(Math.PI / 2).translate(q, h * 0.5, z + d - 1.84), RIDGE);
  }
  for (const s of [-1, 1]) p.box(x, h - 0.75, z + s * d, w * 2 + 0.5, 0.35, 0.4, RED).box(x, h - 0.4, z + s * d, w * 2 + 0.7, 0.4, 0.55, GOLD);
  let from = -1;
  const total = parts.reduce((a, b) => a + b, 0), W = w + over;
  parts.forEach((part, i) => {
    const to = from + (2 * part) / total, mid = parts.length > 1 && i === (parts.length - 1) / 2;
    swallow(p, x + ((from + to) / 2) * W, h + (mid ? 0.75 : 0), z, ((to - from) / 2) * W + (mid ? 0.3 : 0), d + over, rise, dragons && mid || dragons && parts.length > 1);
    from = to;
  });
  for (const s of [-1, 1]) if (dragons) p.add(new THREE.IcosahedronGeometry(0.62, 1).scale(1, 1.15, 1).translate(x + s * wide * 0.33, h - 1.45, z + d + 0.5), '#d23a26').box(x + s * wide * 0.33, h - 2.7, z + d + 0.5, 0.16, 0.6, 0.16, GOLD);
}
export function thianhock(p: Pile) {
  // Telok Ayer Street runs along z = 23.9 here, seen from behind: the outline is turned so that its front looks to +z
  p.box(0.8, 0, 11.5, 71, 0.22, 24, STONE).box(7.5, 0, -11, 42, 0.22, 25, STONE);
  hall(p, 7.5, 17.6, 12.5, 4.6, 5.4, 5, 1.6, 3, [3, 4, 3], true);
  hall(p, 7.5, 0.5, 9, 6.6, 6.8, 3, 2.2, 4.2, [1], true);
  hall(p, 7.5, -17.2, 12.5, 4.2, 5.6, 5, 1.4, 3, [3, 4, 3]);
  // Galleries along both sides of the courts
  for (const s of [-1, 1]) {
    const q = new Pile();
    hall(q, 0, 0, 17, 2, 3.8, 7, 0.8, 1.7, [1]);
    p.keep(q.geometry().rotateY(-s * Math.PI / 2).translate(7.5 + s * 17.4, 0, -1));
  }
  // The pavilion Chong Wen Ge with its two small towers, and the assembly hall on the other side
  hall(p, -25, 18, 8, 3.6, 5, 3, 1.4, 2.4, [1], true); hall(p, -25, 6, 8, 3.4, 5, 3, 1.4, 2.4, [1]);
  hall(p, 30.5, 17, 4.2, 5, 4.6, 3, 1, 2.2, [1]); hall(p, 30.5, 1.5, 4.2, 4.5, 4.6, 3, 1, 2.2, [1]);
  for (const x of [-13.4]) tower(p, x, 14, 0.2, 3, 2.2, 3.1, 8, '#dcd2be');
  // The wall on the street
  for (const [a, b] of [[-35, -33.6], [-16.4, -7], [22.2, 25.4]]) p.box((a + b) / 2, 0, 22.9, b - a, 3.1, 0.5, '#e4dac6').box((a + b) / 2, 3.1, 22.9, b - a + 0.3, 0.35, 0.9, RIDGE);
}

/** A tower of `n` storeys with as many sides, each with a balcony, arched windows and a tiled eave whose corners turn up. */
function tower(p: Pile, x: number, z: number, y: number, n: number, r: number, h: number, sides: number, wall: string, turn = 0, eave = '#c4552f') {
  for (let k = 0; k < n; k++) {
    const R = r * (1 - k * 0.055), H = h * (1 - k * 0.025), next = r * (1 - (k + 1) * 0.055), corner = (q: number, i: number, up: number): V => { const a = turn + (i / sides) * Math.PI * 2; return [x + Math.cos(a) * q, up, z - Math.sin(a) * q]; };
    const w: V[][] = [], roof: V[][] = [], low: V[][] = [], dark: V[][] = [], rail: V[][] = [], rim: V[][] = [], red: V[][] = [];
    const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < sides; i++) {
      const top = y + H - 0.55, quad = (q: number, a: number, b: number, t0 = 0, t1 = 1): V[] => [mix(corner(q, i, a), corner(q, i + 1, a), t0), mix(corner(q, i, a), corner(q, i + 1, a), t1), mix(corner(q, i, b), corner(q, i + 1, b), t1), mix(corner(q, i, b), corner(q, i + 1, b), t0)];
      w.push(quad(R, y, y + H)); dark.push(quad(R + 0.05, y + H * 0.22, y + H * 0.62, 0.36, 0.64));
      for (const t of [0.0, 0.93]) red.push(quad(R + 0.06, y, y + H, t, t + 0.07));
      rail.push(quad(R + 0.62, y, y + 0.85)); rim.push(quad(R + 0.66, y + 0.72, y + 0.9));
      // The eave hangs lowest in the middle of each side
      const S = 6, out = R * 1.36 + 0.5;
      for (let j = 0; j < S; j++) {
        const f = (t: number, q: number, up: number): V => { const v = mix(corner(q, i, up), corner(q, i + 1, up), t); if (q === out) v[1] += 0.85 * Math.abs(t * 2 - 1) ** 3; return v; };
        const a = j / S, b = (j + 1) / S;
        roof.push([f(a, out, top), f(b, out, top), f(b, next, y + H + 0.55), f(a, next, y + H + 0.55)]);
        low.push([f(b, out, top - 0.18), f(a, out, top - 0.18), f(a, R, top + 0.1), f(b, R, top + 0.1)]);
        rim.push([f(a, out, top - 0.2), f(b, out, top - 0.2), f(b, out, top + 0.06), f(a, out, top + 0.06)]);
      }
    }
    faces(p, w, wall); faces(p, dark, '#3b3230'); faces(p, red, RED); faces(p, rail, '#f7f3ea'); faces(p, rim, '#dcd3bd'); faces(p, roof, eave); faces(p, low, TIMBER);
    y += H;
  }
  const R = r * (1 - n * 0.055), S = sides * 2, ring = (q: number, up: number, i: number, curl: number): V => { const a = turn + (i / S) * Math.PI * 2, k = i % 2 ? Math.cos(Math.PI / sides) : 1; return [x + Math.cos(a) * q * k, y + up + (i % 2 ? 0 : curl), z - Math.sin(a) * q * k]; };
  const prof: [number, number, number][] = [[R * 1.36 + 0.5, -0.1, 0.8], [R * 0.75, 0.9, 0.1], [R * 0.3, 2.1, 0], [0.12, 3, 0]];
  const cap: V[][] = [];
  for (let k = 0; k < 3; k++) for (let i = 0; i < S; i++) cap.push([ring(prof[k][0], prof[k][1], i, prof[k][2]), ring(prof[k][0], prof[k][1], i + 1, prof[k][2]), ring(prof[k + 1][0], prof[k + 1][1], i + 1, prof[k + 1][2]), ring(prof[k + 1][0], prof[k + 1][1], i, prof[k + 1][2])]);
  faces(p, cap, eave);
  p.lathe(x, y + 2.8, z, [[0.3, 0], [0.42, 0.3], [0.14, 0.55], [0.3, 0.9], [0.1, 1.2], [0.2, 1.5], [0.05, 1.8], [0, r * 0.5 + 1.8]], GOLD, 8);
  return y;
}
/** Seven storeys on a six-sided terrace with a white balustrade. */
export function pagoda(p: Pile) {
  const R = 15.2, six = (r: number, y: number, h: number, color: string) => p.add(new THREE.CylinderGeometry(r, r, h, 6).rotateY(Math.PI / 6 + Math.PI / 3 + Math.PI / 2).translate(0, y + h / 2, 0), color);
  six(R, -0.6, 1.9, '#e9e4d8'); six(R - 0.5, 1.3, 0.05, '#cfc6b4'); six(8.4, 1.35, 0.8, '#f0ebdf');
  for (let i = 0; i < 6; i++) for (let k = 0; k < 9; k++) {
    // One opening, for the steps
    if (i === 4 && k > 2 && k < 6) continue;
    const a = (i / 6) * Math.PI * 2, b = ((i + 1) / 6) * Math.PI * 2, t = (k + 0.5) / 9, q = R - 0.25, x = q * (Math.cos(a) * (1 - t) + Math.cos(b) * t), z = -q * (Math.sin(a) * (1 - t) + Math.sin(b) * t), turn = a + Math.PI / 6 + Math.PI / 2;
    p.add(new THREE.BoxGeometry(q / 9, 0.75, 0.16).rotateY(turn).translate(x, 1.72, z), '#faf7f0').add(new THREE.BoxGeometry(0.26, 1.15, 0.26).rotateY(turn).translate(x, 1.9, z), '#faf7f0');
  }
  for (let k = 0; k < 6; k++) p.box(0, -0.6, R * 0.87 + 0.3 + k * 0.4, 5.2, 1.7 - k * 0.3, 0.4, '#dcd5c6');
  tower(p, 0, 0, 2.15, 7, 5.6, 4, 8, '#f4f0e6', Math.PI / 8);
}

/** A pitched roof along x, from x0 to x1, with its white gables. */
function pitched(p: Pile, x0: number, x1: number, z: number, w: number, y: number, rise: number, roof: string, wall: string, over = 0.6) {
  const s = new THREE.Shape([new THREE.Vector2(-w, 0), new THREE.Vector2(w, 0), new THREE.Vector2(0, rise)]);
  p.add(new THREE.ExtrudeGeometry(s, { depth: x1 - x0, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x0, y, z), wall);
  const W = w + over, low = y - (over * rise) / w, a = x0 - 0.3, b = x1 + 0.3, t = 0.28, top = y + rise;
  faces(p, [
    [[a, low + t, z + W], [b, low + t, z + W], [b, top + t, z], [a, top + t, z]], [[b, low + t, z - W], [a, low + t, z - W], [a, top + t, z], [b, top + t, z]],
    [[b, low, z + W], [a, low, z + W], [a, top, z], [b, top, z]], [[a, low, z - W], [b, low, z - W], [b, top, z], [a, top, z]],
  ], roof);
  for (const e of [a, b]) for (const q of [-1, 1]) { const f: V[] = [[e, low, z + q * W], [e, top, z], [e, top + t, z], [e, low + t, z + q * W]]; faces(p, [(e === b ? 1 : -1) * q > 0 ? f : f.reverse()], wall); }
  for (const q of [-1, 1]) { const f: V[] = [[a, low, z + q * W], [b, low, z + q * W], [b, low + t, z + q * W], [a, low + t, z + q * W]]; faces(p, [q > 0 ? f : f.reverse()], wall); }
}
/** An opening in a wall: a pointed or a round head. `side` 0 looks along z, 1 along x. */
function opening(p: Pile, x: number, y: number, z: number, w: number, h: number, side: number, pointed: boolean, frame: string, depth = 0.14) {
  const s = (k: number) => { const q = new THREE.Shape(), a = (w / 2) * k, b = h * (k > 1 ? 1.02 : 1); q.moveTo(-a, 0); q.lineTo(a, 0); q.lineTo(a, b - a); if (pointed) { q.quadraticCurveTo(a, b, 0, b + a * 0.5); q.quadraticCurveTo(-a, b, -a, b - a); } else q.absarc(0, b - a, a, 0, Math.PI, false); return new THREE.ExtrudeGeometry(q, { depth: k > 1 ? depth : depth * 1.6, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, -(k > 1 ? depth : depth * 1.6) / 2); };
  for (const [k, color] of [[1.25, frame], [1, DARK]] as const) p.add(s(k).rotateY(side ? Math.PI / 2 : 0).translate(x, y, z), color);
}
const spike = (p: Pile, x: number, y: number, z: number, r: number, h: number, color: string) => p.lathe(x, y, z, [[r, 0], [r * 0.8, h * 0.2], [0, h]], color, 4);

/** The former convent chapel: French Gothic, white, with the spire over the door and flying buttresses along the nave. */
export function chijmes(p: Pile) {
  const N = 4.9, A = 8.5, x0 = -14, x1 = 19.2;
  p.box((x0 + x1) / 2, 0, 0, x1 - x0, 14, N * 2, WHITE); pitched(p, x0, x1, 0, N, 14, 5.4, SLATE, WHITE);
  p.box(4.2, 0, 0, 30, 6.4, A * 2, WHITE);
  for (const s of [-1, 1]) {
    faces(p, [s > 0 ? [[-10.8, 6.4, A + 0.3], [19.2, 6.4, A + 0.3], [19.2, 8.6, N], [-10.8, 8.6, N]] : [[19.2, 6.4, -A - 0.3], [-10.8, 6.4, -A - 0.3], [-10.8, 8.6, -N], [19.2, 8.6, -N]]], SLATE);
    for (const x of [-10.8, 19.2]) { const f: V[] = [[x, 6.4, s * (A + 0.3)], [x, 8.6, s * N], [x, 6.4, s * N], [x, 6.4, s * N]]; faces(p, [f, [...f].reverse()], WHITE); }
    p.box(4.2, 6.3, s * A, 30.2, 0.4, 0.5, CREAM).box((x0 + x1) / 2, 13.7, s * N, x1 - x0, 0.45, 0.5, CREAM);
    for (let i = 0; i <= 7; i++) {
      const x = -10.4 + (i / 7) * 29;
      p.box(x, 0, s * (A + 0.55), 0.75, 8.2, 1.3, WHITE); spike(p, x, 8.2, s * (A + 0.7), 0.55, 3, WHITE);
      // The flying arch from the buttress to the wall of the nave
      for (let k = 0; k < 4; k++) { const f = (t: number): [number, number] => [A + 0.4 - (A + 0.4 - N) * t, 8 + 4 * Math.sin(t * Math.PI / 2)], [a, ya] = f(k / 4), [b, yb] = f((k + 1) / 4); p.add(new THREE.BoxGeometry(0.42, 0.55, Math.hypot(a - b, ya - yb) + 0.1).rotateX(s * Math.atan2(yb - ya, a - b)).translate(x, (ya + yb) / 2, s * (a + b) / 2), WHITE); }
      if (i < 7) { opening(p, x + 2.07, 1.7, s * (A + 0.02), 1.5, 3.4, 0, true, CREAM); opening(p, x + 2.07, 9.4, s * (N + 0.02), 1.5, 3.2, 0, true, CREAM); }
    }
  }
  // The round end with its ring of windows
  const apse = (r: number, y: number, h: number, color: string) => p.add(new THREE.CylinderGeometry(r, r, h, 10).translate(-17.6, y + h / 2, -0.4), color);
  apse(5.3, 0, 12.6, WHITE); apse(5.6, 12.4, 0.4, CREAM);
  p.add(new THREE.ConeGeometry(5.9, 5, 10).translate(-17.6, 15.2, -0.4), SLATE);
  for (let i = 0; i < 5; i++) { const a = Math.PI + (i - 2) * 0.55, q = new Pile(); opening(q, 0, 5, 5.2, 1.4, 5.4, 0, true, CREAM); p.keep(q.geometry().rotateY(a + Math.PI / 2).translate(-17.6, 0, -0.4)); }
  // Tower and spire over the entrance
  const T = 21.2, h = 2.7;
  p.box(T, 0, 0, h * 2, 21, h * 2, WHITE).box(20.6, 0, 0, 4.6, 9, 9.6, WHITE);
  for (const s of [-1, 1]) { p.box(T, 0, s * 4.4, 1.2, 10.5, 1.2, WHITE); spike(p, T + 1.6, 9, s * 4.3, 0.75, 4.5, WHITE); spike(p, T - 1, 9, s * 4.3, 0.75, 4.5, WHITE); }
  opening(p, T + h + 0.02, 0.2, 0, 2.4, 5, 1, true, CREAM); p.add(new THREE.CylinderGeometry(1.5, 1.5, 0.2, 18).rotateZ(Math.PI / 2).translate(T + h, 10, 0), CREAM).add(new THREE.CylinderGeometry(1.2, 1.2, 0.3, 18).rotateZ(Math.PI / 2).translate(T + h, 10, 0), DARK);
  for (const y of [7.6, 13, 20.6]) p.box(T, y, 0, h * 2 + 0.5, 0.4, h * 2 + 0.5, CREAM);
  for (const q of [-1.1, 1.1]) for (const s of [-1, 1]) { opening(p, T + s * (h + 0.02), 14.2, q, 1.2, 5, 1, true, CREAM); opening(p, T + q, 14.2, s * (h + 0.02), 1.2, 5, 0, true, CREAM); }
  for (const a of [-1, 1]) for (const b of [-1, 1]) { p.box(T + a * h, 0, b * h, 0.9, 21.6, 0.9, WHITE); spike(p, T + a * h, 21.6, b * h, 0.75, 4.6, WHITE); }
  p.lathe(T, 21, 0, [[2.6, 0], [2.3, 0.6], [1.9, 3.2], [0.95, 9], [0, 14.4]], '#dedad0', 8).box(T, 35, 0, 0.14, 1.6, 0.14, DARK).box(T, 35.7, 0, 0.14, 0.14, 0.9, DARK);
}

/** Singapore's oldest Catholic church: a cross in plan with temple fronts, red-brown roofs and a steeple at the eastern end. */
export function shepherd(p: Pile) {
  const H = 9.6, W = 8.7;
  const front = (q: Pile, w: number, x: number, columns: number, y = H) => {
    for (let i = 0; i < columns; i++) { const z = -w + 0.9 + ((w * 2 - 1.8) * i) / (columns - 1); if (i === 0 || i === columns - 1) q.box(x, 0, z, 1.5, y - 1.2, 1.5, WHITE); else q.lathe(x, 0, z, [[0.75, 0], [0.75, 0.4], [0.58, 0.5], [0.5, y - 1.9], [0.72, y - 1.6], [0.72, y - 1.2]], WHITE, 12); }
    q.box(x - 1.4, y - 1.2, 0, 4.6, 1.2, w * 2 + 0.6, CREAM).add(new THREE.CylinderGeometry(0.85, 0.85, 0.2, 18).rotateZ(Math.PI / 2).translate(x + 0.72, y + 1.9, 0), WHITE);
  };
  p.box(0, 0, 0, 61.6, 0.6, W * 2 + 2, STONE).box(13, 0, 0, 17, 0.6, 38, STONE);
  p.box(-0.2, 0, 0, 54, H, W * 2, CREAM); pitched(p, -30.4, 30.4, 0, W, H, 5, BRICK, CREAM, 0.9);
  p.box(-3, H + 3.6, 0, 46, 1.5, 3.4, CREAM); pitched(p, -26, 20, 0, 1.7, H + 5.1, 1, BRICK, CREAM, 0.6);
  front(p, W, 29.8, 6);
  { const q = new Pile(); front(q, W, 29.8, 6); p.keep(q.geometry().rotateY(Math.PI)); }
  // Both arms of the cross, and the porches in the middle of the sides
  for (const s of [-1, 1]) {
    const arm = (x: number, wide: number, long: number, y: number, columns: number) => { const q = new Pile(); q.box(long / 2 - 1, 0, 0, long - 2, y, wide * 2, CREAM); pitched(q, 0, long, 0, wide, y, wide * 0.55, BRICK, CREAM, 0.7); if (columns) front(q, wide, long - 0.8, columns, y); p.keep(q.geometry().rotateY(s * Math.PI / 2).translate(x, 0, 0)); };
    arm(13, 7.6, 18.4, H, 0); arm(-7.6, 3.8, 13.8, 7.4, 4);
    for (let i = 0; i < 5; i++) opening(p, -27 + i * 3.6 + (i > 3 ? 12 : 0), 1.6, s * (W + 0.02), 1.7, 5.6, 0, false, WHITE);
    for (const x of [9, 13, 17]) opening(p, x, 1.6, s * 18.42, 1.9, 5.6, 0, false, WHITE);
    p.box(-14, H - 0.7, s * W, 32, 0.7, 0.9, WHITE);
  }
  for (const s of [-1, 1]) for (const z of [-5, 0, 5]) opening(p, s * 26.82, 1, z, 1.8, 5.8, 1, false, WHITE);
  // Steeple: a square stage with paired columns, an eight-sided one, and the spire
  const X = 25;
  p.box(X, H + 1, 0, 7, 5, 7, CREAM).box(X, H + 6, 0, 7.6, 0.5, 7.6, WHITE).box(X, H + 6.5, 0, 5, 6.4, 5, CREAM);
  for (const a of [-1, 1]) for (const b of [-1, 1]) p.box(X + a * 2.5, H + 6.5, b * 2.5, 0.85, 6.4, 0.85, WHITE);
  for (const s of [-1, 1]) { opening(p, X + s * 2.52, H + 7.4, 0, 1.7, 4.4, 1, false, WHITE); opening(p, X, H + 7.4, s * 2.52, 1.7, 4.4, 0, false, WHITE); }
  p.box(X, H + 12.9, 0, 6.4, 0.6, 6.4, WHITE); pitched(p, X - 3, X + 3, 0, 3, H + 13.5, 1, CREAM, WHITE, 0.2);
  p.lathe(X, H + 13.5, 0, [[2.5, 0], [2.3, 0.3], [2.3, 4.9], [2.8, 5.2], [2.8, 5.7], [2, 6], [1.8, 6.3], [0, 14.4]], CREAM, 8);
  for (let i = 0; i < 8; i++) { const q = new Pile(); opening(q, 0, H + 14.6, 2.14, 0.8, 2.9, 0, false, WHITE); p.keep(q.geometry().rotateY((i + 0.5) * Math.PI / 4).translate(X, 0, 0)); }
  for (const [x, y] of [[X, H + 27.8], [-30, H + 5]]) p.box(x, y, 0, 0.16, 2, 0.16, DARK).box(x, y + 1.2, 0, 0.16, 0.16, 1.1, DARK);
}
export const WORSHIP: Record<string, { draw: (p: Pile) => void; turn: number }> = { thianhock: { draw: thianhock, turn: Math.PI }, chijmes: { draw: chijmes, turn: Math.PI }, shepherd: { draw: shepherd, turn: 0 }, pagoda: { draw: pagoda, turn: 0 } };
