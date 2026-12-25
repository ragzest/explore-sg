import earcut from 'earcut';
import { Builder, built, type Uv } from '../build';
import type { Sections } from '../../data/schema';
import type { Open, Spot } from '../types';
import { FLOORS, UV, atlas } from './atlas';
import { KIT, Pen, SCHEMES, across, fence, goal, hoop } from './kit';

/** Playgrounds with their rubber floors, ball courts with their lines and nets, and fitness areas. Kinds are numbered in pipeline/city/play.py. */
const UNIT = 0.05, FLOOR = 0, COURT = 10, EQUIPMENT = 30, SIZE = 8;
/** Lines of each kind of court, in metres, across and along, and their place in the picture. */
const COURTS: { is: 'tennis' | 'basket' | 'half' | 'badminton' | 'volley' | 'futsal'; w: number; l: number; uv: Uv; rim: string[] }[] = [
  { is: 'tennis', w: 10.97, l: 23.77, uv: UV.tennis, rim: ['#6a9279', '#6a9279', '#a87668'] },
  { is: 'basket', w: 15, l: 28, uv: UV.basket, rim: ['#b07a69', '#6b8ca8', '#5f8a74'] },
  { is: 'half', w: 15, l: 14, uv: [UV.basket[0], UV.basket[1], (UV.basket[0] + UV.basket[2]) / 2, UV.basket[3]], rim: ['#b07a69', '#6b8ca8', '#5f8a74'] },
  { is: 'badminton', w: 6.1, l: 13.4, uv: UV.badminton, rim: ['#b07a69', '#7f8a88', '#5a8f74'] },
  { is: 'volley', w: 9, l: 18, uv: UV.volley, rim: ['#6a9279', '#6b8ca8'] },
  { is: 'futsal', w: 20, l: 38, uv: UV.futsal, rim: ['#6b9170', '#6b8ca8'] },
];

type P2 = [number, number];
/** The part of a polygon on one side of a line along an axis. */
function clip(p: P2[], axis: 0 | 1, at: number, keep: 1 | -1) {
  const out: P2[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], da = (a[axis] - at) * keep, db = (b[axis] - at) * keep;
    if (da >= 0) out.push(a);
    if (da > 0 !== db > 0 && da !== db) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  return out;
}

/** A floor inside an outline, cut along a grid so that the picture repeats, mirrored each time, and the floor follows the land. */
function ground(b: Builder, ring: P2[], uv: Uv, far: boolean) {
  const t = earcut(ring.flat()), top = 0.05;
  for (let i = 0; i < t.length; i += 3) {
    const tri = [ring[t[i]], ring[t[i + 1]], ring[t[i + 2]]], xs = tri.map((p) => p[0]), ys = tri.map((p) => p[1]);
    for (let gx = Math.floor(Math.min(...xs) / SIZE); gx * SIZE < Math.max(...xs); gx++) for (let gy = Math.floor(Math.min(...ys) / SIZE); gy * SIZE < Math.max(...ys); gy++) {
      let p = clip(clip(tri, 0, gx * SIZE, 1), 0, (gx + 1) * SIZE, -1); p = clip(clip(p, 1, gy * SIZE, 1), 1, (gy + 1) * SIZE, -1);
      const map = ([x, y]: P2): P2 => { const u = x / SIZE - gx, v = y / SIZE - gy; return [uv[0] + (uv[2] - uv[0]) * (gx & 1 ? 1 - u : u), uv[1] + (uv[3] - uv[1]) * (gy & 1 ? 1 - v : v)]; };
      for (let k = 2; k < p.length; k++) b.tri([...p[0], top], [...p[k - 1], top], [...p[k], top], [0, 0, 1], [map(p[0]), map(p[k - 1]), map(p[k])], true);
    }
  }
  if (far) return;
  b.paint('#b7b3a9'); // a concrete edge around it, the outline runs against the clock
  const n = ring.length, side = ring.map((p, i): P2 => { const q = ring[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, (p[0] - q[0]) / l]; });
  // Corners are cut at the half angle, so that the pieces meet
  const outer = ring.map((p, i): P2 => { const a = side[(i + n - 1) % n], c = side[i], k = 0.12 / Math.max(0.35, 1 + a[0] * c[0] + a[1] * c[1]); return [p[0] + (a[0] + c[0]) * k, p[1] + (a[1] + c[1]) * k]; });
  ring.forEach((p, i) => {
    const j = (i + 1) % n, o = side[i], m = Math.ceil(Math.hypot(ring[j][0] - p[0], ring[j][1] - p[1]) / 8);
    const at = (a: P2, c: P2, k: number, z: number) => [a[0] + ((c[0] - a[0]) * k) / m, a[1] + ((c[1] - a[1]) * k) / m, z] as const, I = (k: number, z: number) => at(p, ring[j], k, z), O = (k: number, z: number) => at(outer[i], outer[j], k, z);
    for (let k = 0; k < m; k++) { b.quad(I(k, 0.09), I(k + 1, 0.09), O(k + 1, 0.09), O(k, 0.09), [0, 0, 1], undefined, true); b.quad(O(k, 0), O(k + 1, 0), O(k + 1, 0.09), O(k, 0.09), [o[0], o[1], 0], undefined, true); b.quad(I(k, 0), I(k + 1, 0), I(k + 1, 0.09), I(k, 0.09), [-o[0], -o[1], 0], undefined, true); }
  });
}

function court(p: Pen, s: Spot, tile: Sections) {
  const c = COURTS[Math.min(s.kind - COURT, 5)], plain = s.kind === COURT + 6, w = tile.c_a[s.i] * UNIT, l = tile.c_b[s.i] * UNIT, side = tile.c_side[s.i], fit = Math.min(1, w / c.w, l / c.l);
  const free = c.is === 'futsal', cw = free ? Math.min(c.w, w - 0.3) : c.w * fit, cl = free ? Math.min(c.l, l - 0.3) : c.l * fit, n = Math.abs(Math.round(s.x * 3 + s.y * 7));
  const flat = (u0: number, u1: number, v0: number, v1: number, uv: Uv) => {
    const k = Math.max(1, Math.ceil((v1 - v0) / 7)), z = 0.05;
    for (let i = 0; i < k; i++) { const a = v0 + ((v1 - v0) * i) / k, b = v0 + ((v1 - v0) * (i + 1)) / k, m = (t: number) => uv[0] + ((uv[2] - uv[0]) * t) / k; p.b.quad(p.p([u1, a, z]), p.p([u1, b, z]), p.p([u0, b, z]), p.p([u0, a, z]), [0, 0, 1], [m(i), uv[1], m(i + 1), uv[3]], true); }
  };
  const x = cw / 2, y = cl / 2, X = w / 2, Y = l / 2;
  if (plain) { p.b.paint(['#7f9a86', '#9a8579', '#8f9291'][n % 3]); flat(-X, X, -Y, Y, UV.worn); return; } // nothing is recorded but a hard court
  p.b.paint('#ffffff'); flat(-x, x, -y, y, c.uv);
  p.b.paint(c.rim[n % c.rim.length]); if (X - x > 0.03) { flat(-X, -x, -Y, Y, UV.worn); flat(x, X, -Y, Y, UV.worn); } if (Y - y > 0.03) { flat(-x, x, -Y, -y, UV.worn); flat(-x, x, y, Y, UV.worn); }
  if (c.is === 'basket' || c.is === 'half') { hoop(p, -1, y, Y - 0.2); if (c.is === 'basket') hoop(p, 1, y, Y - 0.2); }
  else if (c.is === 'futsal') { for (const e of [-1, 1]) goal(p, e, Math.min(y, Y - 1.1)); }
  else across(p, c.is, Math.min(w - 0.3, cw + (c.is === 'tennis' ? 1.8 : 0.3)), c.is !== 'badminton' || n % 3 === 0);
  if (c.is === 'tennis' || free) {
    const i = X - 0.08, j = Y - 0.08;
    if (side & 1) fence(p, [-i, -j], [-i, j], true); if (side & 2) fence(p, [i, -j], [i, j], !(side & 1)); if (side & 4) fence(p, [-i, -j], [i, -j], !(side & 3)); if (side & 8) fence(p, [-i, j], [i, j], false);
  }
}

let skin: Promise<ReturnType<typeof built>> | undefined;
const open: Open = (city) => {
  let outlines: Promise<{ xy: ArrayLike<number>; start: Uint32Array; n: ArrayLike<number> }> | undefined;
  return {
    // From the street, buildings and trees hide whatever is farther away. From above, courts show
    get rings() { return city.riding ? [130, 330] : [160, 900]; },
    async block(spots, tile, lod) {
      const o = await (outlines ??= city.load('floors.bin').then((s) => { const start = new Uint32Array(s.f_n.length); for (let i = 1; i < start.length; i++) start[i] = start[i - 1] + s.f_n[i - 1]; return { xy: s.f_xy, start, n: s.f_n }; }));
      const material = await (skin ??= atlas().then(built));
      const b = new Builder(spots[0].x, spots[0].y), p = new Pen(b, lod > 0);
      let since = performance.now();
      for (const s of spots) {
        // A few milliseconds at a time, so that no frame waits for a whole block
        if (performance.now() - since > 5) { await new Promise((go) => setTimeout(go)); since = performance.now(); }
        const heading = (tile.c_dir[s.i] / 65536) * Math.PI * 2; p.at(s.x, s.y, heading);
        if (s.kind === FLOOR) {
          const f = tile.c_a[s.i], look = tile.c_b[s.i], ring = Array.from({ length: o.n[f] }, (_, k): P2 => [s.x + o.xy[(o.start[f] + k) * 2] * UNIT, s.y + o.xy[(o.start[f] + k) * 2 + 1] * UNIT]);
          b.paint('#ffffff'); ground(b, ring, FLOORS[look === 15 ? 4 : look > 5 ? 3 : look % 4], lod > 0);
        } else if (s.kind >= EQUIPMENT) KIT[s.kind - EQUIPMENT](p, SCHEMES[tile.c_a[s.i] % SCHEMES.length], Math.abs(Math.round(s.x * 5 + s.y * 3)));
        else court(p, s, tile);
      }
      await new Promise((go) => setTimeout(go));
      const m = b.mesh(material, lod === 0); m.userData.solids.push(...p.solids);
      return m;
    },
  };
};
export default open;
