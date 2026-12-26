import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { MODELS, model } from '../city/traffic/models';
import { CHOPPERS } from '../travel/flight/helicopter';
import { CYCLES } from '../travel/cycles';
import { GARAGE, shapes, type CarId } from '../travel/garage';
import { buildBoat } from '../travel/modes/boats';
import { pieces } from './helpers/loose';

/** What hangs in the air. Seats, dashboards and drivers stand free inside a closed cabin, where nobody sees the gap. */
const loose = (g: THREE.BufferGeometry) => pieces(g, 0.04).slice(1).filter((p) => p.low[1] < 0.4 || p.high[1] - p.low[1] < 0.5).map((p) => `${p.low} to ${p.high}`);
const names = (Object.keys(MODELS) as (keyof typeof MODELS)[]).filter((k) => k !== 'bus' && k !== 'single');

describe('nothing hangs loose', () => {
  for (const name of names) it(`${name}, close by and far away`, () => { expect(loose(model(name, true))).toEqual([]); expect(loose(model(name))).toEqual([]); });
  for (const id of (Object.keys(GARAGE) as CarId[]).filter((k) => !(k in CYCLES) && !(k in CHOPPERS))) it(`${id} to choose`, () => { expect(loose(shapes(id).body)).toEqual([]); });
  for (const kind of ['bumboat', 'launch', 'electric'] as const) it(kind, () => {
    const list: THREE.BufferGeometry[] = [];
    buildBoat(kind).root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) list.push(new THREE.BufferGeometry().setAttribute('position', (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry).getAttribute('position'))); });
    expect(loose(mergeGeometries(list))).toEqual([]);
  }, 20000);
});
