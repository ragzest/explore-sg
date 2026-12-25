import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { F, NetworkCourse, network } from '../network';
import { bar, beam, box, fuse, glow, hull, loft, mesh, paint, plate, reflection } from '../parts';
import { engineSound } from '../sounds';
import { tours } from '../tours';
import type { Model, TravelMode } from '../types';

const R = 0.33, AXLE = 1.32;

function wheel() {
  const g = new THREE.Group(), spin = new THREE.Group(), alloy = paint('#c3c8cc', { shininess: 90, specular: '#999999' });
  const tyre = new THREE.LatheGeometry([[0.2, -0.1], [0.29, -0.108], [R - 0.012, -0.092], [R, -0.06], [R, 0.06], [R - 0.012, 0.092], [0.29, 0.108], [0.2, 0.1]].map(([r, y]) => new THREE.Vector2(r, y)), 32).rotateZ(Math.PI / 2);
  spin.add(mesh(tyre, paint('#17191b', { side: THREE.DoubleSide })), mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.15, 28).rotateZ(Math.PI / 2), paint('#25292c')), mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 14).rotateZ(Math.PI / 2), alloy));
  for (const s of [1, -1]) {
    spin.add(mesh(new THREE.TorusGeometry(0.212, 0.014, 8, 36).rotateY(Math.PI / 2), alloy, s * 0.094));
    for (let i = 0; i < 10; i++) { const a = (Math.floor(i / 2) * Math.PI * 2) / 5 + (i % 2 ? 0.13 : -0.13); spin.add(bar({ x: s * 0.09, y: Math.cos(a) * 0.03, z: Math.sin(a) * 0.03 }, { x: s * 0.093, y: Math.cos(a) * 0.21, z: Math.sin(a) * 0.21 }, 0.014, alloy)); }
  }
  g.add(fuse(spin));
  return { g, spin };
}

/** Half width, underside and top of the lower body at stations from tail to nose. */
const BODY = [
  [2.13, 0.66, 0.47, 0.74], [2.09, 0.77, 0.42, 0.87], [1.98, 0.845, 0.37, 0.945], [1.75, 0.885, 0.27, 0.965], [1.3, 0.9, 0.22, 0.96], [0.5, 0.9, 0.2, 0.94],
  [-0.4, 0.9, 0.2, 0.92], [-0.95, 0.9, 0.21, 0.895], [-1.35, 0.89, 0.25, 0.845], [-1.7, 0.865, 0.27, 0.77], [-1.95, 0.8, 0.29, 0.69], [-2.08, 0.7, 0.32, 0.62], [-2.13, 0.58, 0.38, 0.55],
];
/** One slice of the lower body, from the left sill over the bonnet or boot to the right sill. */
function slice([z, w, low, top]: number[]): [number, number, number][] {
  const h = top - low, half: [number, number][] = [[0.9, 0], [0.97, 0.06], [0.995, 0.3], [1, 0.55], [0.985, 0.76], [0.95, 0.9], [0.88, 0.97], [0.72, 1.005], [0.4, 1.025]];
  const right = half.map(([x, y]) => [x * w, low + y * h, z] as [number, number, number]);
  return [...right.map(([x, y]) => [-x, y, z] as [number, number, number]), [0, low + 1.03 * h, z], ...right.reverse()];
}
/** Level slice of the cabin: a rounded box in plan, with a curved windscreen and rear window. */
function cabin(y: number, front: number, back: number, w: number): [number, number, number][] {
  const out: [number, number, number][] = [], n = 36, mid = (front + back) / 2, half = (back - front) / 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p;
    out.push([k(s, 0.42) * w, y, mid + k(c, 0.3) * half]);
  }
  return out;
}

function model(): Model {
  const shine = { envMap: reflection(), combine: THREE.MixOperation };
  const root = new THREE.Group(), body = paint('#c4200f', { shininess: 110, specular: '#6a6a6a', reflectivity: 0.09, ...shine }), dark = paint('#1b2023'), trims = paint('#2a2f33', { shininess: 50 });
  const glass = paint('#141c21', { shininess: 160, specular: '#c4d2da', reflectivity: 0.42, ...shine });
  root.add(loft(BODY.map(slice), body));
  root.add(loft([cabin(0.9, -1.12, 1.98, 0.8), cabin(1.06, -0.86, 1.86, 0.765), cabin(1.24, -0.55, 1.68, 0.71), cabin(1.38, -0.26, 1.46, 0.655)], glass, { closed: true, caps: false }));
  root.add(loft([cabin(1.365, -0.31, 1.52, 0.675), cabin(1.4, -0.26, 1.5, 0.668), cabin(1.435, -0.12, 1.36, 0.6), cabin(1.458, 0.14, 1.1, 0.42), cabin(1.465, 0.4, 0.8, 0.15)], body, { closed: true }));
  // Lip over the rear window, with the high brake light under it
  const lip = mesh(new RoundedBoxGeometry(1.14, 0.035, 0.2, 3, 0.015), body, 0, 1.4, 1.52, 0.1);
  root.add(lip);
  const heads = glow('#fdf6e2'), tails = new THREE.MeshBasicMaterial({ color: '#7c1712' }), clear = paint('#dfe6ea', { shininess: 160, specular: '#ffffff', reflectivity: 0.35, ...shine });
  root.add(box(0.34, 0.016, 0.02, tails, 0, 1.378, 1.6));
  for (const s of [1, -1]) {
    const P = (x: number, y: number, z: number) => ({ x: s * x, y, z });
    // Pillars, window line and door seams
    root.add(bar(P(0.735, 0.92, -0.93), P(0.6, 1.385, -0.2), 0.034, body), bar(P(0.79, 0.93, 0.42), P(0.668, 1.38, 0.45), 0.032, dark), bar(P(0.735, 0.94, 1.76), P(0.6, 1.39, 1.36), 0.075, body, 0.06), bar(P(0.655, 1.385, -0.12), P(0.655, 1.39, 1.3), 0.02, body));
    root.add(bar(P(0.8, 0.925, -0.8), P(0.8, 0.95, 1.55), 0.012, trims));
    for (const z of [-0.72, 0.4, 1.25]) root.add(box(0.006, 0.52, 0.012, dark, s * 0.899, 0.6, z));
    for (const z of [0.2, 1.05]) root.add(mesh(new RoundedBoxGeometry(0.03, 0.032, 0.17, 2, 0.012), body, s * 0.902, 0.8, z));
    root.add(box(0.03, 0.09, 1.75, trims, s * 0.885, 0.25, 0));
    // Door mirror
    const mirror = mesh(new RoundedBoxGeometry(0.2, 0.13, 0.12, 4, 0.05), body, s * 0.97, 1.0, -0.62), back = mesh(new THREE.PlaneGeometry(0.15, 0.09), clear, s * 0.975, 1.0, -0.556);
    root.add(mirror, back, bar(P(0.8, 0.93, -0.64), P(0.92, 0.97, -0.62), 0.022, dark));
    // Lamps wrap round the corners
    const lamp = mesh(new RoundedBoxGeometry(0.4, 0.13, 0.12, 4, 0.045), tails, s * 0.62, 0.78, 2.07, 0, s * 0.32), beamer = mesh(new RoundedBoxGeometry(0.38, 0.105, 0.14, 4, 0.045), clear, s * 0.585, 0.6, -2.03, -0.15, -s * 0.52);
    root.add(lamp, mesh(new RoundedBoxGeometry(0.1, 0.045, 0.02, 2, 0.008), glow('#e9dcd2'), s * 0.52, 0.775, 2.143, 0, s * 0.3), beamer, mesh(new THREE.SphereGeometry(0.04, 12, 10), heads, s * 0.56, 0.6, -2.11));
    root.add(box(0.16, 0.03, 0.02, tails, s * 0.66, 0.545, 2.115), mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 16).rotateX(Math.PI / 2), paint('#8d9499', { shininess: 90 }), s * 0.5, 0.375, 2.06));
    // Wheel arches: a dark well in the side with a rolled lip
    for (const z of [-AXLE, AXLE]) root.add(mesh(new THREE.CylinderGeometry(0.375, 0.375, 0.3, 32, 1, false, -0.3, Math.PI + 0.6).rotateZ(Math.PI / 2), dark, s * 0.757, R + 0.02, z), mesh(new THREE.TorusGeometry(0.378, 0.02, 8, 28, Math.PI * 1.12).rotateZ(-Math.PI * 0.06).rotateY(Math.PI / 2), body, s * 0.9, R + 0.02, z));
  }
  // Bumpers, grille and boot seam
  root.add(mesh(new RoundedBoxGeometry(1.4, 0.15, 0.14, 4, 0.05), trims, 0, 0.44, 2.07), mesh(new RoundedBoxGeometry(1.16, 0.16, 0.1, 4, 0.04), trims, 0, 0.41, -2.09), mesh(new RoundedBoxGeometry(0.62, 0.055, 0.06, 3, 0.02), dark, 0, 0.565, -2.115), box(0.62, 0.17, 0.012, dark, 0, 0.62, 2.128), box(0.26, 0.022, 0.03, paint('#c3c8cc', { shininess: 90 }), 0, 0.735, 2.13));
  const back = plate('SGX 1965 S', 0.52, 0.12), front = back.clone();
  back.position.set(0, 0.62, 2.14); front.position.set(0, 0.45, -2.146); front.rotation.y = Math.PI;
  root.add(back, front);
  fuse(root, [body, glass, clear, tails]);
  const wheels = [[-0.8, -AXLE], [0.8, -AXLE], [-0.8, AXLE], [0.8, AXLE]].map(([x, z]) => { const w = wheel(); w.g.position.set(x * 1.025, R, z); root.add(w.g); return w; });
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
  fuse(cockpit, [body]);
  const helm = new THREE.Group(), rim = new THREE.Group();
  rim.add(mesh(new THREE.TorusGeometry(0.185, 0.017, 10, 40), trim), box(0.35, 0.035, 0.02, trim), box(0.035, 0.18, 0.02, trim, 0, -0.09), mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 20).rotateX(Math.PI / 2), soft));
  helm.add(fuse(rim)); helm.position.set(0.38, 0.93, -0.22); helm.rotation.x = -0.42; cockpit.add(helm);
  cockpit.add(light2);

  const shiny = [[body, body.reflectivity], [glass, glass.reflectivity], [clear, clear.reflectivity]] as const;
  let turn = 0;
  return {
    root, cockpit,
    update(m, dt) {
      const spin = -m.distance / R;
      wheels.forEach((w, i) => { w.spin.rotation.x = spin; w.g.rotation.y = i < 2 ? -m.steer : 0; });
      turn += (m.steer * 5 - turn) * Math.min(1, dt * 9);
      rim.rotation.z = -turn;
      // The painted sky is a daytime one
      for (const [mat, k] of shiny) mat.reflectivity = k * (1 - 0.85 * m.night);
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
