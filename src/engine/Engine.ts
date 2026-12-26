import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { loadContainer } from '../data/container';
import { HDB_CATS, LINE_COLOURS, type Area, type BuildingMeta, type Index } from '../data/schema';
import { manifests, Parts } from '../city/City';
import { Decks } from './decks';
import { solids } from '../travel/solids';
import { Estates } from './estate-mesh';
import { fittingMeshes, showFittings } from './fittings-mesh';
import { buildingDepth, buildingMaterial } from './facades';
import { dense, ribbons, upTo, type Chunk, type Mesh } from './geometry';
import { Labels, type LabelKind } from './labels';
import { buildLandmarks, lightLandmarks } from './landmarks';
import shapes from './shapes.json';
import { U, concreteMaterial, groundMaterial, lifted, lineMaterial, raised, roadMaterial, surfaceMaterial, treeDepth, treeMaterial } from './materials';
import { loadWater } from './water';
import { GLYPHS } from './solids';
import { PALETTES, RAMPS, SKIES, vecs, type DataKind, type Mode, type Sky, type Time } from './palette';
import { skyAt } from './hours';
import { AIR } from './air';
import { Halos, spills } from './halos';
import { sunLeft, Weather } from './weather';
import { buildSky, type Dome } from './sky';
import { mirrorSky } from './reflect';
import { sparkRatio } from './lit';
import { Gate } from './gate';
import { hitWall } from './walls-hit';
import { StreetLayer } from './street-layer';
import { FOLLOW, Terrain } from './terrain';
import { Waters } from '../data/waters';
import { Roofs } from '../travel/flight/roofs';
import { Fleet } from '../travel/fleet';
import { aboard, afloat } from '../travel/modes/boat';
import { BusStops } from '../travel/stops';
import { RouteLine } from '../nav/ribbon';
import { Travel, type Host } from '../travel/Travel';
import type { Pose, TravelMode, TravelState } from '../travel/types';
import type { Job, JobOf, OverviewData, StreetTile, TileData } from './worker';

/** Colour of a street lit by lamps, on what they do not shine at directly. */
// Rain clouds by day and by night, and where their weak light comes from
const GREY = new THREE.Color('#a4acb3'), GREY_NIGHT = new THREE.Color('#3a3a40'), ABOVE = new THREE.Vector3(0.03, 1, 0.02).normalize();
const LAMPS = new THREE.Color('#938d8b');
const SHADE = new THREE.Color('#e9edf3');
/** Sunlight in the open is white. The map warms it, which suits a model on a table. */
const NOON = new THREE.Color('#fff6ea');
/** What the renderer turns a colour into (NeutralToneMapping). Fog is mixed in after that step, so it has to be told. */
const shown = (c: THREE.Color, exposure: number) => {
  c.multiplyScalar(exposure);
  const low = Math.min(c.r, c.g, c.b), off = low < 0.08 ? low - 6.25 * low * low : 0.04;
  c.r -= off; c.g -= off; c.b -= off;
  const peak = Math.max(c.r, c.g, c.b);
  if (peak < 0.76) return c;
  const next = 1 - 0.0576 / (peak - 0.52), k = 1 - 1 / (0.15 * (peak - next) + 1);
  c.multiplyScalar(next / peak);
  return c.setRGB(c.r + (next - c.r) * k, c.g + (next - c.g) * k, c.b + (next - c.b) * k);
};
// Clouds over a city at night glow a dim, slightly warm grey
const MOON = new THREE.Color('#c3c2c4');
export type Layer = 'hdb' | 'buildings' | 'roads' | 'green' | 'water' | 'mrt' | 'schools' | 'malls' | 'landmarks' | 'areas' | 'labels' | 'traffic';
export interface Picked { tile: number; id: number; meta: BuildingMeta; cat: number; levels: number; year: number; src: number; height: number; ground: number; x: number; y: number }
export interface Status { ready: boolean; loaded: number; pending: number; distance: number; bearing: number; x: number; y: number; error?: string }
interface Events { building(p: Picked | null): void; label(kind: LabelKind, i: number): void; status(s: Status): void; travel?(s: TravelState | null): void; /** The graphics card dropped everything. */ lost?(): void }
/** Something from outside the city that is drawn and moves with it, such as the markers of Game Mode. */
export interface Guest { root: THREE.Object3D; tick(dt: number): void; /** Right after the picture is drawn, while it can still be copied. */ drawn?(): void; dispose?(): void; /** Shown in place of the city while it is there, such as a garage. */ stage?: Stage }
export interface Stage { scene: THREE.Scene; camera: THREE.Camera; /** Asks for new shadows. */ fresh: boolean }
export interface View { x: number; y: number; dist: number; polar?: number; azimuth?: number }

const DATA_KINDS: DataKind[] = ['year', 'levels', 'type', 'source'];
const LIFT: Record<Mode, number> = { mini: 1.25, real: 1, data: 1 };
export const HOME: View = { x: 700, y: 600, dist: 48000, polar: 0.93, azimuth: 0 };
const geometry = (m: Mesh) => {
  const g = new THREE.BufferGeometry();
  const size: Record<string, number> = { position: 3, normal: 4, aInfo: 4, aWall: 4, aSpan: 2, aStyle: 4, aTone: 4, aKind: 1, aRun: 1, aOff: 2, aRoad: 4, uv: 2 };
  for (const [k, a] of Object.entries(m)) if (size[k]) g.setAttribute(k, new THREE.BufferAttribute(a, size[k], k === 'normal'));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  return g;
};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

interface Tile { group: THREE.Group; solids: THREE.Mesh; trees?: THREE.Mesh; data: TileData; used: number; /** Puts out the light from its ground floors. */ dim: () => void }

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(32, 1, 10, 200000);
  readonly controls: MapControls;
  private scene = new THREE.Scene();
  private sun = new THREE.DirectionalLight();
  private hemi = new THREE.HemisphereLight();
  private shade = new THREE.Color();
  private tint = new THREE.Color();
  /** Set when the worker never came, for example because its file went with an update. Whatever is asked of it would wait for ever. */
  private broken: Error | null = null;
  private answered = false;
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private jobs = new Map<number, { ok(v: never): void; fail(e: Error): void }>();
  private jobId = 0;
  private mat = { building: buildingMaterial(), ground: groundMaterial(), roadCase: roadMaterial('case'), roadFill: roadMaterial('fill'), deckTop: roadMaterial('deck'), tree: treeMaterial() };
  private depth = { building: buildingDepth(), tree: treeDepth() };
  private numbers = new THREE.MeshLambertMaterial({ map: glyphAtlas(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  private treeGeo = new THREE.IcosahedronGeometry(1, 0);
  private far: (THREE.Mesh | null)[] = [];
  private tiles = new Map<number, Tile>();
  private loading = new Map<number, Promise<Tile>>();
  private failed = new Set<number>();
  private layers: Record<Layer, boolean> = { hdb: true, buildings: true, roads: true, green: true, water: true, mrt: true, schools: true, malls: true, landmarks: true, areas: false, labels: true, traffic: true };
  private roadMeshes: THREE.Object3D[] = [];
  /** Parts of the island-wide layers, with how far off they are still worth drawing on a road trip */
  private flyovers: THREE.Mesh[] = [];
  private pieces: { o: THREE.Mesh; x: number; z: number; /** How far off it shows on a trip, */ reach: number; /** and on the map. */ map?: number }[] = [];
  private streets?: StreetLayer;
  private halos?: Halos;
  private weather?: Weather;
  private own = new THREE.Vector4();
  private hushed: THREE.Object3D[] = []; // moving things that cast no shadow while it rains
  private gloom = 0; // how far the clouds were when the reflected sky was last made
  private estates?: Estates;
  private rail = new THREE.Group();
  private borders = new THREE.Group();
  private fleet?: Fleet;
  private focusRing: THREE.Mesh | null = null;
  private marks?: ReturnType<typeof buildLandmarks>;
  private labels?: Labels;
  private trains?: { mesh: THREE.InstancedMesh; paths: { d: number[]; p: THREE.Vector3[]; len: number; off: number }[] };
  private mode: Mode = 'mini';
  private lift = LIFT.mini;
  private drawnLift = 0;
  private terrain?: Terrain;
  private decks?: Decks;
  private snap = true;
  private railLine?: THREE.Mesh;
  private viaducts: THREE.Object3D[] = [];
  private dome!: THREE.Mesh;
  private air: Dome = { zenith: SKIES.day.zenith.clone(), haze: SKIES.day.haze.clone(), glow: SKIES.day.glow.clone(), sun: SKIES.day.sun.clone() };
  private mirrored = false; // the reflected sky matches the time of day
  private sky: Sky = { ...SKIES.day, sun: SKIES.day.sun.clone(), dir: SKIES.day.dir.clone(), top: SKIES.day.top.clone(), horizon: SKIES.day.horizon.clone(), ground: SKIES.day.ground.clone(), zenith: SKIES.day.zenith.clone(), haze: SKIES.day.haze.clone(), glow: SKIES.day.glow.clone() };
  private skyTo: Sky = SKIES.day;
  private dataTo = 0;
  private settle = 1;
  private born = -1;
  private flight: { t: number; dur: number; from: number[]; to: number[]; hop: number } | null = null;
  private highlight: THREE.Mesh | null = null;
  private pickToken = 0;
  private last = performance.now();
  private nextStream = 0;
  private nextStatus = 0;
  private frame = 0;
  private slow = 0.016;
  private calm = 0;
  private halted = false;
  private since = 0;
  private crawling = 0;
  private lag = 0;
  private behind = 0;
  private pixels = true; // fewer pixels still help
  private tried: { ratio: number; slow: number } | null = null;
  /** Share of the usual drawing distance on a trip. */
  private reach = 1;
  private ratio: number;
  private maxTiles: number;
  private disposed = false;
  private gate: Gate;
  /** Materials whose shader is known to be compiled, by the kind of object that wears them */
  private compiled = new WeakMap<THREE.Material, Set<string>>();
  private sent = new WeakSet<THREE.Texture>();
  private nextShadow = 0;
  private owed = false;
  private shadowKey = '';
  private lite: boolean;
  /** Everything in src/city. Set once the first view is up. */
  city?: Parts;
  /** Riding, driving and sailing. It owns the camera while a mode is active. */
  readonly travel: Travel;
  /** The line of a planned journey. */
  readonly way: RouteLine;
  private busStops?: BusStops; private host: Host;
  guest: Guest | null = null;

  constructor(private canvas: HTMLCanvasElement, private labelRoot: HTMLElement, readonly index: Index, private on: Events, private opts: { still?: boolean; base?: string; city?: string } = {}) {
    const coarse = matchMedia('(pointer: coarse)').matches;
    this.lite = coarse || (navigator.hardwareConcurrency ?? 8) <= 4;
    this.maxTiles = this.lite ? 7 : 16;
    this.ratio = Math.min(devicePixelRatio, this.lite ? 1.5 : 2);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = true;
    this.gate = new Gate(this.renderer);
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV; // reading the driver's log stops the picture

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(this.lite ? 1536 : 3072);
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.sun, this.sun.target, this.hemi, this.rail, this.borders);
    this.scene.fog = new THREE.Fog('#fff', 1, 2);
    this.scene.add((this.dome = buildSky(this.air)));
    this.borders.visible = false;

    this.controls = new MapControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.09, minDistance: 130, maxDistance: 62000, maxPolarAngle: 1.38, minPolarAngle: 0.05, zoomToCursor: true, zoomSpeed: 1.3, rotateSpeed: 0.55 });
    this.controls.addEventListener('start', () => { this.flight = null; });
    this.place(HOME);
    this.bindPicking();
    const host: Host = this.host = {
      index, scene: this.scene, camera: this.camera, target: this.controls.target, canvas,
      url: (p) => this.url(p), ground: (x, y) => this.landAt(x, -y), deck: (x, y, dx, dy, level) => (this.decks?.at(x, y, dx, dy, level) ?? 0) * U.uLift.value, barrier: (x, y, dx, dy, level) => this.decks?.room(x, y, dx, dy, level) ?? null, night: () => this.sky.night,
      roof: (x, y, reach) => this.roofAt(x, y, reach),
      blocked: (ray, far) => { let d = Infinity; if (U.uShow.value.some((v) => v > 0.5)) for (const t of this.tiles.values()) d = Math.min(d, hitWall(ray, far, t.solids, t.data.solids, t.data.bounds, U.uShow.value)); return d; },
    };
    this.travel = new Travel(host, (s) => this.on.travel?.(s));
    this.way = new RouteLine(this.scene, host);

    this.worker.onmessage = (e) => {
      this.answered = true;
      const j = this.jobs.get(e.data.id);
      this.jobs.delete(e.data.id);
      if (e.data.error) j?.fail(new Error(e.data.error)); else j?.ok(e.data.data as never);
    };
    this.worker.onerror = (e) => { this.broken = this.answered ? null : new Error(e.message || 'The city’s helper did not load'); for (const j of this.jobs.values()) j.fail(new Error(e.message)); this.jobs.clear(); };
    this.resize();
    addEventListener('resize', this.resize);
    canvas.addEventListener('webglcontextlost', () => { if (!this.disposed) on.lost?.(); });
    if (!opts.still) this.renderer.setAnimationLoop(this.loop);
  }

  private run<T>(job: JobOf<Job>): Promise<T> {
    const id = ++this.jobId;
    if (this.broken) return Promise.reject(this.broken);
    return new Promise<T>((ok, fail) => { this.jobs.set(id, { ok: ok as never, fail }); this.worker.postMessage({ ...job, id }); });
  }
  private url(p: string) { return new URL(`${this.opts.base ?? '/data/'}${p}`, location.href).href; }

  async start() {
    const parts = await manifests(this.opts.city);
    const [o, land, decks] = await Promise.all([
      this.run<OverviewData>({ type: 'overview', url: this.url('overview.bin'), terrain: this.url('terrain.bin'), roads: this.url('roads.bin'), decks: this.url('decks.bin'), rail: this.url('rail.bin'), tileSize: this.index.tileSize, tiles: this.index.tiles.map((t) => [t[0], t[1]]), cuts: [...parts.flatMap((m) => m.replaces ?? []), ...shapes.gone] }),
      loadContainer(this.url('terrain.bin')).then((s) => new Terrain(s)),
      loadContainer(this.url('decks.bin')).then((s) => new Decks(s)),
    ]);
    if (this.disposed) return;
    this.terrain = land; this.decks = decks; solids.add(decks.piers());
    const heights = new THREE.DataTexture(land.texels(THREE.DataUtils.toHalfFloat), land.w, land.h, THREE.RGBAFormat, THREE.HalfFloatType);
    heights.minFilter = heights.magFilter = THREE.LinearFilter; heights.needsUpdate = true;
    U.uTerrain.value = heights; U.uTerrainBox.value.set(land.x0, land.y1, land.step, 0);
    const flat = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => {
      const o = new THREE.Mesh(g, m);
      o.renderOrder = order; o.receiveShadow = true; o.frustumCulled = false;
      this.scene.add(o);
      return o;
    };
    // Fine cells where people sail: across one huge triangle, shadows land metres away from the boats that cast them
    const sea = new THREE.PlaneGeometry(2, 2, 64, 64).rotateX(-Math.PI / 2), at = sea.getAttribute('position');
    const spread = (v: number) => { const k = Math.round(v * 32), a = Math.abs(k); return Math.sign(k) * (a <= 28 ? a * 1000 : [45000, 75000, 120000, 200000][a - 29]); };
    for (let i = 0; i < at.count; i++) at.setXYZ(i, spread(at.getX(i)), 0, spread(at.getZ(i)));
    sea.setAttribute('aKind', new THREE.Float32BufferAttribute(new Float32Array(at.count).fill(14), 1));
    flat(sea, this.mat.ground, -20);
    loadWater(this.url('shore.webp'));
    const split = (m: Mesh, parts: Chunk[], material: THREE.Material, order: number, reach = Infinity, map = Infinity) => {
      const whole = geometry(m), out: THREE.Mesh[] = [];
      for (const c of parts) {
        const g = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(whole.attributes)) g.setAttribute(k, a);
        g.setIndex(new THREE.BufferAttribute(c.index, 1));
        // Heights are stretched when drawn, by up to about five times
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...c.centre), c.radius + land.max * 5);
        const o = flat(g, material, order);
        o.frustumCulled = true;
        if (reach < Infinity) this.pieces.push({ o, x: c.centre[0], z: c.centre[2], reach: reach + c.radius, map });
        out.push(o);
      }
      return out;
    };
    split(o.surface, o.surfaceChunks, surfaceMaterial(), -17.5, 8000);
    split(o.ground, o.groundChunks, this.mat.ground, -17, 8000);
    // The dark edge of far roads is thinner than a pixel from the ground, so road trips leave it out: 4 calls and 100,000 triangles
    this.roadMeshes.push(...split(o.roads, o.roadChunks, this.mat.roadCase, -11, -Infinity, 70000), ...split(o.roads, o.roadChunks, this.mat.roadFill, -10, 5000));
    // Flyovers are solid, so they hide what passes beneath. Their road surface is painted on straight after
    const body = split(o.deck, o.deckChunks, concreteMaterial(), -9, 2500, 14000), under = lifted(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }));
    for (const m of body) { m.castShadow = true; m.customDepthMaterial = under; }
    this.flyovers = body;
    this.roadMeshes.push(...body, ...split(o.deckTop, o.deckTopChunks, this.mat.deckTop, -8, 2500, 14000));
    o.solids.forEach((s, i) => {
      if (!s) { this.far.push(null); return; }
      const m = this.solidMesh(geometry(s), i);
      m.userData = { tile: i, sizes: s.sizes, ends: s.ends };
      m.scale.y = 0.001;
      this.scene.add(m);
      this.far.push(m);
    });
    this.streets = new StreetLayer({ load: (url, x, y) => this.run<StreetTile>({ type: 'streets', url, lanes: new URL(`${this.opts.city ?? '/city/'}traffic/lanes_${url.split('/').pop()}`, location.href).href, x, y }), url: (p) => this.url(p), shape: geometry, size: this.index.tileSize, ready: (o) => this.ready(o) }, this.lite ? 4 : 8);
    this.streets.show(this.layers.roads);
    this.scene.add(this.streets.root);
    this.scene.add((this.estates = new Estates(this.lite)).root);
    this.scene.add((this.halos = new Halos(this.renderer)).points);
    this.scene.add((this.weather = new Weather(this.sun)).drops);
    this.buildRail(o);
    this.marks = buildLandmarks(this.index.landmarks, (x, y) => land.at(x, y));
    this.scene.add(this.marks.root);
    // A landmark is drawn as far out as the buildings around it, or less when it is small. The giants show from anywhere
    for (const g of this.marks.root.children) {
      const size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).length(), reach = size > 300 ? 25000 : Math.min(8000, size * 70);
      g.traverse((o) => { if (o instanceof THREE.Mesh) this.pieces.push({ o, x: g.position.x, z: g.position.z, reach }); });
    }
    // Ships and boats can come a little later, and the map works without them
    void Waters.meta(this.url('')).then((m) => {
      if (this.disposed) return;
      this.fleet = new Fleet(m, (x, y) => this.landAt(x, -y), afloat);
      this.fleet.root.visible = this.layers.traffic;
      this.scene.add(this.fleet.root);
    }, () => {});
    this.borders.add(this.outline(this.index.areas, '#5a6d78', 1.1, 'borders', 0.75));
    this.labels = new Labels(this.labelRoot, this.index, (x, y) => land.at(x, y), (k, i) => this.on.label(k, i));
    this.city = new Parts({ index: this.index, scene: this.scene, lite: this.lite, reach: () => this.reach, ground: (x, y) => this.landAt(x, -y), riding: () => this.travel.active && !this.travel.aloft, roads: this.host!, rider: () => (this.travel.active && !this.travel.aloft ? this.travel.pose : null), focus: () => { const t = this.controls.target; const p = this.travel.pose, up = this.above, a = Math.min(500, up * 0.8); return this.travel.active ? { x: p.x + Math.sin(p.heading) * a, y: p.y + Math.cos(p.heading) * a, distance: up } : { x: t.x, y: -t.z, distance: this.controls.getDistance() }; }, night: () => this.sky.night, ready: (o) => this.ready(o), speaker: () => this.travel.speaker, covered: () => this.travel.active && this.travel.covered, redraw: () => { this.renderer.shadowMap.needsUpdate = true; } }, parts, this.opts.city);
    // The parts reflect the sky, and a reflection that turns up later would compile all of their shaders again
    mirrorSky(this.renderer, this.dome, this.sky.ground, true);
    const unpack = this.pack();
    await this.ready(this.scene);
    await unpack();
    if (this.disposed) return;
    this.born = U.uTime.value;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Resolves once an object can be drawn without a pause. Show it after that, and nothing blinks while its shaders compile. */
  private async ready(o: THREE.Object3D) {
    const fresh: [THREE.Material, string][] = [];
    o.traverse((c) => {
      if (!(c instanceof THREE.Mesh)) return;
      const kind = `${c instanceof THREE.BatchedMesh ? 3 : c instanceof THREE.InstancedMesh ? (c.instanceColor ? 2 : 1) : 0}${c.receiveShadow}`;
      for (const m of [c.material].flat() as THREE.Material[]) if (!this.compiled.get(m)?.has(kind)) fresh.push([m, kind]);
    });
    if (!fresh.length || this.disposed) return;
    await Promise.race([this.renderer.compileAsync(o, this.camera, this.scene), new Promise((ok) => setTimeout(ok, 8000))]);
    // Upload pictures one at a time too, with room for a frame in between
    for (const [m] of fresh) for (const v of Object.values(m)) {
      if (!(v instanceof THREE.Texture) || !v.image || v.isRenderTargetTexture || this.sent.has(v)) continue;
      this.sent.add(v);
      await new Promise((ok) => setTimeout(ok, 8));
      if (this.disposed) return;
      this.renderer.initTexture(v);
    }
    for (const [m, kind] of fresh) this.compiled.set(m, (this.compiled.get(m) ?? new Set()).add(kind));
  }

  /** Holds the island back, then hands it to the graphics card in small helpings, so the title screen keeps moving meanwhile. */
  private pack() {
    if (this.opts.still) return () => {};
    const list: THREE.Object3D[] = [];
    this.scene.traverseVisible((o) => { if (o instanceof THREE.Mesh && o !== this.dome) list.push(o); });
    // By layer, because `visible` belongs to the switches in the panel
    for (const o of list) o.layers.disable(0);
    return async () => {
      for (let i = 0; i < list.length && !this.disposed; i += 20) {
        for (const o of list.slice(i, i + 20)) o.layers.enable(0);
        await new Promise((ok) => setTimeout(ok, 16));
      }
    };
  }

  private solidMesh(g: THREE.BufferGeometry, tile: number) {
    const m = new THREE.Mesh(g, this.mat.building), [tx, ty] = this.index.tiles[tile], s = this.index.tileSize;
    m.customDepthMaterial = this.depth.building;
    m.position.set((tx + 0.5) * s, 0, -(ty + 0.5) * s);
    m.castShadow = m.receiveShadow = true;
    g.computeBoundingSphere();
    return m;
  }

  private outline(areas: Area[], colour: string, minPx: number, key: string, opacity: number) {
    const g = geometry(ribbons(areas.map((a) => ({ xy: a.outline, cls: 0, half: 3, closed: true })), FOLLOW));
    const m = new THREE.Mesh(g, lineMaterial(vecs([colour]), { minPx, key, opacity, depthTest: false }));
    m.renderOrder = 8; m.frustumCulled = false;
    return m;
  }

  private buildRail(o: OverviewData) {
    const line = new THREE.Mesh(geometry(o.rail), lineMaterial(vecs(LINE_COLOURS), { minPx: 1.35, key: 'rail' }));
    line.renderOrder = 6; line.frustumCulled = false;
    this.rail.add(line);
    this.railLine = line;
    const pos: number[] = [], posts: THREE.Vector3[] = [];
    const paths: NonNullable<Engine['trains']>['paths'] = [];
    for (const { xy: raw, cls, up } of o.railLines) {
      if (!up || cls === 9) continue;
      const xy = dense(raw, FOLLOW);
      const p: THREE.Vector3[] = [], d = [0];
      for (let i = 0; i < xy.length; i += 2) p.push(new THREE.Vector3(xy[i], 9.2, -xy[i + 1]));
      let next = 15;
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1], b = p[i], l = a.distanceTo(b);
        if (!l) { d.push(d[i - 1]); continue; }
        const n = new THREE.Vector3(-(b.z - a.z) / l, 0, (b.x - a.x) / l).multiplyScalar(cls >= 7 ? 2.6 : 4.4);
        const [al, ar, bl, br] = [a.clone().sub(n), a.clone().add(n), b.clone().sub(n), b.clone().add(n)];
        const low = (q: THREE.Vector3) => q.clone().setY(q.y - 1.9);
        for (const [q, r, s, t] of [[al, ar, br, bl], [low(al), al, bl, low(bl)], [ar, low(ar), low(br), br]]) for (const w of [q, r, s, q, s, t]) pos.push(w.x, w.y, w.z);
        while (next < d[i - 1] + l) { posts.push(a.clone().lerp(b, (next - d[i - 1]) / l)); next += 38; }
        d.push(d[i - 1] + l);
      }
      const len = d[d.length - 1];
      if (len > 1800) for (let k = 0; k < Math.ceil(len / 4200); k++) paths.push({ d, p, len, off: k * 2 * 4200 + (cls * 977) % 1500 });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const concrete = raised(new THREE.MeshLambertMaterial({ color: '#d9d6cf', side: THREE.DoubleSide })), depth = raised(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }));
    const deck = new THREE.Mesh(g, concrete);
    deck.castShadow = deck.receiveShadow = true;
    deck.frustumCulled = false;
    deck.customDepthMaterial = depth;
    const pillars = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 0.8, 7.4, 6).translate(0, 3.7, 0), concrete, posts.length);
    const m4 = new THREE.Matrix4();
    posts.forEach((p, i) => pillars.setMatrixAt(i, m4.makeTranslation(p.x, 0, p.z)));
    pillars.castShadow = true;
    pillars.customDepthMaterial = depth;
    const cars = new THREE.InstancedMesh(new THREE.BoxGeometry(2.8, 3.4, 21).translate(0, 2, 0), new THREE.MeshLambertMaterial({ color: '#f6f6f3', emissive: '#ffe9b8', emissiveIntensity: 0.05 }), paths.length * 4);
    cars.frustumCulled = pillars.frustumCulled = false;
    this.trains = { mesh: cars, paths };
    this.viaducts = [deck, pillars];
    this.rail.add(deck, pillars, cars);
  }

  private moveTrains(t: number) {
    if (!this.trains || !this.rail.visible) return;
    const { mesh, paths } = this.trains, m = new THREE.Matrix4(), at = new THREE.Vector3(), to = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const sample = ({ d, p }: { d: number[]; p: THREE.Vector3[] }, s: number, out: THREE.Vector3) => {
      let lo = 1, hi = d.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (d[mid] < s) lo = mid + 1; else hi = mid; }
      out.lerpVectors(p[lo - 1], p[lo], THREE.MathUtils.clamp((s - d[lo - 1]) / (d[lo] - d[lo - 1] || 1), 0, 1));
      out.y += this.landAt(out.x, out.z);
      return out;
    };
    paths.forEach((path, i) => {
      const run = path.len - 100, raw = (t * 19 + path.off) % (run * 2), head = 50 + (raw < run ? raw : run * 2 - raw);
      for (let c = 0; c < 4; c++) {
        const s = head + (c - 1.5) * 22.5;
        sample(path, s - 8, at); sample(path, s + 8, to);
        m.lookAt(to, at, up).setPosition((at.x + to.x) / 2, (at.y + to.y) / 2, (at.z + to.z) / 2);
        mesh.setMatrixAt(i * 4 + c, m);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ travel
  /** Heights of the roofs, made while somebody flies. Everything goes in once, a little in each frame, the nearest square first. */
  private roofs?: Roofs; private wants = new Map<string, [number, number]>(); private roofed = new WeakSet<object>();
  private roofAt(x: number, y: number, reach: number) {
    const s = this.index.tileSize, r = this.roofs ??= new Roofs(s), tx = Math.floor(x / s), ty = Math.floor(y / s);
    if (!r.has(tx, ty)) { if (r.count) this.wants.set(`${tx}_${ty}`, [tx, ty]); else { this.survey(tx, ty); r.work(); } }
    return r.top(x, y, reach) * this.lift;
  }
  private survey(tx: number, ty: number) {
    const s = this.index.tileSize, r = this.roofs!, far = this.far[this.index.tiles.findIndex((t) => t[0] === tx && t[1] === ty)];
    r.mark(tx, ty);
    if (far) r.add(far.geometry, new THREE.Matrix4().makeTranslation((tx + 0.5) * s, 0, -(ty + 0.5) * s));
    this.crown((tx + 0.5) * s, (ty + 0.5) * s, s);
  }
  /** Landmarks near a place. Their models arrive after the city. */
  private crown(x: number, y: number, reach: number) {
    for (const g of this.marks?.root.children ?? []) if (Math.abs(g.position.x - x) < reach && Math.abs(g.position.z + y) < reach) g.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || this.roofed.has(o)) return;
      this.roofed.add(o); o.updateWorldMatrix(true, false); this.roofs!.add(o.geometry, o.matrixWorld.clone());
    });
  }
  private checked = 0;
  /** Sees to the squares around the craft, then to what has been built in them since. */
  private scout() {
    const r = this.roofs;
    if (!r) return;
    const { x, y } = this.travel.pose, s = this.index.tileSize, tx = Math.floor(x / s), ty = Math.floor(y / s);
    if (r.waiting) { r.work(1.5); return; }
    for (let a = tx - 1; a <= tx + 1; a++) for (let b = ty - 1; b <= ty + 1; b++) if (!r.has(a, b)) this.wants.set(`${a}_${b}`, [a, b]);
    let best: string | undefined, near = Infinity;
    for (const [k, [a, b]] of this.wants) { const d = Math.hypot(a - tx, b - ty); if (d > 4) this.wants.delete(k); else if (d < near) { near = d; best = k; } }
    if (best) { const [a, b] = this.wants.get(best)!; this.wants.delete(best); this.survey(a, b); return; }
    if (this.frame < this.checked) return;
    this.checked = this.frame + 20;
    this.crown(x, y, s);
    // The overview leaves small buildings out, and what parts of the city build themselves
    for (const [i, t] of this.tiles) if (!this.roofed.has(t.data) && Math.hypot((this.index.tiles[i][0] + 0.5) * s - x, (this.index.tiles[i][1] + 0.5) * s - y) < s * 1.3) { this.roofed.add(t.data); r.add(t.solids.geometry, new THREE.Matrix4().makeTranslation(t.solids.position.x, 0, t.solids.position.z)); return; }
    for (const o of this.flyovers) if (!this.roofed.has(o) && Math.hypot(o.geometry.boundingSphere!.center.x - x, o.geometry.boundingSphere!.center.z + y) < o.geometry.boundingSphere!.radius + 1000) { this.roofed.add(o); r.add(o.geometry, new THREE.Matrix4()); }
    for (const { g, m } of this.city?.shells(x, y, 1100, this.roofed) ?? []) r.add(g, m);
  }
  /** Metres above the ground while flying high enough to see the city from above, otherwise 0. */
  private get above() { const t = this.travel; return t.aloft ? Math.max(0, t.altitude - this.landAt(t.pose.x, -t.pose.y)) : 0; }
  /** Starts a way of travelling near a place, or near the middle of the view. */
  async startTravel(mode: TravelMode, near?: Pose) {
    if (!this.terrain) return;
    const v = this.view, fresh = !this.travel.active;
    // From high above, the middle of the view does not mean one street
    const ok = await this.travel.enter(mode, near ?? (fresh && v.dist < 14000 ? { x: v.x, y: v.y, heading: -v.azimuth } : null));
    if (!ok || !fresh) return;
    this.flight = null; this.controls.enabled = false; this.clearSelection(); this.focusArea(null);
    this.settle = 1; U.uTraffic.value = 0; this.risen = false;
    if (!this.busStops) this.scene.add((this.busStops = new BusStops(this.host)).root);
    this.busStops.root.visible = true;
    if (this.labels) this.labels.reach = 0.12;
  }
  /** Back to the map, looking down at where the trip ended. */
  stopTravel() {
    if (!this.travel.active) return;
    const { x, y, heading } = this.travel.pose, up = this.above;
    this.travel.exit();
    if (this.busStops) this.busStops.root.visible = false;
    this.camera.fov = 32; this.controls.enabled = true;
    this.controls.target.y = this.landAt(x, -y);
    this.place({ x, y, dist: 200 + up, polar: 1.25, azimuth: -heading });
    this.settle = 1; U.uTraffic.value = this.layers.traffic ? 1 : 0;
    if (this.labels) this.labels.reach = 1;
    this.flyTo({ x, y, dist: 900, polar: 0.95 });
  }

  /** Lets a guest into the city, or sees it off. There is one at a time, and none in Explore and Map. */
  invite(make: ((host: Host) => Guest) | null) {
    if (this.guest) { this.scene.remove(this.guest.root); this.guest.dispose?.(); }
    this.guest = make?.(this.host) ?? null;
    if (this.guest) this.scene.add(this.guest.root);
  }

  // ------------------------------------------------------------ tiles
  loadTile(i: number): Promise<Tile> {
    const have = this.tiles.get(i);
    if (have) { have.used = this.frame; return Promise.resolve(have); }
    let p = this.loading.get(i);
    if (!p) {
      p = this.run<TileData>({ type: 'tile', url: this.url(`tiles/${i}`), x: (this.index.tiles[i][0] + 0.5) * this.index.tileSize, y: (this.index.tiles[i][1] + 0.5) * this.index.tileSize }).then((d) => this.addTile(i, d)).finally(() => this.loading.delete(i));
      p.catch(() => this.failed.add(i));
      this.loading.set(i, p);
    }
    return p;
  }

  private addTile(i: number, d: TileData): Tile {
    const group = new THREE.Group(), solids = this.solidMesh(geometry(d.solids), i);
    solids.userData = { tile: i, start: d.solids.start, detail: true };
    solids.scale.y = this.drawnLift || this.lift;
    group.add(solids);
    const lay = (m: Mesh, mat: THREE.Material, order: number, y = 0) => {
      if (!m.index.length) return null;
      const o = new THREE.Mesh(geometry(m), mat);
      o.position.copy(solids.position).setY(y);
      o.renderOrder = order;
      o.receiveShadow = true;
      group.add(o);
      return o;
    };
    lay(d.ground, this.mat.ground, -16);
    const c = lay(d.roads, this.mat.roadCase, -14), f = lay(d.roads, this.mat.roadFill, -13);
    for (const r of [c, f]) if (r) { r.userData.road = true; r.visible = this.layers.roads; }
    const nums = lay(d.numbers, this.numbers, 2);
    if (nums) { nums.geometry.computeVertexNormals(); nums.scale.y = solids.scale.y; nums.userData.number = true; nums.visible = this.layers.hdb; }
    const fit = fittingMeshes(d.fittings);
    fit.position.copy(solids.position).setY(0);
    group.add(fit);
    let trees: THREE.Mesh | undefined;
    const n = Math.min(d.trees.length / 2, this.lite ? 1800 : 9000);
    if (n) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', this.treeGeo.getAttribute('position'));
      g.setAttribute('normal', this.treeGeo.getAttribute('normal'));
      g.setAttribute('aPos', new THREE.InstancedBufferAttribute(d.trees, 2));
      g.instanceCount = n;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), this.index.tileSize * 0.9);
      trees = new THREE.Mesh(g, this.mat.tree);
      trees.customDepthMaterial = this.depth.tree;
      trees.position.copy(solids.position);
      trees.castShadow = true; trees.receiveShadow = true; trees.visible = this.layers.green;
      group.add(trees);
    }
    this.scene.add(group);
    const tile = { group, solids, trees, data: d, used: this.frame, dim: spills(d.spill) };
    this.tiles.set(i, tile);
    this.estates?.add(i, d.estate);
    this.showFar();
    this.renderer.shadowMap.needsUpdate = true;
    return tile;
  }

  private dropTile(i: number) {
    const t = this.tiles.get(i);
    if (!t) return;
    this.scene.remove(t.group);
    t.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.tiles.delete(i); t.dim();
    this.estates?.drop(i);
    this.showFar();
    this.renderer.shadowMap.needsUpdate = true;
  }

  private get afloat() { return this.travel.active && this.travel.mode?.id === 'boat'; }

  /**
   * Simplified buildings stand in for tiles that are not loaded. From high up, those under two pixels are left out, and on a slow
   * device those under four. On a trip, what is too far off to see is left out; over open water that is twice as far.
   */
  private showFar() {
    const s = this.index.tileSize, c = this.camera.position, trip = this.travel.active, far = this.afloat ? 2 : 1, up = this.above, limit = trip && !up ? 8000 * far * this.reach : up ? 26000 * this.reach : Infinity, pixels = trip && !up ? 0 : (up && up < 600 ? 1.5 : 2) / this.reach, wide = up ? 1.5 + Math.min(3, up / 120) : 1;
    this.far.forEach((m, i) => {
      const t = this.index.tiles[i];
      if (!m) return;
      const away = Math.hypot((t[0] + 0.5) * s - c.x, -(t[1] + 0.5) * s - c.z);
      m.visible = !this.tiles.has(i) && away < limit;
      const count = pixels ? upTo(m.userData as { sizes: Float32Array; ends: Uint32Array }, Math.hypot(away, c.y) * pixels * U.uPx.value) : Infinity;
      // Without its building, a shadow must not stay behind
      if (m.visible && Math.abs(count - m.geometry.drawRange.count) > 3000) this.renderer.shadowMap.needsUpdate = true;
      m.geometry.setDrawRange(0, count);
    });
    // By layer, because `visible` belongs to the switches in the panel
    for (const p of this.pieces) p.o.layers.set((trip ? Math.hypot(p.x - c.x, p.z - c.z) > p.reach * far * wide * this.reach : Math.hypot(p.x - c.x, p.z - c.z, c.y) > (p.map ?? Infinity) * this.reach) ? 31 : 0);
  }

  /**
   * In the rain the shadow map says what is dry. It is drawn about once a second, so a moving car would leave dry patches
   * behind it. Under clouds nobody misses the shadow of a car, which has a dark spot below it anyway.
   */
  private hush() {
    const on = this.weather?.overhead ?? false;
    if (!on) { if (this.hushed.length) { for (const o of this.hushed) o.castShadow = true; this.hushed = []; this.renderer.shadowMap.needsUpdate = true; } return; }
    const from = this.hushed.length, take = (o: THREE.Object3D) => { if (o.castShadow) { o.castShadow = false; this.hushed.push(o); } };
    this.scene.traverse((o) => { if ((o as THREE.InstancedMesh).instanceMatrix?.usage === THREE.DynamicDrawUsage) take(o); });
    this.travel.rig.traverse(take);
    if (this.hushed.length > from) this.renderer.shadowMap.needsUpdate = true;
  }

  private stream() {
    this.hush();
    this.halos?.gather(this.camera.position, U.uStreet.value > 0.5 && this.layers.roads, this.above);
    if (this.estates?.update(this.camera)) this.renderer.shadowMap.needsUpdate = true;
    this.showFar();
    const s = this.index.tileSize, dist = this.controls.getDistance(), wanted: number[] = [];
    if (dist < 8500) {
      // Aim a little ahead of the target, where a tilted camera is looking
      const f = new THREE.Vector3().subVectors(this.controls.target, this.camera.position).setY(0).normalize().multiplyScalar(dist * 0.18).add(this.controls.target);
      // On a road, buildings and trees hide what is further off. From a boat the shore stays in view
      const up = this.above, p = this.travel.pose;
      // From the air, the part in front counts for more than what lies behind
      if (up) { const a = Math.min(1600, up * 2.2); f.set(p.x + Math.sin(p.heading) * a, 0, -p.y - Math.cos(p.heading) * a); }
      const reach = up ? THREE.MathUtils.clamp(700 + up * 6, 900, 3800) : this.travel.active && !this.afloat ? 900 : THREE.MathUtils.clamp(dist * 0.95, 1500, 4200);
      const near = this.index.tiles.map((t, i) => ({ i, d: Math.hypot((t[0] + 0.5) * s - f.x, -(t[1] + 0.5) * s - f.z) })).filter((t) => t.d < reach + s * 0.6).sort((a, b) => a.d - b.d).slice(0, this.maxTiles);
      wanted.push(...near.map((t) => t.i));
    }
    for (const i of wanted) {
      if (this.tiles.has(i)) this.tiles.get(i)!.used = this.frame;
      else if (this.loading.size < 3 && !this.failed.has(i)) this.loadTile(i).catch(() => {});
    }
    // Keep a few spare tiles so small moves do not reload, but free the rest
    const spare = [...this.tiles].filter(([i]) => !wanted.includes(i) && i !== this.highlight?.userData.tile).sort((a, b) => b[1].used - a[1].used);
    for (const [i] of spare.slice(dist < 14000 ? 6 : 0)) this.dropTile(i);
    const trip = this.travel.active, t = trip ? this.camera.position : this.controls.target;
    const streets = this.streets?.stream(t.x, -t.z, (trip ? this.above < 380 : dist < 1400) && this.mode !== 'data' ? 800 : 0, this.camera.position) ?? 0;
    for (const [i, { group }] of this.tiles) for (const o of group.children) if (o.userData.fittings) showFittings(o, this.camera, this.lite ? 0.6 : 1); else if (o.userData.road) o.visible = this.layers.roads && !this.streets?.has(this.index.tiles[i][0], this.index.tiles[i][1]);
    return streets + wanted.filter((i) => !this.tiles.has(i) && !this.failed.has(i)).length;
  }

  // ------------------------------------------------------------ picking
  private bindPicking() {
    let down: [number, number, number] | null = null;
    this.canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY, performance.now()]; });
    this.canvas.addEventListener('pointerup', (e) => {
      if (down && !this.travel.active && e.button === 0 && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6 && performance.now() - down[2] < 600) void this.pickAt(e.clientX, e.clientY);
      down = null;
    });
    this.canvas.addEventListener('dblclick', (e) => {
      if (this.travel.active) return;
      const p = this.groundAt(e.clientX, e.clientY);
      if (p) this.flyTo({ x: p.x, y: -p.z, dist: Math.max(300, this.controls.getDistance() * 0.45) });
    });
  }
  private ray(cx: number, cy: number) {
    const r = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2), this.camera);
    return ray;
  }
  /** Drawn height of the ground at a scene position. */
  private landAt(x: number, z: number) { return this.terrain ? this.terrain.at(x, -z) * U.uLift.value : 0; }
  private groundAt(cx: number, cy: number) { return this.groundHit(this.ray(cx, cy).ray); }
  /** First point where a ray meets the ground, found by stepping between the highest hilltop and the sea. */
  private groundHit(ray: THREE.Ray) {
    const { origin: o, direction: d } = ray, p = new THREE.Vector3();
    if (d.y >= -1e-4) return null;
    const top = (this.terrain?.max ?? 0) * U.uLift.value, end = -o.y / d.y, under = (t: number) => { ray.at(t, p); return p.y <= this.landAt(p.x, p.z); };
    let a = Math.max(0, (top - o.y) / d.y);
    const n = Math.min(600, Math.ceil((end - a) / 25)), step = (end - a) / (n || 1);
    for (let i = 0; i < n; i++) {
      let b = a + step;
      if (!under(b)) { a = b; continue; }
      for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (under(m)) b = m; else a = m; }
      return ray.at(b, new THREE.Vector3());
    }
    return ray.at(end, new THREE.Vector3());
  }

  async pickAt(cx: number, cy: number) {
    const token = ++this.pickToken, ray = this.ray(cx, cy);
    if (this.marks?.root.visible) {
      const hit = ray.intersectObject(this.marks.root, true)[0];
      const block = this.firstSolid(ray);
      if (hit && (!block || hit.distance < block.distance)) {
        let o: THREE.Object3D | null = hit.object;
        while (o && !o.userData.landmark) o = o.parent;
        const i = this.index.landmarks.findIndex((l) => l.id === o?.userData.landmark);
        if (i >= 0) { this.on.label('landmark', i); return; }
      }
    }
    let hit = this.firstSolid(ray);
    if (!hit) { this.clearSelection(); this.on.building(null); return; }
    const tile = hit.object.userData.tile as number;
    if (!hit.object.userData.detail) {
      await this.loadTile(tile).catch(() => {});
      if (token !== this.pickToken) return;
      hit = this.firstSolid(ray);
      if (!hit?.object.userData.detail) return;
    }
    const start = hit.object.userData.start as Uint32Array, at = hit.faceIndex! * 3;
    let lo = 0, hi = start.length - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (start[mid] <= at) lo = mid; else hi = mid - 1; }
    const t = hit.object.userData.tile as number, data = this.tiles.get(t);
    if (data) await this.selectBuilding(t, data.data.ids[lo]);
  }
  private firstSolid(ray: THREE.Raycaster) {
    const list = [...this.tiles.values()].map((t) => t.solids as THREE.Object3D).concat(this.far.filter((m): m is THREE.Mesh => !!m?.visible));
    const land = this.groundHit(ray.ray), limit = land ? land.distanceTo(ray.ray.origin) + 5 : Infinity;
    for (const h of ray.intersectObjects(list, false)) {
      if (h.distance > limit) return undefined; // behind a hill
      const info = (h.object as THREE.Mesh).geometry.getAttribute('aInfo');
      if (U.uShow.value[info.getX(h.face!.a)] > 0.5) return h;
    }
    return undefined;
  }

  clearSelection() {
    if (this.highlight) { this.highlight.parent?.remove(this.highlight); (this.highlight.material as THREE.Material).dispose(); this.highlight = null; }
  }

  /** Null when the map has no such building, for example because a model made by hand stands there. Undefined when something else was picked meanwhile. */
  async selectBuilding(tile: number, id: number, fly = false): Promise<Picked | null | undefined> {
    const token = ++this.pickToken, t = await this.loadTile(tile);
    if (token !== this.pickToken) return undefined;
    const { solids, ids, meta } = t.data, idx: number[] = [], box = new THREE.Box3(), p = new THREE.Vector3();
    let first = -1;
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] !== id) continue;
      if (first < 0) first = solids.index[solids.start[i]];
      for (let k = solids.start[i]; k < solids.start[i + 1]; k++) {
        const v = solids.index[k];
        idx.push(v);
        box.expandByPoint(p.fromArray(solids.position, v * 3));
      }
    }
    if (first < 0) return null;
    this.clearSelection();
    const src = t.solids.geometry, g = new THREE.BufferGeometry();
    g.setAttribute('position', src.getAttribute('position')); g.setAttribute('normal', src.getAttribute('normal')); g.setIndex(idx);
    g.boundingSphere = src.boundingSphere;
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ff5a3c', transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    m.renderOrder = 5; m.userData.tile = tile;
    t.solids.add(m);
    this.highlight = m;
    const c = box.getCenter(new THREE.Vector3()).add(t.solids.position), i4 = first * 4, a = solids.aInfo;
    const picked: Picked = { tile, id, meta: meta[id], cat: a[i4], year: a[i4 + 1] ? a[i4 + 1] + 1900 : 0, levels: a[i4 + 2], src: a[i4 + 3], height: solids.aWall[first * 4 + 1], ground: solids.aWall[first * 4 + 3], x: c.x, y: -c.z };
    for (let i = 0; i < ids.length; i++) if (ids[i] === id) picked.height = Math.max(picked.height, solids.aWall[solids.index[solids.start[i]] * 4 + 1]);
    if (fly) this.flyTo({ x: picked.x, y: picked.y, dist: THREE.MathUtils.clamp(picked.height * 7, 420, 1500), polar: 1.0 });
    this.on.building(picked);
    return picked;
  }

  focusArea(a: Area | null) {
    if (this.focusRing) { this.scene.remove(this.focusRing); this.focusRing.geometry.dispose(); this.focusRing = null; }
    if (a) { this.focusRing = this.outline([a], '#ff5a3c', 1.8, 'focus', 0.95); this.scene.add(this.focusRing); }
  }

  // ------------------------------------------------------------ camera
  private place(v: View) {
    const polar = v.polar ?? this.controls.getPolarAngle(), az = v.azimuth ?? this.controls.getAzimuthalAngle();
    this.controls.target.set(v.x, this.controls.target.y, -v.y);
    this.camera.position.setFromSphericalCoords(v.dist, polar, az).add(this.controls.target);
    this.controls.update();
  }
  get view(): Required<View> {
    const t = this.controls.target;
    return { x: t.x, y: -t.z, dist: this.controls.getDistance(), polar: this.controls.getPolarAngle(), azimuth: this.controls.getAzimuthalAngle() };
  }
  /** Portrait screens need more distance to fit the same width. */
  private fit(dist: number) { return dist * Math.max(1, 1.25 / this.camera.aspect); }
  flyTo(v: View, instant = false) {
    const c = this.view, polar = v.polar ?? Math.min(c.polar, 0.98), dist = THREE.MathUtils.clamp(v.dist, 130, 62000);
    let az = v.azimuth ?? c.azimuth;
    while (az - c.azimuth > Math.PI) az -= Math.PI * 2;
    while (az - c.azimuth < -Math.PI) az += Math.PI * 2;
    if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.flight = null; this.snap = true; this.place({ ...v, dist, polar, azimuth: az }); return; }
    const gap = Math.hypot(v.x - c.x, v.y - c.y), hop = Math.max(0, gap * 0.9 - Math.max(c.dist, dist));
    this.flight = { t: 0, dur: THREE.MathUtils.clamp(1.1 + gap / 14000 + Math.abs(Math.log(dist / c.dist)) * 0.28, 1.1, 3.4), from: [c.x, c.y, Math.log(c.dist), c.polar, c.azimuth], to: [v.x, v.y, Math.log(dist), polar, az], hop };
  }
  /** Stops drawing while something else covers the whole map. */
  rest(on: boolean) { if (this.opts.still || this.disposed) return; this.last = performance.now(); this.renderer.setAnimationLoop(on ? null : this.loop); }
  /** Plays the opening again: the city grows out of the ground. */
  rise() { if (this.born >= 0) { this.born = U.uTime.value; this.snap = true; } }
  reset() { this.clearSelection(); this.focusArea(null); this.flyTo({ ...HOME, dist: this.fit(HOME.dist) }); }
  north() { this.flyTo({ ...this.view, azimuth: 0 }); }
  zoom(f: number) { this.flyTo({ ...this.view, dist: this.view.dist * f }); }
  tilt() { const v = this.view; this.flyTo({ ...v, polar: v.polar < 0.4 ? 0.98 : 0.06 }); }

  // ------------------------------------------------------------ look
  setMode(mode: Mode) { this.mode = mode; this.dataTo = mode === 'data' ? 1 : 0; this.settle = 1; }
  setTime(t: Time) { this.skyTo = SKIES[t]; this.settle = 1; }
  /** Any hour of the day, 0 to 24. */
  setHour(h: number) { this.skyTo = skyAt(h); this.settle = 1; }
  /** How hard it rains at street level, from 0 to 1. Clouds, rain and wet ground take their time unless it is `instant`. */
  setRain(want: number, instant = false) { if (this.weather) { this.weather.want = want; if (instant) this.weather.update(0, U.uStreet.value, this.own, true); } }
  get rain() { return this.weather?.want ?? 0; }
  /** The current view as a picture. */
  photo() { this.renderer.render(this.scene, this.camera); return new Promise<Blob | null>((ok) => this.canvas.toBlob(ok, 'image/jpeg', 0.93)); }
  setData(kind: DataKind) {
    U.uDataKind.value = DATA_KINDS.indexOf(kind);
    if (kind === 'year' || kind === 'levels') U.uRamp.value = vecs(RAMPS[kind].stops);
  }
  setLayer(l: Layer, on: boolean) {
    this.layers[l] = on;
    const L = this.layers, show = U.uShow.value, area = U.uAreaShow.value;
    for (let c = 0; c < show.length; c++) show[c] = (HDB_CATS.includes(c) ? L.hdb : c === 9 ? L.buildings && L.schools : c === 7 ? L.buildings && L.malls : L.buildings) ? 1 : 0;
    for (const k of [2, 3, 4, 7, 11, 12]) area[k] = L.green ? 1 : 0;
    for (const k of [5, 8]) area[k] = L.water ? 1 : 0;
    U.uTraffic.value = L.traffic && (!this.travel.active || this.travel.aloft) ? 1 : 0;
    for (const m of this.roadMeshes) m.visible = L.roads;
    this.streets?.show(L.roads);
    for (const t of this.tiles.values()) {
      if (t.trees) t.trees.visible = L.green;
      for (const o of t.group.children) { if (o.userData.road) o.visible = L.roads; if (o.userData.number) o.visible = L.hdb; }
    }
    this.rail.visible = L.mrt;
    this.borders.visible = L.areas;
    if (this.marks) this.marks.root.visible = L.landmarks;
    if (this.fleet) this.fleet.root.visible = L.traffic;
    this.labels?.show('area', L.labels); this.labels?.show('mrt', L.labels && L.mrt); this.labels?.show('landmark', L.labels && L.landmarks);
    this.renderer.shadowMap.needsUpdate = true;
  }

  private look(dt: number) {
    const k = 1 - Math.exp(-dt * 4.2), s = this.sky, to = this.skyTo;
    if (this.settle > 0) {
      this.settle = Math.max(0, this.settle - dt * 0.5);
      const mode = this.travel.active && this.mode === 'mini' ? 'real' : this.mode, P = PALETTES[mode]; // the miniature is for looking down on
      U.uCat.value.forEach((c, i) => c.lerp(P.cat[i], k));
      U.uAreaCol.value.forEach((c, i) => c.lerp(P.area[i], k));
      U.uRoadCol.value.forEach((c, i) => c.lerp(P.road[i], k));
      U.uData.value += (this.dataTo - U.uData.value) * k;
      U.uGlass.value += ((mode === 'real' ? 1 : 0) - U.uGlass.value) * k;
      this.lift += ((this.travel.active ? 1 : LIFT[this.mode]) - this.lift) * k; // true proportions at street level
      s.sun.lerp(to.sun, k); s.top.lerp(to.top, k); s.horizon.lerp(to.horizon, k); s.ground.lerp(to.ground, k); s.zenith.lerp(to.zenith, k); s.haze.lerp(to.haze, k); s.glow.lerp(to.glow, k); s.dir.lerp(to.dir, k).normalize();
      s.sunPower += (to.sunPower - s.sunPower) * k; s.ambient += (to.ambient - s.ambient) * k; s.night += (to.night - s.night) * k; s.exposure += (to.exposure - s.exposure) * k;
      this.sun.color.copy(s.sun); this.sun.intensity = s.sunPower;
      this.hemi.color.copy(s.top).lerp(new THREE.Color('#ffffff'), 0.45 * (1 - s.night)); this.shade.copy(this.hemi.color); this.hemi.groundColor.copy(s.ground); this.hemi.intensity = s.ambient;
      this.renderer.toneMappingExposure = s.exposure;
      this.scene.background = s.horizon;
      U.uNight.value = s.night; U.uSunDir.value.copy(s.dir);
      lightLandmarks(s.night);
      this.renderer.shadowMap.needsUpdate = true;
    }
    const age = this.born < 0 ? 0 : U.uTime.value - this.born;
    // From high above, the miniature stretches the skyline so towers still read at island scale
    const far = this.mode === 'mini' ? 1 + 2.4 * THREE.MathUtils.smoothstep(this.controls.getDistance(), 9000, 42000) : 1;
    const lift = this.lift * far, shift = Math.abs(lift - this.drawnLift) > 0.01 * lift;
    if (this.born >= 0 && (age < 4.5 || this.settle > 0 || shift)) {
      this.drawnLift = lift;
      const rise = (t: number) => Math.max(0.001, lift * ease(THREE.MathUtils.clamp(t / 1.6, 0, 1)));
      U.uLift.value = rise(age); // the land comes up first, then the buildings on it
      for (const m of this.far) {
        if (!m) continue;
        const wait = Math.hypot(m.position.x - 2000, m.position.z - 7000) / 20000;
        m.scale.y = rise(age - wait);
      }
      for (const t of this.tiles.values()) for (const o of t.group.children) if (o === t.solids || o.userData.number) o.scale.y = lift;
      for (const g of this.marks?.root.children ?? []) {
        const k = ease(THREE.MathUtils.clamp(age - 0.4, 0, 1)) || 0.001;
        if (['flyer', 'merlion', 'helix'].includes(g.userData.landmark)) g.scale.setScalar(k * (1 + lift) / 2); else g.scale.set(1, k * lift, 1);
        g.position.y = g.userData.land * U.uLift.value;
      }
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private storm(dt: number) {
    const w = this.weather, t = this.travel;
    if (!w) return;
    // No rain inside your own car, bus or cable car
    const { x, y } = t.pose, c = this.camera.position, cabin = ['car', 'bus', 'cablecar', 'helicopter'].includes(t.mode?.id ?? '');
    if (!cabin) this.own.w = 0; else if (t.view === 'first') this.own.set(c.x, c.y + 1.6, c.z, 2.2); else this.own.set(x, t.flight ? t.altitude + 1.4 : this.landAt(x, y) + 2.2, -y, 1.7);
    w.update(dt, t.active ? U.uStreet.value : 0, this.own);
    if (Math.abs(U.uCloud.value - this.gloom) > 0.24 || (U.uCloud.value !== this.gloom && U.uCloud.value % 1 === 0)) { this.gloom = U.uCloud.value; this.mirrored = false; }
  }

  private shadows() {
    const trip = this.travel.active, dist = this.controls.getDistance(), up = this.above, R = trip ? THREE.MathUtils.clamp(up * 2.4, 210, 1900) : THREE.MathUtils.clamp(dist * 0.62, 170, 26000), cam = this.sun.shadow.camera;
    const size = this.sun.shadow.mapSize.x, texel = (2 * R) / size, step = Math.max(texel * 24, R * 0.08);
    const t = this.controls.target.clone();
    // On the street, spend the map on what lies ahead
    if (trip) { const a = this.travel.pose.heading; t.x += Math.sin(a) * R * 0.55; t.z -= Math.cos(a) * R * 0.55; }
    // Move in coarse steps so the map is only redrawn when the view has really changed
    const q = (v: number) => Math.round(v / step) * step, r = 2 ** (Math.ceil(Math.log2(R) * 4) / 4);
    const y = Math.round(t.y / (r * 0.1)) * r * 0.1, storm = this.weather?.overhead ?? false, key = `${q(t.x)},${y},${q(t.z)},${r},${storm}`;
    if (key !== this.shadowKey) {
      this.shadowKey = key;
      cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.near = 1; cam.far = r * 4 + 2000; cam.updateProjectionMatrix();
      this.sun.shadow.normalBias = ((2 * r) / size) * 1.1; this.sun.shadow.bias = -0.0004;
      this.sun.target.position.set(q(t.x), y, q(t.z));
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.sun.position.copy(this.sun.target.position).addScaledVector(storm ? ABOVE : this.sky.dir, r * 2 + 600);
  }

  /** Kept, because asking the page for it in every frame makes the browser lay the page out there and then. */
  private size = [0, 0];
  private resize = () => {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.size = [w, h];
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.born < 0) this.place({ ...HOME, dist: Math.min(62000, this.fit(HOME.dist)) });
  };

  /**
   * Keeps the picture smooth on a slow device: first with fewer pixels, and if that does not help, by drawing less far.
   * Resolution comes back when there is room. Distance does not, because changing it rebuilds what stands around.
   */
  private adapt(dt: number) {
    if (this.born < 0 || document.hidden) { this.halted = false; return; }
    // One long pause says nothing about the device, but one after the other does
    const pause = dt > 0.3, again = this.halted; this.halted = pause;
    if (pause && !again) return;
    const w = Math.max(0.05, Math.min(0.5, dt)); // the slower the frames, the more each one counts
    this.slow += (Math.min(dt, 1) - this.slow) * w;
    if ((this.since += dt) < 1) return;
    this.since = 0;
    const max = Math.min(devicePixelRatio, this.lite || this.travel.active ? 1.5 : 2), low = Math.min(max, this.lite ? 0.75 : 1), late = this.slow > 0.021;
    // Landing in a new place is slow for a second or two while it loads. Only a device that stays behind needs fewer pixels
    this.lag = late ? this.lag + 1 : 0;
    let next = Math.min(max, this.ratio);
    this.calm = late ? 0 : this.calm + 1;
    // Far too slow for three seconds, so more than loading: no time to try things out one by one
    this.crawling = this.slow > 0.07 ? this.crawling + 1 : 0;
    if (this.crawling > 2 && (this.reach > 0.5 || this.ratio > low + 0.02)) { this.reach = 0.5; next = low; this.tried = null; this.pixels = true; }
    else if (this.tried) {
      // Fewer pixels that bring nothing only blur the picture
      if (this.slow > this.tried.slow * 0.93) { next = Math.min(max, this.tried.ratio); this.pixels = false; }
      this.tried = null;
    } else if (this.lag > 2 && this.pixels && this.ratio > low + 0.02) { next = Math.max(low, this.ratio * 0.8); this.tried = { ratio: this.ratio, slow: this.slow }; }
    else if (this.lag > 2 && this.reach > 0.5 && ++this.behind > 3) { this.reach = Math.max(0.5, this.reach - 0.25); this.behind = 0; this.pixels = true; }
    else if (this.slow < 0.0175 && this.calm > 8) next = Math.min(max, this.ratio * 1.1);
    if (Math.abs(next - this.ratio) > 0.02) { this.calm = 0; this.ratio = next; this.renderer.setPixelRatio(next); this.resize(); }
  }

  private keepAbove(dt: number) {
    const t = this.controls.target, cx = THREE.MathUtils.clamp(t.x, -27000, 29000), cz = THREE.MathUtils.clamp(t.z, -17000, 17000);
    const dist = this.controls.getDistance(), cam = this.camera.position;
    // Ride over the hills: orbit a point on the ground, and never let the camera sink into a slope
    const clear = this.landAt(cam.x, cam.z) + Math.max(12, dist * 0.04) - (cam.y - t.y), want = Math.max(this.landAt(cx, cz), clear);
    const cy = this.snap ? want : t.y + (want - t.y) * (1 - Math.exp(-dt * 7));
    if (this.born >= 0) this.snap = false;
    cam.x += cx - t.x; cam.y += cy - t.y; cam.z += cz - t.z; t.set(cx, cy, cz);
  }

  /** A mistake in one frame must not stop all frames after it, which is what three.js does when this throws. */
  private loop = () => { try { this.tick(); } catch (e) { if (this.wrong++ < 5) console.error('A frame failed', e); } };
  private wrong = 0;

  private risen = false;
  tick(fixed?: number) {
    const at0 = performance.now(), real = (at0 - this.last) / 1000, dt = fixed ?? THREE.MathUtils.clamp(real, 0, 0.05);
    this.last = at0;
    this.frame++;
    if (!fixed) this.adapt(real);
    U.uTime.value += dt;
    const trip = this.travel.active;
    if (trip) {
      const was = this.travel.aloft;
      this.travel.update(dt);
      const up = this.travel.aloft;
      if (this.travel.flight) this.scout();
      if (up !== was || this.risen !== up) {
        this.risen = up;
        U.uTraffic.value = this.layers.traffic && up ? 1 : 0;
        if (this.labels) this.labels.reach = up ? 0.45 : 0.12;
        if (this.busStops) this.busStops.root.visible = !up;
      }
      if (!up) this.busStops?.update(this.travel.pose.x, this.travel.pose.y, dt, this.travel.calling);
    }
    else if (this.flight) {
      const f = this.flight;
      // A slow device gets there in the same time, with fewer pictures on the way
      f.t = Math.min(1, f.t + (fixed ?? THREE.MathUtils.clamp(real, 0, 0.5)) / f.dur);
      const e = ease(f.t), at = (i: number) => f.from[i] + (f.to[i] - f.from[i]) * e;
      this.place({ x: at(0), y: at(1), dist: Math.exp(at(2)) + f.hop * Math.sin(Math.PI * e), polar: at(3), azimuth: at(4) });
      if (f.t >= 1) this.flight = null;
    } else this.controls.update();
    if (!trip) this.keepAbove(dt);
    this.guest?.tick(dt);
    const dist = this.controls.getDistance();
    const fly = this.travel.flight;
    this.camera.near = trip ? (this.travel.view === 'first' ? 0.12 * (fly?.near ?? 1) : fly ? 1.2 : 0.4) : Math.max(4, dist * 0.04); this.camera.far = trip ? (fly ? 48000 : 30000) : dist * 6 + 45000; this.camera.updateProjectionMatrix();
    const fog = this.scene.fog as THREE.Fog;
    fog.near = dist * 1.5 + 2500; fog.far = dist * 4 + 34000;
    const h = this.renderer.domElement.height / this.renderer.getPixelRatio();
    U.uPx.value = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / h;

    U.uStreet.value = (this.mode === 'real' || trip ? 1 : 1 - THREE.MathUtils.smoothstep(dist, 500, 1500)) * (1 - U.uData.value);
    // Lines read as an overlay from afar, and tuck behind buildings up close
    // The coloured line is a map sign. At street level only the viaducts are there to see
    if (this.railLine) {
      const m = this.railLine.material as THREE.Material;
      m.depthTest = dist < 9000;
      // Up close the real track takes over, and a line over a tunnel would look painted on the ground
      m.opacity = this.city?.takes('viaducts') ? THREE.MathUtils.smoothstep(dist, 900, 1100) : 1;
      this.railLine.visible = !this.travel.active && m.opacity > 0;
    }
    this.look(dt);
    this.storm(dt);
    if (this.settle > 0) this.mirrored = false; else if (!this.mirrored && U.uStreet.value > 0.01) this.mirrored = mirrorSky(this.renderer, this.dome, this.sky.ground);
    // Hard tropical light and deep shade on the street, softer light on the map
    const street = U.uStreet.value * (1 - this.sky.night) ** 2;
    // After dark, streets are lit from all sides by lamps and windows, so the shade there is grey rather than navy
    const lit = U.uStreet.value * this.sky.night;
    // Up on the realistic map the night stays blue
    const near = lit * (trip ? 1 : 1 - THREE.MathUtils.smoothstep(dist, 500, 1500));
    // The sky of the street, and the same air between here and there
    const a = this.air, s = this.sky, on = U.uStreet.value;
    a.zenith.copy(s.zenith); a.haze.copy(s.haze); a.glow.copy(s.glow); a.sun.copy(s.sun).lerp(NOON, 0.8 * street * THREE.MathUtils.smoothstep(s.dir.y, 0.35, 0.68));
    // Under rain clouds: one grey from edge to edge, lit by the city after dark
    const cloud = U.uCloud.value * on, storm = this.weather?.overhead ?? false;
    if (cloud > 0) {
      this.tint.copy(GREY).lerp(GREY_NIGHT, s.night).multiplyScalar(1 - 0.18 * U.uRain.value); a.haze.lerp(this.tint, cloud); a.zenith.lerp(this.tint.multiplyScalar(0.8), cloud);
    }
    U.uSky.value.copy(s.horizon).lerp(a.haze, on); U.uZenith.value.copy(s.top).lerp(a.zenith, on);
    fog.color.copy(s.horizon).lerp(shown(this.tint.copy(a.haze), this.renderer.toneMappingExposure), on);
    // Humid air: a building a kilometre away has already paled a little
    AIR.x = trip ? 1 / (13000 + Math.min(11000, this.above * 40) - 4000 * s.night) + cloud / 9000 + U.uRain.value / (600 + this.above * 7) : 0;
    this.sun.intensity = this.sky.sunPower * (1 + 0.87 * street) * (1 - 0.45 * near); this.hemi.intensity = this.sky.ambient * (1 - 0.27 * street + 0.5 * lit - 0.85 * near);
    this.hemi.color.copy(this.shade).lerp(LAMPS, 0.6 * lit + 0.32 * near).lerp(SHADE, 0.9 * street);
    this.hemi.groundColor.copy(this.sky.ground).lerp(LAMPS, 0.8 * near); this.sun.color.copy(a.sun).lerp(MOON, 0.9 * near);
    if (cloud > 0) {
      const faint = THREE.MathUtils.smoothstep(cloud, 0.97, 1);
      this.sun.intensity = storm ? (0.5 - 0.4 * s.night) * faint : this.sun.intensity * sunLeft(cloud);
      this.sun.color.lerp(SHADE, storm ? 1 : 0); this.hemi.color.lerp(SHADE, 0.8 * cloud * (1 - s.night));
      this.hemi.intensity *= 1 + 0.35 * cloud * (1 + 0.6 * s.night) + 2.2 * U.uFlash.value;
    }
    this.renderer.toneMappingExposure = this.sky.exposure * (1 + 0.1 * street);
    this.dome.position.copy(this.camera.position); this.dome.visible = U.uStreet.value > 0.01;
    this.halos?.tick(this.renderer.getPixelRatio()); sparkRatio(this.renderer.getPixelRatio());
    this.shadows(); this.moveTrains(U.uTime.value); this.marks?.tick();
    this.fleet?.update(dt, this.camera.position, this.travel.mode?.id === 'boat' ? { ...this.travel.pose, hull: aboard() } : null);
    if (this.highlight) (this.highlight.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.17 * Math.sin(U.uTime.value * 3.2);
    const now = performance.now();
    let pending = -1;
    if (this.born >= 0 && now > this.nextStream) { this.nextStream = now + 220; pending = this.stream(); }
    if (this.city) {
      this.city.update(this.camera, dt, now);
      const own = this.city.takes('viaducts');
      for (const o of this.viaducts) o.visible = !own;
      if (this.trains) this.trains.mesh.visible = !this.city.takes('trains');
    }
    this.way.update(dt, trip ? 0 : dist, U.uPx.value, trip ? this.travel.trip() : null);
    if (this.guest?.stage) this.play(this.guest.stage); else this.draw(now, fixed !== undefined);
    this.guest?.drawn?.();
    this.labels?.update(this.camera, this.size[0], this.size[1], now, U.uLift.value);
    if (pending >= 0 && now > this.nextStatus) {
      this.nextStatus = now + 400;
      if (!trip) this.on.status({ ready: true, loaded: this.tiles.size, pending, distance: dist, bearing: this.controls.getAzimuthalAngle(), x: this.controls.target.x, y: -this.controls.target.z });
    }
  }

  /** Draws a guest's own scene in place of the city, through the same gate. */
  private play(s: Stage) {
    if (s.fresh) { this.renderer.shadowMap.needsUpdate = true; this.owed = true; s.fresh = false; }
    this.gate.render(s.scene, s.camera);
    // Something was not ready yet, and its shadow is missing
    if (this.gate.shadows || this.gate.waiting) s.fresh = true;
  }
  private draw(now: number, still: boolean) {
    const map = this.renderer.shadowMap;
    if (still) { this.renderer.render(this.scene, this.camera); this.weather?.keep(this.renderer, this.camera); return; }
    // Everything that arrives asks for new shadows, often many frames in a row. A few times a second is enough for all of them
    if (map.needsUpdate || this.owed) { map.needsUpdate = now >= this.nextShadow; this.owed = !map.needsUpdate; }
    if (map.needsUpdate) this.nextShadow = now + (this.reach < 1 ? 600 : this.travel.active ? 250 : 60);
    this.gate.render(this.scene, this.camera);
    if (this.gate.shadows) this.owed = true;
    this.weather?.keep(this.renderer, this.camera);
  }

  dispose() {
    this.disposed = true; this.weather?.dispose();
    this.renderer.setAnimationLoop(null);
    removeEventListener('resize', this.resize);
    this.city?.dispose(); this.travel.dispose(); this.worker.terminate(); this.controls.dispose(); this.labels?.dispose();
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    U.uTerrain.value?.dispose();
    this.renderer.dispose();
  }
}

function glyphAtlas() {
  const c = document.createElement('canvas'), s = 64;
  c.width = s * GLYPHS.length; c.height = 104;
  const x = c.getContext('2d')!;
  x.font = '700 100px "Helvetica Neue", Arial, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#3c4a55';
  [...GLYPHS].forEach((g, i) => x.fillText(g, (i + 0.5) * s, 56, s - 4));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
