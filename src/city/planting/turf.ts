import * as THREE from 'three';
import { loadContainer } from '../../data/container';
import { AREA, AREA_ORDER, type Sections } from '../../data/schema';
import { TILE } from '../blocks';
import type { City } from '../types';
import type { Part } from './parts';
import { CELL, random } from '../trees/leaves';
import { tint } from '../trees/materials';
import { Builder } from '../trees/species';

/** Side of the square around the rider that is looked at, in metres, and points per metre. */
const SIDE = 44, FINE = 5, N = SIDE * FINE;
/** Metres round a building without tufts. One place for a tuft per square of this side in metres, how far off they show, and how many there can be. */
const APRON = 2.6, GRID = 0.36, REACH = 19, MOST = 2600;
/** The rider moves this far before the grass is chosen again. */
const STEP = 4;
const GREEN: ReadonlySet<number> = new Set([AREA.PARK, AREA.GRASS, AREA.GOLF, AREA.ESTATE]), WILD: ReadonlySet<number> = new Set([AREA.FOREST, AREA.WETLAND]);

interface Shape { x0: number; y0: number; x1: number; y1: number; rings: Float32Array[]; grown: boolean; /** Undergrowth instead of a lawn. */ wild?: boolean; /** Later ones lie on top. */ rank: number }
type Rings = ArrayLike<number>;

/** Polygons with holes from the packed rings of a tile, in scene metres. */
function shapes(xy: ArrayLike<number>, counts: Rings, rings: Rings, unit: number, ox: number, oy: number, rank: (i: number) => number, grown: (i: number) => boolean | null): Shape[] {
  const out: Shape[] = [];
  let c = 0, r = 0;
  for (let i = 0; i < rings.length; i++) {
    const s: Shape = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, rings: [], grown: false, rank: 0 }, g = grown(i);
    if (g === null) { for (let k = 0; k < rings[i]; k++) c += counts[r++] * 2; continue; }
    for (let k = 0; k < rings[i]; k++) {
      const n = counts[r++], ring = new Float32Array(n * 2);
      for (let j = 0; j < n; j++) {
        const x = (ring[j * 2] = xy[c++] * unit + ox), y = (ring[j * 2 + 1] = xy[c++] * unit + oy);
        s.x0 = Math.min(s.x0, x); s.x1 = Math.max(s.x1, x); s.y0 = Math.min(s.y0, y); s.y1 = Math.max(s.y1, y);
      }
      s.rings.push(ring);
    }
    s.grown = g; s.rank = rank(i); out.push(s);
  }
  return out;
}

const ORDER = new Map(AREA_ORDER.map((k, i) => [k as number, i])), ROAD = 30, WALL = 40, TOP = 50;
const areas = (s: Sections, unit: number, ox: number, oy: number) => {
  const out = shapes(s.a_xy, s.a_n, s.a_rings, unit, ox, oy, (i) => ORDER.get(s.a_kind[i])!, (i) => GREEN.has(s.a_kind[i]) || WILD.has(s.a_kind[i]));
  out.forEach((a, i) => { a.wild = WILD.has(s.a_kind[i]); });
  return out;
};
/** What covers the ground of a tile. The larger areas and buildings of all tiles are in the overview, `tile` is the number of this one there. */
export function cover(street: Sections | null, base: Sections | null, far: Sections | null, tile: number, ox: number, oy: number): Shape[] {
  const out: Shape[] = [], over = (rank: number) => () => rank, bare = () => false;
  if (base) out.push(...areas(base, 0.1, ox, oy), ...shapes(base.b_xy, base.b_n, base.b_rings, 0.1, ox, oy, over(WALL), bare));
  if (far && tile >= 0) out.push(...shapes(far.b_xy, far.b_n, far.b_rings, 1, 0, 0, over(WALL), (i) => (far.b_tile[i] === tile ? false : null)));
  if (street) out.push(...shapes(street.p_xy, street.p_n, street.p_rings, 1 / 40, ox, oy, (i) => (street.p_kind[i] === 2 ? ROAD - 2 : ROAD - 1), (i) => street.p_kind[i] === 2), ...shapes(street.a_xy, street.a_n, street.a_rings, 1 / 40, ox, oy, over(ROAD), bare));
  return out;
}

/** What the part `everyday` paves under its things, width across the heading and depth in metres, by kind: benches, tables, covers, planters, drain pits, shelters and barbecue pits. */
const SLABS: Record<number, [number, number]> = { 0: [1.9, 0.8], 1: [1.9, 1.9], 2: [2.4, 2.4], 8: [1.25, 0.72], 10: [1.76, 0.76], 16: [0.8, 0.7], 18: [4.8, 4.8], 19: [3.3, 2.5] }, DRAIN = 9, CHANNEL = 0.4;
/** The corners of those slabs and of the drains beside paths. */
export function slabs(s: Sections, ox: number, oy: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < s.p_kind.length; i++) {
    const kind = s.p_kind[i], x = s.p_xy[i * 2] / 40 + ox, y = s.p_xy[i * 2 + 1] / 40 + oy, size = SLABS[kind];
    let a: [number, number], b: [number, number]; // half of each side
    if (kind === DRAIN) { const dx = s.p_a[i] / 40, dy = s.p_b[i] / 40, l = Math.hypot(dx, dy) || 1; a = [dx, dy]; b = [(-dy / l) * CHANNEL, (dx / l) * CHANNEL]; }
    else if (size) { const h = (s.p_dir[i] / 256) * Math.PI * 2, c = Math.cos(h), f = Math.sin(h); a = [(c * size[0]) / 2, (-f * size[0]) / 2]; b = [(f * size[1]) / 2, (c * size[1]) / 2]; }
    else continue;
    out.push([x - a[0] - b[0], y - a[1] - b[1], x + a[0] - b[0], y + a[1] - b[1], x + a[0] + b[0], y + a[1] + b[1], x - a[0] + b[0], y - a[1] + b[1]]);
  }
  return out;
}

/** The steps, ramps and paths of the part `doorsteps`, seen from above. */
export function doorways(s: Sections, ox: number, oy: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < s.p_kind.length; i++) {
    const x = s.p_xy[i * 2] / 40 + ox, y = s.p_xy[i * 2 + 1] / 40 + oy, h = (s.p_turn[i] / 65536) * Math.PI * 2, c = Math.cos(h), f = Math.sin(h), ramp = s.p_ramp[i] / 20, way = Math.sign(ramp);
    const box = (r0: number, r1: number, f1: number) => out.push([[r0, 0], [r1, 0], [r1, f1], [r0, f1]].flatMap(([r, d]) => [x + c * r + f * d, y - f * r + c * d]));
    box(-0.9, 0.9, (s.p_steps[i] ? (s.p_kind[i] === 2 ? 0.3 : 1.4) + (s.p_steps[i] - 1) * 0.3 : 0) + s.p_path[i] / 20);
    if (ramp) box(way * 0.9, ramp + way * 1.9, 1.45);
  }
  return out;
}

/** A few blades of grass a metre high, which are drawn about ten centimetres high. */
function tuft() {
  const b = new Builder(), r = random(77), c = new THREE.Color(1.02, 0.94, 0.72);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI + r() * 0.4; b.card(new THREE.Vector3(0, 0.46, 0), new THREE.Vector3(Math.cos(a), 0.12, Math.sin(a)).normalize(), new THREE.Vector3(0, 1, 0), 1, 0, CELL.GRASS, c); }
  return b.done();
}
const hash = (x: number, y: number, k: number) => { const v = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };

/** Blades that stand up from the lawns around the rider, thicker where the mower does not reach: along kerbs, paths and walls. One draw call. */
export function turf(city: City, material: THREE.Material, part: Part) {
  const most = city.lite ? MOST / 2 : MOST, mesh = new THREE.InstancedMesh(tuft(), material, most), tiles = new Map<string, Shape[] | null>();
  mesh.setColorAt(0, new THREE.Color()); mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.receiveShadow = true;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = N;
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), k = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  let at = { x: Infinity, y: Infinity }, fresh = false;
  let wide: Promise<Sections | null> | undefined, land: Shape[] = [];

  const load = (tx: number, ty: number) => {
    const key = `${tx}_${ty}`, i = city.index.tiles.findIndex((t) => t[0] === tx && t[1] === ty), none = () => null;
    tiles.set(key, null);
    void Promise.all([loadContainer(city.roads.url(`streets/${key}.bin`)).catch(none), i < 0 ? null : loadContainer(city.roads.url(`tiles/${i}.bin`)).catch(none), part('pcn', key), part('play', key), part('linkways', key), part('carparks', key, `a${key}`), part('interchanges', key), part('everyday', key), part('doorsteps', key), (wide ??= loadContainer(city.roads.url('overview.bin')).then((s) => { land = areas(s, 1, 0, 0); return s; }).catch(none))])
      .then(([street, base, pcn, play, links, lots, buses, everyday, doors, far]) => {
        const ox = (tx + 0.5) * TILE, oy = (ty + 0.5) * TILE, all = cover(street, base, far, i, ox, oy);
        const bare = (ring: number[]) => { const r = Float32Array.from(ring), xs = ring.filter((_, j) => j % 2 === 0), ys = ring.filter((_, j) => j % 2); all.push({ x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), rings: [r], grown: false, rank: TOP }); };
        // Park connectors, as pcn.py stores them: half a length each way, and the width to both sides
        if (pcn) for (let j = 0; j < pcn.p_kind.length; j++) {
          const x = pcn.p_xy[j * 2] / 40 + ox, y = pcn.p_xy[j * 2 + 1] / 40 + oy, dx = pcn.p_dx[j] / 40, dy = pcn.p_dy[j] / 40, l = Math.hypot(dx, dy) || 1, sx = -dy / l, sy = dx / l, a = Math.max(pcn.p_la[j], pcn.p_lb[j]) / 50, b = -Math.max(pcn.p_ra[j], pcn.p_rb[j]) / 50;
          bare([x - dx + sx * a, y - dy + sy * a, x + dx + sx * a, y + dy + sy * a, x + dx + sx * b, y + dy + sy * b, x - dx + sx * b, y - dy + sy * b]);
        }
        if (lots) all.push(...shapes(lots.s_xy, lots.s_n, lots.s_rings, 1 / 20, ox, oy, () => ROAD, () => false));
        // The paving of bus interchanges is stored as triangles
        if (buses) for (let j = 0; j < buses.p_kind.length; j++) if (buses.p_kind[j]) { const x = buses.p_xy[j * 2] / 40 + ox, y = buses.p_xy[j * 2 + 1] / 40 + oy; bare(['a', 'b', 'c'].flatMap((k) => [x + buses[`p_${k}x`][j] / 100, y + buses[`p_${k}y`][j] / 100])); }
        if (everyday) for (const ring of slabs(everyday, ox, oy)) bare(ring);
        if (doors) for (const ring of doorways(doors, ox, oy)) bare(ring);
        // Covered walkways have tiles between their posts
        if (links) for (let j = 0; j < links.p_kind.length; j++) {
          const x = links.p_xy[j * 2] / 40 + ox, y = links.p_xy[j * 2 + 1] / 40 + oy, dx = links.p_dx[j] / 40, dy = links.p_dy[j] / 40, l = Math.hypot(dx, dy) || 1, sx = (-dy / l) * 1.4, sy = (dx / l) * 1.4;
          bare([x - dx + sx, y - dy + sy, x + dx + sx, y + dy + sy, x + dx - sx, y + dy - sy, x - dx - sx, y - dy - sy]);
        }
        // Playgrounds have a rubber or sand floor
        if (play) for (let j = 0; j < play.p_kind.length; j++) { const x = play.p_xy[j * 2] / 40 + ox, y = play.p_xy[j * 2 + 1] / 40 + oy; bare([x - 5, y - 5, x + 5, y - 5, x + 5, y + 5, x - 5, y + 5]); }
        tiles.set(key, all); fresh = true;
      });
  };

  const sow = (x: number, y: number) => {
    const x0 = x - SIDE / 2, y0 = y - SIDE / 2;
    pen.fillStyle = pen.strokeStyle = '#000'; pen.lineWidth = 2 * APRON * FINE; pen.fillRect(0, 0, N, N);
    const seen = [land, ...tiles.values()].flatMap((all) => (all ?? []).filter((s) => s.x1 >= x0 && s.x0 <= x0 + SIDE && s.y1 >= y0 && s.y0 <= y0 + SIDE));
    for (const s of seen.sort((a, b) => a.rank - b.rank)) {
      pen.fillStyle = s.wild ? '#f00' : s.grown ? '#fff' : '#000';
      pen.beginPath();
      for (const r of s.rings) { for (let j = 0; j < r.length; j += 2) { const u = (r[j] - x0) * FINE, v = (r[j + 1] - y0) * FINE; if (j) pen.lineTo(u, v); else pen.moveTo(u, v); } pen.closePath(); }
      pen.fill('evenodd');
      if (s.rank === WALL) pen.stroke(); // most buildings here have a paved apron
    }
    const px = pen.getImageData(0, 0, N, N).data, value = (u: number, v: number, channel: number) => { const i = Math.floor((u - x0) * FINE), j = Math.floor((v - y0) * FINE); return i >= 0 && j >= 0 && i < N && j < N ? px[(j * N + i) * 4 + channel] : 0; }, grass = (u: number, v: number) => value(u, v, 0) > 200;
    let n = 0;
    const from = (v: number) => Math.floor((v - REACH) / GRID), to = (v: number) => Math.ceil((v + REACH) / GRID);
    for (let j = from(y); j < to(y) && n < most; j++) for (let i = from(x); i < to(x) && n < most; i++) {
      const u = (i + hash(i, j, 1)) * GRID, v = (j + hash(i, j, 2)) * GRID, d = Math.hypot(u - x, v - y);
      if (d > REACH || !grass(u, v)) continue;
      const edge = !grass(u + 0.3, v) || !grass(u - 0.3, v) || !grass(u, v + 0.3) || !grass(u, v - 0.3), r = hash(i, j, 3);
      // Under trees it grows in clumps, taller and darker, with bare litter between them
      const wild = value(u, v, 1) < 128, clump = Math.sin(u * 0.9 + Math.sin(v * 0.7) * 1.6) + Math.sin(v * 1.1 + Math.sin(u * 0.6) * 1.9);
      if (r > (wild ? 0.08 + 0.6 * Math.max(0, clump - 0.1) : edge ? 1 : 0.34)) continue;
      // Shorter towards the end of the reach, so that nothing pops up
      const high = (wild ? 0.14 + 0.3 * hash(i, j, 4) ** 2 + 0.06 * Math.max(0, clump) : edge ? 0.1 + 0.09 * hash(i, j, 4) : 0.045 + 0.045 * hash(i, j, 4)) * Math.min(1, (REACH - d) / 6);
      mesh.setMatrixAt(n, m4.compose(p.set(u, 0, -v), q.setFromAxisAngle(up, r * 40), k.set(0.12 + high * 0.7, high, 0.12 + high * 0.7)));
      tint(hash(i, j, 5), c); if (wild) c.multiplyScalar(0.55 + 0.25 * hash(i, j, 6));
      mesh.setColorAt(n++, c);
    }
    mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true;
  };

  return {
    mesh,
    tick() {
      const who = city.rider;
      if (!who) { mesh.visible = false; at = { x: Infinity, y: Infinity }; return; }
      if (!fresh && Math.hypot(who.x - at.x, who.y - at.y) < STEP) return;
      at = { x: who.x, y: who.y }; fresh = false;
      const near = new Set<string>();
      for (const a of [-1, 1]) for (const b of [-1, 1]) near.add(`${Math.floor((who.x + a * SIDE) / TILE)}_${Math.floor((who.y + b * SIDE) / TILE)}`);
      for (const key of [...tiles.keys()]) if (!near.has(key)) tiles.delete(key);
      for (const key of near) if (!tiles.has(key)) load(...(key.split('_').map(Number) as [number, number]));
      sow(who.x, who.y);
    },
  };
}
