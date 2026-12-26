import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { aboard, HANG, readLines, type Line, type P3 } from '../../city/cablecar/path';
import { loadContainer } from '../../data/container';
import { U } from '../../engine/materials';
import { box, glow, mesh, paint } from '../parts';
import { hiss, outdoors } from '../sounds';
import type { Course, Model, Move, Pose, Route, Sound, TravelMode } from '../types';

const NAMES = [
  { id: 'faber', name: 'Mount Faber Line', note: 'From the hill over the harbour to Sentosa, and back', stations: ['Mount Faber', 'HarbourFront', 'Sentosa'] },
  { id: 'sentosa', name: 'Sentosa Line', note: 'Over the treetops from Siloso Point to the Merlion station, and back', stations: ['Siloso Point', 'Imbiah Lookout', 'Merlion'] },
];
/** Seconds the doors stay open, and how far from a line the map view may be for a ride to begin there. */
const WAIT = 7, REACH = 1500;

let asked: Promise<Line[]> | undefined, ready: Line[] | undefined;
const load = () => asked ??= loadContainer(`${import.meta.env.BASE_URL}${__CITY__}/cablecar/lines.bin`).then((s) => (ready = readLines(s)), (e) => { asked = undefined; throw e; });

function nearest(x: number, y: number) {
  let best: { line: number; d: number; off: number } | null = null;
  ready?.forEach((l, line) => { const n = l.path.nearest(x, y); if (!best || n.off < best.off) best = { line, ...n }; });
  return best as { line: number; d: number; off: number } | null;
}
const spot: P3 = [0, 0, 0];
/** Slope of the cable under the user, so the cabin can hang straight while its cable climbs. */
let slope = 0;

class CableCourse implements Course {
  prepare() { void load().catch(() => {}); }
  async place(x: number, y: number): Promise<Pose | null> {
    await load();
    const n = nearest(x, y);
    if (!n || n.off > REACH) return null;
    const { path } = ready![n.line], [ax, ay] = path.at(n.d, spot), [bx, by] = path.at(n.d + 2, spot);
    return { x: ax, y: ay, heading: Math.atan2(bx - ax, by - ay) };
  }
  /** A cabin goes where its cable goes. */
  move(from: Pose): Move { return { x: from.x, y: from.y, hit: 0, warning: 'Pick a line to ride on' }; }
  height(x: number, y: number) { const n = nearest(x, y); return n ? (ready![n.line].path.at(n.d, spot)[2] - HANG) * U.uLift.value : 0; }
  track(at: Pose) {
    const s = Math.sin(at.heading) * 2, c = Math.cos(at.heading) * 2;
    slope = Math.atan2(this.height(at.x + s, at.y + c) - this.height(at.x - s, at.y - c), 4);
    aboard.x = at.x; aboard.y = at.y;
    return false;
  }
}

/** A loop with a call at every station, once in each direction. */
function route(l: Line, i: number): Route {
  const { id, name, note, stations } = NAMES[i], half = l.path.length / 2, stops = [];
  for (const [k, support] of l.stations.entries()) {
    const [x, y] = l.supports[support], near = l.path.nearest(x, y).d, end = k === 0 || k === l.stations.length - 1;
    // Both sides of a line are the same length, so a station on one side has its twin on the other
    const out = Math.min(near, l.path.length - near), back = l.path.length - out;
    stops.push({ at: Math.max(4, Math.min(out, half - 6)), name: stations[k], wait: WAIT });
    if (!end) stops.push({ at: back, name: stations[k], wait: WAIT });
  }
  const ring = [...l.path.ring, l.path.ring[0]];
  return { id, name, note, points: ring.flatMap(([x, y]) => [x, y]), speed: l.speed, stops: stops.sort((a, b) => a.at - b.at), loop: true };
}

function model(): Model {
  const root = new THREE.Group(), hung = new THREE.Group(), red = paint('#d8433b', { shininess: 80, specular: '#806060' }), dark = paint('#2b3338', { shininess: 60 });
  const glass = paint('#86a7b3', { shininess: 150, specular: '#d5e6ee', transparent: true, opacity: 0.42, emissive: '#ffdf9e', emissiveIntensity: 0, side: THREE.DoubleSide, forceSinglePass: true });
  const W = 1, L = 1.08, posts: THREE.BufferGeometry[] = [];
  for (const a of [-1, 1]) for (const b of [-1, 0, 1]) { posts.push(new THREE.BoxGeometry(0.09, 1.2, 0.09).translate(a * (W - 0.05), 1.35, b * (L - 0.05))); if (b) posts.push(new THREE.BoxGeometry(0.09, 1.2, 0.09).translate(0, 1.35, b * (L - 0.05))); }
  const seats = [-1, 1].flatMap((b) => [new THREE.BoxGeometry(1.7, 0.08, 0.45).translate(0, 0.48, b * 0.72), new THREE.BoxGeometry(1.7, 0.45, 0.07).translate(0, 0.76, b * 0.97)]);
  const doors = [-1, 1].map((s) => box(0.05, 1.75, 0.66, red, -W - 0.02, 0.95, s * 0.33));
  hung.add(box(W * 2, 0.75, L * 2, red, 0, 0.375, 0), box(W * 2 - 0.02, 1.2, L * 2 - 0.02, glass, 0, 1.35, 0), new THREE.Mesh(mergeGeometries(posts), red), new THREE.Mesh(mergeGeometries(seats), dark), box(W * 2 - 0.1, 0.2, L * 2 - 0.1, red, 0, 2.05, 0), box(W * 1.5, 0.08, L * 1.5, dark, 0, 2.18, 0));
  hung.add(...doors, box(0.12, HANG - 2.1, 0.12, dark, 0, (HANG + 2.1) / 2, 0), box(0.3, 0.26, 1.05, dark, 0, HANG, 0));
  root.add(hung);
  // From the inside: the window frame, sill, roof edge, and the bench opposite
  const cockpit = new THREE.Group(), inner = new THREE.Group(), trim = paint('#e3e2dc', { emissive: '#34332f' }), cloth = paint('#39525c', { emissive: '#10191d' }), frame: THREE.BufferGeometry[] = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) frame.push(new THREE.BoxGeometry(0.08, 1.3, 0.08).translate(a * (W - 0.04), 1.35, b * (L - 0.04)));
  for (const y of [0.7, 1.99]) { for (const a of [-1, 1]) frame.push(new THREE.BoxGeometry(0.07, 0.09, L * 2).translate(a * (W - 0.04), y, 0)); for (const b of [-1, 1]) frame.push(new THREE.BoxGeometry(W * 2, 0.09, 0.07).translate(0, y, b * (L - 0.04))); }
  frame.push(new THREE.BoxGeometry(W * 2, 0.7, 0.05).translate(0, 0.35, -L + 0.03), new THREE.BoxGeometry(0.05, 0.7, L * 2).translate(-W + 0.03, 0.35, 0), new THREE.BoxGeometry(0.05, 0.7, L * 2).translate(W - 0.03, 0.35, 0));
  const lamp = glow('#fff1cf', 0.9);
  inner.add(new THREE.Mesh(mergeGeometries(frame), trim), box(W * 2, 0.05, L * 2, trim, 0, 2.06, 0), box(W * 2, 0.05, L * 2, dark, 0, 0, 0), box(1.7, 0.09, 0.45, cloth, 0, 0.47, -0.76), mesh(new THREE.BoxGeometry(0.9, 0.02, 0.05), lamp, 0, 2.02, 0));
  cockpit.add(inner);
  let open = 0;
  return {
    root, cockpit,
    update(m, dt) {
      aboard.at = performance.now();
      const sway = Math.sin(m.time * 0.9) * 0.012 * Math.min(1, m.speed / 3);
      for (const g of [hung, inner]) { g.rotation.x = -slope; g.rotation.z = sway; }
      open += Math.max(-dt, Math.min(dt, (m.waiting ? 1 : 0) - open));
      doors.forEach((d, i) => { d.position.z = (i ? 1 : -1) * (0.33 + 0.5 * open); d.position.x = -W - 0.02 - 0.05 * Math.min(1, open * 5); });
      glass.emissiveIntensity = 0.5 * m.night; lamp.opacity = 0.35 + 0.6 * m.night;
    },
  };
}

/** Wind, the hum of the rope, and two notes when the doors open. */
function sound(a: AudioContext, out: AudioNode): Sound {
  const wind = hiss(a, out, 'bandpass', 420, 0.5), rope = hiss(a, out, 'lowpass', 160, 2), nature = outdoors(a, out);
  const chime = (notes: number[]) => notes.forEach((f, i) => {
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * 0.28;
    o.frequency.value = f; o.connect(g).connect(out);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.7);
    o.start(t); o.stop(t + 0.75);
  });
  let waiting = false;
  return {
    update(m) {
      wind.set(0.012 + 0.012 * m.speed * (1 + 0.4 * Math.sin(m.time * 0.5)), 380 + 60 * Math.sin(m.time * 0.31)); rope.set(0.02 * m.speed);
      nature(m);
      if (m.waiting !== waiting) { waiting = m.waiting; chime(waiting ? [784, 988] : [988, 784]); }
    },
    horn: () => chime([1319]),
    stop() { wind.stop(); rope.stop(); },
  };
}

export const cablecar: TravelMode = {
  id: 'cablecar', name: 'Cable car', icon: 'cablecar', horn: 'bell', fixed: true, nowhere: 'No cable car near there, so you start at Mount Faber',
  body: { length: 2.2, width: 2, wheelbase: 2, maxSpeed: 6, maxReverse: 0, accel: 1.2, brake: 2.4, coast: 0.5, grip: 3, steer: 0.1, steerTime: 1, lean: -0.02 },
  eyes: { back: 13, up: 4.5, ahead: 5, eye: [0, 1.5, 0.75], tilt: 0.16 },
  home: { x: -1542, y: -9820, heading: Math.PI },
  course: () => new CableCourse(),
  model, sound,
  routes: async () => (await load()).map(route),
  async begin(_, at) {
    const lines = await load(), n = nearest(at.x, at.y);
    if (!n) return null;
    const r = route(lines[n.line], n.line), stops = r.stops!;
    const ahead = stops.map((s, i) => ({ i, far: (s.at - n.d + lines[n.line].path.length) % lines[n.line].path.length }));
    // The station the view was nearest to, not merely the next one along
    const off = (i: number) => Math.min(ahead[i].far, lines[n.line].path.length - ahead[i].far);
    return { route: r, stop: stops.reduce((b, _s, i) => (off(i) < off(b) ? i : b), 0) };
  },
};
