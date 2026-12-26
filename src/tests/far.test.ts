import { describe, expect, it } from 'vitest';
import { largestFirst, upTo } from '../engine/geometry';

describe('buildings from far away', () => {
  // Three flat triangles, 10, 100 and 30 m wide, and one 10 m wide and 60 m high
  const tri = (w: number, h = 0) => [0, h, 0, w, 0, 0, 0, 0, 0], position = new Float32Array([tri(10), tri(100), tri(30), tri(10, 60)].flat());
  const all = largestFirst({ position, index: Uint32Array.from({ length: 12 }, (_, i) => i), start: Uint32Array.of(0, 3, 6, 9, 12) });
  it('come largest first, and nothing is lost', () => {
    expect([...all.sizes]).toEqual([100, 60, 30, 10]);
    expect([...all.index]).toEqual([3, 4, 5, 9, 10, 11, 6, 7, 8, 0, 1, 2]);
  });
  it('are drawn down to a size', () => expect([500, 100, 40, 0].map((m) => upTo(all, m))).toEqual([0, 3, 6, 12]));
});
