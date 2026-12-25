import { expect, it } from 'vitest';
import { trunks } from '../city/trees/trunks';
import { SHAPES, KINDS } from '../city/trees/species';
import { Solids } from '../travel/solids';

const rain = SHAPES.indexOf('rain') + 0.4;
const block = { x0: 0, x1: 500, z0: -100, z1: 0, t: Float32Array.from([10, -20, 18, KINDS.rain.r, rain, 500, -100, 18, 5, rain]) };

it('makes the trunks around a rider solid, as thick as they are drawn', () => {
  const found = trunks([block], 0, 0, 60);
  expect(found).toHaveLength(1);
  expect(found[0]).toMatchObject({ x: 10, y: 20, z0: 0 });
  expect(found[0].w).toBeCloseTo(2 * KINDS.rain.trunk);
  const solids = new Solids(), undo = solids.add(found);
  expect(solids.near(9, 20, 2).size).toBe(1);
  undo();
  expect(solids.near(9, 20, 2).size).toBe(0);
});
