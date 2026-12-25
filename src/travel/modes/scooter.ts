import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { F, NetworkCourse, network } from '../network';
import { bar, beam, box, fuse, gloss, glow, grain, loft, mesh, metal as alloyed, mudguard, paint, tube } from '../parts';
import { ride } from '../rider';
import { scooterSound } from '../sounds';
import { tours } from '../tours';
import type { Model, TravelMode } from '../types';

const R = 0.12, AXLE = 0.5, DECK = 0.17;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HANDS = { x: 0.23, y: 1.13, z: 0.17 };

function wheel() {
  const g = new THREE.Group(), alloy = alloyed('#6d757b');
  const tyre = new THREE.LatheGeometry([[0.075, -0.022], [0.09, -0.03], [R - 0.012, -0.026], [R - 0.003, -0.015], [R, 0], [R - 0.003, 0.015], [R - 0.012, 0.026], [0.09, 0.03], [0.075, 0.022]].map(([r, y]) => new THREE.Vector2(r, y)), 40).rotateZ(Math.PI / 2);
  g.add(mesh(tyre, paint('#15171a', { side: THREE.DoubleSide })), mesh(new THREE.TorusGeometry(0.077, 0.006, 8, 32).rotateY(Math.PI / 2), alloy, 0.022), mesh(new THREE.TorusGeometry(0.077, 0.006, 8, 32).rotateY(Math.PI / 2), alloy, -0.022), mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.062, 24).rotateZ(Math.PI / 2), alloy));
  for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5; g.add(bar(V(0, Math.cos(a) * 0.03, Math.sin(a) * 0.03), V(0, Math.cos(a) * 0.078, Math.sin(a) * 0.078), 0.013, alloy, 0.009)); }
  return g;
}

/** Front wheel, white stem and handlebar: everything that turns when steering. */
/** The display between the hands: speed, and a bar that fills up towards the top speed. Drawn again only when the number changes. */
function dial() {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, map = new THREE.CanvasTexture(c);
  c.width = 160; c.height = 128;
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  let shown = -1;
  const show = (kmh: number) => {
    if (kmh === shown) return;
    shown = kmh;
    x.fillStyle = '#0c1210'; x.fillRect(0, 0, 160, 128);
    x.fillStyle = '#d8ff9a'; x.textAlign = 'center'; x.font = '700 84px "Bricolage Grotesque Variable", Arial, sans-serif'; x.fillText(String(kmh), 80, 78);
    x.font = '600 20px "Bricolage Grotesque Variable", Arial, sans-serif'; x.fillText('km/h', 80, 101);
    x.fillStyle = '#26352a'; x.fillRect(16, 110, 128, 8); x.fillStyle = '#8bd016'; x.fillRect(16, 110, 128 * Math.min(1, kmh / 25), 8);
    map.needsUpdate = true;
  };
  show(0);
  return { face: new THREE.MeshBasicMaterial({ map, toneMapped: false }), show };
}
function front(lime: THREE.Material) {
  const g = new THREE.Group(), steer = new THREE.Group(), white = gloss('#eceeec'), dark = paint('#1d2023', { shininess: 45 }), rubber = grain('#1b1d1f', 14, 3), metal = alloyed('#30353a'), w = wheel();
  w.position.y = R;
  const guard = mudguard(R + 0.016, 0.085, -1.15, 1.0, lime);
  guard.position.y = R;
  // The stem is a flattened tube that narrows towards the top
  const stem = [[0.22, -0.01, 0.036, 0.052], [0.3, 0.004, 0.034, 0.05], [0.6, 0.053, 0.027, 0.038], [0.95, 0.112, 0.024, 0.03], [1.06, 0.13, 0.024, 0.028]].map(([y, z, rx, rz]) => Array.from({ length: 18 }, (_, i) => { const a = (-i / 18) * Math.PI * 2; return [Math.cos(a) * rx, y, z + Math.sin(a) * rz] as [number, number, number]; }));
  g.add(w, steer);
  steer.add(guard, loft(stem, white, { closed: true }), mesh(new THREE.CylinderGeometry(0.04, 0.043, 0.05, 20), metal, 0, 0.33, 0.012, 0.16));
  for (const s of [1, -1]) {
    steer.add(bar(V(s * 0.05, R, 0), V(s * 0.05, 0.25, -0.004), 0.013, metal), mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.016, 12).rotateZ(Math.PI / 2), metal, s * 0.064, R, 0), box(0.11, 0.024, 0.045, metal, 0, 0.258, -0.004));
    steer.add(tube([[0, HANDS.y - 0.015, HANDS.z - 0.03], [s * 0.12, HANDS.y - 0.012, HANDS.z - 0.028], [s * 0.2, HANDS.y, HANDS.z - 0.008], [s * 0.31, HANDS.y, HANDS.z + 0.012]], 0.0125, metal), bar(V(s * 0.175, HANDS.y, HANDS.z - 0.012), V(s * 0.305, HANDS.y, HANDS.z + 0.011), 0.0175, rubber), mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.01, 16).rotateZ(Math.PI / 2), dark, s * 0.31, HANDS.y, HANDS.z + 0.012));
    steer.add(tube([[s * 0.15, HANDS.y - 0.01, HANDS.z - 0.04], [s * 0.2, HANDS.y - 0.016, HANDS.z - 0.062], [s * 0.28, HANDS.y - 0.02, HANDS.z - 0.05]], 0.0055, metal), tube([[s * 0.15, HANDS.y - 0.01, HANDS.z - 0.045], [s * 0.1, HANDS.y - 0.03, HANDS.z - 0.1], [s * 0.03, HANDS.y - 0.14, HANDS.z - 0.095], [s * 0.012, 0.8, 0.045]], 0.004, dark));
  }
  const { face, show } = dial(), display = mesh(new RoundedBoxGeometry(0.095, 0.03, 0.105, 4, 0.013), dark, 0, 1.13, 0.142, 0.35);
  steer.add(display, mesh(new THREE.PlaneGeometry(0.062, 0.05).rotateX(-Math.PI / 2 + 0.35), face, 0, 1.1475, 0.147), mesh(new THREE.CylinderGeometry(0.031, 0.026, 0.05, 20).rotateX(Math.PI / 2), dark, 0, 1.03, 0.085), mesh(new THREE.CircleGeometry(0.026, 20), glow('#fff6dc'), 0, 1.03, 0.059, 0, Math.PI));
  steer.add(mesh(new THREE.SphereGeometry(0.02, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), alloyed('#c9ced2'), -0.125, HANDS.y, HANDS.z - 0.028));
  return { g, w, steer, show, screen: face };
}

function model(): Model {
  const root = new THREE.Group(), fixed = new THREE.Group(), lime = gloss('#8bd016'), dark = paint('#1d2023', { shininess: 45 }), mat = grain('#26292b', 26, 5);
  const deck = () => {
    const g = new THREE.Group(), plan = (y: number, w: number, z0: number, z1: number) => Array.from({ length: 36 }, (_, i) => { const a = (i / 36) * Math.PI * 2, k = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p; return [k(Math.sin(a), 0.35) * w, y, (z0 + z1) / 2 + (k(Math.cos(a), 0.3) * (z1 - z0)) / 2] as [number, number, number]; });
    g.add(loft([plan(DECK - 0.075, 0.07, -0.3, 0.33), plan(DECK - 0.06, 0.09, -0.34, 0.37), plan(DECK - 0.02, 0.098, -0.36, 0.385), plan(DECK - 0.008, 0.092, -0.352, 0.378)], lime, { closed: true }), loft([plan(DECK - 0.01, 0.08, -0.34, 0.365), plan(DECK, 0.077, -0.335, 0.36)], mat, { closed: true }));
    g.add(tube([[0, DECK - 0.04, -0.3], [0, DECK - 0.02, -0.39], [0, 0.26, -0.462], [0, 0.34, -0.485]], 0.031, lime), bar(V(-0.09, DECK - 0.05, 0.16), V(-0.12, 0.05, 0.27), 0.008, dark));
    return g;
  };
  fixed.add(deck()); root.add(fixed);
  const back = wheel(); back.position.set(0, R, AXLE); root.add(back);
  const guard = mudguard(R + 0.022, 0.108, -1.0, 1.55, lime); guard.position.set(0, R, AXLE); fixed.add(guard);
  const tail = glow('#c8261a'), chrome = alloyed('#8d9499');
  // Tail light in a black frame on the slope of the mudguard
  const lamp = new THREE.Group();
  lamp.add(mesh(new RoundedBoxGeometry(0.076, 0.046, 0.02, 3, 0.008), dark), box(0.06, 0.003, 0.002, dark, 0, 0, 0.0145));
  lamp.position.set(0, R + Math.cos(0.95) * 0.163, AXLE + Math.sin(0.95) * 0.163); lamp.rotation.x = -Math.PI / 2 + 0.95 + 0.12; fixed.add(lamp);
  const red = mesh(new RoundedBoxGeometry(0.06, 0.03, 0.012, 3, 0.005), tail, 0, 0, 0.008), shade = new THREE.Group(); shade.position.copy(lamp.position); shade.rotation.copy(lamp.rotation); shade.add(red); root.add(shade);
  for (const s of [1, -1]) fixed.add(tube([[s * 0.068, R, AXLE + 0.01], [s * 0.072, R + 0.004, AXLE - 0.08], [s * 0.08, DECK - 0.03, 0.34]], 0.013, dark), mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.014, 6).rotateZ(Math.PI / 2), chrome, s * 0.083, R, AXLE), mesh(new RoundedBoxGeometry(0.012, 0.05, 0.075, 2, 0.005), dark, s * 0.072, R + 0.012, AXLE));
  const fork = front(lime); fork.g.position.z = -AXLE; root.add(fork.g);

  fuse(fixed); fuse(back); fuse(fork.w); fuse(fork.steer, [fork.screen]);
  const light = beam(3.2, 10, '#fff1cf'); light.position.z -= 0.6; root.add(light);
  const rider = ride(root);

  let kick = 0, push = 0, still = 1;
  const hips = V(0, 0, 0), grip = V(0, 0, 0), sole = V(0, 0, 0), spot = V(0, 0, 0);
  return {
    root,
    update(m, dt) {
      const v = Math.abs(m.speed), soft = Math.min(1, dt * 5);
      fork.w.rotation.x = back.rotation.x = -m.distance / R;
      fork.show(Math.round(v * 3.6));
      fork.g.rotation.y = -m.steer * 1.3;
      tail.color.set(m.braking ? '#ff3b26' : '#c8261a');
      (light.material as THREE.MeshBasicMaterial).opacity = 0.45 * m.night;
      // Standing with one foot down, a few pushes to get going, then both feet on the deck while the motor works
      push += ((m.throttle && v > 0.05 && v < 3.6 ? 1 : 0) - push) * soft;
      still += ((v < 0.25 ? 1 : 0) - still) * soft;
      kick = push > 0.04 ? kick + dt * (4.2 + v * 1.1) : 0;
      const r = rider.now; if (!r) return;
      const wait = still * (1 - push), cruise = (1 - still) * (1 - push), phase = kick % (Math.PI * 2), down = phase < Math.PI, stride = -Math.cos(phase), lift = down ? 0 : Math.sin(phase - Math.PI);
      const hum = cruise * Math.sin(m.distance * 2.3) * 0.004, crouch = (m.braking ? 0.05 : 0) * cruise;
      hips.set(0.005 * cruise + 0.02 * push + 0.075 * wait, 1.055 * cruise + (1.0 + stride * 0.02) * push + 0.94 * wait + hum - crouch, 0.12 * cruise + (0.08 - stride * 0.03) * push + 0.12 * wait + crouch);
      const lean = 0.1 * cruise + (0.24 + stride * 0.05) * push + 0.06 * wait;
      r.trunk(hips, [lean, 0.09 + lean * 0.3, 0.06 + lean * 0.2], m, dt, -0.05 * wait - stride * 0.04 * push);
      // Left foot in front, right foot behind it on the deck, on the road while waiting, or pushing back along the road
      r.step('.L', sole.set(-0.03, DECK, -0.15), 0, 0.1);
      sole.set(0.035, DECK, 0.16).multiplyScalar(cruise).addScaledVector(spot.set(0.2, 0.004, -0.02), wait).addScaledVector(spot.set(0.165, 0.004 + lift * 0.13, 0.17 + stride * 0.33), push);
      const heel = push * (down ? Math.max(0, stride) * 0.55 : 0.55 * (1 - (phase - Math.PI) / Math.PI) + lift * 0.45);
      r.step('.R', sole, heel, 0.55 * cruise + 0.18 * wait + 0.06 * push, undefined, down ? 1 : 0.4);
      const a = fork.g.rotation.y;
      for (const side of ['.L', '.R'] as const) {
        const x = (side === '.L' ? -1 : 1) * 0.245;
        r.hold(side, grip.set(x * Math.cos(a) + HANDS.z * Math.sin(a), HANDS.y, -AXLE + HANDS.z * Math.cos(a) - x * Math.sin(a)));
      }
      r.eyes(m.view === 'first');
    },
  };
}

/** Stand-up electric scooter. 25 km/h is the LTA limit on cycling and shared paths, so it looks for one of those to start on. */
export const scooter: TravelMode = {
  id: 'scooter', name: 'Electric scooter', icon: 'scooter', horn: 'bell', nowhere: 'No path near there, so you start at Marina Bay',
  body: { length: 1.2, width: 0.6, wheelbase: 1, maxSpeed: 25 / 3.6, maxReverse: 1.2, accel: 2.3, brake: 4.5, coast: 0.6, grip: 3.2, steer: 0.6, steerTime: 0.32, lean: 0.07 },
  eyes: { back: 3.6, up: 1.95, ahead: 2.6, eye: [0, 1.7, 0.09], tilt: 0.42 },
  home: { x: 2560, y: -8170, heading: 1 },
  course: (ctx) => new NetworkCourse(network(ctx), F.BIKE, { oneWay: false, prefer: (e) => (e.flags & F.CYCLE ? -60 : e.cls === 7 ? -20 : 0) }),
  routes: (ctx) => tours(ctx, 'bicycle', 6.4),
  model,
  sound: scooterSound,
};
