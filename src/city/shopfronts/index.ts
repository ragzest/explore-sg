import { U } from '../../engine/materials';
import { Builder } from '../build';
import { skin } from '../hawkers/skin';
import type { Open } from '../types';
import { diners } from '../hawkers/hall';
import { guests, type Guest } from '../people/guests';
import { PAVED, front, pave, tablesOf, type Front } from './front';

/** Awnings, goods, coffee shop tables and raised steps in front of the shops under HDB blocks, and signs and blinds on shophouses. */
const NEAR = 60, DINERS = 24;     // metres to the tables where people sit, and how many of them
interface Table { x: number; y: number; sit: Guest[] }
const STEP = 5;                    // milliseconds of work before the next frame may come in between
const SIZE = 1500;                 // metres of a tile
const CEILING = [3.6, 3.6, 3.8];   // height of the ground floor in facades.ts, by s.deck: 2 is a shophouse
const ABOVE = [1.15, 1.15, 0.75];  // how much of that is above the opening

const open: Open = async (city) => {
  const [s, material] = await Promise.all([city.load('blocks.bin'), skin()]);
  const from = new Uint32Array(s.n.length + 1), level = new Map<number, number>();
  s.n.forEach((n, i) => { from[i + 1] = from[i] + n; });
  /** Height of the shop floor, as footing() in src/engine/solids.ts works it out. */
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
  // ---- people at the tables near by
  const laid = new Set<Table[]>();
  let wait = 0;
  const tick = (dt: number) => {
    if ((wait -= dt) > 0) return;
    wait = 0.5;
    const { x, y } = city.focus, near: { t: Table; d: number }[] = [];
    if (city.riding) for (const list of laid) for (const t of list) { const d = Math.hypot(t.x - x, t.y - y); if (d < NEAR) near.push({ t, d }); }
    if (!near.length) { guests.delete('shopfronts'); return; }
    guests.set('shopfronts', near.sort((a, b) => a.d - b.d).flatMap(({ t }) => { const up = city.ground(t.x, t.y); for (const g of t.sit) g.up = up; return t.sit; }).slice(0, DINERS));
  };
  return {
    rings: [60, 200], tick,
    async block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y), solids = [], tables: Table[] = [];
      const breathe = async () => { if (performance.now() - since > STEP) { await new Promise((ok) => setTimeout(ok)); since = performance.now(); } };
      const paving = spots.some((p) => p.kind & PAVED) ? await city.load(`pave_${Math.floor(spots[0].x / SIZE)}_${Math.floor(spots[0].y / SIZE)}.bin`) : null;
      let since = performance.now();
      if (paving) {
        const mine = new Map(spots.filter((p) => p.kind & PAVED).map((p) => [tile.p_ref[p.i], p]));
        for (let i = 0, n = 0, c = 0; i < paving.ref.length; i++) {
          const ref = paving.ref[i], flat: number[] = [], holes: number[] = [];
          for (let k = 0; k < paving.rings[i]; k++) { if (k) holes.push(flat.length / 2); for (let j = paving.n[n++] * 2; j > 0; j--) flat.push(paving.xy[c++] / 20); }
          if (!mine.has(ref)) continue;
          pave(b, flat, holes, s.at[ref * 2], s.at[ref * 2 + 1]);
          await breathe();
        }
      }
      for (const p of spots) {
        const i = p.i, ref = tile.p_ref[i], top = s.top[ref] / 10;
        const f: Front = { x: p.x, y: p.y, heading: p.heading, kind: p.kind, slot: tile.p_slot[i], own: (tile.p_own[i] + 0.5) / 101, wide: tile.p_wide[i] / 20, wall: tile.p_wall[i],
          // measured where the wall shader does it, so that both agree on whether the shop gets steps or begins at the pavement
          floor: floorOf(ref) - city.ground(p.x + Math.sin(p.heading) * 0.6, p.y + Math.cos(p.heading) * 0.6) / (U.uLift.value || 1), opening: Math.min(CEILING[s.deck[ref]], Math.max(top - 1, 2.6)) - ABOVE[s.deck[ref]] };
        solids.push(...front(b, f, !lod));
        if (!lod) for (const t of tablesOf(f)) tables.push({ x: t.x, y: t.y, sit: diners(t, 0, 'chairs') });
        await breathe();
      }
      if (!b.size) return null;
      const mesh = b.mesh(material);
      mesh.userData.solids.push(...solids);
      if (tables.length) { mesh.addEventListener('added', () => laid.add(tables)); mesh.addEventListener('removed', () => laid.delete(tables)); }
      return mesh;
    },
  };
};
export default open;
