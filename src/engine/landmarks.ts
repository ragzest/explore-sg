import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Landmark } from '../data/schema';
import { U } from './materials';
import { dome, loft, localRing, M, mesh, middle, oriented, resample, ribs, v } from './landmark-kit';
import { merlion } from './merlion';
import { artscience, jewel } from './icons';
import { flyer } from './flyer';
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
  M.glass.emissiveIntensity = night * 0.55; M.trunk.emissiveIntensity = night * 0.55; M.canopy.emissiveIntensity = night * 0.9; M.gold.emissiveIntensity = night * 0.6; M.rooms.emissiveIntensity = night * 0.85; M.flood.emissiveIntensity = night * 0.34; M.petal.emissiveIntensity = night * 0.16; M.skylight.emissiveIntensity = night * 0.8; M.path.emissiveIntensity = night * 0.5; M.veil.emissiveIntensity = M.vault.emissiveIntensity = night * 0.6;
}

const BUILD: Record<string, (l: Landmark, g: THREE.Group, rise: (x: number, y: number) => number) => ((t: number) => void) | void> = {
  mbs: (l, g, rise) => { sands(l, g); shoppes(l, g, rise); },
  artscience,
  flyer,
  flowerdome: (l, g) => shell(l, g, l.height, M.glass, 0.62),
  cloudforest: (l, g) => shell(l, g, l.height, M.glass, 0.8),
  jewel,
  stadium(l, g) {
    const r = resample(oriented(localRing(l, 0)), 80), steps = dome(l.height, 10, 0.62);
    g.add(mesh(loft(r, steps), M.white), ribs(r, steps, 2));
    g.add(mesh(new THREE.CylinderGeometry(58, 66, 3, 48).scale(1.12, 1, 0.8).rotateY(0.72).translate(0, l.height * 0.985, 0), M.glass));
  },
  esplanade(l, g) {
    for (let i = 0; i < 2; i++) {
      const r = resample(oriented(localRing(l, i)), 44), steps = dome(l.height, 9, 0.62), [cx, cz] = middle(r), spikes: THREE.BufferGeometry[] = [];
      g.add(mesh(loft(r, steps), M.glass));
      for (let k = 1; k < 8; k++) for (let j = k % 2; j < r.length; j += 2) {
        const [y, s] = steps[k], x = cx + (r[j][0] - cx) * s, z = cz + (r[j][1] - cz) * s;
        spikes.push(new THREE.ConeGeometry(2.5, 3.2, 3).rotateX(Math.PI / 2.6).rotateY(Math.atan2(r[j][0] - cx, r[j][1] - cz)).translate(x, y + 1, z));
      }
      g.add(mesh(mergeGeometries(spikes), M.gold));
    }
  },
  supertrees,
  merlion: (_, g) => merlion(g),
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
function shell(l: Landmark, g: THREE.Group, h: number, m: THREE.Material, squash: number) {
  const r = resample(oriented(localRing(l, 0)), 48), steps = dome(h, 9, squash);
  g.add(mesh(loft(r, steps), m), ribs(r, steps, 2));
}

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
  return { root, tick: () => ticks.forEach((f) => f(U.uTime.value)) };
}
