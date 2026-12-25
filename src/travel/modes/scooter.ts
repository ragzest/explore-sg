import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bar, beam, box, glow, mesh, paint, span } from '../parts';
import { scooterSound } from '../sounds';
import type { Model, TravelMode } from '../types';
import { cyclePaths } from './bicycle';

const R = 0.125, AXLE = 0.5, DECK = 0.17, BARS = 1.13, LEG = 0.47;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const GREEN = '#8fd62a';

function wheel() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.TorusGeometry(R - 0.03, 0.03, 10, 28).rotateY(Math.PI / 2), paint('#17191a')), mesh(new THREE.CylinderGeometry(R - 0.045, R - 0.045, 0.05, 20).rotateZ(Math.PI / 2), paint('#4a5055', { shininess: 60 })));
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.add(box(0.056, 0.022, 0.05, paint('#2a2e31'), 0, Math.cos(a) * 0.045, Math.sin(a) * 0.045)); g.children.at(-1)!.rotation.x = a; }
  return g;
}

/** Front wheel, fork, stem and handlebar: everything that turns. Origin at the front axle, on the ground. */
function steering() {
  const g = new THREE.Group(), w = wheel(), white = paint('#eef0ea', { shininess: 60 }), dark = paint('#26292c'), grip = paint('#141516'), green = paint(GREEN, { shininess: 60 });
  w.position.y = R;
  g.add(w);
  for (const s of [1, -1]) g.add(bar(V(s * 0.05, R, 0), V(s * 0.045, 0.31, 0.03), 0.014, dark));
  const guard = mesh(new THREE.CylinderGeometry(R + 0.025, R + 0.025, 0.085, 20, 1, true, -0.9, 2.1).rotateZ(Math.PI / 2), green, 0, R); (guard.material as THREE.Material).side = THREE.DoubleSide;
  g.add(guard, box(0.12, 0.05, 0.08, green, 0, 0.3, 0.03), bar(V(0, 0.29, 0.03), V(0, BARS - 0.05, 0.19), 0.036, white, 0.028), box(0.055, 0.2, 0.012, green, 0, 0.56, 0.032));
  g.add(bar(V(-0.27, BARS, 0.2), V(0.27, BARS, 0.2), 0.014, dark), mesh(new RoundedBoxGeometry(0.1, 0.045, 0.09, 3, 0.015), dark, 0, BARS + 0.012, 0.19, 0.3), mesh(new THREE.PlaneGeometry(0.066, 0.04), glow('#bff27a'), 0, BARS + 0.04, 0.2, -1.2));
  for (const s of [1, -1]) g.add(bar(V(s * 0.17, BARS, 0.2), V(s * 0.29, BARS, 0.215), 0.02, grip), bar(V(s * 0.16, BARS - 0.01, 0.17), V(s * 0.26, BARS - 0.015, 0.145), 0.006, dark));
  g.add(mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.05, 14).rotateX(Math.PI / 2), dark, 0, BARS - 0.08, 0.135), mesh(new THREE.CircleGeometry(0.026, 16), glow('#fff8e2'), 0, BARS - 0.08, 0.108, 0, Math.PI));
  return { g, w };
}

function board() {
  const g = new THREE.Group(), green = paint(GREEN, { shininess: 60 }), dark = paint('#1d2022'), w = wheel();
  g.add(mesh(new RoundedBoxGeometry(0.2, 0.07, 0.62, 3, 0.025), green, 0, DECK - 0.045, 0.02), mesh(new RoundedBoxGeometry(0.165, 0.012, 0.56, 2, 0.005), dark, 0, DECK - 0.006, 0.02), box(0.14, 0.03, 0.5, dark, 0, DECK - 0.09, 0.02));
  g.add(bar(V(0, DECK - 0.03, -0.27), V(0, 0.3, -AXLE + 0.04), 0.034, green));
  // Mudguard with its brake light, over the back wheel
  g.add(mesh(new RoundedBoxGeometry(0.12, 0.05, 0.26, 3, 0.022), green, 0, 0.285, 0.47, -0.12), mesh(new RoundedBoxGeometry(0.12, 0.17, 0.05, 3, 0.022), green, 0, 0.21, 0.62, -0.22), mesh(new RoundedBoxGeometry(0.12, 0.14, 0.06, 3, 0.02), green, 0, 0.215, 0.335, 0.5));
  for (const s of [1, -1]) g.add(bar(V(s * 0.055, R, AXLE), V(s * 0.075, DECK - 0.04, 0.27), 0.013, dark), mesh(new THREE.SphereGeometry(0.02, 8, 6), dark, s * 0.06, R, AXLE));
  g.add(mesh(new THREE.BoxGeometry(0.08, 0.034, 0.012), paint('#2a0f0d'), 0, 0.25, 0.645, -0.22));
  const lamp = box(0.062, 0.02, 0.012, glow('#ff3524'), 0, 0.25, 0.65); lamp.rotation.x = -0.22; g.add(lamp);
  w.position.set(0, R, AXLE); g.add(w);
  return { g, w, lamp };
}

function model(): Model {
  const root = new THREE.Group(), rear = board(), front = steering(), lean = new THREE.Group();
  const jacket = paint('#6b7048', { shininess: 6 }), jeans = paint('#2f5e9e', { shininess: 6 }), skin = paint('#b98260'), shoe = paint('#24282b'), sole = paint('#d9d8d0'), pack = paint('#1f2c40', { shininess: 10 }), cord = paint('#e0632f');
  front.g.position.z = -AXLE;
  root.add(rear.g, front.g);

  // Rider, standing. Built around the hips so the whole body can dip and shift with a kick.
  const rider = new THREE.Group(), body = new THREE.Group(), HIP = 1.07;
  const torso = bar(V(0, 0.02, 0), V(0, 0.45, -0.07), 0.14, jacket, 0.185); torso.scale.z = 0.72; body.add(torso);
  const hips = mesh(new THREE.SphereGeometry(0.155, 16, 12), jeans, 0, -0.03, 0.01); hips.scale.set(1.05, 0.85, 0.85); body.add(hips, bar(V(0, 0.03, 0.002), V(0, 0.065, -0.004), 0.142, paint('#33281f')));
  body.children.at(-1)!.scale.z = 0.74;
  const yoke = mesh(new THREE.SphereGeometry(0.19, 18, 12), jacket, 0, 0.44, -0.07); yoke.scale.set(1.12, 0.56, 0.72); body.add(yoke);
  body.add(bar(V(0, 0.5, -0.07), V(0, 0.64, -0.1), 0.055, skin), mesh(new THREE.TorusGeometry(0.066, 0.02, 8, 18).rotateX(Math.PI / 2 - 0.2), jacket, 0, 0.535, -0.078));
  const head = new THREE.Group(), helmet = mesh(new THREE.SphereGeometry(0.133, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), paint('#f3f3ee', { shininess: 70 }), 0, 0.03, 0.005, -0.1), black = paint('#1c1e20');
  helmet.scale.z = 1.2;
  head.position.set(0, 0.72, -0.12);
  head.add(mesh(new THREE.SphereGeometry(0.106, 18, 14), skin), helmet, mesh(new THREE.SphereGeometry(0.111, 18, 12, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.32), paint('#3a2418'), 0, 0, 0.012), mesh(new THREE.TorusGeometry(0.128, 0.013, 6, 26).rotateX(Math.PI / 2 - 0.1), black, 0, 0.028, 0.005));
  head.children.at(-1)!.scale.z = 1.2;
  for (const [x, a] of [[0, 0.75], [0.055, 0.8], [-0.055, 0.8], [0, 0.35], [0.06, 0.38], [-0.06, 0.38]]) { const vent = mesh(new THREE.SphereGeometry(0.02, 8, 6), black, x, 0.03 + Math.cos(a) * 0.128, Math.sin(a) * 0.155); vent.scale.set(0.7, 0.5, 1.7); vent.rotation.x = a; head.add(vent); }
  for (const s of [1, -1]) head.add(bar(V(s * 0.108, 0.02, 0.02), V(s * 0.06, -0.115, -0.05), 0.006, black));
  body.add(head);
  const bag = new THREE.Group();
  bag.position.set(0, 0.27, 0.15); bag.rotation.x = -0.14;
  bag.add(mesh(new RoundedBoxGeometry(0.29, 0.44, 0.15, 4, 0.05), pack), mesh(new RoundedBoxGeometry(0.24, 0.17, 0.05, 3, 0.022), paint('#2a3a52', { shininess: 10 }), 0, -0.105, 0.085), box(0.035, 0.018, 0.008, glow('#e8402c'), 0, -0.05, 0.113), bar(V(-0.05, 0.215, 0.01), V(0.05, 0.215, 0.01), 0.012, pack));
  for (const s of [1, -1]) bag.add(bar(V(s * 0.09, 0.19, 0.074), V(s * 0.09, -0.02, 0.08), 0.0045, cord), bar(V(s * 0.1, 0.2, -0.04), V(s * 0.125, 0.13, -0.27), 0.022, pack), bar(V(s * 0.125, 0.13, -0.27), V(s * 0.14, -0.14, -0.2), 0.018, pack));
  body.add(bag);
  rider.add(body);
  const limb = (r: number, r2: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, 1, 12), m); rider.add(o); return o; };
  const ball = (r: number, m: THREE.Material) => { const o = mesh(new THREE.SphereGeometry(r, 12, 10), m); rider.add(o); return o; };
  const legs = [-1, 1].map((s) => {
    const foot = new THREE.Group();
    foot.add(mesh(new RoundedBoxGeometry(0.09, 0.075, 0.26, 3, 0.03), shoe, 0, -0.045, -0.055), mesh(new RoundedBoxGeometry(0.095, 0.025, 0.27, 2, 0.01), sole, 0, -0.078, -0.055));
    rider.add(foot);
    return { s, thigh: limb(0.088, 0.066, jeans), shin: limb(0.066, 0.056, jeans), knee: ball(0.067, jeans), foot };
  });
  const arms = [1, -1].map((s) => ({ s, upper: limb(0.066, 0.054, jacket), lower: limb(0.055, 0.04, jacket), elbow: ball(0.055, jacket), hand: ball(0.043, skin) }));
  lean.add(rider); root.add(lean);
  const light = beam(3, 10, '#f4f3e4'); light.position.z -= 0.55; root.add(light);

  // First person: bars, hands and sleeves
  const cockpit = new THREE.Group(), view = steering(), light2 = light.clone();
  view.g.position.z = -AXLE;
  for (const s of [1, -1]) { const h = mesh(new THREE.SphereGeometry(0.044, 12, 10), skin, s * 0.235, BARS + 0.012, 0.21); h.scale.set(1.2, 0.8, 1); view.g.add(h, bar(V(s * 0.24, BARS + 0.01, 0.25), V(s * 0.33, BARS + 0.07, 0.56), 0.04, jacket, 0.056)); }
  cockpit.add(view.g, board().g, light2);

  let kick = 0, phase = 0, last = 0, squat = 0;
  const from = V(0, 0, 0), ankle = V(0, 0, 0), knee = V(0, 0, 0), hand = V(0, 0, 0), elbow = V(0, 0, 0);
  return {
    root, cockpit,
    update(m, dt) {
      const v = Math.abs(m.speed), k = Math.min(1, dt * 5);
      front.w.rotation.x = rear.w.rotation.x = view.w.rotation.x = -m.distance / R;
      front.g.rotation.y = view.g.rotation.y = -m.steer * 1.2;
      // Kicks off with the right foot, then rides with both feet on the deck. At rest that foot is on the ground.
      kick += ((v < 3.6 ? 1 : 0) - kick) * k * 0.7;
      phase = v > 0.2 ? phase + dt * (3.2 + v * 0.9) : phase + (0 - Math.sin(phase)) * k;
      const push = Math.min(1, v / 0.6), swing = Math.sin(phase) * push, up = Math.max(0, Math.cos(phase)) * push;
      squat += ((m.braking ? 0.05 : 0) + kick * 0.045 - squat) * k;
      const jolt = Math.sin(m.time * 23) * 0.0025 * Math.min(1, v / 4), hipY = HIP - squat + jolt, hipZ = 0.13 + (m.braking ? 0.04 : 0), hipX = -0.035 * kick;
      body.position.set(hipX, hipY, hipZ);
      body.rotation.x = -0.1 * kick * push - 0.05 * m.throttle + (m.braking ? 0.05 : 0);
      body.rotation.z = m.steer * 0.12;
      for (const { s, thigh, shin, knee: cap, foot } of legs) {
        const free = s > 0 ? kick : 0;
        if (s < 0) ankle.set(-0.025, DECK + 0.09, -0.08); else ankle.set(0.035, DECK + 0.09, 0.2);
        ankle.x += free * (0.165 - 0.0); ankle.y += free * (0.095 + up * 0.13 - ankle.y); ankle.z += free * (0.12 + swing * 0.34 - ankle.z);
        from.set(hipX + s * 0.085, hipY - 0.05, hipZ);
        const d = Math.min(LEG * 2 - 0.005, from.distanceTo(ankle)), h = Math.sqrt(LEG * LEG - (d * d) / 4), uy = (ankle.y - from.y) / d, uz = (ankle.z - from.z) / d;
        // Both leg bones are the same length, so the knee sits over the middle, pushed forward
        knee.set((from.x + ankle.x) / 2 + s * 0.02, from.y + (uy * d) / 2 + uz * h, from.z + (uz * d) / 2 + uy * h);
        elbow.copy(ankle).sub(from).normalize(); ankle.copy(from).addScaledVector(elbow, d);
        span(thigh, from, knee); span(shin, knee, ankle); cap.position.copy(knee);
        foot.position.copy(ankle); foot.rotation.set(-free * push * Math.max(0, swing) * 0.7, s > 0 ? -0.22 * (1 - free) : 0.05, 0);
      }
      body.updateMatrix();
      for (const { s, upper, lower, elbow: cap, hand: palm } of arms) {
        const a = front.g.rotation.y, lx = s * 0.235, lz = 0.2;
        hand.set(lx * Math.cos(a) + lz * Math.sin(a), BARS + 0.01, -AXLE + lz * Math.cos(a) - lx * Math.sin(a));
        from.set(s * 0.19, 0.44, -0.07).applyMatrix4(body.matrix);
        elbow.copy(from).lerp(hand, 0.5); elbow.x += s * 0.13; elbow.y -= 0.06; elbow.z += 0.05;
        span(upper, from, elbow); span(lower, elbow, hand); palm.position.copy(hand); cap.position.copy(elbow);
      }
      if (m.braking !== !!last) { last = m.braking ? 1 : 0; (rear.lamp.material as THREE.MeshBasicMaterial).color.set(last ? '#ff6a52' : '#ff3524'); rear.lamp.scale.setScalar(last ? 1.2 : 1); }
      for (const l of [light, light2]) (l.material as THREE.MeshBasicMaterial).opacity = 0.45 * m.night;
    },
  };
}

/** Stand-up electric scooter. Tops out at 25 km/h, the limit on Singapore's cycling paths, unless Shift is held. */
export const scooter: TravelMode = {
  id: 'scooter', name: 'E-scooter', icon: 'scooter', nowhere: 'No path near there, so you start at Marina Bay',
  body: { length: 1.25, width: 0.6, wheelbase: 1, maxSpeed: 25 / 3.6, maxReverse: 1, accel: 2.6, brake: 4.5, coast: 0.7, grip: 3.4, steer: 0.6, steerTime: 0.32, lean: 0.07, sprint: 1.5 },
  eyes: { back: 3.5, up: 2.15, ahead: 5, eye: [0, 1.78, 0.12], tilt: 0.3 },
  home: { x: 2560, y: -8170, heading: 1 },
  course: cyclePaths,
  model,
  sound: scooterSound,
};
