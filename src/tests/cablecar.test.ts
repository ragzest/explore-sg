import { describe, expect, it } from 'vitest';
import { loop, type P3 } from '../city/cablecar/path';

const line: P3[] = [[0, 0, 90], [300, 0, 80], [300, -500, 50]];
describe('cable car loop', () => {
  const path = loop(line, 3), out: P3 = [0, 0, 0];
  it('is a little longer than out and back, and joins up', () => {
    expect(path.length).toBeGreaterThan(1600);
    expect(path.length).toBeLessThan(1660);
    const a = [...path.at(0, out)], b = [...path.at(path.length, out)];
    b.forEach((v, i) => expect(v).toBeCloseTo(a[i], 3));
  });
  it('never jumps, and keeps to its side of the line', () => {
    let last = [...path.at(0, out)];
    for (let d = 1; d < path.length; d++) { const p = [...path.at(d, out)]; expect(Math.hypot(...p.map((v, i) => v - last[i]))).toBeLessThan(1.01); last = p; }
    expect(Math.abs(path.at(150, out)[1])).toBeCloseTo(3, 1);
  });
  it('hangs below the straight line between supports', () => {
    const p = path.at(150, out);
    expect(p[2]).toBeLessThan(85 - 5);
    expect(p[2]).toBeGreaterThan(85 - 12);
  });
  it('finds where along the loop a point is', () => {
    for (let d = 5; d < path.length; d += 37) {
      const p = [...path.at(d, out)], n = path.nearest(p[0], p[1]);
      expect(n.off).toBeLessThan(0.1);
      expect(Math.abs(n.d - d)).toBeLessThan(0.5);
    }
    expect(path.nearest(150, 100).off).toBeCloseTo(97, 0);
  });
});
