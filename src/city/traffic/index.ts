import * as THREE from 'three';
import { loadContainer } from '../../data/container';
import { own, patch, U } from '../../engine/materials';
import { network } from '../../travel/network';
import type { Open } from '../types';
import { Traffic, type Kind, type Land, type Thing } from './drive';
import { RAMP, tunnels, type Tunnels } from '../../travel/tunnels';
import { MODELS, block, model } from './models';
import { lacquer, paint } from './materials';
import { solids, type Mover } from '../../travel/solids';
import { afoot, changes, standing, type Standing } from './standing';

type Name = keyof typeof MODELS;
const kind = (name: Name, share: number, length: number, width: number, top: number, least = 6) => ({ name, share, length, width, top, least, bus: ['bus', 'single', 'police', 'ambulance'].includes(name) });
/** Out of about a hundred vehicles. Starts from the registered numbers, see docs/city/traffic.md. */
const KINDS: (Kind & { name: Name; width: number })[] = [
  kind('saloon', 20, 4.6, 1.9, 25), kind('suv', 18, 4.5, 1.95, 25), kind('hatch', 10, 3.95, 1.8, 25), kind('mpv', 9, 4.65, 1.9, 25), kind('taxi', 7, 4.6, 1.9, 25), kind('van', 8, 4.75, 1.9, 19), kind('lorry', 3.5, 6.25, 2.1, 16, 5), kind('crew', 2.5, 6.25, 2.1, 16, 5),
  kind('tipper', 1.4, 7.8, 2.4, 16, 4), kind('mixer', 1.1, 8.3, 2.4, 16, 4), kind('trailer', 1.5, 13.7, 2.45, 16, 4), kind('bus', 2, 12, 2.55, 16, 4), kind('single', 2, 12, 2.55, 16, 4), kind('bike', 9, 1.95, 0.8, 24), kind('courier', 4, 1.95, 0.8, 19), kind('police', 0.6, 4.6, 1.9, 25), kind('ambulance', 0.5, 4.75, 1.9, 22),
];
const times = (n: number, c: string) => Array<string>(n).fill(c);
const CARS = ['#c3c6c7', '#c3c6c7', '#c3c6c7', '#101113', '#101113', '#101113', '#4c5054', '#4c5054', '#8d9296', '#8d9296', '#1c2c48', '#6d1215', '#3b2f28', '#26443a', '#225c8c'];
// Each operator's main colour, in proportion to its fleet in March 2026
const TAXIS = [...times(22, '#1766b5'), ...times(9, '#e9bd1f'), ...times(8, '#c9202b'), ...times(7, '#6d1f2c'), ...times(2, '#a9683c'), '#0f5a3c'];
const WHITE = '#c8caca';
/** Eight in ten buses are green by now, the rest still wear the white or grey of their operator: an estimate. The shades differ a little because the display of a bus follows from its shade, see coach.ts. */
const BUSES = [...Array.from({ length: 26 }, (_, i) => `#${(0x7c + (i % 5)).toString(16)}${(0xc6 + ((i * 3) % 7)).toString(16)}1c`), ...['#efefed', '#eeefee', '#efeeed', '#eeeeef'], ...['#9b9d9e', '#9c9d9d']];
export const PAINTS: Record<Name, string[]> = {
  hatch: [...CARS, '#d9b34a', '#b5392f'], saloon: CARS, fast: CARS, suv: CARS, cross: CARS, mpv: [...CARS, '#c3c6c7', '#101113', '#4b3b4a'], taxi: TAXIS, van: [WHITE, WHITE, WHITE, '#b9bcbd'], lorry: [WHITE, '#3e6fa8', WHITE, '#c5a23c'], crew: [WHITE, '#3e6fa8', WHITE, '#4f8a63'],
  compactor: ['#8d9491', '#8d9491', '#1f5f9e', '#3c7d4e'], tipper: ['#d8792a', '#3b6ea5', '#c9a227', '#7c8488'], mixer: ['#3b7d4f', '#2f62a3', '#c23b30'], trailer: ['#a8402f', '#2c5f8a', '#d17a2c', '#3f7a58', '#8d9296'], bus: BUSES, single: BUSES,
  parked: ['#8d9296'],
  scooter: ['#24272b', '#24272b', '#3f5f80', '#7c2522', '#c3c5c2', '#4e5356'], stood: ['#8d9296'],
  bike: ['#31343a', '#5d7f9f', '#8a2f2c', '#dedcd4', '#4d5a45'], courier: ['#12a150', '#12a150', '#e0568f', '#e8692c'], police: [WHITE], ambulance: [WHITE],
};

/** A soft patch of shade under each vehicle, or of light ahead of it. Drawn a little nearer than the road. */
const under = (light: boolean) => {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, ...(light ? { blending: THREE.AdditiveBlending } : { color: '#05070a' }) });
  return own(patch(m, 'traffic-under', {
    vertPars: 'varying vec2 vP;', vert: 'vP = uv * 2. - 1.;', fragPars: 'varying vec2 vP; uniform float uNight; uniform bool uBeam;',
    frag: `if (uBeam) { float t = vP.y * .5 + .5, w = .3 + .7 * t; diffuseColor = vec4(vec3(1., .88, .66) * .34 * uNight, smoothstep(0., .1, t) * pow(1. - t, 1.4) * pow(max(0., 1. - vP.x * vP.x / (w * w)), 1.5)); }
      else { vec2 q = max(abs(vP) - vec2(.55, .78), 0.) / vec2(.45, .22); diffuseColor.a = pow(max(0., 1. - dot(q, q)), 1.3) * .62; }`,
  }), { uBeam: light });
};
/** Number plates, white on black. The last letter is a checksum in real numbers, and here it is always the wrong one. */
const PLATES = 128;
function plates() {
  const c = document.createElement('canvas'), W = 256, H = 56, letters = 'ZYXUTSRPMLKJHGEDCBA';
  c.width = W * 8; c.height = H * 16;
  const x = c.getContext('2d')!;
  x.fillStyle = '#0c0d0e'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#f1f1ec'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 44px "Helvetica Neue", Arial, sans-serif';
  for (let i = 0; i < PLATES; i++) {
    const a = 'BCDEGHJKLMNPQRST'[(i * 7) % 16], b = 'ABCDEGHJKLMPRSTUXYZ'[(i * 11 + 3) % 19], n = 1000 + ((i * 2749 + 1311) % 8999), d = [...String(n)].map(Number);
    const sum = (a.charCodeAt(0) - 64) * 9 + (b.charCodeAt(0) - 64) * 4 + d[0] * 5 + d[1] * 4 + d[2] * 3 + d[3] * 2;
    x.fillText(`S${a}${b} ${n} ${letters[(sum + 7) % 19]}`, (i % 8) * W + W / 2, Math.floor(i / 8) * H + H / 2 + 2, W - 14);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const lettering = () => patch(new THREE.MeshLambertMaterial({ map: plates() }), 'traffic-plates', {
  vertPars: 'attribute float aNumber;', vert: 'vMapUv = (vec2(mod(aNumber, 8.), 15. - floor(aNumber / 8.)) + uv) / vec2(8., 16.);',
  fragPars: 'uniform float uNight;', fragEnd: 'outgoingLight += diffuseColor.rgb * uNight * .5;',
});
/** Metres ahead and up of the front and back plates, and how far each leans. */
const PLATE: Partial<Record<Name, [number, number, number, number]>> = { saloon: [2.31, 0.4, -2.305, 0.69], fast: [2.33, 0.4, -2.285, 0.7], taxi: [2.29, 0.38, -2.265, 0.72], police: [2.31, 0.4, -2.305, 0.69], suv: [2.26, 0.5, -2.225, 0.785], cross: [2.25, 0.52, -2.205, 0.775], mpv: [2.34, 0.4, -2.335, 0.71], hatch: [1.99, 0.37, -1.955, 0.7], van: [2.37, 0.52, -2.365, 0.61], ambulance: [2.37, 0.52, -2.365, 0.61], lorry: [3.12, 0.6, -3.155, 0.62], crew: [3.12, 0.6, -3.155, 0.62] };
/** Some saloons and high cars are of another design. Which ones follows from the vehicle itself, so it never changes. */
const OTHER: Partial<Record<Name, [Name, number]>> = { saloon: ['fast', 0.35], suv: ['cross', 0.45], tipper: ['compactor', 0.4], bike: ['scooter', 0.6], parked: ['stood', 0.6] };
const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
/** How many moving and parked vehicles are drawn at most. Of those, CLOSE of a kind and FINE together are in full detail. */
const MOST = 180, PARKED = 420, CLOSE = 8, FINE = 15;
/** Cars farther than this are simple shapes, in metres. */
const PLAIN = 140;
const SIZE = Object.fromEntries(KINDS.map((k) => [k.name, k])) as unknown as Record<Name, { length: number; width: number }>;
SIZE.fast = SIZE.saloon; SIZE.cross = SIZE.suv; SIZE.compactor = SIZE.tipper;
SIZE.parked = SIZE.stood = { length: 1.95, width: 0.8 }; SIZE.scooter = SIZE.bike;

const open: Open = (city) => {
  const root = new THREE.Group(), net = network(city.roads);
  // Ramps, tunnels and halls below the street, once their map has arrived
  let holes: Tunnels | null = null;
  void tunnels(city.roads).then((t) => { holes = t; flow.clear(); }).catch(() => {});
  const land: Land = {
    ground: (x, y) => city.roads.ground(x, y), deck: (x, y, dx, dy, level) => city.roads.deck(x, y, dx, dy, level),
    below: (x, y, dx, dy) => { const b = holes?.find(x, y, dx, dy, 1.2); return b ? { down: b.down, covered: b.cover !== RAMP } : null; },
  };
  const flow = new Traffic(net, land, KINDS, (key) => city.load(`lanes_${key}.bin`));
  void loadContainer(city.roads.url('nav/turns.bin')).then((s) => flow.forbid(s.ban)).catch(() => {}); // without them somebody turns where a sign forbids it
  void loadContainer(city.roads.url('nav/buslanes.bin')).then((s) => flow.busOnly(s.lane)).catch(() => {});
  net.stops = (e) => flow.lanesOf(e)?.stops;
  const batch = (g: THREE.BufferGeometry, material: THREE.Material, most: number, casts = true) => {
    const looks = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage), run = new THREE.InstancedBufferAttribute(new Float32Array(most), 1).setUsage(THREE.DynamicDrawUsage), m = new THREE.InstancedMesh(g, material, most);
    g.setAttribute('aLook', looks); g.setAttribute('aRun', run);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = casts; m.count = 0; root.add(m);
    return { m, looks, run, most };
  };
  type Batch = ReturnType<typeof batch>;
  const names = Object.keys(MODELS) as Name[], lacquered = city.lite ? null : lacquer();
  const sets = Object.fromEntries(names.map((n) => [n, { ...batch(model(n), paint, MOST), close: lacquered && batch(model(n, true), lacquered, CLOSE), colours: PAINTS[n].map((c) => new THREE.Color(c)) }])) as Record<Name, Batch & { close: Batch | null; colours: THREE.Color[] }>;
  const plain = batch(block(), paint, MOST + PARKED, false), all = [plain, ...names.flatMap((n) => [sets[n], sets[n].close])].filter((b) => b !== null);
  const layer = (light: boolean) => { const m = new THREE.InstancedMesh(flat, under(light), light ? MOST : MOST + PARKED); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.renderOrder = light ? 2 : 1; root.add(m); return m; };
  const shade = layer(false), beams = layer(true);
  const cards = 48, number = new THREE.InstancedBufferAttribute(new Float32Array(cards), 1).setUsage(THREE.DynamicDrawUsage), sheet = new THREE.PlaneGeometry(0.52, 0.114);
  sheet.setAttribute('aNumber', number);
  const tags = new THREE.InstancedMesh(sheet, lettering(), cards), spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  tags.instanceMatrix.setUsage(THREE.DynamicDrawUsage); tags.frustumCulled = false; root.add(tags);
  const at = new THREE.Vector3(), turn = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), size = new THREE.Vector3(1, 1, 1), m4 = new THREE.Matrix4(), both = new THREE.Quaternion(), step = new THREE.Vector3();
  let inside = false, lift = U.uLift.value, load = 0, scan = 0, seen = -1, n = 0, t = 0, lit = 0, fine = 0;
  /** The parked vehicles around a point, nearest first, with the height and slope of the ground they stand on. */
  let still: { s: Standing; d: number; z: number; pitch: number }[] = [];
  // Riders cannot pass through vehicles, and whoever else moves can see them. The records are kept and filled in again
  let parked: Mover[] = [];
  const records: Mover[] = [], own = new Set<Mover>(), wheels = (name: Name) => (SIZE[name].width < 1 ? 'cycle' : name === 'bus' || name === 'single' ? 'bus' : 'car');
  solids.moving.add((x, y, reach, see) => {
    for (const v of parked) if (Math.abs(v.x - x) < reach && Math.abs(v.y - y) < reach) see(v);
    let n = 0;
    for (const v of flow.all) {
      if (v.below || Math.abs(v.x - x) > reach || Math.abs(v.y - y) > reach || v.z < city.ground(v.x, v.y) - 3) continue; // nobody meets what drives in a tunnel
      const k = KINDS[v.kind], up = Math.max(0, v.z - city.ground(v.x, v.y)), r = records[n] ?? (records[n] = {} as Mover); own.add(r); n++;
      r.id = v; r.settles = true; r.kind = wheels(k.name); r.x = v.x; r.y = v.y; r.heading = v.heading; r.speed = v.speed; r.w = k.width; r.l = v.length; r.z0 = up; r.z1 = up + 1.4;
      see(r);
    }
  });
  const gather = (x: number, y: number) => {
    const reach = city.lite ? 160 : 330, found: typeof still = [];
    for (const list of standing.values()) for (const s of list) { const d = Math.hypot(s.x - x, s.y - y); if (d < reach) found.push({ s, d, z: 0, pitch: 0 }); }
    still = found.sort((a, b) => a.d - b.d).slice(0, PARKED);
    for (const v of still) {
      const { s } = v, half = SIZE[s.name].length * 0.35, dx = Math.sin(s.heading) * half, dy = Math.cos(s.heading) * half, a = city.ground(s.x + dx, s.y + dy), b = city.ground(s.x - dx, s.y - dy);
      v.z = (a + b) / 2; v.pitch = Math.atan2(a - b, half * 2);
    }
    parked = still.map(({ s }) => ({ id: s, kind: wheels(s.name), speed: 0, parked: true, x: s.x, y: s.y, heading: s.heading, w: SIZE[s.name].width, l: SIZE[s.name].length, z0: 0, z1: 1.4 }));
  };
  /** Puts a vehicle standing at `p`, turned by `q`, in the right batch, with its shade and number plates. */
  const draw = (as: Name, p: THREE.Vector3, r: number, g: number, b: number, state: number, run: number, tone: number) => {
    const other = OTHER[as], name = other && (tone * 7.31) % 1 < other[1] ? other[0] : as;
    const s = sets[name], d = Math.hypot(p.x - city.eye.x, p.y - city.eye.y, p.z - city.eye.z), { width, length } = SIZE[name], plate = PLATE[name];
    const near = s.close && d < 38 && s.close.m.count < CLOSE && fine < FINE, far = d > PLAIN && width > 1.5 && length < 5, to = far ? plain : near ? s.close! : s;
    // No two are quite the same shade. The display of a bus follows from its shade, so that stays
    if (width < 2.5) { const k = 0.86 + 0.28 * ((tone * 53.7) % 1); r *= k; g *= k; b *= k; }
    if (to.m.count < to.most) {
      const i = to.m.count++;
      to.m.setMatrixAt(i, m4.compose(p, q, far ? size.set(width, 1, length) : size.setScalar(1)));
      to.looks.setXYZW(i, r, g, b, state); to.run.setX(i, run);
    }
    if (near) fine++;
    if (near && plate && t + 2 <= cards) for (const back of [0, 1]) {
      step.set(0, plate[back * 2 + 1], -plate[back * 2]).applyQuaternion(q).add(p);
      tags.setMatrixAt(t, m4.compose(step, back ? q : both.copy(q).multiply(spin), size.setScalar(1))); number.setX(t++, Math.floor(tone * 7919) % PLATES);
    }
    step.copy(p); step.y += 0.04;
    shade.setMatrixAt(n++, m4.compose(step, q, size.set(width * 1.35, 1, length * 1.16)));
  };

  /** The user, buses and people on the road. Parked vehicles need no braking for: the lanes keep clear of them. */
  const others = () => {
    const out: Thing[] = [];
    for (const m of solids.movers) if (!m.parked && (m.id === 'me' || m.kind === 'bus' || m.kind === 'cycle' || m.kind === 'car') && !own.has(m)) out.push({ x: m.x, y: m.y, heading: m.heading, speed: m.speed, length: m.l, width: m.w, z: city.ground(m.x, m.y) + m.z0, mine: m.id === 'me', plan: m.plan });
    for (const list of afoot.values()) for (const p of list) out.push({ x: p.x, y: p.y, heading: 0, speed: 0, length: 0.6, afoot: true });
    return out;
  };
  const tick = (dt: number, time: number) => {
    net.clock = time;
    const { x, y, distance } = city.focus, night = city.night > 0.05, near = city.riding || distance < 900;
    // Heights are the drawn ones, so start again when the hills are stretched
    if (U.uLift.value !== lift || !near) { lift = U.uLift.value; flow.clear(); }
    root.visible = near;
    if (!near) return;
    if ((load -= dt) <= 0) { load = 2; void net.load(x, y).catch(() => {}); }
    const reach = city.riding ? 350 : THREE.MathUtils.clamp(distance * 0.9, 350, 800), most = (city.riding ? 90 : MOST) * (city.lite ? 0.45 : 1);
    // The app knows day, dusk and night, but no weekday: every day counts as a working day here
    flow.hours = { peak: city.night > 0.05 && city.night < 0.85, day: true };
    if (dt > 0) flow.update(dt, time, x, y, reach, Math.floor(most), others());
    for (const b of all) b.m.count = 0;
    n = t = lit = fine = 0;
    // The street hides what drives under it, and a tunnel is drawn after the street
    const eye = city.eye, deep = eye.y < city.ground(eye.x, -eye.z) - 1;
    if (deep !== inside) { inside = deep; for (const o of root.children) o.renderOrder += deep ? 20 : -20; }
    for (const v of flow.all) {
      if (v.below && !deep) continue;
      const { name, width, length } = KINDS[v.kind], own = sets[name].colours, c = own[Math.floor(v.tone * own.length)];
      q.setFromEuler(turn.set(v.pitch, -v.heading, 0));
      draw(name, at.set(v.x, v.z, -v.y), c.r, c.g, c.b, v.braking ? 1 : 0, v.run % 1000, v.tone);
      if (!night) continue;
      at.y += 0.04; at.add(step.set(0, 0, -(length / 2 + 6.5)).applyQuaternion(q));
      beams.setMatrixAt(lit++, m4.compose(at, q, size.set(width < 1 ? 2.4 : 5, 1, 13)));
    }
    if ((scan -= dt) <= 0 || seen !== changes.count) { scan = 0.7; seen = changes.count; gather(x, y); }
    for (const { s, z, pitch } of still) {
      q.setFromEuler(turn.set(pitch, -s.heading, 0));
      draw(s.name, at.set(s.x, z, -s.y), ...s.colour, -1, 0, s.tone);
    }
    tags.count = t; tags.visible = t > 0; tags.instanceMatrix.needsUpdate = number.needsUpdate = t > 0;
    shade.count = n; beams.count = lit; beams.visible = night;
    for (const b of all) { b.m.visible = b.m.count > 0; b.m.instanceMatrix.needsUpdate = b.looks.needsUpdate = b.run.needsUpdate = b.m.visible; }
    shade.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
  };
  return { root, tick };
};
export default open;
