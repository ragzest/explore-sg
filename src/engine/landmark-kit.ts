import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Landmark } from '../data/schema';
import { boxOf } from './solids';

/** Shared materials and shape helpers for the hand-made landmark models. */
export const mat = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
function slanted(m: THREE.MeshPhongMaterial) {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
      float slant = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 1.7);
      diffuseColor.a = mix(opacity, 0.92, slant); outgoingLight *= 0.75 + 0.75 * slant;
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'slanted-glass';
  return m;
}
export const M = {
  white: mat('#f7f4ec'), stone: mat('#e2dbcd'), glass: mat('#a9d3dc', { emissive: '#ffcf87', emissiveIntensity: 0 }),
  dark: mat('#5b6670'), green: mat('#8fc276'), wood: mat('#c99f6b'), pool: mat('#56cfe0', { emissive: '#3fb8d0', emissiveIntensity: 0.25 }),
  steel: mat('#cfd6da'),
  paint: new THREE.MeshLambertMaterial({ vertexColors: true }),
  rooms: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#ffc983', emissiveIntensity: 0 }), palm: mat('#5f8f45', { side: THREE.DoubleSide }), spray: mat('#f4fafc', { transparent: true, opacity: 0.66, emissive: '#dcebf0', emissiveIntensity: 0.42 }),
  fall: mat('#ffffff', { side: THREE.DoubleSide, emissive: '#cfe6f0', emissiveIntensity: 0.55 }),
  flood: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#fff0d2', emissiveIntensity: 0 }),
  veil: mat('#a9d3dc', { transparent: true, opacity: 0.42, depthWrite: false, emissive: '#ffcf87', emissiveIntensity: 0 }),
  vault: mat('#9cc6d1', { transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, emissive: '#ffcf87', emissiveIntensity: 0 }),
  /** Coated glass: clear when you look straight through it, a mirror of the sky at a slant. */
  silver: slanted(new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: 0.34, shininess: 60, specular: '#b9c8d0', emissive: '#ffcf87', emissiveIntensity: 0 })),
  shade: mat('#b3aa98', { side: THREE.DoubleSide }), dusk: mat('#6f8e97', { emissive: '#ffc06a', emissiveIntensity: 0 }), pillow: mat('#cfe3ea', { side: THREE.DoubleSide, emissive: '#e8f2ff', emissiveIntensity: 0 }),
  petal: mat('#ffffff', { vertexColors: true, side: THREE.DoubleSide, emissive: '#fff0d2', emissiveIntensity: 0 }), skylight: mat('#7fa6b4', { side: THREE.DoubleSide, emissive: '#ffd9a0', emissiveIntensity: 0 }),
  seam: new THREE.LineBasicMaterial({ color: '#8f9294', transparent: true, opacity: 0.45 }),
  cable: new THREE.LineBasicMaterial({ color: '#eef3f4', transparent: true, opacity: 0.6 }),
  gold: mat('#d8b365', { emissive: '#ffb84a', emissiveIntensity: 0 }), rib: new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }),
};

export type Ring = [number, number][];
export const localRing = (l: Landmark, i: number): Ring => {
  const r = l.shapes[i].ring, out: Ring = [];
  for (let k = 0; k < r.length; k += 2) out.push([r[k] - l.x, -(r[k + 1] - l.y)]);
  return out;
};
export const middle = (r: Ring): [number, number] => {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return [(x0 + x1) / 2, (z0 + z1) / 2];
};
/** Even spacing along a ring, so lofted shells and ribs look regular. */
export function resample(r: Ring, n: number): Ring {
  const d = [0];
  for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; d.push(d[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const total = d[r.length], out: Ring = [];
  for (let k = 0, i = 0; k < n; k++) {
    const t = (k / n) * total;
    while (d[i + 1] < t) i++;
    const a = r[i], b = r[(i + 1) % r.length], f = (t - d[i]) / (d[i + 1] - d[i] || 1);
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}

/** Stacks scaled copies of a footprint. Each step is [height, scale] or [height, scale, dx, dz]. */
export function loft(ring: Ring, steps: number[][], flat = false): THREE.BufferGeometry {
  const [cx, cz] = middle(ring), n = ring.length, p: number[] = [], ix: number[] = [];
  for (const [y, s, dx = 0, dz = 0] of steps) for (const [x, z] of ring) p.push(cx + (x - cx) * s + dx, y, cz + (z - cz) * s + dz);
  for (let k = 0; k + 1 < steps.length; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = k * n + i, b = k * n + j, c = a + n, d = b + n;
    ix.push(a, b, d, a, d, c);
  }
  const top = p.length / 3, last = steps[steps.length - 1];
  p.push(cx + (last[2] ?? 0), last[0], cz + (last[3] ?? 0));
  for (let i = 0; i < n; i++) ix.push((steps.length - 1) * n + i, (steps.length - 1) * n + ((i + 1) % n), top);
  let g: THREE.BufferGeometry = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  if (flat) g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}
export const dome = (h: number, n = 9, squash = 0.5) => Array.from({ length: n }, (_, i) => { const a = (i / n) * (Math.PI / 2); return [Math.sin(a) * h, Math.cos(a) ** squash]; });

export const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };
/** Footprint rings arrive either way round; lofts need them clockwise in x/z so normals face out. */
export const oriented = (r: Ring) => {
  let a = 0;
  for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a > 0 ? [...r].reverse() : r;
};
export function strut(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 6) {
  const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
export const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A thin three-sided rod through some points. */
export function rod(p: THREE.Vector3[], r: number, closed = false, sides = 3) {
  const pos: number[] = [], ix: number[] = [], n = p.length, t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  p.forEach((q, i) => {
    t.subVectors(p[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], p[closed ? (i + n - 1) % n : Math.max(0, i - 1)]).normalize();
    a.set(0, 1, 0); if (Math.abs(t.y) > 0.9) a.set(1, 0, 0);
    a.cross(t).normalize(); b.crossVectors(t, a);
    for (let k = 0; k < sides; k++) { const w = (k / sides) * Math.PI * 2, c = Math.cos(w) * r, s = Math.sin(w) * r; pos.push(q.x + a.x * c + b.x * s, q.y + a.y * c + b.y * s, q.z + a.z * c + b.z * s); }
    if (closed || i + 1 < n) for (let k = 0; k < sides; k++) { const o = i * sides, m = ((i + 1) % n) * sides, l = (k + 1) % sides; ix.push(o + k, o + l, m + l, o + k, m + l, m + k); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals();
  return g;
}

/** Triangles of coated glass, each a slightly different silver-blue. `facets` holds nine numbers a triangle. */
export function panes(facets: number[]) {
  const g = new THREE.BufferGeometry(), rgb: number[] = [], c = new THREE.Color();
  for (let i = 0; i < facets.length / 9; i++) { c.set(['#8fb0be', '#7fa3b3', '#a3bfcb', '#7398a9', '#88aab9'][(i * 7 + (i >> 3) * 3) % 5]); for (let k = 0; k < 3; k++) rgb.push(c.r, c.g, c.b); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(facets, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3)); g.computeVertexNormals();
  const o = mesh(g, M.silver); o.castShadow = false; o.renderOrder = 2;
  return o;
}
/** A rounded, uneven clump of leaves, 80 triangles. */
export function bush(size: number, seed: number) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = size * (1 + 0.2 * Math.sin(x * 5.1 + seed) + 0.16 * Math.sin(y * 6.3 + z * 4.7 + seed * 2.3));
    p.setXYZ(i, x * k, y * k * 0.85, z * k); n.setXYZ(i, x, y, z);
  }
  return g;
}

/** Collects painted shapes into a single mesh, so a detailed model still costs one draw call. */
export class Pile {
  private list: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, color: string) {
    const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new THREE.Color(color), rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(rgb, i * 3);
    for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
    if (!q.attributes.normal) q.computeVertexNormals();
    q.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    this.list.push(q);
    return this;
  }
  /** Takes in shapes that another pile has painted already, such as a copy that was turned. */
  keep(painted: THREE.BufferGeometry) { this.list.push(painted); return this; }
  /** A box centred on (x, z), standing on y. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: string) { return this.add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color); }
  /** A turned shape: [radius, height] pairs from the bottom up. */
  lathe(x: number, y: number, z: number, pts: number[][], color: string, sides = 20) { return this.add(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), sides).translate(x, y, z), color); }
  /** A row of round columns along x, with a beam on top. */
  columns(x0: number, x1: number, y: number, z: number, h: number, n: number, r: number, color: string) {
    for (let i = 0; i < n; i++) {
      const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
      this.add(new THREE.CylinderGeometry(r * 0.86, r, h - r, 10).translate(x, y + (h - r) / 2, z), color).box(x, y + h - r, z, r * 2.5, r, r * 2.5, color);
    }
    return this.box((x0 + x1) / 2, y + h, z, x1 - x0 + r, r * 2.4, r * 3, color);
  }
  /** A gabled prism whose triangle faces z. */
  gable(x: number, y: number, z: number, w: number, h: number, d: number, color: string) {
    const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
    return this.add(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(x, y, z - d / 2), color);
  }
  geometry() { return mergeGeometries(this.list); }
  mesh() { return mesh(this.geometry(), M.paint); }
}

export interface Frame { group: THREE.Group; /** Half the width across the front. */ w: number; /** Half the depth. */ d: number; h: number }
/** Axes lined up with a building: +z out of its front, +x along it. `front` is a hint (east, north); the nearest side of the outline's box wins. */
export function frame(l: Landmark, i = 0, front = l.front ?? [0, -1]): Frame {
  const r = l.shapes[i].ring, b = boxOf(r, r.length / 2), hint = Math.atan2(front[1], front[0]);
  const turn = Math.round((hint - b.angle) / (Math.PI / 2)), a = b.angle + turn * (Math.PI / 2), group = new THREE.Group();
  group.position.set(b.x - l.x, 0, -(b.y - l.y));
  group.rotation.y = a + Math.PI / 2; // (east, north) at angle a is (cos a, -sin a) in x/z
  return { group, w: turn % 2 ? b.w : b.d, d: turn % 2 ? b.d : b.w, h: l.shapes[i].h };
}

export type V = [number, number, number];
/** Paints four-sided faces with their own corners, so that every edge stays sharp. */
export function faces(p: Pile, quads: V[][], color: string) {
  const at: number[] = [];
  for (const [a, b, c, d] of quads) at.push(...a, ...b, ...c, ...a, ...c, ...d);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  p.add(g, color);
}
/** A straight bar of w by h between two points. */
export function bar(p: Pile, a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, color: string) {
  const d = b.clone().sub(a), flat = Math.hypot(d.x, d.z), g = new THREE.BoxGeometry(d.length(), h, w);
  g.rotateZ(Math.atan2(d.y, flat)).rotateY(-Math.atan2(d.z, d.x));
  p.add(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color);
}
