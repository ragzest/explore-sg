import * as THREE from 'three';
import { loadContainer } from '../data/container';
import { get } from '../data/version';
import type { Index, Sections } from '../data/schema';
import { Batches, type Held } from '../engine/batch';
import { U } from '../engine/materials';
import { TILE, unpack, wanted } from './blocks';
import { solids, type Solid } from '../travel/solids';
import type { Context, Pose } from '../travel/types';
import type { City, Manifest, Open, Part, Spot, Stock } from './types';

/** Every folder here with an index.ts is a part. Nothing else has to be edited to add one. */
const CODE = import.meta.glob<{ default: Open }>('./*/index.ts');
const REACH = [900];

/** A shape and where it stands. `many` holds the places of its copies. */
export interface Shell { g: THREE.BufferGeometry; m: THREE.Matrix4; many?: THREE.InstancedMesh }
/** Parts without roofs to fly into: things that move, grow, or lie flat. */
const SOFT = new Set(['people', 'traffic', 'parked', 'trees', 'planting', 'names', 'sounds', 'pcn', 'canals', 'fields', 'tunnels', 'cablecar']);
const box = new THREE.Box3(), tall = (g: THREE.BufferGeometry, m: THREE.Matrix4) => { if (!g.boundingBox) g.computeBoundingBox(); box.copy(g.boundingBox!).applyMatrix4(m); return box.max.y - box.min.y > 5; };
/** What of a block is tall enough to matter to a helicopter. */
function shells(o: THREE.Object3D): Shell[] {
  const out: Shell[] = [];
  o.updateMatrixWorld(true);
  o.traverse((c) => {
    if (!(c instanceof THREE.Mesh) || !c.geometry.getAttribute('position')) return;
    if (c instanceof THREE.InstancedMesh) out.push({ g: c.geometry, m: c.matrixWorld, many: c }); else if (tall(c.geometry, c.matrixWorld)) out.push({ g: c.geometry, m: c.matrixWorld.clone() });
  });
  return out;
}

interface Block { object: THREE.Object3D | null; held: Held[]; lod: number; /** Read when somebody flies near. */ tall?: Shell[]; clear?(): void }
/** Registers what is solid in an object, so that nobody rides through it. */
const listed = (o: THREE.Object3D) => { const all: Solid[] = []; o.traverse((c) => { if (c.userData.solids) all.push(...c.userData.solids); }); return all; };
const harden = (o: THREE.Object3D) => { const all = listed(o); return all.length ? solids.add(all) : undefined; };
interface Live { m: Manifest; on: boolean; root: THREE.Group; part?: Part; failed?: boolean; has: Set<string>; tiles: Map<string, Promise<{ s: Sections; blocks: Map<string, Spot[]> }>>; blocks: Map<string, Block>; busy: Set<string>; settled: boolean }
interface Host { index: Index; scene: THREE.Scene; lite: boolean; reach(): number; ground(x: number, y: number): number; riding(): boolean; focus(): City['focus']; rider(): (Pose & { speed: number }) | null; roads: Context; night(): number; speaker(): City['speaker']; covered(): boolean; redraw(): void; ready(o: THREE.Object3D): Promise<void> }

/** Fetches what each part says about itself. A part that is broken is left out, and the city goes on without it. */
export async function manifests(base = '/city/'): Promise<Manifest[]> {
  const ids = Object.keys(CODE).map((k) => k.split('/')[1]).sort();
  const got = await Promise.allSettled(ids.map(async (id) => {
    const r = await get(`${base}${id}/manifest.json`);
    if (!r.ok) throw new Error(`${id}: HTTP ${r.status}`);
    return (await r.json()) as Manifest;
  }));
  return got.flatMap((g) => { if (g.status === 'fulfilled') return [g.value]; console.warn('City part left out', g.reason); return []; });
}

/** Loads the parts, builds and frees their blocks around the camera, and stands models on the ground. */
export class Parts {
  readonly list: Live[];
  private standing = new Map<THREE.Object3D, [number, number]>();
  private lift = 0;
  private next = 0;
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private facing = 0;
  private dead = false;
  private batches: Batches;

  constructor(private h: Host, list: Manifest[], private base = '/city/') {
    this.batches = new Batches((o) => h.ready(o)); h.scene.add(this.batches.root);
    this.list = list.map((m) => ({ m, on: true, root: new THREE.Group(), has: new Set(m.tiles), tiles: new Map(), blocks: new Map(), busy: new Set(), settled: false }));
    for (const l of this.list) { l.root.name = l.m.id; h.scene.add(l.root); void this.open(l); }
  }

  private async open(l: Live) {
    try {
      const h = this.h, facing = () => this.facing, url = (p: string) => new URL(`${this.base}${l.m.id}/${p}`, location.href).href, eye = this.eye;
      const city: City = {
        index: h.index, lite: h.lite, eye, url, load: (p) => loadContainer(url(p)), ground: h.ground,
        roads: h.roads, get focus() { return h.focus(); }, get rider() { return h.rider(); }, get covered() { return h.covered(); },
        get riding() { return h.riding(); }, get night() { return h.night(); }, get facing() { return facing(); }, get speaker() { return h.speaker(); },
        stand: (o, x, y) => { this.standing.set(o, [x, y]); o.position.set(x, h.ground(x, y), -y); return o; },
      };
      const part = await (await CODE[`./${l.m.id}/index.ts`]()).default(city);
      if (part.root) await h.ready(part.root);
      if (this.dead) return;
      l.part = part;
      if (part.root) { l.root.add(part.root); harden(part.root); }
      this.next = 0; h.redraw();
    } catch (e) { this.fail(l, e); }
  }
  /** One broken part must not take the city down with it. */
  private fail(l: Live, e: unknown) { console.error(`City part ${l.m.id}`, e); l.failed = true; this.reveal(l); }
  private reveal(l: Live) { l.root.visible = l.on && !l.failed; for (const b of l.blocks.values()) for (const held of b.held) held.show(l.root.visible); }

  show(id: string, on: boolean) {
    for (const l of this.list) if (l.m.id === id) { l.on = on; this.reveal(l); }
    this.next = 0; this.h.redraw();
  }
  /** Is some part, now loaded and switched on, drawing this instead of the base map? */
  takes(k: Stock) { return this.list.some((l) => l.on && l.part && !l.failed && l.m.takes?.includes(k)); }
  private rings(l: Live) { const r = l.part?.rings ?? REACH; const k = (this.h.lite ? 0.6 : 1) * this.h.reach(); return k === 1 ? r : r.map((v) => v * k); }

  private tile(l: Live, k: string) {
    let t = l.tiles.get(k);
    if (!t) {
      const [x, y] = k.split('_').map(Number);
      t = loadContainer(new URL(`${this.base}${l.m.id}/${k}.bin`, location.href).href).then((s) => ({ s, blocks: unpack(s, x, y) }));
      l.tiles.set(k, t);
    }
    return t;
  }
  private drop(l: Live, k: string) {
    const o = l.blocks.get(k)?.object;
    l.blocks.get(k)?.clear?.();
    for (const held of l.blocks.get(k)?.held ?? []) held.remove();
    l.blocks.delete(k);
    if (!o) return;
    l.root.remove(o);
    // Models and materials are shared between blocks and belong to the part. Only what the block made itself is freed
    o.traverse((c) => { this.standing.delete(c); if (c instanceof THREE.InstancedMesh) c.dispose(); else if (c instanceof THREE.Mesh && c.userData.own) c.geometry.dispose(); });
  }

  private async build(l: Live, k: string, lod: number) {
    const [bx, by] = k.split('_').map(Number), t = `${Math.floor(bx * 500 / TILE)}_${Math.floor(by * 500 / TILE)}`;
    l.busy.add(k);
    try {
      const { s, blocks } = await this.tile(l, t);
      if (this.dead) return;
      const spots = blocks.get(k); let object = spots?.length ? await l.part!.block!(spots, s, lod) : null;
      if (this.dead) return;
      // Solid things are read before the batches take their meshes away
      const solid = object ? listed(object) : [], high = object && !SOFT.has(l.m.id) ? shells(object) : [], held = object ? await this.batches.take(object) : [];
      if (object && held.length && Batches.empty(object)) object = null;
      if (object) await this.h.ready(object);
      if (this.dead) return;
      this.drop(l, k);
      l.blocks.set(k, { object, held, lod, tall: high, clear: solid.length ? solids.add(solid) : undefined });
      for (const one of held) { one.place(); one.show(l.root.visible); }
      if (object) { l.root.add(object); this.h.redraw(); }
    } catch (e) { this.fail(l, e); }
    finally { l.busy.delete(k); }
  }

  /** Tall things in the blocks near a place that are not yet in `seen`. */
  shells(x: number, y: number, reach: number, seen: WeakSet<object>): Shell[] {
    const out: Shell[] = [];
    // What a part keeps for the whole island says of itself that it is tall and stands still
    for (const l of this.list) l.part?.root?.traverse((o) => { if (o.userData.tall && !seen.has(o)) { seen.add(o); out.push(...shells(o)); } });
    for (const l of this.list) for (const [k, b] of l.blocks) {
      if (!b.tall?.length || seen.has(b.tall)) continue;
      const [bx, by] = k.split('_').map(Number);
      if (Math.max(Math.abs((bx + 0.5) * 500 - x), Math.abs((by + 0.5) * 500 - y)) > reach) continue;
      seen.add(b.tall);
      for (const q of b.tall) if (!q.many) out.push(q); else for (let i = 0; i < q.many.count; i++) { const m = new THREE.Matrix4(); q.many.getMatrixAt(i, m); if (tall(q.g, m.premultiply(q.m))) out.push({ g: q.g, m }); }
    }
    return out;
  }
  /** Everything that moves around the camera, for tests. */
  get movers() { return solids.movers; }
  update(camera: THREE.Camera, dt: number, now: number) {
    const lift = U.uLift.value, eye = this.eye.copy(camera.position);
    camera.getWorldDirection(this.look);
    this.facing = Math.atan2(this.look.x, -this.look.z);
    if (lift !== this.lift) { this.lift = lift; for (const [o, [x, y]] of this.standing) o.position.y = this.h.ground(x, y); }
    U.uEye.value.copy(eye);
    this.batches.follow(eye.x, eye.z);
    const me = this.h.rider();
    if (me) solids.refresh(me.x, me.y); else { const f = this.h.focus(); if (f.distance < 900) solids.refresh(f.x, f.y, 330); else solids.movers.length = 0; }
    for (const l of this.list) if (l.on && !l.failed && l.part?.tick) try { l.part.tick(dt, U.uTime.value); } catch (e) { this.fail(l, e); }
    if (now < this.next) return;
    this.next = now + 200;
    const x = eye.x, y = -eye.z, up = Math.max(0, eye.y - this.h.ground(x, y));
    let bare = 0;
    for (const l of this.list) {
      if (!l.part?.block || l.failed || !l.on) continue;
      const rings = this.rings(l), want = wanted(x, y, up, rings).filter((b) => l.has.has(`${Math.floor(b.bx * 500 / TILE)}_${Math.floor(b.by * 500 / TILE)}`));
      const keys = new Set(want.map((b) => `${b.bx}_${b.by}`));
      let missing = 0, clear = rings[rings.length - 1];
      for (const b of want) {
        const k = `${b.bx}_${b.by}`, have = l.blocks.get(k);
        if (!have) { missing++; clear = Math.min(clear, b.d); }
        if (have?.lod === b.lod || l.busy.has(k) || l.busy.size >= 4) continue;
        void this.build(l, k, b.lod);
      }
      // Kept a little past its reach, so standing on the edge does not build it over and over
      const last = rings[rings.length - 1];
      for (const k of [...l.blocks.keys()]) if (!keys.has(k)) { const [bx, by] = k.split('_').map(Number); if (!wanted(x, y, up, [last * 1.25]).some((b) => b.bx === bx && b.by === by)) this.drop(l, k); }
      l.settled = !missing;
      // Base trees stay wherever this part has not arrived yet
      if (want.length && l.m.takes?.includes('trees')) bare = Math.max(bare, clear);
    }
    if (bare !== U.uBare.value) { U.uBare.value = bare; this.h.redraw(); }
  }

  get pending() { return this.list.filter((l) => l.on && !l.failed && (!l.part || (l.part.block && !l.settled))).length; }
  /** What each part has in the scene right now. `triangles` is before anything out of view is skipped. */
  cost() {
    return this.list.map((l) => {
      let triangles = 0, meshes = 0;
      l.root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const g = o.geometry as THREE.BufferGeometry, n = (g.index?.count ?? g.getAttribute('position').count) / 3;
        meshes++; triangles += n * (o instanceof THREE.InstancedMesh ? o.count : 1);
      });
      for (const b of l.blocks.values()) for (const held of b.held) { meshes++; triangles += held.triangles; }
      return { id: l.m.id, failed: !!l.failed, blocks: l.blocks.size, meshes, triangles: Math.round(triangles) };
    });
  }
  dispose() { this.dead = true; }
}
