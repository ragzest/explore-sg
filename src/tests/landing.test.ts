import { describe, expect, it } from 'vitest';
import { RIDES } from '../landing/cast';
import { allows, PLACES } from '../landing/places';
import { MODES } from '../travel/modes';

describe('the title screen', () => {
  it('has a picture of every way to travel', () => expect(Object.keys(RIDES).sort()).toEqual(MODES.map((m) => m.id).sort()));
  it('has a place for every way to travel', () => { for (const m of MODES) expect(PLACES.some((q) => allows(q, m.id)), m.id).toBe(true); });
  it('names every place once', () => expect(new Set(PLACES.map((q) => q.id)).size).toBe(PLACES.length));
});
