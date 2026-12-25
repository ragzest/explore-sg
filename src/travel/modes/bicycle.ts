import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { F, NetworkCourse, network } from '../network';
import { bar, beam, box, fuse, gloss, glow, grain, loft, mesh, mudguard, paint, tube } from '../parts';
import { ride } from '../rider';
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
  const root = new THREE.Group(), fixed = new THREE.Group(), frame = gloss('#13716c', 0.1), metal = gloss('#2a2f33', 0.16), dark = paint('#1a1d1f', { shininess: 45 }), steel = gloss('#aab1b6', 0.35);
  const crank = V(0, 0.29, 0.06), head = V(0, 0.8, -0.34), rear = V(0, R, AXLE);
  fixed.add(bar(crank, V(0, 0.76, 0.17), 0.0165, frame), bar(V(0, 0.302, 0.045), V(0, 0.665, -0.352), 0.021, frame), bar(V(0, 0.715, 0.158), V(0, 0.765, -0.33), 0.0165, frame), bar(V(0, 0.645, -0.375), head, 0.022, frame), bar(V(0, 0.74, 0.165), V(0, 0.86, 0.195), 0.013, metal), mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.025, 18), metal, 0, 0.765, 0.171, 0.24), mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.085, 20).rotateZ(Math.PI / 2), frame, 0, crank.y, crank.z));
  for (const s of [1, -1]) fixed.add(tube([[s * 0.055, R, AXLE], [s * 0.05, 0.5, 0.36], [s * 0.022, 0.735, 0.168]], 0.0085, frame), tube([[s * 0.055, R, AXLE], [s * 0.05, 0.315, 0.33], [s * 0.03, 0.29, 0.085]], 0.0095, frame), mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.012, 6).rotateZ(Math.PI / 2), steel, s * 0.062, R, AXLE));
  // Saddle: narrow nose, wide back, a dip in the middle
  const saddle = [[0.09, 0.012, 0.888], [0.1, 0.02, 0.892], [0.16, 0.024, 0.893], [0.22, 0.038, 0.89], [0.28, 0.064, 0.893], [0.325, 0.074, 0.9], [0.35, 0.062, 0.898], [0.358, 0.04, 0.89]].map(([z, w, y]) => Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2, c = Math.cos(a), k = Math.sin(a); return [c * w, y + (k > 0 ? k * 0.012 : k * 0.035), z] as [number, number, number]; }));
  fixed.add(loft(saddle.reverse(), dark, { closed: true }), tube([[0.02, 0.868, 0.12], [0.02, 0.86, 0.2], [0.03, 0.872, 0.3]], 0.0035, steel), tube([[-0.02, 0.868, 0.12], [-0.02, 0.86, 0.2], [-0.03, 0.872, 0.3]], 0.0035, steel));
  // Bottle in its cage, rear mudguard, lights and reflectors
  const bottle = new THREE.Group();
  bottle.add(mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.15, 20), gloss('#d8dfe2', 0.08)), mesh(new THREE.CylinderGeometry(0.018, 0.032, 0.03, 20), dark, 0, 0.09), mesh(new THREE.CylinderGeometry(0.0355, 0.0355, 0.012, 20), metal, 0, -0.03));
  bottle.position.set(0, 0.52, -0.125); bottle.rotation.x = -0.83; fixed.add(bottle);
  const guard = mudguard(R + 0.018, 0.058, -1.0, 1.6, dark, 0.004); guard.position.copy(rear); fixed.add(guard);
  for (const s of [1, -1]) fixed.add(bar(V(s * 0.055, R, AXLE), V(s * 0.028, R + 0.2, AXLE + 0.295), 0.0025, steel));
  fixed.add(mesh(new RoundedBoxGeometry(0.04, 0.055, 0.022, 3, 0.008), dark, 0, 0.8, 0.205), mesh(new RoundedBoxGeometry(0.03, 0.042, 0.01, 3, 0.004), glow('#ff3b26'), 0, 0.8, 0.217), mesh(new RoundedBoxGeometry(0.05, 0.03, 0.01, 3, 0.004), paint('#b3221a', { shininess: 90 }), 0, R + 0.12, AXLE + 0.35, 0.35));
  const back = wheel(true); back.position.copy(rear); root.add(back);
  // Everything that turns with the bars
  const fork = new THREE.Group(), steer = new THREE.Group(), front = wheel(), top = bars();
  fork.position.set(0, 0, -AXLE);
  front.position.y = R; top.position.set(0, 0.98, 0.19);
  fork.add(front, steer); steer.add(top, bar(V(0, 0.78, 0.185), V(0, 0.925, 0.247), 0.014, metal)); legs(steer, frame, dark);
  root.add(fixed, fork);
  // Chainring and cranks turn, the chain only shows as two runs between ring and sprocket
  const chainset = new THREE.Group();
  chainset.position.copy(crank);
  chainset.add(mesh(new THREE.TorusGeometry(0.082, 0.0045, 6, 40).rotateY(Math.PI / 2), steel, 0.05), bar(V(0.078, 0, 0), V(0.082, CRANK, 0), 0.0125, metal, 0.009), bar(V(-0.078, 0, 0), V(-0.082, -CRANK, 0), 0.0125, metal, 0.009), mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 14).rotateZ(Math.PI / 2), metal));
  for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5; chainset.add(bar(V(0.05, 0, 0), V(0.05, Math.cos(a) * 0.08, Math.sin(a) * 0.08), 0.006, metal)); }
  root.add(chainset); fixed.add(bar(V(0.05, crank.y + 0.084, crank.z + 0.01), V(0.046, R + 0.04, AXLE), 0.0035, dark), bar(V(0.05, crank.y - 0.084, crank.z + 0.01), V(0.046, R - 0.04, AXLE), 0.0035, dark));
  // Pedals stay level while the cranks go round
  const pedals = [1, -1].map((s) => { const p = fuse(new THREE.Group().add(mesh(new RoundedBoxGeometry(0.095, 0.018, 0.075, 3, 0.006), metal), box(0.08, 0.006, 0.008, steel, 0, 0.011, 0.026), box(0.08, 0.006, 0.008, steel, 0, 0.011, -0.026))); p.position.x = s * 0.13; root.add(p); return { s, p }; });

  fuse(fixed); fuse(steer); fuse(front); fuse(back); fuse(chainset);
  const light = beam(3.4, 11, '#fff1cf'); light.position.z -= 0.6; root.add(light);
  const rider = ride(root);

  let pedal = 0.6, effort = 0, still = 1;
  const hips = V(0, 0, 0), grip = V(0, 0, 0), ball = V(0, 0, 0);
  return {
    root,
    update(m, dt) {
      const v = Math.abs(m.speed), soft = Math.min(1, dt * 4);
      front.rotation.x = back.rotation.x = -m.distance / R;
      fork.rotation.y = -m.steer * 1.4;
      (light.material as THREE.MeshBasicMaterial).opacity = 0.45 * m.night;
      effort += ((m.throttle && v > 0.1 ? 1 : 0) - effort) * soft;
      still += ((v < 0.2 ? 1 : 0) - still) * soft;
      pedal -= Math.min(v * 1.05, 9.5) * effort * dt;
      // Coasting: the cranks settle level, as riders do
      const level = Math.PI / 2 + Math.round((pedal - Math.PI / 2) / Math.PI) * Math.PI;
      pedal += (level - pedal) * Math.min(1, dt * 2) * (1 - effort) * (1 - still);
      chainset.rotation.x = pedal;
      const at = pedals.map(({ s, p }) => { const a = pedal + (s > 0 ? 0 : Math.PI); p.position.y = crank.y + Math.cos(a) * CRANK; p.position.z = crank.z + Math.sin(a) * CRANK; return p.position; });
      const r = rider.now; if (!r) return;
      // Hips rock over the pedals, the back works a little against them, and drops lower at speed
      const rock = Math.sin(pedal) * effort, low = Math.min(1, v / 8) * 0.1, wait = still;
      hips.set(rock * 0.012 + 0.05 * wait, 0.985 - 0.03 * wait, 0.25 - 0.09 * wait);
      r.trunk(hips, [0.3 + low, 0.2 + low * 0.5, 0.12], m, dt, rock * 0.03 - 0.07 * wait);
      pedals.forEach(({ s }, i) => {
        const a = pedal + (s > 0 ? 0 : Math.PI), side = s > 0 ? '.R' : '.L';
        // The heel comes up at the back of the turn and drops while pressing down
        const heel = 0.2 + Math.sin(a) * 0.2, down = s > 0 ? wait : 0;
        ball.copy(at[i]).setX(s * 0.125); ball.y += 0.014;
        if (down) ball.lerp(grip.set(0.27, 0.004, 0.02), down);
        r.step(side, ball, heel * (1 - down) + 0.25 * down, 0.08 + 0.12 * down, V(s * 0.05 + down * 0.15, 0.3, -1), down);
      });
      const a = fork.rotation.y;
      for (const s of [-1, 1]) {
        const x = s * 0.245, z = 0.203;
        r.hold(s < 0 ? '.L' : '.R', grip.set(x * Math.cos(a) + z * Math.sin(a), 0.98, -AXLE + z * Math.cos(a) - x * Math.sin(a)), V(-s * 0.1, -0.5, -1));
      }
      r.eyes(m.view === 'first');
    },
  };
}

export const bicycle: TravelMode = {
  id: 'bicycle', name: 'Bicycle', icon: 'bicycle', horn: 'bell', nowhere: 'No path near there, so you start at Marina Bay',
  body: { length: 1.75, width: 0.6, wheelbase: 1.06, maxSpeed: 7.5, maxReverse: 1.2, accel: 1.8, brake: 4.5, coast: 0.45, grip: 3.6, steer: 0.62, steerTime: 0.4, lean: 0.075, sprint: 1.4 },
  eyes: { back: 4.1, up: 2.2, ahead: 2.6, eye: [0, 1.62, -0.2], tilt: 0.3 },
  home: { x: 2560, y: -8170, heading: 1 },
  course: (ctx) => new NetworkCourse(network(ctx), F.BIKE, { oneWay: false, prefer: (e) => (e.flags & F.CYCLE ? -25 : 0) }),
  routes: (ctx) => tours(ctx, 'bicycle', 5.8),
  model,
  sound: cycleSound,
};
