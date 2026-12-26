import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { U } from './materials';
import { loft, localRing, M, mesh, oriented, v } from './landmark-kit';
import { kiosks, merlion } from './merlion';
import { civic } from './civic';
import { artscience, jewel } from './icons';
import { cloudforest, esplanade, flowerdome, stadium } from './domes';
import { bayfront } from './bayfront';
import { lightLeaves } from './foliage';
import { lightLetters } from './lettering';
import { LIT } from './lit';
import { flyer } from './flyer';
import { fullerton } from './fullerton';
import { supertrees } from './gardens';
import { MONUMENTS } from './monuments';
import { sands } from './sands';
import { shoppes } from './shoppes';

/**
 * Hand-made models for the places everyone looks for. Positions and outlines come from OpenStreetMap;
 * shapes are stylised. Local axes: x east, y up, z south, origin at the landmark's centre.
 */
/** Eased by the engine so landmarks light up after dark. */
export function lightLandmarks(night: number) {
  lightLeaves(night); lightLetters(night); LIT.night.value = night;
  M.glass.emissiveIntensity = night * 0.55; M.trunk.emissiveIntensity = night * 0.55; M.canopy.emissiveIntensity = night * 0.9; M.gold.emissiveIntensity = night * 0.6; M.rooms.emissiveIntensity = night * 0.85; M.flood.emissiveIntensity = night * 0.34; M.petal.emissiveIntensity = night * 0.16; M.skylight.emissiveIntensity = night * 0.8; M.path.emissiveIntensity = night * 0.5; M.silver.emissiveIntensity = night * 0.2; M.silver.opacity = 0.34 - night * 0.12; M.veil.emissiveIntensity = M.vault.emissiveIntensity = night * 0.6; M.dusk.emissiveIntensity = night * 0.8; M.pillow.emissiveIntensity = night * 0.55;
}

const BUILD: Record<string, (l: Landmark, g: THREE.Group, rise: (x: number, y: number) => number) => ((t: number) => void) | void> = {
  mbs: (l, g, rise) => { sands(l, g); shoppes(l, g, rise); bayfront(l, g, rise); },
  artscience,
  flyer,
  fullerton,
  flowerdome,
  cloudforest,
  jewel,
  stadium,
  esplanade,
  supertrees,
  merlion: (l, g) => { kiosks(l, g); return merlion(g); },
  barrage(l, g) {
    const r = oriented(localRing(l, 0));
    g.add(mesh(loft(r, [[0, 1], [9, 0.99]], true), M.stone), mesh(loft(r, [[9, 0.97], [10.5, 0.93], [12, 0.6]]), M.green));
  },
  helix(l, g) {
    const c = new THREE.CatmullRomCurve3((l.path ?? []).map(([x, y]) => v(x - l.x, 7, -(y - l.y)))), N = 260, a: THREE.Vector3[] = [], b: THREE.Vector3[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = c.getPointAt(t), d = c.getTangentAt(t), w = t * Math.PI * 22, side = v(-d.z, 0, d.x);
      const at = (o: number, r: number) => p.clone().addScaledVector(side, Math.cos(w + o) * r).add(v(0, Math.sin(w + o) * r + 3, 0));
      a.push(at(0, 5)); b.push(at(Math.PI * 0.8, 4.3));
    }
    for (const q of [a, b]) g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 420, 0.5, 5), M.steel));
    const deck = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.4, -3), new THREE.Vector2(0.4, -3), new THREE.Vector2(0.4, 3), new THREE.Vector2(-0.4, 3)]), { steps: 60, extrudePath: c, bevelEnabled: false });
    g.add(mesh(deck, M.wood));
  },
};
export function buildLandmarks(list: Landmark[], land: (x: number, y: number) => number) {
  const root = new THREE.Group(), ticks: ((t: number) => void)[] = [];
  for (const l of list) {
    const g = new THREE.Group();
    const tick = (BUILD[l.id] ?? MONUMENTS[l.id])?.(l, g, (x, y) => land(x, y) - land(l.x, l.y));
    if (tick) ticks.push(tick);
    g.position.set(l.x, 0, -l.y);
    g.userData.landmark = l.id;
    g.userData.land = land(l.x, l.y);
    root.add(g);
  }
  for (const { id, x, y, group } of civic()) {
    // Wrapped, because the engine sets the scale of every model by the map's style
    const g = new THREE.Group().add(group);
    g.position.set(x, 0, -y);
    Object.assign(g.userData, { landmark: id, land: land(x, y) });
    root.add(g);
  }
  return { root, tick: () => ticks.forEach((f) => f(U.uTime.value)) };
}
