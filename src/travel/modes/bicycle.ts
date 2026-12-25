import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { F, NetworkCourse, network } from '../network';
import { bar, beam, box, glow, mesh, paint, span } from '../parts';
import { cycleSound } from '../sounds';
import type { Context, Model, TravelMode } from '../types';

const R = 0.34, AXLE = 0.53, CRANK = 0.165;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function wheel() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.TorusGeometry(R - 0.02, 0.02, 8, 36).rotateY(Math.PI / 2), paint('#1c1e20')), mesh(new THREE.TorusGeometry(R - 0.045, 0.01, 6, 36).rotateY(Math.PI / 2), paint('#c9ced2', { shininess: 80 })));
  const spoke = paint('#aab0b5');
  for (let i = 0; i < 9; i++) { const a = (i * Math.PI) / 9; g.add(bar(V(0, Math.cos(a) * (R - 0.05), Math.sin(a) * (R - 0.05)), V(0, -Math.cos(a) * (R - 0.05), -Math.sin(a) * (R - 0.05)), 0.003, spoke)); }
  g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.09, 10).rotateZ(Math.PI / 2), spoke));
  return g;
}

/** Handlebar with grips, brake levers, a bell and a front light. */
function bars() {
  const g = new THREE.Group(), metal = paint('#30363b'), grip = paint('#17191b');
  g.add(bar(V(-0.3, 0, 0), V(0.3, 0, 0), 0.014, metal), bar(V(0, 0, 0), V(0, -0.14, 0.05), 0.018, metal));
  for (const s of [1, -1]) g.add(bar(V(s * 0.18, 0, 0), V(s * 0.31, 0, 0.02), 0.019, grip), bar(V(s * 0.17, -0.012, -0.03), V(s * 0.27, -0.02, -0.055), 0.006, metal));
  g.add(mesh(new THREE.SphereGeometry(0.026, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), paint('#d9b45a', { shininess: 100 }), -0.12, 0.015, 0), mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.06, 12).rotateX(Math.PI / 2), metal, 0, 0.005, -0.05), mesh(new THREE.CircleGeometry(0.024, 14), glow('#fff6dc'), 0, 0.005, -0.082, 0, Math.PI));
  return g;
}

function model(): Model {
  const root = new THREE.Group(), frame = paint('#1f8a84', { shininess: 70 }), metal = paint('#33393e'), skin = paint('#b98260'), shirt = paint('#e6533f'), shorts = paint('#27343d'), shoe = paint('#f1f1ec');
  const crank = V(0, 0.29, 0.06), head = V(0, 0.8, -0.34), rear = V(0, R, AXLE);
  root.add(bar(crank, V(0, 0.8, 0.18), 0.018, frame), bar(crank, V(0, 0.66, -0.36), 0.021, frame), bar(V(0, 0.72, 0.16), V(0, 0.77, -0.33), 0.018, frame), bar(V(0, 0.66, -0.37), head, 0.022, frame));
  for (const s of [0.045, -0.045]) root.add(bar(V(s, R, AXLE), V(s * 0.4, 0.74, 0.17), 0.01, frame), bar(V(s, R, AXLE), V(s, 0.29, 0.06), 0.011, frame));
  root.add(box(0.13, 0.045, 0.26, metal, 0, 0.885, 0.22), box(0.05, 0.04, 0.02, glow('#ff3b26'), 0, 0.72, 0.27));
  const back = wheel(); back.position.copy(rear); root.add(back);
  // Everything that turns with the bars
  const fork = new THREE.Group(), front = wheel(), top = bars();
  fork.position.set(0, 0, -AXLE);
  front.position.y = R; top.position.set(0, 0.98, 0.19);
  fork.add(front, top);
  for (const s of [0.045, -0.045]) fork.add(bar(V(s, R, 0), V(s * 0.6, 0.72, 0.16), 0.011, frame));
  root.add(fork);
  const chainset = new THREE.Group();
  chainset.position.copy(crank);
  chainset.add(mesh(new THREE.TorusGeometry(0.085, 0.008, 6, 24).rotateY(Math.PI / 2), metal, 0.05), bar(V(0.075, 0, 0), V(0.075, CRANK, 0), 0.01, metal), bar(V(-0.075, 0, 0), V(-0.075, -CRANK, 0), 0.01, metal));
  root.add(chainset);
  const foot = [1, -1].map((s) => { const p = box(0.09, 0.02, 0.07, metal), b = box(0.085, 0.07, 0.25, shoe); p.position.x = b.position.x = s * 0.11; root.add(p, b); return { s, p, b }; });

  // Rider
  const rider = new THREE.Group(), hip = V(0, 0.95, 0.2), chest = V(0, 1.4, -0.06);
  const torso = bar(hip, chest, 0.135, shirt, 0.17); torso.scale.x = 1.15; rider.add(torso);
  rider.add(mesh(new THREE.SphereGeometry(0.15, 14, 10), shorts, 0, 0.95, 0.2), mesh(new THREE.SphereGeometry(0.17, 14, 10), shirt, 0, 1.4, -0.06));
  rider.add(bar(chest, V(0, 1.56, -0.12), 0.055, skin), mesh(new THREE.SphereGeometry(0.108, 18, 14), skin, 0, 1.65, -0.14));
  const helmet = mesh(new THREE.SphereGeometry(0.13, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), paint('#f4f4ef', { shininess: 60 }), 0, 1.68, -0.135, -0.12); helmet.scale.z = 1.18; rider.add(helmet);
  const pack = new THREE.Group(), cloth = paint('#2f4a63');
  pack.position.set(0, 1.27, 0.2); pack.rotation.x = -0.5;
  pack.add(mesh(new RoundedBoxGeometry(0.28, 0.4, 0.16, 3, 0.05), cloth), mesh(new RoundedBoxGeometry(0.21, 0.16, 0.06, 3, 0.025), paint('#3f5f7c'), 0, -0.07, 0.09), box(0.06, 0.02, 0.01, glow('#f0c14b'), 0, 0.07, 0.083));
  for (const s of [1, -1]) pack.add(bar(V(s * 0.1, 0.19, -0.05), V(s * 0.13, 0.12, -0.24), 0.018, cloth));
  rider.add(pack, mesh(new THREE.SphereGeometry(0.112, 16, 12, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.38), paint('#241a15'), 0, 1.652, -0.128));
  const limb = (r: number, m: THREE.Material, r2 = r) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, 1, 10), m); rider.add(o); return o; };
  const legs = [1, -1].map((s) => ({ s, thigh: limb(0.085, shorts, 0.06), shin: limb(0.058, skin, 0.042), knee: rider.add(mesh(new THREE.SphereGeometry(0.06, 10, 8), skin)).children.at(-1)! }));
  const arms = [1, -1].map((s) => ({ s, upper: limb(0.05, shirt, 0.042), lower: limb(0.04, skin, 0.032), hand: rider.add(mesh(new THREE.SphereGeometry(0.042, 10, 8), skin)).children.at(-1)! }));
  root.add(rider);
  const light = beam(3.4, 11, '#fff1cf'); light.position.z -= 0.6; root.add(light);

  // First person: bars, hands and the front wheel
  const cockpit = new THREE.Group(), steer = new THREE.Group(), wheel2 = wheel(), hold = bars(), light2 = light.clone();
  steer.position.set(0, 0, -AXLE); wheel2.position.y = R; hold.position.set(0, 0.98, 0.19);
  steer.add(wheel2, hold);
  for (const s of [0.045, -0.045]) steer.add(bar(V(s, R, 0), V(s * 0.6, 0.72, 0.16), 0.011, frame));
  for (const s of [1, -1]) { const h = mesh(new THREE.SphereGeometry(0.043, 12, 10), skin, s * 0.24, 1.0, 0.2); h.scale.set(1.15, 0.8, 1); steer.add(h, bar(V(s * 0.245, 1.0, 0.24), V(s * 0.3, 1.12, 0.62), 0.036, skin, 0.05)); }
  cockpit.add(steer, bar(V(0, 0.77, -0.33), V(0, 0.74, 0.1), 0.018, frame), light2);

  let pedal = 0, effort = 0;
  const knee = V(0, 0, 0), ankle = V(0, 0, 0), from = V(0, 0, 0), hand = V(0, 0, 0), elbow = V(0, 0, 0);
  return {
    root, cockpit,
    update(m, dt) {
      const roll = -m.distance / R;
      front.rotation.x = back.rotation.x = wheel2.rotation.x = roll;
      fork.rotation.y = steer.rotation.y = -m.steer * 1.4;
      effort += ((m.throttle && Math.abs(m.speed) > 0.1 ? 1 : 0) - effort) * Math.min(1, dt * 5);
      pedal -= Math.min(Math.abs(m.speed) * 1.05, 9.5) * effort * dt;
      chainset.rotation.x = pedal;
      foot.forEach(({ s, p, b }, i) => {
        const a = pedal + (s > 0 ? 0 : Math.PI), y = crank.y + Math.cos(a) * CRANK, z = crank.z + Math.sin(a) * CRANK;
        p.position.y = y; p.position.z = z; b.position.y = y + 0.045; b.position.z = z + 0.03; b.rotation.x = Math.sin(a) * 0.22;
        // Two-bone leg: the knee is where thigh and shin meet, always bending forward
        ankle.set(s * 0.1, y + 0.1, z + 0.08); from.set(s * 0.09, hip.y, hip.z - 0.02);
        const L1 = 0.43, L2 = 0.44, d = Math.min(L1 + L2 - 0.01, from.distanceTo(ankle)), c = (L1 * L1 + d * d - L2 * L2) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - c * c));
        const uy = (ankle.y - from.y) / d, uz = (ankle.z - from.z) / d;
        knee.set(s * 0.115, from.y + uy * c + uz * h, from.z + uz * c + uy * h);
        const leg = legs[i];
        span(leg.thigh, from, knee); span(leg.shin, knee, ankle); leg.knee.position.copy(knee);
      });
      arms.forEach(({ s, upper, lower, hand: palm }) => {
        const a = fork.rotation.y, lx = s * 0.24, lz = 0.2;
        hand.set(lx * Math.cos(a) + lz * Math.sin(a), 1.0, -AXLE + lz * Math.cos(a) - lx * Math.sin(a));
        from.set(s * 0.17, 1.41, -0.06); elbow.copy(from).lerp(hand, 0.52); elbow.x += s * 0.05; elbow.y -= 0.05;
        span(upper, from, elbow); span(lower, elbow, hand); palm.position.copy(hand);
      });
      rider.position.x = Math.sin(pedal) * 0.012 * effort;
      for (const l of [light, light2]) (l.material as THREE.MeshBasicMaterial).opacity = 0.45 * m.night;
    },
  };
}

/** Anywhere a bicycle may go, keeping to cycling paths where there is a choice. */
export const cyclePaths = (ctx: Context) => new NetworkCourse(network(ctx), F.BIKE, { oneWay: false, prefer: (e) => (e.flags & F.CYCLE ? -25 : 0) });

export const bicycle: TravelMode = {
  id: 'bicycle', name: 'Bicycle', icon: 'bicycle', nowhere: 'No path near there, so you start at Marina Bay',
  body: { length: 1.75, width: 0.6, wheelbase: 1.06, maxSpeed: 7.5, maxReverse: 1.2, accel: 1.8, brake: 4.5, coast: 0.45, grip: 3.6, steer: 0.62, steerTime: 0.4, lean: 0.075, sprint: 1.4 },
  eyes: { back: 3.7, up: 2.05, ahead: 5, eye: [0, 1.62, 0.3], tilt: 0.27 },
  home: { x: 2560, y: -8170, heading: 1 },
  course: cyclePaths,
  model,
  sound: cycleSound,
};
