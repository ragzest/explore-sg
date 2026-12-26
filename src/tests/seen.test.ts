import { describe, expect, it } from 'vitest';
import { EDGE, GREENS, SEEN_GLSL, planOf, planTone, seenBox, seenFrame, seenParts } from '../engine/seen';

const block = (b: string, s: string) => planOf({ b, s } as Parameters<typeof planOf>[0]);

describe('blocks painted after photographs', () => {
  it('knows them by street and number, and leaves all others alone', () => {
    expect(block('415B', 'Fernvale Link')).toBe(GREENS);
    expect(block('413A', 'Fernvale Link')).toBe(2);
    expect(block('415B', 'Yishun Avenue 11')).toBe(0);
    expect(block('417A', 'Fernvale Link')).toBe(0);
    expect(planOf(undefined)).toBe(0);
  });

  it('gives every wall a part that fits beside the plan in one number', () => {
    const len = [1, 5.8, 1, 9, 1, 5.8, 1, 3.1, 5, 14, 5, 3.1], parts = seenParts(GREENS, len, len.map((_, i) => i), 0);
    expect(parts[1]).toBe(EDGE.FRAMES); expect(parts[3]).toBe(EDGE.MIDDLE); expect(parts[7]).toBe(EDGE.CORNER); expect(parts[9]).toBe(EDGE.CORRIDOR);
    for (let plan = 1; plan <= planTone.length; plan++) for (const p of seenParts(plan, len, len, 0)) expect(p).toBeLessThan(10);
  });

  it('keeps every window inside its bay and its floor, also when framed', () => {
    for (let plan = 1; plan <= planTone.length; plan++) for (const part of Object.values(EDGE)) for (const w of [2.9, 3.2]) for (const bay of [0, 1]) {
      const box = seenBox(plan, part, bay, 2, w);
      if (!box) continue;
      expect(box[0]).toBeGreaterThanOrEqual(0); expect(box[2]).toBeLessThanOrEqual(w); expect(box[0]).toBeLessThan(box[2]);
      expect(box[1]).toBeGreaterThan(0.5); expect(box[3]).toBeLessThan(2.6);
    }
  });

  it('paints the frames the shader draws', () => { // the same rule stands in SEEN_GLSL
    expect(SEEN_GLSL).toContain('mod(floor_ + 2. * bay, 5.)');
    expect([0, 1, 2, 3, 4].map((f) => seenFrame(f, 0))).toEqual([1, 2, 0, 1, 0]);
  });
});
