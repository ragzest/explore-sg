import { expect, it } from 'vitest';
import { inward } from '../city/fields';

it('keeps a strip along a track equally wide in the bends', () => {
  const ring = Array.from({ length: 24 }, (_, k) => [Math.cos((k / 24) * 2 * Math.PI) * 40, Math.sin((k / 24) * 2 * Math.PI) * 40] as const);
  inward(ring).forEach(([x, y], i) => {
    expect(x * ring[i][0] + y * ring[i][1]).toBeLessThan(0); // towards the middle
    expect(Math.hypot(x, y)).toBeCloseTo(1 / Math.cos(Math.PI / 24), 3);
  });
});
