import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from '../../engine/materials';
import { grounded, scatter } from '../kit';
import { CELL, leafSheet, random } from '../trees/leaves';
import { near, tint } from '../trees/materials';
import { Builder } from '../trees/species';
import type { Open, Spot } from '../types';
import { BED, plantsOf } from './bed';

/** Shapes in the order of pipeline/city/planting.py: tree pit, shrub, hedge, flowering shrub, undergrowth, bougainvillea on a bridge. */
const BRIDGE = 5;
/** The bed in the median of a bridge lies this far above the road, see decks.ts. */
const SOIL = 0.55;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const grey = (v: number) => new THREE.Color(v, v, v);

/** A round shrub one metre high. */
function bush(cells: [number, number][], n: number, wide: number, seed: number) {
  const b = new Builder(), r = random(seed);
  for (let i = 0; i < n; i++) {
    const y = 1 - (i + 0.5) / n, q = Math.sqrt(1 - y * y), a = i * 2.39996 + r(), out = V(Math.cos(a) * q, y, Math.sin(a) * q), d = 0.6 + 0.35 * r();
    let u = r(), cell = cells[0][0];
    for (const [c, share] of cells) { cell = c; if ((u -= share) < 0) break; }
    b.card(V(out.x * wide * d, 0.12 + out.y * 0.72 * d, out.z * wide * d), out.clone().add(V((r() - 0.5) * 1.2, 0.3, (r() - 0.5) * 1.2)).normalize(), out.clone().add(V(0, 0.5, 0)).normalize(), 0.72 + 0.3 * r(), r() * 6.28, cell, grey(0.5 + 0.5 * y + 0.1 * r()));
  }
  return b.done();
}
/** Two trimmed metres of hedge, one metre high, running along x. */
function hedge() {
  const b = new Builder(), r = random(7);
  for (let i = 0; i < 32; i++) {
    const side = i % 5, x = (r() - 0.5) * 5, z = (r() - 0.5) * 0.8, y = 0.1 + 0.8 * r(), up = side < 2;
    const out = up ? V(0, 1, 0) : V(0, 0.15, side % 2 ? 1 : -1).normalize(), at = up ? V(x, 0.93, z) : V(x, y, side % 2 ? 0.46 : -0.46);
    b.card(at, out.clone().add(V((r() - 0.5) * 0.6, (r() - 0.5) * 0.4, (r() - 0.5) * 0.6)).normalize(), out.clone().add(V(0, 0.35, 0)).normalize(), 1.15, r() * 6.28, i % 3 ? CELL.BROAD : CELL.GLOSSY, grey(up ? 1.25 : 0.6 + 0.5 * y));
  }
  return b.done();
}
/** Two metres of a planter full of bougainvillea, running along z. It spills over the sides a little. */
function bougainvillea() {
  const b = new Builder(), r = random(31);
  for (let i = 0; i < 64; i++) {
    const x = (r() - 0.5) * 2.5, z = (r() - 0.5) * 2.1, y = 0.66 * (1 - 0.35 * (x / 1.25) ** 2) * (0.75 + 0.25 * r()), out = V(x * 0.5, 0.9, (r() - 0.5) * 0.5).normalize();
    const pink = r() < 0.62, v = 0.62 + 0.6 * y;
    b.card(V(x, y - 0.12, z), out.clone().add(V((r() - 0.5) * 0.9, 0, (r() - 0.5) * 0.9)).normalize(), out, 0.62, r() * 6.28, pink ? CELL.PINK : CELL.LIGHT, pink ? new THREE.Color(v, v * 0.5, v * 0.82) : grey(v));
  }
  return b.done();
}
/** Arching leaves from one point, as on ferns and gingers. */
function fern() {
  const b = new Builder(), r = random(21);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996, out = V(Math.cos(a), 0, Math.sin(a)), side = V(-out.z, 0, out.x), long = 0.75 + 0.35 * r(), rise = 1.25 - 0.5 * r(), rows: number[][] = [], at = V(0, 0.02, 0);
    for (let s = 0; s <= 2; s++) {
      const w = rise - 0.95 * s;
      rows.push([-1, 0, 1].map((h) => b.put(at.clone().addScaledVector(side, h * long * 0.3).add(V(0, h ? 0 : -0.05, 0)), V(out.x * 0.3, 1, out.z * 0.3).addScaledVector(side, h * 0.4).normalize(), s / 2, (h + 1) / 2, CELL.FROND, grey(0.5 + 0.26 * s), 1)));
      at.addScaledVector(out, (Math.cos(w) * long) / 2).add(V(0, (Math.sin(w) * long) / 2, 0));
    }
    for (let s = 0; s < 2; s++) for (let h = 0; h < 2; h++) { const [p, q] = [rows[s], rows[s + 1]]; b.i.push(p[h], p[h + 1], q[h], q[h], p[h + 1], q[h + 1]); }
  }
  return b.done();
}
/** A square of soil level with the pavement, in a thin concrete edge, one metre wide, with fallen leaves on it. Nothing reaches far below the ground, because the ground would not hide it. */
function pit() {
  const parts: THREE.BufferGeometry[] = [], r = random(3);
  const add = (g: THREE.BufferGeometry, colour: (i: number) => THREE.Color) => {
    const plain = g.index ? g.toNonIndexed() : g, n = plain.getAttribute('position').count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colour(i).toArray(c, i * 3);
    plain.deleteAttribute('uv'); plain.setAttribute('color', new THREE.BufferAttribute(c, 3)); plain.computeVertexNormals(); parts.push(plain);
  };
  const edge = new THREE.Color('#b9b5ab');
  // Only the faces that somebody can see: the top and both long sides
  const kerb = (w: number, d: number) => {
    const g = new THREE.BoxGeometry(w, 0.05, d), long = w > d ? [2, 4, 5] : [2, 0, 1], all = Array.from(g.index!.array);
    g.setIndex(long.flatMap((f) => all.slice(f * 6, f * 6 + 6)));
    return g;
  };
  for (const s of [-1, 1]) { add(kerb(1, 0.06).translate(0, 0.005, s * 0.47), () => edge); add(kerb(0.06, 0.88).translate(s * 0.47, 0.005, 0), () => edge); }
  const soil = new THREE.PlaneGeometry(0.88, 0.88, 3, 3).rotateX(-Math.PI / 2), p = soil.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, 0.012 + 0.006 * r() + 0.03 * Math.max(0, 1 - Math.hypot(p.getX(i), p.getZ(i)) * 2.4));
  const earth = ['#5b4634', '#4c3a2b', '#6a5440', '#57432f'].map((c) => new THREE.Color(c));
  add(soil, (i) => earth[Math.floor(i / 3) * 7 % 4]);
  const dry = ['#a5793a', '#8a5a2c', '#b8923f', '#6f7a35'].map((c) => new THREE.Color(c));
  for (let i = 0; i < 10; i++) {
    const g = new THREE.PlaneGeometry(0.055, 0.03).rotateX(-Math.PI / 2 + (r() - 0.5) * 0.6).rotateY(r() * 6.28).translate((r() - 0.5) * 0.84, 0.03, (r() - 0.5) * 0.84), c = dry[i % 4];
    add(g, () => c);
  }
  return mergeGeometries(parts)!;
}

const open: Open = async (city) => {
  const { lite } = city;
  const leaf = near(await leafSheet(lite), 0, [1.2, 2.6], false);
  leaf.userData.ring.value.set(1e6, 1e6); // no second ring: these are gone before they would need one
  const plants = [bush([[CELL.BROAD, 0.6], [CELL.LIGHT, 0.4]], 19, 0.8, 5), hedge(), bush([[CELL.LIGHT, 0.45], [CELL.PINK, 0.55]], 19, 0.75, 9), fern()];
  const bed = bougainvillea(), beds = new Set<{ o: THREE.InstancedMesh; spots: Spot[] }>(), m4 = new THREE.Matrix4();
  // The deck is a few metres above the ground that the shader adds, and rises with the hills
  let lift = NaN;
  const raise = ({ o, spots }: { o: THREE.InstancedMesh; spots: Spot[] }) => {
    spots.forEach((s, i) => {
      // The road of the northbound deck lies to the left of the median
      const f = Math.sin(s.heading), c = Math.cos(s.heading), x = s.x - c * 3.5, y = s.y + f * 3.5;
      o.getMatrixAt(i, m4); m4.elements[13] = city.ground(x, y) + city.roads.deck(x, y, f, c, 1) - city.ground(s.x, s.y) + SOIL; o.setMatrixAt(i, m4);
    });
    o.instanceMatrix.needsUpdate = true;
  };
  const square = pit(), ground = grounded(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const hash = (s: Spot) => { const v = Math.sin(s.x * 12.9898 + s.y * 78.233) * 43758.5453; return v - Math.floor(v); }, c = new THREE.Color();
  return {
    rings: [70, 230],
    block(all, tile, lod) {
      // Across the road every second plant is enough, and of the beds along walls the hedges
      const single = all.filter((s) => s.kind < BED && (!lod || s.kind === 0 || s.kind === BRIDGE || hash(s) < 0.5));
      const spots: (Spot & { high: number })[] = single.map((s) => ({ ...s, high: tile.p_h[s.i] / 10 }));
      for (const s of all) if (s.kind >= BED) for (const p of plantsOf(s, tile.p_h[s.i] / 10, lod)) spots.push({ ...s, ...p });
      const g = new THREE.Group(), of = (k: number) => spots.filter((s) => s.kind === k), high = (s: Spot) => (s as Spot & { high: number }).high;
      const pits = of(0);
      if (pits.length) g.add(scatter(square, ground, pits, { shadow: false, scale: high }));
      plants.forEach((model, k) => {
        const list = of(k + 1).map((s) => (k === 1 ? s : { ...s, heading: hash(s) * 6.28 }));
        if (list.length) g.add(scatter(model, leaf, list, { shadow: false, scale: high, colour: (s) => tint(hash(s), c) }));
      });
      const raised = of(BRIDGE);
      if (raised.length) {
        const o = scatter(bed, leaf, raised, { shadow: false, colour: (s) => tint(hash(s), c) }), entry = { o, spots: raised };
        raise(entry); beds.add(entry); o.addEventListener('dispose', () => beds.delete(entry)); g.add(o);
      }
      return g.children.length ? g : null;
    },
    tick() {
      if (U.uLift.value === lift) return;
      lift = U.uLift.value; beds.forEach(raise);
    },
  };
};
export default open;
