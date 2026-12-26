import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BusTrip } from '../../data/bus';
import { boardNear, busNetwork, busTunnels, tripRoute } from '../busroute';
import { lacquer } from '../../city/traffic/materials';
import { AXLES, cityBus, DISPLAY, STEEL, TRACK } from '../../city/traffic/coach';
import { heavyWheels } from '../../city/traffic/heavy';
import { DARK, DO, box as part, detail, limb, type Look } from '../../city/traffic/shapes';
import { F, NetworkCourse, network } from '../network';
import { bar, beam, box, fuse, glow, paint } from '../parts';
import { engineSound, hiss } from '../sounds';
import type { Model, Motion, Sound, TravelMode } from '../types';

/** What the destination signs show. Set when a trip starts, read by the model. */
export const signs: { no: string; to: string; decks: 1 | 2; change: number } = { no: 'SG', to: 'Explore Singapore', decks: 2, change: 0 };
/** From the front seats of the upper deck, or of the only one. */
const SEAT: Record<1 | 2, [number, number, number]> = { 1: [-0.62, 1.97, -3.6], 2: [-0.62, 3.52, -4.55] };
export function showTrip(t: BusTrip | null) {
  signs.no = t?.no ?? 'SG'; signs.to = t?.to ?? 'Explore Singapore'; signs.decks = t?.decks ?? 2; signs.change++;
  bus.eyes.eye = SEAT[signs.decks];
}

const W = 2.5, L = 12, R = 0.48, FRONT = -3.3, REAR = 2.75, DECK = 2.32;
const GREEN = '#7ec81c';

/** Amber dots on black, as on the real thing. */
function display(w: number, h: number, draw: () => { no: string; to?: string }, px = 512) {
  const c = document.createElement('canvas');
  c.width = px; c.height = Math.round((px * h) / w);
  const x = c.getContext('2d')!, t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  return { o, paint() {
    x.fillStyle = '#0c0d0c'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#ff9a2e'; x.textBaseline = 'middle';
    const { no, to } = draw(), font = (k: number) => { x.font = `700 ${c.height * k}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`; };
    // The way it goes on the left, and the number large on the right
    font(0.86); x.textAlign = to ? 'right' : 'center'; x.fillText(no, to ? c.width * 0.97 : c.width / 2, c.height * 0.55, c.width * (to ? 0.28 : 0.94));
    if (to) { font(0.5); x.textAlign = 'left'; x.fillText(`> ${to.toUpperCase()}`, c.width * 0.03, c.height * 0.54, c.width * 0.63); }
    x.fillStyle = 'rgba(8,8,8,.38)';
    for (let i = 0; i < c.width; i += 4) x.fillRect(i, 0, 1, c.height);
    for (let j = 0; j < c.height; j += 4) x.fillRect(0, j, c.width, 1);
    t.needsUpdate = true;
  } };
}

/** The bus of the traffic, up close and without what we make ourselves. What it needs from the shared paint sits in `looks` and `run`. */
function coachwork(decks: 1 | 2) {
  detail.fine = true;
  const x = TRACK, front = heavyWheels(x, R, 0.3, [-FRONT], 1.36, false, STEEL), half = front.length / 2, one = heavyWheels(0.17, R, 0.3, [0], 0, false, STEEL);
  // The front wheels steer, so only their dark wells belong to the body
  const fixed = [...saloon(decks > 1 ? 2.2 : 2.62, AXLES[decks]), ...cityBus(decks, true), ...heavyWheels(x, R, 0.3, AXLES[decks].slice(1), 1.36, true, STEEL), front[half - 1], front[half * 2 - 1]].map((g) => (g.index ? g.toNonIndexed() : g));
  const body = mergeGeometries(fixed), sides = [one.slice(0, one.length / 2), one.slice(one.length / 2)].map((g) => mergeGeometries(g.map((q) => (q.index ? q.toNonIndexed() : q))));
  detail.fine = false;
  const colour = new THREE.Color(GREEN), looks = new THREE.InstancedBufferAttribute(new Float32Array([colour.r, colour.g, colour.b, 0]), 4), run = new THREE.InstancedBufferAttribute(new Float32Array(1), 1);
  const make = (g: THREE.BufferGeometry) => {
    g.setAttribute('aLook', looks); g.setAttribute('aRun', run);
    const m = new THREE.InstancedMesh(g, lacquer(), 1);
    m.setMatrixAt(0, new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    return m;
  };
  const wheels = sides.map((g, k) => { const m = make(g); m.position.set((k ? -1 : 1) * (x - 0.17), 0, FRONT); return m; });
  return { body: make(body), wheels, looks, run };
}

/** The lower deck as seen through the open doors: floor, far wall, seats, yellow poles and the stairs. */
function saloon(roof: number, axles: number[]) {
  // Lit at night, like a sign
  const [FLOOR, WALL, POLE, SEAT, DIM] = ['#6d7377', '#cfd3d0', '#e3b414', '#3b7a57', '#9aa09f'].map((c): Look => [c, DO.sign]);
  const parts = [part(2.3, 0.04, 10.4, 0, 0.36, 0.4, FLOOR), part(2.3, 0.03, 10.4, 0, roof, 0.4, WALL), part(2.3, 1.8, 0.03, 0, 1.28, -4.7, DIM)];
  // The far wall is dark where it shows round the wheels
  const cuts = [5.6, ...axles.flatMap((f) => [f + 0.95, f - 0.95]), -4.8];
  for (let i = 1; i < cuts.length; i++) if (cuts[i - 1] > cuts[i]) parts.push(part(0.03, 0.75, cuts[i - 1] - cuts[i], 1.17, 0.74, (cuts[i - 1] + cuts[i]) / 2, i % 2 ? WALL : DARK));
  // The steps at the doors are edged in yellow, the driver sits behind a panel on the right
  for (const f of [4.82, 0.3]) parts.push(part(0.06, 0.02, 1.1, -1.17, 0.385, f, POLE));
  parts.push(part(1.0, 1.0, 0.04, 0.65, 0.88, 4.15, DIM), part(0.5, 1.1, 0.12, 0.7, 1.0, 4.35, DARK), part(0.9, 1.75, 1.7, 0.68, 1.25, 2.6, DIM));
  for (const f of [1.1, 0.25, -0.6, -1.45, -3.3, -4.1]) for (const x of [0.42, 0.88]) parts.push(part(0.42, 0.08, 0.42, x, 0.8, f, SEAT), part(0.42, 0.6, 0.07, x, 1.12, f - 0.2, SEAT));
  for (const [x, f] of [[-0.62, 4.05], [-0.62, 1.1], [-0.62, -0.5], [0.15, 0.7], [0.15, -1.1]]) parts.push(limb([x, 0.38, f], [x, roof, f], 0.018, POLE));
  return parts;
}

interface Door { leaves: [THREE.Object3D, number][] }

/** Everything outside, for a bus with one deck or two. */
function outside(decks: 1 | 2) {
  const root = new THREE.Group(), dark = paint('#1d2225', { shininess: 65, specular: '#4a524a' }), shell = coachwork(decks), high = DISPLAY(decks);
  root.add(shell.body, ...shell.wheels);
  // The signs follow the curve of the front
  const face = display(1.72, 0.3, () => signs, 768), side = display(1.1, 0.24, () => signs), rear = display(0.5, 0.26, () => ({ no: signs.no }), 192);
  const bent = new THREE.PlaneGeometry(1.72, 0.3, 10, 1), p = bent.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, -0.12 * (p.getX(i) / (W / 2)) ** 2);
  face.o.geometry = bent;
  face.o.position.set(0, high.face, -L / 2 + (decks > 1 ? -0.05 : 0.0)); face.o.rotation.y = Math.PI;
  side.o.position.set(-W / 2 - 0.012, high.side, -3.45); side.o.rotation.y = -Math.PI / 2;
  rear.o.position.set(0, high.rear, L / 2 - 0.03);
  root.add(face.o, side.o, rear.o);
  // Doors on the left: front to board, middle to alight. The leaves slide apart.
  const doors: Door[] = [];
  const pane = paint('#3d525c', { shininess: 140, specular: '#c4d8e0', transparent: true, opacity: 0.75 });
  for (const [z, wide] of [[-4.82, 1.06], [-0.3, 1.16]] as const) {
    const leaves: [THREE.Object3D, number][] = [];
    for (const s of [1, -1]) {
      const leaf = new THREE.Group();
      leaf.add(box(0.035, high.door - 0.04, wide / 2 - 0.02, pane, 0, 0, 0));
      for (const e of [1, -1]) leaf.add(box(0.045, high.door, 0.045, dark, 0, 0, e * (wide / 4 - 0.03)), box(0.045, 0.05, wide / 2, dark, 0, e * (high.door / 2 - 0.02), 0));
      fuse(leaf); leaf.position.set(-W / 2 - 0.02, 0.38 + high.door / 2, z + (s * wide) / 4);
      root.add(leaf); leaves.push([leaf, s * wide * 0.46]);
    }
    doors.push({ leaves });
  }
  const home = doors.map((d) => d.leaves.map(([o]) => o.position.z));
  // What never moves becomes one mesh per kind of surface
  const loose = new Set<THREE.Object3D>([shell.body, ...shell.wheels, ...doors.flatMap((d) => d.leaves.map(([o]) => o))]), fixed = new THREE.Group();
  fixed.add(...root.children.filter((o) => !loose.has(o)));
  root.add(fuse(fixed, [face, side, rear].map((d) => d.o.material as THREE.Material)));
  let open = 0;
  return {
    root,
    paint() { face.paint(); side.paint(); rear.paint(); },
    update(m: Motion, dt: number) {
      shell.run.setX(0, m.distance); shell.run.needsUpdate = true;
      for (const w of shell.wheels) w.rotation.y = -m.steer;
      open += Math.max(-dt * 0.9, Math.min(dt * 0.9, (m.waiting ? 1 : 0) - open));
      const e = open * open * (3 - 2 * open);
      doors.forEach((d, i) => d.leaves.forEach(([o, by], k) => { o.position.z = home[i][k] + by * e; o.position.x = -W / 2 - 0.02 - 0.05 * Math.min(1, e * 6); }));
      shell.looks.setW(0, m.braking || m.waiting ? 1 : 0); shell.looks.needsUpdate = true;
    },
  };
}

function model(): Model {
  // The second kind is built when a service needs it
  const root = new THREE.Group(), made: Partial<Record<1 | 2, ReturnType<typeof outside>>> = {}, light = beam(11, 28), light2 = light.clone();
  const show = (decks: 1 | 2) => {
    let o = made[decks];
    if (!o) {
      o = made[decks] = outside(decks);
      o.root.traverse((q) => { q.renderOrder += root.renderOrder; });        // Travel lifts what is there when a trip begins
      root.add(o.root);
    }
    for (const k of [1, 2] as const) if (made[k]) made[k].root.visible = k === decks;
    return o;
  };
  let now = show(signs.decks);
  light.position.z -= L / 2; light2.position.z -= L / 2;
  // The camera looks along the roof, so the pool of light must hide behind the bus
  (light.material as THREE.Material).depthTest = true;
  root.add(light);

  // The best seat: upper deck, front row
  const cockpit = new THREE.Group(), deck = new THREE.Group(), trim = paint('#d9ddd6', { emissive: '#2b2d2a' }), grey = paint('#6d767a', { emissive: '#1c1f20' }), rail = paint('#f2c230', { emissive: '#4a3a08', shininess: 80 }), seatMat = paint('#2f6f4f', { emissive: '#0d2018' });
  const f = -L / 2 + 0.05, a = W / 2 - 0.05;
  deck.add(box(W, 0.55, 0.12, trim, 0, 2.48, f + 0.1), box(W, 0.06, 0.42, grey, 0, 2.76, f + 0.24), box(W, 0.3, 0.3, trim, 0, 4.06, f + 0.1), box(W, 0.05, L, trim, 0, 4.2, 0), box(W, 0.05, L, grey, 0, DECK, 0));
  deck.add(box(0.07, 1.2, 0.07, trim, 0, 3.4, f));
  for (const s of [1, -1]) {
    deck.add(bar({ x: s * (a - 0.02), y: 2.7, z: f + 0.05 }, { x: s * (a - 0.02), y: 4, z: f + 0.05 }, 0.07, trim), box(0.06, 0.5, L, trim, s * a, 2.55, 0), box(0.06, 0.34, L, trim, s * a, 4.0, 0));
    for (let z = -4.3; z < 5.5; z += 1.42) deck.add(box(0.05, 1.2, 0.08, trim, s * a, 3.3, z));
    deck.add(box(0.2, 0.03, L - 1, glow('#fff4d8', 0.85), s * 0.62, 4.16, 0.3));
  }
  deck.add(bar({ x: -a, y: 2.98, z: f + 0.2 }, { x: a, y: 2.98, z: f + 0.2 }, 0.022, rail));
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-0.92, -0.47, 0.47, 0.92]) for (let z = -3.55; z < 5; z += 0.86) parts.push(new THREE.BoxGeometry(0.41, 0.09, 0.42).translate(x, DECK + 0.44, z), new THREE.BoxGeometry(0.41, 0.66, 0.07).rotateX(0.13).translate(x, DECK + 0.78, z + 0.25));
  deck.add(new THREE.Mesh(mergeGeometries(parts), seatMat));
  fuse(deck);
  cockpit.add(deck, light2);

  let seen = -1;
  return {
    root, cockpit,
    update(m, dt) {
      if (seen !== signs.change) { seen = signs.change; now = show(signs.decks); now.paint(); deck.position.y = signs.decks > 1 ? 0 : -1.55; }
      now.update(m, dt);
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
  eyes: { back: 15, up: 5.6, ahead: 9, eye: SEAT[2], tilt: 0.1 },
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
