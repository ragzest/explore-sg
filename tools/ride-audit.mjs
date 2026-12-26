// Runs traffic and people for a while without drawing them, and fails when they break the rules under "Space" in
// docs/STANDARDS.md: off the asphalt, inside buildings, inside each other, over people, through a red light.
//   node tools/ride-audit.mjs [--seconds 120] [--list] [place...]
// The random numbers are fixed, so the same code and data give the same result. --list prints the worst spots.
// Not covered: how vehicles keep to bridges and tunnels, parked vehicles, and the user's own vehicle.
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createServer } from 'vite';

const PLACES = {
  Katong: [7977, -6074], Woodlands: [-5210, 8522], 'Little India': [2057, -5897], Orchard: [-60, -6300],
  Bugis: [2700, -6300], 'Toa Payoh': [1634, -2834], Tampines: [12451, -700], 'Raffles Quay': [2290, -8135],
};
/** Limits for all places together. When you fix something, lower its limit. Never raise one. */
const LIMITS = { offRoad: 1.2, inBuilding: 0.4, touching: 1, overPeople: 4, onRoad: 1.5, peopleInside: 0.2, red: 0.2 };
const LABELS = {
  offRoad: '% of vehicles over a quarter off the asphalt', inBuilding: '% of vehicles in a building', touching: 'pairs of vehicles inside each other, per 1000 vehicles',
  overPeople: 'vehicles over a person, per 10,000 vehicles', onRoad: '% of people on a footpath who stand on asphalt', peopleInside: '% of people in a building', red: '% of stop lines passed on red',
};
const REACH = 420, CELL = 0.25, WIDE = Math.round((REACH * 2) / CELL), TILE = 1500, STEP = 1 / 30, ASPHALT = 1, BUILT = 2, /* a block on columns, and the lifts under it */ OPEN = 4, LIFTS = 8;

const args = process.argv.slice(2), at = args.indexOf('--seconds'), seconds = at < 0 ? 120 : +args.splice(at, 2)[1];
const list = args.includes('--list'), only = args.filter((a) => a !== '--list');
const root = new URL('../', import.meta.url), pub = (p) => new URL(`public/${p}`, root);
const json = (p) => JSON.parse(readFileSync(pub(p), 'utf8'));

const server = await createServer({ root: root.pathname, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const load = (p) => server.ssrLoadModule(p);
const { Traffic, readLanes } = await load('/src/city/traffic/drive.ts'), { Network, F } = await load('/src/travel/network.ts');
const { parseContainer } = await load('/src/data/container.ts'), { signal, RED } = await load('/src/engine/signals.ts');
const { boxOf, coresOf, isHDB } = await load('/src/engine/solids.ts');
const { Decks } = await load('/src/engine/decks.ts');
const { Crowd, Paths, readPaths, K } = await load('/src/city/people/crowd.ts');
const read = (p) => { const b = gunzipSync(readFileSync(pub(p))); return parseContainer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

const decks = new Decks(read('data/decks.bin'));

// The table of vehicles stands in a file that needs a browser, so it is read as text
const table = readFileSync(new URL('src/city/traffic/index.ts', root), 'utf8').matchAll(/kind\('(\w+)', ([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)(?:, (\d))?\)/g);
const KINDS = [...table].map((m) => ({ name: m[1], share: +m[2], length: +m[3], width: +m[4], top: +m[5], least: +(m[6] ?? 6) }));
if (KINDS.length < 5) throw new Error('The table of vehicles in src/city/traffic/index.ts has changed: update tools/ride-audit.mjs');

const names = json('data/nav/index.json').names, tiles = new Map(json('data/index.json').tiles.map((t, i) => [`${t[0]}_${t[1]}`, i]));

/** Marks the cells whose centre lies in a polygon with holes. */
function fill(map, bit, rings, ox, oy) {
  let low = Infinity, high = -Infinity;
  for (const r of rings) for (let i = 1; i < r.length; i += 2) { low = Math.min(low, r[i]); high = Math.max(high, r[i]); }
  for (let j = Math.max(0, Math.ceil((low - oy) / CELL - 0.5)); j <= Math.min(WIDE - 1, (high - oy) / CELL - 0.5); j++) {
    const y = oy + (j + 0.5) * CELL, cuts = [];
    for (const r of rings) for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) {
      if (r[i + 1] > y !== r[k + 1] > y) cuts.push(r[i] + ((y - r[i + 1]) / (r[k + 1] - r[i + 1])) * (r[k] - r[i]));
    }
    cuts.sort((a, b) => a - b);
    for (let c = 0; c + 1 < cuts.length; c += 2) {
      for (let i = Math.max(0, Math.ceil((cuts[c] - ox) / CELL - 0.5)); i <= Math.min(WIDE - 1, (cuts[c + 1] - ox) / CELL - 0.5); i++) map[j * WIDE + i] |= bit;
    }
  }
}
/** People may walk through a void deck, but not through its lifts. */
function underBlock(map, s, n, [ring, ...holes], ox, oy) {
  if (!isHDB(s.b_style[n]) || s.b_base[n] || s.b_ground?.[n] || s.b_top[n] <= 120) return;
  fill(map, OPEN, [ring, ...holes], ox, oy);
  const flat = [...ring], b = boxOf(flat, flat.length / 2), { w, d, at } = coresOf(b, flat, flat.length / 2), c = Math.cos(b.angle), e = Math.sin(b.angle);
  for (const [x, y] of at) fill(map, LIFTS, [[[w, d], [-w, d], [-w, -d], [w, -d]].flatMap(([p, q]) => [x + p * c - q * e, y + p * e + q * c])], ox, oy);
}
function polygons(s, id, scale, ox, oy, each) {
  let ring = 0, c = 0;
  s[`${id}_rings`].forEach((count, i) => {
    const rings = [];
    for (let k = 0; k < count; k++) { const n = s[`${id}_n`][ring++], r = new Float64Array(n * 2); for (let q = 0; q < n * 2; q += 2) { r[q] = s[`${id}_xy`][c++] * scale + ox; r[q + 1] = s[`${id}_xy`][c++] * scale + oy; } rings.push(r); }
    each(i, rings);
  });
}

/** Do two boxes overlap by more than a scratch? Corners of `v` are given, 6% smaller than the vehicle. */
const corners = (v, k) => { const s = Math.sin(v.heading), c = Math.cos(v.heading), l = k.length * 0.47, w = k.width * 0.47; return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [v.x + s * a * l + c * b * w, v.y + c * a * l - s * b * w]); };
function apart(a, b) {
  for (const box of [a, b]) for (let i = 0; i < 2; i++) {
    const x = box[i + 1][0] - box[i][0], y = box[i + 1][1] - box[i][1], d = Math.hypot(x, y), on = (p) => (p[0] * x + p[1] * y) / d;
    const p = a.map(on), q = b.map(on);
    if (Math.min(Math.max(...p) - Math.min(...q), Math.max(...q) - Math.min(...p)) < 0.2) return true;
  }
  return false;
}

const sum = { vehicles: 0, offRoad: 0, inBuilding: 0, overPeople: 0, seen: 0, touching: 0, people: 0, onRoad: 0, walking: 0, peopleInside: 0, stops: 0, red: 0 };
const rates = (n) => ({
  offRoad: (100 * n.offRoad) / n.vehicles, inBuilding: (100 * n.inBuilding) / n.vehicles, touching: (1000 * n.touching) / n.seen, overPeople: (1e4 * n.overPeople) / n.vehicles,
  onRoad: (100 * n.onRoad) / Math.max(1, n.walking), peopleInside: (100 * n.peopleInside) / Math.max(1, n.people), red: (100 * n.red) / Math.max(1, n.stops),
});
const spots = new Map(), mark = (what, place, x, y) => { const k = `${what}|${place}|${Math.round(x / 15) * 15},${Math.round(y / 15) * 15}`; spots.set(k, (spots.get(k) ?? 0) + 1); };

function audit(place, [x, y]) {
  let seed = 7;
  const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647, net = new Network((p) => p, TILE);
  const flow = new Traffic(net, { ground: () => 0, deck: (px, py, dx, dy, level) => decks.at(px, py, dx, dy, level) }, KINDS, () => Promise.reject(new Error('given below')), dice);
  const paths = new Paths(async () => [], () => false), crowd = new Crowd(paths, dice), map = new Uint8Array(WIDE * WIDE), left = x - REACH, low = y - REACH;
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  for (let i = tx - 1; i <= tx + 1; i++) for (let j = ty - 1; j <= ty + 1; j++) {
    const k = `${i}_${j}`, ox = (i + 0.5) * TILE, oy = (j + 0.5) * TILE, has = (p) => existsSync(pub(p));
    if (has(`data/nav/${k}.bin`)) net.add(k, i, j, read(`data/nav/${k}.bin`), names);
    if (has(`city/traffic/lanes_${k}.bin`)) flow.give(k, readLanes(read(`city/traffic/lanes_${k}.bin`)));
    if (has(`city/people/walk_${k}.bin`)) paths.add(k, readPaths(read(`city/people/walk_${k}.bin`), i, j));
    if (has(`data/streets/${k}.bin`)) polygons(read(`data/streets/${k}.bin`), 'a', 1 / 40, ox, oy, (_, rings) => fill(map, ASPHALT, rings, left, low));
    if (tiles.has(k)) { const s = read(`data/tiles/${tiles.get(k)}.bin`); polygons(s, 'b', 0.1, ox, oy, (n, rings) => { if (s.b_base[n] < 30) { fill(map, BUILT, rings, left, low); underBlock(map, s, n, rings, left, low); } }); }
  }
  // The ramps up to a bridge are road too, drawn with the bridge
  for (const { from, n, open } of decks.stretches) if (!open) for (let k = from; k < from + n - 1; k++) {
    if (Math.abs(decks.x[k] - x) > REACH || Math.abs(decks.y[k] - y) > REACH) continue;
    const ex = decks.x[k + 1] - decks.x[k], ey = decks.y[k + 1] - decks.y[k], e = Math.hypot(ex, ey) || 1, side = (i, o) => [decks.x[i] - (ey / e) * o, decks.y[i] + (ex / e) * o];
    fill(map, ASPHALT, [[...side(k, decks.left[k]), ...side(k + 1, decks.left[k + 1]), ...side(k + 1, -decks.right[k + 1]), ...side(k, -decks.right[k])]], left, low);
  }
  const look = (px, py) => { const i = Math.floor((px - left) / CELL), j = Math.floor((py - low) / CELL); return i < 0 || j < 0 || i >= WIDE || j >= WIDE ? -1 : map[j * WIDE + i]; };
  // Vehicles on bridges and in tunnels are left out: the map of the ground says nothing about them
  const under = new WeakMap(), extend = flow.extend.bind(flow);
  flow.extend = (v) => { const e = v.next?.e, from = flow.tail(v); extend(v); if (e) under.set(v, [...(under.get(v) ?? []), [from, e]]); };
  const grounded = (v) => { let on = null; for (const [from, e] of under.get(v) ?? []) if (from <= v.s) on = e; return !on || (on.level === 0 && !(on.flags & F.BRIDGE)); };

  const n = Object.fromEntries(Object.keys(sum).map((k) => [k, 0])), met = new Set(), ids = new WeakMap();
  let next = 0;
  const id = (o) => { if (!ids.has(o)) ids.set(o, ++next); return ids.get(o); };
  for (let f = 0; f < seconds / STEP; f++) {
    const time = f * STEP, before = flow.all.map((v) => [v, v.stops[0], v.s]);
    flow.update(STEP, time, x, y, 350, 90, crowd.crossing().map((p) => ({ x: p.x, y: p.y, heading: 0, speed: 0, length: 0.6, afoot: true })));
    crowd.update(STEP, time, x, y, 170, 160, 1, flow.all.map((v) => ({ x: v.x, y: v.y, heading: v.heading, speed: v.speed, w: KINDS[v.kind].width, l: v.length })));
    for (const [v, stop, s] of before) if (stop && s < stop.at && v.s >= stop.at) { n.stops++; if (signal(time, stop.group, stop.phase) === RED && v.speed > 1) n.red++; }
    if (time < 10 || f % 15) continue;
    const cars = flow.all.map((v) => ({ v, k: KINDS[v.kind], box: corners(v, KINDS[v.kind]), ground: grounded(v) }));
    for (const { v, k, box, ground } of cars) {
      if (!ground) continue;
      let on = 0, built = 0, all = 0;
      for (let a = 0; a < 5; a++) for (let b = 0; b < 3; b++) {
        const p = a / 4, q = b / 2, c = look(box[0][0] + (box[3][0] - box[0][0]) * p + (box[1][0] - box[0][0]) * q, box[0][1] + (box[3][1] - box[0][1]) * p + (box[1][1] - box[0][1]) * q);
        if (c < 0) continue;
        all++; if (c & ASPHALT) on++; if (c & BUILT) built++;
      }
      if (!all) continue;
      n.vehicles++; if (id(v)) met.add(id(v));
      if (on < all * 0.75) { n.offRoad++; mark('offRoad', place, v.x, v.y); }
      if (built) { n.inBuilding++; mark('inBuilding', place, v.x, v.y); }
      for (const w of crowd.all) {
        if (w.up > 1.6) continue;
        const dx = w.x - v.x, dy = w.y - v.y, s = Math.sin(v.heading), c = Math.cos(v.heading);
        if (Math.abs(dx * s + dy * c) < k.length * 0.47 && Math.abs(dx * c - dy * s) < k.width * 0.47) { n.overPeople++; mark('overPeople', place, v.x, v.y); }
      }
    }
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      if (Math.hypot(a.v.x - b.v.x, a.v.y - b.v.y) > 14 || Math.abs(a.v.z - b.v.z) > 3 || a.ground !== b.ground || apart(a.box, b.box)) continue;
      const pair = `${id(a.v)}-${id(b.v)}`;
      if (!met.has(pair)) { met.add(pair); n.touching++; }
      mark('touching', place, (a.v.x + b.v.x) / 2, (a.v.y + b.v.y) / 2);
    }
    if (f % 30) continue;
    for (const w of crowd.all) {
      if (w.up > 1.6) continue;                    // on a footbridge
      const c = look(w.x, w.y); n.people++;
      if (w.e.kind === K.PATH) { n.walking++; if (c & ASPHALT) { n.onRoad++; mark('onRoad', place, w.x, w.y); } }
      if ((c & BUILT && !(c & OPEN)) || c & LIFTS) { n.peopleInside++; mark('peopleInside', place, w.x, w.y); }
    }
  }
  n.seen = [...met].filter((m) => typeof m === 'number').length;
  return n;
}

for (const [place, spot] of Object.entries(PLACES)) {
  if (only.length && !only.includes(place)) continue;
  const n = audit(place, spot);
  for (const k in sum) sum[k] += n[k];
  console.log(`${place}: ${n.seen} vehicles. ${Object.entries(rates(n)).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`);
}
if (list) for (const what of Object.keys(LABELS)) console.log(`${what}: ${[...spots].filter(([k]) => k.startsWith(`${what}|`)).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, c]) => `${k.split('|').slice(1).join(' ')} (${c})`).join('; ')}`);
let bad = 0;
for (const [k, v] of Object.entries(rates(sum))) {
  const over = !only.length && seconds === 120 && v > LIMITS[k];
  console.log(`${over ? 'FAIL' : 'ok  '} ${v.toFixed(1)} ${LABELS[k]} (limit ${LIMITS[k]})`);
  if (over) bad++;
}
await server.close();
process.exit(bad ? 1 : 0);
