import { describe, expect, it, vi } from 'vitest';
import { Builder } from '../city/build';

vi.mock('../city/sheet', () => ({ PLAIN: [0, 0, 0, 0] }));
const { FLAGS, GATE, HUT, SIGN, item } = await import('../city/schools/gate');

describe('school gates', () => {
  it('are small, and get lighter farther away', () => {
    const size = (kind: number, lod: number) => { const b = new Builder(0, 0); item(b, { x: 3, y: 4, heading: 1, kind, wide: 8, tone: 2 }, lod); return b.size; };
    for (const k of [SIGN, GATE, HUT, FLAGS]) { expect(size(k, 0)).toBeLessThan(700); expect(size(k, 0)).toBeGreaterThan(30); expect(size(k, 1)).toBeLessThan(size(k, 0)); }
  });
});
