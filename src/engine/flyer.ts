import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { Foliage, GREENS } from './foliage';
import { M, mesh, Pile, strut, v } from './landmark-kit';
import shapes from './shapes.json';

/**
 * The Singapore Flyer: 165 m to the top of a 150 m wheel with 28 capsules, over a three-storey terminal built round a
 * garden. The wheel's place and direction and the terminal's floors are mapped; legs, capsules and garden are by eye.
 */
const HUB = 90, RIM = 71, CAPSULES = 28, TURN = (38.5 * Math.PI) / 180;
/** A real turn takes about half an hour, too slow to see. Here it takes five minutes. */
const SPEED = (Math.PI * 2) / 300;

export function flyer(l: Landmark, g: THREE.Group) {
  const base = new Pile(), plants = new Foliage();
  for (const t of shapes.terminal) {
    const [out, hole] = t.rings.map((r) => Array.from({ length: r.length / 2 }, (_, i) => new THREE.Vector2(r[i * 2] - l.x, r[i * 2 + 1] - l.y)));
    const slab = (from: number, to: number, color: string) => { const s = new THREE.Shape(out); s.holes.push(new THREE.Path(hole)); base.add(new THREE.ExtrudeGeometry(s, { depth: to - from, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, from, 0), color); };
    const low = t.base || -3;
    if (t.base) slab(low, t.top - 1.1, '#8fb0ba'); else { slab(low, 3.4, '#7d98a2'); slab(3.4, 3.8, '#e4e4de'); slab(3.8, t.top - 1.1, '#7d98a2'); }
    slab(t.top - 1.1, t.top, '#f1efe8');
    // Window bars round the outside
    out.forEach((a, i) => {
      const b = out[(i + 1) % out.length], d = a.distanceTo(b), n = Math.floor(d / 4), turn = Math.atan2(b.y - a.y, b.x - a.x);
      for (let k = 0; k < n; k++) { const f = (k + 0.5) / n; base.add(new THREE.BoxGeometry(0.25, t.top - low - 1.1, 0.3).rotateY(turn).translate(a.x + (b.x - a.x) * f, (low + t.top - 1.1) / 2, -(a.y + (b.y - a.y) * f)), '#e4e4de'); }
    });
  }
  // The garden in the middle
  const hole = shapes.terminal[0].rings[1], hx = hole.filter((_, i) => i % 2 === 0), hy = hole.filter((_, i) => i % 2), mx = (Math.min(...hx) + Math.max(...hx)) / 2 - l.x, mz = l.y - (Math.min(...hy) + Math.max(...hy)) / 2;
  for (let i = 0; i < 22; i++) { const a = i * 2.4, r = Math.sqrt(i / 22) * 15, h = 7 + (i % 5) * 2; if (i % 3) plants.clump(mx + Math.cos(a) * r, h, mz + Math.sin(a) * r, 3.6, i, GREENS[i % 6], 4); else plants.palm(mx + Math.cos(a) * r, h, mz + Math.sin(a) * r, 4.2, i, GREENS[i % 6]); base.add(new THREE.CylinderGeometry(0.25, 0.35, h, 5, 1, true).translate(mx + Math.cos(a) * r, h / 2, mz + Math.sin(a) * r), '#7a6a55'); }

  const wheel = new THREE.Group(), rim = new Pile(), wires: number[] = [];
  rim.add(new THREE.TorusGeometry(RIM, 0.6, 5, 112), '#f4f3ee').add(new THREE.TorusGeometry(RIM - 4.2, 0.5, 5, 112), '#f4f3ee');
  for (let i = 0; i < 112; i++) {
    const a = (i / 112) * Math.PI * 2, at = (r: number, z: number) => [Math.cos(a) * r, Math.sin(a) * r, z];
    if (i % 2) rim.add(new THREE.BoxGeometry(4.2, 0.35, 0.35).translate(RIM - 2.1, 0, 0).rotateZ(a), '#e3e4e0');
    wires.push(...at(3, i % 2 ? 7 : -7), ...at(RIM - 4.2, 0));
  }
  rim.add(new THREE.CylinderGeometry(1.7, 1.7, 22, 16).rotateX(Math.PI / 2), '#d6d8d6');
  for (const s of [-7, 7]) rim.add(new THREE.CylinderGeometry(3.2, 3.2, 0.9, 24).rotateX(Math.PI / 2).translate(0, 0, s), '#eceae3');
  // Lines never get thinner than a pixel: seen along the wheel or from far away they would pile up into a white sheet
  const cables = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)), M.cable.clone()), axis = new THREE.Vector3(), way = new THREE.Vector3(), hub = new THREE.Vector3();
  cables.onBeforeRender = (_, __, camera, ___, material) => {
    axis.setFromMatrixColumn(cables.matrixWorld, 2); way.setFromMatrixPosition(camera.matrixWorld).sub(hub.setFromMatrixPosition(cables.matrixWorld));
    const far = way.length();
    (material as THREE.LineBasicMaterial).opacity = 0.6 * Math.min(1, Math.abs(axis.dot(way)) / far + 0.04) * Math.min(1, 420 / far);
  };
  wheel.add(mesh(rim.geometry(), M.flood), cables);
  wheel.position.y = HUB;

  // A capsule: a glass drum lying across the wheel, with a level floor
  const cab = new Pile();
  cab.add(new THREE.CylinderGeometry(1.95, 1.95, 6.4, 12).rotateX(Math.PI / 2), '#93b9c6');
  for (const z of [-3.2, -1.1, 1.1, 3.2]) cab.add(new THREE.TorusGeometry(1.98, 0.13, 3, 12).translate(0, 0, z), '#f4f3ee');
  cab.box(0, -2.1, 0, 2.6, 0.5, 6, '#dfe0dc');
  const cabs = new THREE.InstancedMesh(cab.geometry(), M.rooms, CAPSULES), m = new THREE.Matrix4();
  cabs.frustumCulled = false; cabs.castShadow = true;
  const stand = new THREE.Group(), legs = new Pile();
  for (const s of [-1, 1]) {
    for (const q of [-1, 1]) legs.add(strut(v(q * 30, 0, s * 22), v(0, HUB, s * 9.5), 1.42, 12), '#f4f3ee');
    legs.add(new THREE.SphereGeometry(2.6, 12, 8).translate(0, HUB, s * 9.6), '#e3e4e0');
  }
  stand.add(wheel, cabs, mesh(legs.geometry(), M.flood));
  stand.rotation.y = TURN;
  g.add(stand, base.mesh(), plants.mesh());
  const tick = (t: number) => {
    wheel.rotation.z = t * SPEED;
    for (let i = 0; i < CAPSULES; i++) { const a = t * SPEED + (i / CAPSULES) * Math.PI * 2; cabs.setMatrixAt(i, m.makeTranslation(Math.cos(a) * (RIM + 2.2), HUB + Math.sin(a) * (RIM + 2.2), 0)); }
    cabs.instanceMatrix.needsUpdate = true;
  };
  tick(0);
  return tick;
}
