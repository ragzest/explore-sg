import * as THREE from 'three';
import { Waters, type BoatKind } from '../../data/waters';
import { between } from '../fleet';
import { wrap } from '../path';
import { solids } from '../solids';
import { hiss, noise, outdoors } from '../sounds';
import type { Context, Course, Eyes, Model, Motion, Move, Pose, Route, Sound, TravelMode } from '../types';
import { ride, type Rider } from '../rider';
import { HELM, HULLS, Wake, buildBoat } from './boats';

/** Top speeds in m/s: about 12, 25 and 6 knots. Eyes sit at the helm of each boat. */
const KIND: Record<BoatKind, { top: number; swell: number; eyes: Eyes }> = {
  bumboat: { top: 6, swell: 0.025, eyes: { back: 20, up: 7.5, ahead: 3, eye: [0, 2.05, 3.3], tilt: 0.04 } },
  launch: { top: 13, swell: 0.16, eyes: { back: 33, up: 13, ahead: 4, eye: [0, 5.15, -3.5], tilt: 0.06 } },
  electric: { top: 3.2, swell: 0.02, eyes: { back: 11, up: 4.6, ahead: 1.5, eye: [0, 2, -0.6], tilt: 0.05 } },
};
const CRUISE: Record<string, number> = { river: 4, kallang: 5, ubin: 6 };

/** The water the boat is in now decides which boat it is, so the helm, model and sound all read this. */
const now = { area: 0, kind: 'bumboat' as BoatKind };
const eyes: Eyes = { ...KIND.bumboat.eyes };
let waters: Promise<Waters> | undefined, ready: Waters | undefined;
const load = (ctx: Context) => waters ??= Waters.load(ctx.url('')).then((w) => (ready = w), (e) => { waters = undefined; throw e; });

function board(w: Waters, area: number, x: number, y: number) {
  now.area = area;
  // Bumboats, not ferries, cross from Changi Point to Pulau Ubin
  now.kind = w.meta.areas[area].id === 'sea' && x > 13000 && x < 19500 && y > 2500 && y < 6500 ? 'bumboat' : w.meta.areas[area].boat;
  Object.assign(eyes, KIND[now.kind].eyes);
}

/** Size of the boat the user is in. */
export const aboard = () => HULLS[now.kind];
/** Metres of clear water around a point, 0 where boats may not be or while the water map is on its way. */
export const afloat = (x: number, y: number) => { const area = ready ? ready.at(x, y) : -1; return area < 0 ? 0 : ready!.clear(area, x, y); };

/** Two crossing swells, in metres. Small behind the barrage and in reservoirs, larger at sea. */
export function swell(x: number, y: number, t: number, size: number) {
  return size * (Math.sin(x * 0.11 + y * 0.05 + t * 1.25) + 0.6 * Math.sin(y * 0.17 - x * 0.06 + t * 1.7));
}

export class WaterCourse implements Course {
  private near = '';
  private last = { x: 0, y: 0 };
  constructor(private ctx: Context) {}
  prepare(x: number, y: number) {
    const w = ready;
    if (!w) return;
    // A guided trip can begin in other waters, with another boat. Under way the boat never changes.
    if (Math.hypot(x - this.last.x, y - this.last.y) > 150) { const a = w.at(x, y); if (a >= 0) board(w, a, x, y); }
    this.last = { x, y };
  }
  async place(x: number, y: number, heading = 0): Promise<Pose | null> {
    const w = await load(this.ctx), here = w.at(x, y);
    if (here >= 0) {
      const p = { x, y, heading };
      if (w.gap(here, p, HULLS.launch) > 0 || (now.area === here && w.gap(here, p, HULLS[now.kind]) > 0)) { board(w, here, x, y); return p; }
    }
    const p = w.nearest(x, y, 12);
    if (!p.x && !p.y) return null;
    board(w, p.area, p.x, p.y);
    // Point the bow at the longest stretch of open water, and towards where the user was heading if that is as good
    let best = -Infinity, turn = heading;
    for (let k = 0; k < 24; k++) {
      const h = heading + (k * Math.PI) / 12;
      let far = 0;
      while (far < 200 && w.clear(p.area, p.x + Math.sin(h) * far, p.y + Math.cos(h) * far) > 3) far += 6;
      const score = far + 40 * Math.cos(h - heading);
      if (score > best) { best = score; turn = h; }
    }
    return { x: p.x, y: p.y, heading: wrap(turn) };
  }
  move(from: Pose, to: Pose): Move {
    const w = ready;
    if (!w) return { x: from.x, y: from.y, hit: 0 };
    const p = w.settle(now.area, from, to, HULLS[now.kind]), name = w.name(now.area, p.x, p.y);
    // Never through another boat. Moving apart is always allowed, so nobody gets stuck
    const me = { x: p.x, y: p.y, heading: to.heading }, hull = HULLS[now.kind];
    // Everything that stands still is cut out of the water map, so only boats can be in the way here
    for (const o of solids.movers) {
      if (o.kind !== 'boat' || o.id === 'me') continue;
      const its = { length: o.l / 2, beam: o.w / 2 }, gap = between(me, hull, o, its);
      if (gap < 0 && gap < between(from, hull, o, its)) return { x: from.x, y: from.y, hit: Math.max(0.01, Math.hypot(from.x - to.x, from.y - to.y)), along: o.heading, name, warning: 'Another boat, keep clear' };
    }
    if (!p.bank) { this.near = ''; return { x: p.x, y: p.y, hit: 0, name }; }
    const left = Math.atan2(p.bank.y, -p.bank.x), along = Math.cos(left - to.heading) > 0 ? left : wrap(left + Math.PI);
    // Look past the hull for the reason, because the map keeps a boat's width away from it
    for (let d = 2; d < 40 && !this.near; d += 6) this.near = w.why(now.area, p.x - p.bank.x * d, p.y - p.bank.y * d) ?? '';
    return { x: p.x, y: p.y, hit: Math.hypot(p.x - to.x, p.y - to.y), along, name, warning: this.near || undefined };
  }
  guide(at: Pose) { return { x: at.x + Math.sin(at.heading) * 50, y: at.y + Math.cos(at.heading) * 50, maxSpeed: KIND[now.kind].top }; }
  height(x: number, y: number) { return this.ctx.ground(x, y) + swell(x, y, performance.now() / 1000, KIND[now.kind].swell); }
}

/** Someone stands at the wheel, both hands on it, and shifts their weight with the boat. */
function steer(who: Rider, { feet: [x, y, z], wheel: [wx, wy, wz], r, lean }: Helm, m: Motion, dt: number) {
  // The camera at the helm stands behind the shoulders, where cut-off sleeves would show
  if (!(who.root.visible = m.view !== 'first')) return;
  const sway = Math.sin(m.time * 0.9) * 0.012, turned = Math.max(-0.5, Math.min(0.5, m.steer));
  who.trunk(hips.set(x + sway, y + 0.93, z + 0.03), [-0.04, 0.05, 0.05], m, dt);
  for (const s of [-1, 1]) {
    const side = s < 0 ? '.L' : '.R', a = (s < 0 ? Math.PI - 0.25 : 0.25) - turned, up = Math.sin(a) * r;
    who.step(side, spot.set(x + s * 0.13, y + 0.004, z - 0.06 + s * 0.05), 0, 0.2);
    who.hold(side, spot.set(wx + Math.cos(a) * r, wy + up * Math.cos(lean), wz - up * Math.sin(lean)));
  }
}
const hips = new THREE.Vector3(), spot = new THREE.Vector3();
type Helm = NonNullable<(typeof HELM)[BoatKind]>;

function model(ctx: Context): Model {
  const root = new THREE.Group(), fleet = (['bumboat', 'launch', 'electric'] as const).map((k) => {
    const b = buildBoat(k), wake = new Wake(HULLS[k].beam * 0.9, b.stern + HULLS[k].length);
    root.add(b.root);
    return { ...b, wake, helm: HELM[k], skipper: HELM[k] && ride(b.root, false) };
  });
  // One wake at a time, laid on the water itself
  for (const b of fleet) root.add(b.wake.mesh);
  const light = new THREE.Color(), dark = new THREE.Color('#424a55'), at = new THREE.Vector3(), face = new THREE.Vector3();
  let aboard = '';
  return {
    root,
    update(m, dt) {
      for (const b of fleet) {
        const on = b.kind === now.kind;
        b.root.visible = b.wake.mesh.visible = on;
        if (!on) continue;
        if (aboard !== b.kind) { aboard = b.kind; b.wake.clear(); }
        for (const l of b.lamps) l.emissiveIntensity = m.night * 1.4;
        root.updateWorldMatrix(true, false);
        const e = root.matrixWorld.elements;
        face.set(-e[8], 0, -e[10]).normalize();
        at.set(e[12], 0, e[14]).addScaledVector(face, -b.stern);
        b.root.rotation.x = Math.min(0.05, Math.max(0, m.speed) * 0.0038); // the bow lifts with speed
        if (b.helm && b.skipper?.now) steer(b.skipper.now, b.helm, m, dt);
        b.wake.update(dt, at.x, at.z, Math.atan2(face.x, -face.z), Math.min(1, Math.abs(m.speed) / KIND[b.kind].top), light.set('#ffffff').lerp(dark, m.night), (x, z) => ctx.ground(x, -z));
      }
    },
  };
}

async function routes(ctx: Context): Promise<Route[]> {
  const w = await load(ctx), places = new Map(w.meta.places.map((p) => [p.id, p.name]));
  return w.meta.routes.map((r) => {
    const points = Float64Array.from(r.line, (v) => v / 2), area = w.area(r.area), names: [number, string][] = [];
    for (let i = 0; i < points.length; i += 2) { const n = w.name(area, points[i], points[i + 1]); if (names[names.length - 1]?.[1] !== n) names.push([i / 2, n]); }
    return { id: r.id, name: r.name, note: `${r.note}. ${r.mapped ? 'Follows the mapped ferry line' : 'Route between real jetties, planned for this app'}`, points, names, speed: CRUISE[r.id] ?? 11, stops: r.stops.slice(1).map(([id, d]) => ({ at: d, name: places.get(id) ?? id, wait: 8 })) };
  });
}

/** Diesel thud for the bumboat and ferry, a hum for the electric boat, and water along the hull. */
function sound(a: AudioContext, out: AudioNode): Sound {
  const wash = hiss(a, out, 'lowpass', 500), spray = hiss(a, out, 'bandpass', 1500, 0.5), lap = hiss(a, out, 'lowpass', 420, 1.4), nature = outdoors(a, out);
  // Each beat of the engine is a short burst of low noise
  const beat = a.createOscillator(), depth = a.createGain(), thud = a.createGain(), low = a.createBiquadFilter(), n = noise(a), hum = a.createOscillator(), humGain = a.createGain();
  beat.type = 'sawtooth'; beat.frequency.value = 5; depth.gain.value = 0; thud.gain.value = 0;
  low.type = 'lowpass'; low.frequency.value = 170; low.Q.value = 3;
  n.connect(low).connect(thud).connect(out); beat.connect(depth).connect(thud.gain); beat.start(); n.start();
  hum.type = 'triangle'; hum.frequency.value = 110; humGain.gain.value = 0; hum.connect(humGain).connect(out); hum.start();
  return {
    update(m: Motion) {
      const t = a.currentTime, v = Math.abs(m.speed) / KIND[now.kind].top, power = 0.35 + 0.65 * Math.max(v, m.throttle * 0.7), diesel = now.kind === 'electric' ? 0 : 1, inside = m.view === 'first' ? 1.15 : 1;
      beat.frequency.setTargetAtTime((now.kind === 'launch' ? 13 : 5.5) + 9 * v, t, 0.25);
      thud.gain.setTargetAtTime(0.2 * power * diesel * inside, t, 0.15); depth.gain.setTargetAtTime(0.2 * power * diesel * inside, t, 0.15);
      low.frequency.setTargetAtTime(150 + 170 * power, t, 0.2);
      hum.frequency.setTargetAtTime(95 + 190 * v, t, 0.2); humGain.gain.setTargetAtTime(diesel ? 0 : 0.02 + 0.03 * v, t, 0.2);
      wash.set(0.17 * v, 350 + 650 * v); spray.set(0.05 * v * v, 1300 + 900 * v);
      lap.set((1 - v) * 0.05 * (1 + Math.sin(m.time * 1.9) * Math.sin(m.time * 0.7)));
      nature(m);
    },
    horn() {
      const small = now.kind !== 'launch', t = a.currentTime;
      for (const f of small ? [311, 392] : [131, 165, 196]) {
        const o = a.createOscillator(), g = a.createGain(), q = a.createBiquadFilter(), len = small ? 0.5 : 1.3;
        o.type = 'sawtooth'; o.frequency.value = f; q.type = 'lowpass'; q.frequency.value = f * 5;
        o.connect(q).connect(g).connect(out);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.11, t + 0.07); g.gain.setValueAtTime(0.11, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.18);
        o.start(t); o.stop(t + len + 0.2);
      }
    },
    stop() { wash.stop(); spray.stop(); lap.stop(); beat.stop(); n.stop(); hum.stop(); },
  };
}

export const boat: TravelMode = {
  id: 'boat', name: 'Boat', icon: 'boat', nowhere: 'No open water near there, so you start at Marina Bay',
  body: { length: 11, width: 3.6, wheelbase: 7, maxSpeed: 13, maxReverse: 1.8, accel: 1.5, brake: 1.9, coast: 0.55, grip: 1.3, steer: 0.5, steerTime: 1.1, lean: -0.03 },
  eyes,
  home: { x: 2430, y: -8090, heading: 2.3 },
  course: (ctx) => new WaterCourse(ctx), model, routes, sound,
};
