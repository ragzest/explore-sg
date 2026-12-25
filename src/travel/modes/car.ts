import * as THREE from 'three';
import { F, NetworkCourse, network } from '../network';
import { bar, beam, box, glow, hull, mesh, paint, plate } from '../parts';
import { engineSound } from '../sounds';
import { tours } from '../tours';
import type { Model, TravelMode } from '../types';

const R = 0.33, AXLE = 1.32;

function wheel() {
  const g = new THREE.Group(), spin = new THREE.Group();
  spin.add(mesh(new THREE.CylinderGeometry(R, R, 0.22, 24).rotateZ(Math.PI / 2), paint('#1b1d20')));
  spin.add(mesh(new THREE.CylinderGeometry(R * 0.68, R * 0.68, 0.225, 20).rotateZ(Math.PI / 2), paint('#b9bfc4', { shininess: 80 })));
  for (let i = 0; i < 5; i++) { const s = box(0.235, R * 0.62, 0.07, paint('#5c6268')); s.rotation.x = (i * Math.PI) / 2.5; s.position.set(0, Math.cos(s.rotation.x) * R * 0.34, Math.sin(s.rotation.x) * R * 0.34); spin.add(s); }
  g.add(spin);
  return { g, spin };
}

function model(): Model {
  const root = new THREE.Group(), body = paint('#c8392b', { shininess: 90, specular: '#666666' }), dark = paint('#20262b'), glass = paint('#26343d', { shininess: 140, specular: '#9fb4c0' });
  // Hatchback in profile: nose at +z of the outline, which hull() turns to face -z
  root.add(hull([[2.02, 0.32], [2.1, 0.55], [2.0, 0.76], [1.05, 0.92], [-1.72, 0.96], [-2.02, 0.9], [-2.08, 0.55], [-2.0, 0.32]], 1.74, 0.07, body));
  root.add(hull([[1.0, 0.93], [0.32, 1.38], [-1.18, 1.42], [-1.78, 0.98]], 1.5, 0.06, glass));
  root.add(hull([[0.3, 1.4], [-1.16, 1.43], [-1.3, 1.36], [0.36, 1.34]], 1.46, 0.05, body));
  for (const s of [1, -1]) {
    for (const [z, lean] of [[-0.72, -0.98], [0.42, 0.06], [1.42, 0.85]] as const) { const p = box(0.05, 0.62, 0.07, body, s * 0.775, 1.16, z); p.rotation.x = lean; root.add(p); }
    root.add(box(0.14, 0.13, 0.2, body, s * 0.95, 1.02, -0.72), box(0.02, 0.05, 3.1, dark, s * 0.905, 0.5, 0.05));
    for (const z of [0.1, 1.05]) root.add(box(0.03, 0.035, 0.18, paint('#d8dcdf'), s * 0.9, 0.86, z));
  }
  root.add(box(1.5, 0.2, 0.06, dark, 0, 0.42, -2.12), box(1.2, 0.09, 0.05, dark, 0, 0.62, -2.15), box(1.5, 0.2, 0.06, dark, 0, 0.42, 2.12));
  const heads = glow('#fdf6e2'), tails = new THREE.MeshBasicMaterial({ color: '#7c1712' });
  for (const s of [1, -1]) root.add(box(0.36, 0.13, 0.08, heads, s * 0.66, 0.68, -2.08), box(0.3, 0.16, 0.06, tails, s * 0.68, 0.76, 2.12));
  const back = plate('SGX 1965 S', 0.52, 0.12), front = back.clone();
  back.position.set(0, 0.58, 2.16); front.position.set(0, 0.42, -2.17); front.rotation.y = Math.PI;
  root.add(back, front);
  const wheels = [[-0.8, -AXLE], [0.8, -AXLE], [-0.8, AXLE], [0.8, AXLE]].map(([x, z]) => { const w = wheel(); w.g.position.set(x, R, z); root.add(w.g, mesh(new THREE.CylinderGeometry(R + 0.07, R + 0.07, 0.12, 20).rotateZ(Math.PI / 2), dark, x * 1.02, R + 0.03, z)); return w; });
  const light = beam(9, 24), light2 = light.clone();
  light.position.z -= 2.1; light2.position.z -= 2.1;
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
  const helm = new THREE.Group(), rim = new THREE.Group();
  rim.add(mesh(new THREE.TorusGeometry(0.185, 0.017, 10, 40), trim), box(0.35, 0.035, 0.02, trim), box(0.035, 0.18, 0.02, trim, 0, -0.09), mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 20).rotateX(Math.PI / 2), soft));
  helm.add(rim); helm.position.set(0.38, 0.93, -0.22); helm.rotation.x = -0.42; cockpit.add(helm);
  cockpit.add(light2);

  let turn = 0;
  return {
    root, cockpit,
    update(m, dt) {
      const spin = -m.distance / R;
      wheels.forEach((w, i) => { w.spin.rotation.x = spin; w.g.rotation.y = i < 2 ? -m.steer : 0; });
      turn += (m.steer * 5 - turn) * Math.min(1, dt * 9);
      rim.rotation.z = -turn;
      tails.color.set(m.braking ? '#ff3b26' : '#7c1712').lerp(new THREE.Color('#d2281a'), m.braking ? 0 : m.night * 0.7);
      for (const l of [light, light2]) (l.material as THREE.MeshBasicMaterial).opacity = 0.55 * m.night;
    },
  };
}

export const car: TravelMode = {
  id: 'car', name: 'Car', icon: 'car', nowhere: 'No road near there, so you start at Marina Bay',
  body: { length: 4.3, width: 1.8, wheelbase: 2.64, maxSpeed: 25, maxReverse: 4, accel: 3.4, brake: 8, coast: 1, grip: 5.5, steer: 0.56, steerTime: 0.45, lean: -0.008 },
  eyes: { back: 8, up: 3, ahead: 7, eye: [0.38, 1.22, 0.18] },
  home: { x: 2560, y: -8170, heading: 1 },
  course: (ctx) => new NetworkCourse(network(ctx), F.CAR, { oneWay: true, prefer: (e) => (e.cls > 5 ? 40 : 0) }),
  routes: (ctx) => tours(ctx, 'car', 13),
  model,
  sound: (a, out) => engineSound(a, out),
};
