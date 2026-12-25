import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { guests, host, type Guest } from '../city/people/guests';
import { compareServices, type BusNetwork, type BusStop } from '../data/bus';
import { busNetwork } from './busroute';
import type { Context } from './types';

const REACH = 480, MOST = 70, PEOPLE = 5, SIGNS = 8;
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
const block = (w: number, h: number, d: number, x: number, y: number, z: number, colour: string) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour);

/** A covered stop as seen across Singapore: flat roof on steel posts, bench, map panel and route pole. The road is towards -x. */
function shelter() {
  const p: THREE.BufferGeometry[] = [block(2.3, 0.14, 8.4, 0.1, 0.05, 0, '#c9c5bb'), block(2.5, 0.12, 7.6, -0.05, 2.72, 0, '#e8e9e6'), block(2.56, 0.2, 7.66, -0.05, 2.62, 0, '#4b5a61'), block(0.06, 0.06, 8.4, -1.02, 0.13, 0, '#e0b62b')];
  for (const z of [-3.3, 0, 3.3]) p.push(block(0.11, 2.55, 0.11, 0.75, 1.33, z, '#59666c'), block(1.4, 0.09, 0.09, 0.1, 2.5, z, '#59666c'));
  for (const z of [-2, 2]) p.push(block(0.42, 0.06, 2.3, 0.42, 0.55, z, '#b98a55'), block(0.06, 0.42, 0.06, 0.42, 0.32, z - 0.9, '#59666c'), block(0.06, 0.42, 0.06, 0.42, 0.32, z + 0.9, '#59666c'));
  p.push(block(0.08, 1.9, 1.35, 0.78, 1.25, 1.62, '#39474e'), block(0.09, 3.0, 0.09, -0.8, 1.5, 4.05, '#59666c'));
  return mergeGeometries(p);
}
function person() {
  const legs = tint(new THREE.CylinderGeometry(0.13, 0.11, 0.8, 7).translate(0, 0.4, 0), '#39434d'), head = tint(new THREE.IcosahedronGeometry(0.125, 1).translate(0, 1.55, 0), '#b98864'), hair = tint(new THREE.SphereGeometry(0.135, 8, 4, 0, Math.PI * 2, 0, 1.5).translate(0, 1.57, 0.015), '#221c1a');
  return { shirt: new THREE.CapsuleGeometry(0.19, 0.36, 3, 8).scale(1, 1, 0.72).translate(0, 1.1, 0), rest: mergeGeometries([legs, head, hair]) };
}

/** Name, code and services, laid out like the pole at a real stop. */
function board(stop: BusStop, services: string[]) {
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = 256; c.height = 384;
  x.fillStyle = '#f7f7f2'; x.fillRect(0, 0, 256, 384); x.fillStyle = '#1d5b2e'; x.fillRect(0, 0, 256, 104);
  x.fillStyle = '#fff'; x.textAlign = 'left'; x.textBaseline = 'middle';
  x.font = '700 27px "Helvetica Neue", Arial, sans-serif'; x.fillText(stop.name, 12, 34, 232);
  x.font = '600 25px "Helvetica Neue", Arial, sans-serif'; x.fillText(stop.code, 12, 76);
  const cols = services.length > 15 ? 4 : 3, size = cols === 4 ? 24 : 32, high = Math.min(50, 268 / Math.ceil(services.length / cols));
  x.fillStyle = '#17262c'; x.textAlign = 'center'; x.font = `700 ${Math.min(size, high * 0.8)}px "Helvetica Neue", Arial, sans-serif`;
  services.forEach((s, i) => x.fillText(s, (256 / cols) * ((i % cols) + 0.5), 118 + high * (Math.floor(i / cols) + 0.5), 256 / cols - 8));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };

/** Bus stops around the traveller, at LTA's positions. Shelters and the people waiting are stylised. */
export class BusStops {
  readonly root = new THREE.Group();
  private net?: BusNetwork;
  private serve = new Map<number, string[]>();
  private shelters: THREE.InstancedMesh; private shirts: THREE.InstancedMesh; private rest: THREE.InstancedMesh;
  private signs: THREE.Mesh[] = []; private boards = new Map<number, THREE.CanvasTexture>();
  private shown: { stop: BusStop; m: THREE.Matrix4 }[] = [];
  private last = { x: Infinity, y: 0, lift: 0 };
  private boarding = -1; private t = 0;
  /** Those who wait near by, and whether the people part draws them. */
  private guests: Guest[] = []; private waiting: (Guest | null)[] = []; private real = false;

  constructor(private ctx: Context) {
    const paint = new THREE.MeshLambertMaterial({ vertexColors: true }), { shirt, rest } = person(), n = MOST * PEOPLE;
    this.shelters = new THREE.InstancedMesh(shelter(), paint, MOST);
    this.rest = new THREE.InstancedMesh(rest, paint, n);
    this.shirts = new THREE.InstancedMesh(shirt, new THREE.MeshLambertMaterial(), n);
    for (let i = 0; i < n; i++) this.shirts.setColorAt(i, SHIRTS[Math.floor(hash(i) * SHIRTS.length)]);
    for (const m of [this.shelters, this.rest, this.shirts]) { m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; this.root.add(m); }
    const face = new THREE.PlaneGeometry(0.62, 0.93);
    for (let i = 0; i < SIGNS * 2; i++) { const s = new THREE.Mesh(face, new THREE.MeshBasicMaterial()); s.visible = false; this.signs.push(s); this.root.add(s); }
    void busNetwork(ctx).then((net) => {
      for (const t of net.trips) for (const s of t.stops) { const l = this.serve.get(s); if (!l) this.serve.set(s, [t.no]); else if (!l.includes(t.no)) l.push(t.no); }
      for (const l of this.serve.values()) l.sort(compareServices);
      this.net = net;
    }).catch(() => {});
  }

  /** Where the shelter stands: LTA's position, kept off the road. */
  private stand(s: BusStop) {
    const { x, y, heading, half } = s.bay, lx = -Math.cos(heading), ly = Math.sin(heading), side = (s.x - x) * lx + (s.y - y) * ly;
    const off = Math.max(half + 1.9, Math.min(side, half + 6)), px = x + lx * off, py = y + ly * off;
    return new THREE.Matrix4().compose(new THREE.Vector3(px, this.ctx.ground(px, py) + 0.02, -py), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -heading + Math.PI), new THREE.Vector3(1, 1, 1));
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
    this.shown = this.net.stops.map((stop) => ({ stop, d: Math.hypot(stop.x - x, stop.y - y) })).filter((s) => s.d < REACH).sort((a, b) => a.d - b.d).slice(0, MOST).map(({ stop }) => ({ stop, m: this.stand(stop) }));
    this.boarding = this.shown.findIndex((s) => s.stop.code === code);
    this.shown.forEach((s, i) => { this.shelters.setMatrixAt(i, s.m); this.crowd(i); });
    this.list();
    this.shelters.count = this.shown.length; this.rest.count = this.shirts.count = this.shown.length * PEOPLE;
    for (const m of [this.shelters, this.rest, this.shirts]) m.instanceMatrix.needsUpdate = true;
    this.signs.forEach((o, i) => {
      const s = this.shown[i >> 1];
      o.visible = !!s;
      if (!s) return;
      let t = this.boards.get(s.stop.id);
      if (!t) this.boards.set(s.stop.id, (t = board(s.stop, this.serve.get(s.stop.id) ?? [])));
      const m = o.material as THREE.MeshBasicMaterial;
      if (m.map !== t) { m.map = t; m.needsUpdate = true; }
      // Read from both ways along the pavement
      o.matrixAutoUpdate = false;
      o.matrix.copy(s.m).multiply(new THREE.Matrix4().makeRotationY(i & 1 ? Math.PI : 0).setPosition(-0.8, 2.35, 4.05 + (i & 1 ? -0.06 : 0.06)));
    });
    const keep = new Set(this.shown.slice(0, SIGNS).map((s) => s.stop.id));
    for (const [id, t] of this.boards) if (!keep.has(id) && this.boards.size > 40) { t.dispose(); this.boards.delete(id); }
  }

  private list() {
    this.guests.length = 0;
    for (const g of this.waiting) if (g) this.guests.push(g);
    guests.set('bus stops', this.guests);
  }
  /** People wait under the roof, then walk to the front door when a bus opens it. */
  private crowd(i: number) {
    const { stop, m } = this.shown[i], real = this.real && Math.hypot(stop.x - this.last.x, stop.y - this.last.y) < CLOSE, here = i === this.boarding, local = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < PEOPLE; k++) {
      const r = hash(stop.id * 7 + k), r2 = hash(stop.id * 13 + k * 3);
      let x = -0.55 + r2 * 0.7, z = -3 + k * 1.35 + r * 0.7, turn = Math.PI / 2 + (r - 0.5) * 1.6, size = r2 < 0.62 ? 0.94 + r * 0.14 : 0, speed = 0;
      if (here) {
        const go = Math.max(0, this.t - 1.2 - k * 0.7) * 1.3, dx = -1.9 - x, dz = 0.35 - z, d = Math.hypot(dx, dz), f = Math.min(1, go / d);
        x += dx * f; z += dz * f;
        if (go) { turn = Math.atan2(-dx, -dz); speed = 1.3; }
        if (f >= 1) size = 0;
      }
      if (real) {
        const p = new THREE.Vector3(x, 0.12, z).applyMatrix4(m), n = i * PEOPLE + k;
        if (size) Object.assign((this.waiting[n] ??= { id: hash(stop.id * 17 + k), x: 0, y: 0, up: 0, heading: 0, speed: 0 }), { x: p.x, y: -p.z, up: p.y, heading: stop.bay.heading - Math.PI - turn, speed });
        else this.waiting[n] = null;
        size = 0;
      }
      local.compose(new THREE.Vector3(x, 0.12, z), q.setFromAxisAngle(up, turn), new THREE.Vector3(size, size, size)).premultiply(m);
      this.rest.setMatrixAt(i * PEOPLE + k, local); this.shirts.setMatrixAt(i * PEOPLE + k, local);
    }
  }
}
