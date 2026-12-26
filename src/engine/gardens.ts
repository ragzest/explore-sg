import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { Foliage, GREENS } from './foliage';
import { M, mesh, Pile, v } from './landmark-kit';
import shapes from './shapes.json';

/**
 * The Supertree Grove. Where the twelve trees stand, how tall and thick they are, and the line of the OCBC Skyway are
 * mapped; the walkway hangs 22 m up. Branches, plants and the width of the crowns are drawn by eye.
 */
const RIBS = 18, SKYWAY = 22, WAIST = 0.6;
const hash = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return s - Math.floor(s); };

/** A thin three-sided rod through some points. */
export function rod(p: THREE.Vector3[], r: number, closed = false, sides = 3) {
  const pos: number[] = [], ix: number[] = [], n = p.length, t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  p.forEach((q, i) => {
    t.subVectors(p[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], p[closed ? (i + n - 1) % n : Math.max(0, i - 1)]).normalize();
    a.set(0, 1, 0); if (Math.abs(t.y) > 0.9) a.set(1, 0, 0);
    a.cross(t).normalize(); b.crossVectors(t, a);
    for (let k = 0; k < sides; k++) { const w = (k / sides) * Math.PI * 2, c = Math.cos(w) * r, s = Math.sin(w) * r; pos.push(q.x + a.x * c + b.x * s, q.y + a.y * c + b.y * s, q.z + a.z * c + b.z * s); }
    if (closed || i + 1 < n) for (let k = 0; k < sides; k++) { const o = i * sides, m = ((i + 1) % n) * sides, l = (k + 1) % sides; ix.push(o + k, o + l, m + l, o + k, m + l, m + k); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals();
  return g;
}

export function supertrees(l: Landmark, g: THREE.Group) {
  const plants = new Pile(), green = new Foliage(), steel = new Pile(), twigs: number[] = [], line = (a: THREE.Vector3, b: THREE.Vector3) => twigs.push(a.x, a.y, a.z, b.x, b.y, b.z);
  const crowns = shapes.trees.map(([x, y, h, foot], n) => {
    const cx = x - l.x, cz = -(y - l.y), R = h * 0.33, skin = (f: number) => foot * (f < WAIST ? 1 - 0.28 * Math.sin((f / WAIST) * Math.PI * 0.5) : 0.72);
    const out = (f: number) => skin(f) + (f < WAIST ? 0 : (R - foot * 0.72) * ((f - WAIST) / (1 - WAIST)) ** 1.7), at = (a: number, f: number, r = out(f)) => v(cx + Math.cos(a) * r, f * h, cz + Math.sin(a) * r);
    // The trunk is a wall of plants
    const tiers = [0, 0.09, 0.18, 0.28, 0.38, 0.49, WAIST, 0.7];
    green.drum(cx, cz, tiers.map((f, k) => [skin(f) * (0.97 + 0.05 * hash(k, n)), f * h]), 12, (i, k) => GREENS[Math.floor(hash(i + k * 13, n + 7) * GREENS.length)]);
    // Above the plants the concrete core shows between the branches, opening like a funnel
    plants.lathe(cx, 0, cz, [[skin(1) * 0.93, 0.68 * h], [skin(1) * 0.98, 0.76 * h], [R * 0.34, 0.86 * h], [R * 0.5, 0.93 * h], [R * 0.44, 0.93 * h], [0.3, 0.84 * h]], '#aab0a4', 18);
    for (let i = 0; i < 52; i++) {
      const a = hash(i, n) * 6.283, f = 0.02 + hash(i, n + 40) * 0.68, s = 0.7 + hash(i, n + 80) * 0.9, p = at(a, f, skin(f) * 0.95), c = hash(i, n + 120);
      green.clump(p.x, p.y, p.z, s * 1.05, a + c, c < 0.08 ? '#ffb9c4' : c < 0.14 ? '#ffe39a' : GREENS[i % 6], 2);
    }
    for (let i = 0; i < RIBS; i++) {
      const a = (i / RIBS) * Math.PI * 2;
      steel.add(rod([0, 0.3, WAIST, 0.74, 0.86, 0.94, 1].map((f) => at(a, f, out(f) + 0.12)), 0.17), '#ffffff');
      // Each branch splits into twigs near the rim
      for (const [f, k] of [[0.74, 0.5], [0.86, 0.33], [0.94, 0.2]]) for (const s of [-1, 1]) line(at(a, f), at(a + (s * k * Math.PI * 2) / RIBS, 1));
    }
    for (const f of [0.8, 0.92, 1]) steel.add(rod(Array.from({ length: RIBS }, (_, i) => at((i / RIBS) * Math.PI * 2, f)), f === 1 ? 0.26 : 0.14, true), '#ffffff');
    // The tallest carries the rooftop lookout
    if (h > 47) plants.add(new THREE.CylinderGeometry(R * 0.66, R * 0.5, 2.6, 24).translate(cx, h * 0.94, cz), '#dfe5e4').add(new THREE.CylinderGeometry(R * 0.7, R * 0.7, 0.3, 24).translate(cx, h * 0.94 + 1.4, cz), '#c7a57c');
    return { cx, cz, h, R };
  });
  const walk: THREE.BufferGeometry[] = [];
  for (const way of shapes.skyway) {
    const p = Array.from({ length: way.length / 2 }, (_, i) => v(way[i * 2] - l.x, SKYWAY, -(way[i * 2 + 1] - l.y)));
    walk.push(rod(p.map((q) => q.clone().setY(SKYWAY - 0.35)), 0.55, false, 5));
    const side = (i: number, w: number, y: number) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], d = Math.hypot(b.x - a.x, b.z - a.z) || 1; return v(p[i].x - ((b.z - a.z) / d) * w, SKYWAY + y, p[i].z + ((b.x - a.x) / d) * w); };
    for (let i = 0; i + 1 < p.length; i++) {
      const q = [side(i, -0.8, 0), side(i, 0.8, 0), side(i + 1, 0.8, 0), side(i + 1, -0.8, 0)], deck = new THREE.BufferGeometry().setFromPoints([q[0], q[1], q[2], q[0], q[2], q[3]]);
      deck.computeVertexNormals(); walk.push(deck);
      for (const w of [-0.8, 0.8]) { line(side(i, w, 1.2), side(i + 1, w, 1.2)); line(side(i, w, 0), side(i, w, 1.2)); }
      // Hung from the crowns of the nearest trees
      if (i % 2 === 0) { const c = crowns.reduce((a, b) => (Math.hypot(b.cx - p[i].x, b.cz - p[i].z) < Math.hypot(a.cx - p[i].x, a.cz - p[i].z) ? b : a)); line(p[i], v(c.cx, c.h * 0.8, c.cz)); }
    }
  }
  const wires = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(twigs, 3)), M.twig), path = new Pile();
  for (const w of walk) path.add(w, '#e2b84c');
  g.add(plants.mesh(), green.mesh(), mesh(steel.geometry(), M.canopy), wires, mesh(path.geometry(), M.path));
}
