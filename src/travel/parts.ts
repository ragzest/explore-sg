import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Small helpers for building craft out of a few shapes. */
export const paint = (color: string, extra: Partial<THREE.MeshPhongMaterialParameters> = {}) => new THREE.MeshPhongMaterial({ color, shininess: 20, specular: '#222222', ...extra });
export const glow = (color: string, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false });

export function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
  return o;
}
export const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);

/** A round bar between two points. */
export function bar(a: THREE.Vector3Like, b: THREE.Vector3Like, r: number, m: THREE.Material, r2 = r) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, 1, r > 0.012 ? 16 : 8), m);
  span(o, a, b);
  return o;
}
const A = new THREE.Vector3(), B = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** Stretches a unit-length bar so it runs from a to b. */
export function span(o: THREE.Object3D, a: THREE.Vector3Like, b: THREE.Vector3Like) {
  A.copy(a as THREE.Vector3); B.copy(b as THREE.Vector3);
  o.position.copy(A).add(B).multiplyScalar(0.5);
  B.sub(A); o.scale.y = B.length() || 1e-3;
  o.quaternion.setFromUnitVectors(UP, B.normalize());
}

/** Side profile (z forward, y up) pulled out to a width, with softened edges. */
export function hull(points: [number, number][], width: number, bevel: number, m: THREE.Material) {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(Math.PI / 2); // z of the profile now points to -z
  return new THREE.Mesh(g, m);
}

/** Number plate or sign. */
export function plate(text: string, w: number, h: number, fg = '#ffffff', bg = '#111111') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = Math.round((256 * h) / w);
  const x = c.getContext('2d')!;
  x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = fg; x.font = `700 ${c.height * 0.74}px "Helvetica Neue", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 128, c.height * 0.54, 236);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
}

/** Pool of light on the road ahead, shown after dark. Cheaper than a real spotlight and never recompiles the city. */
export function beam(width: number, length: number, colour = '#ffe6b0') {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const x = c.getContext('2d')!, img = x.createImageData(64, 128);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 64; i++) {
    const d = 1 - j / 127, u = (i - 31.5) / 31.5, spread = 0.25 + 0.75 * d;
    const v = Math.max(0, 1 - (u / spread) ** 2) ** 1.5 * Math.min(1, d * 7) * (1 - d) ** 1.1;
    img.data.set([255, 255, 255, v * 255], (j * 64 + i) * 4);
  }
  x.putImageData(img, 0, 0);
  const o = new THREE.Mesh(new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: colour, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -60, blending: THREE.AdditiveBlending, opacity: 0 }));
  o.renderOrder = 1; o.position.set(0, 0.07, -length / 2);
  return o;
}

/** Smooth skin over a row of rings that all have the same number of points. `closed` joins each ring end to end, `caps` fills the two ends. */
export function loft(rings: [number, number, number][][], m: THREE.Material, { closed = false, caps = true } = {}) {
  const n = rings[0].length, pos = rings.flat(2), at: number[] = [], span = closed ? n : n - 1;
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < span; i++) {
    const a = r * n + i, b = r * n + ((i + 1) % n);
    at.push(a, b, a + n, b, b + n, a + n);
  }
  if (caps) for (const [r, flip] of [[0, true], [rings.length - 1, false]] as const) {
    // The caps have points of their own, so the edge around them stays crisp
    const from = pos.length / 3, mid = rings[r].reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]);
    pos.push(...rings[r].flat(), ...mid);
    for (let i = 0; i < n; i++) { const a = from + i, b = from + ((i + 1) % n), c = from + n; if (flip) at.push(b, a, c); else at.push(a, b, c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(at); g.computeVertexNormals();
  return new THREE.Mesh(g, m);
}

let sky: THREE.Texture | undefined;
/** A painted sky and skyline for paint and glass to reflect. */
export function reflection() {
  if (sky) return sky;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const x = c.getContext('2d')!, g = x.createLinearGradient(0, 0, 0, 256);
  for (const [t, colour] of [[0, '#5f9fd4'], [0.36, '#b9dcee'], [0.49, '#f3f8f8'], [0.5, '#7d8a84'], [0.6, '#565c5c'], [1, '#33383a']] as const) g.addColorStop(t, colour);
  x.fillStyle = g; x.fillRect(0, 0, 512, 256);
  // Buildings and trees along the horizon
  for (let i = 0, u = 0; u < 512; i++) { const w = 9 + ((i * 37) % 23), h = 6 + ((i * 53) % 29); x.fillStyle = ['#8d9aa3', '#5e7a56', '#a7aeb0', '#6c7c88'][i % 4]; x.fillRect(u, 128 - h, w, h + 2); u += w + ((i * 17) % 9); }
  sky = new THREE.CanvasTexture(c);
  sky.mapping = THREE.EquirectangularReflectionMapping; sky.colorSpace = THREE.SRGBColorSpace;
  return sky;
}

/** Paint that reflects the painted sky a little, for metal and lacquer. */
export const gloss = (color: string, reflectivity = 0.12) => paint(color, { shininess: 100, specular: '#777777', envMap: reflection(), combine: THREE.MixOperation, reflectivity });

/** A tube through some points: cables, bent bars. */
export const tube = (points: [number, number, number][], r: number, m: THREE.Material, steps = 24) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, r, r > 0.008 ? 12 : 6), m);

/** A strip bent round a wheel, from angle `a` to `b`, measured from straight up towards the back. */
export function mudguard(r: number, w: number, a: number, b: number, m: THREE.Material, thick = 0.006) {
  const rings: [number, number, number][][] = [];
  for (let i = 0; i <= 20; i++) {
    const t = a + ((b - a) * i) / 20, end = Math.min(1, 0.55 + Math.min(i, 20 - i) * 0.15);
    // Rounded over the top, with the edges turned down past the tyre
    const at = (x: number, d: number): [number, number, number] => [x * w * end, Math.cos(t) * (r + d), Math.sin(t) * (r + d)];
    rings.push([at(-0.5, -0.03), at(-0.47, 0), at(-0.3, 0.016), at(0, 0.021), at(0.3, 0.016), at(0.47, 0), at(0.5, -0.03), at(0.46, -0.03), at(0.28, 0.016 - thick), at(0, 0.021 - thick), at(-0.28, 0.016 - thick), at(-0.46, -0.03)]);
  }
  return loft(rings, m, { closed: true });
}

/** Fine speckle that reads as grip tape, asphalt grit or woven cloth. */
export function grain(color: string, spread = 22, repeat = 6) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!, img = x.createImageData(128, 128), base = new THREE.Color(color).getHex(THREE.SRGBColorSpace);
  let seed = 11;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const v = (seed / 2147483647 - 0.5) * spread;
    img.data[i] = ((base >> 16) & 255) + v; img.data[i + 1] = ((base >> 8) & 255) + v; img.data[i + 2] = (base & 255) + v; img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  return new THREE.MeshPhongMaterial({ map: t, shininess: 6, specular: '#111111' });
}

/**
 * Joins everything inside a rigid group into one mesh per kind of surface, so that a detailed craft costs few draw calls.
 * Plain colours move into the vertices. Things that turn on their own belong in a group of their own.
 * `live` surfaces keep their own material, because their colour or shine changes later.
 */
export function fuse<T extends THREE.Object3D>(root: T, live: THREE.Material[] = []): T {
  root.updateMatrixWorld(true);
  const back = root.matrixWorld.clone().invert(), kinds = new Map<string, { m: THREE.Material; parts: THREE.BufferGeometry[] }>(), done: THREE.Mesh[] = [];
  root.traverse((o) => {
    const it = o as THREE.Mesh, m = it.material as THREE.MeshPhongMaterial;
    if (!it.isMesh || Array.isArray(it.material) || m.transparent) return;
    const g = it.geometry.clone().applyMatrix4(it.matrixWorld.clone().premultiply(back)), n = g.attributes.position.count, own = live.includes(m), plain = !m.map && !own;
    if (!g.index) g.setIndex([...Array(n).keys()]);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    const tint = new Float32Array(n * 3), had = m.vertexColors ? g.attributes.color : undefined;
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) tint[i * 3 + k] = (plain ? m.color.toArray()[k] : 1) * (had ? had.array[i * 3 + k] : 1);
    g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a);
    const key = plain ? [m.type, m.shininess, m.specular?.getHex(), m.envMap?.uuid, m.reflectivity, m.emissive?.getHex(), m.side].join() : m.uuid;
    let kind = kinds.get(key);
    if (!kind) { const c = own ? m : m.clone(); if (!own) c.vertexColors = true; if (plain) c.color.set('#ffffff'); kinds.set(key, (kind = { m: c, parts: [] })); }
    kind.parts.push(g); done.push(it);
  });
  for (const o of done) o.removeFromParent();
  for (const { m, parts } of kinds.values()) root.add(new THREE.Mesh(mergeGeometries(parts), m));
  return root;
}
