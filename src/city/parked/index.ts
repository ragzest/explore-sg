import * as THREE from 'three';
import { NEARER, SURFACE, patch } from '../../engine/materials';
import { PAINTS } from '../traffic';
import { standing, touch, type Standing } from '../traffic/standing';
import type { Open, Spot } from '../types';

/** URA's parking lots along the streets: the paint on the ground, and vehicles in some of them. The traffic part draws the vehicles. */
const lots = patch(new THREE.MeshLambertMaterial({ depthWrite: false }), 'parked-lots', {
  flat: true,
  vertPars: 'attribute vec4 aLot; varying vec4 vLot;', vert: 'transformed.y += terra(position.xz).x * uLift; vLot = aLot;', vertEnd: NEARER,
  fragPars: `varying vec4 vLot; uniform vec3 uRoadCol[8]; uniform float uNight; ${SURFACE}`,
  frag: /* glsl */ `
    vec2 p = vec2(vGround.x, -vGround.y);
    vec3 col = mix(uRoadCol[6], asphalt(p, distance(cameraPosition, vec3(vGround.x, 0., vGround.y))), uStreet);
    float edge = min(vLot.z - abs(vLot.x), vLot.w - abs(vLot.y)), w = fwidth(edge) + 1e-4;
    float line = smoothstep(-.05 - w, -.05, edge) * (1. - smoothstep(.05, .05 + w, edge)) * mix(1., .3, smoothstep(.1, .5, w));
    // Oil drips where engines stand
    col *= 1. - .3 * uStreet * smoothstep(1., .1, length(vec2(vLot.x, abs(vLot.y) - vLot.w * .55) * vec2(1., .7))) * vnoise(p * 2.3);
    diffuseColor.rgb = mix(col, vec3(.8, .8, .77), line * (.55 + .4 * vnoise(p * 7.)));`,
  fragEnd: 'outgoingLight += diffuseColor.rgb * LAMPLIGHT * uNight * uStreet;',
});
/** Share of lots that are taken, by kind of lot. Nobody publishes this for single lots, so it is a guess. */
const TAKEN = [0.68, 0.5, 0.55, 0.45, 0.4];
const HEAVY = ['lorry', 'lorry', 'crew', 'tipper', 'mixer'] as const;
const chance = (x: number, y: number, k: number) => { const v = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
const colour = new THREE.Color();

/** What stands in a lot, always the same for the same lot. `taken` if the caller has already decided that something does. */
export function guest(x: number, y: number, heading: number, kind: number, wide: number, long: number, taken = false): Standing | null {
  if (!taken && chance(x, y, 1) > TAKEN[kind]) return null;
  const pick = chance(x, y, 2);
  const name = kind === 1 ? 'bike' : kind === 2 ? HEAVY[Math.floor(pick * (long < 8.8 ? 3 : 5))] : kind === 3 ? 'trailer' : kind === 4 ? 'single' : wide < 2 || long < 4.6 ? 'hatch' : pick < 0.3 ? 'saloon' : pick < 0.55 ? 'suv' : pick < 0.73 ? 'hatch' : pick < 0.9 ? 'mpv' : 'van';
  const paints = kind === 4 ? ['#eeeeec', '#c9ccd0', '#2d5fa3', '#7d1a1c'] : PAINTS[name], c = colour.set(paints[Math.floor(chance(x, y, 3) * paints.length)]);
  const aside = (chance(x, y, 4) - 0.5) * Math.max(0, wide - 1.9) * 0.6, along = (chance(x, y, 5) - 0.5) * 0.3, askew = (chance(x, y, 6) - 0.5) * (kind === 1 ? 0.12 : 0.045);
  return { name: name === 'bike' ? 'parked' : name, x: x + Math.cos(heading) * aside + Math.sin(heading) * along, y: y - Math.sin(heading) * aside + Math.cos(heading) * along, heading: heading + askew, colour: [c.r, c.g, c.b], tone: chance(x, y, 7) };
}

/** The lines around each lot, and the asphalt in it. `ground` has corners x, y of triangles of plain asphalt below the lots. */
export function paint(spots: (Spot & { way: number; wide: number; long: number })[], ground: number[] = []) {
  const M = ground.length / 2, N = spots.length * 4, P = new Float32Array((N + M) * 3), L = new Float32Array((N + M) * 4), X = new Uint32Array(M + spots.length * 6);
  // The lots come later in the list of triangles, so that they lie on top
  for (let i = 0; i < M; i++) { P.set([ground[i * 2], 0, -ground[i * 2 + 1]], (N + i) * 3); L.set([0, 0, 99, 99], (N + i) * 4); X[i] = N + i; }
  spots.forEach((s, i) => {
    const c = Math.cos(s.way), d = Math.sin(s.way), w = s.wide / 2, l = s.long / 2;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => {
      const u = a * (w + 0.08), v = b * (l + 0.08);
      P.set([s.x + c * u + d * v, 0, -(s.y - d * u + c * v)], (i * 4 + k) * 3); L.set([u, v, w, l], (i * 4 + k) * 4);
    });
    X.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), M + i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aLot', new THREE.BufferAttribute(L, 4)); g.setIndex(new THREE.BufferAttribute(X, 1));
  g.computeBoundingSphere(); g.boundingSphere!.radius += 800; // the ground is added in the shader
  const m = new THREE.Mesh(g, lots);
  m.userData.own = true; m.renderOrder = -11.8; m.receiveShadow = true;
  return m;
}

const open: Open = (city) => {
  // Blocks come and go without a word, so vehicles are kept by block until the rider is far away
  const at = new Map<string, [number, number]>();
  return {
    rings: [420],
    block(spots, tile) {
      const all = spots.map((s) => ({ ...s, way: (tile.p_way[s.i] / 65536) * Math.PI * 2, wide: tile.p_wide[s.i] / 20, long: tile.p_long[s.i] / 10 }));
      const key = `ura ${Math.floor(spots[0].x / 500)}_${Math.floor(spots[0].y / 500)}`;
      standing.set(key, all.flatMap((s) => (tile.p_shut[s.i] ? [] : guest(s.x, s.y, s.way, s.kind, s.wide, s.long) ?? [])));
      at.set(key, [spots[0].x, spots[0].y]);
      for (const [k, [x, y]] of at) if (Math.hypot(x - city.eye.x, y + city.eye.z) > 2500) { at.delete(k); standing.delete(k); }
      touch();
      return paint(all);
    },
  };
};
export default open;
