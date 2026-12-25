import * as THREE from 'three';
import { U } from '../../engine/materials';
import { live } from '../live';
import type { Open } from '../types';
import { tall, trackMaterial } from './material';
import { CELL, buildTrack, detail } from './track';
import { Trains } from './trains';

/** Viaducts, embankments, tunnel ramps and trains. Made by pipeline/city/rail.py, described in docs/city/rail.md. */
const material = trackMaterial(), depth = tall(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }));

const open: Open = async (city) => {
  const [track, routes] = await Promise.all([city.load('track.bin'), city.load('routes.bin')]);
  const root = new THREE.Group(), decks = buildTrack(track, material), trains = new Trains(routes);
  for (const m of decks.children) (m as THREE.Mesh).customDepthMaterial = depth;
  root.add(decks, trains.root);
  live.trains = trains.list;
  return {
    root,
    tick(_, time) {
      // From high up a viaduct is thinner than a pixel, and the coloured line of the map takes over
      const riding = city.riding, reach = (riding ? 3500 : 9000) * (city.lite ? 0.6 : 1), up = city.eye.y - city.ground(city.eye.x, -city.eye.z);
      for (const m of decks.children) {
        const s = (m as THREE.Mesh).geometry.boundingSphere!, [cx, cy] = m.userData.cell as [number, number], x = city.eye.x, y = -city.eye.z;
        detail(m as THREE.Mesh, Math.hypot(Math.max(cx * CELL - x, 0, x - (cx + 1) * CELL), Math.max(cy * CELL - y, 0, y - (cy + 1) * CELL), up) < 700);
        m.visible = Math.hypot(s.center.x - city.eye.x, s.center.z - city.eye.z) < reach + 2100 && up < 14000;
      }
      trains.update(time, city.night, city.eye, up > 14000 ? 0 : reach, U.uLift.value, city.ground);
    },
  };
};
export default open;
