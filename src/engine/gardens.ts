import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { U } from './materials';
import { LIT, Lit, Sparks, type P3, type Shine } from './lit';
import shapes from './shapes.json';

/**
 * The Supertree Grove, and the three trees each of the Silver and the Golden Garden. Where the twelve trees of the grove
 * stand, how tall and thick they are, and the line of the OCBC Skyway are mapped, the other six partly (pipeline/shapes.py); the walkway hangs 22 m up. Everything else follows photographs taken in the grove at dusk: dark red ribs that run
 * up the planted trunk and fork into a wide crown without a rim, a funnel of pale cloth inside, white struts round its edge,
 * and small lamps at the forks. After dark the grove is lit warm white, and every two minutes it plays a light show.
 */
const RIBS = 20, SKYWAY = 22, WAIST = 0.56, NECK = 0.62, RIM = 0.86, RED = '#6e2233', CREAM = '#f1e6cf', LED = '#ff5a36';
const hash = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return s - Math.floor(s); };
/** Seconds of ordinary light, then of the show. The real one plays twice an evening. */
const REST = 40, SHOW = 80;
/** How far the show is on at a time, from 0 to 1. */
export const showing = (t: number) => { const s = t % (REST + SHOW); return Math.max(0, Math.min(1, (s - REST) / 4, (REST + SHOW - s) / 4)); };

function tree(lit: Lit, lamps: Sparks, cx: number, cz: number, h: number, foot: number, n: number, kind: 'plain' | 'hub' | 'lookout', up = 0) {
  const R = h * 0.35, waist = foot * 0.7, funnel = R * 0.38, tip = kind === 'lookout' ? 0.95 : 1;
  const skin = (f: number) => foot * (1 - 0.3 * Math.sin((Math.min(f, WAIST) / WAIST) * Math.PI * 0.5));
  const at = (a: number, r: number, y: number): P3 => [cx + Math.cos(a) * r, y + up, cz + Math.sin(a) * r];
  /** The crown: a from round the tree, s from the neck (0) to the tips (1), which rise fast and then spread. */
  const crown = (a: number, s: number, d = 0): P3 => at(a, waist + 0.3 + (R - waist) * s ** 1.2, h * (0.58 + (tip - 0.58) * (1 - Math.max(0, 1 - s) ** 1.9)) + d);
  const warm = n % 3 === 1 || kind === 'hub' ? '#ffb27c' : '#ffd998';
  const steel = (s: number): Shine => ({ hue: '#a81a2e', power: 0.95 * Math.exp(-s * 3.2) + 0.035, kind: 3, code: n });
  const lamp = (p: P3, size = 1.7) => lamps.add(p, { hue: '#ff9a62', power: 1.5, kind: 4, code: n }, size);

  // The trunk: a dark wall, and on it plants in rows between the ribs, lit from the ground on some sides only
  const beam = (a: number, f: number) => { const w = 0.5 + 0.5 * Math.sin(a * 3 + n * 1.9); return (0.1 + 0.9 * w * w) * (1 - 0.62 * f); };
  const leaf = (a: number, f: number, k: number): Shine => ({ hue: k > 0.86 ? '#ff9d78' : '#e8c47c', power: (kind === 'lookout' ? 0.12 : kind === 'hub' ? 0.4 : 0.95) * beam(a, f) * (0.45 + 0.8 * k), kind: 2, code: n + (Math.sin(a * 2 + n) > 0 ? 0.25 : 0.75) });
  const SIDES = 14, tiers = [0, 0.14, 0.28, 0.42, WAIST];
  for (let k = 0; k + 1 < tiers.length; k++) for (let i = 0; i < SIDES; i++) {
    const a = (i / SIDES) * Math.PI * 2, b = ((i + 1) / SIDES) * Math.PI * 2, m = (a + b) / 2;
    lit.quad([at(b, skin(tiers[k]), tiers[k] * h), at(a, skin(tiers[k]), tiers[k] * h), at(a, skin(tiers[k + 1]), tiers[k + 1] * h), at(b, skin(tiers[k + 1]), tiers[k + 1] * h)], [Math.cos(m), 0.1, Math.sin(m)], '#c9d0bd', leaf(m, tiers[k], 0.02), 'wall');
  }
  const rows = Math.round((WAIST * h) / (kind === 'plain' ? 0.82 : 1.05));
  for (let j = 0; j < rows; j++) for (let i = 0; i < RIBS; i++) {
    const q = hash(i * 17 + j, n + 3), f = ((j + 0.2 + hash(i, j + n * 31) * 0.8) / rows) * WAIST; if (q < 0.27) continue;
    const a = ((i + 0.5 + (hash(j, i + n * 7) - 0.5) * 0.5) / RIBS) * Math.PI * 2, bush = kind === 'hub' || (kind === 'lookout' && q < 0.7), r = (bush ? 1.05 : 0.66) * (0.6 + 0.85 * hash(q * 91, i)), tone = hash(q * 57, j);
    const o: P3 = [Math.cos(a), 0, Math.sin(a)], s: P3 = [-o[2], 0, o[0]], p = at(a, skin(f) + 0.18, Math.max(r, f * h)), lean = 0.35 * r, turn = (hash(q * 13, i + j) - 0.5) * 0.9, c = Math.cos(turn) * r, e = Math.sin(turn) * r;
    const put = (u: number, v: number): P3 => { const x = u * c - v * e, y = u * e + v * c; return [p[0] + s[0] * x + o[0] * (lean * v), p[1] + y, p[2] + s[2] * x + o[2] * (lean * v)]; };
    lit.quad([put(1, -1), put(-1, -1), put(-1, 1), put(1, 1)], [o[0], 0.45, o[2]], tone < 0.5 ? '#c3c9b2' : '#a9b394', leaf(a, f, tone), bush ? (q < 0.55 ? 'fern' : 'vine') : q > 0.86 ? 'red' : q < 0.36 ? 'fern' : 'spiky');
  }

  // Ferns and cycads round the foot
  for (let i = 0; i < 18; i++) {
    const a = hash(i, n + 60) * 6.283, d = foot + 0.9 + hash(i, n + 61) * 2.6, r = 0.7 + 0.7 * hash(i, n + 62);
    for (const turn of [a, a + 1.5708]) { const x = Math.cos(turn) * r, z = Math.sin(turn) * r, [px, , pz] = at(a, d, 0), y = up - 0.1, top = up + r * 1.7; lit.quad([[px - x, y, pz - z], [px + x, y, pz + z], [px + x, top, pz + z], [px - x, top, pz - z]], [Math.cos(a), 0.8, Math.sin(a)], '#b9c4a0', { ...leaf(a, 0, hash(i, n)), power: 0.35 * beam(a, 0) + 0.05 }, i % 3 ? 'spiky' : 'fern'); }
  }

  // Ribs up the trunk, which cross in the crown and then fork again and again
  const node = (i: number, of: number, s: number, k: number): P3 => crown(((i + (hash(i + k * 41, n) - 0.5) * (of > RIBS ? 0.7 : 0.4) * k) / of) * Math.PI * 2, s * (1 + (hash(i, n + k * 9) - 0.5) * 0.12 * k), (hash(i * 3, n + k) - 0.5) * 0.9 * k);
  for (let i = 0; i < RIBS; i++) {
    const a = (i / RIBS) * Math.PI * 2, base = [0, 0.2, 0.4, WAIST].map((f) => at(a, skin(f) + 0.3, f * h)), A = node(i, RIBS, 0.16, 0);
    lit.rod([...base, A], 0.13, 0.13, RED, (k) => k === 4 ? steel(0.16) : { hue: '#a81a2e', power: 0.4 * beam(a, k * 0.2), kind: 2, code: n + 0.25 });
    for (const s of [0, 1]) lit.rod([node(i + s, RIBS, 0.16, 0), node((i + 0.5) % RIBS, RIBS, 0.36, 0)], 0.12, 0.1, RED, (k) => steel(k ? 0.36 : 0.16));
    const b = i * 2 + 1, B = node((i + 0.5) % RIBS, RIBS, 0.36, 0);
    for (const s of [0, 1]) {
      const c = b + s - 0.5, C = node(c, RIBS * 2, 0.56, 1); lit.rod([B, C], 0.1, 0.085, RED, (k) => steel(k ? 0.56 : 0.36));
      if (hash(c, n + 5) < 0.4) lamp(C);
      for (const t of [0, 1]) {
        const d = c * 2 + 0.5 + t - 0.5 + (hash(c + t, n + 8) - 0.5) * 0.3, D = node(d, RIBS * 4, 0.74, 1); lit.rod([C, D], 0.08, 0.065, RED, (k) => steel(k ? 0.74 : 0.56));
        if (hash(d, n + 6) < 0.22) lamp(D);
        const forks = hash(d, n + 2) < 0.6 ? [-0.55, 0.55] : [0.25];
        for (const w of forks) {
          const E = node(d + w, RIBS * 4, 0.87 + 0.05 * hash(d + w, n), 1), F = node(d + w * (0.4 + hash(d, w + n)), RIBS * 4, 0.96 + 0.07 * hash(d - w, n), 1);
          lit.rod([D, E, F], 0.06, 0.04, RED, (k) => steel(0.74 + k * 0.13)); if (hash(d + w, n + 4) < 0.16) lamp(E);
        }
      }
    }
  }
  // The neck between plants and funnel is bare and dark
  const band = (r0: number, y0: number, r1: number, y1: number, sides: number, color: string, s0: Shine, s1: Shine, cell: Parameters<Lit['quad']>[4] = 'plain', up = 0) => {
    for (let i = 0; i < sides; i++) { const a = (i / sides) * Math.PI * 2, b = ((i + 1) / sides) * Math.PI * 2, m = (a + b) / 2; lit.quad([at(b, r0, y0), at(a, r0, y0), at(a, r1, y1), at(b, r1, y1)], [Math.cos(m), up, Math.sin(m)], color, [s0, s0, s1, s1], cell); }
  };
  const none: Shine = { hue: '#000000', power: 0 };
  band(waist * 0.94, WAIST * h, waist * 0.8, NECK * h, 16, '#4a4a44', none, none, 'wall');
  if (kind === 'lookout') {
    // The tallest has a lookout instead of a funnel: a grey bowl, a glazed bar and a roof deck under a green ring
    const pale: Shine = { hue: '#c9b79a', power: 0.12, kind: 3, code: n }, glow: Shine = { hue: '#ffe7bd', power: 0.9 }, r = R * 0.52;
    band(waist * 0.8, NECK * h, r * 0.72, 0.8 * h, 24, '#b9b7ae', pale, pale, 'skin', -0.4); band(r * 0.72, 0.8 * h, r, 0.865 * h, 24, '#b9b7ae', pale, pale, 'skin', -0.5);
    band(r, 0.865 * h, r * 1.02, 0.93 * h, 24, '#7f98a0', glow, glow, 'glass'); band(r * 1.02, 0.93 * h, 0.2, 0.932 * h, 24, '#b99a70', { hue: '#ffcf92', power: 0.3 }, none, 'plain', 8);
    for (const [q, y, w] of [[1.12, 0.93, 0.16], [1.2, 0.965, 0.14], [1.22, 1, 0.18]]) lit.rod(Array.from({ length: 32 }, (_, i) => at((i / 32) * Math.PI * 2, r * q, y * h)), w, w, '#2f7a55', () => ({ hue: '#2f9a68', power: 0.35 }), 3, true);
    for (let i = 0; i < 32; i++) lit.rod([at((i / 32) * Math.PI * 2, r * 1.02, 0.925 * h), at(((i + 0.5) / 32) * Math.PI * 2, r * 1.22, h)], 0.07, 0.07, '#2f7a55', () => ({ hue: '#2f9a68', power: 0.3 }));
    for (let i = 0; i < 26; i++) { const a = hash(i, 5) * 6.283, f = 0.06 + 0.5 * hash(i, 6); lamp(at(a, skin(f) + 0.5, f * h), 1.4); }
    // Windows of the lift core show between the plants
    for (let j = 0; j < 12; j++) for (const a of [0.6, 2.7, 4.8]) if (hash(j, a) < 0.7) { const f = 0.08 + j * 0.04, b = a + 0.16; lit.quad([at(b, skin(f) + 0.24, f * h), at(a, skin(f) + 0.24, f * h), at(a, skin(f + 0.024) + 0.24, (f + 0.024) * h), at(b, skin(f + 0.024) + 0.24, (f + 0.024) * h)], [Math.cos(a), 0, Math.sin(a)], '#6d7c80', { hue: '#ffe2a8', power: 0.8 }, 'glass'); }
  } else {
    // The funnel. Lamps inside fill its lower part, so the top band is dimmer
    const F = 24, wide = (f: number) => waist * 0.8 + (funnel - waist * 0.8) * f ** 1.25, high = (f: number) => (NECK + (RIM - NECK) * f) * h, power = [0.25, 0.7, 1.0, 1.0, 0.92, 0.6, 0.48];
    for (let k = 0; k < 6; k++) for (let i = 0; i < F; i++) {
      const a = (i / F) * Math.PI * 2, b = ((i + 1) / F) * Math.PI * 2, m = (a + b) / 2, f = k / 6, g = (k + 1) / 6, s = (j: number): Shine => ({ hue: warm, power: power[j] * (0.9 + 0.2 * hash(i, n)), kind: 1, code: n });
      lit.quad([at(b, wide(f), high(f)), at(a, wide(f), high(f)), at(a, wide(g), high(g)), at(b, wide(g), high(g))], [Math.cos(m), -0.35, Math.sin(m)], CREAM, [s(k), s(k), s(k + 1), s(k + 1)], 'skin');
      if (k % 3 === 0 && i % 2 === 0) { const t = 0.034, e = 0.09, l = (k + 3) / 6; for (const [p, q] of [[f, (f + l) / 2], [(f + l) / 2, l]]) lit.quad([at(a + t, wide(p) + e, high(p)), at(a - t, wide(p) + e, high(p)), at(a - t, wide(q) + e, high(q)), at(a + t, wide(q) + e, high(q))], [Math.cos(a), -0.3, Math.sin(a)], '#2f6f45', { hue: '#3f8a45', power: 0.45, kind: 1, code: n }); }
    }
    band(wide(1), high(1), 0.3, high(0.55), F, '#cfc6b2', { hue: warm, power: 0.35, kind: 1, code: n }, { hue: warm, power: 0.9, kind: 1, code: n }, 'plain', 4);
    const pale: Shine = { hue: '#ffe9c2', power: 0.75, kind: 1, code: n };
    for (const f of [0.1, 0.27, 0.44, 0.61, 0.78, 0.95]) band(wide(f) + 0.24, high(f) - 0.05, wide(f) + 0.24, high(f) + 0.05, F, '#f4f1e8', pale, pale);
    // White struts in pairs, from a ring outside the rim up and out into the crown
    lit.rod(Array.from({ length: 32 }, (_, i) => at((i / 32) * Math.PI * 2, funnel * 1.16, 0.825 * h)), 0.07, 0.07, '#f4f1e8', () => pale, 3, true);
    for (let i = 0; i < 16; i++) for (const s of [-1, 1]) lit.rod([at((i / 16) * Math.PI * 2, funnel * 1.12, 0.845 * h), at(((i + s * 0.42) / 16) * Math.PI * 2, funnel * 1.62, 0.94 * h)], 0.085, 0.06, '#f4f1e8', (k) => ({ ...pale, power: k ? 0.35 : 0.8 }));
    // Floodlights on the neck
    lamps.add(at(n * 1.7, waist + 0.7, 0.575 * h), { hue: '#fff0cc', power: 1.7 }, 2.6);
  }
  return { cx, cz, h };
}

/** The deck between the trees, its rails, the lines of light along its edges, and people on it. */
function skyway(lit: Lit, lamps: Sparks, l: Landmark, trees: { cx: number; cz: number; h: number }[], hubs: { cx: number; cz: number }[]) {
  const line: Shine = { hue: LED, power: 1.1 }, rail: Shine = { hue: LED, power: 0.16 }, GOLD = '#c79a3e', DECK = '#77736a', IN = 4, OUT = 7.1;
  const person = (p: P3, k: number) => {
    const c = ['#2e3440', '#7d2f35', '#d8d4ca', '#31506b', '#5a5148', '#c9a63c'][Math.floor(k * 6)], w = 0.21, t = 0.92 + 0.12 * k;
    for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) lit.quad([[p[0] + (dx - dz) * w, p[1], p[2] + (dz + dx) * w], [p[0] + (dx + dz) * w, p[1], p[2] + (dz - dx) * w], [p[0] + (dx + dz) * w * 0.8, p[1] + 1.42 * t, p[2] + (dz - dx) * w * 0.8], [p[0] + (dx - dz) * w * 0.8, p[1] + 1.42 * t, p[2] + (dz + dx) * w * 0.8]], [dx, 0, dz], c);
    lit.rod([[p[0], p[1] + 1.42 * t, p[2]], [p[0], p[1] + 1.56 * t, p[2]], [p[0], p[1] + 1.7 * t, p[2]]], 0.1, 0.08, '#6b4a38', undefined, 5);
  };
  for (const { cx, cz } of hubs) {
    const M = 40, at = (i: number, r: number, y: number): P3 => [cx + Math.cos((i / M) * Math.PI * 2) * r, SKYWAY + y, cz + Math.sin((i / M) * Math.PI * 2) * r];
    for (let i = 0; i < M; i++) {
      const o: P3 = [Math.cos(((i + 0.5) / M) * Math.PI * 2), 0, Math.sin(((i + 0.5) / M) * Math.PI * 2)], glow: Shine = { hue: LED, power: 0.42 };
      lit.quad([at(i, IN, 0), at(i + 1, IN, 0), at(i + 1, OUT, 0), at(i, OUT, 0)], [0, 1, 0], DECK);
      lit.quad([at(i, IN, -0.75), at(i + 1, IN, -0.75), at(i + 1, OUT - 0.5, -0.42), at(i, OUT - 0.5, -0.42)], [o[0] * 0.2, -1, o[2] * 0.2], '#8f8778', [{ ...glow, power: 0.1 }, { ...glow, power: 0.1 }, glow, glow]);
      lit.quad([at(i, OUT, -0.32), at(i + 1, OUT, -0.32), at(i + 1, OUT, 0.02), at(i, OUT, 0.02)], o, GOLD, { hue: LED, power: 0.3 });
      for (const [r, y] of [[OUT + 0.04, -0.3], [OUT - 0.55, -0.5]]) lit.quad([at(i, r, y - 0.09), at(i + 1, r, y - 0.09), at(i + 1, r, y + 0.09), at(i, r, y + 0.09)], o, '#e8d6b8', { hue: '#ff7a52', power: 2.4 });
      if (i % 2 === 0) lit.rod([at(i, IN, -0.6), at(i, OUT, -0.3)], 0.07, 0.07, '#6d675d', () => ({ hue: LED, power: 0.3 }));
      lit.rod([at(i, OUT - 0.1, 0), at(i, OUT, 1.2)], 0.025, 0.025, '#a5a099', () => rail);
      if (hash(i, cx) < 0.4) person(at(i + 0.4, OUT - 0.9 - hash(i, 3) * 1.4, 0), hash(i, 9));
    }
    for (const y of [0.45, 0.85, 1.2]) lit.rod(Array.from({ length: M }, (_, i) => at(i, OUT, y)), 0.02, 0.02, '#c9c4ba', () => rail, 3, true);
    lamps.add([cx + 4.6, SKYWAY + 2.4, cz - 0.6], { hue: '#f4f7ff', power: 1.8 }, 2.8);
  }
  for (const way of shapes.skyway) {
    const p = Array.from({ length: way.length / 2 }, (_, i) => [way[i * 2] - l.x, -(way[i * 2 + 1] - l.y)]), far = ([x, z]: number[]) => hubs.every((c) => Math.hypot(c.cx - x, c.cz - z) > OUT - 0.4);
    const side = (i: number, w: number, y: number): P3 => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[i][0] - ((b[1] - a[1]) / d) * w, SKYWAY + y, p[i][1] + ((b[0] - a[0]) / d) * w]; };
    for (let i = 0; i + 1 < p.length; i++) {
      if (!far(p[i]) && !far(p[i + 1])) continue;
      const o = (w: number): P3 => { const a = side(i, 0, 0), b = side(i, w, 0); return [b[0] - a[0], 0, b[2] - a[2]]; };
      lit.quad([side(i, -0.8, 0), side(i, 0.8, 0), side(i + 1, 0.8, 0), side(i + 1, -0.8, 0)], [0, 1, 0], DECK);
      for (const w of [-1, 1]) {
        lit.quad([side(i, w * 0.8, -0.3), side(i + 1, w * 0.8, -0.3), side(i + 1, w * 0.8, 0.04), side(i, w * 0.8, 0.04)], o(w), GOLD, { hue: LED, power: 0.2 });
        lit.quad([side(i, w * 0.84, -0.14), side(i + 1, w * 0.84, -0.14), side(i + 1, w * 0.84, -0.03), side(i, w * 0.84, -0.03)], o(w), '#e8d6b8', line);
        lit.quad([side(i, 0, -0.95), side(i + 1, 0, -0.95), side(i + 1, w * 0.8, -0.3), side(i, w * 0.8, -0.3)], [o(w)[0], -1, o(w)[2]], GOLD, { hue: LED, power: 0.12 });
        for (const y of [0.6, 1.2]) lit.rod([side(i, w * 0.86, y), side(i + 1, w * 0.86, y)], 0.022, 0.022, '#c9c4ba', () => rail);
        lit.rod([side(i, w * 0.8, 0), side(i, w * 0.86, 1.2)], 0.025, 0.025, '#a5a099', () => rail);
      }
      if (hash(i, 77) < 0.55) person(side(i, (hash(i, 78) - 0.5) * 0.7, 0), hash(i, 79));
      // Hung from the crowns of the nearest trees
      if (i % 2 === 0) { const c = trees.reduce((a, b) => (Math.hypot(b.cx - p[i][0], b.cz - p[i][1]) < Math.hypot(a.cx - p[i][0], a.cz - p[i][1]) ? b : a)); lit.rod([side(i, 0, 0), [c.cx, c.h * 0.8, c.cz]], 0.015, 0.015, '#b9b4aa'); }
    }
  }
}

export function supertrees(l: Landmark, g: THREE.Group, rise: (x: number, y: number) => number) {
  const near = new Lit(), lamps = new Sparks(), hubs: { cx: number; cz: number }[] = [];
  const ends = shapes.skyway.map((w) => [w[w.length - 2], w[w.length - 1]]);
  const all = shapes.trees.map(([x, y, h, foot], n) => {
    const hub = ends.some(([ex, ey]) => Math.hypot(ex - x, ey - y) < 9), t = tree(near, lamps, x - l.x, -(y - l.y), h, foot, n, hub ? 'hub' : h > 47 ? 'lookout' : 'plain');
    if (hub) hubs.push(t);
    return t;
  });
  skyway(near, lamps, l, all, hubs);
  shapes.sisters.forEach(([x, y, h, foot], n) => tree(near, lamps, x - l.x, -(y - l.y), h, foot, n + 20, 'plain', rise(x, y)));
  g.add(near.mesh(), lamps.points());
  return () => { LIT.show.value = showing(U.uTime.value) * Math.min(1, LIT.night.value * 1.4); };
}
