import * as THREE from 'three';
import { U } from '../../engine/materials';
import { grounded } from '../kit';
import type { Open, Spot } from '../types';
import { solids } from '../../travel/solids';
import { trunks, type Block } from './trunks';
import { baker, card, cardDepth, near as nearMaterial, tint, RIDER } from './materials';
import { leafSheet } from './leaves';
import { SHAPES, SIZES, model } from './species';

/** Set in `p_kind` by pipeline/city/trees.py: 128 for a species on record, 64 for four forest trees stored as one. */
const KNOWN = 128, CLUMP = 64, SHAPE = 63, SPREAD = 5.5;
const [PALM, SMALL, FRANGIPANI, TRAVELLER, ROYAL] = (['palm', 'small', 'frangipani', 'traveller', 'royal'] as const).map((k) => SHAPES.indexOf(k));
const FOREST = SHAPES.indexOf('forest'), BROAD = SHAPES.indexOf('broad'), CONIFER = SHAPES.indexOf('conifer');
/** How many trees are drawn in full, and how far they reach in metres. The rest are flat cards. */
const FULL = [{ most: 26, reach: 38 }, { most: 230, reach: 120 }], STEP = 5, BAND = 12;

const hash = (x: number, y: number) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };

/** Some of the palms and small trees whose species nobody recorded are of other kinds that are as common here. An estimate, like the rest. */
function variety(kind: number, h: number, u: number) {
  if (kind === SMALL && u < 0.24) return FRANGIPANI;
  if (kind === PALM) return h <= 9 && u < 0.14 ? TRAVELLER : h >= 11 && u > 0.55 ? ROYAL : PALM;
  return kind;
}
/** Trees of a block, five numbers each: x, z, height, crown radius, shape plus a steady random part. */
function plant(spots: Spot[], h: ArrayLike<number>, r: ArrayLike<number>) {
  const out: number[] = [];
  for (const s of spots) {
    const kind = s.kind & KNOWN ? s.kind & SHAPE : variety(s.kind & SHAPE, h[s.i], hash(s.y, s.x));
    // A casuarina is slim. As wide as it is tall, its layers would look like shelves
    if (kind === CONIFER && r[s.i] > h[s.i] * 0.62) { out.push(s.x, -s.y, h[s.i], r[s.i] / 2, BROAD + hash(s.x, s.y) * 0.99); continue; }
    if (!(s.kind & CLUMP)) { out.push(s.x, -s.y, h[s.i], r[s.i] / 2, kind + hash(s.x, s.y) * 0.99); continue; }
    for (let k = 0; k < 4; k++) {
      const a = hash(s.x + k, s.y), b = hash(s.x, s.y + k), c = hash(s.x - k, s.y + k * 3);
      const x = s.x + (k & 1 ? SPREAD : -SPREAD) + (a - 0.5) * 7, y = s.y + (k & 2 ? SPREAD : -SPREAD) + (b - 0.5) * 7;
      // One in nine stands above the rest, with a wider crown
      const giant = hash(s.x * 3 + k, s.y - k) < 0.11 ? 1.32 : 1;
      out.push(x, -y, Math.min(60, h[s.i] * (0.66 + 0.36 * c) * giant), (4.6 + 3 * b) * giant, (kind === FOREST || kind === BROAD ? (c > 0.5 ? FOREST : BROAD) : kind) + a * 0.99);
    }
  }
  return Float32Array.from(out);
}

const open: Open = async (city) => {
  const root = new THREE.Group(), sheet = await leafSheet(city.lite), models = SIZES.map((k, i) => [model(k, 1, 40 + i), model(k, 0, 40 + i)]);
  const leaf = [nearMaterial(sheet, 0), nearMaterial(sheet, 1)], bake = baker(SIZES, models.map((m) => m[0]), sheet), flat = card(bake), shade = cardDepth(bake);
  const quad = new THREE.PlaneGeometry(2, 2), most = FULL.map((f) => (city.lite ? Math.round(f.most * 0.5) : f.most));
  // The first frame paints the pictures for the cards, because only a drawing call hands out the renderer
  const first = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(9, 3)), grounded(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })));
  first.frustumCulled = false;
  first.onBeforeRender = (renderer) => { first.onBeforeRender = () => {}; bake.run(renderer); first.visible = false; renderer.shadowMap.needsUpdate = true; };
  first.renderOrder = -100;
  root.add(first);

  const pools = models.map((m) => m.map((g, d) => {
    const o = new THREE.InstancedMesh(g, leaf[d], most[d]);
    o.setColorAt(0, new THREE.Color()); o.count = 0; o.visible = false; o.frustumCulled = false; o.receiveShadow = true;
    root.add(o);
    return o;
  }));
  const blocks = new Set<Block>();
  const last = new THREE.Vector3(Infinity, 0, 0), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  let stale = true;
  // Riders cannot pass through a trunk. Only those around the rider are in the shared list, because there are two million
  let firm = () => {}, felt = { x: Infinity, y: Infinity }, grown = true;

  /** Chooses which trees near the camera are drawn in full. */
  const choose = () => {
    const eye = city.eye, reach = (city.lite ? 0.6 : 1) * FULL[1].reach, found: { d: number; t: Float32Array; i: number }[] = [];
    for (const b of blocks) {
      if (eye.x < b.x0 - reach || eye.x > b.x1 + reach || eye.z < b.z0 - reach || eye.z > b.z1 + reach) continue;
      for (let i = 0; i < b.t.length; i += 5) {
        const dx = b.t[i] - eye.x, dz = b.t[i + 1] - eye.z;
        if (dx * dx + dz * dz > reach * reach) continue;
        const d = Math.hypot(dx, dz, city.ground(b.t[i], -b.t[i + 1]) - eye.y);
        if (d < reach) found.push({ d, t: b.t, i });
      }
    }
    found.sort((a, b) => a.d - b.d);
    // The edges of the rings: where the count runs out, or the full reach. STEP is how far the eye may move before the next choice
    const edge = FULL.map((f, k) => Math.max(0, Math.min((city.lite ? 0.6 : 1) * f.reach, found[most[k] - 1]?.d ?? Infinity) - STEP));
    leaf.forEach((m) => m.userData.ring.value.set(edge[0], edge[1])); flat.userData.ring.value.set(edge[0], edge[1]);
    const count = pools.map(() => [0, 0]);
    const put = (f: (typeof found)[number], d: number) => {
      const [x, z, h, r, k] = [f.t[f.i], f.t[f.i + 1], f.t[f.i + 2], f.t[f.i + 3], f.t[f.i + 4]], shape = Math.floor(k), pool = pools[shape][d], n = count[shape][d], seed = k - shape;
      if (n >= most[d]) return;
      pool.setMatrixAt(n, m4.compose(p.set(x, 0, z), q.setFromAxisAngle(up, seed * 44), s.set(r / SIZES[shape].r, h / SIZES[shape].h, r / SIZES[shape].r)));
      pool.setColorAt(n, tint(seed, c)); count[shape][d]++;
    };
    for (const f of found) { if (f.d < edge[0] + STEP) put(f, 0); if (f.d > edge[0] - BAND - STEP && f.d < edge[1] + STEP) put(f, 1); }
    pools.forEach((two, i) => two.forEach((o, d) => { o.count = count[i][d]; o.visible = o.count > 0; o.instanceMatrix.needsUpdate = true; o.instanceColor!.needsUpdate = true; }));
  };

  return {
    root,
    rings: [1500],
    block(spots, tile) {
      const t = plant(spots, tile.p_h, tile.p_r), n = t.length / 5, o = new THREE.InstancedMesh(quad, flat, n), data = new Float32Array(n * 3);
      const b = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, t };
      for (let i = 0; i < n; i++) {
        const x = t[i * 5], z = t[i * 5 + 1];
        o.setMatrixAt(i, m4.makeTranslation(x, 0, z));
        data.set([t[i * 5 + 2], t[i * 5 + 3], t[i * 5 + 4]], i * 3);
        b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z);
      }
      o.instanceColor = new THREE.InstancedBufferAttribute(data, 3);
      // Heights are added in the shader, stretched by up to five times
      o.boundingSphere = new THREE.Sphere(new THREE.Vector3((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2), Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + 60 + 165 * U.uLift.value);
      o.customDepthMaterial = shade; o.castShadow = true; o.receiveShadow = true;
      blocks.add(b); stale = grown = true;
      o.addEventListener('dispose', () => { blocks.delete(b); stale = grown = true; });
      return o;
    },
    tick() {
      const who = city.rider;
      if (who) RIDER.value.set(who.x, city.ground(who.x, who.y) + 1.5, -who.y, 1); else RIDER.value.w = 0;
      if (who && (grown || Math.hypot(who.x - felt.x, who.y - felt.y) > 25)) {
        grown = false; felt = { x: who.x, y: who.y };
        firm(); firm = solids.add(trunks(blocks, who.x, who.y, 60));
      }
      if (!stale && last.distanceToSquared(city.eye) < STEP * STEP * 0.6) return;
      stale = false; last.copy(city.eye);
      choose();
    },
  };
};
export default open;
