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
const GAP = 0.55, ROWS = 8;
/** The Sentosa Express trains each have their own colour. */
const SENTOSA = ['#7a4fa3', '#3f9a4d', '#f08a24', '#d6336c', '#2f7fc1', '#e9c12f'].map((c) => new THREE.Color(c));
const WHITE = new THREE.Color('#ffffff');

/** Sides of the cars, one row for each kind, and what glows at night. Left 7/8 is the side of a car, the rest its front. */
function paint(glow: boolean) {
  const c = document.createElement('canvas'), W = 1024, H = 64;
  c.width = W; c.height = H * ROWS;
  const g = c.getContext('2d')!, side = 896;
  const box = (x: number, y: number, w: number, h: number, colour: string) => { g.fillStyle = colour; g.fillRect(x, y, w, h); };
  box(0, 0, W, H * ROWS, glow ? '#000' : '#eef0f0');
  box(0, H * (ROWS - 1), W, H, glow ? '#000' : '#1b2124'); // the last row is for the running gear
  const row = (r: number, o: { body: string; band: string; stripes: [number, number, string][]; doors: number; nose: string; door?: string }) => {
    const y = r * H, glass = glow ? '#ffe9bd' : '#1d262b', hue = (v: string) => (glow ? '#000' : v);
    box(0, y, W, H, hue(o.body));
    for (const [a, h, colour] of o.stripes) box(0, y + a, side, h, hue(colour));
    if (o.band) box(0, y + 13, side, 25, hue(o.band));
    const pitch = side / o.doors;
    for (let k = 0; k < o.doors; k++) {
      const m = (k + 0.5) * pitch, half = side * (o.doors > 2 ? 0.031 : 0.055);
      for (const s of [-1, 1]) {
        const x = s < 0 ? m - half : m + 1;
        box(x, y + 9, half - 1, 50, hue(o.door ?? '#d5d9da')); box(x + 4, y + 14, half - 9, 23, glass);
      }
      for (const [a, b] of [[k * pitch + 10, m - half - 8], [m + half + 8, (k + 1) * pitch - 10]]) box(a, y + 15, b - a, 21, glass);
    }
    box(side, y, W - side, H, hue(o.nose)); box(side + 14, y + 9, W - side - 28, 27, glow ? '#5a4c30' : '#161d21');
    for (const x of [side + 10, W - 26]) box(x, y + 45, 16, 6, glow ? '#fff6dc' : '#fbfbf2');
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

/** A car body with rounded shoulders. The windows are painted on, and the running gear below is a dark box. */
function body(k: Stock) {
  const w = k.wide / 2, y0 = k.floor, y1 = k.floor + k.high, half = k.long / 2, p: number[] = [], uv: number[] = [], ix: number[] = [], v0 = 1 - (k.row + 1) / ROWS, dv = 1 / ROWS;
  const rim: [number, number, number][] = [[w, y0, 0.02], [w, y1 - 0.45, 0.86], [w * 0.86, y1 - 0.08, 0.97], [w * 0.55, y1 + 0.12, 0.985], [-w * 0.55, y1 + 0.12, 0.985], [-w * 0.86, y1 - 0.08, 0.97], [-w, y1 - 0.45, 0.86], [-w, y0, 0.02]];
  let n = 0;
  const put = (x: number, y: number, z: number, u: number, v: number) => { p.push(x, y, z); uv.push(u, v0 + v * dv); return n++; };
  for (let i = 0; i + 1 < rim.length; i++) {
    const [a, b] = [rim[i], rim[i + 1]], q = [put(a[0], a[1], -half, 0.004, a[2]), put(a[0], a[1], half, 0.871, a[2]), put(b[0], b[1], -half, 0.004, b[2]), put(b[0], b[1], half, 0.871, b[2])];
    ix.push(q[0], q[2], q[1], q[1], q[2], q[3]);
  }
  for (const s of [-1, 1]) {
    const from = n;
    for (const [x, y, v] of rim) put(x, y, s * half, 0.94 + (x / w) * 0.056, v);
    for (let i = 1; i + 1 < rim.length; i++) if (s > 0) ix.push(from, from + i, from + i + 1); else ix.push(from, from + i + 1, from + i);
  }
  // Running gear, a plain dark box
  const under = (x: number, h0: number, h1: number, z: number) => {
    const at = [[-x, -z], [x, -z], [x, z], [-x, z]], f = n;
    for (const h of [h0, h1]) for (const [a, b] of at) { p.push(a, h, b); uv.push(0.5, 0.5 * dv); n++; }
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; ix.push(f + i, f + 4 + i, f + j, f + j, f + 4 + i, f + 4 + j); }
  };
  under(w * 0.8, 0.12, y0 + 0.05, half * 0.86);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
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
  private meshes: THREE.InstancedMesh[];
  private material = new THREE.MeshLambertMaterial({ emissive: '#ffffff' });
  private m = new THREE.Matrix4(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0); private size = new THREE.Vector3();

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
      mesh.frustumCulled = false; mesh.receiveShadow = true;
      if (i === 4) mesh.setColorAt(0, WHITE);
      this.root.add(mesh);
      return mesh;
    });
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
    const used = STOCK.map(() => 0), { m, a, b } = this, tall = Math.min(1.6, stretch);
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
        if (kind === 4) mesh.setColorAt(i, SENTOSA[Math.floor(time / r.plan.total) % SENTOSA.length]);
      }
    }
    this.meshes.forEach((mesh, i) => { mesh.count = used[i]; mesh.visible = used[i] > 0; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; });
  }
}
