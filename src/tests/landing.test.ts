import { describe, expect, it } from 'vitest';
import { RIDES } from '../landing/cast';
import { MODES } from '../travel/modes';

describe('the title screen', () => {
  it('has a picture of every way to travel', () => expect(Object.keys(RIDES).sort()).toEqual(MODES.map((m) => m.id).sort()));
});
