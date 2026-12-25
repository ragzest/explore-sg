import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { F, NetworkCourse, network } from '../network';
import { bar, beam, box, gloss, glow, grain, loft, mesh, mudguard, paint, span, tube } from '../parts';
import { scooterSound } from '../sounds';
import { tours } from '../tours';
import type { Model, TravelMode } from '../types';

const R = 0.12, AXLE = 0.5, DECK = 0.17;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HANDS = { x: 0.23, y: 1.13, z: 0.17 };

function wheel() {
  const g = new THREE.Group(), alloy = gloss('#6d757b', 0.25);
  const tyre = new THREE.LatheGeometry([[0.075, -0.022], [0.09, -0.03], [R - 0.012, -0.026], [R - 0.003, -0.015], [R, 0], [R - 0.003, 0.015], [R - 0.012, 0.026], [0.09, 0.03], [0.075, 0.022]].map(([r, y]) => new THREE.Vector2(r, y)), 40).rotateZ(Math.PI / 2);
  g.add(mesh(tyre, paint('#15171a', { side: THREE.DoubleSide })), mesh(new THREE.TorusGeometry(0.077, 0.006, 8, 32).rotateY(Math.PI / 2), alloy, 0.022), mesh(new THREE.TorusGeometry(0.077, 0.006, 8, 32).rotateY(Math.PI / 2), alloy, -0.022), mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.062, 24).rotateZ(Math.PI / 2), alloy));
  for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5; g.add(bar(V(0, Math.cos(a) * 0.03, Math.sin(a) * 0.03), V(0, Math.cos(a) * 0.078, Math.sin(a) * 0.078), 0.013, alloy, 0.009)); }
  return g;
}

/** Front wheel, white stem and handlebar: everything that turns when steering. */
function front(lime: THREE.Material) {
  const g = new THREE.Group(), white = gloss('#eceeec', 0.08), dark = paint('#1d2023', { shininess: 45 }), rubber = grain('#1b1d1f', 14, 3), metal = gloss('#30353a', 0.15), w = wheel();
  w.position.y = R;
  const guard = mudguard(R + 0.016, 0.085, -1.15, 1.0, lime);
  guard.position.y = R;
  // The stem is a flattened tube that narrows towards the top
  const stem = [[0.22, -0.01, 0.036, 0.052], [0.3, 0.004, 0.034, 0.05], [0.6, 0.053, 0.027, 0.038], [0.95, 0.112, 0.024, 0.03], [1.06, 0.13, 0.024, 0.028]].map(([y, z, rx, rz]) => Array.from({ length: 18 }, (_, i) => { const a = (-i / 18) * Math.PI * 2; return [Math.cos(a) * rx, y, z + Math.sin(a) * rz] as [number, number, number]; }));
  g.add(w, guard, loft(stem, white, { closed: true }), mesh(new THREE.CylinderGeometry(0.04, 0.043, 0.05, 20), metal, 0, 0.33, 0.012, 0.16));
  for (const s of [1, -1]) {
    g.add(bar(V(s * 0.05, R, 0), V(s * 0.05, 0.25, -0.004), 0.013, metal), mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.016, 12).rotateZ(Math.PI / 2), metal, s * 0.064, R, 0), box(0.11, 0.024, 0.045, metal, 0, 0.258, -0.004));
    g.add(tube([[0, HANDS.y - 0.015, HANDS.z - 0.03], [s * 0.12, HANDS.y - 0.012, HANDS.z - 0.028], [s * 0.2, HANDS.y, HANDS.z - 0.008], [s * 0.31, HANDS.y, HANDS.z + 0.012]], 0.0125, metal), bar(V(s * 0.175, HANDS.y, HANDS.z - 0.012), V(s * 0.305, HANDS.y, HANDS.z + 0.011), 0.0175, rubber), mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.01, 16).rotateZ(Math.PI / 2), dark, s * 0.31, HANDS.y, HANDS.z + 0.012));
    g.add(tube([[s * 0.15, HANDS.y - 0.01, HANDS.z - 0.04], [s * 0.2, HANDS.y - 0.016, HANDS.z - 0.062], [s * 0.28, HANDS.y - 0.02, HANDS.z - 0.05]], 0.0055, metal), tube([[s * 0.15, HANDS.y - 0.01, HANDS.z - 0.045], [s * 0.1, HANDS.y - 0.03, HANDS.z - 0.1], [s * 0.03, HANDS.y - 0.14, HANDS.z - 0.095], [s * 0.012, 0.8, 0.045]], 0.004, dark));
  }
  const display = mesh(new RoundedBoxGeometry(0.095, 0.03, 0.105, 4, 0.013), dark, 0, 1.13, 0.142, 0.35);
  g.add(display, mesh(new THREE.PlaneGeometry(0.062, 0.05).rotateX(-Math.PI / 2 + 0.35), glow('#b8f05a'), 0, 1.1475, 0.147), mesh(new THREE.CylinderGeometry(0.031, 0.026, 0.05, 20).rotateX(Math.PI / 2), dark, 0, 1.03, 0.085), mesh(new THREE.CircleGeometry(0.026, 20), glow('#fff6dc'), 0, 1.03, 0.059, 0, Math.PI));
  g.add(mesh(new THREE.SphereGeometry(0.02, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), gloss('#c9ced2', 0.4), -0.125, HANDS.y, HANDS.z - 0.028));
  return { g, w };
}

function model(): Model {
  const root = new THREE.Group(), lime = gloss('#8bd016', 0.07), dark = paint('#1d2023', { shininess: 45 }), mat = grain('#26292b', 26, 5);
  const skin = paint('#b98260'), jacket = paint('#73745a'), jeans = paint('#2f5c93'), shoe = paint('#2b2c2e'), sole = paint('#d9d8d2');
  const deck = () => {
    const g = new THREE.Group(), plan = (y: number, w: number, z0: number, z1: number) => Array.from({ length: 36 }, (_, i) => { const a = (i / 36) * Math.PI * 2, k = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p; return [k(Math.sin(a), 0.35) * w, y, (z0 + z1) / 2 + (k(Math.cos(a), 0.3) * (z1 - z0)) / 2] as [number, number, number]; });
    g.add(loft([plan(DECK - 0.075, 0.07, -0.3, 0.33), plan(DECK - 0.06, 0.09, -0.34, 0.37), plan(DECK - 0.02, 0.098, -0.36, 0.385), plan(DECK - 0.008, 0.092, -0.352, 0.378)], lime, { closed: true }), loft([plan(DECK - 0.01, 0.08, -0.34, 0.365), plan(DECK, 0.077, -0.335, 0.36)], mat, { closed: true }));
    g.add(tube([[0, DECK - 0.04, -0.3], [0, DECK - 0.02, -0.39], [0, 0.26, -0.462], [0, 0.34, -0.485]], 0.031, lime), bar(V(-0.09, DECK - 0.05, 0.16), V(-0.12, 0.05, 0.27), 0.008, dark));
    return g;
  };
  root.add(deck());
  const back = wheel(); back.position.set(0, R, AXLE); root.add(back);
  const guard = mudguard(R + 0.022, 0.108, -1.0, 1.55, lime); guard.position.set(0, R, AXLE); root.add(guard);
  const tail = glow('#c8261a'), chrome = gloss('#8d9499', 0.3);
  // Tail light in a black frame on the slope of the mudguard
  const lamp = new THREE.Group();
  lamp.add(mesh(new RoundedBoxGeometry(0.076, 0.046, 0.02, 3, 0.008), dark), mesh(new RoundedBoxGeometry(0.06, 0.03, 0.012, 3, 0.005), tail, 0, 0, 0.008), box(0.06, 0.003, 0.002, dark, 0, 0, 0.0145));
  lamp.position.set(0, R + Math.cos(0.95) * 0.163, AXLE + Math.sin(0.95) * 0.163); lamp.rotation.x = -Math.PI / 2 + 0.95 + 0.12; root.add(lamp);
  for (const s of [1, -1]) root.add(tube([[s * 0.068, R, AXLE + 0.01], [s * 0.072, R + 0.004, AXLE - 0.08], [s * 0.08, DECK - 0.03, 0.34]], 0.013, dark), mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.014, 6).rotateZ(Math.PI / 2), chrome, s * 0.083, R, AXLE), mesh(new RoundedBoxGeometry(0.012, 0.05, 0.075, 2, 0.005), dark, s * 0.072, R + 0.012, AXLE));
  const fork = front(lime); fork.g.position.z = -AXLE; root.add(fork.g);

  // Rider, standing with the left foot on the deck and the right one free to push
  const rider = new THREE.Group(), hip = V(0, 1.03, 0.1), chest = V(0, 1.46, -0.02);
  const torso = bar(hip, chest, 0.14, jacket, 0.175); torso.scale.x = 1.16; rider.add(torso);
  rider.add(mesh(new THREE.SphereGeometry(0.15, 14, 10), jeans, 0, 1.0, 0.1), mesh(new THREE.SphereGeometry(0.178, 14, 10), jacket, 0, 1.46, -0.02), box(0.3, 0.035, 0.22, paint('#2a211a'), 0, 1.09, 0.09));
  rider.add(bar(chest, V(0, 1.66, -0.06), 0.055, skin), mesh(new THREE.SphereGeometry(0.108, 18, 14), skin, 0, 1.74, -0.075), mesh(new THREE.SphereGeometry(0.114, 16, 12, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.36), paint('#4a2d1c'), 0, 1.745, -0.062));
  const helmet = new THREE.Group(), vent = paint('#17191b');
  helmet.position.set(0, 1.77, -0.07); helmet.rotation.x = -0.1; helmet.scale.z = 1.18;
  helmet.add(mesh(new THREE.SphereGeometry(0.134, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.53), paint('#f4f4ef', { shininess: 60 })), mesh(new THREE.TorusGeometry(0.132, 0.011, 6, 28).rotateX(Math.PI / 2), vent, 0, -0.008, 0));
  for (const x of [-0.055, 0, 0.055]) for (const a of [0.45, 0.95]) { const v = mesh(new THREE.SphereGeometry(0.02, 8, 6), vent, x, Math.cos(a) * 0.126, Math.sin(a) * 0.126); v.scale.set(0.8, 0.5, 1.5); v.rotation.x = a; helmet.add(v); }
  rider.add(helmet);
  const pack = new THREE.Group(), cloth = paint('#232f45'), cord = paint('#e0672c');
  pack.position.set(0, 1.3, 0.21); pack.rotation.x = -0.24;
  pack.add(mesh(new RoundedBoxGeometry(0.31, 0.47, 0.17, 3, 0.05), cloth), mesh(new RoundedBoxGeometry(0.27, 0.2, 0.06, 3, 0.022), paint('#2d3b55'), 0, -0.12, 0.085), box(0.045, 0.024, 0.01, glow('#e2382a'), 0, -0.06, 0.117));
  for (const s of [1, -1]) pack.add(bar(V(s * 0.09, 0.2, 0.086), V(s * 0.09, -0.02, 0.092), 0.005, cord), bar(V(s * 0.11, 0.21, -0.06), V(s * 0.14, 0.13, -0.27), 0.021, cloth));
  rider.add(pack);
  const limb = (r: number, m: THREE.Material, r2: number) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, 1, 12), m); rider.add(o); return o; };
  const ball = (r: number, m: THREE.Material) => { const o = mesh(new THREE.SphereGeometry(r, 12, 9), m); rider.add(o); return o; };
  const legs = [-1, 1].map((s) => {
    const foot = new THREE.Group();
    foot.add(mesh(new RoundedBoxGeometry(0.092, 0.075, 0.26, 3, 0.03), shoe, 0, 0.055, -0.045), box(0.094, 0.026, 0.262, sole, 0, 0.013, -0.045));
    rider.add(foot);
    return { s, foot, thigh: limb(0.092, jeans, 0.07), shin: limb(0.07, jeans, 0.056), knee: ball(0.071, jeans) };
  });
  const arms = [-1, 1].map((s) => ({ s, upper: limb(0.062, jacket, 0.052), lower: limb(0.052, jacket, 0.038), elbow: ball(0.053, jacket), palm: ball(0.043, skin) }));
  root.add(rider);
  const light = beam(3.2, 10, '#fff1cf'); light.position.z -= 0.6; root.add(light);

  // First person: deck, stem, handlebar and hands
  const cockpit = new THREE.Group(), own = front(lime), light2 = light.clone();
  own.g.position.z = -AXLE;
  for (const s of [1, -1]) { const h = mesh(new THREE.SphereGeometry(0.043, 12, 10), skin, s * HANDS.x, HANDS.y, HANDS.z + 0.005); h.scale.set(1.2, 0.8, 1); own.g.add(h, bar(V(s * 0.24, HANDS.y, HANDS.z + 0.04), V(s * 0.36, 1.24, 0.6), 0.04, jacket, 0.058)); }
  cockpit.add(deck(), own.g, light2);

  let kick = 0, push = 0, still = 1;
  const hipAt = V(0, 0, 0), knee = V(0, 0, 0), ankle = V(0, 0, 0), hand = V(0, 0, 0), elbow = V(0, 0, 0), from = V(0, 0, 0);
  return {
    root, cockpit,
    update(m, dt) {
      const v = Math.abs(m.speed), soft = Math.min(1, dt * 6);
      fork.w.rotation.x = back.rotation.x = own.w.rotation.x = -m.distance / R;
      fork.g.rotation.y = own.g.rotation.y = -m.steer * 1.3;
      // A few pushes to get going, then the motor takes over and the foot trails
      push += ((m.throttle && v > 0.05 && v < 3.4 ? 1 : 0) - push) * soft;
      still += ((v < 0.25 ? 1 : 0) - still) * soft;
      kick += dt * (4 + v * 1.2) * (push > 0.05 ? 1 : 0);
      const swing = Math.sin(kick), lift = Math.max(0, -Math.cos(kick));
      const bob = push * swing * 0.018;
      rider.position.y = bob;
      for (const { s, foot, thigh, shin, knee: joint } of legs) {
        if (s < 0) { foot.position.set(-0.025, DECK - bob, -0.04); foot.rotation.set(0, 0.12, 0); }
        else {
          const free = 1 - push - still * (1 - push);
          foot.position.set(0.2 + 0.09 * free, push * (0.02 + lift * 0.13) + still * (1 - push) * 0.003 + free * 0.17 - bob, push * (0.12 + swing * 0.34) + still * (1 - push) * 0.04 + free * 0.34);
          foot.rotation.set(-(push * Math.max(0, swing) * 0.5 + free * 0.5), -0.1, 0);
        }
        ankle.set(0, 0.11, 0.03).applyEuler(foot.rotation).add(foot.position);
        hipAt.set(s * 0.085, hip.y - 0.03, hip.z);
        const L1 = 0.45, L2 = 0.45, d = Math.min(L1 + L2 - 0.005, hipAt.distanceTo(ankle)), c = d / 2, h = Math.sqrt(Math.max(0, L1 * L1 - c * c));
        const uy = (ankle.y - hipAt.y) / d, uz = (ankle.z - hipAt.z) / d;
        // The knee is where thigh and shin meet, always bending forward
        knee.set((hipAt.x + ankle.x) / 2 + s * 0.012, hipAt.y + uy * c + uz * h, hipAt.z + uz * c + uy * h);
        span(thigh, hipAt, knee); span(shin, knee, ankle); joint.position.copy(knee);
      }
      const a = fork.g.rotation.y;
      for (const { s, upper, lower, elbow: joint, palm } of arms) {
        const lx = s * HANDS.x, lz = HANDS.z;
        hand.set(lx * Math.cos(a) + lz * Math.sin(a), HANDS.y - bob, -AXLE + lz * Math.cos(a) - lx * Math.sin(a));
        from.set(s * 0.185, 1.47, -0.02); elbow.copy(from).lerp(hand, 0.5); elbow.x += s * 0.13; elbow.y -= 0.05; elbow.z += 0.05;
        span(upper, from, elbow); span(lower, elbow, hand); joint.position.copy(elbow); palm.position.copy(hand);
      }
      tail.color.set(m.braking ? '#ff3b26' : '#c8261a');
      for (const l of [light, light2]) (l.material as THREE.MeshBasicMaterial).opacity = 0.45 * m.night;
    },
  };
}

/** Stand-up electric scooter. 25 km/h is the LTA limit on cycling and shared paths, so it looks for one of those to start on. */
export const scooter: TravelMode = {
  id: 'scooter', name: 'Electric scooter', icon: 'scooter', horn: 'bell', nowhere: 'No path near there, so you start at Marina Bay',
  body: { length: 1.2, width: 0.6, wheelbase: 1, maxSpeed: 25 / 3.6, maxReverse: 1.2, accel: 2.3, brake: 4.5, coast: 0.6, grip: 3.2, steer: 0.6, steerTime: 0.32, lean: 0.07 },
  eyes: { back: 4.1, up: 2.3, ahead: 2.4, eye: [0, 1.74, 0.16], tilt: 0.38 },
  home: { x: 2560, y: -8170, heading: 1 },
  course: (ctx) => new NetworkCourse(network(ctx), F.BIKE, { oneWay: false, prefer: (e) => (e.flags & F.CYCLE ? -60 : e.cls === 7 ? -20 : 0) }),
  routes: (ctx) => tours(ctx, 'bicycle', 6.4),
  model,
  sound: scooterSound,
};
