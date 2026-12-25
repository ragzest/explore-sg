import { describe, expect, it } from 'vitest';
import { ripples } from '../engine/water';

describe('waves', () => {
  it('repeat without a seam and are level on average', () => {
    const n = 64, w = ripples(n), at = (x: number, y: number, c: number) => w[(y * n + x) * 4 + c];
    let seam = 0, inside = 0, sum = 0;
    for (let y = 0; y < n; y++) for (const c of [0, 1]) {
      seam += Math.abs(at(0, y, c) - at(n - 1, y, c)); inside += Math.abs(at(n / 2, y, c) - at(n / 2 - 1, y, c));
      for (let x = 0; x < n; x++) sum += at(x, y, c);
    }
    expect(seam).toBeLessThan(inside * 1.5);
    expect(sum / (n * n * 2)).toBeCloseTo(128, 0);
  });
});
