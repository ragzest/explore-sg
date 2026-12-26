import { afterEach, describe, expect, it } from 'vitest';
import { hulls } from '../city/airport/aircraft';
import { Ahead } from '../travel/ahead';
import { step, type Craft } from '../travel/drive';
import { MODES } from '../travel/modes';
import { F, Network, NetworkCourse, type Edge } from '../travel/network';
import { Path } from '../travel/path';
import { depth, Solids, solids, type Mover, type Solid } from '../travel/solids';

const car = MODES.find((m) => m.id === 'car')!.body, bike = MODES.find((m) => m.id === 'bicycle')!.body;
/** One straight road to the north, 600 m long. */
function road(half: number, lift = 0) {
  const p = new Float32Array(122), d = new Float32Array(61);
  for (let i = 0; i <= 60; i++) { p[i * 2 + 1] = i * 10; d[i] = i * 10; }
  const e: Edge = { id: 'a', a: 1, b: 2, p, d, w: new Float32Array(61).fill(half), up: new Float32Array(61), cls: 3, half, limit: 50, flags: F.CAR | F.BIKE | F.FWD | F.BACK | (lift ? F.BRIDGE : 0), level: lift ? 1 : 0, name: 'Test Road' };
  const net = new Network((q) => q, 1500, { ground: () => 0, deck: () => lift });
  net.load = () => Promise.resolve(); net.edges.set(e.id, e); net.at.set(1, [e]); net.at.set(2, [e]);
  return net;
}
const box = (x: number, y: number, w = 1.9, l = 4.5, z0 = 0, z1 = 1.4): Solid => ({ x, y, heading: 0, w, l, z0, z1 });
async function drive(half: number, things: Solid[], body = car, steer = 0, lift = 0, seconds = 30) {
  undo.push(solids.add(things));
  const course = new NetworkCourse(road(half, lift), body === car ? F.CAR : F.BIKE, { oneWay: false }), at = (await course.place(0, 60, 0))!, c: Craft = { ...at, speed: 0, steer: 0, side: 0 };
  let deep = 0;
  for (let t = 0; t < seconds; t += 0.02) { step(c, { throttle: 1, brake: 0, steer }, body, course, 0.02); deep = Math.max(deep, depth(things, c, body)); }
  return { c, deep };
}
const undo: (() => void)[] = [];
afterEach(() => { for (const f of undo.splice(0)) f(); });

describe('solid things on the road', () => {
  it('knows a roof high over a bridge, and forgets other things up there', () => {
    const s = new Solids(), roof = { x: 0, y: 0, heading: 0, w: 3, l: 2.5, z0: 8.5, z1: 8.8 }, off = s.add([{ ...roof, roof: true }, roof]);
    expect([...s.near(0, 0, 2)].map((o) => (o as Solid).roof)).toEqual([true]);
    off(); expect(s.near(0, 0, 2).size).toBe(0);
  });

  it('lets a car steer round a parked one by itself', async () => {
    const { c, deep } = await drive(5, [box(-2.6, 150), box(-2.6, 156)]);
    expect(deep).toBeLessThan(0.15);
    expect(c.y).toBeGreaterThan(250);
  });
  it('stops before something that fills the road, even with the wheel held over', async () => {
    for (const steer of [0, 0.4, -0.4]) {
      const { c, deep } = await drive(4, [box(0, 150, 12, 3)], car, steer);
      expect(c.y).toBeLessThan(148);
      expect(deep).toBeLessThan(0.15);
    }
  });
  it('passes under what is overhead, and over what stands below a flyover', async () => {
    expect((await drive(4, [box(0, 150, 12, 3, 4.9, 6)])).c.y).toBeGreaterThan(200);
    expect((await drive(4, [box(0, 150, 12, 3)], car, 0, 7)).c.y).toBeGreaterThan(200);
  });
  it('stops a bicycle at an aircraft, but not under its wing', async () => {
    const plane = hulls('wide', 0, 170, Math.PI / 2);
    expect((await drive(4, plane, bike)).c.y).toBeLessThan(170);
    undo.pop()!();
    expect((await drive(3, hulls('wide', -20, 170, 0), bike)).c.y).toBeGreaterThan(220);
  });
  it('leads a bicycle round a pier that stands on a narrow path', async () => {
    const net = road(0.9), e = net.edges.get('a')!, pier = box(0.2, 150, 1.6, 1.6, 0, 5);
    e.cls = 7;
    undo.push(solids.add([pier]));
    const course = new NetworkCourse(net, F.BIKE, { oneWay: false }), c: Craft = { ...(await course.place(0, 60, 0))!, speed: 0, steer: 0, side: 0 };
    let deep = 0, jump = 0;
    for (let t = 0; t < 40; t += 0.02) { const x = c.x; step(c, { throttle: 1, brake: 0, steer: 0 }, bike, course, 0.02); deep = Math.max(deep, depth([pier], c, bike)); jump = Math.max(jump, Math.abs(c.x - x)); }
    expect(c.y).toBeGreaterThan(200);
    expect(deep).toBeLessThan(0.1); expect(jump).toBeLessThan(0.2);
    expect(Math.abs(c.x)).toBeLessThan(0.6);
  });
  it('does not hold anyone who is already inside something', async () => {
    expect((await drive(4, [box(-1.9, 60, 6, 6)])).c.y).toBeGreaterThan(100);
  });
  it('follows a slower vehicle at a distance, and stops when it stops', async () => {
    const lead: Mover = { ...box(-2, 90), id: 1, kind: 'car', speed: 6 }, src = (_x: number, _y: number, _r: number, see: (m: Mover) => void) => see(lead);
    solids.moving.add(src); undo.push(() => { solids.moving.delete(src); solids.movers.length = 0; });
    const course = new NetworkCourse(road(4), F.CAR, { oneWay: true }), c: Craft = { ...(await course.place(0, 60, 0))!, speed: 0, steer: 0, side: 0 };
    let near = Infinity, pace = 0;
    for (let t = 0; t < 40; t += 0.02) {
      if (t > 30) lead.speed = 0;
      lead.y += lead.speed * 0.02; solids.refresh(c.x, c.y);
      step(c, { throttle: 1, brake: 0, steer: 0 }, car, course, 0.02);
      near = Math.min(near, lead.y - c.y - 4.5); if (t < 30) pace = c.speed;
      if (t > 32) break;
    }
    expect(near).toBeGreaterThan(0.3); expect(pace).toBeGreaterThan(5); expect(pace).toBeLessThan(7);
  });
  it('waits at the line for a red light, and goes on when it is green', async () => {
    const net = road(4); net.stops = () => [{ at: 200, way: 1, group: 0, phase: 1 }]; // red for the first 32 s
    const course = new NetworkCourse(net, F.CAR, { oneWay: true }), c: Craft = { ...(await course.place(0, 60, 0))!, speed: 0, steer: 0, side: 0 };
    let said = '';
    for (let t = 0; t < 45; t += 0.02) {
      net.clock = t;
      said = step(c, { throttle: 1, brake: 0, steer: 0 }, car, course, 0.02).warning ?? said;
      if (t < 31.9) expect(c.y + car.length / 2).toBeLessThan(200.1); if (t > 28 && t < 31) expect(c.y).toBeGreaterThan(192);
    }
    expect(said).toBe('Red light'); expect(c.y).toBeGreaterThan(230);
  });
  it('says where one may turn round at the end of a road, and creeps against the traffic', async () => {
    const net = road(4), e = net.edges.get('a')!, course = new NetworkCourse(net, F.CAR, { oneWay: true }), c: Craft = { ...(await course.place(0, 590, 0))!, speed: 0, steer: 0, side: 0 };
    let last = step(c, { throttle: 1, brake: 0, steer: 0 }, car, course, 0.02);
    for (let t = 0; t < 10; t += 0.02) last = step(c, { throttle: 1, brake: 0, steer: 0 }, car, course, 0.02);
    expect(last.end).toBe(true); expect(c.speed).toBeLessThan(0.6);
    e.flags = F.CAR | F.FWD;
    Object.assign(c, course.turn(c), { speed: 0 });
    for (let t = 0; t < 10; t += 0.02) last = step(c, { throttle: 1, brake: 0, steer: 0 }, car, course, 0.02);
    expect(last.warning).toBe('Wrong way'); expect(c.speed).toBeLessThan(4.2);
  });
  it('lists the vehicle of the user, but does not hold it against itself', () => {
    const src = (_x: number, _y: number, _r: number, see: (m: Mover) => void) => see({ ...box(0, 0), id: 'me', kind: 'car', speed: 0 });
    solids.moving.add(src); undo.push(() => { solids.moving.delete(src); solids.movers.length = 0; });
    solids.refresh(0, 0);
    expect(solids.movers).toHaveLength(1); expect(solids.near(0, 0, 5).size).toBe(0);
  });
  it('forgets things that are taken away', () => {
    const before = solids.size, off = solids.add([box(0, 0)]);
    expect(solids.near(0, 0, 5).size).toBe(1);
    off(); off();
    expect(solids.size).toBe(before); expect(solids.near(0, 0, 5).size).toBe(0);
  });
});

describe('solid things on a guided trip', () => {
  const trip = (body: typeof car, things: Solid[], mover?: Mover, seconds = 40, then?: (t: number) => void, off?: Ahead['off']) => {
    undo.push(solids.add(things));
    const src = (_x: number, _y: number, _r: number, see: (m: Mover) => void) => { if (mover) see(mover); };
    solids.moving.add(src); undo.push(() => { solids.moving.delete(src); solids.movers.length = 0; });
    const path = new Path({ id: 'a', name: 'a', points: [0, 0, 0, 300], speed: 10 } as never, body), ahead = new Ahead(), all = mover ? [...things, mover] : things;
    ahead.off = off;
    let s = 5, v = 0, deep = 0;
    for (let t = 0; t < seconds; t += 0.02) {
      then?.(t); if (mover) { mover.y += mover.speed * 0.02; solids.refresh(0, s); }
      v += Math.max(-body.brake * 0.02, Math.min(body.accel * 0.014, Math.min(10, ahead.look(path, s, v, body, 0, 0.02)) - v)); v = Math.max(0, v); s += v * 0.02;
      deep = Math.max(deep, depth(all, ahead.pose(path, s, ahead.aside, body), body));
    }
    return { s, v, deep, aside: ahead.aside };
  };
  it('goes round a parked car and comes back to its line', () => {
    for (const body of [car, bike]) {
      const r = trip(body, [box(-1.2, 100)]);
      expect(r.deep).toBeLessThan(0.05); expect(r.s).toBeGreaterThan(200); expect(Math.abs(r.aside)).toBeLessThan(0.1);
    }
  });
  it('waits behind a queue and goes on with it', () => {
    const queue: Mover = { ...box(0, 80), id: 1, kind: 'car', speed: 0 };
    let held = 0;
    const r = trip(car, [], queue, 30, (t) => { if (t > 11) queue.speed = 8; else held = t; });
    expect(held).toBeGreaterThan(10); expect(r.deep).toBe(0); expect(r.s).toBeGreaterThan(150);
  });
  it('looks further aside for a way past the next thing as soon as the car stands', () => {
    const until = (edge: number, y: number) => ({ ...box(edge - 3, y), w: 6 }), r = trip(car, [until(0.9, 60), until(1.4, 70)], undefined, 26);
    expect(r.deep).toBeLessThan(0.05); expect(r.s).toBeGreaterThan(130);
  });
  it('sets off round somebody who stands right in front of the bicycle', () => {
    const r = trip(bike, [], { ...box(0.1, 7.2), w: 0.5, l: 0.4, z1: 1.8, id: 1, kind: 'person', speed: 0 }, 12);
    expect(r.deep).toBeLessThan(0.02); expect(r.s).toBeGreaterThan(40);
  });
  it('squeezes past a post on a narrow path by bicycle, and not through a wall beside it', () => {
    const post = { ...box(0.3, 60), w: 0.1, l: 0.2, z1: 2.5 }, beside = (room: number) => (p: { x: number }) => Math.max(0, Math.abs(p.x) - room);
    const r = trip(bike, [post], undefined, 40, undefined, beside(0));
    expect(r.deep).toBeLessThan(0.02); expect(r.s).toBeGreaterThan(150); expect(Math.abs(r.aside)).toBeLessThan(0.1);
    undo.pop()!(); undo.pop()!();
    const wide = trip(bike, [{ ...box(0, 60), w: 1.2, l: 0.2 }], undefined, 30, undefined, beside(0));
    expect(wide.s).toBeLessThan(60); expect(Math.abs(wide.aside)).toBeLessThan(0.5);
  });
  it('passes people who walk ahead by bicycle, and a car waits for them', () => {
    const walk = (): Mover => ({ ...box(0.1, 40), w: 0.5, l: 0.4, z1: 1.8, id: 1, kind: 'person', speed: 1.2 });
    const r = trip(bike, [], walk(), 40);
    expect(r.deep).toBe(0); expect(r.s).toBeGreaterThan(160); expect(Math.abs(r.aside)).toBeLessThan(0.1);
    undo.pop()!();
    const c = trip(car, [], walk(), 40);
    expect(c.deep).toBe(0); expect(c.s).toBeLessThan(100);
  });
  it('steps aside only as far as the road goes', () => {
    const walk = (): Mover => ({ ...box(0.1, 40), w: 0.5, l: 0.4, z1: 1.8, id: 1, kind: 'person', speed: 1.2 });
    // Stairs on the left: only the right is open. Then a path too narrow on both sides
    const r = trip(bike, [], walk(), 40, undefined, (p) => Math.max(0, -p.x - 0.1));
    expect(r.s).toBeGreaterThan(160); expect(r.deep).toBe(0);
    undo.pop()!();
    const n = trip(bike, [], walk(), 40, undefined, (p) => Math.max(0, Math.abs(p.x) - 0.3));
    expect(n.s).toBeLessThan(100); expect(Math.abs(n.aside)).toBeLessThan(0.45);
  });
  it('stays behind people on a bicycle where there is no room beside them', () => {
    const r = trip(bike, [{ ...box(-1.4, 150), l: 300, w: 1 }, { ...box(1.4, 150), l: 300, w: 1 }], { ...box(0, 40), w: 0.5, l: 0.4, z1: 1.8, id: 1, kind: 'person', speed: 1.2 }, 40);
    expect(r.deep).toBeLessThan(0.05); expect(r.s).toBeLessThan(100);
  });
  it('edges past a car in the next lane that sticks out a little', () => {
    expect(trip(car, [], { ...box(1.7, 80), id: 1, kind: 'car', speed: 0 }, 20)).toMatchObject({ deep: 0 });
    undo.pop()!();
    expect(trip(car, [], { ...box(1.7, 80), id: 1, kind: 'car', speed: 0 }, 20).s).toBeGreaterThan(120);
  });
  it('stays beside what it goes round until there is room to come back', () => {
    // The parked car drives off while it is being passed
    const other: Mover = { ...box(-1.2, 60), id: 1, kind: 'car', speed: 0, settles: true };
    const r = trip(car, [], other, 90, (t) => { if (t > 42 && other.speed < 2) other.speed += 0.02; });
    expect(r.deep).toBeLessThan(0.1); expect(r.s).toBeGreaterThan(100);
  });
  it('obeys the traffic about who goes first, and tells it where it goes', () => {
    const path = new Path({ id: 'a', name: 'a', points: [0, 0, 0, 300], speed: 10 } as never, car), ahead = new Ahead();
    solids.movers.length = 0;
    expect(ahead.look(path, 20, 8, car, 0, 0.02, 30, 4)).toBe(Infinity);
    const { plan } = ahead;
    expect(plan.held).toBe(30); expect(plan.way[1]).toBeCloseTo(20 + car.length / 2, 1); expect(plan.way[3]).toBeCloseTo(1); expect(plan.way[4]).toBe(4);
    plan.gap = 0.1; plan.lead = 0;
    expect(ahead.look(path, 20, 8, car, 0, 0.02)).toBe(0);
    // Somebody faster who comes in just ahead: ease off, no emergency stop
    plan.gap = 0.1; plan.lead = 9;
    expect(ahead.look(path, 20, 8, car, 0, 0.02)).toBeCloseTo(7.95);
  });
  it('is never stuck for good', () => {
    expect(trip(car, [box(0, 80, 30, 3)], undefined, 120).s).toBeGreaterThan(200);
  });
});

it('a search that reaches kilometres away stays small', () => {
  const t = performance.now();
  for (let i = 0; i < 50; i++) solids.near(0, 0, 30000);
  expect(performance.now() - t).toBeLessThan(500);
});
