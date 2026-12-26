import * as THREE from 'three';
import type { Sections } from '../../data/schema';
import { patch, U } from '../../engine/materials';
import { Builder } from '../build';
import { shiny } from '../kit';
import type { Open, Spot } from '../types';
import { solids, type Mover, type Solid } from '../../travel/solids';
import { PAINT, SHADE, SHAPES, aircraft, hulls, type Plane } from './aircraft';
import { field, lamps } from './field';
import { place, type Timetable, timetables } from './flights';
import { terminals } from './terminals';
import { BEACON, tower } from './tower';
import { VEHICLES, type Vehicle } from './vehicles';

// Keep in step with pipeline/city/airport.py
const PLANES: Plane[] = ['narrow', 'wide', 'super', 'freighter', 'prop', 'jet', 'light'], SERVICE: Vehicle[] = ['tug', 'belt', 'dollies', 'catering', 'fuel', 'power', 'stairs', 'loader'], FIRST = 10;
/** On a road trip nothing on the ground is drawn beyond this. Aircraft in the air pass overhead, so near ones stay. */
const RIDING = 8000, OVERHEAD = 4000;
/** West, south, east and north ends of Changi and Seletar. */
const FIELDS = [[15400, -4500, 19500, 3300], [2900, 5000, 4700, 7200]];
/** Where the detail of aircraft drops, and where vehicles and everything else stop. */
const NEAR = 150, MIDDLE = 700, FAR = 6000, CREW = 900;
/** Moving aircraft, in turn around each loop. */
const MOVING: Plane[][] = [['wide', 'narrow', 'wide', 'super', 'narrow', 'freighter'], ['narrow', 'wide', 'narrow', 'wide'], ['prop']];
/** Tail colours of the kind seen at Changi. Which one stands where is made up. */
const TAILS = ['#12284c', '#12284c', '#12284c', '#e8b800', '#e8b800', '#c4122f', '#00645a', '#1f5fa8', '#5b2a7b', '#d9542b', '#0b7a4b', '#7c1f35', '#e9e9e6', '#1c8fc0'].map((c) => new THREE.Color(c));
const SMALL = ['#1d3557', '#8a1c2b', '#4b5a63', '#b98a2f', '#2e6f8e', '#e6e6e2'].map((c) => new THREE.Color(c));

/** Aircraft, vehicles, jet bridges and the tower share one shader, and one for their shadows. */
const metal = shiny(patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.32, metalness: 0 }), 'airport-plane', PAINT), 0.7);
const paint = metal.onBeforeCompile;
metal.onBeforeCompile = (s, r) => { paint.call(metal, s, r); s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vDo.x < -.5 || vDo.x > 3.5) roughnessFactor = vDo.x > 9.5 ? gDull : 1.;'); };
const shade = patch(new THREE.MeshDepthMaterial(), 'airport-shade', SHADE);

/** Something built in place, drawn as the only copy of itself, so that it needs no shader of its own. */
function fixed(b: Builder) {
  const from = b.mesh(metal), g = from.geometry, glow = g.getAttribute('aGlow'), look = new Float32Array(glow.count * 3);
  for (let i = 0; i < glow.count; i++) look[i * 3] = 4 + glow.getX(i);
  g.setAttribute('aDo', new THREE.BufferAttribute(look, 3)); g.deleteAttribute('aGlow'); g.deleteAttribute('uv');
  const m = new THREE.InstancedMesh(g, metal, 1);
  m.setMatrixAt(0, new THREE.Matrix4()); m.position.copy(from.position); m.userData = from.userData;
  m.customDepthMaterial = shade; m.castShadow = m.receiveShadow = true;
  return m;
}

const LENGTH = PLANES.map((k) => SHAPES[k].length), TALL = PLANES.map((k) => SHAPES[k].fin[1][1]);

/** One model, drawn wherever it is wanted at the moment. */
class Set {
  /** Aircraft moved in it since the last frame. */
  touched = false;
  readonly mesh: THREE.InstancedMesh;
  private tint?: THREE.InstancedBufferAttribute;
  constructor(g: THREE.BufferGeometry, most: number, tinted: boolean) {
    this.mesh = new THREE.InstancedMesh(g, metal, most);
    if (tinted) g.setAttribute('aTint', (this.tint = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3)));
    this.mesh.count = 0; this.mesh.customDepthMaterial = shade; this.mesh.castShadow = this.mesh.receiveShadow = true;
  }
  clear() { this.mesh.count = 0; }
  add(m: THREE.Matrix4, c?: THREE.Color) {
    const i = this.mesh.count;
    if (i >= this.mesh.instanceMatrix.count) return;
    this.mesh.setMatrixAt(i, m); this.mesh.count++; this.touched = true;
    if (c && this.tint) this.tint.setXYZ(i, c.r, c.g, c.b);
  }
  done() {
    this.touched = false;
    this.mesh.visible = this.mesh.count > 0; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.count) this.mesh.computeBoundingSphere(); if (this.tint) this.tint.needsUpdate = true; }
}

/** Jet bridges: a fixed arm from the gate to a round tower, then a tunnel that slopes to the aircraft's door. */
function bridges(s: Sections) {
  const at = (k: number) => [s.b_xy[k * 2] / 20, s.b_xy[k * 2 + 1] / 20, s.b_z[k] / 20], b = new Builder(at(0)[0], at(0)[1]);
  const tube = (p: number[], q: number[], wide: number, tall: number) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, n = [(q[1] - p[1]) / l, (p[0] - q[0]) / l], c = (e: number[], side: number, up: number): [number, number, number] => [e[0] + (n[0] * side * wide) / 2, e[1] + (n[1] * side * wide) / 2, e[2] + up];
    for (const side of [1, -1]) {
      const out: [number, number, number] = [n[0] * side, n[1] * side, 0];
      b.paint('#d8dcdd'); b.quad(c(p, side, -0.35), c(q, side, -0.35), c(q, side, 0.7), c(p, side, 0.7), out); b.quad(c(p, side, 2.2), c(q, side, 2.2), c(q, side, tall), c(p, side, tall), out);
      b.paint('#6d8791', 0.9); b.quad(c(p, side, 0.7), c(q, side, 0.7), c(q, side, 2.2), c(p, side, 2.2), out);
    }
    b.paint('#e9ebea'); b.quad(c(p, -1, tall), c(p, 1, tall), c(q, 1, tall), c(q, -1, tall), [0, 0, 1]);
    b.paint('#8c9194'); b.quad(c(p, -1, -0.35), c(p, 1, -0.35), c(q, 1, -0.35), c(q, -1, -0.35), [0, 0, -1]);
  };
  for (let i = 0, k = 0; i < s.b_n.length; k += s.b_n[i++]) {
    const n = s.b_n[i], p = Array.from({ length: n }, (_, j) => at(k + j)), end = p[n - 1], last = p[n - 2], pivot = p[Math.max(0, n - 2)], turn = Math.atan2(end[0] - last[0], end[1] - last[1]);
    b.at(pivot[0], pivot[1]);
    for (let j = 0; j + 1 < n; j++) tube(p[j], p[j + 1], j === n - 2 ? 2.9 : 3.2, j === n - 2 ? 2.7 : 3);
    // The round tower
    b.paint('#c9cdce');
    for (const a of [0, Math.PI / 4]) b.box(pivot[0], pivot[1], turn + a, 3.7, 3.7, pivot[2] - 0.5, pivot[2] + 3.15, true);
    b.paint('#a9aeb0'); b.box(pivot[0], pivot[1], turn, 1.1, 1.1, 0, pivot[2] - 0.5);
    // Legs on wheels near the far end, and the cab against the aircraft
    const wx = last[0] + (end[0] - last[0]) * 0.72, wy = last[1] + (end[1] - last[1]) * 0.72, wz = last[2] + (end[2] - last[2]) * 0.72;
    b.paint('#8f9599');
    for (const e of [-1.7, 1.7]) b.box(wx + Math.cos(turn) * e, wy - Math.sin(turn) * e, turn, 0.4, 0.4, 0.6, wz + 1.2);
    b.box(wx, wy, turn, 4, 0.7, 0.35, 0.95); b.paint('#1c1e20'); for (const e of [-1.3, 1.3]) b.box(wx + Math.cos(turn) * e, wy - Math.sin(turn) * e, turn, 0.5, 1.1, 0, 1.1);
    b.paint('#cfd3d4'); b.box(end[0] - Math.sin(turn) * 1.4, end[1] - Math.cos(turn) * 1.4, turn, 3.7, 3.2, end[2] - 0.4, end[2] + 2.9, true);
  }
  return b;
}

const open: Open = async (city) => {
  const root = new THREE.Group(), loops = await city.load('flights.bin').then(timetables);

  // Nothing is made before someone comes near, so that the rest of the island never waits for these shaders
  let made: { levels: Set[][]; crew: Set[]; sets: Set[]; shine: THREE.Points; where: THREE.BufferAttribute; what: THREE.BufferAttribute } | null = null;
  const fleet = () => {
    const levels = ([0, 1, 2] as const).map((detail) => PLANES.map((k) => new Set(aircraft(k, detail), [240, 90, 24][detail], true)));
    const crew = SERVICE.map((k) => new Set(VEHICLES[k], 150, false)), sets = [...levels.flat(), ...crew];
    // Landing light, beacon and strobe of every moving aircraft
    const all = loops.reduce((n, l) => n + l.count, 0), bulbs = new THREE.BufferGeometry(), where = new THREE.BufferAttribute(new Float32Array(all * 9 + 3), 3), what = new THREE.BufferAttribute(new Float32Array(all * 6 + 2), 2);
    bulbs.setAttribute('position', where); bulbs.setAttribute('aLamp', what);
    const shine = new THREE.Points(bulbs, lamps);
    shine.frustumCulled = false; shine.renderOrder = 2;
    root.add(...sets.map((s) => s.mesh), shine);
    return { levels, crew, sets, shine, where, what };
  };
  let grounds: { ground: ReturnType<typeof field>; arms: THREE.Mesh; cab: THREE.Mesh; halls: THREE.Mesh[] } | null = null, asked = false;
  const settle = async () => {
    const [b, f, t] = await Promise.all([city.load('bridges.bin'), city.load('field.bin'), city.load('terminals.bin')]), arms = fixed(bridges(b)), cab = fixed(tower()), ground = field(f), halls = terminals(t, metal, shade);
    for (const m of [arms, cab, ...halls]) m.userData.tall = true;
    root.add(ground.root, arms, cab, ...halls);
    for (const m of [arms, cab]) if (m.userData.solids?.length) solids.add(m.userData.solids);
    grounds = { ground, arms, cab, halls };
  };

  /** Spots of each block in the scene. A block that was freed has lost its parent. */
  const shown = new Map<THREE.Object3D, { spots: Spot[]; tones: ArrayLike<number> }>();
  const boxes = SERVICE.map((k) => { const g = VEHICLES[k]; g.computeBoundingBox(); return g.boundingBox!; });
  const solid = (s: Spot): Solid[] => {
    if (s.kind < FIRST) return hulls(PLANES[s.kind], s.x, s.y, s.heading);
    // The model faces -z
    const { min, max } = boxes[s.kind - FIRST], a = (min.x + max.x) / 2, f = -(min.z + max.z) / 2;
    return [{ x: s.x + Math.cos(s.heading) * a + Math.sin(s.heading) * f, y: s.y - Math.sin(s.heading) * a + Math.cos(s.heading) * f, heading: s.heading, w: max.x - min.x, l: max.z - min.z, z0: 0, z1: max.y }];
  };
  /** Aircraft that taxi, take off or land, as they were drawn last. */
  let rolling: Mover[] = [];
  solids.moving.add((_x, _y, _reach, see) => rolling.forEach(see));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), size = new THREE.Vector3(1, 1, 1), last = new THREE.Vector3(1e9, 0, 0);
  let lift = 0, blocks = -1, still: number[] = [], flying = false, away = false;

  const draw = (kind: number, x: number, y: number, up: number, heading: number, pitch: number, colour: THREE.Color, scale = 1) => {
    const d = Math.hypot(x - city.eye.x, y + city.eye.z, up - city.eye.y), k = city.lite ? 0.6 : 1;
    m.compose(p.set(x, up, -y), q.setFromEuler(turn.set(pitch, -heading, 0)), size.setScalar(scale));
    made!.levels[d < NEAR * k ? 2 : d < MIDDLE * k ? 1 : 0][kind].add(m, colour);
  };
  const parked = () => {
    const { sets, crew } = made!;
    for (const s of sets) s.clear();
    const reach = CREW * (city.lite ? 0.6 : 1);
    size.setScalar(1);
    for (const { spots, tones } of shown.values()) for (const s of spots) {
      const list = s.kind > 3 ? SMALL : TAILS, up = city.ground(s.x, s.y);
      if (s.kind < FIRST) draw(s.kind, s.x, s.y, up, s.heading, 0, list[Math.floor((tones[s.i] / 256) * list.length)]);
      else if (Math.hypot(s.x - city.eye.x, s.y + city.eye.z, up - city.eye.y) < reach) crew[s.kind - FIRST].add(m.compose(p.set(s.x, up, -s.y), q.setFromEuler(turn.set(0, -s.heading, 0)), size));
    }
    still = sets.map((s) => s.mesh.count);
  };
  const moving = (time: number) => {
    const { shine, where, what } = made!;
    let n = 0, seen = false;
    rolling = [];
    loops.forEach((l: Timetable, j) => {
      for (let i = 0; i < l.count; i++) {
        const at = place(l, time, i), kind = PLANES.indexOf(MOVING[j][i % MOVING[j].length]);
        // In the air the height counts from the runway, not from the ground below
        const low = city.ground(at.x, at.y), up = low + (city.ground(l.x, l.y) - low) * Math.min(1, at.up / 60) + at.up, near = Math.hypot(at.x - city.eye.x, at.y + city.eye.z) < (away ? OVERHEAD : 11000);
        seen ||= near;
        if (near) draw(kind, at.x, at.y, up, at.heading, at.pitch, TAILS[(i * 5 + j * 3) % TAILS.length], at.fade);
        if (near && at.up < 20 && Math.hypot(at.x - city.eye.x, at.y + city.eye.z) < 200) { const on = place(l, time + 0.2, i), rate = Math.hypot(on.x - at.x, on.y - at.y) / 0.2; for (const h of hulls(PLANES[kind], at.x, at.y, at.heading, at.up)) rolling.push({ ...h, id: `plane-${j}-${i}`, kind: 'plane', speed: rate }); }
        const half = LENGTH[kind] / 2, tall = TALL[kind];
        for (const [k, forward, height] of [[10, half * 0.8, tall * 0.18], [11, 0, tall * 0.55], [12, -half, tall * 0.4]]) {
          where.setXYZ(n, at.x + Math.sin(at.heading) * forward, near ? up + height + Math.sin(at.pitch) * forward : -1e5, -(at.y + Math.cos(at.heading) * forward));
          what.setXY(n++, k, k === 10 ? at.heading : i);
        }
      }
    });
    where.setXYZ(n, BEACON[0], city.ground(BEACON[0], BEACON[1]) + BEACON[2], -BEACON[1]); what.setXY(n, 13, 0);
    shine.visible = seen || !away;
    where.needsUpdate = what.needsUpdate = true;
  };

  return {
    root, rings: [FAR],
    block(spots, tile) { const g = new THREE.Group(); shown.set(g, { spots, tones: tile.p_tone }); g.userData.solids = spots.flatMap(solid); return g; },
    tick(_, time) {
      for (const g of shown.keys()) if (!g.parent && blocks >= 0) shown.delete(g);
      const eye = city.eye, here = FIELDS.some(([x0, y0, x1, y1]) => Math.hypot(Math.max(x0 - eye.x, 0, eye.x - x1), Math.max(y0 + eye.z, 0, -eye.z - y1), eye.y) < RIDING);
      away = city.riding && !here;
      if (here && !asked) { asked = true; settle().catch((e) => { asked = false; console.error('Airports', e); }); }
      if (grounds) {
        const { ground, arms, cab, halls } = grounds, far = (o: THREE.Object3D) => Math.hypot(o.position.x - eye.x, o.position.z - eye.z, eye.y);
        for (const o of ground.root.children) if (o !== ground.glow) o.visible = !away && far(o) - (o as THREE.Mesh).geometry.boundingSphere!.radius < (o.userData.reach ?? Infinity);
        ground.glow.visible = city.night > 0.02 && !away;
        for (const h of halls) h.visible = !away; arms.visible = far(arms) < 5000; cab.visible = far(cab) < 5000;
      }
      if (!made) {
        if (!here && !(city.riding && loops.some((l) => Array.from({ length: l.count }, (_, i) => place(l, time, i)).some((at) => Math.hypot(at.x - eye.x, at.y + eye.z) < OVERHEAD)))) return;
        made = fleet(); blocks = -1;
      }
      const { sets, shine } = made;
      const fly = loops.some((l) => Math.hypot(l.x - eye.x, l.y + eye.z, eye.y) < 14000), changed = shown.size !== blocks || lift !== U.uLift.value || last.distanceToSquared(eye) > 900 || fly !== flying;
      shine.visible = fly;
      if (changed) { blocks = shown.size; lift = U.uLift.value; last.copy(eye); flying = fly; parked(); }
      else if (!fly) return;
      else sets.forEach((s, i) => { s.mesh.count = still[i]; });
      if (fly) moving(time);
      for (const s of sets) if (changed || s.touched) s.done();
    },
  };
};
export default open;
