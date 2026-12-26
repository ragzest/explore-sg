import type { Sections } from '../data/schema';
import type { Decks } from './decks';
import { Buf, dense, type Mesh } from './geometry';
import { iconSize, isStreetName } from './sign-sizes';
import type { Terrain } from './terrain';

const SCALE = 1 / 40;

/** Things placed many times: x, height of their foot above the sea, z and heading, then whatever `more` holds. */
export interface Spots { at: Float32Array; more: Float32Array; n: number }
class List {
  a: number[] = []; b: number[] = [];
  add(x: number, y: number, z: number, turn: number, ...more: number[]) { this.a.push(x, y, z, turn); this.b.push(...more); }
  done(): Spots { return { at: Float32Array.from(this.a), more: Float32Array.from(this.b), n: this.a.length / 4 }; }
}

/** Everything that stands beside the road in one tile, relative to its centre (ox, oy). */
export function buildRoadside(s: Sections, land: Terrain, decks: Decks, ox: number, oy: number) {
  const ground = (x: number, y: number) => land.at(x, y);
  /** Foot of something at a point: on the ground, or on the flyover it was matched to. */
  const foot = (x: number, y: number, up: number) => (up ? decks.top(x + ox, y + oy, 0, 0, 1, ground) : null) ?? land.at(x + ox, y + oy);
  const lamps = [new List(), new List(), new List()], pools = new List(), deckPools = new List(), posts = new List(), arms = new List(), heads = new List(), signs = new List(), plates = new List(), words = new List(), deckWords = new List();

  for (let i = 0; i < s.l_turn.length; i++) {
    const x = s.l_xy[i * 2] * SCALE, y = s.l_xy[i * 2 + 1] * SCALE, t = s.l_turn[i] / 1000, z = foot(x, y, s.l_up[i]), kind = s.l_kind[i];
    lamps[kind].add(x, z, -y, t);
    const reach = kind ? 2.2 : 1.1, size = kind ? 16 : 11;
    for (const side of kind === 2 ? [1, -1] : [1]) (s.l_up[i] ? deckPools : pools).add(x + Math.sin(t) * reach * side, z, -(y + Math.cos(t) * reach * side), t, size);
  }

  // Lights on one post are stacked: vehicles above pedestrians
  const stack = new Map<string, number>();
  for (let i = 0; i < s.s_turn.length; i++) {
    const x = s.s_xy[i * 2] * SCALE, y = s.s_xy[i * 2 + 1] * SCALE, t = s.s_turn[i] / 1000, kind = s.s_kind[i], z = foot(x, y, s.s_up[i]);
    let high = kind === 2 ? 5.5 : kind === 1 ? 2.1 : 2.75;
    if (kind === 4) high = 2.9;
    if (kind === 2) {
      const bx = s.s_base[i * 2] * SCALE, by = s.s_base[i * 2 + 1] * SCALE, dx = bx - x, dy = by - y, l = Math.hypot(dx, dy);
      const b = foot(bx, by, s.s_up[i]);
      posts.add(bx, b, -by, 0, 0.09, z - b + high + 0.75);
      if (l > 0.3) arms.add(x, z + high + 0.65, -y, Math.atan2(dx, dy), l);
    } else {
      const key = `${Math.round(x * 1.5)},${Math.round(y * 1.5)},${kind === 1 ? 1 : 0},${Math.round(t)}`, n = stack.get(key) ?? 0;
      stack.set(key, n + 1);
      posts.add(x, z, -y, 0, 0.055, high + 0.9);
      if (kind === 3 && n) { heads.add(x + Math.cos(t) * 0.34 * n, z + high, -(y - Math.sin(t) * 0.34 * n), t, kind, s.s_phase[i], s.s_group[i]); continue; }
    }
    heads.add(x, z + high, -y, t, kind, s.s_phase[i], s.s_group[i]);
  }

  for (let i = 0; i < s.i_turn.length; i++) {
    const code = s.i_code[i], x = s.i_xy[i * 2] * SCALE, y = s.i_xy[i * 2 + 1] * SCALE, t = s.i_turn[i] / 1000, z = foot(x, y, s.i_up[i]);
    const named = isStreetName(code);
    if (named && !s.i_name[i]) continue;
    const [w, h, low] = named ? [1.5, 0.22, 2.35] : iconSize(code), high = low + (named ? s.i_slot[i] * 0.3 : s.i_slot[i] * (h + 0.05));
    const hang = s.i_hang[i];
    if (hang) {
      // Over the road: under the flyover, footbridge or gantry it was surveyed at, or on an arm from a post at the kerb
      if (hang === 2) {
        const bx = s.i_base[i * 2] * SCALE, by = s.i_base[i * 2 + 1] * SCALE, dx = bx - x, dy = by - y, b = foot(bx, by, s.i_up[i]);
        posts.add(bx, b, -by, 0, 0.09, z - b + 5.3 + h);
        arms.add(x, z + 5.2 + h, -y, Math.atan2(dx, dy), Math.max(0.3, Math.hypot(dx, dy)));
      }
      signs.add(x, z + 5 + h / 2, -y, t, w, h, code);
      continue;
    }
    posts.add(x, z, -y, 0, 0.032, high + h * 0.9);
    // Clear of the post, on the side that faces the reader
    const fx = x + Math.sin(t) * 0.045, fy = y + Math.cos(t) * 0.045;
    if (named) for (const a of [t, t + Math.PI]) plates.add(x + Math.sin(a) * 0.04, z + high + h / 2, -(y + Math.cos(a) * 0.04), a, w, h, s.i_name[i]);
    else signs.add(fx, z + high + h / 2, -fy, t, w, h, code);
  }

  const names = new TextDecoder().decode(s.names as Uint8Array).split('\n');
  for (let i = 0; i < s.w_turn.length; i++) {
    const x = s.w_xy[i * 2] * SCALE, y = s.w_xy[i * 2 + 1] * SCALE, text = names[s.w_name[i]];
    // Words of one phrase, such as PICK UP, follow each other closely and are painted smaller. Some words were surveyed twice
    const t = s.w_turn[i] / 1000, sin = Math.sin(t), cos = Math.cos(t);
    let long = 2.4, twice = false;
    for (let j = 0; j < s.w_turn.length; j++) {
      const dx = s.w_xy[j * 2] * SCALE - x, dy = s.w_xy[j * 2 + 1] * SCALE - y, along = Math.abs(dx * sin + dy * cos), across = Math.abs(dx * cos - dy * sin);
      if (j === i || along > 2.6 || across > 1.2) continue;
      if (along < 0.5) twice ||= j < i;
      else long = Math.min(long, along - 0.15);
    }
    if (twice) continue;
    (s.w_up[i] ? deckWords : words).add(x, foot(x, y, s.w_up[i]), -y, t, Math.min(2.7, 0.4 * text.length), long, s.w_name[i]);
  }
  return {
    lamps: lamps.map((l) => l.done()), pools: pools.done(), deckPools: deckPools.done(), posts: posts.done(), arms: arms.done(), heads: heads.done(),
    signs: signs.done(), plates: plates.done(), words: words.done(), deckWords: deckWords.done(), names, rails: rails(s, foot),
  };
}

/** Steel guard rails: a deep beam on posts two metres apart. */
function rails(s: Sections, foot: (x: number, y: number, up: number) => number): Mesh {
  const P = new Buf(new Float32Array(3 << 12)), N = new Buf(new Int8Array(4 << 12)), X = new Buf(new Uint32Array(6 << 12));
  let c = 0, v = 0;
  for (let i = 0; i < s.r_n.length; i++) {
    const raw: number[] = [];
    for (let k = s.r_n[i] * 2; k > 0; k--) raw.push(s.r_xy[c++] * SCALE);
    const xy = dense(raw, 2), z: number[] = [];
    for (let k = 0; k < xy.length / 2; k++) z.push(foot(xy[k * 2], xy[k * 2 + 1], s.r_up[i]));
    for (let k = 1; k < z.length; k++) {
      const ax = xy[k * 2 - 2], ay = xy[k * 2 - 1], bx = xy[k * 2], by = xy[k * 2 + 1], l = Math.hypot(bx - ax, by - ay);
      if (l < 0.05) continue;
      const nx = ((by - ay) / l), nz = ((bx - ax) / l);
      // Two ridges, as on a W-beam: the light falls differently on each half
      for (const [lo, hi, tilt] of [[0.46, 0.61, -50], [0.61, 0.76, 50]]) {
        P.push(ax, z[k - 1] + lo, -ay, bx, z[k] + lo, -by, bx, z[k] + hi, -by, ax, z[k - 1] + hi, -ay);
        for (let q = 0; q < 4; q++) N.push(nx * 110, tilt, nz * 110, 0);
        X.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4;
      }
      const tx = ((bx - ax) / l) * 0.05, ty = ((by - ay) / l) * 0.05;
      P.push(ax - tx, z[k - 1], -(ay - ty), ax + tx, z[k - 1], -(ay + ty), ax + tx, z[k - 1] + 0.72, -(ay + ty), ax - tx, z[k - 1] + 0.72, -(ay - ty));
      for (let q = 0; q < 4; q++) N.push(nx * 120, 0, nz * 120, 0);
      X.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4;
    }
  }
  return { position: P.done(), normal: N.done(), index: X.done() };
}
export type RoadsideData = ReturnType<typeof buildRoadside>;
