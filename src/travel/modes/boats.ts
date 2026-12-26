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

/** Seams between planks, grain along them, and stains. A tile is TILE metres wide with eight planks. Only the user's own boat shows it. */
const TILE = 1.2;
type Finish = 'planks' | 'grain' | 'worn';
const pictures: Partial<Record<Finish, THREE.Texture>> = {};
function picture(kind: Finish) {
  if (typeof document === 'undefined') return null;
  const had = pictures[kind]; if (had) return had;
  const c = document.createElement('canvas'), x = c.getContext('2d')!, S = 512;
  c.width = c.height = S;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = kind === 'worn' ? '#f4f4f4' : '#e6e6e6'; x.fillRect(0, 0, S, S);
  if (kind !== 'worn') for (let i = 0; i < 8; i++) {
    const y = (i * S) / 8, h = S / 8, v = kind === 'grain' ? 226 : 196 + rnd() * 59;
    x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, y, S, h);
    for (let k = 0; k < 26; k++) { x.strokeStyle = `rgba(${rnd() < 0.7 ? '40,28,20' : '255,250,240'},${0.05 + rnd() * 0.13})`; x.lineWidth = 0.6 + rnd() * 1.6; const a = y + 3 + rnd() * (h - 6); x.beginPath(); x.moveTo(0, a); x.bezierCurveTo(S / 3, a + rnd() * 6 - 3, (S * 2) / 3, a + rnd() * 6 - 3, S, a); x.stroke(); }
    if (kind === 'grain') continue;
    x.fillStyle = 'rgba(12,8,5,.8)'; x.fillRect(0, y, S, 3); x.fillStyle = 'rgba(255,255,255,.25)'; x.fillRect(0, y + 3, S, 1.5);
    const j = rnd() * S; x.fillStyle = 'rgba(12,8,5,.7)'; x.fillRect(j, y, 2.5, h); for (const d of [-9, 10]) for (const e of [0.28, 0.72]) { x.beginPath(); x.arc(j + d, y + h * e, 2, 0, 7); x.fill(); }
  } else for (let k = 0; k < 90; k++) { const a = rnd() * S, y = rnd() * S, h = 20 + rnd() * 130, g = x.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, `rgba(70,60,50,${0.05 + rnd() * 0.12})`); g.addColorStop(1, 'rgba(70,60,50,0)'); x.fillStyle = g; x.fillRect(a, y, 2 + rnd() * 16, h); }
  if (kind === 'worn') { x.fillStyle = '#f4f4f4'; x.fillRect(0, S - 24, 24, 24); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (pictures[kind] = t);
}
/** Lays the picture over a shape in metres. Wood runs along the longest side of its part; rain leaves streaks on upright faces only. */
function lay(g: THREE.BufferGeometry, wood: boolean) {
  const p = g.getAttribute('position'), uv = new Float32Array(p.count * 2), [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  g.computeBoundingBox(); const size = g.boundingBox!.getSize(c).toArray(), long = size.indexOf(Math.max(...size));
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const face = n.crossVectors(b.sub(a), c.sub(a)).toArray().map(Math.abs), up = face.indexOf(Math.max(...face)), plane = [2, 0, 1].filter((k) => k !== up), [u, v] = plane[1] === long || (!wood && plane[0] === 1) ? [plane[1], plane[0]] : plane;
    for (let k = i; k < i + 3; k++) uv.set(!wood && up === 1 ? [0.01, 0.01] : [p.getComponent(k, u) / TILE, p.getComponent(k, v) / TILE], k * 2);
  }
  return g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
const paint = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, map: picture('worn'), ...extra });
const timber = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => paint(color, { map: picture('planks'), name: 'wood', ...extra });
/** Posts, rails and other single pieces of wood, without seams. */
const stick = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => timber(color, { map: picture('grain'), ...extra });
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const post = (x: number, z: number, y0: number, y1: number, r = 0.045) => new THREE.CylinderGeometry(r, r, y1 - y0, 6).translate(x, (y0 + y1) / 2, z);

/** One cross-section of a hull: z from the bow, half widths at the rail, chine and keel, and heights of the rail and keel. */
type Station = [z: number, rail: number, chine: number, keel: number, top: number, bottom: number];

/** Skins a hull between stations, as bands that can each take their own colour. */
function hull(stations: Station[], from: number, to: number, closed = true) {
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
  if (closed) for (let i = 0; i < 4; i++) ix.push(last + i, last + n - 1 - i, last + i + 1, last + i + 1, last + n - 1 - i, last + n - 2 - i); // transom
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
    const one = mergeGeometries((Array.isArray(g) ? g : [g]).map((q) => { const n = q.index ? q.toNonIndexed() : q; for (const a of Object.keys(n.attributes)) if (a !== 'position' && a !== 'normal') n.deleteAttribute(a); return lay(n, m.name === 'wood'); }))!;
    const o = new THREE.Mesh(one, m);
    o.receiveShadow = true; // the soft shade under every craft stands in for a shadow, because the shadow map is only redrawn every dozen metres
    root.add(o);
    return o;
  };
  const lamp = (color: string, glow: string, make = paint) => { const m = make(color, { emissive: glow, emissiveIntensity: 0 }); lamps.push(m); return m; };
  return { root, lamps, add, lamp };
}

/** A line along both sides of a hull, `t` of the way up, `out` metres off the skin. */
function strake(stations: Station[], t: number, r: number, out = 0) {
  return [-1, 1].map((s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stations.map(([z, rail, chine, keel, top, bottom]) => {
    const x = t < 0.5 ? keel + (chine - keel) * t * 2 : chine + (rail - chine) * (t - 0.5) * 2, y = bottom + (top - bottom) * (t < 0.5 ? 0.7 * t : 0.35 + 0.65 * (t - 0.5) * 2);
    return new THREE.Vector3(s * (x + out), y, z);
  })), 28, r, 5));
}
const tyre = (x: number, y: number, z: number, turn = Math.PI / 2, r = 0.25, w = 0.1) => new THREE.TorusGeometry(r, w, 7, 16).rotateY(turn).translate(x, y, z);
/** A thin rope or rod between two points. */
const rod = (a: [number, number, number], b: [number, number, number], r: number) => { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length(); return new THREE.CylinderGeometry(r, r, l, 5).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(a[0] + (d.x * l) / 2, a[1] + (d.y * l) / 2, a[2] + (d.z * l) / 2); };

/** Simple people for boats that are only seen from a distance, facing the bow: seated on a bench of height `y`, or standing on a deck at `y` with their hands on the wheel. */
function people(add: ReturnType<typeof builder>['add'], who: [x: number, y: number, z: number, steers?: boolean][]) {
  const shirts = ['#d9dcd8', '#3f6a9a', '#c9573f', '#5a8a62', '#e0b64c'], limb = (a: [number, number, number], b: [number, number, number], r: number) => rod(a, b, r), legs: THREE.BufferGeometry[] = [], skin: THREE.BufferGeometry[] = [], hair: THREE.BufferGeometry[] = [], tops = shirts.map((): THREE.BufferGeometry[] => []);
  who.forEach(([x, y, z, steers], i) => {
    const hip = steers ? y + 0.9 : y + 0.13, top = tops[i % shirts.length];
    top.push(new THREE.CapsuleGeometry(0.15, 0.3, 3, 9).scale(1.15, 1, 0.72).translate(x, hip + 0.27, z));
    skin.push(new THREE.SphereGeometry(0.105, 9, 7).scale(0.88, 1.15, 1).translate(x, hip + 0.72, z - 0.01), limb([x, hip + 0.5, z], [x, hip + 0.66, z], 0.05));
    hair.push(new THREE.SphereGeometry(0.113, 9, 5, 0, Math.PI * 2, 0, 1.75).scale(0.9, 1.12, 1).rotateX(0.35).translate(x, hip + 0.74, z + 0.012));
    for (const s of [-1, 1]) {
      const knee: [number, number, number] = steers ? [x + s * 0.1, y + 0.47, z] : [x + s * 0.11, hip + 0.02, z - 0.42], foot: [number, number, number] = [x + s * 0.11, steers ? y + 0.03 : hip - 0.42, steers ? z : z - 0.44];
      legs.push(limb([x + s * 0.09, hip, z], knee, 0.075), limb(knee, foot, 0.055));
      const elbow: [number, number, number] = [x + s * 0.24, hip + 0.22, steers ? z - 0.1 : z - 0.02], hand: [number, number, number] = steers ? [x + s * 0.24, y + 1.02, z - 0.44] : [x + s * 0.1, hip + 0.08, z - 0.28];
      top.push(limb([x + s * 0.18, hip + 0.45, z], elbow, 0.045)); skin.push(limb(elbow, hand, 0.034));
    }
  });
  tops.forEach((t, i) => { if (t.length) add(t, paint(shirts[i])); });
  add(legs, paint('#2d3440')); add(skin, paint('#b98360')); add(hair, paint('#1c1816'));
}

/**
 * The river bumboat, after those that carry visitors past Clarke Quay: black timber hull with a yellow band, a green bow with
 * painted eyes, tyres on ropes, a varnished cabin hung with red lanterns under a pale roof, and an open deck with railings aft.
 */
function bumboat(crew: boolean): Boat {
  const { root, lamps, add, lamp } = builder();
  const S: Station[] = [
    [-6.4, 0.55, 0.25, 0.05, 1.75, 0.2], [-5.6, 1.15, 0.7, 0.2, 1.5, -0.35], [-4.2, 1.65, 1.3, 0.5, 1.22, -0.6], [-2, 1.88, 1.65, 0.8, 1.02, -0.7],
    [1.5, 1.9, 1.72, 0.85, 0.98, -0.7], [4.4, 1.78, 1.55, 0.7, 1.1, -0.55], [6.2, 1.45, 1.15, 0.45, 1.42, -0.15],
  ];
  const wide = (o: number): Station[] => S.slice(0, 3).map(([z, a, b, c, t, u]) => [z - o * 0.3, a + o, b + o, c + o, t, u]);
  const cut = (o: number, back: number): Station[] => { const [a, b, c] = wide(o), k = (back - b[0]) / (c[0] - b[0]); return [a, b, b.map((v, i) => v + (c[i] - v) * k) as Station]; };
  add(hull(S, 0, 0.72), timber('#33251d'));
  add(hull(S, 0.72, 0.94), timber('#e3a51e'));
  add([hull(S, 0.94, 1), ...strake(S, 0.72, 0.035, 0.012), hull(cut(0.012, -4.55), 0.48, 1, false)], paint('#8f1f18'));
  add(hull(cut(0.022, -4.72), 0.54, 0.96, false), paint('#1f7a58'));
  add(strake(S, 1, 0.05), stick('#6b3018'));
  add(deck(S, 0.42, 0.06), lamp('#a27a52', '#2a1a0c', timber));
  // Painted eyes that let the boat see its way
  const eyes = (r: number, off: number) => [-1, 1].map((s) => new THREE.CircleGeometry(r, 20).rotateY(s * (Math.PI / 2 + 0.45)).translate(s * (1.13 + off * 0.9), 1.0, -5.44 - off * 0.43));
  add(eyes(0.27, 0.02), paint('#c22a20')); add(eyes(0.225, 0.03), paint('#f6f1e4')); add([...eyes(0.12, 0.04)], paint('#15120f'));

  // Cabin of varnished timber: panels below, posts, a beam under the eaves with short braces
  const wood = lamp('#8a4322', '#2b1307', stick), posts: THREE.BufferGeometry[] = [], Z0 = -3.1, Z1 = 3.0, side = 1.62;
  for (const s of [-1, 1]) {
    for (let z = Z0; z <= Z1 + 0.01; z += (Z1 - Z0) / 6) posts.push(box(0.085, 1.95, 0.085, s * side, 1.68, z), rod([s * side, 2.35, z + 0.03], [s * side, 2.62, z + 0.3], 0.025), rod([s * side, 2.35, z - 0.03], [s * side, 2.62, z - 0.3], 0.025));
    posts.push(box(0.05, 0.5, Z1 - Z0, s * side, 1.0, (Z0 + Z1) / 2), box(0.11, 0.06, Z1 - Z0 + 0.1, s * side, 1.28, (Z0 + Z1) / 2), box(0.08, 0.16, Z1 - Z0 + 0.1, s * side, 2.62, (Z0 + Z1) / 2));
  }
  for (const z of [Z0, Z1]) posts.push(box(side * 2, 0.14, 0.08, 0, 2.63, z));
  posts.push(box(0.85, 0.5, 0.05, -1.2, 1.0, Z0), box(0.85, 0.5, 0.05, 1.2, 1.0, Z0));
  // Railings round the open deck aft and at the bow
  const rail = (a: [number, number, number], b: [number, number, number], n: number) => { posts.push(rod([a[0], a[1] + 0.62, a[2]], [b[0], b[1] + 0.62, b[2]], 0.035), rod([a[0], a[1] + 0.12, a[2]], [b[0], b[1] + 0.12, b[2]], 0.02)); for (let i = 0; i <= n; i++) { const k = i / n, x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k, z = a[2] + (b[2] - a[2]) * k; posts.push(box(i % 4 ? 0.035 : 0.07, i % 4 ? 0.6 : 0.68, i % 4 ? 0.035 : 0.07, x, y + 0.32, z)); } };
  for (const s of [-1, 1]) { rail([s * 1.7, 0.98, 3.1], [s * 1.6, 1.12, 4.7], 8); rail([s * 1.6, 1.12, 4.7], [s * 1.28, 1.34, 5.95], 6); rail([s * 1.66, 1.04, -3.2], [s * 1.52, 1.2, -4.3], 6); }
  rail([-1.28, 1.34, 5.95], [1.28, 1.34, 5.95], 12);
  add(posts, wood);

  // A low pale roof with a timber edge, a hatch and a lamp
  const arch = (w: number, d: number, y: number, z: number, t: number, h = 0.3) => {
    const s = new THREE.Shape(); s.moveTo(-w, 0); s.quadraticCurveTo(0, h, w, 0); s.lineTo(w, -t); s.quadraticCurveTo(0, h - t, -w, -t);
    return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 10 }).translate(0, y, z);
  };
  add([arch(1.86, 7.0, 2.79, -3.55, 0.05)], lamp('#dfdcd2', '#241a10'));
  add([arch(1.9, 0.09, 2.8, -3.64, 0.13), arch(1.9, 0.09, 2.8, 3.45, 0.13), ...[-1, 1].map((s) => box(0.07, 0.14, 7.1, s * 1.88, 2.74, -0.05)), box(0.95, 0.09, 1.5, 0, 2.99, -0.6), box(0.62, 0.08, 0.62, 0, 2.99, 1.7)], stick('#7a3a1e'));
  add([box(0.8, 0.03, 1.34, 0, 3.05, -0.6)], paint('#c9c6bb'));

  const seats: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) for (let z = -2.55; z < 1.7; z += 0.9) seats.push(box(0.95, 0.07, 0.4, s * 0.98, 0.98, z), box(0.95, 0.42, 0.05, s * 0.98, 1.22, z + 0.21), box(0.06, 0.4, 0.34, s * 0.6, 0.78, z), box(0.06, 0.4, 0.34, s * 1.36, 0.78, z));
  add(seats, lamp('#b06f3a', '#4a2a10', stick)); // warmed by the lanterns after dark
  // Helm: a cupboard with a spoked wheel, a throttle and a stool
  add([box(1.0, 0.8, 0.4, 0, 0.98, 2.42), box(1.08, 0.05, 0.5, 0, 1.4, 2.42), box(0.44, 0.06, 0.4, 0, 1.15, 3.6), post(0, 3.6, 0.6, 1.15, 0.05)], stick('#5d2c17'));
  const spokes = Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return rod([0, 0, 0], [Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0], 0.014).rotateX(-0.3).translate(0, 1.62, 2.72); });
  add([new THREE.TorusGeometry(0.27, 0.022, 7, 26).rotateX(-0.3).translate(0, 1.62, 2.72), new THREE.CylinderGeometry(0.055, 0.055, 0.08, 14).rotateX(Math.PI / 2 - 0.3).translate(0, 1.62, 2.72), ...spokes, rod([0.36, 1.42, 2.4], [0.38, 1.6, 2.32], 0.014), rod([0, 1.62, 2.72], [0, 1.36, 2.56], 0.035)], stick('#a4632f'));

  const bulbs: THREE.BufferGeometry[] = [], caps: THREE.BufferGeometry[] = [];
  for (let z = -3.05; z <= 3.2; z += 0.88) for (const s of [-1, 1]) {
    bulbs.push(new THREE.SphereGeometry(0.15, 10, 7).scale(1, 0.86, 1).translate(s * 1.84, 2.4, z));
    caps.push(new THREE.CylinderGeometry(0.06, 0.06, 0.035, 8).translate(s * 1.84, 2.53, z), new THREE.CylinderGeometry(0.06, 0.06, 0.035, 8).translate(s * 1.84, 2.27, z), rod([s * 1.84, 2.08, z], [s * 1.84, 2.26, z], 0.014), rod([s * 1.84, 2.54, z], [s * 1.84, 2.66, z], 0.006));
  }
  add(bulbs, lamp('#c9261a', '#ff4a22')); add(caps, lamp('#d9a537', '#5a3a08'));

  // Worn tyres along the sides, each on its own rope
  const tyres: THREE.BufferGeometry[] = [tyre(-0.62, 0.98, 6.2, 0), tyre(0.62, 0.98, 6.2, 0), tyre(0, 1.15, -6.42, 0, 0.22)], ropes: THREE.BufferGeometry[] = [];
  for (const [z, x, y] of [[-4.6, 1.62, 0.72], [-3.1, 1.86, 0.5], [-1.4, 1.95, 0.42], [0.3, 1.97, 0.4], [2, 1.96, 0.4], [3.6, 1.88, 0.45], [5.1, 1.72, 0.68]]) for (const s of [-1, 1]) {
    tyres.push(tyre(s * (x + 0.02), y, z, Math.PI / 2 - s * (z < -3.5 ? 0.3 : z > 4 ? -0.16 : 0)));
    ropes.push(rod([s * (x + 0.02), y + 0.25, z - 0.03], [s * (x - 0.04), y + 0.62, z - 0.12], 0.014), rod([s * (x + 0.02), y + 0.25, z + 0.03], [s * (x - 0.04), y + 0.62, z + 0.12], 0.014));
  }
  // A coil of mooring rope at the bow
  for (let i = 0; i < 4; i++) ropes.push(new THREE.TorusGeometry(0.2 - i * 0.012, 0.022, 5, 16).rotateX(Math.PI / 2).translate(0.35, 0.92 + i * 0.038, -4.55));
  add(tyres, paint('#1f1e1d')); add(ropes, paint('#c9b48a'));
  // Life rings on the railing
  const rings = [[-1.02, 5.98, 0], [1.02, 5.98, 0]].map(([x, z, t]) => [x, z, t] as const);
  add(rings.map(([x, z, t]) => tyre(x, 1.68, z, t, 0.21, 0.055)), paint('#e2571c'));
  add(rings.flatMap(([x, z]) => [0, 1, 2, 3].map((k) => new THREE.TorusGeometry(0.21, 0.058, 6, 4, 0.4).rotateZ((k * Math.PI) / 2 + 0.58).translate(x, 1.68, z))), paint('#f2f0ea'));
  add([box(0.16, 0.12, 0.16, 0, 2.99, -3.3), box(0.1, 0.1, 0.1, 0, 2.85, -1.6), box(0.1, 0.1, 0.1, 0, 2.85, 0.8)], lamp('#fff3cf', '#ffe2a0'));
  if (crew) {
    people(add, [[0, 0.62, 3.18, true], [-1.1, 0.98, -2.6], [0.95, 0.98, -1.7], [1.2, 0.98, -0.8], [-0.95, 0.98, 0.1], [-0.8, 0.98, 1]]);
  }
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
  for (let z = 0.8; z < 6.6; z += 1.1) bench.push(box(2.8, 0.36, 0.1, 0, 3.99, z), box(3.2, 0.1, 0.42, 0, 4.2, z), box(3.2, 0.42, 0.07, 0, 4.42, z + 0.22));
  add(bench, paint('#e07b39'));
  const tyres: THREE.BufferGeometry[] = [], ropes: THREE.BufferGeometry[] = [];
  for (const z of [-5.6, -4, -2.2, -0.4, 1.4, 3.2, 5, 6.8, 8.4]) for (const s of [-1, 1]) {
    // As wide as the hull is at this height, a little further out than its skin
    const k = Math.max(1, S.findIndex((q) => q[0] > z)), t = (z - S[k - 1][0]) / (S[k][0] - S[k - 1][0]), [, rail, chine, , top, bottom] = S[k].map((v, i) => S[k - 1][i] + (v - S[k - 1][i]) * t);
    const x = s * (chine + (rail - chine) * Math.max(0, ((0.75 - bottom) / (top - bottom) - 0.35) / 0.65) + 0.1);
    tyres.push(tyre(x, 0.75, z, Math.PI / 2, 0.3, 0.12));
    for (const d of [-1, 1]) ropes.push(rod([x, 1.03, z + d * 0.04], [s * rail, top - 0.02, z + d * 0.16], 0.016));
  }
  add(ropes, paint('#c9b48a'));
  // White line above the blue, ribbed side doors, rubbing strip
  add([...strake(S, 0.86, 0.05, 0.02)], paint('#e8e9e6'));
  add([...strake(S, 0.6, 0.07, 0.03)], paint('#26282a'));
  // Life rafts in their white drums, life rings, air conditioners, a funnel and lockers on the upper deck
  const drum = (x: number, y: number, z: number, r: number, l: number) => new THREE.CylinderGeometry(r, r, l, 14).rotateX(Math.PI / 2).translate(x, y, z);
  add([drum(-1.75, 4.15, 6.2, 0.27, 1.05), drum(1.75, 4.15, 6.2, 0.27, 1.05), box(0.9, 0.36, 0.7, -1.1, 6, -2.2), box(1.5, 0.45, 0.5, 0, 4.05, 0.05), box(0.9, 1.2, 0.7, 0, 1.83, 7.6), box(0.5, 0.12, 0.5, 0, 1.6, -5.6)], white);
  add([drum(-1.75, 4.15, 6.2, 0.28, 0.06), drum(1.75, 4.15, 6.2, 0.28, 0.06), box(0.05, 0.05, 1.2, -1.45, 6.12, -2.2), ...[-1, 1].map((s) => box(0.03, 0.25, 0.55, s * 0.46, 2.1, 7.6))], paint('#3a4146'));
  const rings: [number, number, number][] = [[-2.31, 4.35, 2], [2.31, 4.35, 2], [-2.31, 4.35, 5.2], [2.31, 4.35, 5.2]];
  add(rings.map(([x, y, z]) => tyre(x, y, z, Math.PI / 2, 0.25, 0.06)), paint('#e2571c'));
  // Bollards and anchor gear on the foredeck, and a rail round the bow
  add([...[-1, 1].flatMap((s) => [post(s * 0.8, -7.1, 1.72, 2.45, 0.08), post(s * 2.2, 8.4, 1.2, 1.75, 0.08)]), box(0.4, 0.3, 0.5, 0, 2.1, -7.6), rod([-0.25, 3.15, -9.3], [0.25, 3.15, -9.3], 0.03), ...[-1, 1].flatMap((s) => [rod([s * 0.25, 3.15, -9.3], [s * 1.42, 2.98, -8], 0.03), rod([s * 1.42, 2.98, -8], [s * 2.3, 2.62, -5.5], 0.03), rod([s * 0.25, 2.4, -9.3], [s * 0.25, 3.15, -9.3], 0.03), rod([s * 1.42, 2.1, -8], [s * 1.42, 2.98, -8], 0.03)])], paint('#8d959a'));
  add(tyres, paint('#22211f'));
  add([box(0.22, 0.22, 0.22, 0, 7.65, -1.6)], lamp('#ffffff', '#fff2cc'));
  // Sidelights: red to port, green to starboard
  add([box(0.12, 0.18, 0.3, -1.38, 5.1, -2.9)], lamp('#c3271f', '#ff2a1a'));
  add([box(0.12, 0.18, 0.3, 1.38, 5.1, -2.9)], lamp('#1f9a4b', '#1aff6a'));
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
  add([box(0.85, 0.84, 0.35, 0, 1.01, -1.25)], white);
  add([new THREE.TorusGeometry(0.2, 0.025, 6, 16).rotateX(-0.6).translate(0, 1.58, -1), rod([-0.19, 1.58, -1], [0.19, 1.58, -1], 0.018), rod([0, 1.58, -1], [0, 1.4, -1.16], 0.03)], paint('#333a3d'));
  add([-1.5, 2.4].flatMap((z) => [-1, 1].map((s) => post(s * 1.08, z, 0.6, 2.5, 0.035))), paint('#c9d0d2'));
  add([box(2.5, 0.07, 4.4, 0, 2.54, 0.45)], white);
  add([-0.6, 0.6].flatMap((x) => [-0.85, 0.45, 1.75].map((z) => box(1.08, 0.03, 1.18, x, 2.595, z))), paint('#1f3550')); // solar panels
  // Cushions, hand rails round the deck, the console screen, and the motor on its bracket
  add([-1, 1].flatMap((s) => [-0.25, 0.7, 1.65].map((z) => box(0.46, 0.07, 0.9, s * 0.82, 0.995, z))), paint('#e6e2d4'));
  add([...[-1, 1].flatMap((s) => [rod([s * 1.12, 1.3, -0.85], [s * 1.12, 1.3, 2.4], 0.02), rod([s * 1.1, 1.05, -2], [s * 1.08, 1.05, -1.5], 0.02), rod([s * 1.1, 0.6, -2], [s * 1.1, 1.05, -2], 0.02), rod([s * 0.3, 1.05, -2], [s * 1.1, 1.05, -2], 0.02), rod([s * 0.3, 0.6, -2], [s * 0.3, 1.05, -2], 0.02)]), rod([-1.08, 1.05, 2.62], [1.08, 1.05, 2.62], 0.02), rod([-1.08, 0.6, 2.62], [-1.08, 1.05, 2.62], 0.02), rod([1.08, 0.6, 2.62], [1.08, 1.05, 2.62], 0.02)], paint('#b9c1c4'));
  add([box(0.26, 0.42, 0.3, 0, 0.72, 2.86), post(0, 2.9, -0.35, 0.55, 0.05), box(0.4, 0.2, 0.02, 0, 1.53, -1.3)], paint('#2b3135'));
  add([tyre(0, 0.86, 2.66, 0, 0.17, 0.045)], paint('#e2571c'));
  add([box(0.16, 0.12, 0.16, 0, 2.67, -1.7)], lamp('#ffffff', '#fff2cc'));
  return { root, lamps, stern: 2.8, kind: 'electric' };
}

/** With `crew`, a bumboat carries simple figures. The user's own boat goes without: a full person steers that one. */
export const buildBoat = (kind: BoatKind, crew = false): Boat => ({ bumboat, launch, electric })[kind](crew);

/** Where someone at the wheel stands, on the deck, and the wheel they hold. The electric boat's is small and lies flatter. */
export const HELM: Partial<Record<BoatKind, { feet: [number, number, number]; wheel: [number, number, number]; r: number; lean: number }>> = {
  bumboat: { feet: [0, 0.63, 3.2], wheel: [0, 1.62, 2.72], r: 0.27, lean: 0.3 },
  electric: { feet: [0, 0.6, -0.62], wheel: [0, 1.58, -1], r: 0.2, lean: 0.6 },
};

const TRAIL = 72, HULL = [1, 0.86, 0.62, 0.32];
/**
 * Foam left on the water: crests that spread from the bow in a V, and white churned water behind the propeller that breaks up
 * into patches. It is laid in world space, so it bends with the turns the boat has made, and it widens and fades with age.
 */
export class Wake {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array((TRAIL + 5) * 6 * 3);
  private info = new Float32Array((TRAIL + 5) * 6 * 4);
  private trail: { x: number; z: number; nx: number; nz: number; age: number; power: number; s: number }[] = [];
  private s = 0;
  /** `long`: metres from the stern to the bow. */
  constructor(private beam: number, private long: number, private life = 11) {
    const g = new THREE.BufferGeometry(), index: number[] = [];
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    // Metres to the side, metres along, strength, and metres from the middle to the crest
    g.setAttribute('aFoam', new THREE.BufferAttribute(this.info, 4).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i + 1 < TRAIL + 5; i++) for (let k = 0; k < 5; k++) { const a = i * 6 + k, b = a + 6; index.push(a, a + 1, b, b, a + 1, b + 1); }
    g.setIndex(index);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -12, uniforms: { uLight: { value: new THREE.Color('#ffffff') }, uBeam: { value: beam } },
      vertexShader: 'attribute vec4 aFoam; varying vec4 vF; void main(){ vF = aFoam; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uLight; uniform float uBeam; varying vec4 vF;
        float h(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){
          float side = vF.x, a = abs(side), s = vF.y + 200., power = clamp(vF.z, 0., 1.), out_ = vF.w, w = side + 90.;
          float fine = n(vec2(w * 2.1, s * 1.1)) * .3 + n(vec2(w * 4.7 + s, s * 3.1)) * .3 + n(vec2(w * 10., s * 7. + w)) * .24 + n(vec2(w * 23., s * 19.)) * .16;
          // The V: short oblique crests, one behind the other, thicker close to the bow
          float wide = .4 + .09 * out_, in_ = out_ - a + (n(vec2(s * .5, 3.)) - .5) * wide;
          float crest = smoothstep(0., wide * .5, in_) * (1. - smoothstep(wide * .5, wide * 2.4, in_));
          float broken = smoothstep(.3, .7, n(vec2((s + a * 1.7) * .55, a * .22 + 7.)));
          float arms = crest * mix(1., broken, smoothstep(uBeam * 1.6, uBeam * 4., out_)) * smoothstep(.65 - .25 * power, .83 - .25 * power, fine + .12 * crest);
          // White water behind the stern: solid at first, then lace
          float reach = uBeam * (.62 + .1 * out_) + (n(vec2(s * .35, side > 0. ? 11. : 23.)) - .5) * uBeam * .5;
          float core = 1. - smoothstep(reach * .55, reach, a), patchy = n(vec2(w * .55, s * .22)) * .5 + n(vec2(w * .9 + 5., s * .5)) * .5, cut = mix(.8, .37, power) + (patchy - .5) * .55;
          float wash = core * smoothstep(cut, cut + .2, fine);
          float milky = core * .34 * power * (.6 + .6 * patchy);                                                // air still under the surface
          float foam = max(max(arms * .9, wash * .9) * smoothstep(0., .35, power), milky);
          if (foam < .01) discard;
          gl_FragColor = vec4(uLight * mix(vec3(.78, .92, .9), vec3(1.), smoothstep(.2, .6, foam)), foam);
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
    const t = this.trail, head = t[0], nx = Math.cos(heading), nz = Math.sin(heading);
    for (const p of t) p.age += dt;
    const far = head ? Math.hypot(x - head.x, z - head.z) : 0;
    if (far > 40) this.clear();
    if (!t.length || far > this.beam * 0.7) {
      this.s += far;
      t.unshift({ x, z, nx, nz, age: 0, power, s: this.s });
    }
    while (t.length > TRAIL - 1 || (t.length && t[t.length - 1].age > this.life)) t.pop();
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uLight.value.set(light);
    const now = this.s + far, stern = { x, z, nx, nz, age: 0, power, s: now };
    // The crests begin at the bow, so a few rows lie beside the hull
    const rows = [...HULL.map((k) => ({ ...stern, x: x + nz * this.long * k, z: z - nx * this.long * k, s: now + this.long * k })), stern, ...t];
    rows.forEach((p, i) => {
      const behind = now + this.long - p.s, half = this.beam * (1 - Math.exp(-behind / (this.beam * 1.3))) + behind * 0.2, y = water(p.x, p.z) + 0.06, fade = p.power * Math.max(0, 1 - p.age / this.life) ** 1.2;
      for (let k = 0; k < 6; k++) {
        const u = k / 2.5 - 1, o = i * 6 + k;
        this.pos[o * 3] = p.x + p.nx * half * u; this.pos[o * 3 + 1] = y; this.pos[o * 3 + 2] = p.z + p.nz * half * u;
        this.info[o * 4] = half * u; this.info[o * 4 + 1] = p.s; this.info[o * 4 + 2] = i === rows.length - 1 || !i ? 0 : fade; this.info[o * 4 + 3] = half;
      }
    });
    const g = this.mesh.geometry;
    g.getAttribute('position').needsUpdate = g.getAttribute('aFoam').needsUpdate = true;
    g.setDrawRange(0, Math.max(0, rows.length - 1) * 30);
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
