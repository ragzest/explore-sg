import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BoatKind, Hull } from '../../data/waters';

/** Half length and half beam in metres. The beam leaves a little room for fenders. */
export const HULLS: Record<BoatKind, Hull> = {
  bumboat: { length: 6.4, beam: 1.9 },
  launch: { length: 9.5, beam: 2.8 },
  electric: { length: 3.1, beam: 1.3 },
};

/** Models face -z and float with the waterline at y = 0. */
export interface Boat { root: THREE.Group; lamps: THREE.MeshLambertMaterial[]; stern: number; kind: BoatKind }

const paint = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, ...extra });
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const post = (x: number, z: number, y0: number, y1: number, r = 0.045) => new THREE.CylinderGeometry(r, r, y1 - y0, 6).translate(x, (y0 + y1) / 2, z);

/** One cross-section of a hull: z from the bow, half widths at the rail, chine and keel, and heights of the rail and keel. */
type Station = [z: number, rail: number, chine: number, keel: number, top: number, bottom: number];

/** Skins a hull between stations, as bands that can each take their own colour. */
function hull(stations: Station[], from: number, to: number) {
  const ring = ([z, rail, chine, keel, top, bottom]: Station) => {
    const at = (t: number): [number, number] => t < 0.5 ? [keel + (chine - keel) * t * 2, bottom + (top - bottom) * 0.35 * t * 2] : [chine + (rail - chine) * (t - 0.5) * 2, bottom + (top - bottom) * (0.35 + 0.65 * (t - 0.5) * 2)];
    const steps = [0, 1, 2, 3, 4].map((k) => at(from + (to - from) * k / 4));
    return [...steps.map(([x, y]) => [-x, y, z]).reverse(), ...steps.map(([x, y]) => [x, y, z])];
  };
  const p: number[] = [], ix: number[] = [], n = 10;
  for (const s of stations) for (const q of ring(s)) p.push(...q);
  for (let k = 0; k + 1 < stations.length; k++) for (let i = 0; i < n - 1; i++) {
    if (i === 4 && from > 0) continue; // the gap between the two sides
    const a = k * n + i, b = a + 1, c = a + n, d = b + n;
    ix.push(a, c, b, b, c, d);
  }
  const last = (stations.length - 1) * n;
  for (let i = 0; i < 4; i++) ix.push(last + i, last + n - 1 - i, last + i + 1, last + i + 1, last + n - 1 - i, last + n - 2 - i); // transom
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(flat.getAttribute('position').count * 2), 2));
  return flat;
}
function deck(stations: Station[], drop: number, inset: number) {
  const p: number[] = [], ix: number[] = [];
  for (const [z, rail, , , top] of stations) { const x = Math.max(0, rail - inset); p.push(-x, top - drop, z, x, top - drop, z); }
  for (let k = 0; k + 1 < stations.length; k++) ix.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
  return g;
}

function builder() {
  const root = new THREE.Group(), lamps: THREE.MeshLambertMaterial[] = [];
  const add = (g: THREE.BufferGeometry | THREE.BufferGeometry[], m: THREE.MeshLambertMaterial) => {
    const one = Array.isArray(g) ? mergeGeometries(g.map((q) => { const n = q.index ? q.toNonIndexed() : q; if (!n.getAttribute('uv')) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.getAttribute('position').count * 2), 2)); return n; }))! : g;
    const o = new THREE.Mesh(one, m);
    o.receiveShadow = true; // the soft shade under every craft stands in for a shadow, because the shadow map is only redrawn every dozen metres
    root.add(o);
    return o;
  };
  const lamp = (color: string, glow: string) => { const m = paint(color, { emissive: glow, emissiveIntensity: 0 }); lamps.push(m); return m; };
  return { root, lamps, add, lamp };
}

/** The river bumboat: dark timber hull, red and green trim, painted eyes, tyres for fenders and a lantern-hung canopy. */
function bumboat(): Boat {
  const { root, lamps, add, lamp } = builder();
  const S: Station[] = [
    [-6.4, 0.55, 0.25, 0.05, 1.75, 0.2], [-5.6, 1.15, 0.7, 0.2, 1.5, -0.35], [-4.2, 1.65, 1.3, 0.5, 1.22, -0.6], [-2, 1.88, 1.65, 0.8, 1.02, -0.7],
    [1.5, 1.9, 1.72, 0.85, 0.98, -0.7], [4.4, 1.78, 1.55, 0.7, 1.1, -0.55], [6.2, 1.45, 1.15, 0.45, 1.42, -0.15],
  ];
  add(hull(S, 0, 0.78), paint('#4a3428'));
  add(hull(S, 0.78, 0.9), paint('#c8392b'));
  add(hull(S, 0.9, 1), paint('#2e7d5b'));
  add(deck(S, 0.42, 0.06), lamp('#a9774a', '#33200f'));
  // Bow plate with the eyes that let the boat see its way
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    const disc = (r: number, c: string, z: number) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 18), paint(c)); m.position.z = z; eye.add(m); };
    disc(0.27, '#f6f1e4', 0); disc(0.16, '#1d1a18', 0.012); disc(0.05, '#f6f1e4', 0.024);
    eye.position.set(s * 1.13, 1.0, -5.42); eye.rotation.set(0, s * (Math.PI / 2 + 0.45), 0);
    root.add(eye);
  }
  const wood = lamp('#7b4f30', '#2b170a'), roof = lamp('#a8402f', '#30100a'), trim = paint('#e4b04a');
  // Canopy, gently arched across the beam
  const arch = (w: number, d: number, y: number, z: number, t: number) => {
    const s = new THREE.Shape(); s.moveTo(-w, 0); s.quadraticCurveTo(0, 0.62, w, 0); s.lineTo(w, -t); s.quadraticCurveTo(0, 0.62 - t, -w, -t);
    return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 10 }).translate(0, y, z);
  };
  add(arch(1.95, 7.4, 2.72, -3.1, 0.09), roof);
  add([arch(2, 0.16, 2.74, -3.22, 0.16), arch(2, 0.16, 2.74, 4.26, 0.16)], trim);
  const posts: THREE.BufferGeometry[] = [];
  for (const z of [-3, -1.2, 0.6, 2.4, 4.2]) for (const s of [-1, 1]) posts.push(post(s * 1.7, z, 0.6, 2.7, 0.055));
  posts.push(box(0.09, 0.09, 7.3, -1.7, 1.25, 0.6), box(0.09, 0.09, 7.3, 1.7, 1.25, 0.6));
  add(posts, wood);
  const seats: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) seats.push(box(0.5, 0.1, 6.2, s * 1.35, 0.98, 0), box(0.06, 0.35, 6.2, s * 1.58, 1.2, 0));
  add(seats, lamp('#d9a05b', '#5a3514')); // warmed by the lanterns after dark
  // Helm at the stern
  add([box(1.1, 0.85, 0.45, 0, 1.05, 3.6)], paint('#2e7d5b'));
  add(new THREE.TorusGeometry(0.28, 0.035, 6, 18).rotateX(-0.5).translate(0, 1.62, 3.85), wood);
  const lantern: THREE.BufferGeometry[] = [];
  for (let z = -2.9; z <= 4.2; z += 0.89) for (const s of [-1, 1]) lantern.push(new THREE.SphereGeometry(0.15, 8, 6).scale(1, 1.15, 1).translate(s * 1.92, 2.42, z));
  add(lantern, lamp('#d8321f', '#ff4a22'));
  const tyres: THREE.BufferGeometry[] = [];
  for (const z of [-3.4, -1.2, 1, 3.2]) for (const s of [-1, 1]) tyres.push(new THREE.TorusGeometry(0.27, 0.1, 6, 12).rotateY(Math.PI / 2).translate(s * 1.96, 0.5, z));
  add(tyres, paint('#22211f'));
  add([box(0.2, 0.12, 0.2, 0, 3.12, -3)], lamp('#fff3cf', '#ffe2a0'));
  return { root, lamps, stern: 6, kind: 'bumboat' };
}

/** The island launch: a white two-deck ferry of the kind that runs from Marina South Pier. */
function launch(): Boat {
  const { root, lamps, add, lamp } = builder();
  const S: Station[] = [
    [-9.5, 0.3, 0.12, 0.03, 2.5, 0.5], [-8, 1.5, 0.8, 0.15, 2.2, -0.4], [-5.5, 2.45, 1.8, 0.5, 1.85, -0.9], [-2, 2.75, 2.35, 0.9, 1.6, -1],
    [4, 2.8, 2.45, 1, 1.5, -1], [9.2, 2.6, 2.3, 1, 1.5, -0.7],
  ];
  const white = paint('#f7f7f3'), blue = paint('#1f5f94'), grey = paint('#cfd5d8');
  add(hull(S, 0, 0.6), paint('#8c2f2a'));
  add(hull(S, 0.6, 0.86), blue);
  add(hull(S, 0.86, 1), white);
  add(deck(S, 0.25, 0.05), paint('#b9c3c6'));
  add([box(4.5, 0.75, 10.4, 0, 1.65, 1.6), box(4.7, 0.16, 11.2, 0, 3.75, 1.7), box(2.9, 0.16, 2.9, 0, 5.75, -2.1)], white);
  add([box(4.46, 1.7, 10.3, 0, 2.85, 1.6), box(2.6, 1.0, 2.4, 0, 4.95, -2.1)], lamp('#2d4654', '#ffd89a')); // windows
  const frame: THREE.BufferGeometry[] = [];
  for (let z = -3.6; z <= 6.8; z += 1.3) for (const s of [-1, 1]) frame.push(box(0.1, 1.75, 0.16, s * 2.23, 2.85, z));
  for (const s of [-1, 0, 1]) frame.push(box(0.14, 1.75, 0.1, s * 2.15, 2.85, -3.58));
  frame.push(box(2.7, 0.62, 2.5, 0, 4.12, -2.1));
  for (const x of [-1.3, 1.3]) for (const z of [-3.3, -0.9]) frame.push(box(0.12, 1.1, 0.12, x, 5.1, z));
  add(frame, white);
  const rail: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    for (let z = 0; z <= 7; z += 1.4) rail.push(post(s * 2.25, z, 3.8, 4.75, 0.03));
    rail.push(box(0.05, 0.05, 7.1, s * 2.25, 4.75, 3.5), box(0.05, 0.05, 7.1, s * 2.25, 4.3, 3.5));
    for (let k = 1; k < 3; k++) rail.push(post(s * S[k][1] * 0.93, S[k][0], S[k][4] - 0.1, S[k][4] + 0.8, 0.03));
  }
  rail.push(box(4.5, 0.05, 0.05, 0, 4.75, 7), post(0, -1.6, 5.8, 7.6, 0.05), box(1.5, 0.08, 0.2, 0, 6.5, -1.6));
  add(rail, grey);
  const bench: THREE.BufferGeometry[] = [];
  for (let z = 0.8; z < 6.6; z += 1.1) bench.push(box(3.2, 0.1, 0.42, 0, 4.2, z), box(3.2, 0.42, 0.07, 0, 4.42, z + 0.22));
  add(bench, paint('#e07b39'));
  const tyres: THREE.BufferGeometry[] = [];
  for (const z of [-4, -1, 2, 5, 8]) for (const s of [-1, 1]) tyres.push(new THREE.TorusGeometry(0.32, 0.12, 6, 12).rotateY(Math.PI / 2).translate(s * 2.84, 0.75, z));
  add(tyres, paint('#22211f'));
  add([box(0.22, 0.22, 0.22, 0, 7.65, -1.6)], lamp('#ffffff', '#fff2cc'));
  // Sidelights: red to port, green to starboard
  add([box(0.12, 0.18, 0.3, -1.42, 5.1, -2.9)], lamp('#c3271f', '#ff2a1a'));
  add([box(0.12, 0.18, 0.3, 1.42, 5.1, -2.9)], lamp('#1f9a4b', '#1aff6a'));
  return { root, lamps, stern: 9, kind: 'launch' };
}

/** A small twin-hulled electric boat for the reservoirs, where engines that burn fuel are not allowed near drinking water. */
function electric(): Boat {
  const { root, lamps, add, lamp } = builder();
  const S: Station[] = [[-3.1, 0.06, 0.05, 0.02, 0.62, 0.15], [-2.2, 0.3, 0.26, 0.08, 0.55, -0.22], [0, 0.34, 0.3, 0.12, 0.5, -0.28], [2.9, 0.32, 0.28, 0.12, 0.5, -0.2]];
  const white = paint('#f8f8f4');
  add([-0.92, 0.92].map((x) => hull(S, 0, 1).translate(x, 0, 0)), white);
  add([box(2.3, 0.1, 4.7, 0, 0.55, 0.35)], paint('#9fb0b3'));
  const teal = lamp('#2f9c95', '#0b2a28'), parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) parts.push(box(0.5, 0.36, 2.9, s * 0.82, 0.78, 0.7), box(0.09, 0.36, 2.9, s * 1.09, 1.06, 0.7));
  add(parts, teal);
  add([box(0.85, 0.62, 0.35, 0, 0.9, -1.25)], white);
  add(new THREE.TorusGeometry(0.2, 0.025, 6, 16).rotateX(-0.6).translate(0, 1.32, -1.02), paint('#333a3d'));
  add([-1.5, 2.4].flatMap((z) => [-1, 1].map((s) => post(s * 1.08, z, 0.6, 2.28, 0.035))), paint('#c9d0d2'));
  add([box(2.5, 0.07, 4.4, 0, 2.32, 0.45)], white);
  add([-0.6, 0.6].flatMap((x) => [-0.85, 0.45, 1.75].map((z) => box(1.08, 0.03, 1.18, x, 2.375, z))), paint('#1f3550')); // solar panels
  add([box(0.16, 0.12, 0.16, 0, 2.45, -1.7)], lamp('#ffffff', '#fff2cc'));
  return { root, lamps, stern: 2.8, kind: 'electric' };
}

export const buildBoat = (kind: BoatKind): Boat => ({ bumboat, launch, electric })[kind]();

const TRAIL = 72;
/**
 * Foam left on the water. It is laid in world space, so it bends with the turns the boat has made, and it widens and fades
 * with age. `place` converts a scene position to the drawn height of the water.
 */
export class Wake {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(TRAIL * 6 * 3);
  private info = new Float32Array(TRAIL * 6 * 3);
  private trail: { x: number; z: number; nx: number; nz: number; age: number; power: number; s: number }[] = [];
  private s = 0;
  constructor(private beam: number, private life = 9) {
    const g = new THREE.BufferGeometry(), index: number[] = [];
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aFoam', new THREE.BufferAttribute(this.info, 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i + 1 < TRAIL; i++) for (let k = 0; k < 5; k++) { const a = i * 6 + k, b = a + 6; index.push(a, a + 1, b, b, a + 1, b + 1); }
    g.setIndex(index);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uLight: { value: new THREE.Color('#ffffff') } },
      vertexShader: 'attribute vec3 aFoam; varying vec3 vF; void main(){ vF = aFoam; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uLight; varying vec3 vF;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){
          float a = abs(vF.x), churn = n(vec2(vF.x * 5., vF.y * .9)) * .6 + n(vec2(vF.x * 13., vF.y * 2.3)) * .4;
          float arms = smoothstep(.62, .86, a) * (1. - smoothstep(.9, 1., a));            // the V thrown off the bow
          float wash = (1. - smoothstep(.12, .42, a)) * .85;                              // white water behind the stern
          float foam = max(arms * .8, wash) * smoothstep(.25, .75, churn + vF.z * .35) * vF.z;
          if (foam < .01) discard;
          gl_FragColor = vec4(uLight, foam * .85);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    // Positions are already in the world, wherever this mesh is attached
    this.mesh.matrixAutoUpdate = this.mesh.matrixWorldAutoUpdate = false;
  }
  clear() { this.trail.length = 0; this.mesh.geometry.setDrawRange(0, 0); }
  /** x, z: scene position of the stern. heading: clockwise from north. power: 0 at rest to 1 at full speed. */
  update(dt: number, x: number, z: number, heading: number, power: number, light: THREE.ColorRepresentation, water: (x: number, z: number) => number) {
    const t = this.trail, head = t[0];
    for (const p of t) p.age += dt;
    const far = head ? Math.hypot(x - head.x, z - head.z) : 0;
    if (far > 40) this.clear();
    if (!t.length || far > this.beam * 0.7) {
      this.s += far;
      t.unshift({ x, z, nx: Math.cos(heading), nz: Math.sin(heading), age: 0, power, s: this.s });
    }
    while (t.length > TRAIL - 1 || (t.length && t[t.length - 1].age > this.life)) t.pop();
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uLight.value.set(light);
    const rows = [{ x, z, nx: Math.cos(heading), nz: Math.sin(heading), age: 0, power, s: this.s + far }, ...t];
    rows.forEach((p, i) => {
      const half = this.beam * (0.9 + p.age * (0.55 + p.power * 0.5)), y = water(p.x, p.z) + 0.06, fade = p.power * Math.max(0, 1 - p.age / this.life) ** 1.4;
      for (let k = 0; k < 6; k++) {
        const u = k / 2.5 - 1, o = (i * 6 + k) * 3;
        this.pos[o] = p.x + p.nx * half * u; this.pos[o + 1] = y; this.pos[o + 2] = p.z + p.nz * half * u;
        this.info[o] = u; this.info[o + 1] = p.s; this.info[o + 2] = i === rows.length - 1 ? 0 : fade;
      }
    });
    const g = this.mesh.geometry;
    g.getAttribute('position').needsUpdate = g.getAttribute('aFoam').needsUpdate = true;
    g.setDrawRange(0, Math.max(0, rows.length - 1) * 30);
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
