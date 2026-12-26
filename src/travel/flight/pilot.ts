import * as THREE from 'three';
import { Waters } from '../../data/waters';
import type { Input } from '../input';
import { solids } from '../solids';
import type { Air, Context, Flight, Move, Pose, Route, View } from '../types';
import { CEILING, fly, parked, steer, type Airframe, type Craft3, type Stick } from './physics';
import { SIGHTS, type Sight } from './sights';

/** Heights above the ground that one key press goes to. */
export const LEVELS = [{ name: 'Rooftops', above: 90 }, { name: 'Sightseeing', above: 200 }, { name: 'High', above: 500 }, { name: 'Whole island', above: 1200 }] as const;
/** How far the city goes. */
const EDGE = { x0: -26500, x1: 28500, y0: -16800, y1: 16800 };
/** The crown of a tree, of which the solid part of the city only knows the trunk. */
const CROWN = 13;
const clamp = THREE.MathUtils.clamp, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), smooth = (k: number, dt: number) => 1 - Math.exp(-k * dt);

/** What the camera needs of a craft: the seat, and how far away the whole of it fits the picture. */
export interface Frame { eye: [number, number, number]; tilt: number; back: number; /** Height of its middle. */ mid: number }

/** A line through the given points without corners, with the distance to every point of it. */
class Track {
  readonly p: Float32Array; readonly d: Float32Array; readonly stops: { name: string; s: number }[];
  constructor(readonly route: Route) {
    const n = route.points.length / 2, V = (i: number) => new THREE.Vector3(route.points[i * 2], route.points[i * 2 + 1], route.air?.[i] ?? 200);
    const pts = Array.from({ length: n }, (_, i) => V(i)), ring = !!route.loop && n > 3;
    if (ring) pts.pop();
    const curve = new THREE.CatmullRomCurve3(pts, ring, 'centripetal'), m = Math.max(2, Math.min(1500, Math.ceil(curve.getLength() / 25))), at = curve.getPoints(m);
    this.p = new Float32Array(at.flatMap((q) => [q.x, q.y, q.z])); this.d = new Float32Array(at.length);
    for (let i = 1; i < at.length; i++) this.d[i] = this.d[i - 1] + Math.hypot(at[i].x - at[i - 1].x, at[i].y - at[i - 1].y);
    // Stops are given as distance along the corners, and lie nearest to those here
    let along = 0; const corners = [0];
    for (let i = 1; i < n; i++) corners.push((along += Math.hypot(route.points[i * 2] - route.points[i * 2 - 2], route.points[i * 2 + 1] - route.points[i * 2 - 1])));
    this.stops = (route.stops ?? []).map((q) => { let i = 0; while (i < n - 1 && corners[i + 1] < q.at - 1) i++; if (corners[i + 1] !== undefined && Math.abs(corners[i + 1] - q.at) < 2) i++; return { name: q.name, s: this.nearest(route.points[i * 2], route.points[i * 2 + 1]).s }; });
  }
  get length() { return this.d[this.d.length - 1]; }
  at(s: number) {
    if (this.route.loop) s = ((s % this.length) + this.length) % this.length;
    let lo = 1, hi = this.d.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.d[mid] < s) lo = mid + 1; else hi = mid; }
    const a = lo - 1, t = clamp((s - this.d[a]) / (this.d[lo] - this.d[a] || 1), 0, 1), q = (k: number) => this.p[a * 3 + k] + (this.p[lo * 3 + k] - this.p[a * 3 + k]) * t;
    return { x: q(0), y: q(1), z: q(2) };
  }
  nearest(x: number, y: number, from = -Infinity, to = Infinity) {
    let best = Infinity, s = 0;
    for (let i = 1; i < this.d.length; i++) {
      if (this.d[i] < from || this.d[i - 1] > to) continue;
      const ax = this.p[i * 3 - 3], ay = this.p[i * 3 - 2], bx = this.p[i * 3] - ax, by = this.p[i * 3 + 1] - ay, t = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1), 0, 1), d = Math.hypot(ax + bx * t - x, ay + by * t - y);
      if (d < best) { best = d; s = this.d[i - 1] + (this.d[i] - this.d[i - 1]) * t; }
    }
    return { s, d: best };
  }
}

/** Shots of the slow aerial camera: round from the nose, up, metres away, and field of view. It always moves on the same way round. */
const SHOTS: [turn: number, up: number, far: number, fov: number][] = [[3.65, 0.2, 34, 42], [4.75, 0.05, 25, 38], [5.75, 0.16, 31, 40], [6.9, 0.55, 64, 46], [8.2, 0.12, 44, 36], [9.1, 0.34, 88, 44]];
/** Seconds for each, and for the way to the next. */
const SHOT = 13, WAY = 8;

/** Takes the keys to the physics, flies the guided flights through the same physics, and holds the camera. */
export class Pilot implements Flight {
  readonly air: Air = { above: 0, altitude: 0, hold: 0, climb: 0, heading: 0, rotor: 1, pull: 1, landed: false };
  sights = true;
  sight: Sight | null = null;
  private c: Craft3 = parked(0, 0, 0, 0);
  private g: { track: Track; s: number; paused: boolean; stop: number; arrived: boolean } | null = null;
  private about: number | null = null;
  private camYaw = 0; private camRoll = 0; private rise = 0; private pace = 0; private shot = 0; private quake = 0;
  private seen = new Map<string, number>(); private shown = 0; private nextSight = 0;
  private warning = ''; private warnFor = 0;
  private sink = false; private wet = false;
  constructor(private ctx: Context, private frame: () => { air: Airframe; view: Frame }) {}

  get pitch() { return this.c.pitch; }
  get roll() { return this.c.roll; }
  get speed() { return Math.hypot(this.c.vx, this.c.vy); }
  /** Low down, roofs come closer to the glass than a cabin this large would allow. */
  get near() { return clamp(this.air.above / 14, 1, 9); }
  get guided() {
    const g = this.g;
    if (!g) return null;
    const next = g.track.stops[g.stop];
    return { route: g.track.route, s: Math.min(g.s, g.track.length), length: g.track.length, paused: g.paused, stop: g.stop, next: next && { name: next.name, at: next.s } };
  }

  /** Solid height at a place, above the sea. */
  private floor = (x: number, y: number) => {
    let h = Math.max(this.ctx.ground(x, y), this.ctx.roof?.(x, y, 4) ?? 0);
    // Lamps, trees and vehicles only matter to who is down among them
    if (this.c.z - h < 120 && Math.hypot(x - this.c.x, y - this.c.y) < 70) h = Math.max(h, this.clutter(x, y));
    return h;
  };
  private clutter(x: number, y: number) {
    const land = this.ctx.ground(x, y), reach = this.frame().air.reach + 0.5;
    let h = 0;
    for (const s of solids.near(x, y, reach)) {
      if (s.z1 < 0.5 || Math.hypot(s.x - x, s.y - y) - Math.hypot(s.w, s.l) / 2 > reach) continue;
      h = Math.max(h, land + (s.z1 === 3 && s.w < 2 ? CROWN : s.z1));
    }
    return h;
  }

  begin(at: Pose, above = 90) {
    this.c = parked(at.x, at.y, 0, at.heading);
    const low = Math.max(this.ctx.ground(at.x, at.y), this.ctx.roof?.(at.x, at.y, 12) ?? 0);
    this.c.z = low + above; this.c.hold = low + Math.max(above + 30, 190);
    this.camYaw = at.heading; this.g = null; this.about = null; this.shot = 0; this.pace = 0; this.sight = null;
    this.tell();
  }
  private tell() {
    const c = this.c, a = this.air;
    a.altitude = c.z; a.above = Math.max(0, c.z - this.floor(c.x, c.y)); a.hold = c.hold; a.climb = c.vz; a.heading = c.heading; a.rotor = c.rotor; a.landed = c.landed;
  }

  // ------------------------------------------------------------ guided flights
  follow(route: Route | null) {
    this.about = null;
    if (!route) { this.g = null; this.c.hold = this.c.z; return; }
    const track = new Track(route), c = this.c, near = track.nearest(c.x, c.y), from = near.d < 600 ? near.s : 0;
    this.g = { track, s: from, paused: false, stop: Math.max(0, track.stops.findIndex((q) => q.s > from - 1)), arrived: false };
  }
  /** Where a guided flight begins, when that is too far off to fly there first. */
  static start(route: Route, x: number, y: number): Pose | null {
    const t = new Track(route), n = t.nearest(x, y);
    if (n.d < 1800) return null;
    const a = t.at(0), b = t.at(60);
    return { x: a.x, y: a.y, heading: Math.atan2(b.x - a.x, b.y - a.y) };
  }
  pause(on: boolean) { if (this.g) this.g.paused = on; }
  level(above: number) { if (this.g) return; const c = this.c; c.hold = Math.min(CEILING, this.floor(c.x, c.y) + above); if (c.landed) this.lifting = 1; }
  private lifting = 0;
  turn() { if (!this.g && !this.c.landed) this.about = wrap(this.c.heading + Math.PI); }
  /** A flight in a straight line to a place, high enough for what stands there, that ends with the place in front. */
  to(x: number, y: number, name: string, id = 'fly'): Route {
    const c = this.c, d = Math.hypot(x - c.x, y - c.y), short = Math.min(d * 0.8, 330), k = d > 1 ? (d - short) / d : 0, ex = c.x + (x - c.x) * k, ey = c.y + (y - c.y) * k;
    const top = Math.max(this.ctx.ground(x, y), this.ctx.roof?.(x, y, 60) ?? 0), cruise = clamp(Math.max(c.z, 230 + Math.min(200, d / 60)), 200, 700), end = Math.max(top + 45, 150);
    const L = (t: number) => [c.x + (ex - c.x) * t, c.y + (ey - c.y) * t], a = L(0.3), b = L(0.7);
    return { id, name, note: '', speed: d > 6000 ? 68 : d > 1500 ? 50 : 30, points: [c.x, c.y, ...a, ...b, ex, ey], air: [c.z, cruise, cruise, end], stops: [{ at: d - short, name, wait: 0 }], trip: true };
  }
  private auto(frame: Airframe): Stick {
    const g = this.g!, c = this.c, len = g.track.length, v = this.speed;
    if (g.paused) return { ahead: 0, side: 0, turn: 0, lift: 0 };
    const n = g.track.nearest(c.x, c.y, g.s - 30, g.s + 160 + v * 3);
    if (n.d < 400) g.s = Math.max(g.s, n.s);
    if (g.track.route.loop && g.s > len - 40) { g.s = 0; g.stop = 0; }
    while (g.track.stops[g.stop] && g.track.stops[g.stop].s < g.s - 40) g.stop++;
    const left = g.track.route.loop ? Infinity : len - g.s, on = g.track.at(g.s), off = Math.hypot(on.x - c.x, on.y - c.y);
    if (left < 25 && v < 6) { if (!g.arrived) this.say?.(g.track.route.trip ? `${g.track.route.name}, straight ahead` : 'The flight ends here. You have the controls'); g.arrived = true; g.stop = g.track.stops.length; return { ahead: 0, side: 0, turn: 0, lift: 0 }; }
    const to = off > 160 ? on : g.track.at(Math.min(g.s + 40 + v * 2.4, g.track.route.loop ? Infinity : len + 1));
    const s = steer(c, frame, to, Math.min(g.track.route.speed, Math.sqrt(Math.max(0, 2 * 2.2 * (left - 8)))));
    if (left < 120) s.turn *= Math.min(1, Math.max(0, (left - 20) / 80));
    // The height comes from further on, so that it climbs before it has to
    c.hold = clamp(off > 160 ? Math.max(on.z, c.z) : g.track.at(g.s + v * 4).z, 40, CEILING);
    return s;
  }

  // ------------------------------------------------------------ each frame
  step(at: Pose & { speed: number }, i: Input, busy: boolean, dt: number): Move {
    const c = this.c, frame = this.frame().air, L = i.sticks.left, R = i.sticks.right, ease = (v: number) => Math.sign(v) * v * v * 0.6 + v * 0.4;
    const s: Stick = busy ? { ahead: 0, side: 0, turn: 0, lift: 0 } : {
      ahead: clamp(i.throttle - i.brake + ease(L[1]), -1, 1), turn: clamp(i.steer + ease(L[0]), -1, 1), side: clamp(i.side + ease(R[0]), -1, 1), lift: clamp(i.lift + ease(R[1]), -1, 1),
    };
    const hands = Math.abs(s.ahead) + Math.abs(s.turn) + Math.abs(s.side) + Math.abs(s.lift) > 0.12;
    if (this.g && hands) { const done = this.g.arrived; this.g = null; c.hold = c.z; if (!done) this.say?.('You have the controls'); }
    let stick = this.g && !busy ? this.auto(frame) : s;
    if (this.about !== null) { const off = wrap(this.about - c.heading); if (Math.abs(off) < 0.03 || Math.abs(s.turn) > 0.1) this.about = null; else stick = { ...stick, turn: clamp(off * 1.8, -1, 1) }; }
    if (this.lifting > 0) { this.lifting = c.landed ? 1 : this.lifting - dt; stick = { ...stick, lift: Math.max(stick.lift, 1) }; if (!c.landed && this.lifting < 0.4) this.lifting = 0; }
    // Water, trees and traffic are no place to land on, so it stays a little above them
    const low = c.z - this.floor(c.x, c.y);
    this.wet = false; this.sink = false;
    if (low < 12) {
      const w = Waters.ready, wave = !!w && w.at(c.x, c.y) >= 0 && this.ctx.ground(c.x, c.y) < 2.5 && !(this.ctx.roof?.(c.x, c.y, 4)), soft = wave || this.clutter(c.x, c.y) > Math.max(this.ctx.ground(c.x, c.y), this.ctx.roof?.(c.x, c.y, 4) ?? 0) + 0.4;
      this.wet = wave;
      if (soft && !c.landed) {
        const keep = this.floor(c.x, c.y) + (wave ? 3 : 1.5);
        if (stick.lift < 0 && c.z < keep + 2.5) { stick = { ...stick, lift: 0 }; this.sink = true; }
        c.hold = Math.max(c.hold, keep);
      }
    }
    // The edge of the map: it slows down and comes round
    const out = Math.max(EDGE.x0 - c.x, c.x - EDGE.x1, EDGE.y0 - c.y, c.y - EDGE.y1);
    if (out > 0) { const home = wrap(Math.atan2(-c.x, -c.y) - c.heading); stick = { ahead: 0.7, side: 0, turn: clamp(home * 2, -1, 1), lift: stick.lift }; }
    const n = Math.max(1, Math.ceil(dt / 0.02));
    let knock = 0, over = false;
    for (let k = 0; k < n; k++) { const f = fly(c, stick, frame, this.floor, dt / n); knock = Math.max(knock, f.knock); over ||= f.over; }
    if (out > 300) { c.x = clamp(c.x, EDGE.x0 - 300, EDGE.x1 + 300); c.y = clamp(c.y, EDGE.y0 - 300, EDGE.y1 + 300); }
    this.tell();
    this.air.pull += (clamp(1 / Math.max(0.5, Math.cos(c.pitch) * Math.cos(c.roll)) + (c.vz > 0 ? c.vz * 0.02 : c.vz * 0.05), 0.2, 1.7) * (c.landed ? 0.15 : 1) - this.air.pull) * smooth(5, dt);
    this.quake = Math.max(this.quake * Math.exp(-dt * 5), Math.min(1, knock * 0.12));
    const say = out > 0 ? 'The edge of the map. Turning back' : c.z > CEILING - 45 && stick.lift > 0 ? 'As high as it goes' : over && !this.g ? 'Climbing over the roofs' : this.sink ? (this.wet ? 'No landing on the water' : 'No room to land here') : '';
    if (say) { this.warning = say; this.warnFor = 1.2; } else if ((this.warnFor -= dt) <= 0) this.warning = '';
    this.notice(dt);
    at.x = c.x; at.y = c.y; at.heading = c.heading; at.speed = this.speed;
    return { x: c.x, y: c.y, hit: 0, name: undefined, warning: this.warning || undefined };
  }
  /** Picks what to tell about: the nearest place in view that was not told of lately. */
  private notice(dt: number) {
    const c = this.c;
    if (this.sight && (this.shown -= dt) <= 0) this.sight = null;
    if (c.time < this.nextSight) return;
    this.nextSight = c.time + 0.5;
    if (this.sight && this.shown > 1) return;
    let best = 1, pick: Sight | null = null;
    for (const q of SIGHTS) {
      const dx = q.x - c.x, dy = q.y - c.y, d = Math.hypot(dx, dy), reach = q.r + Math.min(400, this.air.above), ahead = d < 120 ? 1 : (dx * Math.sin(c.heading) + dy * Math.cos(c.heading)) / d;
      if (d > reach || ahead < -0.1 || c.time - (this.seen.get(q.id) ?? -999) < 240) continue;
      const score = d / reach - ahead * 0.3;
      if (score < best) { best = score; pick = q; }
    }
    if (!pick) return;
    this.seen.set(pick.id, c.time); this.found?.(pick);
    if (this.sights) { this.sight = pick; this.shown = 11; }
  }
  say?: (text: string) => void;
  /** Told of every place that comes into view, whether it is shown or not. */
  found?: Flight['found'];

  // ------------------------------------------------------------ camera
  look(camera: THREE.PerspectiveCamera, target: THREE.Vector3, view: View, i: Input, dt: number) {
    const c = this.c, { eye, tilt, back, mid } = this.frame().view, v = this.speed, me = new THREE.Vector3(c.x, c.z + mid, -c.y), quick = Math.min(1, v / 60);
    this.pace += (v - this.pace) * smooth(1.6, dt);
    let fov = 55;
    if (view === 'first') {
      const turn = new THREE.Euler(c.pitch, -c.heading, 0, 'YXZ'), head = new THREE.Vector3(...eye).applyAxisAngle(new THREE.Vector3(0, 0, 1), -c.roll).applyEuler(turn);
      camera.position.set(c.x, c.z, -c.y).add(head);
      // The head stays more level than the cabin, and turns into the bend
      const yaw = c.heading + i.yaw * 1.1 + c.spin * 0.28, p = clamp(c.pitch * 0.55 - tilt - i.pitch * 1.1, -1.3, 1.2);
      target.set(camera.position.x + Math.sin(yaw) * Math.cos(p) * 40, camera.position.y + Math.sin(p) * 40, camera.position.z - Math.cos(yaw) * Math.cos(p) * 40);
      camera.lookAt(target); camera.rotateZ(-c.roll * 0.72);
      const shiver = 0.00035 * this.air.rotor * (1 + quick) + this.quake * 0.02;
      camera.rotateX(Math.sin(c.time * 61) * shiver); camera.rotateZ(Math.sin(c.time * 47 + 1) * shiver);
      return clamp(68 * i.zoom, 24, 82);
    }
    // It swings round behind the craft with some delay, which makes a bend feel like one
    this.camYaw += wrap(c.heading - this.camYaw) * smooth(1.5 + quick * 0.9, dt);
    let yaw: number, el: number, dist: number, ahead = 0, lift = 0;
    if (view === 'high') {
      this.shot += dt;
      const n = SHOTS.length, k = Math.floor(this.shot / SHOT), t = this.shot - k * SHOT, w = THREE.MathUtils.smootherstep(t, SHOT - WAY, SHOT), A = SHOTS[k % n], B = SHOTS[(k + 1) % n], full = k % n === n - 1 ? Math.PI * 2 : 0;
      const mix = (j: number, plus = 0) => A[j] + (B[j] + plus - A[j]) * w;
      // While a shot stands it still drifts a little
      yaw = this.camYaw + Math.PI + mix(0, full) + 0.05 * Math.sin(this.shot * 0.2) + i.yaw; el = mix(1) + i.pitch; dist = mix(2) * i.zoom; fov = mix(3); ahead = 6 * quick;
    } else {
      yaw = (view === 'free' ? 0 : this.camYaw) + i.yaw; dist = back * i.zoom * (1 + 0.2 * Math.min(1, this.pace / 60));
      // Flat behind the craft, with the horizon in the upper third and the city spread out below it
      el = 0.2 + i.pitch * 1.25 + Math.max(0, Math.log(i.zoom)) * 0.09; lift = view === 'free' ? 0 : 1; fov = view === 'free' ? 50 : 55 + 9 * Math.min(1, this.pace / 65);
    }
    el = clamp(el, -0.75, 1.5);
    const from = me, dir = (e: number) => new THREE.Vector3(-Math.sin(yaw) * Math.cos(e), Math.sin(e), Math.cos(yaw) * Math.cos(e));
    // Rather higher than through a roof
    let need = 0;
    for (; need < 1.3; need += 0.08) {
      const d = dir(Math.min(1.5, el + need)); let free = true;
      for (let q = 1; q <= 5 && free; q++) { const r = (dist * q) / 5; free = from.y + d.y * r > Math.max(this.ctx.ground(from.x + d.x * r, -from.z - d.z * r), this.ctx.roof?.(from.x + d.x * r, -from.z - d.z * r, 3) ?? 0) + 1.6; }
      if (free) break;
    }
    this.rise += (need - this.rise) * smooth(need > this.rise ? 6 : 1.2, dt);
    el = Math.min(1.5, el + this.rise);
    camera.position.copy(from).addScaledVector(dir(el), dist);
    const nose = lift * Math.max(0, Math.cos(i.yaw)) * clamp(1.4 - i.zoom * 0.4, 0, 1), far = nose * (12 + 16 * quick);
    target.set(from.x + Math.sin(this.camYaw) * (far + ahead), from.y + nose * 2.1, from.z - Math.cos(this.camYaw) * (far + ahead));
    camera.lookAt(target);
    this.camRoll += ((lift ? c.roll * 0.22 * Math.cos(i.yaw) : 0) - this.camRoll) * smooth(3, dt);
    camera.rotateZ(-this.camRoll);
    if (this.quake > 0.01) { camera.rotateX(Math.sin(c.time * 47) * this.quake * 0.012); camera.rotateZ(Math.sin(c.time * 39 + 1) * this.quake * 0.012); }
    return fov;
  }
}
