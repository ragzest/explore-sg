import * as THREE from 'three';
import { U } from '../../engine/materials';
import type { Sections } from '../../data/schema';
import { along } from '../../engine/spill';
import { Builder } from '../build';
import { glow } from '../glow';
import { guests, type Guest } from '../people/guests';
import type { Open } from '../types';
import { COOKED, FLOOR, FRESH, SHUT, TABLE, YARD, core, diners, furnish, halls, items, name, overhead, place, seatingOf, seen, shell, surfaces, upstairs, type Hall, type Item } from './hall';
import { skin } from './skin';
import { blocks, levelOf, upper, uppers } from './upper';

/** Hawker centres and wet markets: open halls in place of the mapped buildings. */
const STEP = 5;                    // milliseconds of work before the next frame may come in between
const SERVED = 45, COOKS = 24, QUEUES = 10, DINERS = 44, SELLERS = 26, BUYERS = 18;
const MOVED = 15;                  // metres after which the nearest people are picked again

const open: Open = async (city) => {
  const [s, up, material] = await Promise.all([city.load('halls.bin'), city.load('upper.bin'), skin()]), all = halls(s);
  // The hills are stretched evenly, so the highest point stays the highest
  for (const h of all) {
    let low = Infinity, high = -Infinity;
    for (const [u, v] of [...h.ring, [0, 0]]) { const p = place(h, u, v), g = city.ground(...p); if (g > high) { high = g; h.foot = p; } low = Math.min(low, g); }
    h.fall = (high - low) / (U.uLift.value || 1);
  }

  // ---- the roofs of all halls in one mesh. Where the inside is drawn, the dark core that stands for it folds away
  const far = new Builder(0, 0), ranges = all.map((h) => { far.at(...h.foot); shell(far, h); const from = far.size; core(far, h); return [from * 9, far.size * 9]; });
  const flat = (x: number, y: number) => city.ground(x, y) / (U.uLift.value || 1);
  const lined = uppers(up);
  for (const u of lined) { const middle = flat(...u.mid); upper(far, u, levelOf(u, flat) - middle, (x, y) => flat(x, y) - middle); }
  const root = far.mesh(material), at = root.geometry.getAttribute('position') as THREE.BufferAttribute, whole = (at.array as Float32Array).slice(), shown = new Map<number, number>();
  root.userData.solids = lined.flatMap(blocks); // the old outline already keeps vehicles out of everything else
  const inside = (ref: number, by: number) => {
    const before = shown.get(ref) ?? 0, now = before + by, [from, to] = ranges[ref];
    shown.set(ref, now);
    if ((before > 0) === (now > 0)) return;
    if (now > 0) at.array.fill(0, from, to); else at.array.set(whole.subarray(from, to), from);
    at.addUpdateRange(from, to - from); at.needsUpdate = true;
  };
  at.onUpload(() => at.clearUpdateRanges());

  const kept = new Map<number, { file: Sections; items: Item[] }>();
  const contents = async (h: Hall) => { let k = kept.get(h.ref); if (!k) { const file = await city.load(`hall${h.ref}.bin`); kept.set(h.ref, (k = { file, items: items(h, file) })); } return k; };

  // ---- people behind the counters and in front of them
  const people: Guest[] = [], outside = new WeakSet<Guest>();
  let serving = -1, from = [0, 0];
  const serve = (h: Hall, list: Item[]) => {
    people.length = 0;
    const { x, y } = city.focus, near = list.map((t) => ({ t, d: Math.hypot(t.x - x, t.y - y) })).sort((a, b) => a.d - b.d).map((o) => o.t), open_ = near.filter((t) => t.kind === COOKED && t.seed >= SHUT), fresh = near.filter((t) => t.kind === FRESH);
    from = [x, y];
    const add = (t: Item, right: number, out: number, turn: number, id: number) => {
      const f = [Math.sin(t.face), Math.cos(t.face)];
      const x = t.x + f[1] * right + f[0] * out, y = t.y - f[0] * right + f[1] * out;
      people.push({ id: (t.seed * id) % 1, x, y, up: city.ground(x, y) + FLOOR, heading: t.face + turn, speed: 0 });
    };
    open_.slice(0, COOKS).forEach((t) => add(t, (t.seed * 13) % 1 - 0.5, 0.15, 0, 7.3));
    open_.filter((t) => (t.seed * 7) % 1 < 0.4).slice(0, QUEUES).forEach((t) => { add(t, 0.1, 1.72, Math.PI, 5.1); if ((t.seed * 17) % 1 < 0.5) add(t, 0.85, 1.75, Math.PI + 0.3, 3.7); });
    // In the market somebody stands behind most slabs, and some have a customer beyond the boxes on the floor
    fresh.filter((t) => (t.seed * 7) % 1 < 0.6).slice(0, SELLERS).forEach((t) => add(t, (t.seed * 13) % 1 - 0.5, -0.95, 0, 7.3));
    fresh.filter((t) => (t.seed * 19) % 1 < 0.4).slice(0, BUYERS).forEach((t) => { add(t, 0.45, 1.5, Math.PI - 0.2, 5.1); if ((t.seed * 17) % 1 < 0.3) add(t, -0.35, 1.55, Math.PI + 0.2, 3.7); });
    const served = people.length;
    for (const t of near) { if (t.kind === TABLE) people.push(...diners(t, city.ground(t.x, t.y) + FLOOR, seatingOf(h))); else if (t.kind === YARD) for (const g of diners(t, city.ground(t.x, t.y))) { outside.add(g); people.push(g); } if (people.length >= served + DINERS) break; }
  };
  let wait = 0;
  const reach = all.map((h) => Math.max(...h.ring.map((p) => Math.hypot(...p)))); // from the middle to the farthest corner
  const tick = (dt: number) => {
    if ((wait -= dt) > 0) return;
    wait = 0.5;
    const { x, y } = city.focus;
    let best: Hall | undefined, d = SERVED;
    if (city.riding) for (const h of all) { const e = Math.hypot(h.mid[0] - x, h.mid[1] - y) - reach[h.ref]; if (e < d && kept.has(h.ref) && (shown.get(h.ref) ?? 0) > 0) { d = e; best = h; } }
    if ((best?.ref ?? -1) === serving && Math.hypot(x - from[0], y - from[1]) < MOVED) {
      for (const g of people) g.up = city.ground(g.x, g.y) + (outside.has(g) ? 0 : FLOOR); // the land rises when a trip begins
      return;
    }
    serving = best?.ref ?? -1;
    if (!best) { people.length = 0; guests.delete('hawkers'); return; }
    serve(best, kept.get(best.ref)!.items);
    guests.set('hawkers', people);
  };

  return {
    rings: [90, 300],
    root, tick,
    async block(spots, tile, lod) {
      const b = new Builder(spots[0].x, spots[0].y), refs = spots.map((spot) => tile.p_ref[spot.i]);
      let since = performance.now();
      const breathe = async () => { if (performance.now() - since > STEP) { await new Promise((ok) => setTimeout(ok)); since = performance.now(); } };
      for (const ref of refs) {
        const h = all[ref], { file, items: list } = await contents(h), near = !lod;
        since = performance.now();
        b.at(...h.foot);
        surfaces(b, h, file, near); name(b, h, file); upstairs(b, h);
        await breathe();
        for (let i = 0; i < list.length; i++) { furnish(b, h, list[i], near && seen(h, list[i])); if (i % 8 === 7) await breathe(); }
        if (near) overhead(b, h, list.filter((t) => t.kind === TABLE));
        await breathe();
      }
      const mesh = b.mesh(material);
      glow(mesh, city, refs.flatMap((r) => along(all[r].ring.flatMap(([u, v]) => place(all[r], u, v)), all[r].ring.length)), 0.7);
      mesh.addEventListener('added', () => refs.forEach((r) => inside(r, 1)));
      mesh.addEventListener('removed', () => refs.forEach((r) => inside(r, -1)));
      return mesh;
    },
  };
};
export default open;
