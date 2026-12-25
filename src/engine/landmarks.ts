import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Landmark } from '../data/schema';
import { U } from './materials';

/**
 * Hand-made models for the places everyone looks for. Positions and outlines come from OpenStreetMap;
 * shapes are stylised. Local axes: x east, y up, z south, origin at the landmark's centre.
 */
const mat = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const M = {
  white: mat('#f7f4ec'), stone: mat('#e2dbcd'), glass: mat('#a9d3dc', { emissive: '#ffcf87', emissiveIntensity: 0 }),
  dark: mat('#5b6670'), green: mat('#8fc276'), wood: mat('#c99f6b'), pool: mat('#56cfe0', { emissive: '#3fb8d0', emissiveIntensity: 0.25 }),
  steel: mat('#cfd6da'), trunk: mat('#8c5a86', { emissive: '#c04fd8', emissiveIntensity: 0 }), canopy: mat('#a5679d', { emissive: '#e070ff', emissiveIntensity: 0 }),
  gold: mat('#d8b365', { emissive: '#ffb84a', emissiveIntensity: 0 }), rib: new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }),
};
/** Eased by the engine so landmarks light up after dark. */
export function lightLandmarks(night: number) {
  M.glass.emissiveIntensity = night * 0.55; M.trunk.emissiveIntensity = night * 0.55; M.canopy.emissiveIntensity = night * 0.9; M.gold.emissiveIntensity = night * 0.6;
}

type Ring = [number, number][];
const localRing = (l: Landmark, i: number): Ring => {
  const r = l.shapes[i].ring, out: Ring = [];
  for (let k = 0; k < r.length; k += 2) out.push([r[k] - l.x, -(r[k + 1] - l.y)]);
  return out;
};
const middle = (r: Ring): [number, number] => {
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
function loft(ring: Ring, steps: number[][], flat = false): THREE.BufferGeometry {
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
const dome = (h: number, n = 9, squash = 0.5) => Array.from({ length: n }, (_, i) => { const a = (i / n) * (Math.PI / 2); return [Math.sin(a) * h, Math.cos(a) ** squash]; });

function ribs(ring: Ring, steps: number[][], every = 1): THREE.LineSegments {
  const [cx, cz] = middle(ring), p: number[] = [];
  const at = (s: number[], [x, z]: [number, number]) => [cx + (x - cx) * s[1] * 1.004, s[0] + 0.2, cz + (z - cz) * s[1] * 1.004];
  for (let i = 0; i < ring.length; i += every) for (let k = 0; k + 1 < steps.length; k++) p.push(...at(steps[k], ring[i]), ...at(steps[k + 1], ring[i]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return new THREE.LineSegments(g, M.rib);
}

const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };
/** Footprint rings arrive either way round; lofts need them clockwise in x/z so normals face out. */
const oriented = (r: Ring) => {
  let a = 0;
  for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a > 0 ? [...r].reverse() : r;
};
function strut(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 6) {
  const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const BUILD: Record<string, (l: Landmark, g: THREE.Group) => ((t: number) => void) | void> = {
  mbs(l, g) {
    const deck = oriented(localRing(l, 3));
    for (let i = 0; i < 3; i++) {
      const ring = oriented(localRing(l, i)), [cx, cz] = middle(ring);
      const c: Ring = resample(ring, 40);
      // Two slabs that lean together: wide at the base, joined from about a third of the way up
      const steps = [[0, 1.26], [20, 1.17], [45, 1.08], [75, 1.0], [130, 0.97], [193, 0.97]];
      g.add(mesh(loft(c, steps, true), M.white));
      const floors: number[] = [];
      for (let y = 6; y < 190; y += 7) {
        const s = steps.findIndex((q) => q[0] >= y), a = steps[s - 1], b = steps[s], f = (y - a[0]) / (b[0] - a[0]), k = (a[1] + (b[1] - a[1]) * f) * 1.006;
        for (let j = 0; j < c.length; j++) {
          const p = c[j], q = c[(j + 1) % c.length];
          floors.push(cx + (p[0] - cx) * k, y, cz + (p[1] - cz) * k, cx + (q[0] - cx) * k, y, cz + (q[1] - cz) * k);
        }
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(floors, 3));
      g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#8fb0bb', transparent: true, opacity: 0.75 })));
    }
    g.add(mesh(loft(deck, [[193, 0.9], [197, 0.985], [204, 1], [206, 0.99]], true), M.stone));
    g.add(mesh(loft(deck, [[206, 0.86], [206.6, 0.86]]), M.green));
    const [a, b] = [middle(localRing(l, 0)), middle(localRing(l, 1))];
    const pool = new THREE.BoxGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.15, 1.2, 9).rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0]));
    g.add(mesh(pool.translate((a[0] + b[0]) / 2, 207, (a[1] + b[1]) / 2), M.pool));
  },
  artscience(_, g) {
    const petals: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3, H = 26 + 30 * (0.5 + 0.5 * Math.cos(a - 2.4)), R = 24 + H * 0.28, p: number[] = [], ix: number[] = [];
      const S = 10;
      for (let k = 0; k <= S; k++) {
        const t = k / S, r = 5 + R * Math.sin(t * 1.45), y = 5 + H * t ** 1.8, w = 3 + 6.4 * Math.sin(Math.min(1, t * 1.15) * 1.7), th = 6 * (1 - t) + 1.5;
        for (const [side, dy] of [[-w, 0], [0, -th], [w, 0], [0, th * 0.35]]) p.push(Math.cos(a) * r - Math.sin(a) * side, y + dy, Math.sin(a) * r + Math.cos(a) * side);
        if (k) for (let q = 0; q < 4; q++) { const o = (k - 1) * 4, n = (q + 1) % 4; ix.push(o + q, o + q + 4, o + n, o + n, o + q + 4, o + n + 4); }
      }
      ix.push(S * 4, S * 4 + 2, S * 4 + 1, S * 4, S * 4 + 3, S * 4 + 2);
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setIndex(ix);
      petals.push(q);
    }
    const all = mergeGeometries(petals).toNonIndexed();
    all.computeVertexNormals();
    g.add(mesh(all, mat('#fbf9f4', { side: THREE.DoubleSide })), mesh(new THREE.CylinderGeometry(9, 14, 8, 20).translate(0, 4, 0), M.steel));
  },
  flyer(_, g) {
    const wheel = new THREE.Group(), R = 75, spokes: number[] = [], caps: THREE.BufferGeometry[] = [];
    wheel.add(mesh(new THREE.TorusGeometry(R, 1.5, 6, 84), M.white));
    wheel.add(mesh(new THREE.TorusGeometry(R - 5, 0.7, 5, 84), M.steel));
    wheel.add(mesh(new THREE.CylinderGeometry(3, 3, 14, 14).rotateX(Math.PI / 2), M.dark));
    for (let i = 0; i < 56; i++) { const a = (i / 56) * Math.PI * 2; spokes.push(0, 0, i % 2 ? 5 : -5, Math.cos(a) * R, Math.sin(a) * R, 0); }
    for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; caps.push(new THREE.CapsuleGeometry(2.1, 3.6, 3, 8).rotateX(Math.PI / 2).translate(Math.cos(a) * (R + 4), Math.sin(a) * (R + 4), 0)); }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(spokes, 3));
    wheel.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: '#eef3f4', transparent: true, opacity: 0.65 })), mesh(mergeGeometries(caps), M.glass));
    wheel.position.y = 86;
    const stand = new THREE.Group();
    const legs = [-1, 1].flatMap((s) => [-1, 1].map((q) => strut(v(q * 34, 8, s * 24), v(0, 86, s * 6), 1.6)));
    stand.add(wheel, mesh(mergeGeometries(legs), M.white), mesh(new THREE.CylinderGeometry(50, 56, 12, 40).translate(0, 6, 0), M.stone), mesh(new THREE.CylinderGeometry(34, 44, 5, 40).translate(0, 14, 0), M.glass));
    stand.rotation.y = (38 * Math.PI) / 180;
    g.add(stand);
    return (t) => { wheel.rotation.z = t * 0.03; };
  },
  flowerdome: (l, g) => shell(l, g, l.height, M.glass, 0.62),
  cloudforest: (l, g) => shell(l, g, l.height, M.glass, 0.8),
  jewel(l, g) {
    const r = resample(oriented(localRing(l, 0)), 72), steps = [...dome(l.height, 8, 0.62).slice(0, 7), [l.height * 0.9, 0.16], [l.height * 0.66, 0.05]];
    g.add(mesh(loft(r, steps), M.glass), ribs(r, steps, 2));
    g.add(mesh(new THREE.CylinderGeometry(5, 3, 20, 16, 1, true).translate(0, l.height * 0.66, 0), M.pool));
    g.add(mesh(new THREE.TorusGeometry(15, 1.2, 6, 40).rotateX(Math.PI / 2).translate(0, l.height * 0.93, 0), M.white));
  },
  stadium(l, g) {
    const r = resample(oriented(localRing(l, 0)), 80), steps = dome(l.height, 10, 0.62);
    g.add(mesh(loft(r, steps), M.white), ribs(r, steps, 2));
    g.add(mesh(new THREE.CylinderGeometry(58, 66, 3, 48).scale(1.12, 1, 0.8).rotateY(0.72).translate(0, l.height * 0.985, 0), M.glass));
  },
  esplanade(l, g) {
    for (let i = 0; i < 2; i++) {
      const r = resample(oriented(localRing(l, i)), 44), steps = dome(l.height, 9, 0.62), [cx, cz] = middle(r), spikes: THREE.BufferGeometry[] = [];
      g.add(mesh(loft(r, steps), M.glass));
      for (let k = 1; k < 8; k++) for (let j = k % 2; j < r.length; j += 2) {
        const [y, s] = steps[k], x = cx + (r[j][0] - cx) * s, z = cz + (r[j][1] - cz) * s;
        spikes.push(new THREE.ConeGeometry(2.5, 3.2, 3).rotateX(Math.PI / 2.6).rotateY(Math.atan2(r[j][0] - cx, r[j][1] - cz)).translate(x, y + 1, z));
      }
      g.add(mesh(mergeGeometries(spikes), M.gold));
    }
  },
  supertrees(l, g) {
    const trunks: THREE.BufferGeometry[] = [], crowns: THREE.BufferGeometry[] = [], arms: THREE.BufferGeometry[] = [];
    l.shapes.forEach((s, i) => {
      const [x, z] = middle(localRing(l, i)), h = Math.max(s.h, 22), R = h * 0.36;
      trunks.push(new THREE.LatheGeometry([[2.8, 0], [2.1, h * 0.35], [2.2, h * 0.65], [3.6, h * 0.82], [6, h * 0.92]].map(([a, b]) => new THREE.Vector2(a, b)), 12).translate(x, 0, z));
      crowns.push(new THREE.TorusGeometry(R, 0.55, 5, 30).rotateX(Math.PI / 2).translate(x, h, z), new THREE.TorusGeometry(R * 0.68, 0.4, 5, 26).rotateX(Math.PI / 2).translate(x, h * 0.965, z));
      for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; arms.push(strut(v(x + Math.cos(a) * 2.6, h * 0.72, z + Math.sin(a) * 2.6), v(x + Math.cos(a) * R, h, z + Math.sin(a) * R), 0.34, 4)); }
    });
    g.add(mesh(mergeGeometries(trunks), M.trunk), mesh(mergeGeometries([...crowns, ...arms]), M.canopy));
    const [a, b] = [middle(localRing(l, 3)), middle(localRing(l, 8))];
    g.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(v(a[0], 22, a[1]), v((a[0] + b[0]) / 2 + 22, 22, (a[1] + b[1]) / 2), v(b[0], 22, b[1])), 30, 1, 5), M.gold));
  },
  merlion(_, g) {
    const s = new THREE.Group();
    const body = new THREE.LatheGeometry([[2.6, 0], [2.9, 1], [2.2, 2.6], [1.7, 4], [1.9, 5.2], [1.3, 6.4]].map(([a, b]) => new THREE.Vector2(a, b)), 14);
    s.add(mesh(body, M.white), mesh(new THREE.IcosahedronGeometry(2, 1).scale(1, 1.05, 1).translate(0, 6.7, 0), M.white), mesh(new THREE.BoxGeometry(1.5, 1.2, 1.4).translate(1.8, 6.3, 0), M.white));
    s.add(mesh(new THREE.CylinderGeometry(4.5, 5, 1.4, 20).translate(0, -0.2, 0), M.stone), mesh(new THREE.TorusGeometry(2.3, 0.5, 5, 9).rotateY(Math.PI / 2).translate(-0.1, 6.8, 0), M.white));
    s.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(v(2.4, 6.2, 0), v(7.5, 7.2, 0), v(9.5, 0, 0)), 14, 0.38, 6), M.pool));
    s.scale.setScalar(1.9); // Slightly larger than life, or it would vanish beside the towers
    s.position.y = 1;
    g.add(s);
  },
  barrage(l, g) {
    const r = oriented(localRing(l, 0));
    g.add(mesh(loft(r, [[0, 1], [9, 0.99]], true), M.stone), mesh(loft(r, [[9, 0.97], [10.5, 0.93], [12, 0.6]]), M.green));
  },
  helix(l, g) {
    const c = new THREE.CatmullRomCurve3((l.path ?? []).map(([x, y]) => v(x - l.x, 7, -(y - l.y)))), N = 260, a: THREE.Vector3[] = [], b: THREE.Vector3[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = c.getPointAt(t), d = c.getTangentAt(t), w = t * Math.PI * 22, side = v(-d.z, 0, d.x);
      const at = (o: number, r: number) => p.clone().addScaledVector(side, Math.cos(w + o) * r).add(v(0, Math.sin(w + o) * r + 3, 0));
      a.push(at(0, 5)); b.push(at(Math.PI * 0.8, 4.3));
    }
    for (const q of [a, b]) g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 420, 0.5, 5), M.steel));
    const deck = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.4, -3), new THREE.Vector2(0.4, -3), new THREE.Vector2(0.4, 3), new THREE.Vector2(-0.4, 3)]), { steps: 60, extrudePath: c, bevelEnabled: false });
    g.add(mesh(deck, M.wood));
  },
};
function shell(l: Landmark, g: THREE.Group, h: number, m: THREE.Material, squash: number) {
  const r = resample(oriented(localRing(l, 0)), 48), steps = dome(h, 9, squash);
  g.add(mesh(loft(r, steps), m), ribs(r, steps, 2));
}

export function buildLandmarks(list: Landmark[], land: (x: number, y: number) => number) {
  const root = new THREE.Group(), ticks: ((t: number) => void)[] = [];
  for (const l of list) {
    const g = new THREE.Group();
    const tick = BUILD[l.id]?.(l, g);
    if (tick) ticks.push(tick);
    g.position.set(l.x, 0, -l.y);
    g.userData.landmark = l.id;
    g.userData.land = land(l.x, l.y);
    root.add(g);
  }
  return { root, tick: () => ticks.forEach((f) => f(U.uTime.value)) };
}
