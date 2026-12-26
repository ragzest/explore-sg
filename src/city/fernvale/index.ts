import * as THREE from 'three';
import { U } from '../../engine/materials';
import { Builder } from '../build';
import { grounded } from '../kit';
import { sheet } from '../sheet';
import { plant } from '../planting/plants';
import { leafSheet } from '../trees/leaves';
import { near, tint } from '../trees/materials';
import { KINDS, model } from '../trees/species';
import type { City, Open } from '../types';
import type { Sections } from '../../data/schema';
import { condo } from './condo';
import { Deck, drive, street } from './deck';
import { barrier } from './barrier';

/** The estate around Block 415B Fernvale Link, after photographs. See docs/city/fernvale.md. The blocks themselves are painted by src/engine/seen.ts. */
const DECK = 0, CONDO = 1, LINK = 2;
/** Marks a plant on the median of the road, which stands on the land and not on the deck. */
const STREET = 8;

let leaves: Promise<{ leaf: THREE.Material; low: THREE.Material }> | undefined;
const models = new Map<string, THREE.BufferGeometry>();
const once = (name: string, make: () => THREE.BufferGeometry) => { let g = models.get(name); if (!g) models.set(name, (g = make())); return g; };

/** Trees, hedges and shrubs on the deck, and on the median of Buangkok Drive. They share their shaders with those on the ground, which adds the height of the land under them. */
async function greenery(city: City, s: Sections, x: number, y: number, lod: number) {
  const g = new THREE.Group(), { leaf, low } = await (leaves ??= leafSheet(city.lite).then((sheet) => {
    const two = { leaf: near(sheet, 0), low: near(sheet, 0, [1.2, 2.6], false) };
    for (const m of [two.leaf, two.low]) m.userData.ring.value.set(1e6, 1e6); // the ring in which trees change to cards: never
    return two;
  }));
  const kinds = [
    { size: KINDS.broad, make: () => once('broad', () => model(KINDS.broad, 0, 43)), of: (k: number, i: number) => k === 0 && i % 3 > 0, m: leaf },
    { size: KINDS.rain, make: () => once('rain', () => model(KINDS.rain, 0, 40)), of: (k: number, i: number) => k === 0 && i % 3 === 0, m: leaf },
    { size: KINDS.small, make: () => once('small', () => model(KINDS.small, 0, 48)), of: (k: number) => k === 3, m: leaf },
    { size: null, make: () => once('hedge', () => plant('hedge', 0)), of: (k: number) => k === 1 || k === 4, m: low }, { size: null, make: () => once('golden', () => plant('golden', 0)), of: (k: number) => k === 2, m: low },
  ];
  const all: { o: THREE.InstancedMesh; at: number[] }[] = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), k3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  for (const { size, make, of, m } of kinds) {
    if (lod && m === low) continue;
    const at = Array.from(s.g_kind, (_, i) => i).filter((i) => of(s.g_kind[i] & 7, i));
    if (!at.length) continue;
    const o = new THREE.InstancedMesh(make(), m, at.length);
    at.forEach((i, n) => {
      const h = s.g_h[i] / 20, seed = ((i * 37) % 101) / 101, px = x + s.g_xyz[i * 3] / 100, py = y + s.g_xyz[i * 3 + 1] / 100;
      const wide = size ? (h * ((s.g_kind[i] & STREET ? 0.3 : 0.42) + 0.12 * seed)) / size.r : 1, a = size ? seed * 44 : (s.g_dir[i] / 256) * Math.PI * 2;
      o.setMatrixAt(n, m4.compose(p.set(px, 0, -py), q.setFromAxisAngle(up, -a), k3.set(size ? wide : m === low && (s.g_kind[i] & 7) === 2 ? 0.5 + 0.4 * h : (s.g_kind[i] & 7) === 4 ? 0.75 : 1, size ? h / size.h : h, size ? wide : (s.g_kind[i] & 7) === 4 ? 0.7 : 1)));
      o.setColorAt(n, tint(seed, c));
    });
    o.frustumCulled = false; o.castShadow = !!size; o.receiveShadow = true; o.customDepthMaterial = shade;
    all.push({ o, at }); g.add(o);
  }
  /** The deck is level where the land under it is not, and the map may stretch the hills. */
  const raise = () => {
    const base = city.ground(x, y);
    for (const { o, at } of all) { at.forEach((i, n) => { o.getMatrixAt(n, m4); const px = m4.elements[12], pz = m4.elements[14]; m4.elements[13] = s.g_kind[i] & STREET ? s.g_xyz[i * 3 + 2] / 100 : base + s.g_xyz[i * 3 + 2] / 100 - city.ground(px, -pz); o.setMatrixAt(n, m4); }); o.instanceMatrix.needsUpdate = true; }
  };
  raise();
  return { g, raise };
}
const shade = grounded(new THREE.MeshDepthMaterial());

const open: Open = async (city) => {
  const material = await sheet(), green = new Set<() => void>();
  let place: Promise<Sections> | undefined, lift = NaN;
  return {
    rings: [260, 1100, 6000],
    async block(spots, tile, lod) {
      const s = await (place ??= city.load('place.bin')), b = new Builder(spots[0].x, spots[0].y), group = new THREE.Group();
      for (const o of spots) {
        await new Promise((ok) => setTimeout(ok)); // a building at a time, so that no frame waits for all of them
        if (o.kind === CONDO) { const [x, y, heading, long, wide, up] = Array.from({ length: 6 }, (_, k) => s.h_at[tile.p_ref[o.i] * 6 + k]); condo(b, { x, y, heading, long, wide, up }, lod); }
        if (o.kind === LINK) { const d = spots.find((q) => q.kind === DECK); if (d && lod < 2) { street(b, s, d.x, d.y, lod); drive(b, s, d.x, d.y, lod); barrier(b, s, lod); } }
        if (o.kind !== DECK) continue;
        b.at(o.x, o.y);
        const d = new Deck(b, o.x, o.y, lod), lifted = U.uLift.value || 1, zero = city.ground(o.x, o.y);
        d.floor(s); d.edge(s, (x, y) => (city.ground(x, y) - zero) / lifted);
        await new Promise((ok) => setTimeout(ok));
        let from = 0;
        Array.from(s.r_n).forEach((n, i) => { d.pavilion(Array.from({ length: n }, (_, k): [number, number] => [s.r_xy[(from + k) * 2] / 100, s.r_xy[(from + k) * 2 + 1] / 100]), s.r_z[i] / 100); from += n; });
        if (lod < 2) {
          for (let i = 0; i < s.v_at.length; i += 4) d.vent(s.v_at[i], s.v_at[i + 1], s.v_at[i + 2], s.v_at[i + 3]);
          d.playground(s.s_at[0], s.s_at[1], s.s_at[2]); d.shelter(s.s_at[0] + 9.2, s.s_at[1] - 8.4, s.s_at[2], 2.2);
          const { g, raise } = await greenery(city, s, o.x, o.y, lod);
          green.add(raise); g.children[0]?.addEventListener('dispose', () => green.delete(raise)); group.add(g);
        }
      }
      const mesh = b.mesh(material, lod < 2);
      if (!group.children.length) return mesh;
      group.add(mesh); return group;
    },
    tick() { if (U.uLift.value !== lift) { lift = U.uLift.value; green.forEach((f) => f()); } },
  };
};
export default open;
