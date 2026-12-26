import * as THREE from 'three';
import { U } from '../engine/materials';
import type { BoatKind, Hull, Pose, WatersMeta } from '../data/waters';
import { HULLS, Wake, buildBoat } from './modes/boats';
import { solids, type Mover, type Source } from './solids';
import { buildShip, shipLamps, vesselMaterial, weld, type ShipKind } from './ships';

/** Boats on each lane, and their speed in m/s. */
const SERVICE: Record<string, [count: number, speed: number]> = { river: [5, 3.4], kallang: [5, 3.8], ubin: [4, 5], southern: [4, 9], hantu: [3, 9] };
const DARK = new THREE.Color('#424a55');
const PAINT = ['#27466b', '#23272b', '#7a2f2b', '#2f5e4e', '#3a4a58', '#8c5a2e', '#1f5f86'];
const ALONG = [1, 0.5, 0, -0.5, -1];

/** Space between two hulls, less than 0 when they touch. */
export function between(a: Pose, ha: Hull, b: Pose, hb: Hull) {
  const far = Math.hypot(a.x - b.x, a.y - b.y) - ha.length - hb.length;
  if (far > 5) return far;
  let least = Infinity;
  const la = ha.length - ha.beam, lb = hb.length - hb.beam;
  for (const s of ALONG) for (const t of ALONG)
    least = Math.min(least, Math.hypot(a.x + Math.sin(a.heading) * la * s - b.x - Math.sin(b.heading) * lb * t, a.y + Math.cos(a.heading) * la * s - b.y - Math.cos(b.heading) * lb * t));
  return least - ha.beam - hb.beam;
}

export interface Traveller extends Pose { hull: Hull }
/** Half the width that a hull takes up across the way of another boat. */
const breadth = (o: Pose, q: Traveller) => q.hull.beam * Math.abs(Math.cos(q.heading - o.heading)) + q.hull.length * Math.abs(Math.sin(q.heading - o.heading));
/** Another boat, sailing round and round its lane. */
export interface Other extends Traveller { kind: BoatKind; lane: Lane; s: number; speed: number; cruise: number; /** Metres to the right of its lane, to get round somebody. */ aside: number }

/** A closed line that boats sail along. */
export class Lane {
  readonly length: number;
  /** Stretches where two boats can't pass each other, and the turns at the ends: middle, half length, and start and end along the lane. */
  readonly tight: { x: number; y: number; half: number; from: number; to: number }[] = [];
  private d: Float64Array;
  constructor(readonly id: string, readonly kind: BoatKind, private p: number[]) {
    const n = p.length / 2;
    this.d = new Float64Array(n);
    for (let i = 1; i < n; i++) this.d[i] = this.d[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]) / 10;
    this.length = this.d[n - 1];
    // A lane out and back holds the way out and then the way back, so point i lies across the route from point n - 2 - i.
    const pass = 4 * HULLS[kind].beam + 1.6, across = (i: number) => Math.hypot(p[i * 2] - p[(n - 2 - i) * 2], p[i * 2 + 1] - p[(n - 2 - i) * 2 + 1]) / 10;
    if (across(n >> 2) > 100) return; // a round trip, which never meets itself
    const turn = (n - 1) >> 1, bad = (i: number) => { const k = i % (n - 1); return k === 0 || k === n - 2 || k === turn || k === turn - 1 || across(k) < pass; };
    let first = 0;
    while (first < n && bad(first)) first++;
    for (let i = first; i < first + n - 1; i++) {
      if (!bad(i)) continue;
      const a = i;
      while (i + 1 < first + n - 1 && (bad(i + 1) || bad(i + 2) || bad(i + 3))) i++;
      const s = (k: number) => this.d[k % (n - 1)] + (k >= n - 1 ? this.length : 0), from = s(a) - 3, to = s(i) + 3, [x, y] = this.at((from + to) / 2);
      this.tight.push({ x, y, half: (to - from) / 2, from, to });
    }
  }
  at(s: number): [number, number] {
    const { d, p } = this, t = ((s % this.length) + this.length) % this.length;
    let lo = 1, hi = d.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (d[mid] < t) lo = mid + 1; else hi = mid; }
    const k = (t - d[lo - 1]) / (d[lo] - d[lo - 1] || 1), i = lo * 2;
    return [(p[i - 2] + (p[i] - p[i - 2]) * k) / 10, (p[i - 1] + (p[i + 1] - p[i - 1]) * k) / 10];
  }
}

/** Moves the other boats. It has no graphics, so it can be tested on its own. */
export class Sailing {
  readonly boats: Other[] = [];
  /** Where the traveller lay last, and for how many seconds. */
  private lay = { x: NaN, y: NaN, for: 0 };
  /** `clear` gives metres of clear water around a point. Without it, boats wait behind a traveller who lies in their way. */
  constructor(meta: Pick<WatersMeta, 'lanes'>, private water?: (x: number, y: number) => number) {
    for (const { id, boat, line } of meta.lanes) {
      const lane = new Lane(id, boat, line), [count, cruise] = SERVICE[id] ?? [0, 0];
      for (let i = 0; i < count; i++) {
        const o: Other = { kind: boat, hull: HULLS[boat], lane, s: (lane.length * (i + 0.35)) / count, speed: cruise, cruise, x: 0, y: 0, heading: 0, aside: 0 };
        this.put(o);
        this.boats.push(o);
      }
    }
  }
  private put(o: Other) {
    const reach = o.hull.length * 0.7, [x, y] = o.lane.at(o.s), [ax, ay] = o.lane.at(o.s + reach), [bx, by] = o.lane.at(o.s - reach);
    o.heading = Math.atan2(ax - bx, ay - by);
    o.x = x + Math.cos(o.heading) * o.aside; o.y = y - Math.sin(o.heading) * o.aside;
  }
  /** How far to the right of its lane a boat has to go to get past a traveller who has stopped. Zero when it need not, or cannot. */
  private round(o: Other, me: Traveller) {
    if (!this.water || this.lay.for < 3) return 0;
    const s = Math.sin(o.heading), c = Math.cos(o.heading), dx = me.x - (o.x - c * o.aside), dy = me.y - (o.y + s * o.aside), ahead = dx * s + dy * c, side = dx * c - dy * s, long = o.hull.length + me.hull.length;
    const need = o.hull.beam + breadth(o, me) + 1.5;
    if (ahead > long + 50 || ahead < -long - 4 || Math.abs(side) > need) return 0;
    const free = (by: number) => [-long, -long / 2, 0, long / 2, long].every((k) => {
      const x = me.x - c * side + s * k + c * by, y = me.y + s * side + c * k - s * by;
      return this.water!(x, y) > o.hull.beam + 0.5 && this.boats.every((q) => q === o || Math.hypot(q.x - x, q.y - y) > o.hull.beam + q.hull.length + 2);
    });
    // Once on its way round one side, it stays on that side
    const ways = [side + need, side - need].sort((a, b) => Math.abs(a - o.aside) - Math.abs(b - o.aside));
    return ways.find(free) ?? (Math.abs(o.aside) > 0.5 ? o.aside : 0);
  }
  /** Other boats give way to the traveller, and to whichever boat comes first in the list. */
  update(dt: number, me: Traveller | null) {
    if (me && Math.hypot(me.x - this.lay.x, me.y - this.lay.y) < 0.3 * dt) this.lay.for += dt; else this.lay.for = 0;
    if (me) { this.lay.x = me.x; this.lay.y = me.y; }
    this.boats.forEach((o, i) => {
      const heed = (q: Traveller, wide = q.hull.beam) => {
        const dx = q.x - o.x, dy = q.y - o.y, ahead = dx * Math.sin(o.heading) + dy * Math.cos(o.heading), side = Math.abs(dx * Math.cos(o.heading) - dy * Math.sin(o.heading));
        const room = ahead - o.hull.length - q.hull.length;
        return ahead > 0 && room < 60 && side < o.hull.beam + wide + 1 ? Math.sqrt(Math.max(0, 2 * 0.5 * (room - 4))) : Infinity;
      };
      let want = o.cruise;
      if (me) want = Math.min(want, heed(me, breadth(o, me)));
      for (const t of o.lane.tight) {
        const { length } = o.lane, room = ((((t.from - o.s) % length) + length) % length) - o.hull.length;
        if (room < 0 || room > 30) continue;
        // Wait outside until whoever could meet this boat in there has gone through
        const time = (room + t.half * 2 + o.hull.length * 2) / o.cruise + 6;
        const taken = (q: Traveller, v: number) => Math.hypot(q.x - t.x, q.y - t.y) - t.half - q.hull.length < v * time;
        if ((me && taken(me, 6)) || this.boats.some((q, k) => k !== i && q.lane === o.lane && Math.cos(q.heading - o.heading) < 0 && taken(q, k < i ? q.cruise : 0))) want = Math.min(want, Math.sqrt(Math.max(0, room - 2)));
      }
      for (let k = 0; k < i; k++) if (Math.abs(this.boats[k].x - o.x) < 90 && Math.abs(this.boats[k].y - o.y) < 90) want = Math.min(want, heed(this.boats[k]));
      o.speed += Math.max(-1.2 * dt, Math.min(0.5 * dt, want - o.speed));
      const by = me ? this.round(o, me) : 0;
      o.aside += Math.max(-0.9 * dt, Math.min(0.9 * dt, by - o.aside));
      o.s += o.speed * dt;
      this.put(o);
    });
  }
  /** Moves boats out of the way when the traveller appears among them. */
  clear(me: Traveller) { for (const o of this.boats) for (let k = 0; k < 40 && between(o, o.hull, me, me.hull) < 12; k++) { o.s += 6; this.put(o); } }
}

/** Metres from the camera within which small boats are drawn and moved smoothly. Further off they are a few pixels. */
const SEEN = 2500;
/** Height of each boat above the water, canopy or wheelhouse included. */
const TALL: Record<BoatKind, number> = { bumboat: 3.3, launch: 7.7, electric: 2.5 };

/** Puts boats on the shared list of things that move. It fills in the same records each time. */
export function report(boats: readonly Other[]): Source {
  const list = boats.map((b): Mover => ({ id: b, kind: 'boat', x: 0, y: 0, heading: 0, speed: 0, w: b.hull.beam * 2, l: b.hull.length * 2, z0: 0, z1: TALL[b.kind] }));
  return (x, y, reach, see) => boats.forEach((b, i) => {
    if (Math.abs(b.x - x) > reach || Math.abs(b.y - y) > reach) return;
    const m = list[i];
    m.x = b.x; m.y = b.y; m.heading = b.heading; m.speed = b.speed;
    see(m);
  });
}

/** Everything afloat that the user does not steer: ships at anchor and small boats on their rounds. */
export class Fleet {
  readonly root = new THREE.Group();
  private sailing: Sailing;
  private meshes = new Map<BoatKind, THREE.InstancedMesh>();
  private wakes: Wake[];
  private lamps: THREE.PointsMaterial;
  private spot = new THREE.Vector3(NaN, 0, 0);
  private at = new THREE.Matrix4(); private turn = new THREE.Euler(); private foam = new THREE.Color();
  private level = (x: number, z: number) => this.water(x, -z);
  constructor(meta: WatersMeta, private water: (x: number, y: number) => number, clear?: (x: number, y: number) => number) {
    const paint = vesselMaterial(), at = new THREE.Object3D(), lights: number[] = [], color = new THREE.Color(), lamp = new THREE.Vector3();
    at.rotation.order = 'YXZ';
    const tints = (n: number, f: (i: number) => string) => { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) color.set(f(i)).toArray(a, i * 3); return new THREE.InstancedBufferAttribute(a, 3); };
    for (const kind of new Set(meta.ships.map((s) => s.kind as ShipKind))) {
      const list = meta.ships.filter((s) => s.kind === kind), g = buildShip(kind), mesh = new THREE.InstancedMesh(g, paint, list.length);
      g.setAttribute('aTint', tints(list.length, (i) => PAINT[(i * 3 + kind.length) % PAINT.length]));
      list.forEach((s, i) => {
        at.position.set(s.x, water(s.x, s.y), -s.y); at.rotation.set(0, -s.heading, 0); at.scale.setScalar(s.size); at.updateMatrix();
        mesh.setMatrixAt(i, at.matrix);
        for (const p of shipLamps(kind)) lights.push(...lamp.set(...p).applyMatrix4(at.matrix).toArray());
      });
      this.root.add(mesh);
    }
    const glow = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
    this.lamps = new THREE.PointsMaterial({ color: '#ffe0a6', size: 2.4, sizeAttenuation: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.root.add(new THREE.Points(glow, this.lamps));

    this.sailing = new Sailing(meta, clear);
    const boats = this.sailing.boats;
    for (const kind of new Set(boats.map((b) => b.kind))) {
      const g = weldBoat(kind), n = boats.filter((b) => b.kind === kind).length, mesh = new THREE.InstancedMesh(g, paint, n);
      g.setAttribute('aTint', tints(n, () => '#ffffff'));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.meshes.set(kind, mesh); this.root.add(mesh);
    }
    const seen = report(boats);
    solids.moving.add((x, y, reach, see) => { if (this.root.visible) seen(x, y, reach, see); });
    this.wakes = boats.map((b) => { const w = new Wake(b.hull.beam * 0.9, b.hull.length * 1.93); w.mesh.visible = false; this.root.add(w.mesh); return w; });
  }
  /** `me` is the user's own boat, when there is one. */
  update(dt: number, eye: THREE.Vector3, me: Traveller | null) {
    if (!this.root.visible) return;
    if (me) { if (!(Math.hypot(me.x - this.spot.x, me.y - this.spot.y) < 30)) this.sailing.clear(me); this.spot.set(me.x, me.y, 0); } else this.spot.x = NaN;
    this.sailing.update(dt, me);
    const night = U.uNight.value, t = U.uTime.value;
    this.lamps.opacity = night; this.lamps.visible = night > 0.02;
    this.foam.set('#ffffff').lerp(DARK, night);
    for (const mesh of this.meshes.values()) mesh.count = 0;
    this.sailing.boats.forEach((b, i) => {
      const wake = this.wakes[i], d = Math.hypot(eye.x - b.x, eye.y, eye.z + b.y), near = d < 700;
      if (d < SEEN) {
        const mesh = this.meshes.get(b.kind)!, sway = Math.sin(t * 1.3 + i * 2);
        this.turn.set(0.008 * sway + b.speed * 0.003, -b.heading, 0.014 * Math.sin(t * 0.9 + i), 'YXZ');
        mesh.setMatrixAt(mesh.count++, this.at.makeRotationFromEuler(this.turn).setPosition(b.x, this.water(b.x, b.y) + 0.04 * sway, -b.y));
      }
      if (near) wake.update(dt, b.x - Math.sin(b.heading) * b.hull.length * 0.93, -b.y + Math.cos(b.heading) * b.hull.length * 0.93, b.heading, Math.min(1, b.speed / b.cruise) * 0.8, this.foam, this.level);
      else if (wake.mesh.visible) wake.clear();
      wake.mesh.visible = near;
    });
    for (const mesh of this.meshes.values()) { mesh.visible = mesh.count > 0; if (mesh.visible) mesh.instanceMatrix.needsUpdate = true; }
  }
}

/** The detailed boat, joined into one mesh. */
function weldBoat(kind: BoatKind) {
  const { root } = buildBoat(kind, true), parts: Parameters<typeof weld>[0] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshLambertMaterial, lit = m.emissive.getHex() !== 0;
    parts.push({ g: (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld), color: `#${m.color.getHexString()}`, glow: lit ? `#${m.emissive.getHexString()}` : undefined });
  });
  return weld(parts);
}
