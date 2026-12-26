import { expect, test } from 'vitest';
import { pass, sunLeft, type Storm } from '../engine/weather';

const run = (s: Storm, want: number, seconds: number, see: (s: Storm) => void = () => {}) => { for (let t = 0; t < seconds; t += 0.1) see((s = pass(s, want, 0.1))); return s; };

test('clouds come before rain, and rain before wet ground', () => {
  const soaked = run({ cloud: 0, rain: 0, wet: 0 }, 1, 60, (s) => {
    if (s.rain > 0) expect(s.cloud).toBeGreaterThan(0.97);
    if (s.wet > 0) expect(s.rain).toBeGreaterThan(0.05);
  });
  expect(soaked).toEqual({ cloud: 1, rain: 1, wet: 1 });
});

test('the sun stays away until the ground is dry, because the shadow map shows what is open to the rain', () => {
  const dry = run({ cloud: 1, rain: 1, wet: 1 }, 0, 90, (s) => { if (s.wet > 0.02) expect(sunLeft(s.cloud)).toBe(0); });
  expect(dry.cloud).toBe(0); expect(dry.rain).toBe(0); expect(dry.wet).toBe(0);
});

test('light rain leaves the ground less wet than a storm', () => {
  expect(run({ cloud: 0, rain: 0, wet: 0 }, 0.2, 90).wet).toBeCloseTo(0.75);
});
