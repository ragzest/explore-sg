import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sheet } from '../city/sheet';
import { guests, host, type Guest } from '../city/people/guests';
import { compareServices, type BusNetwork, type BusStop } from '../data/bus';
import { busNetwork } from './busroute';
import { Boards, DEEP, distant, FLOOR, fullName, gap, LONG, mast, NARROW, paint, platform, pole, SEAT, seats, shelter, slab } from './shelter';
import type { Context } from './types';

const REACH = 480, MOST = 70, PEOPLE = 6, SIGNS = 8;
/** Shelters nearer than this are drawn in full. */
const FULL = 130;
/** Within this many metres the people part draws those who wait. Farther away they are simple figures. */
const CLOSE = 130;
const SHIRTS = ['#d9574a', '#3f78b5', '#f0efe9', '#2f3d4a', '#e7b13c', '#6c9a5b', '#a56aa0', '#8fb8cf'].map((c) => new THREE.Color(c));

function tint(g: THREE.BufferGeometry, colour: string) {
  const c = new THREE.Color(colour), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}
function person() {
  const legs = tint(new THREE.CylinderGeometry(0.13, 0.11, 0.8, 7).translate(0, 0.4, 0), '#39434d'), head = tint(new THREE.IcosahedronGeometry(0.125, 1).translate(0, 1.55, 0), '#b98864'), hair = tint(new THREE.SphereGeometry(0.135, 8, 4, 0, Math.PI * 2, 0, 1.5).translate(0, 1.57, 0.015), '#221c1a');
  return { shirt: new THREE.CapsuleGeometry(0.19, 0.36, 3, 8).scale(1, 1, 0.72).translate(0, 1.1, 0), rest: mergeGeometries([legs, head, hair]) };
}

const hash = (n: number) => { const s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };

/** Which stops have the older kind of shelter is a guess: a third of those at a block of flats. The name says which those are. */
const old = (stop: BusStop) => /\bblks?\b/i.test(stop.name) && hash(stop.id * 3 + 1) < 0.34;

/** Where a shelter stands, from pipeline/shelters.py: its size (-1 for nothing, 0 for a pole), metres along the road and from its middle, 1 for a narrow one, which pole it has (see `pole`), and the number on its roof. */
export type Place = [size: number, along: number, off: number, narrow?: number, post?: number, roof?: string];
interface Shown { stop: BusStop; m: THREE.Matrix4; size: number; post: number; /** The number on the board on the roof, or nothing if there is no board. */ roof?: string; /** Metres that the shelter stands past the stop. */ along: number; /** From the middle of the shelter to the side of the bus. */ bus: number }

/** Where people wait at a stop, in the shelter's own metres: some on the seats, the others under the roof. */
export function spot(id: number, k: number, size: number) {
  const r = hash(id * 7 + k), r2 = hash(id * 13 + k * 3), end = LONG[size] / 2;
  if (size === 0) return { x: 0.15, z: -0.6 - k * 0.75, turn: Math.PI / 2 + (r - 0.5), sits: false };
  const benches = seats(size), all = benches.length * 3;
  if (k < all && r < 0.45) {
    const n = (k + Math.floor(hash(id) * all)) % all;
    return { x: SEAT - 0.03, z: benches[Math.floor(n / 3)] + ((n % 3) - 1) * 0.62, turn: Math.PI / 2, sits: true };
  }
  const from = -end + (size > 1 ? 1.1 : 0.4), step = (end - 0.4 - from) / PEOPLE;
  return { x: -0.6 + r2 * 0.75, z: from + step * (k + 0.3 + r * 0.4), turn: Math.PI / 2 + (r - 0.5) * 1.6, sits: false };
}

/** Bus stops around the traveller. Their sizes and the people waiting are estimates. */
export class BusStops {
  readonly root = new THREE.Group();
  private net?: BusNetwork;
  private places: Record<string, Place> = {};
  private serve = new Map<number, string[]>();
  /** Shelters in full by size, then the simple ones for far away, the poles, the slabs of busy stops, the old kind of shelter, and the platforms of interchanges. */
  private models: THREE.InstancedMesh[] = []; private shirts: THREE.InstancedMesh; private rest: THREE.InstancedMesh;
  private boards = new Boards(SIGNS);
  private shown: Shown[] = [];
  private last = { x: Infinity, y: 0, lift: 0 };
  private boarding = -1; private t = 0;
  /** Those who wait near by, and whether the people part draws them. */
  private guests: Guest[] = []; private waiting: (Guest | null)[] = []; private real = false;

  constructor(private ctx: Context) {
    const { shirt, rest } = person(), n = MOST * PEOPLE;
    this.rest = new THREE.InstancedMesh(rest, new THREE.MeshLambertMaterial({ vertexColors: true }), n);
    this.shirts = new THREE.InstancedMesh(shirt, new THREE.MeshLambertMaterial(), n);
    for (let i = 0; i < n; i++) this.shirts.setColorAt(i, SHIRTS[Math.floor(hash(i) * SHIRTS.length)]);
    const add = (m: THREE.InstancedMesh) => { m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; this.root.add(m); };
    add(this.rest); add(this.shirts); this.root.add(this.boards.mesh);
    void Promise.all([busNetwork(ctx), fetch(ctx.url('../bus/shelters.json')).then((r) => r.json() as Promise<Record<string, Place>>), sheet()]).then(([net, places, look]) => {
      for (const t of net.trips) for (const s of t.stops) { const l = this.serve.get(s); if (!l) this.serve.set(s, [t.no]); else if (!l.includes(t.no)) l.push(t.no); }
      for (const l of this.serve.values()) l.sort(compareServices);
      const all = paint((look as THREE.MeshLambertMaterial).map);
      this.models = [shelter(1), shelter(2), shelter(3), distant(), mast(), slab(), shelter(2, true), platform(2), platform(3)].map((g) => new THREE.InstancedMesh(g, all, MOST));
      this.models.forEach(add);
      this.places = places;
      this.net = net;
    }).catch(() => {});
  }

  private stand(stop: BusStop): Shown {
    const { x, y, heading, half } = stop.bay, [size, along, off, narrow, post, roof] = this.places[stop.code] ?? [-1, 0, half + 2];
    const px = x - Math.cos(heading) * off + Math.sin(heading) * along, py = y + Math.sin(heading) * off + Math.cos(heading) * along, wide = narrow ? NARROW / DEEP : 1;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(px, this.ctx.ground(px, py) + 0.02, -py), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -heading + Math.PI), new THREE.Vector3(wide, 1, 1));
    return { stop, m, size, post: post ?? 0, roof: size > 0 && !(size === 2 && old(stop)) ? roof ?? '' : undefined, along, bus: (off - half) / wide };
  }

  /** `at` is the code of the stop a bus is waiting at, whose passengers then get on. */
  update(x: number, y: number, dt: number, at?: string) {
    if (!this.net) return;
    const lift = this.ctx.ground(x, y);
    const near = this.shown.findIndex((s) => s.stop.code === at);
    if (near >= 0 && near !== this.boarding) { this.boarding = near; this.t = 0; }
    if (this.boarding >= 0) { this.t += dt; this.crowd(this.boarding); this.list(); this.rest.instanceMatrix.needsUpdate = this.shirts.instanceMatrix.needsUpdate = true; }
    // The land rises when a trip begins, so the stops are placed again if the ground under the last place has moved
    if (host.ready === this.real && Math.hypot(x - this.last.x, y - this.last.y) < 40 && Math.abs(this.ctx.ground(this.last.x, this.last.y) - this.last.lift) < 0.05) return;
    this.last = { x, y, lift }; this.real = host.ready; this.waiting.length = 0;
    const code = this.shown[this.boarding]?.stop.code;
    const around = this.net.stops.map((stop) => ({ stop, d: Math.hypot(stop.x - x, stop.y - y) })).filter((s) => s.d < REACH && (this.places[s.stop.code]?.[0] ?? -1) >= 0).sort((a, b) => a.d - b.d).slice(0, MOST);
    this.shown = around.map(({ stop }) => this.stand(stop));
    this.boarding = this.shown.findIndex((s) => s.stop.code === code);
    for (const m of this.models) m.count = 0;
    const put = (model: number, m: THREE.Matrix4) => { const o = this.models[model]; o.setMatrixAt(o.count++, m); }, turn = new THREE.Matrix4();
    // Farthest first, because the glass of one shelter would hide the next one behind it
    for (let i = this.shown.length - 1; i >= 0; i--) {
      const { stop, m, size, post } = this.shown[i];
      if (size > 0 && around[i].d < FULL) put(size > 1 && fullName(stop.name) ? size + 5 : size === 2 && old(stop) ? 6 : size - 1, m);
      else if (size > 0) put(3, turn.makeScale(1, 1, LONG[size]).premultiply(m));
      const { x, z, tall } = pole(size, post);
      put(size === 3 ? 5 : 4, turn.makeScale(1, tall, 1).setPosition(x, 0, z).premultiply(m));
      this.crowd(i);
    }
    this.list();
    this.rest.count = this.shirts.count = this.shown.length * PEOPLE;
    for (const m of [...this.models, this.rest, this.shirts]) m.instanceMatrix.needsUpdate = true;
    this.boards.show(this.shown, (id) => this.serve.get(id) ?? []);
  }

  private list() {
    this.guests.length = 0;
    for (const g of this.waiting) if (g) this.guests.push(g);
    guests.set('bus stops', this.guests);
  }
  /** People wait under the roof. When a bus opens its front door, they walk to it between the bollards. */
  private crowd(i: number) {
    const { stop, m, size, along, bus } = this.shown[i], real = this.real && Math.hypot(stop.x - this.last.x, stop.y - this.last.y) < CLOSE, here = i === this.boarding, local = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < PEOPLE; k++) {
      const s = spot(stop.id, k, size), r = hash(stop.id * 7 + k);
      let { x, z, turn, sits } = s, tall = hash(stop.id * 19 + k * 5) < 0.62 && k < (size ? PEOPLE : 2) ? 0.94 + r * 0.14 : 0, speed = 0;
      let left = here ? Math.max(0, this.t - 1.2 - k * 0.7) * 1.3 : 0;
      if (left) {
        const door = 0.35 - along, way = size ? [[-0.6, gap(door, size)], [-1.5, gap(door, size)], [-bus - 0.25, door]] : [[-bus - 0.25, door]];
        sits = false; speed = 1.3;
        for (const [nx, nz] of way) {
          const d = Math.hypot(nx - x, nz - z), f = Math.min(1, left / Math.max(d, 1e-3));
          if (d > 0.05) turn = Math.atan2(x - nx, z - nz);
          x += (nx - x) * f; z += (nz - z) * f; left -= d;
          if (left <= 0) break;
        }
        if (left > 0) tall = 0;
      }
      if (real) {
        const p = new THREE.Vector3(x, FLOOR, z).applyMatrix4(m), n = i * PEOPLE + k;
        if (tall) Object.assign((this.waiting[n] ??= { id: hash(stop.id * 17 + k), x: 0, y: 0, up: 0, heading: 0, speed: 0 }), { x: p.x, y: -p.z, up: p.y, heading: stop.bay.heading - Math.PI - turn, speed, pose: sits ? 'sit' : undefined });
        else this.waiting[n] = null;
        tall = 0;
      }
      local.compose(new THREE.Vector3(x, FLOOR - (sits ? 0.3 : 0), z), q.setFromAxisAngle(up, turn), new THREE.Vector3(tall, tall, tall)).premultiply(m);
      this.rest.setMatrixAt(i * PEOPLE + k, local); this.shirts.setMatrixAt(i * PEOPLE + k, local);
    }
  }
}
