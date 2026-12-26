import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseContainer } from '../data/container';
import { MODES } from '../travel/modes';
import { F, Network, NetworkCourse } from '../travel/network';
import { route as toRoute } from '../travel/tours';
import { Travel, type Host } from '../travel/Travel';
import { VIEWS, type Route, type TravelMode } from '../travel/types';
import { VEHICLES } from '../travel/vehicles';

const DATA = 'public/data/', json = (p: string) => JSON.parse(readFileSync(DATA + p, 'utf8')), nav = json('nav/index.json');
const read = (p: string) => { const b = gunzipSync(readFileSync(DATA + p)); return parseContainer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const flat = { ground: () => 0, deck: () => 0 };

beforeAll(() => {
  const paint = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => paint }), documentElement: { hasAttribute: () => false } });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
});
afterAll(() => vi.unstubAllGlobals());

/** Part of a preset trip as if it had been calculated, and a car at its start. */
async function set(from = 0, points = 60) {
  const all = toRoute(json('nav/tours.json').car[0], 13) as Route;
  const cut = <T>(a?: ArrayLike<T>) => (a ? Array.from(a).slice(from, from + points) : undefined);
  const route: Route = { ...all, points: Array.from(all.points).slice(from * 2, (from + points) * 2), limits: cut(all.limits) as number[], levels: cut(all.levels) as number[], side: cut(all.side) as number[], up: undefined, loop: false, trip: true, stops: undefined, names: undefined };
  const x = route.points[0], y = route.points[1], net = new Network((p) => p, json('index.json').tileSize, flat), cx = Math.floor(x / 1500), cy = Math.floor(y / 1500);
  net.load = () => Promise.resolve();
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (nav.tiles.includes(`${cx + i}_${cy + j}`)) net.add(`${cx + i}_${cy + j}`, cx + i, cy + j, read(`nav/${cx + i}_${cy + j}.bin`), nav.names);
  const mode: TravelMode = { ...MODES.find((m) => m.id === 'car')!, sound: undefined, course: () => new NetworkCourse(net, F.CAR, { oneWay: true }), model: () => ({ root: new THREE.Group(), update() {} }) };
  const host = { ...flat, index: json('index.json'), scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), target: new THREE.Vector3(), canvas: new EventTarget(), night: () => 0, blocked: () => Infinity, url: (p: string) => p } as unknown as Host;
  const travel = new Travel(host, () => {}), heading = Math.atan2(route.points[2] - x, route.points[3] - y);
  await travel.enter(mode, { x, y, heading });
  let last = { ...travel.pose }, leap = 0, spin = 0;
  const tick = (seconds: number, until = () => false) => {
    for (let t = 0; t < seconds && !until(); t += 1 / 30) {
      travel.update(1 / 30);
      const p = travel.pose;
      leap = Math.max(leap, Math.hypot(p.x - last.x, p.y - last.y) - Math.abs(p.speed) / 30);
      spin = Math.max(spin, Math.abs(Math.atan2(Math.sin(p.heading - last.heading), Math.cos(p.heading - last.heading))));
      last = { ...p };
    }
  };
  return { travel, route, host, tick, leap: () => leap, spin: () => spin };
}

describe('calculated trips', () => {
  it('drives from where it stands to the end without a jump', async () => {
    const { travel, route, tick, leap, spin } = await set();
    travel.follow(route);
    expect(travel.trip()).toMatchObject({ manual: false, off: false, arrived: false });
    tick(5);
    const early = travel.trip()!;
    expect(early.s).toBeGreaterThan(2);
    expect(early.s + early.left).toBeCloseTo(early.length, 3);
    tick(900, () => travel.trip()!.arrived);
    expect(travel.trip()).toMatchObject({ arrived: true, left: 0, speed: 0 });
    const n = route.points.length;
    expect(Math.hypot(travel.pose.x - route.points[n - 2], travel.pose.y - route.points[n - 1])).toBeLessThan(2);
    // Moving over adds a little to the way along the line
    expect(leap()).toBeLessThan(0.12);
    expect(spin()).toBeLessThan(0.12);
  }, 60000);

  it('gives the user the wheel and takes the trip up again', async () => {
    const { travel, route, tick, leap } = await set();
    travel.follow(route);
    tick(6);
    travel.pad('right', true); tick(0.3); travel.pad('right', false);
    expect(travel.trip()).toMatchObject({ manual: true });
    travel.pad('up', true); tick(1); travel.pad('up', false);
    tick(6, () => !travel.trip()!.manual);
    expect(travel.trip()).toMatchObject({ manual: false, off: false });
    const s = travel.trip()!.s;
    tick(5);
    expect(travel.trip()!.s).toBeGreaterThan(s + 5);
    expect(leap()).toBeLessThan(0.12);
  }, 60000);

  it('asks for a new route instead of jumping to one that is far away', async () => {
    const { travel, route, tick } = await set(), { x, y } = travel.pose;
    travel.follow({ ...route, points: Array.from(route.points).map((v, i) => (i % 2 ? v : v + 200)) });
    tick(1);
    expect(travel.trip()).toMatchObject({ manual: true, off: true });
    expect(Math.hypot(travel.pose.x - x, travel.pose.y - y)).toBeLessThan(0.5);
    // Only shown, never driven, when the user wants to do it all
    travel.auto = false;
    travel.follow(route); tick(8);
    expect(travel.trip()).toMatchObject({ manual: true, off: false });
  }, 60000);

  it('has a sound camera in every view, and keeps the free one where it is turned', async () => {
    const { travel, route, host, tick } = await set();
    travel.follow(route);
    for (const v of VIEWS) {
      travel.setView(v); tick(2);
      const { position: p } = host.camera, far = Math.hypot(p.x - travel.pose.x, p.z + travel.pose.y);
      expect([p.x, p.y, p.z, host.camera.fov].every(Number.isFinite), v).toBe(true);
      expect(far, v).toBeLessThan(v === 'first' ? 2 : 45);
      expect(p.y, v).toBeGreaterThan(v === 'high' ? 25 : 0.9);
    }
  }, 60000);

  it('swaps the model on the way, without leaving the old one behind', async () => {
    const { travel, route, tick } = await set();
    const made: string[] = [], gone: string[] = [], painted: string[] = [];
    travel.follow(route); tick(3);
    travel.mode!.model = (_, pick) => {
      const root = new THREE.Group(); root.name = pick!.id; made.push(pick!.id);
      root.userData = { dispose: () => gone.push(pick!.id), paint: (c: string) => painted.push(c) };
      return { root, update() {} };
    };
    const { x, y, speed } = travel.pose;
    travel.choose('suv'); travel.choose('suv', '#1b1d20'); travel.choose('taxi');
    expect([made, gone, painted]).toEqual([['suv', 'taxi'], ['suv'], ['#1b1d20']]);
    expect(travel.pose).toMatchObject({ x, y, speed });
    tick(2);
    expect(travel.trip()).toMatchObject({ manual: false });
  }, 60000);

  it('knows every car and bicycle', async () => {
    const { travel, tick } = await set();
    const colours = VEHICLES.map((v) => v.colours.length);
    expect(Math.min(...colours)).toBeGreaterThan(1);
    expect(new Set(VEHICLES.map((v) => v.id)).size).toBe(11);
    for (const v of VEHICLES.filter((q) => q.mode === 'car')) { travel.choose(v.id); tick(0.2); expect(travel.mode!.body).toBe(v.body); expect(travel.chosen('car')!.vehicle.id).toBe(v.id); }
    for (const v of VEHICLES) expect(v.body.wheelbase, v.id).toBeLessThan(v.body.length);
  }, 60000);
});
