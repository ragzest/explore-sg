import * as THREE from 'three';
import { Lettering } from '../../engine/lettering';
import { M, Pile } from '../../engine/landmark-kit';
import type { Sections } from '../../data/schema';
import { Builder } from '../build';
import { sheet } from '../sheet';
import type { City, Open, Spot } from '../types';
import { bar, cross, lid, sub, unit, walls, type P2, type P3 } from './kit';
import { cave, hall, hut, raftModel, river, rotunda, station } from './rapids';

/**
 * What people recognise Sentosa by. Outlines and lines on the ground plan are mapped; heights and looks are by eye, see
 * docs/city/sentosa.md. Coordinates are scene metres, x east, y north, z up from the ground of each thing's anchor.
 */
const GLOBE = 0, CASTLE = 1, COASTER = 2, RIBBED = 3, CANOPY = 4, SKYWALK = 5, HELIX = 6, CHAIRS = 7, TEMPLE = 8, LOOKOUT = 9, STAND = 10, STAGE = 11, RIVER = 12, HALL = 13, STATION = 14, CAVE = 15, HUT = 16, ROTUNDA = 17;
/** Marks the river among the shapes. */
const RAPIDS = 9;
export interface Shape { option: number; at: P3[]; /** Per point: 1 where a column may stand, 2 more where its leaning legs may too. */ free: number[] }
export function readShapes(s: Sections): Shape[] {
  const out: Shape[] = []; let o = 0;
  s.s_n.forEach((n, i) => { out.push({ option: s.s_opt[i], at: Array.from({ length: n }, (_, k): P3 => [s.s_xyz[(o + k) * 3], s.s_xyz[(o + k) * 3 + 1], s.s_xyz[(o + k) * 3 + 2]]), free: Array.from(s.s_free.subarray(o, o + n)) }); o += n; });
  return out;
}
/** Adds painted three.js shapes, made round 0, 0 with y up, at a place. */
function pour(b: Builder, pile: Pile, x: number, y: number) {
  const g = pile.geometry(), p = g.attributes.position, c = g.attributes.color, col = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const q = [0, 1, 2].map((k): P3 => [x + p.getX(i + k), y - p.getZ(i + k), p.getY(i + k)]);
    const n = unit(cross(sub(q[1], q[0]), sub(q[2], q[0])));
    b.paint(col.setRGB(c.getX(i), c.getY(i), c.getZ(i)));
    b.tri(q[0], q[1], q[2], n);
  }
}
/** An arched roof across an outline: skin between ribs, `gap` metres apart along its longer side. */
function vault(b: Builder, ring: P3[], gap: number, eaves: number, rise: number, skin: string[], rib: string, posts: boolean) {
  const mx = ring.reduce((s, p) => s + p[0] / ring.length, 0), my = ring.reduce((s, p) => s + p[1] / ring.length, 0);
  let best = 0, angle = 0;
  for (let k = 0; k < 36; k++) { const t = (k / 36) * Math.PI, w = ring.map((p) => p[0] * Math.cos(t) + p[1] * Math.sin(t)), d = Math.max(...w) - Math.min(...w); if (d > best) { best = d; angle = t; } }
  const c = Math.cos(angle), s = Math.sin(angle), q = ring.map((p): P2 => [(p[0] - mx) * c + (p[1] - my) * s, (p[1] - my) * c - (p[0] - mx) * s]);
  const from = Math.min(...q.map((p) => p[0])) + 0.5, to = Math.max(...q.map((p) => p[0])) - 0.5, n = Math.round((to - from) / gap), K = 10;
  const widest = Math.max(...q.map((p) => p[1])) - Math.min(...q.map((p) => p[1]));
  const arch = Array.from({ length: n + 1 }, (_, i) => {
    const t = from + ((to - from) * i) / n, hit: number[] = [];
    q.forEach((a, j) => { const e = q[(j + 1) % q.length]; if ((a[0] <= t) !== (e[0] <= t)) hit.push(a[1] + ((e[1] - a[1]) * (t - a[0])) / (e[0] - a[0])); });
    const lo = Math.min(...hit), hi = Math.max(...hit), up = rise * Math.sqrt(Math.min(1, ((hi - lo) / widest) * 1.2));
    return Array.from({ length: K + 1 }, (_, k): P3 => { const w = lo + ((hi - lo) * k) / K; return [mx + t * c - w * s, my + t * s + w * c, eaves + up * Math.sin((Math.PI * k) / K) ** 0.8]; });
  });
  for (let i = 0; i < n; i++) for (let k = 0; k < K; k++) {
    const [a, d, e, f] = [arch[i][k], arch[i + 1][k], arch[i + 1][k + 1], arch[i][k + 1]], m = cross(sub(d, a), sub(f, a)), o = unit(m[2] < 0 ? [-m[0], -m[1], -m[2]] : m);
    b.paint(skin[(i + k) % skin.length]).quad(a, d, e, f, o); b.quad(a, d, e, f, [-o[0], -o[1], -o[2]]);
  }
  b.paint(rib);
  arch.forEach((a, i) => {
    for (let k = 0; k < K; k++) bar(b, [a[k][0], a[k][1], a[k][2] + 0.25], [a[k + 1][0], a[k + 1][1], a[k + 1][2] + 0.25], 0.38);
    if (posts && i % 3 === 1) for (const k of [0, K]) b.post(a[k][0], a[k][1], angle, 0.5, 0.5, a[k][2]);
  });
  for (const k of [0, K]) for (let i = 0; i < n; i++) bar(b, arch[i][k], arch[i + 1][k], 0.3);
}

// ---- Far Far Away: cream walls, red-brown roofs, a crowd of round turrets
const CREAM = '#e6dcc4', TILE = '#63423b', TRIM = '#cfc2a4', GLASS = '#3b4650';
function turret(p: Pile, x: number, z: number, r: number, foot: number, top: number) {
  p.lathe(x, 0, z, [[r, foot], [r, top - 3.4], [r * 1.32, top - 2.2], [r * 1.32, top], [r * 1.18, top]], CREAM, 14);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; p.add(new THREE.BoxGeometry(r * 0.42, 0.9, 0.3).rotateY(-a + Math.PI / 2).translate(x + Math.cos(a) * r * 1.26, top + 0.45, z + Math.sin(a) * r * 1.26), TRIM); }
  p.add(new THREE.CylinderGeometry(r * 0.82, r * 0.82, 2.6, 12, 1, true).translate(x, top + 1.3, z), CREAM).add(new THREE.ConeGeometry(r * 1.12, r * 2.9, 14).translate(x, top + 2.6 + r * 1.45, z), TILE);
  p.add(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 4, 1, true).translate(x, top + 3.4 + r * 2.9, z), '#5a5a5a').add(new THREE.BoxGeometry(1.3, 0.6, 0.05).translate(x + 0.65, top + 4.2 + r * 2.9, z), '#b03a3f');
  for (let y = foot + 4; y < top - 5; y += 5) for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.5; p.add(new THREE.BoxGeometry(0.6, 1.7, 0.12).rotateY(-a + Math.PI / 2).translate(x + Math.cos(a) * r * 1.0, y, z + Math.sin(a) * r * 1.0), GLASS); }
}
function castle(b: Builder, ring: P3[], x: number, y: number) {
  const HIGH = 13;
  b.paint(CREAM); walls(b, ring, 0, HIGH); b.paint('#8b857a'); lid(b, ring, HIGH);
  const p = new Pile();
  ring.forEach((a, i) => {
    const c = ring[(i + 1) % ring.length], d = Math.hypot(c[0] - a[0], c[1] - a[1]), u = [(c[0] - a[0]) / d, (c[1] - a[1]) / d], h = Math.atan2(u[1], -u[0]), n = Math.floor(d / 4.2);
    for (let k = 0; k < Math.floor(d / 1.9); k++) b.paint(CREAM).box(a[0] + u[0] * (k * 1.9 + 0.9), a[1] + u[1] * (k * 1.9 + 0.9), h, 1.1, 0.5, HIGH, HIGH + 1.1);
    for (let k = 0; k < n; k++) {
      const s = ((k + 0.5) * d) / n, o = [u[1], -u[0]], f = Math.atan2(o[0], o[1]), wx = a[0] + u[0] * s, wy = a[1] + u[1] * s;
      for (const [z, t] of [[1.2, 2.6], [5.4, 2.4], [9.2, 2]]) { b.paint(TRIM).panel(wx, wy, f, 0.06, 1.9, z - 0.3, z + t + 0.4, [0.001, 0.001, 0.001, 0.001]); b.paint(GLASS, 0.35).panel(wx, wy, f, 0.1, 1.2, z, z + t, [0.001, 0.001, 0.001, 0.001]); }
    }
    if (d > 13 && i % 2 === 0) turret(p, a[0] - x, y - a[1], 2, 0, 17 + ((i * 7) % 5));
  });
  // The keep in the middle, with steep roofs and the tallest tower
  p.box(0, HIGH - 1, 0, 22, 8, 14, CREAM).add(new THREE.ConeGeometry(12.4, 9, 4, 1).rotateY(Math.PI / 4).scale(1.18, 1, 0.75).translate(0, HIGH + 11.5, 0), TILE);
  turret(p, 0, 0, 3.4, HIGH, 33); turret(p, -9.5, -5.5, 2.3, HIGH - 1, 27); turret(p, 9.5, -5.5, 2.1, HIGH - 1, 25); turret(p, -9.5, 5.5, 2, HIGH - 1, 23); turret(p, 9.5, 5.5, 2.3, HIGH - 1, 28);
  pour(b, p, x, y);
}

// ---- Coasters. Rails, a spine under them, and white columns
const PAINTS = [['#2c62ad', '#4f86c9'], ['#b5332f', '#c95a4d'], ['#3f7f52', '#d8c25a'], ['#8a6a3e', '#cfae6a'], ['#8c4f9a', '#d9b24e']];
function coaster(b: Builder, { at: track, option, free }: Shape) {
  const [spine, rail] = PAINTS[option], n = track.length, big = option < 2, side = track.map((p, i): P3 => { const a = track[(i + n - 1) % n], c = track[(i + 1) % n]; return unit([c[1] - a[1], a[0] - c[0], 0]); });
  const at = (i: number, s: number, up: number): P3 => { const p = track[i % n], q = side[i % n]; return [p[0] + q[0] * s, p[1] + q[1] * s, p[2] + up]; }, half = big ? 0.75 : 0.45;
  for (let i = 0; i < n; i++) {
    b.paint(spine); bar(b, at(i, 0, big ? -1 : -0.5), at(i + 1, 0, big ? -1 : -0.5), big ? 0.38 : 0.2, 4);
    b.paint(rail); for (const s of [-half, half]) bar(b, at(i, s, 0), at(i + 1, s, 0), 0.12, 3);
    bar(b, at(i, -half, 0), at(i, 0, big ? -1 : -0.5), 0.1, 3); bar(b, at(i, half, 0), at(i, 0, big ? -1 : -0.5), 0.1, 3);
    // No column where another piece of track runs underneath
    if (i % (big ? 4 : 3)) continue;
    const p = track[i], under = track.some((q, k) => Math.abs(k - i) > 4 && Math.abs(k - i) < n - 4 && q[2] < p[2] && Math.hypot(q[0] - p[0], q[1] - p[1]) < 2.4);
    if (!under && free[i] && p[2] > 1.6) { b.paint('#e9ecec').post(p[0], p[1], Math.atan2(side[i][0], side[i][1]), big ? 0.62 : 0.3, big ? 0.62 : 0.3, p[2] - (big ? 1.2 : 0.6)); }
    if (big && !under && free[i] > 2 && p[2] > 18) for (const s of [-1, 1]) { const f = at(i, s * p[2] * 0.2, 0), low: P3 = [f[0], f[1], 0.05]; if (!track.some((q) => Math.hypot(q[0] - (f[0] + p[0]) / 2, q[1] - (f[1] + p[1]) / 2) < 2 && q[2] < p[2] - 2)) bar(b, low, at(i, 0, -1.4), 0.24, 4); }
  }
}

function helix(b: Builder, x: number, y: number, tall: number) {
  const p = new Pile(), white = '#f1f2f0';
  p.lathe(0, 0, 0, [[4.6, 0], [4.6, 0.5], [0, 0.5]], '#c9c4b8', 24).add(new THREE.CylinderGeometry(0.75, 0.95, tall, 14).translate(0, tall / 2, 0), white);
  for (let i = 0; i < 40; i++) { const a = i * 0.55; p.add(new THREE.BoxGeometry(1.1, 0.22, 0.3).rotateY(-a).translate(Math.cos(a) * 1.05, 1 + (i / 40) * (tall - 2), Math.sin(a) * 1.05), '#d64541'); }
  // The ring of open seats, halfway up
  const y0 = tall * 0.62;
  p.add(new THREE.TorusGeometry(2.9, 0.22, 6, 28).rotateX(Math.PI / 2).translate(0, y0 + 2.2, 0), white).add(new THREE.TorusGeometry(2.9, 0.16, 6, 28).rotateX(Math.PI / 2).translate(0, y0, 0), '#d64541');
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); p.add(new THREE.BoxGeometry(0.12, 2.2, 0.12).translate(c * 2.9, y0 + 1.1, s * 2.9), white).add(new THREE.BoxGeometry(0.55, 0.9, 0.55).rotateY(-a).translate(c * 3.3, y0 + 0.75, s * 3.3), '#33414a'); if (i % 4 === 0) p.add(new THREE.BoxGeometry(2.2, 0.16, 0.16).rotateY(-a).translate(c * 1.8, y0 + 2.2, s * 1.8), white); }
  p.add(new THREE.SphereGeometry(1.2, 12, 8).translate(0, tall + 0.6, 0), '#d64541');
  pour(b, p, x, y);
}

function skywalk(b: Builder, line: P3[]) {
  const n = line.length, side = line.map((_, i): P3 => { const a = line[Math.max(0, i - 1)], c = line[Math.min(n - 1, i + 1)]; return unit([c[1] - a[1], a[0] - c[0], 0]); }), at = (i: number, s: number, z: number): P3 => [line[i][0] + side[i][0] * s, line[i][1] + side[i][1] * s, line[i][2] + z];
  for (let i = 0; i + 1 < n; i++) {
    b.paint('#8d8f8b').quad(at(i, -1, 0), at(i, 1, 0), at(i + 1, 1, 0), at(i + 1, -1, 0), [0, 0, 1]);
    b.paint('#b9bdba').quad(at(i, -1, -0.35), at(i, 1, -0.35), at(i + 1, 1, -0.35), at(i + 1, -1, -0.35), [0, 0, -1]);
    for (const s of [-1, 1]) {
      const o: P3 = [side[i][0] * s, side[i][1] * s, 0];
      b.paint('#d7dad7').quad(at(i, s, -0.35), at(i + 1, s, -0.35), at(i + 1, s, 0.1), at(i, s, 0.1), o);
      b.paint('#e6e8e6'); bar(b, at(i, s, 1.15), at(i + 1, s, 1.15), 0.05, 3); bar(b, at(i, s, 0.6), at(i + 1, s, 0.6), 0.025, 3); bar(b, at(i, s, 0), at(i, s, 1.15), 0.04, 3);
      // A truss below the deck
      b.paint('#c6cbc9'); bar(b, at(i, s * 0.8, -1.3), at(i + 1, s * 0.8, -1.3), 0.09, 3); bar(b, at(i, s * 0.8, i % 2 ? -0.3 : -1.3), at(i + 1, s * 0.8, i % 2 ? -1.3 : -0.3), 0.06, 3);
    }
    if (i % 5 === 3) for (const s of [-0.8, 0.8]) { const q = at(i, s, 0); b.paint('#c6cbc9').post(q[0], q[1], 0, 0.36, 0.36, q[2] - 1.3); }
  }
  // The lift and stairs at the lower end
  const [x, y, z] = line[0], h = Math.atan2(side[0][0], side[0][1]), f = [line[0][0] - line[1][0], line[0][1] - line[1][1]], d = Math.hypot(f[0], f[1]), cx = x + (f[0] / d) * 2.6, cy = y + (f[1] / d) * 2.6;
  for (let k = 0; k < 14; k++) b.paint(['#76825f', '#8f9676', '#667354', '#a29d7e'][(k * 5 + (k >> 2)) % 4]).box(cx, cy, h, 4.4, 4.4, (k * (z + 6.4)) / 14, ((k + 1) * (z + 6.4)) / 14);
  b.paint('#d9dbd6').box(cx, cy, h, 4.9, 4.9, z + 6.4, z + 6.7, true);
}

/** Towers, cable and chairs. Each stands on its own ground, because the line climbs a hill. */
function chairs(b: Builder, line: P3[]) {
  const HIGH = 7.5;
  let run = 0, next = 6, post = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], c = line[i + 1], d = Math.hypot(c[0] - a[0], c[1] - a[1]), u = [(c[0] - a[0]) / d, (c[1] - a[1]) / d], h = Math.atan2(u[0], u[1]), n = Math.max(1, Math.round(d / 8));
    const at = (t: number, s: number, z: number): P3 => [a[0] + u[0] * t + u[1] * s, a[1] + u[1] * t - u[0] * s, z];
    b.paint('#3d464a');
    for (let k = 0; k < n; k++) { const p = (k * d) / n, q = ((k + 1) * d) / n; b.quad(at(p, -0.04, HIGH), at(p, 0.04, HIGH), at(q, 0.04, HIGH), at(q, -0.04, HIGH), [0, 0, 1], undefined, true); b.quad(at(p, 0, HIGH - 0.05), at(q, 0, HIGH - 0.05), at(q, 0, HIGH + 0.05), at(p, 0, HIGH + 0.05), [u[1], -u[0], 0], undefined, true); b.quad(at(p, 0, HIGH - 0.05), at(q, 0, HIGH - 0.05), at(q, 0, HIGH + 0.05), at(p, 0, HIGH + 0.05), [-u[1], u[0], 0], undefined, true); }
    while (next < run + d) {
      const [x, y] = at(next - run, 0, 0); b.at(x, y);
      if (post++ % 4 === 0) { b.paint('#dfe2e0').box(x, y, h, 0.4, 0.4, -0.4, HIGH + 0.3); b.box(x, y, h, 1.8, 0.3, HIGH + 0.1, HIGH + 0.35, true); }
      else { b.paint('#3d464a').box(x, y, h, 0.08, 0.08, HIGH - 2.6, HIGH); b.paint('#c23a35').box(x, y, h, 2, 0.5, HIGH - 2.7, HIGH - 2.55, true); b.box(x - u[0] * 0.25, y - u[1] * 0.25, h, 2, 0.08, HIGH - 2.55, HIGH - 1.9, true); }
      next += 12;
    }
    run += d;
  }
}

/** The mummy's tomb: sandstone without a window, courses and shallow bays, and on the side towards the lagoon two sloping gate towers with guardians. */
function temple(b: Builder, ring: P3[]) {
  const TOP = 27.5; // the height the map gives the building, so that its name stays on the wall
  const rows: [number, number, string][] = [[0, 3, '#968468'], [3, 9, '#b8a585'], [9, 15, '#b09d7d'], [15, 21, '#bba98a'], [21, 25.6, '#b19f80'], [25.6, TOP, '#9d8b6e']];
  b.paint('#a39d92'); lid(b, ring, TOP - 0.9);
  const mx0 = ring.reduce((s, p) => s + p[0] / ring.length, 0), my0 = ring.reduce((s, p) => s + p[1] / ring.length, 0), lie = Math.atan2(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]);
  b.paint('#b9bab4'); for (let k = -3; k <= 3; k++) b.box(mx0 + Math.sin(lie) * k * 5, my0 + Math.cos(lie) * k * 5, lie, 3, 3.4, TOP - 0.9, TOP + 1.1);
  for (const [z0, z1, colour] of rows) { b.paint(colour); walls(b, ring, z0, z1); }
  b.paint('#968468'); for (const [z0, , ] of rows.slice(1)) ring.forEach((a, i) => { const c = ring[(i + 1) % ring.length], d = Math.hypot(c[0] - a[0], c[1] - a[1]); if (d > 4) b.box((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, Math.atan2(c[1] - a[1], -(c[0] - a[0])), d, z0 > 25 ? 0.7 : 0.24, z0 - 0.12, z0 + 0.12, true); });
  // Broad piers that lean back into the wall
  ring.forEach((a, i) => {
    const c = ring[(i + 1) % ring.length], d = Math.hypot(c[0] - a[0], c[1] - a[1]), u = [(c[0] - a[0]) / d, (c[1] - a[1]) / d], o = [u[1], -u[0]], n = Math.floor(d / 11);
    if (d < 14) return;
    for (let k = 0; k <= n; k++) {
      const s = 1.6 + (k * (d - 3.2)) / n, q = (e: number, f: number, z: number): P3 => [a[0] + u[0] * (s + e) + o[0] * f, a[1] + u[1] * (s + e) + o[1] * f, z];
      b.paint(k % 2 ? '#ad9a79' : '#b4a182').quad(q(-1.3, 0.75, 0), q(1.3, 0.75, 0), q(1, 0.12, 20), q(-1, 0.12, 20), [o[0], o[1], 0]);
      for (const e of [-1, 1]) b.quad(q(e * 1.3, 0, 0), q(e * 1.3, 0.75, 0), q(e, 0.12, 20), q(e, 0, 20), [u[0] * e, u[1] * e, 0]);
    }
  });
  const LAKE: P2 = [-1180, -11650], SAND = '#bba785', DARK = '#83705a';
  let best = -Infinity, k = 0;
  ring.forEach((a, i) => { const c = ring[(i + 1) % ring.length], d = Math.hypot(c[0] - a[0], c[1] - a[1]), m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], o = [(c[1] - a[1]) / d, -(c[0] - a[0]) / d], face = o[0] * (LAKE[0] - m[0]) + o[1] * (LAKE[1] - m[1]); if (d > 24 && face > 0 && d - Math.hypot(LAKE[0] - m[0], LAKE[1] - m[1]) * 0.3 > best) { best = d - Math.hypot(LAKE[0] - m[0], LAKE[1] - m[1]) * 0.3; k = i; } });
  const a = ring[k], c = ring[(k + 1) % ring.length], d = Math.hypot(c[0] - a[0], c[1] - a[1]), u = [(c[0] - a[0]) / d, (c[1] - a[1]) / d], o = [u[1], -u[0]], h = Math.atan2(o[0], o[1]), mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2;
  b.at(mx, my);
  const at = (s: number, e: number, z: number): P3 => [mx + u[0] * s + o[0] * e, my + u[1] * s + o[1] * e, z];
  for (const s of [-1, 1]) {
    const w = 5, H = 17, q = (i: number, e: number, z: number) => at(s * 8 + i * w * (1 - (z / H) * 0.16), e ? 2.4 - (z / H) * 1.2 : 0, z);
    for (let j = 0; j < 6; j++) {
      const z0 = (j * H) / 6, z1 = ((j + 1) * H) / 6; b.paint(j % 2 ? SAND : '#b19d7b');
      b.quad(q(-1, 1, z0), q(1, 1, z0), q(1, 1, z1), q(-1, 1, z1), [o[0], o[1], 0.1]);
      for (const i of [-1, 1]) b.quad(q(i, 0, z0), q(i, 1, z0), q(i, 1, z1), q(i, 0, z1), [u[0] * i, u[1] * i, 0]);
    }
    b.paint(DARK).box(...(at(s * 8, 0.8, 0).slice(0, 2) as P2), h, 9.4, 2.4, H, H + 0.8, true);
    // A seated guardian in front of each tower
    const g = at(s * 8, 4, 0); b.paint('#7f6a4c').box(g[0], g[1], h, 3, 2.6, 0, 2.6); b.box(g[0] - o[0] * 0.5, g[1] - o[1] * 0.5, h, 2.2, 1.5, 2.6, 6.4); b.box(g[0] - o[0] * 0.3, g[1] - o[1] * 0.3, h, 1.1, 1.5, 6.4, 7.9);
    for (const e of [-0.4, 0.4]) b.box(g[0] + u[0] * e - o[0] * 0.5, g[1] + u[1] * e - o[1] * 0.5, h, 0.25, 0.25, 7.9, 9);
  }
  const m = at(0, 0.6, 0); b.paint(DARK).box(m[0], m[1], h, 7, 1.6, 9, 11, true); b.paint('#2b2621').panel(mx, my, h, 0.1, 6, 0, 9, [0.001, 0.001, 0.001, 0.001]);
}

/** A timber lookout with a thatched roof, three floors up. */
function lookout(b: Builder, x: number, y: number, ends: P3[]) {
  const WOOD = '#8a6b4a';
  for (const i of [-1, 1]) for (const j of [-1, 1]) b.paint(WOOD).post(x + i * 2.4, y + j * 2.4, 0, 0.34, 0.34, 10.4);
  for (const z of [3.2, 6.4]) { b.paint('#a78660').box(x, y, 0, 5.6, 5.6, z, z + 0.2, true); b.paint(WOOD); for (const [dx, dy, w, d] of [[0, 2.7, 5.6, 0.08], [0, -2.7, 5.6, 0.08], [2.7, 0, 0.08, 5.6], [-2.7, 0, 0.08, 5.6]]) for (const r of [0.55, 1]) b.box(x + dx, y + dy, 0, w, d, z + r, z + r + 0.1); }
  // A hanging bridge joins the two at the upper floor. Each tower brings its half
  const o = ends.reduce((a, e) => (Math.hypot(e[0] - x, e[1] - y) > Math.hypot(a[0] - x, a[1] - y) ? e : a)), d = Math.hypot(o[0] - x, o[1] - y), u = [(o[0] - x) / d, (o[1] - y) / d], from = 2.8, to = d / 2;
  for (let k = 0; k < 4 && to > from; k++) {
    const [p, q] = [k, k + 1].map((i) => from + ((to - from) * i) / 4), sag = (t: number) => 6.6 - 0.5 * Math.sin((Math.PI / 2) * ((t - from) / (to - from))), at = (t: number, s: number, up: number): P3 => [x + u[0] * t + u[1] * s, y + u[1] * t - u[0] * s, sag(t) + up];
    b.paint('#a78660').quad(at(p, -0.7, 0), at(p, 0.7, 0), at(q, 0.7, 0), at(q, -0.7, 0), [0, 0, 1]); b.quad(at(p, -0.7, -0.08), at(p, 0.7, -0.08), at(q, 0.7, -0.08), at(q, -0.7, -0.08), [0, 0, -1]);
    b.paint(WOOD); for (const s of [-0.7, 0.7]) { bar(b, at(p, s, 1), at(q, s, 1), 0.04, 3); bar(b, at(p, s, 0), at(p, s, 1), 0.03, 3); }
  }
  pour(b, new Pile().add(new THREE.ConeGeometry(4.9, 3.2, 4).rotateY(Math.PI / 4).translate(0, 12, 0), '#a08a5e'), x, y);
}

/** WaterWorld's seats: rows that climb round the lagoon, under a roof that opens towards it. */
function grandstand(b: Builder, ring: P3[], [cx, cy]: P3) {
  const WALL = 12, ROWS = 13, N = 44;
  ring.forEach((a, i) => {
    const c = ring[(i + 1) % ring.length], d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, n: P3 = [(c[1] - a[1]) / d, -(c[0] - a[0]) / d, 0];
    if (Math.hypot((a[0] + c[0]) / 2 - cx, (a[1] + c[1]) / 2 - cy) < 40) return; // the side of the seats, and the ends beside it
    b.paint('#8f8a7c').skirt([a[0], a[1]], [c[0], c[1]], WALL, n); b.quad([a[0], a[1], 0], [c[0], c[1], 0], [c[0], c[1], WALL], [a[0], a[1], WALL], [-n[0], -n[1], 0]);
    b.paint('#6f6a5e'); for (const z of [0.6, 4, 8, 11.7]) bar(b, [a[0] + n[0] * 0.1, a[1] + n[1] * 0.1, z], [c[0] + n[0] * 0.1, c[1] + n[1] * 0.1, z], 0.14, 4);
  });
  // Where rays from the lagoon cross the outline: the first time is the front row, the last the back wall
  const rays = Array.from({ length: 361 }, (_, k) => {
    const t = (k * Math.PI) / 180, u = [Math.cos(t), Math.sin(t)], hit: number[] = [];
    ring.forEach((a, i) => { const c = ring[(i + 1) % ring.length], e = [c[0] - a[0], c[1] - a[1]], m = u[0] * e[1] - u[1] * e[0]; if (Math.abs(m) < 1e-9) return; const f = [a[0] - cx, a[1] - cy], r = (f[0] * e[1] - f[1] * e[0]) / m, s = (f[0] * u[1] - f[1] * u[0]) / m; if (r > 0 && s >= 0 && s < 1) hit.push(r); });
    return hit.length > 1 ? { u, near: Math.min(...hit), far: Math.max(...hit) } : null;
  });
  const first = rays.findIndex((r) => r && r.far - r.near > 14), last = rays.length - 1 - [...rays].reverse().findIndex((r) => r && r.far - r.near > 14);
  const cut = Array.from({ length: N + 1 }, (_, i) => rays[Math.round(first + ((last - first) * i) / N)] ?? rays[first]!);
  const at = (i: number, f: number, z: number): P3 => { const { u, near, far } = cut[i], r = near + (far - 0.4 - near) * f; return [cx + u[0] * r, cy + u[1] * r, z]; }, tread = (k: number) => 1.1 + k * 0.72;
  for (let i = 0; i < N; i++) {
    const m = [-(cut[i].u[0] + cut[i + 1].u[0]) / 2, -(cut[i].u[1] + cut[i + 1].u[1]) / 2], stairs = i % 7 === 3;
    for (let k = 0; k < ROWS; k++) {
      const f0 = k / (ROWS + 1), f1 = (k + 1) / (ROWS + 1), z = tread(k), low = k ? tread(k - 1) : 0;
      b.paint('#a9a69c').quad(at(i, f0, low), at(i + 1, f0, low), at(i + 1, f0, z), at(i, f0, z), [m[0], m[1], 0]);
      b.quad(at(i, f0, z), at(i + 1, f0, z), at(i + 1, f1, z), at(i, f1, z), [0, 0, 1]);
      if (stairs) { b.paint('#d8c04e').quad(at(i, f0, z + 0.02), at(i + 1, f0, z + 0.02), at(i + 1, f0 + 0.008, z + 0.02), at(i, f0 + 0.008, z + 0.02), [0, 0, 1]); continue; }
      const s0 = f0 + 0.3 / (ROWS + 1), s1 = f0 + 0.72 / (ROWS + 1);
      b.paint(k < 4 ? '#2f7a55' : k < 9 ? '#3f7fa0' : '#c9a24a').quad(at(i, s0, z + 0.42), at(i + 1, s0, z + 0.42), at(i + 1, s1, z + 0.42), at(i, s1, z + 0.42), [0, 0, 1]);
      b.quad(at(i, s0, z), at(i + 1, s0, z), at(i + 1, s0, z + 0.42), at(i, s0, z + 0.42), [m[0], m[1], 0]);
      b.quad(at(i, s1, z + 0.42), at(i + 1, s1, z + 0.42), at(i + 1, s1, z + 0.8), at(i, s1, z + 0.8), [m[0], m[1], 0.2]);
    }
    const end = tread(ROWS - 1); b.paint('#a9a69c').quad(at(i, ROWS / (ROWS + 1), end), at(i + 1, ROWS / (ROWS + 1), end), at(i + 1, 1, end), at(i, 1, end), [0, 0, 1]);
    // The roof, a skin over trusses, higher at the front
    const roof = (j: number, f: number, up = 0): P3 => { const p = at(j, f, 0); return [p[0], p[1], 19.5 - 4 * f + up]; };
    b.paint(i % 2 ? '#c4c8c2' : '#b9beb8').quad(roof(i, 0.12), roof(i + 1, 0.12), roof(i + 1, 1.06), roof(i, 1.06), [0, 0, 1]);
    b.paint('#7e8480').quad(roof(i, 0.12, -0.12), roof(i + 1, 0.12, -0.12), roof(i + 1, 1.06, -0.12), roof(i, 1.06, -0.12), [0, 0, -1]);
    b.paint('#6d7370'); for (const f of [0.12, 0.4, 0.7, 1.06]) bar(b, roof(i, f, -0.5), roof(i + 1, f, -0.5), 0.12, 3);
    if (i % 4 === 0 || i === N - 1) {
      const j = i === N - 1 ? N : i;
      for (let k = 0; k < 8; k++) { const f = 0.12 + k * 0.1175, g = f + 0.1175; bar(b, roof(j, f, -0.3), roof(j, g, -0.3), 0.14, 3); bar(b, roof(j, f, -1.9), roof(j, g, -1.9), 0.14, 3); bar(b, roof(j, f, k % 2 ? -0.3 : -1.9), roof(j, g, k % 2 ? -1.9 : -0.3), 0.09, 3); }
      for (const f of [0.55, 0.97]) { const p = roof(j, f, -1.9); b.paint('#8b908c').column(p[0], p[1], 0.32, 0, p[2], 8); b.paint('#6d7370'); }
    }
  }
  // Both ends of the rows are closed
  for (const [i, s] of [[0, 1], [N, -1]]) for (let k = 0; k <= ROWS; k++) { const f0 = k / (ROWS + 1), f1 = (k + 1) / (ROWS + 1), z = tread(Math.min(k, ROWS - 1)), u = cut[i].u; b.paint('#8f8a7c').quad(at(i, f0, 0), at(i, f1, 0), at(i, f1, z), at(i, f0, z), [u[1] * s, -u[0] * s, 0]); }
}

/** The floating town of the show: a wall of rusty scrap behind the water, a tall tower with a hut on top, a crane, a fuel tank, a lookout and a dock hung with tyres. */
function atoll(b: Builder, p: P3[]) {
  const RUST = ['#665044', '#74604f', '#5a4a42', '#83705e', '#565049', '#716a5e', '#7d5a47'], IRON = '#54433a', hash = (i: number) => (Math.abs(Math.sin(i * 12.9898) * 43758.5453)) % 1;
  const [tall, crane, tank, look, dock, mid] = p.slice(6), wall = p.slice(0, 6);
  let n = 0;
  for (let i = 0; i + 1 < wall.length; i++) {
    const [a, c] = [wall[i], wall[i + 1]], d = Math.hypot(c[0] - a[0], c[1] - a[1]), u = [(c[0] - a[0]) / d, (c[1] - a[1]) / d], h = Math.atan2(u[1], -u[0]), K = Math.round(d / 1.7);
    for (let k = 0; k < K; k++, n++) {
      const s = ((k + 0.5) * d) / K, x = a[0] + u[0] * s, y = a[1] + u[1] * s, top = 8.2 + hash(n) * 3.4, split = 2.5 + hash(n + 40) * 4;
      b.paint(RUST[Math.floor(hash(n + 7) * 7)]).box(x, y, h, (d / K) * 1.04, 0.5 + hash(n + 3) * 0.7, 0, split);
      b.paint(RUST[Math.floor(hash(n + 19) * 7)]).box(x, y, h, (d / K) * 1.04, 0.45 + hash(n + 5) * 0.5, split, top);
      if (k % 4 === 1) { b.paint(IRON).box(x, y, h, 0.28, 1.5, 0, top + 0.9); }
    }
    // A walk along the wall, half way up
    const o = [mid[0] - (a[0] + c[0]) / 2, mid[1] - (a[1] + c[1]) / 2], q = Math.hypot(o[0], o[1]), x = (a[0] + c[0]) / 2 + (o[0] / q) * 1.3, y = (a[1] + c[1]) / 2 + (o[1] / q) * 1.3;
    b.paint('#6b5a48').box(x, y, h, d, 1.3, 5, 5.2, true); b.paint(IRON); for (const z of [5.7, 6.2]) bar(b, [x - (u[0] * d) / 2 + (o[0] / q) * 0.6, y - (u[1] * d) / 2 + (o[1] / q) * 0.6, z], [x + (u[0] * d) / 2 + (o[0] / q) * 0.6, y + (u[1] * d) / 2 + (o[1] / q) * 0.6, z], 0.05, 3);
  }
  const frame = ([x, y]: P3, r: number, high: number, floors: number, lean = 0.75) => {
    const leg = (i: number, z: number): P3 => { const w = r * (1 - (1 - lean) * (z / high)); return [x + (i % 3 ? w : -w), y + (i < 2 ? -w : w), z]; };
    b.paint(IRON);
    for (let k = 0; k < floors; k++) for (let i = 0; i < 4; i++) { const z0 = (k * high) / floors, z1 = ((k + 1) * high) / floors, j = (i + 1) % 4; bar(b, leg(i, z0), leg(i, z1), 0.17, 4); bar(b, leg(i, z1), leg(j, z1), 0.1, 3); bar(b, k % 2 ? leg(i, z0) : leg(j, z0), k % 2 ? leg(j, z1) : leg(i, z1), 0.08, 3); }
  };
  const deck = ([x, y]: P3, z: number, w: number) => { b.paint('#75614b').box(x, y, 0.2, w, w, z, z + 0.22, true); b.paint(IRON); const q = (i: number): P2 => { const t = Math.PI / 4 - 0.2 + (i * Math.PI) / 2; return [x + Math.cos(t) * w * 0.7, y + Math.sin(t) * w * 0.7]; }; for (let i = 0; i < 4; i++) for (const r of [0.6, 1.1]) bar(b, [...q(i), z + r], [...q(i + 1), z + r], 0.05, 3); };
  // The tower with its hut under a ragged roof
  frame(tall, 2.6, 17, 6); deck(tall, 5.5, 7); deck(tall, 11, 6.2); deck(tall, 17, 7.6);
  const pile = new Pile().add(new THREE.CylinderGeometry(2.1, 2.3, 2.6, 8).translate(0, 18.5, 0), '#6d4e3a').add(new THREE.CylinderGeometry(1.5, 3.5, 1.8, 8).translate(0, 20.6, 0), '#8b7a5c').add(new THREE.CylinderGeometry(0.05, 0.05, 4, 4).translate(0, 23, 0), '#4a4038');
  pour(b, pile, tall[0], tall[1]);
  b.paint('#75614b').box(tall[0] - 5.4, tall[1], 0, 4.5, 1.2, 17, 17.18, true);
  // A water tank on legs, and the crane in front of it
  frame(crane, 1.9, 9, 3, 0.9); pour(b, new Pile().add(new THREE.CylinderGeometry(2.3, 2.3, 3.4, 12).translate(0, 10.7, 0), '#8c7f6c').add(new THREE.CylinderGeometry(0.3, 2.45, 0.8, 12).translate(0, 12.8, 0), '#6d6153'), crane[0], crane[1]);
  const t = [mid[0] - crane[0], mid[1] - crane[1]], w = Math.hypot(t[0], t[1]), foot: P3 = [crane[0] + (t[0] / w) * 2.4, crane[1] + (t[1] / w) * 2.4, 7.5], tip: P3 = [crane[0] + (t[0] / w) * 10.5, crane[1] + (t[1] / w) * 10.5, 17.5];
  b.paint('#4b3f38'); bar(b, foot, tip, 0.3, 4); bar(b, tip, [tip[0], tip[1], 9], 0.05, 3); bar(b, tip, [crane[0], crane[1], 13.2], 0.05, 3); b.box(tip[0], tip[1], 0, 0.8, 0.8, 8.1, 9, true);
  // The round fuel tank
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.paint('#7c3b2a').column(tank[0] + Math.cos(a) * 2, tank[1] + Math.sin(a) * 2, 0.16, 0, 4.6, 6); }
  pour(b, new Pile().add(new THREE.SphereGeometry(2.7, 16, 10).translate(0, 5.6, 0), '#8d4636').add(new THREE.CylinderGeometry(0.4, 0.4, 1, 8).translate(0, 8.5, 0), '#7c3b2a').add(new THREE.TorusGeometry(2.75, 0.09, 4, 20).rotateX(Math.PI / 2).translate(0, 5.6, 0), '#6e2f20'), tank[0], tank[1]);
  frame(look, 1.7, 12, 4, 0.9); deck(look, 6, 4.6); deck(look, 12, 5); for (const i of [-1, 1]) for (const j of [-1, 1]) b.paint(IRON).box(look[0] + i * 1.8, look[1] + j * 1.8, 0, 0.14, 0.14, 12.2, 14.5);
  b.paint('#5d5a4e').box(look[0], look[1], 0.35, 5, 4.6, 14.5, 14.7, true);
  // The dock
  b.paint('#6d5d52').box(dock[0], dock[1], 0.35, 7, 11, -0.3, 0.75); b.paint('#77675a').box(dock[0] + 5.6, dock[1] + 3, 0.35, 5, 4, -0.3, 0.65);
  b.paint('#1f2022'); for (let i = 0; i < 11; i++) for (const s of [-1, 1]) { const v = -5 + i, x = s * 3.55; b.box(dock[0] + x * Math.cos(0.35) + v * Math.sin(0.35), dock[1] - x * Math.sin(0.35) + v * Math.cos(0.35), 0.35, 0.28, 0.8, -0.3, 0.72); }
  for (const [dx, dy, s, c] of [[-1.5, -3, 1.2, '#7d8a6a'], [1.2, 1, 1, '#94714f'], [-0.8, 3, 1.4, '#6f7f86']] as const) b.paint(c).box(dock[0] + dx, dock[1] + dy, 0.6, s, s * 1.3, 0.75, 0.75 + s * 0.8);
}

function globe(b: Builder, city: City, x: number, y: number) {
  const p = new Pile(), R = 4.6, Z = 5.6;
  p.lathe(0, 0, 0, [[7.6, 0], [7.6, 0.7], [7, 0.7], [6.9, 0.45], [0, 0.45]], '#b9b3a6', 28).lathe(0, 0, 0, [[2.2, 0.4], [1.4, 1.4], [2, 1.8]], '#4a5358', 14);
  p.add(new THREE.SphereGeometry(R, 28, 18).translate(0, Z, 0), '#1e2f55');
  for (let i = 0; i < 6; i++) p.add(new THREE.TorusGeometry(R + 0.02, 0.035, 3, 40).rotateY((i / 6) * Math.PI).translate(0, Z, 0), '#4d6596');
  for (const e of [-0.9, -0.45, 0.45, 0.9]) p.add(new THREE.TorusGeometry(R * Math.cos(e) + 0.02, 0.035, 3, 40).rotateX(Math.PI / 2).translate(0, Z + R * Math.sin(e), 0), '#4d6596');
  pour(b, p, x, y);
  return city.stand(new Lettering().wrap('UNIVERSAL STUDIOS', R + 0.45, Z, 1.5, -2.2).mesh(), x, y);
}

const open: Open = async (city) => {
  const shapes = readShapes(await city.load('shapes.bin'));
  // Two trains on each of the big coasters
  const car = new Pile().box(0, -0.1, 0, 1.5, 0.8, 1.9, '#ffffff').box(0, 0.7, -0.4, 1.3, 0.7, 0.4, '#3b4248').geometry(), root = new THREE.Group();
  const near = (s: Shape) => ({ s, x: s.at.reduce((t, p) => t + p[0] / s.at.length, 0), y: s.at.reduce((t, p) => t + p[1] / s.at.length, 0) });
  const big = shapes.filter((s) => s.at.length > 200 && s.option < 2).map(near), EACH = 14;
  const trains = new THREE.InstancedMesh(car, M.paint, big.length * EACH), m = new THREE.Matrix4(), eye = new THREE.Vector3(), to = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  big.forEach(({ s }, k) => { for (let i = 0; i < EACH; i++) trains.setColorAt(k * EACH + i, new THREE.Color(PAINTS[s.option][0])); });
  trains.frustumCulled = false; trains.castShadow = true; trains.visible = false; root.add(trains);
  const place = big.map(() => 0);
  // Rafts drift down the river of the rapids ride, out of sight where it runs under a roof
  const course = shapes.find((s) => s.option === RAPIDS), RAFTS = 11, rafts = new THREE.InstancedMesh(raftModel(), M.paint, RAFTS), none = new THREE.Matrix4().makeScale(0, 0, 0);
  rafts.frustumCulled = false; rafts.castShadow = true; rafts.visible = false; root.add(rafts);
  let drift = 0;
  const float = (dt: number) => {
    if (!course) return;
    const line = course.at, n = line.length; rafts.visible = Math.hypot(city.eye.x - line[0][0], city.eye.z + line[0][1], city.eye.y) < 700;
    if (!rafts.visible) return;
    drift = (drift + (2.2 * Math.min(dt, 0.1)) / 3) % n;
    for (let i = 0; i < RAFTS; i++) {
      const t = (drift + (i * n) / RAFTS) % n, k = Math.floor(t), a = line[k], c = line[(k + 1) % n], f = t - k, x = a[0] + (c[0] - a[0]) * f, y = a[1] + (c[1] - a[1]) * f;
      if (!course.free[k] || !course.free[(k + 1) % n]) { rafts.setMatrixAt(i, none); continue; }
      eye.set(x, city.ground(x, y) + 0.08 + Math.sin(t * 2.1 + i) * 0.05, -y);
      rafts.setMatrixAt(i, m.compose(eye, q.setFromAxisAngle(up, t * 0.35 + i), one));
    }
    rafts.instanceMatrix.needsUpdate = true;
  };
  return {
    rings: [4500], root,
    async block(spots: Spot[], tile) {
      const g = new THREE.Group(), b = new Builder(spots[0].x, spots[0].y);
      for (const spot of spots) {
        const s = shapes[tile.ref[spot.i]], { x, y } = spot;
        b.at(x, y);
        if (spot.kind === GLOBE) g.add(globe(b, city, x, y));
        else if (spot.kind === CASTLE) castle(b, s.at, x, y);
        else if (spot.kind === COASTER) coaster(b, s);
        else if (spot.kind === RIBBED) { b.paint('#cdb48c'); walls(b, s.at, 0, 7); vault(b, s.at, 5, 7, 10, ['#7e6a60', '#8a766a'], '#b63b2c', false); }
        else if (spot.kind === CANOPY) vault(b, s.at, 5, s.option ? 15 : 11, s.option ? 7 : 6, ['#dfe6e6', '#d3dcdd'], '#f2f4f2', true);
        else if (spot.kind === SKYWALK) skywalk(b, s.at);
        else if (spot.kind === HELIX) helix(b, x, y, s.option);
        else if (spot.kind === CHAIRS) chairs(b, s.at);
        else if (spot.kind === TEMPLE) temple(b, s.at);
        else if (spot.kind === LOOKOUT) lookout(b, x, y, s.at);
        else if (spot.kind === STAND) grandstand(b, s.at, shapes.find((q) => q.at.length === 12 && q !== s && Math.hypot(q.at[11][0] - x, q.at[11][1] - y) < 80)!.at[11]);
        else if (spot.kind === STAGE) atoll(b, s.at);
        else if (spot.kind === RIVER) river(b, s.at, s.free);
        else if (spot.kind === HALL) { const text = new Lettering(); for (const f of hall(b, s.at, course!.at)) text.add('HYDROELECTRIC PLANT', [f.at[0] - x, f.at[2], y - f.at[1]], [f.out[0], -f.out[1]], 0.45, '#5a5d58'); g.add(city.stand(text.mesh(), x, y)); }
        else if (spot.kind === STATION) { const f = station(b, s.at, course!.at); g.add(city.stand(new Lettering().add('JURASSIC PARK RAPIDS ADVENTURE', [f.at[0] - x, f.at[2], y - f.at[1]], [f.out[0], -f.out[1]], f.high, '#2b2d2a').mesh(), x, y)); }
        else if (spot.kind === CAVE) cave(b, s.at, course!.at);
        else if (spot.kind === HUT) hut(b, s.at);
        else if (spot.kind === ROTUNDA) pour(b, rotunda(b, s.at, x, y), x, y);
      }
      if (b.size) g.add(b.mesh(await sheet()));
      return g;
    },
    tick(dt) {
      float(dt);
      if (!big.length) return;
      const c = big[0]; trains.visible = Math.hypot(city.eye.x - c.x, city.eye.z + c.y, city.eye.y) < 1500;
      if (!trains.visible) return;
      big.forEach(({ s, x, y }, k) => {
        const n = s.at.length, ground = city.ground(x, y), head = s.at[Math.floor(place[k]) % n], top = Math.max(...s.at.map((p) => p[2]));
        // Falls faster than it climbs: speed from the height it has lost, 3 m/s on the lift
        const climbing = place[k] % n < 30; place[k] = (place[k] + ((climbing ? 3 : Math.max(5, Math.sqrt(2 * 9.8 * Math.max(0, top - head[2])) * 0.75)) * Math.min(dt, 0.1)) / 3) % n;
        for (let i = 0; i < EACH; i++) {
          const t = (place[k] + n - (i % 7) * 0.75 + (i < 7 ? 0 : n / 2)) % n, a = s.at[Math.floor(t)], e = s.at[(Math.floor(t) + 1) % n], f = t % 1;
          eye.set(a[0] + (e[0] - a[0]) * f, ground + a[2] + (e[2] - a[2]) * f + 0.5, -(a[1] + (e[1] - a[1]) * f)); to.set(eye.x * 2 - (eye.x + e[0] - a[0]), eye.y - (e[2] - a[2]), eye.z + (e[1] - a[1]));
          trains.setMatrixAt(k * EACH + i, m.compose(eye, q.setFromRotationMatrix(m.lookAt(eye, to, up)), one));
        }
      });
      trains.instanceMatrix.needsUpdate = true;
    },
  };
};
export default open;
