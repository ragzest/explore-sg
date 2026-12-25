import { expect, it } from 'vitest';
import { crowns } from '../city/cover/crowns';

it('paints a forest that repeats without a seam', () => {
  const n = 64, a = crowns(n, 4), step = (i: number, j: number) => Math.abs(a[i * 4 + 2] - a[j * 4 + 2]);
  let inside = 0, seam = 0;
  for (let y = 0; y < n; y++) { seam = Math.max(seam, step(y * n, y * n + n - 1)); for (let x = 1; x < n; x++) inside = Math.max(inside, step(y * n + x, y * n + x - 1)); }
  expect(seam).toBeLessThanOrEqual(inside);
  expect(Math.max(...a.filter((_, i) => i % 4 === 2))).toBeGreaterThan(180); // there are gaps
});
