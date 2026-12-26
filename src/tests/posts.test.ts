import { expect, test } from 'vitest';
import { headsOf, pole, posts, solidsOf } from '../city/carparks/posts';

const row = (x: number, y: number, n: number, heading = 0) => ({ x, y, heading, n });

test('lamp posts stand on the line between two lots, never where a car parks', () => {
  for (const n of [4, 7, 12, 40]) for (const p of posts([row(100, 50, n)])) {
    const lots = (p.x - 100) / 2.4;
    expect(lots).toBeCloseTo(Math.round(lots)); expect(lots).toBeGreaterThan(0.9); expect(lots).toBeLessThan(n - 0.9);
    expect(p.y - 50).toBeCloseTo(0.2);
  }
});

test('they keep apart, also across rows, and short rows get none', () => {
  const list = posts([row(0, 0, 30), row(0, 12, 30, Math.PI / 2), row(0, 5, 30), row(200, 0, 3)]);
  expect(list.length).toBeGreaterThan(2);
  list.forEach((a, i) => list.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(20)));
  expect(list.some((p) => p.x > 150)).toBe(false);
});

test('the lamp hangs over the lots, and the post blocks vehicles', () => {
  const p = { x: 10, y: 20, heading: 0 }, [x, up, south, high] = headsOf([p], () => 4), at = pole(p);
  expect([x, up]).toEqual([10, 4]); expect(-south).toBeGreaterThan(20.5); expect(high).toBeGreaterThan(5);
  let north = -Infinity; for (let i = 0; i < at.length; i += 3) north = Math.max(north, -at[i + 2]);
  expect(north).toBeGreaterThan(20.9); // the arm points the way the row faces
  expect(solidsOf([p])[0]).toMatchObject({ x: 10, y: 20, z0: 0 });
});
