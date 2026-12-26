import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { airframe, HELICOPTERS, helicopterModel, helicopterShape } from '../travel/flight/helicopter';
import { CEILING, fly, parked, type Craft3, type Floor, type Stick } from '../travel/flight/physics';
import { Pilot } from '../travel/flight/pilot';
import { Roofs } from '../travel/flight/roofs';
import { cut, type Patch } from '../travel/flight/shell';
import { SIGHTS, TOURS } from '../travel/flight/sights';
import { Input } from '../travel/input';
import type { Air, Context, Pose } from '../travel/types';

const still: Stick = { ahead: 0, side: 0, turn: 0, lift: 0 }, flat: Floor = () => 5, f = airframe('tourer').air;
const run = (c: Craft3, s: Partial<Stick>, seconds: number, floor = flat, see?: (c: Craft3) => void) => { for (let t = 0; t < seconds; t += 0.02) { fly(c, { ...still, ...s }, f, floor, 0.02); see?.(c); } return c; };
const speed = (c: Craft3) => Math.hypot(c.vx, c.vy);

// Pictures are drawn on a canvas, which a test does not have
const nothing: unknown = new Proxy(() => {}, { get: (_, k) => (k === 'data' ? { set() {} } : k === Symbol.toPrimitive ? () => 0 : nothing), apply: () => nothing, set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => nothing }) } });

describe('flight of a helicopter', () => {
  it('hovers where it is let go', () => {
    const c = run(parked(0, 0, 150, 0.7), {}, 30);
    expect(Math.hypot(c.x, c.y)).toBeLessThan(4); expect(Math.abs(c.z - 150)).toBeLessThan(0.5); expect(Math.abs(c.pitch)).toBeLessThan(0.03);
  });
  it('climbs to a far height without a long wait, and stops there', () => {
    const c = parked(0, 0, 185, 0); c.hold = 1205;
    let t = 0; for (; c.z < 1195 && t < 200; t += 0.02) fly(c, still, f, flat, 0.02);
    expect(t).toBeLessThan(80); run(c, {}, 20); expect(Math.abs(c.z - 1205)).toBeLessThan(3);
  });
  it('tilts to set off, reaches its speed smoothly, and tilts back to stop', () => {
    const c = parked(0, 0, 200, 0);
    let low = 0, most = 0, was = 0; run(c, { ahead: 1 }, 40, flat, (q) => { low = Math.min(low, q.pitch); most = Math.max(most, Math.abs(speed(q) - was) / 0.02); was = speed(q); });
    expect(low).toBeLessThan(-0.3); expect(most).toBeLessThan(8); expect(speed(c)).toBeGreaterThan(f.speed * 0.95); expect(speed(c)).toBeLessThan(f.speed * 1.03);
    expect(c.y).toBeGreaterThan(1500); expect(Math.abs(c.x)).toBeLessThan(20); expect(Math.abs(c.z - 200)).toBeLessThan(3);
    let high = 0; run(c, {}, 25, flat, (q) => { high = Math.max(high, q.pitch); });
    expect(high).toBeGreaterThan(0.2); expect(speed(c)).toBeLessThan(0.5);
  });
  it('banks into a turn, and slides sideways without turning', () => {
    const c = run(parked(0, 0, 200, 0), { ahead: 0.6 }, 15);
    run(c, { ahead: 0.6, turn: 1 }, 4); expect(c.roll).toBeGreaterThan(0.25); expect(c.heading).toBeGreaterThan(0.3);
    const d = run(parked(0, 0, 200, 0), { side: 1 }, 10); expect(d.roll).toBeGreaterThan(0.02); expect(d.x).toBeGreaterThan(80); expect(Math.abs(d.heading)).toBeLessThan(0.01);
  });
  it('climbs and descends smoothly, and no higher than the map is good for', () => {
    const c = run(parked(0, 0, 100, 0), { lift: 1 }, 10); expect(c.z).toBeGreaterThan(170); run(c, {}, 6); const z = c.z; run(c, {}, 10); expect(Math.abs(c.z - z)).toBeLessThan(1);
    run(c, { lift: 1 }, 200); expect(c.z).toBeLessThanOrEqual(CEILING + 1); expect(c.z).toBeGreaterThan(CEILING - 60);
  });
  it('lands softly, lets the rotor run down, and takes off again', () => {
    const c = parked(0, 0, 60, 0); let bump = 0; run(c, { lift: -1 }, 60, flat, (q) => { if (!q.landed && q.z < 5.5) bump = Math.max(bump, -q.vz); });
    expect(c.landed).toBe(true); expect(c.z).toBe(5); expect(bump).toBeLessThan(1.5);
    run(c, {}, 45); expect(c.rotor).toBeLessThan(0.05); run(c, { lift: 1 }, 25); expect(c.landed).toBe(false); expect(c.z).toBeGreaterThan(20);
  });
  it('never flies into a building, at any speed and height, and comes back down behind it', () => {
    const block: Floor = (x, y) => (Math.abs(x) < 40 && Math.abs(y - 1500) < 25 ? 180 : 5);
    for (const z of [15, 40, 90, 170]) for (const ahead of [0.3, 0.7, 1]) {
      const c = parked(0, 0, z, 0); let inside = 0, tilt = 0; run(c, { ahead }, 95, block, (q) => { inside = Math.max(inside, block(q.x, q.y) - q.z); tilt = Math.max(tilt, Math.abs(q.pitch), Math.abs(q.roll)); });
      expect(inside, `${z} m at ${ahead}`).toBeLessThanOrEqual(0.05); expect(c.y, `${z} m at ${ahead}`).toBeGreaterThan(1600); expect(tilt).toBeLessThan(0.9); run(c, { ahead: 0.3 }, 30, block); expect(Math.abs(c.z - z)).toBeLessThan(12);
    }
  });
});

describe('roofs under a flight', () => {
  it('knows the top of a building and the street beside it', () => {
    const r = new Roofs(1500), g = new THREE.BoxGeometry(60, 100, 40);
    r.add(g, new THREE.Matrix4().makeTranslation(3500, 50, 3800)); r.work();
    expect(r.top(3500, -3800, 4)).toBeCloseTo(100); expect(r.top(3525, -3785, 2)).toBeCloseTo(100); expect(r.top(3560, -3800, 4)).toBe(0); expect(r.top(3500, -3840, 4)).toBe(0);
  });
});

describe('guided flights', () => {
  const fake = () => Object.assign(Object.create(Input.prototype), { throttle: 0, brake: 0, steer: 0, lift: 0, side: 0, yaw: 0, pitch: 0, zoom: 1, sticks: { left: [0, 0], right: [0, 0] } }) as Input;
  const ctx = { ground: () => 5, roof: () => 0 } as unknown as Context;
  it('flies every tour from end to end by itself, keeping to its line and height', () => {
    for (const route of TOURS) {
      const p = new Pilot(ctx, () => airframe('tourer')), at = { ...(Pilot.start(route, 1e6, 0) as Pose), speed: 0 }, i = fake();
      p.begin(at, 150); p.follow(route); const names = new Set<string>(); let top = 0, t = 0;
      for (; t < 1500; t += 0.05) { p.step(at, i, false, 0.05); if (p.guided?.next) names.add(p.guided.next.name); top = Math.max(top, at.speed); if (p.guided && (route.loop ? t > 60 && p.guided.s < 60 : p.guided.s > p.guided.length - 30 && at.speed < 1)) break; }
      expect(t, route.id).toBeLessThan(1500); expect(top, route.id).toBeGreaterThan(route.speed * 0.8); expect(top, route.id).toBeLessThan(route.speed * 1.15);
      expect([...names], route.id).toEqual(route.stops!.map((s) => s.name));
    }
  }, 60000);
  it('hands over at once when somebody takes the stick', () => {
    const p = new Pilot(ctx, () => airframe('tourer')), at = { x: 0, y: 0, heading: 0, speed: 0 }, i = fake(); let said = ''; p.say = (t) => { said = t; };
    p.begin(at); p.follow(p.to(3000, 3000, 'There')); for (let k = 0; k < 200; k++) p.step(at, i, false, 0.05); expect(p.guided).toBeTruthy(); expect(at.speed).toBeGreaterThan(5);
    i.throttle = 1; p.step(at, i, false, 0.05); expect(p.guided).toBeNull(); expect(said).toBe('You have the controls');
  });
  it('ends a flight to a place with the place in front', () => {
    const p = new Pilot(ctx, () => airframe('twin')), at = { x: 0, y: 0, heading: 2, speed: 0 }, i = fake(); p.begin(at); p.follow(p.to(-2500, 1800, 'There')); for (let k = 0; k < 3000; k++) p.step(at, i, false, 0.05);
    const d = Math.hypot(-2500 - at.x, 1800 - at.y), off = Math.atan2(-2500 - at.x, 1800 - at.y) - at.heading; expect(d).toBeGreaterThan(200); expect(d).toBeLessThan(420); expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))).toBeLessThan(0.25); expect(at.speed).toBeLessThan(1);
  });
  it('starts and stops within the map, and names each sight once', () => {
    for (const t of TOURS) { expect(t.air!.length * 2).toBe(t.points.length); for (let i = 0; i < t.points.length; i += 2) { expect(Math.abs(t.points[i])).toBeLessThan(26000); expect(Math.abs(t.points[i + 1])).toBeLessThan(16500); } }
    expect(new Set(SIGHTS.map((s) => s.id)).size).toBe(SIGHTS.length); for (const s of SIGHTS) expect(s.note.length, s.id).toBeLessThan(130);
  });
});

describe('models of helicopters', () => {
  it('cuts a window out of a wall without a gap or an overlap', () => {
    const area = (p: number[][]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2, wall = [[0, 0], [4, 0], [4, 3], [0, 3]], hole: Patch = [[1, 1], [5, 1], [3, 2.5]];
    const { inside, outside } = cut(wall, hole); expect(area(inside) + outside.reduce((s, p) => s + area(p), 0)).toBeCloseTo(12); expect(area(inside)).toBeCloseTo(2.625);
  });
  for (const id of HELICOPTERS) it(`${id} stands on its skids, has its size, and stays within the budget`, () => {
    const o = helicopterShape(id, '#a3161a'), box = new THREE.Box3().setFromObject(o.children[0]); let calls = 0, tri = 0;
    o.traverse((q) => { if (q instanceof THREE.Mesh) { calls++; tri += (q.geometry.index?.count ?? q.geometry.getAttribute('position').count) / 3; } });
    expect(Math.abs(box.min.y)).toBeLessThan(0.05); expect(calls).toBeLessThan(40); expect(tri).toBeLessThan(80000);
    const { eye } = airframe(id).view; expect(eye[0]).toBeGreaterThan(0.3); expect(eye[1]).toBeLessThan(box.max.y);
  });
  it('shows blades at rest and a shimmer at speed', () => {
    const m = helicopterModel('tourer', '#a3161a'), air: Air = { above: 9, altitude: 9, hold: 9, climb: 0, heading: 0, rotor: 0, pull: 1, landed: true }, motion = { speed: 0, steer: 0, throttle: 0, braking: false, distance: 0, night: 0, time: 1, view: 'third' as const, waiting: false, air };
    const seen = () => { let n = 0; m.root.traverseVisible((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).transparent && (o.material as THREE.MeshBasicMaterial).map && o.geometry instanceof THREE.CircleGeometry) n++; }); return n; };
    m.cockpit!.visible = false; m.update(motion, 0.02); expect(seen()).toBe(0); air.rotor = 1; m.update(motion, 0.02); expect(seen()).toBe(2);
  });
});
