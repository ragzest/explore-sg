import * as THREE from 'three';
import { U } from '../engine/materials';
import { Path } from '../travel/path';
import type { Body, Context, Route } from '../travel/types';

/** Metres of the way that are drawn on the road ahead, and between two points of it. */
const AHEAD = 760, STEP = 4, SPAN = Math.ceil(AHEAD / STEP) + 1;
/** The ribbon is laid again after this many metres, or seconds: ground and flyovers arrive while one is on the way. */
const AGAIN = 60, STALE = 2;

const vertex = `
attribute vec2 aSide; attribute float aRun;
uniform float uWide, uLift, uRise;
varying float vRun, vAcross;
void main() {
  vRun = aRun; vAcross = uv.x;
  vec3 p = vec3(position.x + aSide.x * uv.x * uWide, position.y * uLift + uRise, position.z + aSide.y * uv.x * uWide);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const fragment = `
uniform vec3 uColour, uEdge; uniform float uWide, uDone, uEnd, uClock, uFade, uArrows;
varying float vRun, vAcross;
void main() {
  float across = abs(vAcross), soft = fwidth(vAcross) + 0.001;
  // Pale edges keep it readable on asphalt, on grass and at night
  vec3 c = mix(uColour, uEdge, smoothstep(0.72 - soft, 0.72 + soft, across));
  // Chevrons that run towards the destination
  float w = uWide * 7.0, t = fract((vRun + across * uWide * 0.9) / w - uClock * 0.55), f = fwidth(vRun / w) + 0.01;
  c = mix(c, uEdge, uArrows * smoothstep(0.0, f, t) * (1.0 - smoothstep(0.16, 0.16 + f, t)) * step(across, 0.72) * (1.0 - smoothstep(0.15, 0.4, f)));
  float a = smoothstep(uDone, uDone + uFade, vRun) * (1.0 - smoothstep(uEnd - uFade * 6.0, uEnd, vRun)) * (1.0 - smoothstep(1.0 - soft, 1.0, across));
  if (a < 0.01) discard;
  gl_FragColor = vec4(c, a * mix(0.92, 0.78, uArrows));
  #include <colorspace_fragment>
}`;

interface Strip { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; u: Record<string, THREE.IUniform> }

/** The way to the destination: one line over the whole map while planning, and a ribbon on the road while travelling. One shader, one draw call at a time. */
export class RouteLine {
  private map: Strip; private road: Strip;
  private path: Path | null = null; private laid = -Infinity; private age = 0; private clock = 0;
  /** Metres along the route where the vehicle is. */
  done = 0;

  constructor(scene: THREE.Scene, private ctx: Pick<Context, 'ground' | 'deck'>) {
    this.map = this.strip(false); this.road = this.strip(true);
    scene.add(this.map.mesh, this.road.mesh);
  }
  private strip(road: boolean): Strip {
    const u = { uWide: { value: 1 }, uLift: road ? { value: 1 } : U.uLift, uRise: { value: road ? 0.1 : 3 }, uColour: { value: new THREE.Color('#1769ff') }, uEdge: { value: new THREE.Color('#ffffff') }, uDone: { value: -10 }, uEnd: { value: 0 }, uClock: { value: 0 }, uArrows: { value: road ? 0.62 : 0 }, uFade: { value: road ? 5 : 0.01 } };
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, depthTest: road, side: THREE.DoubleSide, polygonOffset: road, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    // Over the paint on the road and under the vehicle's own shadow
    mesh.renderOrder = road ? 2 : 40; mesh.frustumCulled = false; mesh.visible = false;
    return { mesh, u };
  }

  /** Shows the whole way on the map. Null takes it away. */
  preview(route: Route | null) {
    this.map.mesh.visible = !!route;
    if (!route) return;
    const p = route.points, x: number[] = [p[0]], y: number[] = [p[1]], run = [0], lift = U.uLift.value || 1;
    let s = 0;
    for (let i = 2; i < p.length; i += 2) {
      s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      if (s - run[run.length - 1] >= 14 || i === p.length - 2) { x.push(p[i]); y.push(p[i + 1]); run.push(s); }
    }
    this.fill(this.map.mesh, x, y, run, x.map((v, i) => this.ctx.ground(v, y[i]) / lift));
    this.map.u.uEnd.value = s + 1e6;
  }
  /** Lays the ribbon on the road for a journey. Null takes it away. */
  lay(route: Route | null, body?: Body) {
    this.path = route && body ? new Path(route, body) : null;
    this.laid = -Infinity; this.done = 0;
    this.road.mesh.visible = !!this.path;
    if (body) this.road.u.uWide.value = Math.max(0.27, body.width * 0.27);
  }
  /** Drawn height of the ground. */
  height(x: number, y: number) { return this.ctx.ground(x, y); }
  /** `far` is the distance of the camera from the middle of the map, or 0 while travelling. */
  update(dt: number, far: number, px: number, at?: { x: number; y: number } | null) {
    if (at && this.path) this.done = this.path.nearest(at.x, at.y, this.done - 80, this.done + 300).s;
    this.clock = (this.clock + dt) % 1000;
    if (far && this.map.mesh.visible) {
      // The same width on the screen from any height, and never thinner than the road
      this.map.u.uWide.value = Math.max(2.5, far * px * 5);
    }
    if (!far) this.map.mesh.visible = false;
    if (!this.path || far) { if (far) this.road.mesh.visible = false; return; }
    this.road.mesh.visible = true;
    this.road.u.uClock.value = this.clock; this.road.u.uDone.value = this.done + 1.5;
    if (Math.abs(this.done - this.laid) < AGAIN && (this.age += dt) < STALE) return;
    this.age = 0;
    const path = this.path, begin = Math.max(0, (this.laid = this.done) - 24), n = Math.min(SPAN, Math.max(2, Math.ceil((path.length - begin) / STEP) + 1)), step = Math.min(STEP, (path.length - begin) / (n - 1)), x: number[] = [], y: number[] = [], run: number[] = [], up: number[] = [];
    for (let i = 0; i < n; i++) { const s = begin + i * step, p = path.at(s); x.push(p.x); y.push(p.y); run.push(s); up.push(path.surface(s, this.ctx)); }
    this.fill(this.road.mesh, x, y, run, up);
    this.road.u.uEnd.value = begin + (n - 1) * step + (begin + AHEAD >= path.length ? 30 : 0);
  }

  private fill(mesh: THREE.Mesh, x: number[], y: number[], run: number[], up: number[]) {
    const n = x.length, position = new Float32Array(n * 6), side = new Float32Array(n * 4), uv = new Float32Array(n * 4), along = new Float32Array(n * 2), index = new Uint32Array((n - 1) * 6);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = x[b] - x[a], dy = y[b] - y[a], l = Math.hypot(dx, dy) || 1;
      for (let k = 0; k < 2; k++) {
        const v = i * 2 + k;
        position.set([x[i], up[i], -y[i]], v * 3);
        // To the right of the way, as x and z
        side.set([dy / l, dx / l], v * 2); uv.set([k ? 1 : -1, 0], v * 2); along[v] = run[i];
      }
      if (i < n - 1) index.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3], i * 6);
    }
    mesh.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('aSide', new THREE.BufferAttribute(side, 2)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aRun', new THREE.BufferAttribute(along, 1));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    mesh.geometry = g;
  }
}
