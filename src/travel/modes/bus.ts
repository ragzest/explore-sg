import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BusTrip } from '../../data/bus';
import { boardNear, busNetwork, busTunnels, tripRoute } from '../busroute';
import { F, NetworkCourse, network } from '../network';
import { bar, beam, box, fuse, glow, mesh, paint, plate } from '../parts';
import { engineSound, hiss } from '../sounds';
import type { Model, Sound, TravelMode } from '../types';

/** What the destination signs show. Set when a trip starts, read by the model. */
export const signs = { no: 'SG', to: 'Explore Singapore', change: 0 };
export function showTrip(t: BusTrip | null) { signs.no = t?.no ?? 'SG'; signs.to = t?.to ?? 'Explore Singapore'; signs.change++; }

const W = 2.5, L = 12, R = 0.49, FRONT = -3.35, REAR = 2.55, DECK = 2.32;
const GREEN = '#5fae32';

/** Amber dots on black, as on the real thing. */
function display(w: number, h: number, draw: () => string, px = 512) {
  const c = document.createElement('canvas');
  c.width = px; c.height = Math.round((px * h) / w);
  const x = c.getContext('2d')!, t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  return { o, paint() {
    x.fillStyle = '#0c0d0c'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#ffb52e'; x.font = `700 ${c.height * 0.74}px "Helvetica Neue", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(draw(), c.width / 2, c.height * 0.55, c.width * 0.94);
    x.fillStyle = 'rgba(8,8,8,.38)';
    for (let i = 0; i < c.width; i += 4) x.fillRect(i, 0, 1, c.height);
    for (let j = 0; j < c.height; j += 4) x.fillRect(0, j, c.width, 1);
    t.needsUpdate = true;
  } };
}

function wheel() {
  const g = new THREE.Group(), spin = new THREE.Group();
  spin.add(mesh(new THREE.CylinderGeometry(R, R, 0.3, 28).rotateZ(Math.PI / 2), paint('#17191b')), mesh(new THREE.CylinderGeometry(R * 0.6, R * 0.6, 0.31, 24).rotateZ(Math.PI / 2), paint('#a9afb3')));
  for (let i = 0; i < 8; i++) spin.add(box(0.33, 0.05, 0.05, paint('#4d5357'), 0, Math.cos((i * Math.PI) / 4) * R * 0.4, Math.sin((i * Math.PI) / 4) * R * 0.4));
  g.add(fuse(spin));
  return { g, spin };
}

/** Rounded body shell: a rounded rectangle seen from above, pulled up. */
function shell(w: number, l: number, h: number, r: number, m: THREE.Material, y: number) {
  const s = new THREE.Shape(), a = w / 2, b = l / 2;
  s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b);
  return mesh(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 }).rotateX(-Math.PI / 2), m, 0, y);
}

interface Door { leaves: [THREE.Object3D, number][] }

function model(): Model {
  const root = new THREE.Group(), coat = { shininess: 65, specular: '#4a524a' }, body = paint(GREEN, coat), dark = paint('#1d2225', coat), white = paint('#eef1ec', coat);
  const glassMat = paint('#1f2b31', { shininess: 150, specular: '#a9c0cb', emissive: '#ffdf9e', emissiveIntensity: 0 });
  // Lower body, windows, belt between the decks, windows, roof. The glass sits a hand's width in.
  root.add(shell(W, L, 0.93, 0.28, body, 0.3), shell(W - 0.05, L - 0.05, 1.02, 0.28, glassMat, 1.2), shell(W, L, 0.5, 0.28, body, 2.2), shell(W - 0.05, L - 0.05, 1.1, 0.28, glassMat, 2.68), shell(W, L, 0.36, 0.34, body, 3.76), shell(W - 0.3, L - 0.4, 0.14, 0.3, white, 4.1));
  root.add(shell(W + 0.01, L + 0.01, 0.12, 0.28, dark, 0.28));
  root.add(box(1.7, 0.2, 2.6, white, 0, 4.32, 3.2));
  const posts: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    for (let z = -4.3; z < 5.4; z += 1.42) { posts.push(new THREE.BoxGeometry(0.03, 1.08, 0.09).translate(s * (W / 2 - 0.015), 3.22, z)); if (s > 0 || z > 1.4 || z < -5) posts.push(new THREE.BoxGeometry(0.03, 1.0, 0.09).translate(s * (W / 2 - 0.015), 1.71, z)); }
    posts.push(new THREE.BoxGeometry(0.04, 1.2, 1.5).translate(s * (W / 2 - 0.02), 1.75, 5.1));
    posts.push(new THREE.BoxGeometry(0.06, 1.1, 0.12).translate(s * (W / 2 - 0.12), 3.22, -L / 2 + 0.06));
  }
  posts.push(new THREE.BoxGeometry(W - 0.3, 1.1, 0.05).translate(0, 1.72, L / 2 - 0.02));
  root.add(new THREE.Mesh(mergeGeometries(posts), body));
  // Front: display, lights, mirrors, wipers
  const face = display(1.9, 0.36, () => `${signs.no}  ${signs.to}`, 768), side = display(1.05, 0.24, () => `${signs.no} ${signs.to}`), rear = display(0.62, 0.3, () => signs.no, 192);
  face.o.position.set(0, 2.46, -L / 2 - 0.012); face.o.rotation.y = Math.PI;
  side.o.position.set(-W / 2 - 0.012, 2.44, -3.3); side.o.rotation.y = -Math.PI / 2;
  rear.o.position.set(0, 2.46, L / 2 + 0.012);
  root.add(face.o, side.o, rear.o, box(2.0, 0.44, 0.02, dark, 0, 2.46, -L / 2), box(1.8, 0.3, 0.03, dark, 0, 0.62, -L / 2));
  const heads = glow('#fff6df'), tails = new THREE.MeshBasicMaterial({ color: '#7c1712' }), amber = glow('#ffb340');
  for (const s of [1, -1]) {
    root.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 18).rotateX(Math.PI / 2), heads, s * 0.92, 0.82, -L / 2 - 0.01), mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 18).rotateX(Math.PI / 2), heads, s * 0.7, 0.8, -L / 2 - 0.01));
    root.add(box(0.13, 0.42, 0.03, tails, s * 1.05, 1.0, L / 2), box(0.13, 0.12, 0.03, amber, s * 1.05, 1.3, L / 2));
    root.add(bar({ x: s * 1.18, y: 2.32, z: -L / 2 + 0.06 }, { x: s * 1.42, y: 2.22, z: -L / 2 - 0.3 }, 0.022, dark), box(0.2, 0.42, 0.1, dark, s * 1.42, 1.98, -L / 2 - 0.3));
    root.add(bar({ x: s * 0.25, y: 1.28, z: -L / 2 - 0.02 }, { x: s * 0.72, y: 1.92, z: -L / 2 - 0.02 }, 0.012, dark));
  }
  const back = plate('SG 1965 B', 0.52, 0.12), front = back.clone();
  back.position.set(0, 0.68, L / 2 + 0.03); front.position.set(0, 0.45, -L / 2 - 0.02); front.rotation.y = Math.PI; root.add(back, front);
  // Doors on the left: front to board, middle to alight. The leaves slide apart.
  const doors: Door[] = [];
  const pane = paint('#3d525c', { shininess: 140, specular: '#c4d8e0', transparent: true, opacity: 0.75 }), inside = new THREE.MeshBasicMaterial({ color: '#f4e7c6' });
  for (const [z, wide] of [[-4.75, 1.2], [-0.35, 1.3]] as const) {
    root.add(box(0.02, 1.98, wide + 0.12, dark, -W / 2 - 0.004, 1.36, z), box(0.02, 1.86, wide, inside, -W / 2 - 0.012, 1.34, z));
    const leaves: [THREE.Object3D, number][] = [];
    for (const s of [1, -1]) {
      const leaf = new THREE.Group();
      leaf.add(box(0.035, 1.84, wide / 2 - 0.02, pane, 0, 0, 0));
      for (const e of [1, -1]) leaf.add(box(0.045, 1.86, 0.045, dark, 0, 0, e * (wide / 4 - 0.03)), box(0.045, 0.05, wide / 2, dark, 0, e * 0.91, 0));
      fuse(leaf); leaf.position.set(-W / 2 - 0.03, 1.34, z + (s * wide) / 4);
      root.add(leaf); leaves.push([leaf, s * wide * 0.46]);
    }
    doors.push({ leaves });
  }
  const home = doors.map((d) => d.leaves.map(([o]) => o.position.z));
  const wheels = [[-1, FRONT], [1, FRONT], [-1, REAR], [1, REAR]].map(([s, z]) => {
    const w = wheel();
    w.g.position.set(s * 1.1, R, z);
    root.add(w.g, mesh(new THREE.CylinderGeometry(R + 0.12, R + 0.12, 0.05, 26).rotateZ(Math.PI / 2), dark, s * 1.235, R + 0.05, z));
    return w;
  });
  const light = beam(11, 28), light2 = light.clone();
  // What never moves becomes one mesh per kind of surface
  const loose = new Set<THREE.Object3D>([...wheels.map((w) => w.g), ...doors.flatMap((d) => d.leaves.map(([o]) => o))]), fixed = new THREE.Group();
  fixed.add(...root.children.filter((o) => !loose.has(o)));
  root.add(fuse(fixed, [glassMat, tails, ...[face, side, rear].map((d) => d.o.material)]));
  light.position.z -= L / 2; light2.position.z -= L / 2;
  // The camera looks along the roof, so the pool of light must hide behind the bus
  (light.material as THREE.Material).depthTest = true;
  root.add(light);

  // The best seat: upper deck, front row
  const cockpit = new THREE.Group(), trim = paint('#d9ddd6', { emissive: '#2b2d2a' }), grey = paint('#6d767a', { emissive: '#1c1f20' }), rail = paint('#f2c230', { emissive: '#4a3a08', shininess: 80 }), seatMat = paint('#2f6f4f', { emissive: '#0d2018' });
  const f = -L / 2 + 0.05, a = W / 2 - 0.05;
  cockpit.add(box(W, 0.55, 0.12, trim, 0, 2.48, f + 0.1), box(W, 0.06, 0.42, grey, 0, 2.76, f + 0.24), box(W, 0.3, 0.3, trim, 0, 4.06, f + 0.1), box(W, 0.05, L, trim, 0, 4.2, 0), box(W, 0.05, L, grey, 0, DECK, 0));
  cockpit.add(box(0.07, 1.2, 0.07, trim, 0, 3.4, f));
  for (const s of [1, -1]) {
    cockpit.add(bar({ x: s * (a - 0.02), y: 2.7, z: f + 0.05 }, { x: s * (a - 0.02), y: 4, z: f + 0.05 }, 0.07, trim), box(0.06, 0.5, L, trim, s * a, 2.55, 0), box(0.06, 0.34, L, trim, s * a, 4.0, 0));
    for (let z = -4.3; z < 5.5; z += 1.42) cockpit.add(box(0.05, 1.2, 0.08, trim, s * a, 3.3, z));
    cockpit.add(box(0.2, 0.03, L - 1, glow('#fff4d8', 0.85), s * 0.62, 4.16, 0.3));
  }
  cockpit.add(bar({ x: -a, y: 2.98, z: f + 0.2 }, { x: a, y: 2.98, z: f + 0.2 }, 0.022, rail));
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-0.92, -0.47, 0.47, 0.92]) for (let z = -3.55; z < 5; z += 0.86) parts.push(new THREE.BoxGeometry(0.41, 0.09, 0.42).translate(x, DECK + 0.44, z), new THREE.BoxGeometry(0.41, 0.66, 0.07).rotateX(0.13).translate(x, DECK + 0.78, z + 0.25));
  cockpit.add(new THREE.Mesh(mergeGeometries(parts), seatMat));
  fuse(cockpit);
  cockpit.add(light2);

  let open = 0, seen = -1;
  return {
    root, cockpit,
    update(m, dt) {
      if (seen !== signs.change) { seen = signs.change; face.paint(); side.paint(); rear.paint(); }
      const spin = -m.distance / R;
      wheels.forEach((w, i) => { w.spin.rotation.x = spin; w.g.rotation.y = i < 2 ? -m.steer : 0; });
      open += Math.max(-dt * 0.9, Math.min(dt * 0.9, (m.waiting ? 1 : 0) - open));
      const e = open * open * (3 - 2 * open);
      doors.forEach((d, i) => d.leaves.forEach(([o, by], k) => { o.position.z = home[i][k] + by * e; o.position.x = -W / 2 - 0.03 - 0.05 * Math.min(1, e * 6); }));
      tails.color.set(m.braking || m.waiting ? '#ff3b26' : '#7c1712').lerp(new THREE.Color('#d2281a'), m.braking ? 0 : m.night * 0.7);
      glassMat.emissiveIntensity = 0.62 * m.night;
      for (const l of [light, light2]) (l.material as THREE.MeshBasicMaterial).opacity = 0.55 * m.night;
    },
  };
}

/** Diesel engine, air brakes and door chime. */
function sound(a: AudioContext, out: AudioNode): Sound {
  const engine = engineSound(a, out, { pitch: 0.58, horn: [310, 392] }), air = hiss(a, out, 'highpass', 3200, 0.6);
  let waiting = false, quiet = 0;
  const beep = (at: number, f: number, len = 0.11) => {
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'sine'; o.frequency.value = f; o.connect(g).connect(out);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.05, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0006, at + len);
    o.start(at); o.stop(at + len + 0.02);
  };
  return {
    update(m) {
      engine.update(m);
      if (m.waiting !== waiting) {
        waiting = m.waiting; quiet = m.time + 0.5; air.set(0.09);
        if (waiting) { beep(a.currentTime + 0.35, 1180, 0.5); beep(a.currentTime + 0.6, 885, 0.7); } else for (let i = 0; i < 4; i++) beep(a.currentTime + i * 0.2, 1560);
      } else if (quiet && m.time > quiet) { quiet = 0; air.set(0); }
    },
    horn: () => engine.horn?.(),
    stop() { engine.stop(); air.stop(); },
  };
}

export const bus: TravelMode = {
  id: 'bus', name: 'Bus', icon: 'bus', nowhere: 'No bus road near there, so you start at Marina Bay',
  body: { length: L, width: W, tall: 3.2, wheelbase: REAR - FRONT, maxSpeed: 60 / 3.6, maxReverse: 2.5, accel: 1.5, brake: 4.5, coast: 0.7, grip: 3.2, steer: 0.62, steerTime: 0.8, lean: -0.012 },
  eyes: { back: 15, up: 5.6, ahead: 9, eye: [-0.62, 3.52, -4.55], tilt: 0.1 },
  home: { x: 2560, y: -8170, heading: 1 },
  // Without a service the bus is free to drive on any main road
  course: (ctx) => new NetworkCourse(network(ctx), F.CAR, { oneWay: true, prefer: (e) => (e.cls > 5 ? 90 : e.cls > 4 ? 25 : 0) }),
  model, sound,
  async begin(ctx, at) {
    const [net, map] = await Promise.all([busNetwork(ctx), busTunnels(ctx)]), first = boardNear(net, at);
    showTrip(first?.trip ?? null);
    return first && { route: tripRoute(net, first.trip, map), stop: first.stop };
  },
};
