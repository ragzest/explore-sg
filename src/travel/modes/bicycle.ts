import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { F, NetworkCourse, network } from '../network';
import { bar, beam, box, gloss, glow, grain, loft, mesh, mudguard, paint, span, tube } from '../parts';
import { cycleSound } from '../sounds';
import { tours } from '../tours';
import type { Model, TravelMode } from '../types';

const R = 0.34, AXLE = 0.53, CRANK = 0.165;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function wheel(rear = false) {
  const g = new THREE.Group(), rim = gloss('#2a2e32', 0.18), steel = gloss('#b9c0c5', 0.35);
  const tyre = new THREE.LatheGeometry([[R - 0.04, -0.012], [R - 0.03, -0.019], [R - 0.012, -0.018], [R - 0.002, -0.009], [R, 0], [R - 0.002, 0.009], [R - 0.012, 0.018], [R - 0.03, 0.019], [R - 0.04, 0.012]].map(([r, y]) => new THREE.Vector2(r, y)), 56).rotateZ(Math.PI / 2);
  const hoop = new THREE.LatheGeometry([[R - 0.036, -0.013], [R - 0.05, -0.012], [R - 0.062, 0], [R - 0.05, 0.012], [R - 0.036, 0.013]].map(([r, y]) => new THREE.Vector2(r, y)), 56).rotateZ(Math.PI / 2);
  g.add(mesh(tyre, paint('#17191b', { side: THREE.DoubleSide })), mesh(hoop, rim), mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.09, 16).rotateZ(Math.PI / 2), steel));
  // Crossed spokes, drawn as one mesh of thin lines of metal
  const spokes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 28; i++) {
    const s = i % 2 ? 1 : -1, a = (i / 28) * Math.PI * 2, b = a + (i % 4 < 2 ? 0.75 : -0.75), p = V(s * 0.032, Math.cos(b) * 0.024, Math.sin(b) * 0.024), q = V(0, Math.cos(a) * (R - 0.058), Math.sin(a) * (R - 0.058));
    const o = bar(p, q, 0.0016, steel); o.updateMatrix(); spokes.push(o.geometry.applyMatrix4(o.matrix));
  }
  g.add(new THREE.Mesh(mergeGeometries(spokes), steel));
  for (const s of [1, -1]) g.add(mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.004, 20).rotateZ(Math.PI / 2), steel, s * 0.032));
  // Brake disc on the left, sprocket on the right
  g.add(mesh(new THREE.RingGeometry(0.052, 0.078, 36).rotateY(-Math.PI / 2), gloss('#c5cbd0', 0.4), -0.044), mesh(new THREE.TorusGeometry(0.078, 0.0012, 4, 36).rotateY(Math.PI / 2), steel, -0.044));
  if (rear) for (let i = 0; i < 5; i++) g.add(mesh(new THREE.CylinderGeometry(0.046 - i * 0.005, 0.046 - i * 0.005, 0.0025, 24).rotateZ(Math.PI / 2), steel, 0.036 + i * 0.004));
  return g;
}

/** Handlebar with grips, brake levers, cables, a bell and a front light. */
function bars() {
  const g = new THREE.Group(), metal = gloss('#24282c', 0.16), grip = grain('#1a1c1e', 14, 3);
  g.add(tube([[-0.3, 0, 0.022], [-0.17, 0, 0], [0, -0.004, -0.012], [0.17, 0, 0], [0.3, 0, 0.022]], 0.0125, metal, 32), bar(V(0, -0.012, -0.012), V(0, -0.05, 0.055), 0.017, metal), mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.05, 20), metal, 0, -0.06, 0.06, 0.36));
  for (const s of [1, -1]) {
    g.add(bar(V(s * 0.18, 0, 0.002), V(s * 0.3, 0, 0.022), 0.0175, grip), mesh(new THREE.CylinderGeometry(0.0195, 0.0195, 0.008, 16).rotateZ(Math.PI / 2), metal, s * 0.302, 0, 0.022), box(0.03, 0.022, 0.03, metal, s * 0.155, -0.006, -0.012));
    g.add(tube([[s * 0.155, -0.01, -0.02], [s * 0.19, -0.016, -0.045], [s * 0.27, -0.022, -0.038]], 0.0052, metal), tube([[s * 0.15, -0.005, -0.02], [s * 0.09, 0.0, -0.085], [s * 0.03, -0.1, -0.075], [s * 0.02, -0.28, -0.01]], 0.0035, metal));
  }
  g.add(mesh(new THREE.SphereGeometry(0.024, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), gloss('#d9b45a', 0.4), -0.115, 0.014, 0), mesh(new THREE.CylinderGeometry(0.024, 0.021, 0.055, 18).rotateX(Math.PI / 2), metal, 0, 0.012, -0.05), mesh(new THREE.CircleGeometry(0.02, 18), glow('#fff6dc'), 0, 0.012, -0.079, 0, Math.PI), mesh(new RoundedBoxGeometry(0.06, 0.012, 0.045, 3, 0.005), metal, 0.075, 0.018, 0), mesh(new THREE.PlaneGeometry(0.046, 0.032).rotateX(-Math.PI / 2), glow('#9fb8ae'), 0.075, 0.0247, 0));
  return g;
}

/** Fork legs that sweep forward at the bottom, with the front mudguard. */
function legs(g: THREE.Group, frame: THREE.Material, dark: THREE.Material) {
  for (const s of [1, -1]) g.add(tube([[s * 0.05, R, 0], [s * 0.05, R + 0.08, 0.012], [s * 0.042, 0.66, 0.125], [s * 0.02, 0.72, 0.15]], 0.0105, frame));
  const guard = mudguard(R + 0.018, 0.055, -0.55, 1.75, dark, 0.004);
  guard.position.y = R;
  g.add(mesh(new RoundedBoxGeometry(0.09, 0.035, 0.05, 3, 0.012), frame, 0, 0.7, 0.142, -0.3), guard);
}

function model(): Model {
  const root = new THREE.Group(), frame = gloss('#13716c', 0.1), metal = gloss('#2a2f33', 0.16), dark = paint('#1a1d1f', { shininess: 45 }), steel = gloss('#aab1b6', 0.35), skin = paint('#b98260'), shirt = paint('#e6533f'), shorts = paint('#27343d'), shoe = paint('#f1f1ec');
  const crank = V(0, 0.29, 0.06), head = V(0, 0.8, -0.34), rear = V(0, R, AXLE);
  root.add(bar(crank, V(0, 0.76, 0.17), 0.0165, frame), bar(V(0, 0.302, 0.045), V(0, 0.665, -0.352), 0.021, frame), bar(V(0, 0.715, 0.158), V(0, 0.765, -0.33), 0.0165, frame), bar(V(0, 0.645, -0.375), head, 0.022, frame), bar(V(0, 0.74, 0.165), V(0, 0.86, 0.195), 0.013, metal), mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.025, 18), metal, 0, 0.765, 0.171, 0.24), mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.085, 20).rotateZ(Math.PI / 2), frame, 0, crank.y, crank.z));
  for (const s of [1, -1]) root.add(tube([[s * 0.055, R, AXLE], [s * 0.05, 0.5, 0.36], [s * 0.022, 0.735, 0.168]], 0.0085, frame), tube([[s * 0.055, R, AXLE], [s * 0.05, 0.315, 0.33], [s * 0.03, 0.29, 0.085]], 0.0095, frame), mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.012, 6).rotateZ(Math.PI / 2), steel, s * 0.062, R, AXLE));
  // Saddle: narrow nose, wide back, a dip in the middle
  const saddle = [[0.09, 0.012, 0.888], [0.1, 0.02, 0.892], [0.16, 0.024, 0.893], [0.22, 0.038, 0.89], [0.28, 0.064, 0.893], [0.325, 0.074, 0.9], [0.35, 0.062, 0.898], [0.358, 0.04, 0.89]].map(([z, w, y]) => Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2, c = Math.cos(a), k = Math.sin(a); return [c * w, y + (k > 0 ? k * 0.012 : k * 0.035), z] as [number, number, number]; }));
  root.add(loft(saddle.reverse(), dark, { closed: true }), tube([[0.02, 0.868, 0.12], [0.02, 0.86, 0.2], [0.03, 0.872, 0.3]], 0.0035, steel), tube([[-0.02, 0.868, 0.12], [-0.02, 0.86, 0.2], [-0.03, 0.872, 0.3]], 0.0035, steel));
  // Bottle in its cage, rear mudguard, lights and reflectors
  const bottle = new THREE.Group();
  bottle.add(mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.15, 20), gloss('#d8dfe2', 0.08)), mesh(new THREE.CylinderGeometry(0.018, 0.032, 0.03, 20), dark, 0, 0.09), mesh(new THREE.CylinderGeometry(0.0355, 0.0355, 0.012, 20), metal, 0, -0.03));
  bottle.position.set(0, 0.52, -0.125); bottle.rotation.x = -0.83; root.add(bottle);
  const guard = mudguard(R + 0.018, 0.058, -1.0, 1.6, dark, 0.004); guard.position.copy(rear); root.add(guard);
  for (const s of [1, -1]) root.add(bar(V(s * 0.055, R, AXLE), V(s * 0.028, R + 0.2, AXLE + 0.295), 0.0025, steel));
  root.add(mesh(new RoundedBoxGeometry(0.04, 0.055, 0.022, 3, 0.008), dark, 0, 0.8, 0.205), mesh(new RoundedBoxGeometry(0.03, 0.042, 0.01, 3, 0.004), glow('#ff3b26'), 0, 0.8, 0.217), mesh(new RoundedBoxGeometry(0.05, 0.03, 0.01, 3, 0.004), paint('#b3221a', { shininess: 90 }), 0, R + 0.12, AXLE + 0.35, 0.35));
  const back = wheel(true); back.position.copy(rear); root.add(back);
  // Everything that turns with the bars
  const fork = new THREE.Group(), front = wheel(), top = bars();
  fork.position.set(0, 0, -AXLE);
  front.position.y = R; top.position.set(0, 0.98, 0.19);
  fork.add(front, top, bar(V(0, 0.78, 0.185), V(0, 0.925, 0.247), 0.014, metal)); legs(fork, frame, dark);
  root.add(fork);
  // Chainring and cranks turn, the chain only shows as two runs between ring and sprocket
  const chainset = new THREE.Group();
  chainset.position.copy(crank);
  chainset.add(mesh(new THREE.TorusGeometry(0.082, 0.0045, 6, 40).rotateY(Math.PI / 2), steel, 0.05), bar(V(0.078, 0, 0), V(0.082, CRANK, 0), 0.0125, metal, 0.009), bar(V(-0.078, 0, 0), V(-0.082, -CRANK, 0), 0.0125, metal, 0.009), mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 14).rotateZ(Math.PI / 2), metal));
  for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5; chainset.add(bar(V(0.05, 0, 0), V(0.05, Math.cos(a) * 0.08, Math.sin(a) * 0.08), 0.006, metal)); }
  root.add(chainset, bar(V(0.05, crank.y + 0.084, crank.z + 0.01), V(0.046, R + 0.04, AXLE), 0.0035, dark), bar(V(0.05, crank.y - 0.084, crank.z + 0.01), V(0.046, R - 0.04, AXLE), 0.0035, dark));
  const foot = [1, -1].map((s) => { const p = mesh(new RoundedBoxGeometry(0.095, 0.018, 0.075, 3, 0.006), metal), b = box(0.085, 0.07, 0.25, shoe); p.position.x = s * 0.13; b.position.x = s * 0.12; root.add(p, b); return { s, p, b }; });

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
  const limbs = [1, -1].map((s) => ({ s, thigh: limb(0.085, shorts, 0.06), shin: limb(0.058, skin, 0.042), knee: rider.add(mesh(new THREE.SphereGeometry(0.06, 10, 8), skin)).children.at(-1)! }));
  const arms = [1, -1].map((s) => ({ s, upper: limb(0.05, shirt, 0.042), lower: limb(0.04, skin, 0.032), hand: rider.add(mesh(new THREE.SphereGeometry(0.042, 10, 8), skin)).children.at(-1)! }));
  root.add(rider);
  const light = beam(3.4, 11, '#fff1cf'); light.position.z -= 0.6; root.add(light);

  // First person: bars, hands and the front wheel
  const cockpit = new THREE.Group(), steer = new THREE.Group(), wheel2 = wheel(), hold = bars(), light2 = light.clone();
  steer.position.set(0, 0, -AXLE); wheel2.position.y = R; hold.position.set(0, 0.98, 0.19);
  steer.add(wheel2, hold);
  legs(steer, frame, dark);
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
        const leg = limbs[i];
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

export const bicycle: TravelMode = {
  id: 'bicycle', name: 'Bicycle', icon: 'bicycle', horn: 'bell', nowhere: 'No path near there, so you start at Marina Bay',
  body: { length: 1.75, width: 0.6, wheelbase: 1.06, maxSpeed: 7.5, maxReverse: 1.2, accel: 1.8, brake: 4.5, coast: 0.45, grip: 3.6, steer: 0.62, steerTime: 0.4, lean: 0.075, sprint: 1.4 },
  eyes: { back: 4.1, up: 2.2, ahead: 2.6, eye: [0, 1.62, 0.3], tilt: 0.27 },
  home: { x: 2560, y: -8170, heading: 1 },
  course: (ctx) => new NetworkCourse(network(ctx), F.BIKE, { oneWay: false, prefer: (e) => (e.flags & F.CYCLE ? -25 : 0) }),
  routes: (ctx) => tours(ctx, 'bicycle', 5.8),
  model,
  sound: cycleSound,
};
