import * as THREE from 'three';

/** Models are first built plain, then again with `fine` set for the few vehicles next to the camera. */
export const detail = { fine: false };

/** What a surface does: plain colour, takes the vehicle's paint, front light, rear light, glass, a lit sign, a flashing lamp, or the window of a cabin that is lit at night. */
export const DO = { plain: 0, paint: 1, front: 2, rear: 3, glass: 4, sign: 5, flash: 6, cabin: 9 } as const;
export type Look = [colour: string, does?: number];
export const PAINT: Look = ['#ffffff', DO.paint], GLASS: Look = ['#11171c', DO.glass], DARK: Look = ['#17191b'], TYRE: Look = ['#1b1c1d'], RIM: Look = ['#a9adb0'], FRONT: Look = ['#dfe6ea', DO.front], REAR: Look = ['#8f1512', DO.rear], PLATE: Look = ['#101113'];

export function look(g: THREE.BufferGeometry, [colour, does = 0]: Look) {
  if (g.index) g = g.toNonIndexed();
  const n = g.getAttribute('position').count, c = new THREE.Color(colour), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aDo', new THREE.BufferAttribute(new Float32Array(n).fill(does), 1));
  g.setAttribute('aHub', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); if (!g.hasAttribute('aSkin')) g.setAttribute('aSkin', new THREE.BufferAttribute(new Float32Array(n * 2).fill(-1), 2));
  return g;
}
/** Marks part of a wheel: it turns about an axle `r` above the road and `f` metres forward. */
export function rolls(g: THREE.BufferGeometry, r: number, f: number) {
  const hub = g.getAttribute('aHub');
  for (let i = 0; i < hub.count; i++) hub.setXY(i, r, -f);
  return g;
}
/** A box, by its middle. `f` is metres forward. */
export const box = (w: number, h: number, l: number, x: number, y: number, f: number, k: Look) => look(new THREE.BoxGeometry(w, h, l).translate(x, y, -f), k);
/** A box with well rounded corners, for lamps and mirrors. */
export function pebble(w: number, h: number, l: number, x: number, y: number, f: number, k: Look, turn = 0) {
  const g = new THREE.SphereGeometry(0.5, detail.fine ? 14 : 7, detail.fine ? 8 : 4), p = g.getAttribute('position'), soft = (v: number) => Math.sign(v) * 0.5 * Math.pow(Math.abs(v) * 2, 0.6);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, soft(p.getX(i)) * w, soft(p.getY(i)) * h, soft(p.getZ(i)) * l);
  g.computeVertexNormals();
  return look(g.rotateY(turn).translate(x, y, -f), k);
}
/** The same thing on both sides. Lamps sweep round the corner of the body and mirrors are rounded in the close-up models. */
export const pair = (w: number, h: number, l: number, x: number, y: number, f: number, k: Look) => [1, -1].map((s) => {
  if (!detail.fine || w < 0.1 || h < 0.1) return box(w, h, l, s * x, y, f, k);
  if (k === FRONT || k === REAR) return pebble(w * 1.05, h * 0.9, 0.16, s * x, y, f - Math.sign(f) * 0.015, k, -s * Math.sign(f) * 0.32);
  return pebble(w, h, l * 1.3, s * x, y, f, k);
});
export function wheels(x: number, r: number, width: number, at: number[], arch = true) {
  if (detail.fine) return at.flatMap((f) => [1, -1].flatMap((s) => {
    const put = (g: THREE.BufferGeometry, k: Look) => look(g.rotateY((s * Math.PI) / 2).translate(s * (x + 0.026), r, -f), k);
    const tyre = new THREE.LatheGeometry([[r * 0.66, -0.012], [r * 0.9, 0], [r * 0.985, -0.03], [r, -0.06], [r, -width + 0.03], [r * 0.93, -width]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), 28).rotateX(Math.PI / 2);
    // Ten spokes in five pairs over a dark well
    const spokes = Array.from({ length: 10 }, (_, i) => put(new THREE.BoxGeometry(r * 0.09, r * 0.58, 0.02).translate(0, r * 0.35, 0.004).rotateZ((Math.floor(i / 2) * 2 * Math.PI) / 5 + (i % 2 ? 0.17 : -0.17)), RIM));
    return [...[put(tyre, TYRE), put(new THREE.CircleGeometry(r * 0.66, 24).translate(0, 0, -0.006), DARK), put(new THREE.RingGeometry(r * 0.58, r * 0.67, 28).translate(0, 0, 0.001), RIM), put(new THREE.CircleGeometry(r * 0.14, 12).translate(0, 0, 0.016), RIM), ...spokes].map((g) => rolls(g, r, f)),
      ...(arch ? [put(new THREE.CircleGeometry(r * 1.13, 28, -0.12, Math.PI + 0.24).translate(0, 0, -0.014), DARK)] : [])];
  }));
  return at.flatMap((f) => [1, -1].flatMap((s) => {
    const put = (g: THREE.BufferGeometry, out: number, k: Look) => look(g.rotateY((s * Math.PI) / 2).translate(s * out, r, -f), k);
    return [look(new THREE.CylinderGeometry(r, r, width, 14, 1, true).rotateZ(Math.PI / 2).translate(s * (x - width / 2), r, -f), TYRE), put(new THREE.RingGeometry(r * 0.62, r, 14, 1), x, TYRE), put(new THREE.CircleGeometry(r * 0.64, 10), x - 0.01, ['#6f7477']),
      ...(arch ? [put(new THREE.CircleGeometry(r * 1.2, 14, 0, Math.PI), x - 0.02, DARK)] : [])];
  }));
}

export function solid(pos: number[], kind: Look[]) {
  const g = new THREE.BufferGeometry(), n = pos.length / 3, col = new Float32Array(n * 3), does = new Float32Array(n), c = new THREE.Color();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  kind.forEach(([colour, d = 0], i) => { c.set(colour); for (let v = i * 3; v < i * 3 + 3; v++) { c.toArray(col, v * 3); does[v] = d; } });
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aDo', new THREE.BufferAttribute(does, 1));
  g.setAttribute('aHub', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); if (!g.hasAttribute('aSkin')) g.setAttribute('aSkin', new THREE.BufferAttribute(new Float32Array(n * 2).fill(-1), 2));
  soften(g);
  return g;
}
/** Smooth shading, except across edges sharper than about 38 degrees or between two kinds of surface. */
export function soften(g: THREE.BufferGeometry) {
  g.computeVertexNormals();
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), d = g.getAttribute('aDo'), at = new Map<string, number[]>(), out = new Float32Array(n.count * 3);
  const key = (i: number) => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)},${d.getX(i)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), l = at.get(k); if (l) l.push(i); else at.set(k, [i]); }
  for (let i = 0; i < p.count; i++) {
    let x = 0, y = 0, z = 0;
    for (const j of at.get(key(i))!) if (n.getX(i) * n.getX(j) + n.getY(i) * n.getY(j) + n.getZ(i) * n.getZ(j) > 0.78) { x += n.getX(j); y += n.getY(j); z += n.getZ(j); }
    const l = Math.hypot(x, y, z) || 1; out.set([x / l, y / l, z / l], i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

export const limb = (a: number[], b: number[], r: number, k: Look) => { const A = new THREE.Vector3(a[0], a[1], -a[2]), B = new THREE.Vector3(b[0], b[1], -b[2]), d = B.clone().sub(A); return look(new THREE.CylinderGeometry(r, r, d.length(), detail.fine ? 7 : 4).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2), k); };
