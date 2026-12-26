import { describe, expect, it } from 'vitest';
import { CYCLES } from '../travel/cycles';
import { CHOPPERS } from '../travel/flight/helicopter';
import { GARAGE, shapes, type CarId, type VehicleId } from '../travel/garage';

describe('cars to choose from', () => {
  for (const id of (Object.keys(GARAGE) as VehicleId[]).filter((id): id is CarId => !(id in CYCLES) && !(id in CHOPPERS))) it(`${id} has the size it claims, stands on the road and stays within the budget`, () => {
    const size = GARAGE[id], { body, wheels } = shapes(id);
    body.computeBoundingBox(); wheels.computeBoundingBox();
    const b = body.boundingBox!, w = wheels.boundingBox!;
    expect(b.max.z - b.min.z).toBeCloseTo(size.length, 1);
    expect(b.min.y).toBeGreaterThan(0.08); // clear of the road
    expect(Math.abs(w.min.y)).toBeLessThan(0.002);
    expect(w.max.y).toBeCloseTo(size.wheel * 2, 2);
    expect((body.getAttribute('position').count + 4 * wheels.getAttribute('position').count) / 3).toBeLessThan(30000);
    // The driver sits on the right, under the roof
    expect(size.eye[0]).toBeGreaterThan(0.3); expect(size.eye[1]).toBeLessThan(size.height - 0.1);
    expect(size.colours.length).toBeGreaterThanOrEqual(4);
  });
  it('have distinct bicycles beside them, of true proportions', () => {
    for (const [id, c] of Object.entries(CYCLES)) {
      expect(c.length, id).toBeGreaterThan(1.5); expect(c.length, id).toBeLessThan(1.95);
      expect(c.wheelbase, id).toBeGreaterThan(0.95); expect(c.wheelbase, id).toBeLessThan(1.25);
      expect(c.eye[1], id).toBeGreaterThan(1.4); expect(c.eye[1], id).toBeLessThan(1.65);
    }
  });
  it('are all of different proportions', () => {
    const seen = Object.values(GARAGE).map((s) => [s.length, s.height, s.wheelbase].map((v) => v.toFixed(2)).join());
    expect(new Set(seen).size).toBe(seen.length);
  });
});
