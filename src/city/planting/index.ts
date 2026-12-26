import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from '../../engine/materials';
import { grounded, scatter } from '../kit';
import { CELL, leafSheet, random } from '../trees/leaves';
import { near, tint } from '../trees/materials';
import { Builder } from '../trees/species';
import type { Open, Spot } from '../types';
import { BED, RUN, plantsOf, runOf } from './bed';
import { parts } from './parts';
import { REACH, SINK, planters, type Potted } from './planters';
import { turf } from './turf';
import { PATCH, PLANTS, kindOf, plant } from './plants';

/** Kinds in the order of pipeline/city/planting.py: tree pit, shrub, hedge, flowering shrub, undergrowth, bougainvillea on a bridge. */
const PIT = 0, HEDGE = 2, FERN = 4, BRIDGE = 5;
/** How many plants are drawn, and how far they reach in metres: in full beside the rider, and simplified across the road. */
const NEAR = { most: 240, reach: 34 }, FAR = { most: 1700, reach: 165 }, STEP = 4;
/** Numbers per plant: x, z, height, turn, kind, and a steady random part. */
const N = 6;
/** The bed in the median of a bridge lies this far above the road, see decks.ts. */
const SOIL = 0.55;
/** Which of the plants stand in concrete planters. */
const BOX = PLANTS.indexOf('hedge'), IXORA = PLANTS.indexOf('ixora');
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const grey = (v: number) => new THREE.Color(v, v, v);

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
/** A square of soil level with the pavement, in a thin concrete edge, one metre wide, with fallen leaves on it. Nothing reaches far below the ground, because the ground would not hide it. */
function pit(fine: boolean) {
  const parts: THREE.BufferGeometry[] = [], r = random(3);
  const add = (g: THREE.BufferGeometry, colour: (i: number) => THREE.Color) => {
    const plain = g.index ? g.toNonIndexed() : g, n = plain.getAttribute('position').count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colour(i).toArray(c, i * 3);
    if (plain.getAttribute('uv')) plain.deleteAttribute('uv');
    plain.setAttribute('color', new THREE.BufferAttribute(c, 3)); plain.computeVertexNormals(); parts.push(plain);
  };
  const edge = new THREE.Color('#b9b5ab');
  // Only the faces that somebody can see: the top and both long sides
  const kerb = (w: number, d: number) => {
    const g = new THREE.BoxGeometry(w, 0.05, d), long = w > d ? [2, 4, 5] : [2, 0, 1], all = Array.from(g.index!.array);
    g.setIndex(long.flatMap((f) => all.slice(f * 6, f * 6 + 6)));
    return g;
  };
  for (const s of [-1, 1]) { add(kerb(1, 0.06).translate(0, 0.005, s * 0.47), () => edge); add(kerb(0.06, 0.88).translate(s * 0.47, 0.005, 0), () => edge); }
  // Packed earth that rises to the trunk over a few roots, darker at the edge where leaves rot
  const cells = fine ? 8 : 2, soil = new THREE.PlaneGeometry(0.88, 0.88, cells, cells).rotateX(-Math.PI / 2), p = soil.getAttribute('position');
  const shade = (x: number, z: number) => 0.8 + 0.22 * Math.sin(x * 17 + z * 9) * Math.sin(z * 21 - x * 6) - 0.5 * Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - 0.32);
  const root = (x: number, z: number) => Math.max(0, Math.cos(Math.atan2(z, x) * 5 + 0.8)) ** 3 * Math.max(0, 1 - Math.hypot(x, z) * 2.4);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, 0.012 + 0.006 * r() + 0.035 * Math.max(0, 1 - Math.hypot(x, z) * 2.4) + 0.05 * root(x, z)); }
  const earth = new THREE.Color('#5a4635'), bark = new THREE.Color('#7d6c58'), plain = soil.toNonIndexed().getAttribute('position');
  add(soil, (i) => { const x = plain.getX(i), z = plain.getZ(i); return earth.clone().lerp(bark, Math.min(0.8, root(x, z) * 1.6)).multiplyScalar(shade(x, z)); });
  if (fine) {
    const dry = ['#7d5a30', '#6b4524', '#8a6c3a', '#5c6330'].map((c) => new THREE.Color(c)), blade = ['#5d7a2c', '#48651f', '#74903a'].map((c) => new THREE.Color(c));
    // Pointed leaves lie about, and a little grass comes up along the edge
    for (let i = 0; i < 12; i++) {
      const g = new THREE.CircleGeometry(0.032, 4).scale(1, 0.45, 1).rotateX(-Math.PI / 2 + (r() - 0.5) * 0.5).rotateY(r() * 6.28).translate((r() - 0.5) * 0.8, 0.034, (r() - 0.5) * 0.8), c = dry[i % 4];
      add(g, () => c);
    }
    for (let i = 0; i < 42; i++) {
      const side = i % 4, t = Math.floor(i / 7) * 0.31 % 0.8 - 0.4 + r() * 0.1, d = 0.36 + 0.07 * r(), x = side < 2 ? t : side === 2 ? d : -d, z = side < 2 ? (side ? d : -d) : t, a = r() * 6.28, h = 0.05 + 0.07 * r();
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.006, 0, 0, 0.006, 0, 0, 0, h, 0.35 * h], 3)).rotateY(a).translate(x, 0.01, z), c = blade[i % 3];
      g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      add(g, () => c);
    }
  }
  return mergeGeometries(parts)!;
}

const open: Open = async (city) => {
  const { lite } = city, root = new THREE.Group();
  const leaf = near(await leafSheet(lite), 0, [1.2, 2.6], false);
  const wide = near(await leafSheet(lite), 1); // the second ring of the trees, so there is no new shader
  const pools = PLANTS.map((p) => ([1, 0] as const).map((detail) => {
    const most = lite ? 0.5 : 1, o = new THREE.InstancedMesh(plant(p, detail), detail ? leaf : wide, Math.round((detail ? NEAR : FAR).most * most));
    o.setColorAt(0, new THREE.Color()); o.count = 0; o.visible = false; o.frustumCulled = false; o.receiveShadow = true;
    root.add(o);
    return o;
  }));
  const always = near(await leafSheet(lite), 0, [1.2, 2.6], false); // the same shader without a limit, for the bridge
  always.userData.ring.value.set(1e6, 1e6);
  const part = parts(city), grass = turf(city, always, part), pots = planters(city, part, () => { stale = true; });
  root.add(grass.mesh);
  const bed = bougainvillea(), beds = new Set<{ o: THREE.InstancedMesh; spots: Spot[] }>(), m4 = new THREE.Matrix4();
  let stale = true;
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
  const square = pit(true), rough = pit(false), ground = grounded(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const hash = (s: Spot) => { const v = Math.sin(s.x * 12.9898 + s.y * 78.233) * 43758.5453; return v - Math.floor(v); }, c = new THREE.Color();
  const blocks = new Set<{ t: Float32Array; x0: number; x1: number; z0: number; z1: number }>();
  const last = new THREE.Vector3(Infinity, 0, 0), q = new THREE.Quaternion(), p = new THREE.Vector3(), k = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const nothing = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(3, 3));

  /** Chooses the plants near the camera. One pool for the whole view takes fewer draw calls than one per block and kind. */
  const choose = () => {
    const eye = city.eye, share = lite ? 0.5 : 1, far = FAR.reach * (lite ? 0.6 : 1), found: { d: number; t?: Float32Array; i: number; pot?: Potted }[] = [];
    for (const b of blocks) {
      if (eye.x < b.x0 - far || eye.x > b.x1 + far || eye.z < b.z0 - far || eye.z > b.z1 + far) continue;
      for (let i = 0; i < b.t.length; i += N) {
        const dx = b.t[i] - eye.x, dz = b.t[i + 1] - eye.z;
        if (dx * dx + dz * dz > far * far) continue;
        const d = Math.hypot(dx, dz, city.ground(b.t[i], -b.t[i + 1]) - eye.y);
        if (d < far) found.push({ d, t: b.t, i });
      }
    }
    for (const pot of pots.near(eye.x, eye.z, eye.y - city.ground(eye.x, -eye.z))) {
      const d = Math.hypot(pot.x - eye.x, pot.z - eye.z, city.ground(pot.x, -pot.z) - eye.y);
      if (d < REACH) found.push({ d, i: 0, pot });
    }
    found.sort((a, b) => a.d - b.d);
    const at = (n: number, reach: number) => Math.max(0, Math.min(reach, found[Math.round(n * share) - 1]?.d ?? Infinity) - STEP), x = at(NEAR.most, NEAR.reach), y = at(FAR.most, far);
    leaf.userData.ring.value.set(x, y); wide.userData.ring.value.set(x, y);
    const count = pools.map(() => [0, 0]);
    const put = ({ t, i, pot, d: away }: (typeof found)[number], d: 0 | 1) => {
      if (pot) {
        const kind = pot.bloom ? IXORA : BOX, pool = pools[kind][d], n = count[kind][d], full = Math.min(1, (REACH - away) / SINK);
        if (n >= pool.instanceMatrix.count) return;
        const thin = 0.8 + 0.2 * full;
        pool.setMatrixAt(n, m4.compose(p.set(pot.x, pot.lift, pot.z), q.setFromAxisAngle(up, -pot.turn), k.set(pot.wide * thin, pot.high * thin, pot.deep * thin)));
        pool.setColorAt(n, tint(pot.seed, c)); count[kind][d]++;
        return;
      }
      if (!t) return;
      const kind = t[i + 4], pool = pools[kind][d], n = count[kind][d], high = t[i + 2];
      if (n >= pool.instanceMatrix.count) return;
      // Tall plants are slimmer than low ones. A hedge keeps its length of two metres
      const w = PLANTS[kind] === 'hedge' ? 1 : 0.5 + 0.4 * high;
      pool.setMatrixAt(n, m4.compose(p.set(t[i], 0, t[i + 1]), q.setFromAxisAngle(up, -t[i + 3]), k.set(w, high, PLANTS[kind] === 'hedge' ? Math.min(1.2, high) : w)));
      pool.setColorAt(n, tint(t[i + 5], c)); count[kind][d]++;
    };
    for (const f of found) { if (f.d < x + STEP) put(f, 0); if (f.d > x - 12 - STEP && f.d < y + STEP) put(f, 1); }
    pools.forEach((two, i) => two.forEach((o, d) => { o.count = count[i][d]; o.visible = o.count > 0; o.instanceMatrix.needsUpdate = true; o.instanceColor!.needsUpdate = true; }));
  };

  return {
    root,
    rings: [70, 230],
    block(all, tile, lod) {
      const spots: (Spot & { high: number })[] = [];
      for (const s of all) { const high = tile.p_h[s.i] / 10; if (s.kind >= RUN) for (const p of runOf(s, high)) spots.push({ ...s, ...p }); else if (s.kind >= BED) for (const p of plantsOf(s, high, lod)) spots.push({ ...s, ...p }); else spots.push({ ...s, high }); }
      const g = new THREE.Group(), pits = spots.filter((s) => s.kind === PIT), raised = spots.filter((s) => s.kind === BRIDGE), green = spots.filter((s) => s.kind !== PIT && s.kind !== BRIDGE);
      if (pits.length) g.add(scatter(lod ? rough : square, ground, pits, { shadow: false, scale: (s) => (s as Spot & { high: number }).high }));
      if (raised.length) {
        const o = scatter(bed, always, raised, { shadow: false, colour: (s) => tint(hash(s), c) }), entry = { o, spots: raised };
        raise(entry); beds.add(entry); o.addEventListener('dispose', () => beds.delete(entry)); g.add(o);
      }
      if (green.length) {
        const patch = (s: Spot) => `${Math.floor(s.x / PATCH)},${Math.floor(s.y / PATCH)}`, wild = new Set(green.filter((s) => s.kind === FERN).map(patch));
        const t = new Float32Array(green.length * N), b = { t, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
        green.forEach((s, i) => {
          t.set([s.x, -s.y, s.high, s.kind === HEDGE ? s.heading : hash(s) * 6.28, PLANTS.indexOf(kindOf(s.x, s.y, s.kind, wild.has(patch(s)))), hash(s)], i * N);
          b.x0 = Math.min(b.x0, s.x); b.x1 = Math.max(b.x1, s.x); b.z0 = Math.min(b.z0, -s.y); b.z1 = Math.max(b.z1, -s.y);
        });
        // Nothing to see, but it tells when the block is dropped
        const flag = new THREE.InstancedMesh(nothing, ground, 1);
        flag.visible = false; blocks.add(b); stale = true; flag.addEventListener('dispose', () => { blocks.delete(b); stale = true; }); g.add(flag);
      }
      return g.children.length ? g : null;
    },
    tick() {
      grass.tick();
      if (U.uLift.value !== lift) { lift = U.uLift.value; beds.forEach(raise); stale = true; }
      if (!stale && last.distanceToSquared(city.eye) < STEP * STEP * 0.6) return;
      stale = false; last.copy(city.eye);
      choose();
    },
  };
};
export default open;
