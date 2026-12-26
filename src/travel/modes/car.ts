import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CARS, carBody } from '../../city/traffic/car';
import { lacquer } from '../../city/traffic/materials';
import { detail } from '../../city/traffic/shapes';
import { F, NetworkCourse, network } from '../network';
import { bar, beam, box, fuse, gloss, glow, hull, mesh, metal, paint, plate } from '../parts';
import { engineSound } from '../sounds';
import { tours } from '../tours';
import type { Model, TravelMode } from '../types';

const R = CARS.saloon.r, [FRONT, BACK] = CARS.saloon.axles, REAR = -BACK;

function wheel() {
  const g = new THREE.Group(), spin = new THREE.Group(), alloy = metal('#c3c8cc', 0.25);
  const tyre = new THREE.LatheGeometry([[0.2, -0.1], [0.29, -0.108], [R - 0.012, -0.092], [R, -0.06], [R, 0.06], [R - 0.012, 0.092], [0.29, 0.108], [0.2, 0.1]].map(([r, y]) => new THREE.Vector2(r, y)), 32).rotateZ(Math.PI / 2);
  spin.add(mesh(tyre, paint('#17191b', { side: THREE.DoubleSide })), mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.15, 28).rotateZ(Math.PI / 2), paint('#25292c')), mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 14).rotateZ(Math.PI / 2), alloy));
  for (const s of [1, -1]) {
    spin.add(mesh(new THREE.TorusGeometry(0.212, 0.014, 8, 36).rotateY(Math.PI / 2), alloy, s * 0.094));
    for (let i = 0; i < 10; i++) { const a = (Math.floor(i / 2) * Math.PI * 2) / 5 + (i % 2 ? 0.13 : -0.13); spin.add(bar({ x: s * 0.09, y: Math.cos(a) * 0.03, z: Math.sin(a) * 0.03 }, { x: s * 0.093, y: Math.cos(a) * 0.21, z: Math.sin(a) * 0.21 }, 0.014, alloy)); }
  }
  g.add(fuse(spin));
  return { g, spin };
}

function model(): Model {
  const root = new THREE.Group(), body = gloss('#8e1512');
  // The same saloon as in the traffic, up close: its lacquer, clear windows, lamps and interior with a driver. The wheels are our own, because these steer
  detail.fine = true;
  const shape = mergeGeometries(carBody('saloon')), paintwork = new THREE.Color('#8e1512');
  detail.fine = false;
  const looks = new THREE.InstancedBufferAttribute(new Float32Array([paintwork.r, paintwork.g, paintwork.b, 0]), 4);
  shape.setAttribute('aLook', looks); shape.setAttribute('aRun', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
  const saloon = new THREE.InstancedMesh(shape, lacquer(), 1);
  saloon.setMatrixAt(0, new THREE.Matrix4()); saloon.castShadow = saloon.receiveShadow = true; saloon.frustumCulled = false;
  root.add(saloon);
  const back = plate('SGX 1965 S', 0.52, 0.114), front = back.clone(), tags = new THREE.Group();
  back.position.set(0, 0.69, 2.31); front.position.set(0, 0.4, -2.315); front.rotation.y = Math.PI;
  tags.add(back, front); root.add(tags);
  const wheels = [[-0.78, -FRONT], [0.78, -FRONT], [-0.78, REAR], [0.78, REAR]].map(([x, z]) => { const w = wheel(); w.g.position.set(x * 1.025, R, z); root.add(w.g); return w; });
  const light = beam(9, 24), light2 = light.clone();
  light.position.z -= 2.3; light2.position.z -= 2.3;
  root.add(light);

  // Seen from the driver's seat, on the right as in Singapore
  const cockpit = new THREE.Group(), trim = paint('#3a4147', { emissive: '#14181b' }), soft = paint('#525b62', { emissive: '#181d20' });
  cockpit.add(hull([[2.0, 0.6], [1.95, 0.8], [1.0, 0.93], [0.9, 0.6]], 1.7, 0.06, body));
  cockpit.add(hull([[0.95, 0.5], [0.95, 0.93], [0.55, 0.99], [0.42, 0.9], [0.45, 0.5]], 1.62, 0.04, trim));
  const hood = hull([[0.7, 0.95], [0.62, 1.04], [0.42, 1.03], [0.4, 0.94]], 0.44, 0.03, soft);
  hood.position.x = 0.38; cockpit.add(hood);
  const dial = mesh(new THREE.PlaneGeometry(0.32, 0.09), glow('#0b1216'), 0.38, 0.985, -0.385); cockpit.add(dial);
  const screen = mesh(new THREE.PlaneGeometry(0.26, 0.15), glow('#17323a'), 0, 1.0, -0.42, -0.2); cockpit.add(screen);
  for (const s of [1, -1]) cockpit.add(bar({ x: s * 0.8, y: 0.92, z: -0.98 }, { x: s * 0.66, y: 1.5, z: -0.2 }, 0.035, trim), box(0.08, 0.12, 1.6, trim, s * 0.84, 0.92, 0.1), box(0.16, 0.12, 0.09, body, s * 0.98, 1.0, -0.62));
  cockpit.add(box(1.5, 0.05, 0.3, soft, 0, 1.535, -0.12), box(0.2, 0.055, 0.03, trim, 0, 1.425, -0.4));
  fuse(cockpit);
  const helm = new THREE.Group(), rim = new THREE.Group();
  rim.add(mesh(new THREE.TorusGeometry(0.185, 0.017, 10, 40), trim), box(0.35, 0.035, 0.02, trim), box(0.035, 0.18, 0.02, trim, 0, -0.09), mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 20).rotateX(Math.PI / 2), soft));
  helm.add(fuse(rim)); helm.position.set(0.38, 0.93, -0.22); helm.rotation.x = -0.42; cockpit.add(helm);
  cockpit.add(light2);

  let turn = 0;
  return {
    root, cockpit,
    update(m, dt) {
      const spin = -m.distance / R;
      wheels.forEach((w, i) => { w.spin.rotation.x = spin; w.g.rotation.y = i < 2 ? -m.steer : 0; });
      turn += (m.steer * 5 - turn) * Math.min(1, dt * 9);
      rim.rotation.z = -turn;
      looks.setW(0, m.braking ? 1 : 0); looks.needsUpdate = true;
      for (const l of [light, light2]) (l.material as THREE.MeshBasicMaterial).opacity = 0.55 * m.night;
    },
  };
}

export const car: TravelMode = {
  id: 'car', name: 'Car', icon: 'car', nowhere: 'No road near there, so you start at Marina Bay',
  body: { length: 4.6, width: 1.84, wheelbase: 2.72, maxSpeed: 25, maxReverse: 4, accel: 3.4, brake: 8, coast: 1, grip: 5.5, steer: 0.56, steerTime: 0.45, lean: -0.008 },
  eyes: { back: 8, up: 3, ahead: 7, eye: [0.38, 1.22, 0.18] },
  home: { x: 2560, y: -8170, heading: 1 },
  course: (ctx) => new NetworkCourse(network(ctx), F.CAR, { oneWay: true, prefer: (e) => (e.cls > 5 ? 40 : 0) }),
  routes: (ctx) => tours(ctx, 'car', 13),
  model,
  sound: (a, out) => engineSound(a, out),
};
