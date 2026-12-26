import * as THREE from 'three';
import { afoot } from '../traffic/standing';
import { solids, type Mover } from '../../travel/solids';
import type { Open } from '../types';
import { pitAt, type Pit } from '../exits/pits';
import { Benches } from './benches';
import { below, sheltered, Crowd, Paths, readPaths, type Path, type Walker } from './crowd';
import { Bodies, type Pose } from './draw';
import { CLIPS, type Clip } from './gait';
import { guests, host, MOST_GUESTS, type Guest } from './guests';
import { LOOKS, PRINTS } from './looks';
import { Playing } from './playing';
import { Residents } from './residents';
import { Shoppers } from './shoppers';
import { CHAIRS, MODEL, RAISED, type Thing } from './wheels';

/** Distances at which people get simpler, metres, and how many may be drawn in full. */
const NEAR = [11, 30, 75], FULL = 16;
/** How far shadows are drawn. */
const SHADED = 60;
/** Guests who do not reduce the number of walkers. */
const SOME = 40;
const COLOURS = LOOKS.map((l) => ({ tops: l.tops.map((c) => new THREE.Color(c)), bottoms: l.bottoms.map((c) => new THREE.Color(c)) }));

type Seen = Pick<Walker, 'look' | 'x' | 'y' | 'heading' | 'speed' | 'phase' | 'phone' | 'tall' | 'top' | 'bottom' | 'skin' | 'still' | 'runs' | 'bag' | 'rides'> & { pose?: Guest['pose']; into?: number; at?: number };
/** Cloth of prams and wheelchairs. Made up. */
const TRIM = ['#23262c', '#2b3448', '#4c4f55', '#6f2b30', '#2f4f4a', '#8c8068'].map((c) => new THREE.Color(c)), FIRST: Pose = { a: 0, b: 0, f: 0 };
const GROWN = LOOKS.flatMap((l, i) => (l.child ? [] : [i])), SPORTY = LOOKS.flatMap((l, i) => (l.id === 'student' || l.id === 'abang' || l.id === 'visitor' ? [i] : [])), YOUNG = LOOKS.flatMap((l, i) => (l.child ? [i] : [])), part = (v: number, k: number) => (v * k) % 1;
const OLDER = ['uncle', 'uncle', 'uncle', 'elder', 'elder', 'auntie', 'auntie', 'auntie', 'kakak', 'abang'].map((id) => LOOKS.findIndex((l) => l.id === id));
/** The looks of somebody whom another part moves. */
const seen = ({ id, pose, old, child, sporty }: Guest): Seen => {
  const list = child ? YOUNG : sporty ? SPORTY : old ? OLDER : GROWN, look = list[Math.floor(part(id, 7919) * list.length)];
  return { look, x: 0, y: 0, heading: 0, speed: 0, phase: id, phone: LOOKS[look].phone && part(id, 611) < 0.45 && pose !== 'twist' && pose !== 'stretch' && !sporty, tall: child ? 0.9 + 0.12 * part(id, 31) : pose ? 1 : 0.95 + 0.1 * part(id, 31), pose, top: part(id, 97), bottom: part(id, 193), skin: part(id, 389), still: false, runs: false, rides: false, bag: part(id, 53) < 0.5 && !pose && !child && !sporty };
};
/** A way down into a station: the middle of the upper edge of the opening, and the way down. */
interface Way { x: number; y: number; dx: number; dy: number; pit: Pit }
/** Nothing while the entrance is not drawn from near by. */
const wayDown = (e: Path): Way | undefined => {
  const n = e.p.length, [i, j] = e.well === e.a ? [2, 0] : [n - 4, n - 2], x = e.p[i], y = e.p[i + 1], dx = e.p[j] - x, dy = e.p[j + 1] - y, l = Math.hypot(dx, dy), pit = pitAt(x, y);
  return pit && { x, y, dx: dx / l, dy: dy / l, pit };
};
/** Who keeps the sun off with an umbrella: about one in twelve, more often women and the elderly. Made up. */
const PARASOL: Record<string, number> = { executive: 0.2, kakak: 0.14, commuter: 0.18, auntie: 0.3, casual: 0.1, elder: 0.12, weekend: 0.1 };
const shaded = (w: Seen) => !w.phone && !w.runs && !w.rides && !w.pose && part(w.skin, 211) < (PARASOL[LOOKS[w.look].id] ?? 0);
/** What is printed on a shirt, or 0. */
const printOf = (w: Seen) => { const l = PRINTS[LOOKS[w.look].id]; return l ? l[Math.floor(part(w.skin, 137) * l.length)] : 0; };
const poseOf = (clip: Clip, share: number, out: Pose) => {
  const c = CLIPS[clip], v = (share - Math.floor(share)) * c.frames, i = Math.floor(v) % c.frames;
  out.a = c.from + i; out.b = c.from + ((i + 1) % c.frames); out.f = v - Math.floor(v);
  return out;
};

const open: Open = (city) => {
  const root = new THREE.Group(), most = city.lite ? 60 : 160, has = new Set<string>();
  // Which tiles have paths. Small, and only asked for once somebody is near the ground
  const list = () => city.load('walks.bin').then((s) => { for (let i = 0; i < s.tile.length; i += 2) has.add(`${s.tile[i]}_${s.tile[i + 1]}`); });
  const paths = new Paths((k) => { const [x, y] = k.split('_').map(Number); return city.load(`walk_${k}.bin`).then((s) => readPaths(s, x, y)); }, (k) => has.has(k));
  const crowd = new Crowd(paths), walk: Pose = { a: 0, b: 0, f: 0 }, stand: Pose = { a: 0, b: 0, f: 0 }, order: { w: Seen; d: number; up?: number; well?: Way; /** Draw this and not the person. */ thing?: Thing; /** How high that is in the air. */ air?: number }[] = [], known = new WeakMap<Guest, Seen>();
  // Whoever moves sees the people, and they see whoever drives
  const records = new WeakMap<object, Mover>(), cars: Mover[] = [];
  const vehicles = () => { cars.length = 0; for (const m of solids.movers) if (m.kind === 'car' || m.kind === 'bus' || m.kind === 'cycle') cars.push(m); return cars; };
  solids.moving.add((x, y, reach, see) => {
    if (!root.visible) return;
    const show = (w: { x: number; y: number; heading: number; speed: number }, tall: number, up = 0) => {
      if (Math.abs(w.x - x) > reach || Math.abs(w.y - y) > reach) return;
      let m = records.get(w);
      if (!m) records.set(w, (m = { id: w, kind: 'person', x: 0, y: 0, heading: 0, speed: 0, w: 0.45, l: 0.45, z0: 0, z1: 1.7 * tall }));
      m.x = w.x; m.y = w.y; m.heading = w.heading; m.speed = w.speed; m.z0 = up; m.z1 = up + 1.7 * tall; see(m);
    };
    for (const w of crowd.all) show(w, w.tall, w.up);
    if (city.riding) for (const list of guests.values()) for (const g of list) if (!g.ball) show(g, 1);
  });
  const benches = new Benches(city), shoppers = new Shoppers(city), residents = new Residents(city), playing = new Playing(city);
  /** Guests drawn in the last frame. Walkers make room for those above {@link SOME}. */
  let sat = 0;
  let bodies: Bodies | null = null, asked = false, load = 0;

  const tick = (dt: number, time: number) => {
    const { x, y, distance } = city.focus, near = city.riding || distance < 420;
    root.visible = near;
    if (!near) { if (crowd.all.length) { crowd.clear(); afoot.delete('people'); } return; }
    // Nothing is fetched before somebody comes down to the street
    // (a pair may bring one more than `most`)
    if (!asked) { asked = true; void list().then(() => { load = 0; }).catch((e) => console.warn('No footpaths', e)); void Bodies.load([0, 1, 2, 3].map((i) => city.load(`cast_${i}.bin`)), city.load('picture.bin'), most + 1 + CHAIRS + MOST_GUESTS).then((b) => { bodies = b; host.ready = true; root.add(b.root); }).catch((e) => console.warn('People left out', e)); }
    if ((load -= dt) <= 0) { load = 1; paths.prepare(x, y, 260); }
    if (!bodies) return;
    // Fewer people are out late
    if (dt > 0) crowd.update(Math.min(dt, 0.1), time, x, y, city.riding ? 170 : 240, Math.max(most / 2, most - Math.max(0, sat - SOME)), 1 - 0.45 * city.night, vehicles());
    if (city.riding) { benches.update(dt); shoppers.update(dt, time); residents.update(dt, time); playing.update(dt, time); } else { benches.clear(); shoppers.clear(); residents.clear(); playing.clear(); }
    // Traffic brakes for whoever is on the road
    afoot.set('people', crowd.crossing().map(({ x, y }) => ({ x, y })));
    const eye = city.eye, camera = { x: eye.x, y: -eye.z }, high = eye.y - city.ground(camera.x, camera.y);
    order.length = 0;
    let open: Way | undefined, nearest = Infinity;
    for (const w of crowd.all) {
      const d = Math.hypot(w.x - camera.x, w.y - camera.y, high - w.up), deep = d < NEAR[2] ? below(w.e, w.s) : undefined, well = deep === undefined ? undefined : wayDown(w.e);
      // Inside the door people stand on its floor, which is level
      const up = well ? well.pit.floor + Math.min(0, w.up) + 0.02 : w.up ? city.ground(w.x, w.y) + w.up + 0.02 : undefined, sinks = well && w.up < 0;
      if (sinks && d < nearest) { nearest = d; open = well; }
      if (w.wheels) order.push({ w, d, up, thing: w.wheels });
      if (w.wheels !== 'pram') order.push({ w, d, up: w.wheels ? (up ?? city.ground(w.x, w.y) + 0.02) + RAISED : up, well: sinks ? well : undefined });
    }
    if (open) bodies.pit(open.x, open.y, open.pit.floor + 0.015, open.dx, open.dy, open.pit.l, open.pit.w);
    const own = order.length;
    // Whoever keeps such a list keeps it only while somebody travels
    if (city.riding) for (const list of guests.values()) for (const g of list) {
      let w = known.get(g);
      if (!w) known.set(g, (w = seen(g)));
      w.x = g.x; w.y = g.y; w.heading = g.heading; w.speed = g.speed; w.pose = g.pose; w.into = g.into; w.at = g.at; w.runs = !!g.runs;
      order.push({ w, d: Math.hypot(g.x - camera.x, g.y - camera.y, high), up: g.up, thing: g.ball ? 'ball' : undefined, air: g.air });
    }
    if (order.length > own + MOST_GUESTS) order.push(...order.splice(own).sort((a, b) => a.d - b.d).slice(0, MOST_GUESTS));
    sat = order.length - own;
    order.sort((a, b) => a.d - b.d);
    let full = 0, shadows = 0;
    const sunny = city.night < 0.3;
    order.forEach(({ w, d, up, well, thing, air }, n) => {
      if (d < SHADED && n < 40) shadows = n + 1;
      if (thing) { bodies!.set(n, MODEL[thing], 0, w.x, up ?? city.ground(w.x, w.y) + 0.02, w.y, w.heading, 1, FIRST, FIRST, 0, false, false, false, false, 0, TRIM[Math.floor(w.bottom * TRIM.length)], TRIM[0], 1, air); return; }
      const pose = 'wheels' in w && w.wheels ? 'sit' : w.pose, pushes = 'pushes' in w && w.pushes, look = COLOURS[w.look], moves = w.rides ? 0 : Math.min(1, w.speed / 0.55), step = (w.runs ? bodies!.running : bodies!.stride)[w.look] * w.tall;
      if (!w.still && !w.rides) w.phase += (w.speed * Math.min(dt, 0.1)) / step;
      const level = d < NEAR[0] && full < (city.lite ? FULL / 2 : FULL) ? (full++, 0) : d < NEAR[1] ? 1 : d < NEAR[2] ? 2 : 3;
      const umbrella = sunny && 'up' in w && !(w as Walker).close && shaded(w) && !(up !== undefined && (w as Walker).up < 1) && !sheltered(w as Walker);
      const still: Clip = umbrella ? 'hold' : pushes ? 'push' : 'talks' in w && (w as Walker).talks ? 'talk' : pose && pose !== 'sit' ? pose : pose ? (w.phone ? 'sitPhone' : 'sit') : w.phone ? 'phone' : 'stand', phone = w.phone && still !== 'eat' && still !== 'slide', seconds = CLIPS[still].seconds;
      bodies!.set(n, w.look, level, w.x, up ?? city.ground(w.x, w.y) + 0.02, w.y, w.heading, w.tall, poseOf(pose && w.into !== undefined ? 'stand' : w.runs ? 'run' : umbrella ? 'walkHold' : pushes ? 'walkPush' : w.phone ? 'walkPhone' : 'walk', w.phase, walk), poseOf(still, still === 'talk' ? w.phase : w.at !== undefined ? w.at : time / seconds + w.skin, stand), pose ? (w.into ?? 1) : 1 - moves,
        phone, w.bag && !umbrella, well !== undefined && well.x === open!.x && well.y === open!.y, umbrella, printOf(w), look.tops[Math.floor(w.top * look.tops.length)], look.bottoms[Math.floor((LOOKS[w.look].suit ? w.top : w.bottom) * look.bottoms.length)], 0.9 + 0.2 * w.skin);
    });
    bodies.finish(order.length, shadows);
  };
  return { root, tick };
};
export default open;
