import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Engine } from '../engine/Engine';

// The engine needs a graphics card, so only its judge of speed runs here
type Judge = { ratio: number; reach: number; adapt(dt: number): void };
const judge = () => Object.assign(Object.create(Engine.prototype), {
  born: 0, halted: false, slow: 0.012, since: 0, calm: 0, crawling: 0, lag: 0, behind: 0, tried: null, pixels: true, ratio: 1.5, reach: 1,
  lite: false, travel: { active: true }, renderer: { setPixelRatio() {} }, resize() {},
}) as Judge;
const run = (e: Judge, seconds: number, dt: number) => { for (let t = 0; t < seconds; t += dt) e.adapt(dt); };

beforeEach(() => { vi.stubGlobal('document', { hidden: false }); vi.stubGlobal('devicePixelRatio', 2); });
afterEach(() => { vi.unstubAllGlobals(); });

it('keeps the picture sharp when landing in a new place is slow for a moment', () => {
  const e = judge();
  for (let i = 0; i < 12; i++) { run(e, 1, 0.045); run(e, 4, 0.012); }
  expect([e.ratio, e.reach]).toEqual([1.5, 1]);
});

it('takes fewer pixels on a device that stays slow', () => {
  const e = judge();
  // A frame costs what its pixels cost
  for (let i = 0; i < 200; i++) e.adapt(0.03 * (e.ratio / 1.5) ** 2);
  expect([e.ratio, e.reach]).toEqual([1.5 * 0.8, 1]);
});

it('draws the lightest picture on a very slow device', () => {
  const e = judge();
  run(e, 10, 0.5);
  expect([e.ratio, e.reach]).toEqual([1, 0.5]);
});
