import * as THREE from 'three';
import type { Sections } from '../../data/schema';
import type { LiveTrain } from '../live';

/** A kind of train: how it moves and what it looks like. Sizes in metres, speeds in metres a second. */
interface Stock { cars: number; long: number; wide: number; high: number; floor: number; top: number; pull: number; wait: number; row: number }
const MRT: Omit<Stock, 'row'> = { cars: 6, long: 22.8, wide: 3.2, high: 2.75, floor: 0.95, top: 21, pull: 0.9, wait: 32 };
const LRT: Omit<Stock, 'row'> = { cars: 2, long: 11.8, wide: 2.8, high: 2.55, floor: 0.85, top: 13, pull: 0.8, wait: 26 };
const STOCK: Stock[] = [
  { ...MRT, row: 0 }, { ...MRT, row: 1 }, { ...LRT, row: 2 }, { ...LRT, row: 3 },
  { cars: 2, long: 12.6, wide: 2.7, high: 3.1, floor: 0.35, top: 12, pull: 0.7, wait: 40, row: 4 },
];
const GAP = 0.55, ROWS = 8, NOSE = 0.9;
/** The Sentosa Express trains each have their own colour. */
const SENTOSA = ['#7a4fa3', '#3f9a4d', '#f08a24', '#d6336c', '#2f7fc1', '#e9c12f'].map((c) => new THREE.Color(c));
const WHITE = new THREE.Color('#ffffff');

/** Sides of the cars, one row for each kind, and what glows at night. Left 7/8 is the side of a car, the rest its front. */
function paint(glow: boolean) {
  const c = document.createElement('canvas'), W = 1024, H = 64, sharp = glow ? 1 : 2;
  c.width = W * sharp; c.height = H * ROWS * sharp;
  const g = c.getContext('2d')!, side = 896;
  g.scale(sharp, sharp);
  const box = (x: number, y: number, w: number, h: number, colour: string | CanvasGradient, round = 0) => { g.fillStyle = colour; g.beginPath(); g.roundRect(x, y, w, h, round); g.fill(); };
  box(0, 0, W, H * ROWS, glow ? '#000' : '#eef0f0');
  box(0, H * (ROWS - 1), W, H, glow ? '#000' : '#1b2124'); // the last row is for the running gear
  if (!glow) box(512, H * (ROWS - 1), 512, H, '#6f7678');  // and the wheels and the units on the roof
  const row = (r: number, o: { body: string; band: string; stripes: [number, number, string][]; doors: number; nose: string; door?: string }) => {
    const y = r * H, hue = (v: string) => (glow ? '#000' : v), pane = (x: number, top: number, w: number, h: number) => {
      if (!glow) { box(x - 0.6, y + top - 0.6, w + 1.2, h + 1.2, '#0c1012', 2.4); const sky = g.createLinearGradient(0, y + top, 0, y + top + h); sky.addColorStop(0, '#5d7180'); sky.addColorStop(0.35, '#33424c'); sky.addColorStop(1, '#1c2529'); box(x, y + top, w, h, sky, 2); return; }
      // Lit from the ceiling, with the heads of people on the seats below
      const lamp = g.createLinearGradient(0, y + top, 0, y + top + h); lamp.addColorStop(0, '#fff3d6'); lamp.addColorStop(1, '#c9b187'); box(x, y + top, w, h, lamp, 2);
      for (let i = x + 5, k = r; i < x + w - 5; i += 7, k++) if ((k * 7) % 5 < 3) box(i, y + top + h - 7 - (k % 3), 4.5, 7 + (k % 3), '#3a2f22', 2);
    };
    box(0, y, W, H, hue(o.body));
    if (!glow) { const shade = g.createLinearGradient(0, y, 0, y + H); shade.addColorStop(0, 'rgba(0,0,0,.10)'); shade.addColorStop(0.2, 'rgba(0,0,0,0)'); shade.addColorStop(0.85, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(40,30,20,.28)'); box(0, y, side, H, shade); }
    for (const [a, h, colour] of o.stripes) box(0, y + a, side, h, hue(colour));
    if (o.band) box(0, y + 13, side, 25, hue(o.band));
    const pitch = side / o.doors;
    for (let k = 0; k < o.doors; k++) {
      const m = (k + 0.5) * pitch, half = side * (o.doors > 2 ? 0.031 : 0.055);
      box(m - half - 1.5, y + 7.5, half * 2 + 3, 53, hue('#33393c'), 1);
      for (const s of [-1, 1]) {
        const x = s < 0 ? m - half : m + 0.4;
        box(x, y + 9, half - 0.4, 50, hue(o.door ?? '#d5d9da')); pane(x + 4, 14, half - 8, 23);
      }
      box(m - 5, y + 4, 10, 2, glow ? '#ff9b2e' : '#4a2f16', 1); // the lamp over the door
      for (const [a, b] of [[k * pitch + 10, m - half - 8], [m + half + 8, (k + 1) * pitch - 10]]) if (b - a > 60) { const c2 = (a + b) / 2; pane(a, 15, c2 - a - 1.5, 21); pane(c2 + 1.5, 15, b - c2 - 1.5, 21); } else pane(a, 15, b - a, 21);
    }
    // The front: a windscreen with a door in the middle, the destination above it and lamps below
    const w = W - side;
    box(side, y, w, H, hue(o.nose)); box(side + 14, y + 7, w - 28, 32, glow ? '#241d10' : '#12181b', 4);
    if (!glow) { const sky = g.createLinearGradient(0, y + 13, 0, y + 37); sky.addColorStop(0, '#53656f'); sky.addColorStop(1, '#1a2226'); box(side + 18, y + 14, 38, 22, sky, 2); box(side + w - 56, y + 14, 38, 22, sky, 2); }
    box(side + w / 2 - 14, y + 8.5, 28, 4, glow ? '#ff9b2e' : '#6d451c', 1);
    for (const x of [side + 16, W - 34]) { box(x, y + 44, 18, 7, hue('#2a3033'), 3); box(x + 1, y + 45, 8, 5, glow ? '#fff6dc' : '#fbfbf2', 2); box(x + 10, y + 45, 7, 5, glow ? '#7a1008' : '#a3261c', 2); }
    if (o.stripes.length) box(side + 14, y + 55, w - 28, 3, hue(o.stripes[0][2]));
  };
  row(0, { body: '#e9ecec', band: '#2b3338', stripes: [[43, 6, '#d42e12']], doors: 4, nose: '#e9ecec' });
  row(1, { body: '#e4e7e8', band: '#20272b', stripes: [[42, 4, '#d42e12'], [48, 5, '#009645']], doors: 4, nose: '#23292d' });
  row(2, { body: '#eceeec', band: '', stripes: [[46, 9, '#c8313a'], [55, 9, '#53606a']], doors: 2, nose: '#eceeec' });
  row(3, { body: '#eef0ef', band: '', stripes: [[48, 5, '#7d4a99']], doors: 2, nose: '#eef0ef' });
  row(4, { body: '#ffffff', band: '#20272b', stripes: [], doors: 2, nose: '#ffffff', door: '#f4f4f4' });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const dv = 1 / ROWS, SIDE = 0.875;
type Rim = [x: number, y: number, v: number][];
/** The outline of a car seen from the front, with the height of each corner on the paint. */
const outline = (k: Stock): Rim => {
  const w = k.wide / 2, y0 = k.floor, y1 = k.floor + k.high;
  return [[w * 0.95, y0, 0.0], [w, y0 + 0.35, 0.13], [w, y1 - 0.45, 0.86], [w * 0.95, y1 - 0.2, 0.93], [w * 0.84, y1 - 0.03, 0.97], [w * 0.5, y1 + 0.12, 0.985], [-w * 0.5, y1 + 0.12, 0.985], [-w * 0.84, y1 - 0.03, 0.97], [-w * 0.95, y1 - 0.2, 0.93], [-w, y1 - 0.45, 0.86], [-w, y0 + 0.35, 0.13], [-w * 0.95, y0, 0.0]];
};
class Shape {
  p: number[] = []; uv: number[] = []; ix: number[] = []; n = 0;
  put(x: number, y: number, z: number, u: number, v: number) { this.p.push(x, y, z); this.uv.push(u, v); return this.n++; }
  /** A box in one colour of the last row: dark on its left half, grey on its right. */
  box(x: number, y: number, z: number, w: number, h: number, l: number, grey = false) {
    const f = this.n, u = grey ? 0.75 : 0.25;
    for (const b of [y, y + h]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.put(x + (i * w) / 2, b, z + (j * l) / 2, u, dv / 2);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.ix.push(f + i, f + 4 + i, f + j, f + j, f + 4 + i, f + 4 + j); }
    this.ix.push(f + 4, f + 6, f + 5, f + 4, f + 7, f + 6);
  }
  /** Joins two outlines and closes the second one. */
  loft(a: number[], b: number[], out: boolean) { for (let i = 0; i + 1 < a.length; i++) if (out) this.ix.push(a[i], a[i + 1], b[i], a[i + 1], b[i + 1], b[i]); else this.ix.push(a[i], b[i], a[i + 1], a[i + 1], b[i], b[i + 1]); }
  fan(a: number[], front: boolean) { for (let i = 1; i + 1 < a.length; i++) if (front) this.ix.push(a[0], a[i], a[i + 1]); else this.ix.push(a[0], a[i + 1], a[i]); }
  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setIndex(this.ix);
    const flat = g.toNonIndexed(); flat.computeVertexNormals();
    return flat;
  }
}

/** A car with rounded shoulders, units on its roof, passages at its ends, and wheels. Windows and doors are painted on. */
export function body(k: Stock) {
  const s = new Shape(), v0 = 1 - (k.row + 1) * dv, half = k.long / 2, rim = outline(k), top = k.floor + k.high + 0.1, metro = k.row < 2;
  for (let i = 0; i + 1 < rim.length; i++) {
    const [a, b] = [rim[i], rim[i + 1]], q = [s.put(a[0], a[1], -half, 0.004, v0 + a[2] * dv), s.put(a[0], a[1], half, 0.871, v0 + a[2] * dv), s.put(b[0], b[1], -half, 0.004, v0 + b[2] * dv), s.put(b[0], b[1], half, 0.871, v0 + b[2] * dv)];
    s.ix.push(q[0], q[2], q[1], q[1], q[2], q[3]);
  }
  for (const e of [-1, 1]) {
    s.fan(rim.map(([x, y]) => s.put(x, y, e * half, SIDE + 0.006, v0 + dv / 2)), e > 0);
    s.box(0, k.floor + 0.05, e * (half + 0.15), k.wide * 0.5, k.high * 0.8, GAP);
    if (metro) s.box(0, top, e * half * 0.5, k.wide * 0.52, 0.2, k.long * 0.17, true);
    const z = e * half * 0.68, r = metro ? 0.42 : 0.48, gauge = metro ? 0.74 : 0.85;
    s.box(0, 0.3, z, gauge * 2 + 0.5, 0.35, metro ? 3.3 : 1.2);
    for (const d of metro ? [-1.1, 1.1] : [0]) for (const x of [-gauge, gauge]) {
      const at = (o: number, i: number) => s.put(x + o, r + Math.cos((i / 10) * Math.PI * 2) * r, z + d + Math.sin((i / 10) * Math.PI * 2) * r, 0.75, dv / 2);
      for (const o of [-0.08, 0.08]) s.fan(Array.from({ length: 10 }, (_, i) => at(o, i)), o < 0);
    }
  }
  // Boxes with equipment between the wheels
  if (metro) for (const [z, l] of [[-3.4, 2.4], [0.2, 3.4], [3.9, 2]]) s.box(0, 0.32, z, k.wide * 0.82, k.floor - 0.28, l);
  s.box(0, k.floor - 0.15, 0, k.wide * 0.86, 0.2, k.long * 0.97);
  return s.done();
}

/** The driver's end, in front of the first car and turned round behind the last. It leans back and narrows a little. */
export function nose(k: Stock) {
  const s = new Shape(), v0 = 1 - (k.row + 1) * dv, rim = outline(k), y0 = k.floor, long = NOSE, w = k.wide / 2;
  const ring = (z: (t: number) => number, thin: number, front: boolean) => rim.map(([x, y]) => { const t = (y - y0) / (k.high + 0.12); return s.put(x * thin, y - (1 - thin) * t * 1.4, z(t), front ? SIDE + 0.0625 + (x / w) * 0.058 : SIDE + 0.006, v0 + (front ? 0.04 + t * 0.92 : 0.5) * dv); });
  const lean = (t: number) => long * (1 - 0.55 * t * t);
  s.loft(ring(() => 0, 1, false), ring((t) => lean(t) - 0.12, 0.97, false), true);
  s.loft(ring((t) => lean(t) - 0.12, 0.97, false), ring(lean, 0.9, false), true);
  s.fan(ring(lean, 0.9, true), true);
  s.box(0, 0.25, long * 0.35, k.wide * 0.8, k.floor - 0.2, long * 0.7);
  return s.done();
}

/** Where a train is at each moment: it pulls away, runs, brakes and waits, from one stop to the next. */
export function timetable(at: number[], k: Pick<Stock, 'top' | 'pull' | 'wait'>) {
  const legs: { t: number; from: number; far: number; v: number; ramp: number; run: number }[] = [];
  let t = 0;
  for (let i = 0; i + 1 < at.length; i++) {
    const far = at[i + 1] - at[i], v = Math.min(k.top, Math.sqrt(far * k.pull)), ramp = v / k.pull, run = far / v + ramp;
    legs.push({ t: t + k.wait, from: at[i], far, v, ramp, run });
    t += k.wait + run;
  }
  const total = t + k.wait;
  return {
    total,
    /** Metres along the path, `now` seconds after the train set out. */
    where(now: number) {
      let lo = 0, hi = legs.length - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (legs[m].t <= now) lo = m; else hi = m - 1; }
      const l = legs[lo], s = Math.min(l.run, Math.max(0, now - l.t)), left = l.run - s;
      if (s < l.ramp) return l.from + (s * s * k.pull) / 2;
      return left < l.ramp ? l.from + l.far - (left * left * k.pull) / 2 : l.from + (l.v * l.ramp) / 2 + l.v * (s - l.ramp);
    },
  };
}

interface Run { from: number; n: number; d: Float32Array; line: number; stock: Stock; plan: ReturnType<typeof timetable>; trains: number; gap: number; first: number }

export class Trains {
  readonly root = new THREE.Group();
  private runs: Run[] = [];
  private time = 0;
  private heard: LiveTrain[] = [];
  private xy: Float32Array; private lift: Float32Array;
  private meshes: THREE.InstancedMesh[]; private noses: THREE.InstancedMesh[];
  private material = new THREE.MeshLambertMaterial({ emissive: '#ffffff' });
  private m = new THREE.Matrix4(); private a = new THREE.Vector3(); private c = new THREE.Vector3(); private b = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0); private size = new THREE.Vector3();

  constructor(s: Sections) {
    this.xy = Float32Array.from(s.s_xy, (v) => v / 10); this.lift = Float32Array.from(s.s_lift, (v) => v / 100);
    let from = 0, stop = 0;
    const count = STOCK.map(() => 0);
    Array.from(s.s_n).forEach((n, i) => {
      const d = new Float32Array(n);
      for (let k = 1; k < n; k++) d[k] = d[k - 1] + Math.hypot(this.xy[(from + k) * 2] - this.xy[(from + k - 1) * 2], this.xy[(from + k) * 2 + 1] - this.xy[(from + k - 1) * 2 + 1]);
      const line = s.s_line[i], stops = Array.from(s.s_stop.slice(stop, stop + s.s_stops[i]), (k) => d[k]), punggol = this.xy[from * 2] > 0;
      const stock = line === 8 ? STOCK[4] : line === 7 ? STOCK[punggol ? 3 : 2] : STOCK[0], plan = timetable(stops, stock);
      const trains = line === 8 ? 1 : Math.max(1, Math.round(plan.total / s.s_gap[i])), gap = plan.total / trains;
      this.runs.push({ from, n, d, line, stock, plan, trains, gap, first: (i * 97) % gap });
      for (const k of stock.row < 2 ? [0, 1] : [stock.row]) count[k] += trains * stock.cars;
      from += n; stop += s.s_stops[i];
    });
    this.material.map = paint(false); this.material.emissiveMap = paint(true);
    this.meshes = STOCK.map((k, i) => {
      const mesh = new THREE.InstancedMesh(body(k), this.material, count[i]);
      return this.add(mesh, i);
    });
    this.noses = STOCK.map((k, i) => this.add(new THREE.InstancedMesh(nose(k), this.material, (count[i] / k.cars) * 2), i));
  }

  private add(mesh: THREE.InstancedMesh, i: number) {
    mesh.frustumCulled = false; mesh.receiveShadow = true;
    if (i === 4) mesh.setColorAt(0, WHITE);
    this.root.add(mesh);
    return mesh;
  }

  /** A point on the path, drawn height included. False when it is down in a tunnel. */
  private at(r: Run, s: number, out: THREE.Vector3, ground: (x: number, y: number) => number, stretch: number) {
    const { d, n, from } = r, end = d[n - 1];
    let lo = 1, hi = n - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (d[m] < s) lo = m + 1; else hi = m; }
    const i = from + lo, t = (s - d[lo - 1]) / (d[lo] - d[lo - 1] || 1), h = this.lift[i - 1] + (this.lift[i] - this.lift[i - 1]) * Math.min(1, Math.max(0, t));
    if (h < -4.6 || s < -90 || s > end + 90) return false;
    // Past the last stop the train still stands on straight track
    const x = this.xy[i * 2 - 2] + (this.xy[i * 2] - this.xy[i * 2 - 2]) * t, y = this.xy[i * 2 - 1] + (this.xy[i * 2 + 1] - this.xy[i * 2 - 1]) * t;
    out.set(x, ground(x, y) + h * stretch, -y);
    return true;
  }

  /** Seconds since train `k` of a service set out. */
  private clock(r: Run, k: number) { return (this.time + r.first + k * r.gap + 600) % r.plan.total; }

  /** Every train on the network, those in tunnels too, for parts that want to be heard and not seen. */
  list = (): readonly LiveTrain[] => {
    let i = 0;
    for (const r of this.runs) for (let k = 0; k < r.trains; k++) {
      const t = this.clock(r, k), s = r.plan.where(t), { d, n, from } = r, o = (this.heard[i++] ??= { x: 0, y: 0, up: 0, speed: 0, underground: false });
      let lo = 1, hi = n - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (d[m] < s) lo = m + 1; else hi = m; }
      const q = from + lo, f = (s - d[lo - 1]) / (d[lo] - d[lo - 1] || 1), { xy, lift } = this;
      o.x = xy[q * 2 - 2] + (xy[q * 2] - xy[q * 2 - 2]) * f; o.y = xy[q * 2 - 1] + (xy[q * 2 + 1] - xy[q * 2 - 1]) * f;
      o.up = lift[q - 1] + (lift[q] - lift[q - 1]) * f; o.underground = o.up < -4.6;
      o.speed = (r.plan.where(Math.min(r.plan.total, t + 0.5)) - r.plan.where(Math.max(0, t - 0.5)));
    }
    return this.heard;
  };

  update(time: number, night: number, eye: THREE.Vector3, reach: number, stretch: number, ground: (x: number, y: number) => number) {
    this.time = time;
    this.material.emissiveIntensity = 0.03 + 0.95 * night;
    const used = STOCK.map(() => 0), ends = STOCK.map(() => 0), { m, a, b } = this, tall = Math.min(1.6, stretch);
    for (const r of this.runs) for (let k = 0; k < r.trains; k++) {
      const head = r.plan.where(this.clock(r, k)), { stock } = r, kind = stock.row < 2 ? k % 2 : stock.row, mesh = this.meshes[kind];
      if (!this.at(r, head, a, ground, stretch) && !this.at(r, head + 70, a, ground, stretch) && !this.at(r, head - 70, a, ground, stretch)) continue;
      if ((a.x - eye.x) ** 2 + (a.z - eye.z) ** 2 > reach * reach) continue;
      for (let c = 0; c < stock.cars; c++) {
        const s = head + (c - (stock.cars - 1) / 2) * (stock.long + GAP), bogie = stock.long * 0.34;
        if (!this.at(r, s - bogie, a, ground, stretch) || !this.at(r, s + bogie, b, ground, stretch)) continue;
        m.lookAt(b, a, this.up).scale(this.size.set(1, tall, 1)).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        const i = used[kind]++;
        mesh.setMatrixAt(i, m);
        const colour = SENTOSA[Math.floor(time / r.plan.total) % SENTOSA.length];
        if (kind === 4) mesh.setColorAt(i, colour);
        // `a` is behind and `b` in front
        for (const e of [-1, 1]) if (c === (e > 0 ? stock.cars - 1 : 0)) {
          const q = ends[kind]++, u = (e * stock.long) / 2 / a.distanceTo(b), [p0, p1] = e > 0 ? [b, a] : [a, b];
          this.c.set((a.x + b.x) / 2 + (b.x - a.x) * u, (a.y + b.y) / 2 + (b.y - a.y) * u, (a.z + b.z) / 2 + (b.z - a.z) * u);
          m.lookAt(p0, p1, this.up).scale(this.size).setPosition(this.c);
          this.noses[kind].setMatrixAt(q, m);
          if (kind === 4) this.noses[kind].setColorAt(q, colour);
        }
      }
    }
    for (const [list, n] of [[this.meshes, used], [this.noses, ends]] as const) list.forEach((mesh, i) => { mesh.count = n[i]; mesh.visible = n[i] > 0; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; });
  }
}
