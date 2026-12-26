import * as THREE from 'three';
import { batched } from '../../engine/batch';
import { CATEGORIES } from '../../data/schema';
import { patch } from '../../engine/materials';
import type { Open } from '../types';

/** Names on buildings: flat letters just off the wall, all from one small sheet of glyphs. */
const LETTERS = 36, CELL = 64, COLS = 16, FIRST = 33, COUNT = 63, ROWS = 4, CAP = 35, WIDTH = 0.88;
const FACE = '800 50px "Bricolage Grotesque Variable", Arial, sans-serif'; // one plain typeface, never a brand's own lettering
const MALL = CATEGORIES.indexOf('Shopping'), HOTEL = CATEGORIES.indexOf('Hotel'), OFFICE = CATEGORIES.indexOf('Office or commercial'), FLATS = CATEGORIES.indexOf('Apartments'), WAY_IN = 200; // over the doors of a mall, as in names.py
const paint = (...l: string[]) => l.map((c) => new THREE.Color(c));
const BRIGHT = paint('#c3272b', '#1d4e9e', '#d9661f', '#0f7a6c', '#7a2a78'), DARK = paint('#2b2f33', '#3a332c', '#23384d'), PALE = paint('#f4f2ec'), GOLD = paint('#8a6a34', '#2f2a26');

function sheet() {
  const c = document.createElement('canvas'), wide: number[] = [];
  c.width = CELL * COLS; c.height = CELL * ROWS;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.textAlign = 'center';
  x.font = FACE;
  for (let n = 0; n < COUNT; n++) {
    const t = String.fromCharCode(FIRST + n);
    x.fillText(t, ((n % COLS) + 0.5) * CELL, Math.floor(n / COLS) * CELL + 49, CELL - 6);
    wide[n] = Math.min(CELL - 6, x.measureText(t).width) + 1;
  }
  const map = new THREE.CanvasTexture(c);
  map.anisotropy = 8;
  return { map, wide };
}

const open: Open = async () => {
  await document.fonts.load(FACE, 'A').catch(() => []); // the glyph sheet is drawn once
  const { map, wide } = sheet();
  // Heights go by the building's own floor, and stretch with the building
  const ink = batched(patch(new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), 'names', {
    vertPars: 'attribute float aLand;', vert: 'transformed.y = (transformed.y + aLand) * uLift;', fragPars: 'uniform float uNight;', fragEnd: 'outgoingLight += mix(diffuseColor.rgb * 1.1, vec3(1., .93, .8), .35) * uNight * .9;',
  }));
  return {
    rings: [450, 1500],
    block(spots, tile, lod) {
      const P: number[] = [], N: number[] = [], T: number[] = [], C: number[] = [], G: number[] = [], X: number[] = [];
      for (const s of spots) {
        const cap = tile.size[s.i] / 20;
        if (lod && cap < 1.6) continue; // too small to read from there
        const code = Array.from(tile.text.subarray(s.i * LETTERS, (s.i + 1) * LETTERS)).filter(Boolean), pick = <A>(l: A[]) => l[(code[0] * 7 + code.length * 3 + code[1]) % l.length];
        const tall = tile.up[s.i] / 10, step = (c: number) => (c === 32 ? 15 : wide[c - FIRST]);
        const colour = pick(s.kind === MALL ? BRIGHT : s.kind === FLATS || s.kind === HOTEL ? GOLD : s.kind === WAY_IN || (s.kind === OFFICE && tall > 60) ? PALE : DARK);
        const long = code.reduce((a, c) => a + step(c), 0), k = Math.min(cap / CAP, (code.length * WIDTH * cap) / long), turn = (tile.heading[s.i] / 65536) * Math.PI * 2;
        const ox = Math.sin(turn), oy = Math.cos(turn), base = tall - (CAP * k) / 2, land = tile.land[s.i] / 10;
        for (const shade of lod ? [0] : [1, 0]) { // a darker copy against the wall gives the letters thickness
          let at = -long / 2;
          const off = shade ? -0.12 : 0, drop = shade ? 1.6 * k : 0;
          for (const c of code) {
            const w = step(c);
            if (c > 32 && c < FIRST + COUNT) {
              const n = c - FIRST, v = P.length / 3, mid = (at + w / 2) * k, h = (CELL / 2) * k, u = (n % COLS) / COLS, r = 1 - Math.floor(n / COLS) / ROWS;
              for (const [q, y, tu, tv] of [[mid - h, -15 * k, 0, 1], [mid + h, -15 * k, 1, 1], [mid + h, 49 * k, 1, 0], [mid - h, 49 * k, 0, 0]]) {
                P.push(s.x - oy * (q + drop) + ox * off, base + y - drop, -(s.y + ox * (q + drop) + oy * off));
                N.push(ox, 0, -oy); T.push(u + tu / COLS, r - tv / ROWS); C.push(...(shade ? colour.toArray().map((a) => a * 0.35) : colour.toArray())); G.push(land);
              }
              X.push(v, v + 1, v + 2, v, v + 2, v + 3);
            }
            at += w;
          }
        }
      }
      if (!X.length) return null;
      const g = new THREE.BufferGeometry(), f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
      g.setAttribute('position', f(P, 3)); g.setAttribute('normal', f(N, 3)); g.setAttribute('uv', f(T, 2)); g.setAttribute('color', f(C, 3)); g.setAttribute('aLand', f(G, 1));
      g.setIndex(X);
      g.computeBoundingSphere();
      g.boundingSphere!.radius += 800; // the land is added in the shader
      const m = new THREE.Mesh(g, ink);
      m.userData.own = true; m.renderOrder = 3;
      return m;
    },
  };
};
export default open;
