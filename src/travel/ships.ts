import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { U } from '../engine/materials';

export type ShipKind = 'tanker' | 'container' | 'bulk' | 'bunker';
/** Half length and half beam in metres. Keep in step with BOAT_SHIPS in pipeline/config.py, which keeps boats off the hulls. */
export const SHIPS: Record<ShipKind, { length: number; beam: number }> = {
  tanker: { length: 120, beam: 21 }, container: { length: 140, beam: 21 }, bulk: { length: 100, beam: 16 }, bunker: { length: 42, beam: 7.5 },
};

interface Part { g: THREE.BufferGeometry; color: string; glow?: string; tint?: boolean }

/** Joins coloured parts into one mesh. `tint` parts take the colour of each instance, `glow` parts light up at night. */
export function weld(parts: Part[]) {
  const color = new THREE.Color();
  return mergeGeometries(parts.map(({ g, color: c, glow, tint }) => {
    const part = g.index ? g.toNonIndexed() : g.clone(), n = part.getAttribute('position').count;
    for (const k of Object.keys(part.attributes)) if (k !== 'position' && k !== 'normal') part.deleteAttribute(k);
    const fill = (v: string) => { color.set(v); const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) color.toArray(a, i * 3); return new THREE.BufferAttribute(a, 3); };
    part.setAttribute('color', fill(c));
    part.setAttribute('aGlow', fill(glow ?? '#000000'));
    part.setAttribute('aMask', new THREE.BufferAttribute(new Float32Array(n).fill(tint ? 1 : 0), 1));
    return part;
  }))!;
}

/** One material for every other vessel on the water. */
export function vesselMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = U.uNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGlow, aTint; attribute float aMask; varying vec3 vGlow;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= mix(vec3(1.), aTint, aMask); vGlow = aGlow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlow; uniform float uNight;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * uNight * 1.2;');
  };
  return m;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** A ship's side seen from above: a pointed bow at -z, a long straight middle and a slightly narrower stern. */
function band(L: number, B: number, y0: number, y1: number, rake = 0) {
  const s = new THREE.Shape();
  s.moveTo(-B * 0.82, -L); s.lineTo(-B, -L * 0.88); s.lineTo(-B, L * 0.72); s.quadraticCurveTo(-B * 0.9, L * 0.93, 0, L + rake);
  s.quadraticCurveTo(B * 0.9, L * 0.93, B, L * 0.72); s.lineTo(B, -L * 0.88); s.lineTo(B * 0.82, -L); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 5 }).rotateX(-Math.PI / 2).translate(0, y0, 0);
}
/** Bridge and cabins, with lit rows of windows and a funnel. */
function house(B: number, z: number, deck: number, floors: number, depth: number): Part[] {
  const h = 2.8, w = B * 1.5, top = deck + floors * h, out: Part[] = [{ g: box(w, floors * h, depth, 0, deck + floors * h / 2, z), color: '#f1f0ea' }];
  for (let f = 0; f < floors; f++) out.push({ g: box(w * 0.92, 0.9, depth + 0.3, 0, deck + f * h + 1.7, z), color: '#3b4a52', glow: f % 2 ? '#c98f45' : '#7d5a2c' });
  out.push({ g: box(B * 1.96, 2.6, depth * 0.5, 0, top + 1.3, z - depth * 0.2), color: '#f7f6f1' }, { g: box(B * 1.9, 1.1, depth * 0.5 + 0.3, 0, top + 1.7, z - depth * 0.2), color: '#2b3940' });
  out.push({ g: box(B * 0.34, floors * h * 0.8, depth * 0.45, 0, deck + floors * h * 0.72, z + depth * 0.85), color: '#ffffff', tint: true });
  out.push({ g: new THREE.CylinderGeometry(0.25, 0.4, 9, 5).translate(0, top + 6.5, z), color: '#d8dad6' });
  return out;
}
function hull(L: number, B: number, side: number): Part[] {
  return [{ g: band(L * 0.985, B, -2, side * 0.22), color: '#8d3a31' }, { g: band(L * 0.99, B, side * 0.22, side, L * 0.01), color: '#ffffff', tint: true }, { g: band(L * 0.97, B * 0.96, side, side + 0.15), color: '#8b5a4a' }];
}

const BUILD: Record<ShipKind, () => Part[]> = {
  tanker() {
    const { length: L, beam: B } = SHIPS.tanker, d = 11, out = [...hull(L, B, d), ...house(B, L * 0.78, d, 5, 13)];
    for (const x of [-3, -1, 1, 3]) out.push({ g: box(0.7, 0.7, L * 1.45, x, d + 1.5, -L * 0.1), color: '#b9a58f' });
    for (let k = -4; k <= 3; k++) out.push({ g: box(B * 1.7, 0.5, 0.8, 0, d + 0.7, k * L * 0.17 - 4), color: '#7a5145' });
    out.push({ g: box(B * 1.8, 1, 5, 0, d + 1.6, -L * 0.08), color: '#c9c3b6', glow: '#3a2a14' });
    for (const x of [-7, 7]) out.push({ g: new THREE.CylinderGeometry(0.5, 0.7, 13, 6).translate(x, d + 6.5, -L * 0.08), color: '#e0b63c' });
    return out;
  },
  container() {
    const { length: L, beam: B } = SHIPS.container, d = 13, out = [...hull(L, B, d), ...house(B, L * 0.5, d, 8, 12)], paint = ['#b5493a', '#2f6d8f', '#4a8a5c', '#d08a3a', '#8a8f94', '#e5e1d6', '#38507a'];
    let seed = 7;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // Boxes in bays across the beam, two rows of them to a block so the ship stays light to draw
    for (let bay = 0; bay < 15; bay++) {
      const z = -L * 0.8 + bay * 14.6;
      if (Math.abs(z - L * 0.52) < 16 || z > L * 0.9) continue;
      const wide = bay === 0 ? 4 : 6;
      for (let c = 0; c < wide; c++) { let y = d; const high = 3 + Math.floor(r() * 3); for (let k = 0; k < high; k++) { out.push({ g: box(6.2, 2.5, 12.6, (c - (wide - 1) / 2) * 6.5, y + 1.3, z), color: paint[Math.floor(r() * paint.length)] }); y += 2.6; } }
    }
    return out;
  },
  bulk() {
    const { length: L, beam: B } = SHIPS.bulk, d = 10, out = [...hull(L, B, d), ...house(B, L * 0.8, d, 5, 11)];
    for (let k = 0; k < 5; k++) {
      const z = -L * 0.72 + k * L * 0.3;
      out.push({ g: box(B * 1.15, 2, L * 0.19, 0, d + 1, z), color: '#a8553f' });
      if (k < 4) out.push({ g: new THREE.CylinderGeometry(0.9, 1.2, 14, 6).translate(0, d + 7, z + L * 0.15), color: '#e4d9b8' }, { g: box(0.7, 0.7, L * 0.24, 0, d + 13, z + L * 0.03).rotateX(0), color: '#e4d9b8' });
    }
    return out;
  },
  bunker() {
    const { length: L, beam: B } = SHIPS.bunker, d = 3.2, out = [...hull(L, B, d), ...house(B, L * 0.7, d, 3, 8)];
    for (const x of [-1.5, 0, 1.5]) out.push({ g: box(0.35, 0.35, L * 1.2, x, d + 0.9, -L * 0.18), color: '#c7b49a' });
    out.push({ g: new THREE.CylinderGeometry(0.25, 0.35, 8, 5).translate(0, d + 4, -L * 0.15), color: '#e0b63c' });
    return out;
  },
};
/** Ships face -z with the waterline at y = 0. */
export const buildShip = (kind: ShipKind) => weld(BUILD[kind]());
/** Lamps in model coordinates: masthead, stern and the deck lights ships leave on while they wait. */
export function shipLamps(kind: ShipKind): [number, number, number][] {
  const { length: L, beam: B } = SHIPS[kind], d = kind === 'bunker' ? 5 : 14;
  return [[0, d + 8, -L * 0.93], [0, d + (kind === 'bunker' ? 8 : 18), L * 0.75], [-B * 0.8, d, -L * 0.4], [B * 0.8, d, -L * 0.4], [-B * 0.8, d, L * 0.15], [B * 0.8, d, L * 0.15], [0, d, L * 0.95]];
}
