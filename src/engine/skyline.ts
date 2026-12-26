import * as THREE from 'three';
import crowns from './crowns.json';
import { boardOf, Lit, Sparks, type P3, type Shine, type Sign } from './lit';

/**
 * What makes the towers opposite Marina Bay Sands easy to tell apart after dark: red floors on the Ocean Financial Centre,
 * the stepped red crown of Republic Plaza, white lines on OUE Bayfront and the Maybank Tower, lit names, and the lamps of the
 * waterfront below. Outlines are those of the drawn buildings (pipeline/crowns.py). Which lights there are, their colours and
 * where they sit follow photographs taken from the promenade at dusk; sizes are by eye.
 */
type Ring = [number, number][];
const EYE = [2790, -8330], AT = { x: 2200, y: -8500 };
type Tower = keyof typeof crowns;
interface Edge { a: [number, number]; b: [number, number]; d: number; out: [number, number]; /** How squarely it faces the bay, 1 at most. */ to: number }

export function skyline(land: (x: number, y: number) => number) {
  const lit = new Lit(), lamps = new Sparks(), home = land(AT.x, AT.y);
  /** The outline in local axes, x east and z south, clockwise from above, and how much higher its ground is. */
  const tower = (id: Tower) => {
    const { top, ring } = crowns[id], p: Ring = [], n = ring.length / 2;
    let area = 0, cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; p.push([ring[i * 2] - AT.x, -(ring[i * 2 + 1] - AT.y)]); area += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1]; cx += ring[i * 2] / n; cy += ring[i * 2 + 1] / n; }
    if (area < 0) p.reverse();
    const see = [EYE[0] - cx, -(EYE[1] - cy)], far = Math.hypot(see[0], see[1]);
    const edges: Edge[] = p.map((a, i) => { const b = p[(i + 1) % n], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-3, out: [number, number] = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d]; return { a, b, d, out, to: (out[0] * see[0] + out[1] * see[1]) / far }; });
    return { top: top + land(cx, cy) - home, base: land(cx, cy) - home, edges, x: cx - AT.x, z: AT.y - cy };
  };
  const on = (e: Edge, s: number, y: number, o: number): P3 => [e.a[0] + ((e.b[0] - e.a[0]) * s) / e.d + e.out[0] * o, y, e.a[1] + ((e.b[1] - e.a[1]) * s) / e.d + e.out[1] * o];
  const flat = (e: Edge): P3 => [e.out[0], 0, e.out[1]];
  /** A flat strip on a wall, from s0 to s1 along it. */
  const strip = (e: Edge, s0: number, s1: number, y0: number, y1: number, color: string, shine: Shine | Shine[], o = 0.35) => lit.quad([on(e, s0, y0, o), on(e, s1, y0, o), on(e, s1, y1, o), on(e, s0, y1, o)], flat(e), color, shine);
  /** A line of light all round the tower. */
  const round = (edges: Edge[], y: number, high: number, color: string, shine: Shine, o = 0.35) => { for (const e of edges) strip(e, -o * 0.4, e.d + o * 0.4, y, y + high, color, shine, o); };
  const line = (a: P3, b: P3, e: Edge, wide: number, shine: Shine) => { const w = wide / 2; lit.quad([[a[0], a[1], a[2]], [a[0] + ((e.b[0] - e.a[0]) / e.d) * w * 2, a[1], a[2] + ((e.b[1] - e.a[1]) / e.d) * w * 2], [b[0] + ((e.b[0] - e.a[0]) / e.d) * w * 2, b[1], b[2] + ((e.b[1] - e.a[1]) / e.d) * w * 2], b], flat(e), '#e9edf2', shine); };
  /** The wall that shows most from the promenade. */
  const front = (edges: Edge[]) => edges.reduce((a, b) => (b.d * Math.max(0, b.to) > a.d * Math.max(0, a.to) ? b : a));
  /** A name on a wall, never wider than the wall. `at` is where its middle goes, from 0 to 1. */
  const board = (e: Edge, sign: Sign, y: number, high: number, at = 0.5, power = 1.2, off = 0.6) => { const h = Math.min(high, (e.d * 0.92) / boardOf(sign)), w = (h * boardOf(sign)) / 2 + e.d * 0.03; lit.sign(sign, on(e, Math.min(e.d - w, Math.max(w, e.d * at)), y, off), e.out, h, power); };
  const name = (edges: Edge[], ...rest: [Sign, number, number, number?, number?, number?]) => board(front(edges), ...rest);
  const hash = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5; return s - Math.floor(s); };

  const ocean = tower('ocean');
  for (let y = ocean.base + 9, i = 0; y < ocean.top - 2; y += 4.2, i++) round(ocean.edges, y, 0.9, '#b9bec0', { hue: '#ff1c22', power: y > ocean.top - 34 ? 0.35 : 0.8 + 0.3 * hash(i, 1) }, 0.45);

  // Republic Plaza ends in three steps, each lined in red
  const plaza = tower('republic');
  for (let k = 0; k < 4; k++) {
    const s = 1.01 - k * 0.09, y = plaza.top - 0.4 + k * 3.4, p = plaza.edges.map((e): [number, number] => [plaza.x + (e.a[0] - plaza.x) * s, plaza.z + (e.a[1] - plaza.z) * s]);
    if (k) p.forEach((a, i) => { const b = p[(i + 1) % p.length], out: P3 = [-(b[1] - a[1]), 0, b[0] - a[0]]; lit.quad([[a[0], y - 3.4, a[1]], [b[0], y - 3.4, b[1]], [b[0], y, b[1]], [a[0], y, a[1]]], out, '#8a8580', [{ hue: '#ff1a26', power: 0.55 }, { hue: '#ff1a26', power: 0.55 }, { hue: '#ff2a34', power: 1.25 }, { hue: '#ff2a34', power: 1.25 }]); });
    if (k === 3) for (let i = 1; i + 1 < p.length; i++) lit.quad([[p[0][0], y, p[0][1]], [p[i][0], y, p[i][1]], [p[i + 1][0], y, p[i + 1][1]], [p[i + 1][0], y, p[i + 1][1]]], [0, 1, 0], '#77736e', { hue: '#ff1a26', power: 0.4 });
  }

  const oue = tower('bayfront');
  for (let y = oue.base + 15; y < oue.top - 6; y += 5.2) round(oue.edges, y, 0.5, '#d8dad8', { hue: '#fff1d6', power: 1.5 });
  round(oue.edges, oue.top - 0.8, 0.7, '#d8dad8', { hue: '#fff1d6', power: 1.7 });

  // CapitaGreen catches the wind with a red funnel on its roof
  const green = tower('capitagreen'), M = 12;
  for (const [turn, tall] of [[-0.9, 15], [1.5, 12]]) for (let i = 0; i < M; i++) {
    const a = turn + (i / M) * 2.6, b = turn + ((i + 1) / M) * 2.6, at = (w: number, r: number, y: number): P3 => [green.x + Math.cos(w) * r, green.top + y, green.z + Math.sin(w) * r];
    for (const [r0, y0, r1, y1] of [[4, 0, 6, 0.45], [6, 0.45, 12, 1]]) lit.quad([at(a, r0, y0 * tall), at(b, r0, y0 * tall), at(b, r1, y1 * tall), at(a, r1, y1 * tall)], [Math.cos(a), -0.4, Math.sin(a)], '#a8323c', { hue: '#d8303a', power: 0.3 });
  }
  name(green.edges, 'capitaland', green.top - 6, 7, 0.5, 0.9);

  // 16 Collyer Quay: pale ledges round every floor, and a mast
  const quay16 = tower('collyer16');
  for (let y = quay16.base + 24; y < quay16.top; y += 7.8) round(quay16.edges, y, 0.7, '#c3c7ca', { hue: '#8e9aa8', power: 0.09 }, 0.5);
  { const [x, z] = quay16.edges.reduce((a, e) => (e.a[0] + e.a[1] > a[0] + a[1] ? e.a : a), quay16.edges[0].a), y = quay16.top; lit.rod([[x, y - 8, z], [x, y + 12, z], [x, y + 30, z]], 0.7, 0.2, '#8d9296', undefined, 5); lamps.add([x, y + 30, z], { hue: '#ff3a30', power: 1.6 }, 4); }

  const spring = tower('capitaspring'); name(spring.edges, 'jpmorgan', spring.top - 16, 6.5, 0.7);
  round(spring.edges, spring.top - 0.6, 0.6, '#d5d8d8', { hue: '#e8f0ff', power: 0.35 });
  const raffles = tower('raffles1');
  round(raffles.edges, raffles.top - 1.1, 1.1, '#e7e8e6', { hue: '#f6ffd8', power: 1.7 });
  const guoco = tower('collyer20'); name(guoco.edges, 'guocoland', guoco.top - 9.5, 4.6, 0.3);

  // The Maybank Tower: two bright lines lean across its front, and level ones run round the rest
  const may = tower('maybank'), face = front(may.edges), white: Shine = { hue: '#e6ecff', power: 1.7 }, high = may.top - may.base;
  const lean = (f: number) => face.d * (0.06 + 0.3 * (1 - f) ** 0.75), STEPS = 12, side = face.d * 0.93;
  for (let k = 0; k < STEPS; k++) { const f = k / STEPS, g = (k + 1) / STEPS, y0 = may.base + 22 + (high - 23) * f, y1 = may.base + 22 + (high - 23) * g; line(on(face, lean(f), y0, 0.5), on(face, lean(g), y1, 0.5), face, 0.55, white); line(on(face, side, y0, 0.5), on(face, side, y1, 0.5), face, 0.55, white); }
  for (let y = may.base + 22, i = 0; y < may.top - 14; y += 6.6, i++) { const f = (y - may.base - 22) / (high - 23); for (const e of may.edges) if (e !== face) strip(e, 0, e.d, y, y + 0.4, '#dfe3e8', white); strip(face, 0, lean(f), y, y + 0.4, '#dfe3e8', white, 0.45); strip(face, side, face.d, y, y + 0.4, '#dfe3e8', white, 0.45); }
  round(may.edges, may.top - 0.5, 0.5, '#dfe3e8', { hue: '#d8ffe0', power: 1.2 });
  name(may.edges, 'maybank', may.top - 15, 5.4, 0.52, 1.5);
  // Beside it the Bank of China shows a blank wall washed in pale light
  const boc = tower('boc'), wash = front(boc.edges);
  strip(wash, 0, wash.d, boc.base + 24, boc.top - 3, '#d9d6c8', [{ hue: '#f4f2b8', power: 0.95 }, { hue: '#f4f2b8', power: 0.95 }, { hue: '#ecefc4', power: 0.3 }, { hue: '#ecefc4', power: 0.3 }], 0.25);
  board(wash, 'boc', boc.top - 6, 4.5);

  // UOB Plaza is floodlit in gold from its setbacks
  for (const [id, from] of [['uoblow', 0.45], ['uobmid', 0.86], ['uob', 0.965]] as const) {
    const t = tower(id), y0 = t.base + (t.top - t.base) * from;
    for (const e of t.edges) if (e.d > 3 && e.to > -0.3) { const n = Math.max(2, Math.round(e.d / 3.4)); for (let i = 0; i <= n; i++) { const s = Math.min(e.d - 0.7, (i / n) * e.d); strip(e, s, s + 0.7, y0, t.top - 1, '#b9a582', [{ hue: '#ffb03c', power: 1.05 }, { hue: '#ffb03c', power: 1.05 }, { hue: '#ffb03c', power: 0.1 }, { hue: '#ffb03c', power: 0.1 }], 0.3); } }
  }
  const uob = tower('uobmid'); name(uob.edges, 'uob', uob.top - 7, 8, 0.5, 1.3, 3.4);

  // The Sail: a red line down the edge of each blade, under a pink light
  for (const id of ['sail1', 'sail2'] as const) {
    const t = tower(id), e = t.edges.filter((q) => q.to > -0.2).reduce((a, q) => (q.a[0] - q.a[1] < a.a[0] - a.a[1] ? a : q)), hue = id === 'sail1' ? '#ff1e30' : '#ffd8dc';
    strip(e, 0, 0.9, t.base + 12, t.top, '#c9c4c4', { hue, power: 1.5 }, 0.5); strip(e, 0.9, Math.min(e.d, 7.5), t.top - 9, t.top - 1, '#b9a9b0', { hue: '#ff2a6c', power: 1 }, 0.4);
  }
  const north = tower('quay'); { const e = front(north.edges); strip(e, e.d - 3.4, e.d, north.top - 13, north.top, '#c7cfb0', { hue: '#c8f03a', power: 1 }, 0.4); round(north.edges, north.top - 0.5, 0.5, '#c7cfb0', { hue: '#f2ffc0', power: 0.5 }); }
  const ntuc = tower('ntuc'); { const e = front(ntuc.edges); strip(e, 0, 1.6, ntuc.top - 42, ntuc.top - 2, '#8a86a8', { hue: '#6a4aff', power: 1.2 }); strip(e, 1.6, 5.4, ntuc.top - 14, ntuc.top - 3, '#a08088', { hue: '#ff1c3c', power: 1.2 }); strip(e, e.d - 7, e.d - 2, ntuc.top - 16, ntuc.top - 4, '#a08080', { hue: '#ff1418', power: 1 }); }
  name(tower('mbfc1').edges, 'chartered', tower('mbfc1').top - 14, 7.5, 0.55); name(tower('mbfc2').edges, 'hsbc', tower('mbfc2').top - 10, 8.5, 0.55); name(tower('mbfc3').edges, 'dbs', tower('mbfc3').top - 9, 9, 0.5);

  // Along the water: strings of light on the Fullerton Bay Hotel, the golden roof of Clifford Pier, a ribbed pavilion, lamps
  const gold: Shine = { hue: '#ffbe55', power: 1.6 }, hotel = tower('bayhotel');
  for (const e of hotel.edges) if (e.to > 0.35) for (let s = 1.5; s < e.d - 1; s += 3.1) strip(e, s, s + 0.28, hotel.base + 5, hotel.top - 2.5, '#d9cba6', gold, 0.5);
  round(hotel.edges, hotel.top - 1, 0.35, '#d9cba6', { hue: '#ffbe55', power: 1 });
  const pier = tower('clifford'), px = pier.edges.map((e) => e.a[0]), east = Math.max(...px), long = 34, half = 15;
  { const y = pier.top, r = y + 6.5, z = pier.z, w = east - long, tent: Shine = { hue: '#ffae3e', power: 0.75 };
    lit.quad([[east, y, z - half], [east, y, z + half], [east, r, z], [east, r, z]], [1, 0, 0], '#e9dfc6', { hue: '#ffbf5a', power: 1.25 });
    for (const s of [-1, 1]) { lit.quad([[w, y, z + s * half], [east, y, z + s * half], [east, r, z], [w, r, z]], [0, 1, s * 0.5], '#d9b98a', tent); lit.rod([[east + 0.1, y, z + s * half], [east + 0.1, r, z]], 0.18, 0.18, '#fff2d0', () => ({ hue: '#ffe2a0', power: 2 })); }
    for (const e of pier.edges) if (e.to > 0.4 && e.d > 4) strip(e, 0, e.d, pier.base + 0.8, pier.top - 1.2, '#cdbf9f', { hue: '#ffb24a', power: 0.3 }, 0.3); }
  const dome = tower('pavilion');
  for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; lit.rod([0, 0.35, 0.7, 1, 1.3, 1.5].map((w): P3 => [dome.x + Math.cos(a) * 12.4 * Math.cos(w), dome.top - 3 + 9 * Math.sin(w), dome.z + Math.sin(a) * 12.4 * Math.cos(w)]), 0.13, 0.13, '#e7dfca', () => ({ hue: '#ffd27a', power: 1.5 })); }
  const quayside: Ring[] = [[[2349, -8139], [2296, -8290]], [[2295, -8378], [2294, -8429]], [[2286, -8462], [2281, -8573]], [[2364, -8599], [2382, -8674], [2400, -8686], [2373, -8736], [2445, -8778]]];
  for (const way of quayside) for (let i = 0; i + 1 < way.length; i++) {
    const [a, b] = [way[i], way[i + 1]], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(d / 7);
    for (let k = 0; k < n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n - 1.5, y = a[1] + ((b[1] - a[1]) * k) / n, h = Math.max(0, land(x, y)) - home; lamps.add([x - AT.x, h + 1.1, AT.y - y], { hue: '#ffc069', power: 1.5 }, 2); if (hash(k, i) < 0.6) lamps.add([x - AT.x - 5 - 5 * hash(k, 3), h + 3 + 2.5 * hash(k, 4), AT.y - y], { hue: '#ffb04a', power: 1.2 }, 2.2); }
  }

  const g = new THREE.Group().add(lit.mesh(), lamps.points());
  g.position.set(AT.x, 0, -AT.y);
  Object.assign(g.userData, { landmark: 'skyline', land: home });
  return g;
}
