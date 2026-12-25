/// <reference lib="webworker" />
import { loadContainer } from '../data/container';
import type { BuildingMeta, Sections } from '../data/schema';
import { cut } from '../city/cut';
import { Decks } from './decks';
import { buildRoadside } from './roadside';
import { buildStreets } from './streets';
import { FOLLOW, Terrain } from './terrain';
import { chunks, ground, packedLines, polygons, ribbons, type Line, type Mesh } from './geometry';
import { blockNumbers, extrude } from './solids';

export type Job = { id: number } & ({ type: 'overview'; url: string; terrain: string; roads: string; decks: string; tileSize: number; tiles: [number, number][]; cuts: number[] } | { type: 'tile' | 'streets'; url: string; x: number; y: number });

let terrain: Promise<Terrain>, flyovers: Promise<Decks>;
/** Points inside buildings that a city part draws instead, as x, y pairs in scene metres. */
let cuts: number[] = [];
const cutsNear = (x: number, y: number, reach: number) => { const out: number[] = []; for (let i = 0; i < cuts.length; i += 2) if (Math.abs(cuts[i] - x) < reach && Math.abs(cuts[i + 1] - y) < reach) out.push(cuts[i], cuts[i + 1]); return out; };

function buffers(v: unknown, out: Transferable[] = []): Transferable[] {
  if (ArrayBuffer.isView(v)) { if (!out.includes(v.buffer as ArrayBuffer)) out.push(v.buffer as ArrayBuffer); }
  else if (v && typeof v === 'object') for (const x of Object.values(v)) buffers(x, out);
  return out;
}

const roadLines = (s: Sections, scale: number) =>
  packedLines(s, 'l', scale, (i) => ({ cls: s.l_cls[i], half: s.l_w[i] / 20 })).sort((a, b) => b.cls - a.cls);

async function overview(job: Extract<Job, { type: 'overview' }>) {
  cuts = job.cuts;
  terrain = loadContainer(job.terrain).then((t) => new Terrain(t));
  flyovers = loadContainer(job.decks).then((d) => new Decks(d));
  const [s, land, network, decks] = await Promise.all([loadContainer(job.url), terrain, loadContainer(job.roads), flyovers]);
  const at = (x: number, y: number) => land.at(x, y);
  const shore: Line[] = [];
  for (const { i, flat, ends } of polygons(s, 'a', 1)) {
    if (s.a_kind[i] > 1) continue;
    const ring = flat.slice(0, ends[0] * 2);
    ring.push(ring[0], ring[1]);
    shore.push({ xy: ring, cls: 0, half: 1, closed: true });
  }
  const groundMesh = ground(s, 1, land), roads = ribbons([...roadLines(network, 1), ...decks.lines()].sort((a, b) => b.cls - a.cls), FOLLOW), { body, top } = decks.build(at);
  const rail = packedLines(s, 'r', 1, (i) => ({ cls: s.r_line[i], half: 1.6, y: s.r_up[i] ? 9.4 : 0 }));
  const lists: number[][] = job.tiles.map(() => []);
  for (let i = 0; i < s.b_tile.length; i++) lists[s.b_tile[i]].push(i);
  // One walk per tile would be quadratic, so split the packed rings once
  const split = splitByTile(s, job.tiles.length);
  const solids = job.tiles.map(([tx, ty], t) => {
    const ox = (tx + 0.5) * job.tileSize, oy = (ty + 0.5) * job.tileSize;
    return lists[t].length ? extrude(cut(split[t], 1, cutsNear(ox, oy, job.tileSize)), 1, false, [], undefined, ox, oy, (x, y) => land.at(x + ox, y + oy)) : null;
  });
  const surface = land.surface();
  return { ground: groundMesh, groundChunks: chunks(groundMesh, 6000), surfaceChunks: chunks(surface, 6000), shore: ribbons(shore), roads, deck: body, deckChunks: chunks(body, 3000), deckTop: top, deckTopChunks: chunks(top, 3000), surface, rail: ribbons(rail, FOLLOW), railLines: rail.map((r) => ({ xy: r.xy as Float32Array, cls: r.cls, up: !!r.y })), solids };
}

function splitByTile(s: Sections, n: number): Sections[] {
  const xy: number[][] = [], cnt: number[][] = [], rings: number[][] = [], attr: Record<string, number[]>[] = [];
  const keys = ['b_base', 'b_top', 'b_cat', 'b_year', 'b_levels', 'b_src', 'b_style', 'b_ground', 'b_roof', 'b_wall', 'b_roofc'];
  for (let t = 0; t < n; t++) { xy.push([]); cnt.push([]); rings.push([]); attr.push(Object.fromEntries(keys.map((k) => [k, []]))); }
  let c = 0, r = 0;
  for (let i = 0; i < s.b_rings.length; i++) {
    const t = s.b_tile[i];
    rings[t].push(s.b_rings[i]);
    for (let k = 0; k < s.b_rings[i]; k++) {
      const m = s.b_n[r++];
      cnt[t].push(m);
      for (let j = 0; j < m * 2; j++) xy[t].push(s.b_xy[c++]);
    }
    for (const k of keys) attr[t][k].push(s[k][i]);
  }
  return xy.map((p, t) => ({
    b_xy: Int16Array.from(p), b_n: Uint16Array.from(cnt[t]), b_rings: Uint8Array.from(rings[t]),
    ...Object.fromEntries(keys.map((k) => [k, Uint16Array.from(attr[t][k])])),
  }));
}

async function tile({ url, x: ox, y: oy }: Extract<Job, { url: string; x: number }>) {
  const [whole, meta, land] = await Promise.all([loadContainer(`${url}.bin`), fetch(`${url}.json`).then((r) => r.json() as Promise<BuildingMeta[]>), terrain]);
  const s = cut(whole, 0.1, cutsNear(ox, oy, 1500).map((v, i) => v - (i % 2 ? oy : ox)));
  const lay = (x: number, y: number) => land.at(x + ox, y + oy);
  const trees = new Float32Array(s.t_xy.length);
  for (let i = 0; i < trees.length; i += 2) { trees[i] = s.t_xy[i] / 10; trees[i + 1] = -s.t_xy[i + 1] / 10; }
  return {
    solids: extrude(s, 0.1, true, meta, undefined, 0, 0, lay), ids: Uint16Array.from(s.b_id), meta, trees,
    ground: ground(s, 0.1, land, ox, oy), roads: ribbons(roadLines(s, 0.1), FOLLOW), numbers: blockNumbers(s, 0.1, meta, lay),
  };
}

async function streets({ url, x, y }: Extract<Job, { url: string; x: number }>) {
  const [s, r, land, decks] = await Promise.all([loadContainer(url), loadContainer(url.replace('/streets/', '/roadside/')), terrain, flyovers]);
  const side = buildRoadside(r, land, decks, x, y), d = buildStreets(s, land, decks, x, y);
  // Squares of half a kilometre, so what is out of view or too fine to see from there is skipped
  const cut = (m: Mesh) => ({ mesh: m, parts: m.index.length ? chunks(m, 500) : [] });
  return { ground: cut(d.ground), kerbs: cut(d.kerbs), marks: cut(d.marks), deckMarks: cut(d.deckMarks), roadside: { ...side, rails: cut(side.rails) } };
}

export type OverviewData = Awaited<ReturnType<typeof overview>>;
export type StreetTile = Awaited<ReturnType<typeof streets>>;
export type TileData = Awaited<ReturnType<typeof tile>>;

self.onmessage = async (e: MessageEvent<Job>) => {
  const job = e.data;
  try {
    const data = job.type === 'overview' ? await overview(job) : job.type === 'tile' ? await tile(job) : await streets(job);
    (self as unknown as DedicatedWorkerGlobalScope).postMessage({ id: job.id, data }, buffers(data));
  } catch (err) {
    self.postMessage({ id: job.id, error: String(err) });
  }
};
