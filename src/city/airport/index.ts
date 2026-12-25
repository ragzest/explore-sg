import * as THREE from 'three';
import type { Sections } from '../../data/schema';
import { patch, U } from '../../engine/materials';
import { Builder, built } from '../build';
import type { Open, Spot } from '../types';
import { PAINT, aircraft, type Plane } from './aircraft';
import { field } from './field';
import { VEHICLES, type Vehicle } from './vehicles';

// Keep in step with pipeline/city/airport.py
const PLANES: Plane[] = ['narrow', 'wide', 'super', 'freighter', 'prop', 'jet', 'light'], SERVICE: Vehicle[] = ['tug', 'belt', 'dollies', 'catering', 'fuel', 'power', 'stairs', 'loader'], FIRST = 10;
/** Full models up to here, simple ones beyond. Vehicles stop at their own distance. */
const NEAR = 550, FAR = 6000, CREW = 900;
/** Tail colours of the kind seen at Changi. Which one stands where is made up. */
const TAILS = ['#12284c', '#12284c', '#12284c', '#e8b800', '#e8b800', '#c4122f', '#00645a', '#1f5fa8', '#5b2a7b', '#d9542b', '#0b7a4b', '#7c1f35', '#e9e9e6', '#1c8fc0'].map((c) => new THREE.Color(c));
const SMALL = ['#1d3557', '#8a1c2b', '#4b5a63', '#b98a2f', '#2e6f8e', '#e6e6e2'].map((c) => new THREE.Color(c));

const metal = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'airport-plane', PAINT);
const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
const wall = built();

/** One model, drawn wherever it is wanted at the moment. */
class Set {
  readonly mesh: THREE.InstancedMesh;
  private tint?: THREE.InstancedBufferAttribute;
  constructor(g: THREE.BufferGeometry, m: THREE.Material, most: number, shadow: boolean, tinted: boolean) {
    this.mesh = new THREE.InstancedMesh(g, m, most);
    if (tinted) g.setAttribute('aTint', (this.tint = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3)));
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = true;
  }
  clear() { this.mesh.count = 0; }
  add(m: THREE.Matrix4, c?: THREE.Color) {
    const i = this.mesh.count;
    if (i >= this.mesh.instanceMatrix.count) return;
    this.mesh.setMatrixAt(i, m); this.mesh.count++;
    if (c && this.tint) this.tint.setXYZ(i, c.r, c.g, c.b);
  }
  done() { this.mesh.visible = this.mesh.count > 0; this.mesh.instanceMatrix.needsUpdate = true; if (this.tint) this.tint.needsUpdate = true; }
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
  return b.mesh(wall);
}

const open: Open = async (city) => {
  const root = new THREE.Group(), [arms, ground] = await Promise.all([city.load('bridges.bin').then(bridges), city.load('field.bin').then(field)]);
  root.add(ground.root, arms);
  const near = PLANES.map((k) => new Set(aircraft(k, true), metal, 40, true, true)), far = PLANES.map((k) => new Set(aircraft(k, false), metal, 120, true, true)), crew = SERVICE.map((k) => new Set(VEHICLES[k], plain, 120, true, false));
  const sets = [...near, ...far, ...crew];
  root.add(...sets.map((s) => s.mesh));

  /** Spots of each block in the scene. A block that was freed has lost its parent. */
  const shown = new Map<THREE.Object3D, { spots: Spot[]; tones: ArrayLike<number> }>();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), last = new THREE.Vector3(1e9, 0, 0);
  let lift = 0, blocks = -1;

  const arrange = () => {
    for (const s of sets) s.clear();
    const k = city.lite ? 0.6 : 1;
    for (const { spots, tones } of shown.values()) for (const s of spots) {
      const plane = s.kind < FIRST, d = Math.hypot(s.x - city.eye.x, s.y + city.eye.z, city.eye.y), set = plane ? (d < NEAR * k ? near : far)[s.kind] : crew[s.kind - FIRST];
      if (!plane && d > CREW * k) continue;
      const list = s.kind > 3 ? SMALL : TAILS;
      set.add(m.compose(p.set(s.x, city.ground(s.x, s.y), -s.y), q.setFromAxisAngle(up, -s.heading), one), list[Math.floor((tones[s.i] / 256) * list.length)]);
    }
    for (const s of sets) s.done();
  };

  return {
    root, rings: [FAR],
    block(spots, tile) { const g = new THREE.Group(); shown.set(g, { spots, tones: tile.p_tone }); return g; },
    tick() {
      for (const g of shown.keys()) if (!g.parent && blocks >= 0) shown.delete(g);
      const eye = city.eye;
      ground.glow.visible = city.night > 0.02;
      for (const o of ground.root.children) if (o.userData.reach) { const b = (o as THREE.Mesh).geometry.boundingSphere!; o.visible = Math.hypot(o.position.x - eye.x, o.position.z - eye.z, eye.y) - b.radius < o.userData.reach; }
      arms.visible = Math.hypot(arms.position.x - eye.x, arms.position.z - eye.z, eye.y) < 5000;
      if (shown.size === blocks && lift === U.uLift.value && last.distanceToSquared(eye) < 900) return;
      blocks = shown.size; lift = U.uLift.value; last.copy(eye);
      arrange();
    },
  };
};
export default open;
