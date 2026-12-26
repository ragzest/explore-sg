import * as THREE from 'three';
import { batched } from '../../engine/batch';
import { U, patch } from '../../engine/materials';
import { picture } from '../../engine/picture';
import { trades, type Trade } from '../../engine/trades';
import type { Open } from '../types';
import { Boards, LETTERS, SECOND, type Sign } from './sign';

/** Real names over the shops at their mapped place, on plain boards. Also tells the walls what those shops sell. */
const open: Open = async (city) => {
  const [s, sheet, map] = await Promise.all([city.load('blocks.bin'), city.load('letters.bin'), picture(`${import.meta.env.BASE_URL}textures/letters.webp`)]);
  map.format = THREE.RedFormat; map.anisotropy = 8; map.unpackAlignment = 1;
  const letters = { wide: sheet.wide as Uint8Array, latin: sheet.latin[0] };
  // The sheet holds how far each point is from the edge of a letter, so letters stay sharp at any size
  const material = batched(patch(new THREE.MeshLambertMaterial({ map }), 'shopnames', {
    vertPars: 'attribute vec2 aAt; attribute float aLit; attribute vec4 aInk, aBoard; varying vec3 vInk, vBoard; varying float vLit;',
    vert: 'transformed.y += terra(aAt + modelMatrix[3].xz).x * uLift; vInk = aInk.rgb * aInk.rgb; vBoard = aBoard.rgb * aBoard.rgb; vLit = aLit;',
    fragPars: 'varying vec3 vInk, vBoard; varying float vLit; uniform float uNight; float gInk;',
    frag: `{ float d = texture2D(map, vMapUv).r, w = clamp(fwidth(d) * .75, .02, .5); gInk = smoothstep(.5 - w, .5 + w, d);
      // Letters stand a little off the board and throw a shadow on it
      float shade = smoothstep(.40, .62, texture2D(map, vMapUv + vec2(-.0006, .0009)).r) * .4 * (1. - gInk);
      diffuseColor.rgb = mix(vBoard * (1. - shade), vInk, gInk); }`,
    fragEnd: 'outgoingLight += diffuseColor.rgb * uNight * (vLit * .75 + (1. - vLit) * gInk * step(.01, vLit) * 1.1);',
  }));
  const from = new Uint32Array(s.n.length + 1), level = new Map<number, number>();
  s.n.forEach((n, i) => { from[i + 1] = from[i] + n; });
  /** Height of the ground floor, as footing() in src/engine/solids.ts works it out. */
  const floorOf = (i: number) => {
    let v = level.get(i);
    if (v === undefined) {
      let sum = 0, max = -Infinity;
      for (let k = from[i]; k < from[i + 1]; k++) { const g = city.ground(s.at[i * 2] + s.xy[k * 2] / 10, s.at[i * 2 + 1] + s.xy[k * 2 + 1] / 10) / (U.uLift.value || 1); sum += g; max = Math.max(max, g); }
      v = Math.max(sum / s.n[i], max + 1.5 - s.top[i] / 10, s.deck[i] === 1 ? max - 0.3 : s.deck[i] === 2 ? -Infinity : Math.min(max - 0.3, sum / s.n[i] + 3));
      level.set(i, v);
    }
    return v;
  };
  return {
    rings: [110, 260],
    block(spots, tile, lod) {
      const b = new Boards(spots[0].x, spots[0].y), sold: Trade[] = [], text = (i: number, a: number, n: number) => Array.from(tile.text.subarray(i * (LETTERS + SECOND) + a, i * (LETTERS + SECOND) + a + n)).filter(Boolean);
      for (const p of spots) {
        const i = p.i, heading = (tile.p_turn[i] / 65536) * Math.PI * 2;
        const sign: Sign = { x: p.x, y: p.y, heading, wide: tile.p_wide[i] / 20, high: tile.p_high[i] / 20, floor: floorOf(tile.p_ref[i]) - city.ground(p.x, p.y) / (U.uLift.value || 1),
          slot: tile.p_slot[i], own: (tile.p_own[i] + 0.5) / 101, kind: p.kind, name: text(i, 0, LETTERS), second: text(i, LETTERS, SECOND) };
        b.add(sign, letters, !lod);
        sold.push({ x: p.x, y: p.y, slot: sign.slot });
      }
      const mesh = b.mesh(material);
      mesh.addEventListener('added', () => trades(sold, true)); mesh.addEventListener('removed', () => trades(sold, false));
      return mesh;
    },
  };
};
export default open;
