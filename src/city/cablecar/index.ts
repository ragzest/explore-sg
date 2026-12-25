import * as THREE from 'three';
import { Pile, resample, strut, v } from '../../engine/landmark-kit';
import { lifted, U } from '../../engine/materials';
import { inset } from '../../engine/solids';
import type { Open } from '../types';
import { loop, type P3 } from './path';

/** Both lines of the Singapore Cable Car. Everything is measured from the sea, because the cable does not follow the ground. */
const HALF = 2.9, HANG = 3.4, NEAR = 6000, ORBS = 7;
const STEEL = '#c9d0d3', WHITE = '#f3f3ef', DARK = '#39454c';
const paint = lifted(new THREE.MeshLambertMaterial({ vertexColors: true })), depth = lifted(new THREE.MeshDepthMaterial());
const wire = lifted(new THREE.LineBasicMaterial({ color: '#4b555b' }));
const glow = () => new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#ffd9a0', emissiveIntensity: 0 });

/** An eight-seat cabin hanging below the cable, which is at y = 0. */
function cabin(body: string) {
  return new Pile().box(0, -1.4, 0, 0.12, 1.5, 0.12, DARK).box(0, -0.12, 0, 0.3, 0.24, 1, DARK)
    .box(0, -1.62, 0, 1.7, 0.24, 1.8, body).box(0, -2.75, 0, 1.96, 1.15, 2.1, '#5d7681').box(0, -3.4, 0, 2, 0.66, 2.14, body)
    .box(0, -2.75, 0, 0.16, 1.15, 2.16, body).box(0, -2.75, 0, 2.02, 1.15, 0.16, body).geometry();
}
/** The round SkyOrb: a dark mirror ball with a lit ring. */
const orb = () => new Pile().box(0, -1.3, 0, 0.12, 1.4, 0.12, DARK).box(0, -0.12, 0, 0.3, 0.24, 1, DARK)
  .add(new THREE.IcosahedronGeometry(1.25, 2).translate(0, -2.5, 0), '#8fa3ad').add(new THREE.TorusGeometry(1.27, 0.09, 6, 24).translate(0, -2.5, 0), '#ffe9b8').geometry();

/** A steel tower from below the ground up to the cable. The tall ones are a lattice. */
function tower(p: Pile, x: number, z: number, turn: number, foot: number, top: number) {
  const at = (a: number, y: number, b: number) => v(x + a * Math.cos(turn) - b * Math.sin(turn), y, z + a * Math.sin(turn) + b * Math.cos(turn)), tall = top - foot > 40;
  if (tall) {
    const wide = (y: number) => 5.5 - 3.9 * ((y - foot) / (top - foot)), levels = Math.round((top - foot) / 9);
    const corner = (i: number, y: number) => at((i === 0 || i === 3 ? -1 : 1) * wide(y), y, (i < 2 ? -1 : 1) * wide(y));
    for (let k = 0; k < levels; k++) {
      const a = foot + ((top - foot) * k) / levels, b = foot + ((top - foot) * (k + 1)) / levels;
      for (let i = 0; i < 4; i++) p.add(strut(corner(i, a), corner(i, b), 0.38, 5), STEEL).add(strut(corner(i, a), corner((i + 1) % 4, b), 0.17, 4), STEEL).add(strut(corner(i, b), corner((i + 1) % 4, b), 0.17, 4), STEEL);
    }
  } else p.add(strut(at(0, foot, 0), at(0, top, 0), 0.75, 12), WHITE);
  p.add(strut(at(-HALF - 0.8, top + 0.7, 0), at(HALF + 0.8, top + 0.7, 0), 0.42, 6), tall ? STEEL : WHITE);
  for (const s of [-1, 1]) p.add(strut(at(s * HALF, top + 0.1, -2.6), at(s * HALF, top + 0.1, 2.6), 0.24, 6), DARK);
}
/** A platform and curved roof around the end wheel. */
function station(p: Pile, x: number, z: number, turn: number, foot: number, top: number) {
  const place = (g: THREE.BufferGeometry) => g.rotateY(-turn).translate(x, 0, z), floor = top - HANG - 0.6;
  p.add(place(new THREE.BoxGeometry(15, 0.8, 26).translate(0, floor - 0.4, 0)), '#d9d6cd');
  const roof = new THREE.CylinderGeometry(11, 11, 28, 18, 1, true, -0.75, 1.5).rotateX(-Math.PI / 2).translate(0, top + 1.6 - 11 + 1.6, 0);
  p.add(place(roof), WHITE).add(place(new THREE.CylinderGeometry(HALF, HALF, 0.4, 24).translate(0, top + 0.3, 0)), DARK);
  for (const a of [-1, 1]) {
    for (const b of [-11.5, -4, 4, 11.5]) p.add(place(new THREE.CylinderGeometry(0.28, 0.28, top + 0.4 - foot, 8).translate(a * 7.1, (top + 0.4 + foot) / 2, b)), STEEL);
    p.add(place(new THREE.BoxGeometry(0.1, 1.1, 26).translate(a * 7.4, floor + 0.55, 0)), '#9fc3c9');
  }
}

const open: Open = async (city) => {
  const s = await city.load('lines.bin'), root = new THREE.Group(), frame = new Pile(), wires: number[] = [], lit: THREE.MeshLambertMaterial[] = [];
  const runs: { path: ReturnType<typeof loop>; speed: number; sets: { mesh: THREE.InstancedMesh; seats: number[] }[] }[] = [];
  let k = 0;
  for (let l = 0; l < s.l_n.length; l++) {
    const n = s.l_n[l], points: P3[] = Array.from({ length: n }, (_, i) => [s.l_xyz[(k + i) * 3], s.l_xyz[(k + i) * 3 + 1], s.l_xyz[(k + i) * 3 + 2]]);
    points.forEach(([x, y, z], i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)], turn = Math.atan2(b[0] - a[0], b[1] - a[1]), foot = s.l_ground[k + i] - 2;
      (s.l_kind[k + i] ? tower : station)(frame, x, -y, turn, foot, z);
    });
    k += n;
    const path = loop(points, HALF), all = s.l_cabins[l], seats = Array.from({ length: all }, (_, i) => (i / all) * path.length);
    for (const side of path.sides) for (let i = 1; i < side.length; i++) for (const p of [side[i - 1], side[i]]) wires.push(p[0], p[2], -p[1]);
    // Seven SkyOrb cabins joined the Mount Faber Line in 2024
    const special = (i: number) => l === 0 && i % Math.ceil(all / ORBS) === 4, make = (g: THREE.BufferGeometry, list: number[]) => {
      const m = glow(), mesh = new THREE.InstancedMesh(g, m, list.length);
      mesh.frustumCulled = false; lit.push(m); root.add(mesh);
      return { mesh, seats: list };
    };
    const sets = [make(cabin(l ? '#e8a33a' : '#d8433b'), seats.filter((_, i) => !special(i)))];
    if (!l) sets.push(make(orb(), seats.filter((_, i) => special(i))));
    runs.push({ path, speed: s.l_speed[l], sets });
  }
  // The mountain-top station building, on its mapped outline: two glazed floors under broad terraces
  const n = s.peak.length / 2, out = Array.from(s.peak), back = inset(out, n, 1.4), low = s.l_ground[0], floor = s.l_xyz[2] - HANG - 1, half = (low + floor) / 2;
  const slab = (flat: number[], from: number, to: number) => {
    const shape = new THREE.Shape(Array.from({ length: n }, (_, i) => new THREE.Vector2(flat[i * 2], flat[i * 2 + 1])));
    return new THREE.ExtrudeGeometry(shape, { depth: to - from, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, from, 0);
  };
  frame.add(slab(back, low - 8, floor - 0.2), '#58737c').add(slab(out, low - 8, low + 0.5), '#cfc8ba').add(slab(out, half - 0.5, half), WHITE).add(slab(out, floor - 0.5, floor), WHITE);
  for (const [x, y] of resample(Array.from({ length: n }, (_, i): [number, number] => [back[i * 2], back[i * 2 + 1]]), 110)) frame.box(x, low, -y, 0.22, floor - low - 0.3, 0.22, WHITE);
  const solid = new THREE.Mesh(frame.geometry(), paint), lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)), wire);
  solid.castShadow = solid.receiveShadow = true; solid.customDepthMaterial = depth;
  solid.frustumCulled = lines.frustumCulled = false; // the shader stretches them, so their bounds are not known here
  root.add(solid, lines);

  const [cx, cy] = [s.l_xyz[6], s.l_xyz[7]], m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3(), a: P3 = [0, 0, 0], b: P3 = [0, 0, 0];
  return {
    root,
    tick(_, time) {
      const near = Math.hypot(city.eye.x - cx, city.eye.z + cy, city.eye.y) < NEAR * (city.lite ? 0.6 : 1), lift = U.uLift.value;
      for (const x of lit) x.emissiveIntensity = city.night * 0.55;
      lines.visible = near;
      for (const { path, speed, sets } of runs) for (const { mesh, seats } of sets) {
        mesh.visible = near;
        if (!near) continue;
        seats.forEach((d, i) => {
          path.at(d + time * speed, a); path.at(d + time * speed + 1.5, b);
          mesh.setMatrixAt(i, m.compose(at.set(a[0], a[2] * lift, -a[1]), q.setFromAxisAngle(up, Math.PI - Math.atan2(b[0] - a[0], b[1] - a[1])), one));
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
};
export default open;
