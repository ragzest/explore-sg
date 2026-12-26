import { blend, clamp, css, mix, P, rnd, TAU, type Ctx, type Palette, type RGB, type Sky } from './brush';
import { bumboat, leaf, otters, palm, RIDES, walker, WALKERS } from './cast';
import { allows, PLACES, rainTree, type Place, type Stage } from './places';
import skyline from './skyline.json';

/**
 * The title screen: the Marina Bay skyline as it stands from the Marina East shore, with the chosen
 * ride on the promenade, on the water or on the cable. Building positions and heights are the app's own data (pipeline/skyline.py). Landmarks are drawn
 * by hand at their true bearing and size. Riding turns the view, all the way round and back to the bay.
 */
const CHUNK = 24, MARKS = skyline.marks as unknown as Record<string, [number, number]>;
/** Angle, in degrees, of something this many metres tall or wide at a landmark. */
const deg = (id: string, metres: number) => (Math.atan2(metres, MARKS[id][1]) * 180) / Math.PI;

const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);

export class Scene {
  private back: Ctx;
  private front: Ctx;
  private w = 0; private hgt = 0; private dpr = 1;
  private roof = 0; private horizon = 0; private ppd = 19; private up = 25; private ground = 0; private unit = 20;
  private pal: Palette; private from: Palette; private to: Sky; private old: Sky; private fade = 1;
  private chunks = new Map<string, HTMLCanvasElement>();
  private puffs: HTMLCanvasElement[] = [];
  private x = -900; private v = 420; private crank = 0; private facing = 1; private intro = true;
  private dir = 0; private raf = 0; private last = 0; private t = 0;
  /** The ride on screen, the one that should be, and how far off screen it is: 1 has just left, -1 is about to come. */
  private ride = 'bicycle'; private next = 'bicycle'; private off = 0;
  /** Where the ride is, and while it travels on, the place it comes from. Each place has its own middle. */
  private place = PLACES[0]; private middle = 0; private trip: { from: Place; middle: number; at: number; dir: number; start: number } | null = null; private lx = 0;
  private tiles = new Map<string, HTMLCanvasElement>(); private spare = document.createElement('canvas');
  /** Called when somebody rides on into the next place by themselves. */
  arrive?: (id: string) => void;
  private look = 0; private gaze = 0; private bursts: { x: number; y: number; at: number; hue: number }[] = []; private soon = 2.5;
  private sun = { x: 0, y: 0, r: 60 };
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(back: HTMLCanvasElement, front: HTMLCanvasElement, sky: Sky) {
    this.back = back.getContext('2d', { alpha: false })!; this.front = front.getContext('2d')!;
    this.to = this.old = sky; this.pal = this.from = P[sky];
    if (this.calm) { this.x = 0; this.v = 0; this.intro = false; }
  }
  start() { this.last = performance.now(); const loop = (n: number) => { this.raf = requestAnimationFrame(loop); this.step(Math.min(0.05, (n - this.last) / 1000)); this.last = n; }; this.raf = requestAnimationFrame(loop); }
  stop() { cancelAnimationFrame(this.raf); }

  /** Lays the picture out, with the lowest `dock` pixels free for the buttons, and says how high the tallest rooftop reaches, so the logo can sit above it. */
  resize(w: number, hgt: number, dock: number) {
    this.w = w; this.hgt = hgt; this.dpr = Math.min(devicePixelRatio, 2);
    for (const c of [this.back.canvas, this.front.canvas]) { c.width = Math.round(w * this.dpr); c.height = Math.round(hgt * this.dpr); }
    this.unit = clamp(hgt * 0.0235, 8, 30);
    this.ground = Math.round(hgt - dock - this.unit * 1.9); this.horizon = Math.round(this.ground - Math.max(hgt * 0.255, this.unit * 10.5));
    // On a phone held sideways the city makes room for the logo
    this.ppd = Math.min(clamp(Math.min(w / 72, hgt / 40), 11, 46), Math.max(5, (this.horizon - hgt * 0.28) / 11.6)); this.up = this.ppd * 1.25;
    this.chunks.clear(); this.tiles.clear(); this.puffs = [];
    return { roof: this.horizon - 9.25 * this.up };
  }
  /** Tells the scene where the logo ends. */
  setRoof(y: number) { this.roof = y; }
  setSun(x: number, y: number, r: number) { this.sun = { x, y, r }; }
  setSky(s: Sky) {
    if (s === this.to) return;
    this.old = this.to; this.to = s; this.from = this.pal; this.fade = this.calm ? 1 : 0;
    if (this.calm) this.pal = P[s];
    this.puffs = [];
    // Pictures of the sky before last are no longer needed
    for (const k of this.tiles.keys()) if (!k.startsWith(this.old) && !k.startsWith(s)) this.tiles.delete(k);
  }
  /** Drives the ride of now out of the picture, and the new one in. */
  choose(id: string) { if (!RIDES[id] || id === this.next) return; this.next = id; if (this.calm) { this.ride = id; this.off = 0; } }
  /** Travels to another place, forwards or back along the line. */
  go(id: string) {
    const to = PLACES.find((q) => q.id === id); if (!to || to === this.place) return;
    const dir = PLACES.indexOf(to) > PLACES.indexOf(this.place) ? 1 : -1, W = this.w + this.unit * 44;
    if (this.calm) { this.place = to; this.middle = this.x; return; }
    this.trip = { from: this.place, middle: this.middle, at: 0, dir, start: 0 }; this.place = to; this.middle = this.x + dir * W; this.trip.start = this.x; this.intro = false; this.facing = dir;
  }
  /** Where the pointer is, from -1 at the left edge to 1 at the right. The far shore turns a little with it. */
  glance(k: number) { this.look = this.calm ? 0 : k; }
  /** Fireworks where somebody taps the evening sky. */
  tap(x: number, y: number) { if (this.pal.lamp < 0.5 || y > this.horizon) return false; this.burst(x, y); return true; }
  private burst(x: number, y: number) { this.bursts.push({ x, y, at: this.t, hue: Math.floor(Math.random() * 5) }); if (this.bursts.length > 6) this.bursts.shift(); }
  steer(dir: number) { this.dir = dir; if (dir) this.intro = false; }

  step(dt: number) {
    this.t += dt;
    if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / 0.9); this.pal = blend(this.from, P[this.to], this.fade); }
    if (this.intro) { this.v = Math.max(0, Math.min(420, -this.x * 0.95)); if (this.v < 4) { this.v = 0; this.intro = false; } }
    else {
      const want = this.dir * RIDES[this.ride].speed, rate = this.dir ? 1.5 : 1.1;
      this.v += (want - this.v) * (1 - Math.exp(-dt * rate));
      if (!this.dir && Math.abs(this.v) < 3) this.v = 0;
    }
    if (this.ride !== this.next) { this.off += dt * (0.5 + this.off * 4.5); this.intro = false; if (this.off >= 1) { this.ride = this.next; this.off = -1; } }
    else if (this.off < 0) this.off = Math.min(0, this.off + dt * (0.03 - this.off * 3.4));
    else if (this.off > 0) this.off = Math.max(0, this.off - dt * 3); // they changed their mind
    this.gaze += (this.look - this.gaze) * (1 - Math.exp(-dt * 3));
    // At night the bay has its show
    if (this.to === 'night' && !this.calm && this.place.id === 'marina' && !this.trip && (this.soon -= dt) < 0) { this.soon = 1.1 + Math.random() * 3.2; this.lx = this.x - this.middle; const at = this.toX(MARKS.mbs[0]); this.burst(at + (Math.random() - 0.2) * 22 * this.ppd, this.horizon - (6.5 + Math.random() * 5) * this.up); }
    if (this.dir) this.facing = this.dir;
    this.x += this.v * dt;
    if (this.trip) {
      const m = this.trip, was = ease(m.at); m.at = Math.min(1, m.at + dt / 2.1); this.x += (ease(m.at) - was) * (this.middle - m.start);
      if (m.at >= 1) this.trip = null;
    } else if (this.dir && Math.abs(this.x - this.middle) > Math.max(this.w * 1.6, this.unit * 100)) {
      // Riding far enough brings the next place
      const n = PLACES.length, i = PLACES.indexOf(this.place); for (let k = 1; k < n; k++) { const q = PLACES[(i + this.dir * k + n * k) % n]; if (allows(q, this.next)) { const d = this.dir; this.go(q.id); if (this.trip) { const W = Math.abs(this.middle - this.x); this.middle = this.x + d * W; (this.trip as { dir: number }).dir = d; } this.arrive?.(q.id); break; } }
    }
    if (this.dir || this.intro || this.off || this.trip) this.crank += ((Math.abs(this.v) + (this.off || this.trip ? 300 : 0)) * dt) / (this.unit * 2.6);
    this.draw();
  }

  // ------------------------------------------------------------ picture
  private get bearing() { return 270 + (this.lx * 0.17) / this.ppd + this.gaze * 0.9; }

  draw() {
    const { back: b, front: f, w, dpr } = this;
    b.setTransform(dpr, 0, 0, dpr, 0, 0); f.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.lx = this.x - this.middle;
    this.drawSky(b); f.clearRect(0, 0, w, this.hgt);
    const m = this.trip, floats = RIDES[this.ride].on !== 'road';
    if (!m) { this.drawFar(f, this.place, this.middle); if (floats) this.drawRide(f); this.drawNear(f, this.place, this.middle); }
    else {
      // The far side of one place melts into the next. What stands by the road slides past, with a tree where they meet
      const k = clamp(m.at * 1.7 - 0.35, 0, 1), a = k * k * (3 - 2 * k), s = this.spare;
      this.drawFar(f, a < 1 ? m.from : this.place, a < 1 ? m.middle : this.middle);
      if (a > 0 && a < 1) {
        if (s.width !== f.canvas.width || s.height !== f.canvas.height) { s.width = f.canvas.width; s.height = f.canvas.height; }
        const o = s.getContext('2d')!; o.setTransform(dpr, 0, 0, dpr, 0, 0); o.clearRect(0, 0, w, this.hgt); this.drawFar(o, this.place, this.middle);
        f.globalAlpha = a; f.drawImage(s, 0, 0, w, this.hgt); f.globalAlpha = 1;
      }
      if (floats) this.drawRide(f);
      const seam = w / 2 + (m.start + this.middle) / 2 - this.x, part = (left: boolean, q: Place, mid: number) => { f.save(); f.beginPath(); if (left) f.rect(0, 0, clamp(seam, 0, w), this.hgt); else f.rect(clamp(seam, 0, w), 0, w, this.hgt); f.clip(); this.drawNear(f, q, mid); f.restore(); };
      part(m.dir > 0, m.from, m.middle); part(m.dir < 0, this.place, this.middle);
      const g = this.stage(f, 0); for (const [o, z] of [[-15, 1.02], [-9, 1.2]]) g.put(`seam${z}`, 26, 18, seam + o * g.u, g.walk + 0.4 * g.u, (c, p) => rainTree(c, p, z * 10), z);
    }
    this.drawRoad(f);
  }

  private stage(c: Ctx, middle: number, tall = 1): Stage {
    const { w, hgt, pal: p, t, dpr } = this, x = this.x - middle, walk = this.ground - this.unit * 1.25, u = Math.min(this.unit, (walk - this.roof) / tall);
    // A place that shrinks to stay below the logo brings its horizon down with it
    const horizon = tall > 1 ? Math.max(this.horizon, walk - u * 9.7) : this.horizon;
    return {
      c, w, hgt, horizon, walk, u, p, t, x,
      put: (key, wide, high, X, y, paint, scale = 1) => {
        const W = wide * u * scale, H = high * u * scale, pad = u; if (X > w + pad || X + W < -pad) return;
        const still = (sky: Sky) => {
          const id = `${sky}|${key}|${scale}|${u}`; let im = this.tiles.get(id);
          if (!im) { im = document.createElement('canvas'); im.width = Math.ceil((W + 2 * pad) * dpr); im.height = Math.ceil((H + pad) * dpr); const q = im.getContext('2d')!; q.scale(dpr, dpr); q.translate(pad, H); q.scale(u * scale, u * scale); paint(q, P[sky]); this.tiles.set(id, im); }
          c.drawImage(im, X - pad, y - H, W + 2 * pad, H + pad);
        };
        const a = c.globalAlpha; if (this.fade < 1) { still(this.old); c.globalAlpha = a * this.fade; } still(this.to); c.globalAlpha = a;
      },
      each: (gap, pad, depth, draw) => { const g = gap * u, o = x * depth - w / 2; for (let n = Math.floor((o - pad * u) / g); n * g < o + w + pad * u; n++) draw(n * g - o, n); },
      shore: () => { this.lx = x; this.drawShore(c); },
    };
  }
  private drawFar(c: Ctx, q: Place, middle: number) { this.lx = this.x - middle; if (q.far) q.far(this.stage(c, middle, q.tall)); else { this.drawCity(c); this.drawBoats(c); } }
  private drawNear(c: Ctx, q: Place, middle: number) { this.lx = this.x - middle; if (q.near) q.near(this.stage(c, middle, q.tall)); else this.drawShore(c); }

  private drawSky(c: Ctx) {
    const { w, horizon: y, pal: p, sun } = this, g = c.createLinearGradient(0, 0, 0, y);
    g.addColorStop(0, css(p.top)); g.addColorStop(0.58, css(p.mid)); g.addColorStop(1, css(p.low));
    c.fillStyle = g; c.fillRect(0, 0, w, this.ground); // down to the road, because a place can have a lower horizon
    if (p.stars > 0.02) {
      for (let i = 0; i < 90; i++) {
        c.globalAlpha = p.stars * (0.25 + 0.6 * rnd(i + 5)) * (0.75 + 0.25 * Math.sin(this.t * 1.4 + i * 9));
        c.fillStyle = '#fff'; const s = rnd(i + 70) > 0.85 ? 2 : 1.2;
        c.fillRect(rnd(i) * w, rnd(i + 31) ** 1.4 * y * 0.8, s, s);
      }
      c.globalAlpha = 1;
    }
    // The red dot is the sun, so the light comes from it
    const R = sun.r * 7, l = c.createRadialGradient(sun.x, sun.y, sun.r * 0.8, sun.x, sun.y, R);
    l.addColorStop(0, css(p.glow, p.glowA)); l.addColorStop(0.35, css(p.glow, p.glowA * 0.3)); l.addColorStop(1, css(p.glow, 0));
    c.fillStyle = l; c.fillRect(0, 0, w, y);
    c.save(); c.translate(sun.x, sun.y); c.rotate(this.t * 0.012); const faint = 1 - p.lit * 0.72;
    for (let i = 0; i < 14; i++) { c.rotate(TAU / 14); c.globalAlpha = faint * (0.32 + 0.16 * Math.sin(this.t * 0.5 + i * 2.4)); c.beginPath(); c.moveTo(0, 0); const a = 0.05 + 0.045 * rnd(i + 2), z = R * 1.25; const ray = c.createRadialGradient(0, 0, sun.r, 0, 0, z); ray.addColorStop(0, css(p.glow, p.glowA)); ray.addColorStop(1, css(p.glow, 0)); c.fillStyle = ray; c.lineTo(Math.cos(a) * z, Math.sin(a) * z); c.lineTo(Math.cos(a) * z, -Math.sin(a) * z); c.fill(); }
    c.restore();
    if (!this.puffs.length) for (let i = 0; i < 4; i++) this.puffs.push(this.puff(i));
    const span = w + 900;
    for (let i = 0; i < 7; i++) {
      const im = this.puffs[i % 4], s = 0.55 + rnd(i + 3) * 0.75, W = (im.width / this.dpr) * s, H = (im.height / this.dpr) * s;
      const x = ((((i * 0.153 + 0.04) * span + this.t * (3 + s * 4) - this.x * 0.05 * s) % span) + span) % span - 450;
      c.globalAlpha = p.cloudA; c.drawImage(im, x, y * (0.97 - 0.17 * (i % 3) - 0.1 * rnd(i + 8)) - H, W, H);
    }
    c.globalAlpha = 1;
    // A plane on its way to Changi
    const px = ((this.t * 16 + w * 0.12) % (w + 300)) - 100, py = y * 0.13 + px * 0.022, q = clamp(w / 1400, 0.6, 1.2) * 0.8;
    c.save(); c.translate(px, py); c.rotate(0.03); c.scale(q, q); c.fillStyle = css(mix(p.white, p.mid, 0.15));
    c.beginPath(); c.ellipse(0, 0, 19, 2.6, 0, 0, TAU); c.moveTo(-17, -1); c.lineTo(-23, -9); c.lineTo(-18, -9); c.lineTo(-10, -1); c.moveTo(4, 0); c.lineTo(-9, 9); c.lineTo(-5, 9); c.lineTo(9, 0); c.fill();
    if (p.lit > 0.3 && this.t % 1.3 < 0.12) { c.fillStyle = '#fff'; c.beginPath(); c.arc(-5, 8, 3, 0, TAU); c.fill(); }
    c.restore();
    if (p.lit > 0.7) this.show(c, (p.lit - 0.7) / 0.3);
  }

  /** Light beams from the SkyPark, and fireworks. */
  private show(c: Ctx, k: number) {
    const { t, up } = this, x = this.toX(MARKS.mbs[0]), y = this.horizon - deg('mbs', 200) * up, L = Math.hypot(this.w, this.hgt) * 0.7;
    c.save(); c.globalCompositeOperation = 'lighter';
    if (this.place.id === 'marina' && !this.trip) {
    [[-4, '120 200 255'], [-1.5, '255 120 200'], [1.5, '120 255 220'], [5, '170 150 255']].forEach(([o, col], i) => {
      const a = -Math.PI / 2 + Math.sin(t * 0.32 + i * 1.9) * 0.62 + (i - 1.5) * 0.16, bx = x + (o as number) * this.ppd, g = c.createRadialGradient(bx, y, 0, bx, y, L);
      g.addColorStop(0, `rgb(${col} / ${0.34 * k})`); g.addColorStop(0.35, `rgb(${col} / ${0.12 * k})`); g.addColorStop(1, `rgb(${col} / 0)`); c.fillStyle = g;
      c.beginPath(); c.moveTo(bx, y); c.lineTo(bx + Math.cos(a - 0.022) * L, y + Math.sin(a - 0.022) * L); c.lineTo(bx + Math.cos(a + 0.022) * L, y + Math.sin(a + 0.022) * L); c.fill();
    });
    }
    c.lineCap = 'round';
    for (const b of this.bursts) {
      const q = (t - b.at) / 2.1; if (q > 1 || q < 0) continue;
      const R = 5.4 * up * (1 - (1 - q) ** 3), fall = q * q * 1.7 * up, col = ['255 206 120', '255 110 130', '130 220 255', '190 150 255', '150 255 190'][b.hue], fade = k * Math.min(1, 1.6 * (1 - q));
      if (q < 0.12) { const g = c.createRadialGradient(b.x, b.y, 0, b.x, b.y, 3 * up); g.addColorStop(0, `rgb(255 250 230 / ${0.8 * (1 - q / 0.12)})`); g.addColorStop(1, 'rgb(255 250 230 / 0)'); c.fillStyle = g; c.fillRect(b.x - 3 * up, b.y - 3 * up, 6 * up, 6 * up); }
      for (let ring = 0; ring < 3; ring++) {
        const n = [30, 20, 10][ring], r = R * [1, 0.68, 0.36][ring]; c.strokeStyle = `rgb(${ring === 1 ? '255 246 220' : col} / ${fade})`; c.lineWidth = Math.max(1.8, up * 0.11); c.beginPath();
        for (let i = 0; i < n; i++) { const a = (i / n) * TAU + ring * 0.3 + b.at, z = 0.9 + 0.1 * rnd(i + b.at), ex = b.x + Math.cos(a) * r * z, ey = b.y + Math.sin(a) * r * z + fall; c.moveTo(ex, ey); c.lineTo(ex - Math.cos(a) * r * 0.24 * (1 - q * 0.6), ey - Math.sin(a) * r * 0.24 * (1 - q * 0.6) - fall * 0.16); }
        c.stroke();
      }
    }
    c.restore();
  }

  /** Tall, flat-bottomed afternoon cumulus. */
  private puff(k: number) {
    const W = 460, H = 190, c = document.createElement('canvas'), p = P[this.to];
    c.width = W * this.dpr; c.height = H * this.dpr;
    const x = c.getContext('2d')!; x.scale(this.dpr, this.dpr);
    x.beginPath();
    for (let i = 0; i < 26; i++) {
      const u = rnd(i + k * 50), hump = Math.sin(Math.PI * u) ** 1.5 * (0.55 + 0.45 * rnd(k * 9 + Math.floor(u * 5)));
      const r = 14 + 34 * hump * (0.6 + 0.6 * rnd(i + k * 77)), cx = 45 + u * (W - 90), cy = H - 12 - hump * (H - 62) * rnd(i + k * 33 + 9);
      x.moveTo(cx + r, cy); x.arc(cx, cy, r, 0, TAU);
    }
    x.moveTo(W - 70, H - 40); x.ellipse(W / 2, H - 40, W / 2 - 70, 34, 0, 0, TAU);
    const g = x.createLinearGradient(0, 10, 0, H); g.addColorStop(0, css(p.cloud)); g.addColorStop(0.55, css(mix(p.cloud, p.shade, 0.35))); g.addColorStop(1, css(p.shade, 0));
    x.fillStyle = g; x.fill();
    return c;
  }

  private chunk(i: number, sky: Sky) {
    const n = ((i % (360 / CHUNK)) + 360 / CHUNK) % (360 / CHUNK), key = `${sky}${n}`;
    let c = this.chunks.get(key);
    if (c) return c;
    if (this.chunks.size > 14) this.chunks.delete(this.chunks.keys().next().value!);
    c = document.createElement('canvas');
    c.width = Math.ceil(CHUNK * this.ppd * this.dpr); c.height = Math.ceil(12.5 * this.up * this.dpr);
    const x = c.getContext('2d')!;
    x.scale(this.dpr, this.dpr); x.translate(0, 12.5 * this.up);
    this.paint(x, n * CHUNK, P[sky]);
    this.chunks.set(key, c);
    return c;
  }

  private drawCity(c: Ctx) {
    const { w, ppd, up, horizon: y, pal: p, t } = this, size = CHUNK * ppd, H = 12.5 * up, left = this.bearing - w / 2 / ppd;
    const g = c.createLinearGradient(0, y, 0, this.hgt); g.addColorStop(0, css(p.water)); g.addColorStop(0.75, css(p.deep));
    c.fillStyle = g; c.fillRect(0, y, w, this.hgt - y);
    const list: [HTMLCanvasElement, number, number][] = [];
    for (let i = Math.floor(left / CHUNK); i * CHUNK < left + w / ppd; i++) {
      const at = (i * CHUNK - left) * ppd;
      if (this.fade < 1) list.push([this.chunk(i, this.old), at, 1]);
      list.push([this.chunk(i, this.to), at, this.fade]);
    }
    const flyer = this.toX(MARKS.flyer[0]);
    this.flyer(c, flyer);
    for (const [im, at, a] of list) { c.globalAlpha = a; c.drawImage(im, at, y - H, size + 0.6, H); }
    // Reflection, broken up by the ripples
    const deep = Math.min(H * 0.6, this.hgt * 0.2), rows = Math.round(deep / 3.5);
    for (let r = 0; r < rows; r++) {
      const k = r / rows, sy = 1 - (r + 1) / rows, shift = Math.sin(r * 1.9 + t * 1.7) * (0.6 + k * 5);
      for (const [im, at, a] of list) {
        c.globalAlpha = a * 0.42 * (1 - k) ** 1.2;
        c.drawImage(im, 0, sy * im.height, im.width, im.height / rows, at + shift, y + (r * deep) / rows, size + 0.6, deep / rows + 0.4);
      }
    }
    // The sun's road on the water, and the colours of the show
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 46; i++) { const d = i / 46, yy = y + 3 + d * d * (this.ground - y) * 0.92, half = this.sun.r * (0.35 + d * 1.5) * (0.35 + 0.65 * Math.abs(Math.sin(t * 1.3 + i * 2.7))); c.fillStyle = css(p.glow, (0.1 + p.glowA * 0.42) * (1 - d * 0.75)); c.beginPath(); c.ellipse(this.sun.x + Math.sin(i * 5.1 + t * 0.8) * this.sun.r * 0.35 * (0.3 + d), yy, half, 0.8 + d * 1.5, 0, 0, TAU); c.fill(); }
    if (p.lit > 0.7) for (const b of this.bursts) {
      const q = (t - b.at) / 2.1; if (q > 1) continue;
      const R = 7 * up, g = c.createRadialGradient(0, 0, 0, 0, 0, R), col = ['255 206 120', '255 110 130', '130 220 255', '190 150 255', '150 255 190'][b.hue]; g.addColorStop(0, `rgb(${col} / ${0.42 * (1 - q)})`); g.addColorStop(1, `rgb(${col} / 0)`);
      c.save(); c.beginPath(); c.rect(0, y, w, this.hgt); c.clip(); c.translate(b.x, y + 1.6 * up); c.scale(1, 0.55); c.fillStyle = g; c.fillRect(-R, -R, 2 * R, 2 * R); c.restore();
    }
    c.restore();
    c.fillStyle = css(p.white);
    for (let i = 0; i < 70; i++) {
      const d = rnd(i + 400) ** 1.4, yy = y + 5 + d * (this.hgt * 0.24), tw = Math.sin(t * (0.8 + rnd(i)) + i * 7), span = w + 200;
      if (tw < 0) continue;
      const xx = (((rnd(i + 90) * span - this.lx * (0.17 + d * 0.3)) % span) + span) % span - 100;
      c.globalAlpha = tw * (0.16 + d * 0.22); c.fillRect(xx, yy, 12 + d * 46, 1 + d * 1.4);
    }
    c.globalAlpha = 1;
  }
  private toX(bearing: number) { return (((bearing - this.bearing + 540) % 360 + 360) % 360 - 180) * this.ppd + this.w / 2; }

  /** Paints one slice of the panorama, with x = 0 at bearing `start` and y = 0 at the waterline. */
  private paint(c: Ctx, start: number, p: Palette) {
    const { ppd, up } = this, X = (b: number) => (((b - start + 540) % 360 + 360) % 360 - 180) * ppd, W = CHUNK * ppd, lit = p.lit;
    const cols = [mix(p.far, p.low, 0.28), mix(p.far, p.near, 0.42), mix(p.near, p.far, 0.12)];
    [2, 1, 0].forEach((band, depth) => {
      const a = skyline.bands[band];
      for (let i = 0; i < a.length; i += 4) {
        const w = (a[i + 1] / 100) * ppd, x = X(a[i] / 100 + a[i + 1] / 200) - w / 2, hh = (a[i + 2] / 100) * up, cat = a[i + 3], r = rnd(i + band * 991);
        if (x > W || x + w < 0) continue;
        const home = cat === 1 || cat === 4 || cat === 5, base = mix(cols[depth], home ? p.warm : p.steel, (home ? 0.85 : 0.25) * (0.25 + depth * 0.25) * (0.4 + r));
        c.fillStyle = css(base); c.fillRect(x, -hh, w, hh);
        if (hh > 14 && w > 5) {
          c.fillStyle = `rgb(255 255 255 / ${p.edge * (0.5 + r)})`; c.fillRect(x, -hh, w * (0.25 + r * 0.25), hh);
          if (r > 0.45) { c.fillStyle = css(base); c.fillRect(x + w * 0.25, -hh - 2 - r * 3, w * 0.4, 4 + r * 3); }
          if (depth) {
            c.fillStyle = css(p.top, 0.13);
            const gap = depth > 1 ? 4.2 : 3.4;
            if (r > 0.5) for (let y = gap; y < hh; y += gap) c.fillRect(x + 1, -hh + y, w - 2, 1); else for (let q = 2.5; q < w - 1; q += gap) c.fillRect(x + q, -hh + 2, 1, hh);
          }
        }
        if (lit) {
          const gx = depth > 1 ? 4.6 : 3.8, gy = depth > 1 ? 5 : 4.2;
          for (let y = 4; y < hh - 3; y += gy) for (let q = 2; q < w - 2.5; q += gx) {
            const s = rnd(i * 3.1 + y * 17.3 + q * 5.7);
            if (s < lit * (0.26 + depth * 0.09)) { c.fillStyle = s < 0.05 ? 'rgb(190 232 255 / .9)' : `rgb(255 ${200 + ((s * 900) % 40)} 130 / ${0.4 + depth * 0.22})`; c.fillRect(x + q, -hh + y, 1.9, 1.9); }
          }
        }
      }
    });
    // Haze gathers low over the city, so the landmarks in front stand out
    const hz = c.createLinearGradient(0, -6 * up, 0, 0); hz.addColorStop(0, css(p.low, 0)); hz.addColorStop(1, css(p.low, lit > 0.7 ? 0.22 : 0.5));
    c.save(); c.globalCompositeOperation = 'source-atop'; c.fillStyle = hz; c.fillRect(0, -6 * up, W, 6 * up); c.restore();
    const at = (id: string, pad: number, draw: (x: number) => void) => { const x = X(MARKS[id][0]); if (x > -pad * ppd && x < W + pad * ppd) draw(x); };
    at('stadium', 6, (x) => {
      const r = deg('stadium', 155) * ppd, hh = deg('stadium', 80) * up;
      this.dome(c, x, r, hh, p, 9);
    });
    at('esplanade', 5, (x) => { for (const s of [-1, 1]) this.dome(c, x + s * 1.35 * ppd, 1.45 * ppd, 1.25 * up, p, 7, true); });
    at('artscience', 3, (x) => this.lotus(c, x, 1.7 * ppd, deg('artscience', 60) * up, p));
    at('mbs', 9, (x) => this.sands(c, x, p));
    this.canopy(c, start, p, 0.75, 3, mix(p.tree2, p.far, 0.35));
    at('flowerdome', 8, (x) => this.dome(c, x, deg('flowerdome', 80) * ppd, deg('flowerdome', 42) * up, p, 16));
    at('cloudforest', 6, (x) => this.dome(c, x, deg('cloudforest', 46) * ppd, deg('cloudforest', 56) * up, p, 11));
    at('supertrees', 7, (x) => {
      [[-4.6, 25], [4.4, 25], [-3.3, 37], [3.1, 30], [-1.9, 30], [1.7, 42], [-0.4, 50], [-5.6, 30]].forEach(([o, m], i) => this.supertree(c, x + o * ppd, deg('supertrees', m) * 1.35 * up, p, i));
    });
    this.canopy(c, start, p, 0.42, 1.7, p.tree);
    c.fillStyle = css(mix(p.white, p.far, 0.45)); c.fillRect(0, -2.5, W, 2.5);
    if (lit) for (let i = 0; i < CHUNK * 1.2; i++) { c.fillStyle = `rgb(255 214 140 / ${0.85 * lit})`; c.fillRect((i / 1.2) * ppd, -5, 2, 2); }
  }

  private canopy(c: Ctx, start: number, p: Palette, high: number, wide: number, col: RGB) {
    const { ppd, up } = this; c.fillStyle = css(col); c.beginPath();
    for (let i = -3; i < CHUNK * wide + 3; i++) {
      const n = Math.round(start * wide) + i, m = ((n % Math.round(360 * wide)) + 360 * wide) % (360 * wide), r = (0.45 + rnd(m + wide * 50) * 0.55) * (ppd / wide) * 0.85, x = (n / wide - start) * ppd, y = -(0.35 + 0.65 * rnd(m + 7)) * high * up;
      c.moveTo(x + r, y); c.ellipse(x, y, r, r * 0.62, 0, 0, TAU);
    }
    c.rect(0, -high * up * 0.45, CHUNK * ppd, high * up * 0.45); c.fill();
  }

  private sands(c: Ctx, x: number, p: Palette) {
    const { ppd, up } = this, H = deg('mbs', 193) * up, T = deg('mbs', 207) * up;
    for (const o of [-4.75, -1.05, 2.65]) {
      const l = x + o * ppd, w = 2.75 * ppd, g = c.createLinearGradient(l, 0, l + w, 0);
      g.addColorStop(0, css(mix(p.white, p.steel, 0.1))); g.addColorStop(0.48, css(mix(p.white, p.steel, 0.28))); g.addColorStop(0.52, css(mix(p.steel, p.near, 0.25))); g.addColorStop(1, css(mix(p.steel, p.near, 0.5)));
      c.fillStyle = g; c.beginPath(); c.moveTo(l - 0.24 * ppd, 0); c.quadraticCurveTo(l, -H * 0.4, l, -H); c.lineTo(l + w, -H); c.quadraticCurveTo(l + w, -H * 0.4, l + w + 0.24 * ppd, 0); c.fill();
      const f = H / 42;
      for (let i = 1; i < 42; i++) {
        c.fillStyle = css(p.near, 0.24); c.fillRect(l, -i * f, w, Math.max(0.8, f * 0.22));
        if (p.lit) for (let q = 0; q < 11; q++) if (rnd(i * 13 + q * 7 + o * 91) < p.lit * 0.42) { c.fillStyle = `rgb(255 222 158 / ${0.5 + 0.4 * p.lit})`; c.fillRect(l + 2 + (q / 11) * (w - 3), -i * f - f * 0.55, w / 15, f * 0.42); }
      }
    }
    // The SkyPark: a hull with its long overhang to the north
    c.fillStyle = css(mix(p.white, p.steel, 0.05)); c.beginPath(); c.moveTo(x - 6 * ppd, -T); c.lineTo(x + 8 * ppd, -T - 0.12 * up);
    c.quadraticCurveTo(x + 6.6 * ppd, -H + 0.02 * up, x + 5 * ppd, -H + 0.08 * up); c.lineTo(x - 5 * ppd, -H + 0.08 * up); c.quadraticCurveTo(x - 5.8 * ppd, -H - 0.1 * up, x - 6 * ppd, -T); c.fill();
    c.fillStyle = css(p.near, 0.35); c.fillRect(x - 5.2 * ppd, -H - 0.02 * up, 10.6 * ppd, 0.09 * up);
    c.fillStyle = css(p.tree2); for (let i = 0; i < 24; i++) { c.beginPath(); c.arc(x + (-5.6 + i * 0.5 + rnd(i) * 0.3) * ppd, -T - 0.08 * up, (0.09 + rnd(i + 4) * 0.1) * ppd, 0, TAU); c.fill(); }
    if (p.lit) { c.fillStyle = `rgb(255 226 160 / ${p.lit})`; c.fillRect(x - 5.7 * ppd, -T + 1, 13 * ppd, 1.6); }
  }

  private dome(c: Ctx, x: number, r: number, hh: number, p: Palette, ribs: number, spiky = false) {
    const g = c.createLinearGradient(x - r, -hh, x + r, 0);
    g.addColorStop(0, css(mix(p.white, p.steel, 0.12))); g.addColorStop(0.55, css(mix(p.steel, p.white, 0.25))); g.addColorStop(1, css(mix(p.steel, p.near, 0.35)));
    c.save(); c.beginPath(); c.ellipse(x, 0, r, hh, 0, Math.PI, TAU); c.closePath(); c.fillStyle = g; c.fill(); c.clip();
    if (p.lit) { const l = c.createRadialGradient(x, 0, 2, x, 0, r); l.addColorStop(0, `rgb(255 214 140 / ${0.55 * p.lit})`); l.addColorStop(1, 'rgb(255 214 140 / 0)'); c.fillStyle = l; c.fillRect(x - r, -hh, r * 2, hh); }
    c.strokeStyle = css(p.white, 0.55); c.lineWidth = 0.9;
    for (let i = 1; i < ribs; i++) { const k = -1 + (2 * i) / ribs; c.beginPath(); c.ellipse(x, 0, Math.abs(k) * r + 0.1, hh, 0, k < 0 ? Math.PI : -Math.PI / 2, k < 0 ? Math.PI * 1.5 : 0); c.stroke(); }
    c.beginPath(); for (const k of [0.35, 0.68]) { c.moveTo(x - r, -hh * k); c.lineTo(x + r, -hh * k); } c.globalAlpha = 0.5; c.stroke();
    c.restore();
    if (spiky) { c.fillStyle = css(p.steel); for (let i = 1; i < 14; i++) { const a = Math.PI * (1 + i / 14), px = x + Math.cos(a) * r, py = Math.sin(a) * hh; c.beginPath(); c.moveTo(px - 2, py + 1); c.lineTo(px + Math.cos(a) * 3, py - 3.5); c.lineTo(px + 2, py + 1); c.fill(); } }
  }

  private lotus(c: Ctx, x: number, r: number, hh: number, p: Palette) {
    for (const [a, l] of [[-1.15, 0.72], [1.15, 0.8], [-0.78, 0.86], [0.78, 0.95], [-0.4, 0.95], [0.4, 1.02], [0, 1]]) {
      const tx = x + Math.sin(a) * r * 1.15, ty = -hh * l * (0.45 + 0.55 * Math.cos(a)), nx = Math.cos(a) * r * 0.24, ny = Math.sin(a) * r * 0.24;
      c.fillStyle = css(mix(p.white, p.steel, 0.12 + Math.abs(a) * 0.3)); c.beginPath(); c.moveTo(x, 0); c.quadraticCurveTo(x + (tx - x) * 0.35 - nx * 1.7, ty * 0.6, tx - nx, ty - ny); c.lineTo(tx + nx, ty + ny * 0.6); c.quadraticCurveTo(x + (tx - x) * 0.6 + nx * 1.5, ty * 0.45, x, 0); c.fill();
    }
  }

  private supertree(c: Ctx, x: number, hh: number, p: Palette, i: number) {
    const r = hh * 0.42, col = p.lit > 0.7 ? mix([196, 84, 214], [90, 120, 255], rnd(i + 2)) : mix([158, 58, 110], p.near, p.lit * 0.4);
    c.fillStyle = css(mix(col, p.tree2, 0.4)); c.beginPath(); c.moveTo(x - hh * 0.075, 0); c.quadraticCurveTo(x - hh * 0.03, -hh * 0.5, x - hh * 0.05, -hh * 0.74); c.lineTo(x + hh * 0.05, -hh * 0.74); c.quadraticCurveTo(x + hh * 0.03, -hh * 0.5, x + hh * 0.075, 0); c.fill();
    c.strokeStyle = css(col); c.lineWidth = Math.max(0.9, hh * 0.013);
    if (p.lit > 0.7) { const g = c.createRadialGradient(x, -hh * 0.85, 0, x, -hh * 0.85, r * 1.5); g.addColorStop(0, css(col, 0.45)); g.addColorStop(1, css(col, 0)); c.fillStyle = g; c.fillRect(x - r * 1.5, -hh * 0.85 - r * 1.5, r * 3, r * 3); }
    for (let k = 0; k <= 12; k++) { const u = -1 + k / 6; c.beginPath(); c.moveTo(x + u * hh * 0.045, -hh * 0.5); c.quadraticCurveTo(x + u * r * 0.22, -hh * 0.82, x + u * r, -hh * (0.97 + 0.03 * Math.abs(u))); c.stroke(); }
    c.beginPath(); c.ellipse(x, -hh * 0.985, r, hh * 0.03, 0, 0, TAU); c.stroke();
  }

  private flyer(c: Ctx, x: number) {
    const { ppd, up, horizon: y, pal: p, t } = this, R = deg('flyer', 75) * ppd * 1.1, cy = y - deg('flyer', 90) * up;
    if (x < -R * 1.2 || x > this.w + R * 1.2) return;
    const col = css(mix(p.white, p.steel, 0.1)), dim = css(mix(p.white, p.far, 0.45), 0.75);
    c.strokeStyle = dim; c.lineWidth = 0.8; c.beginPath();
    for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU + t * 0.02; c.moveTo(x, cy); c.lineTo(x + Math.cos(a) * R, cy + Math.sin(a) * R); } c.stroke();
    c.strokeStyle = col; c.lineWidth = Math.max(2.4, R * 0.035); c.beginPath(); c.moveTo(x, cy); c.lineTo(x - R * 0.45, y); c.moveTo(x, cy); c.lineTo(x + R * 0.45, y); c.stroke();
    c.lineWidth = Math.max(1.8, R * 0.028); c.beginPath(); c.arc(x, cy, R, 0, TAU); c.stroke();
    c.lineWidth = 0.9; c.beginPath(); c.arc(x, cy, R * 0.93, 0, TAU); c.stroke();
    if (p.lit > 0.05) { c.save(); c.globalAlpha = p.lit; c.shadowColor = '#ff5a8a'; c.shadowBlur = 14; c.strokeStyle = '#ff86a0'; c.lineWidth = 1.8; c.beginPath(); c.arc(x, cy, R, 0, TAU); c.stroke(); c.restore(); }
    c.fillStyle = col; for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU + t * 0.02; c.beginPath(); c.arc(x + Math.cos(a) * R * 1.045, cy + Math.sin(a) * R * 1.045, Math.max(1.6, R * 0.032), 0, TAU); c.fill(); }
    c.beginPath(); c.arc(x, cy, R * 0.06, 0, TAU); c.fill();
  }

  private drawBoats(c: Ctx) {
    const { w, pal: p, t, unit: u } = this, span = w + 700, wrap = (v: number) => ((v % span) + span) % span - 350;
    // Dragon boat crew, who really do train here
    const dx = wrap(w * 0.2 + 350 + t * 21 - this.lx * 0.24), dy = this.horizon + (this.ground - this.horizon) * 0.13, q = u * 0.055, beat = Math.sin(t * 4.4);
    c.save(); c.translate(dx, dy); c.scale(q, q); c.fillStyle = css(mix([224, 52, 43], p.deep, p.lit * 0.5)); c.beginPath(); c.moveTo(-76, -5); c.quadraticCurveTo(0, 13, 72, -5); c.lineTo(80, -15); c.lineTo(66, -4); c.lineTo(-70, -2); c.fill();
    for (let i = 0; i < 10; i++) {
      const X = -56 + i * 12; c.fillStyle = css(mix([244, 180, 60], p.deep, p.lit * 0.55)); c.fillRect(X + beat * 1.6, -13, 6, 11); c.fillStyle = css(mix([96, 58, 44], p.deep, p.lit * 0.3)); c.beginPath(); c.arc(X + 4 + beat * 2.6, -16, 3, 0, TAU); c.fill();
      c.strokeStyle = css(p.white, 0.8); c.lineWidth = 1.2; c.beginPath(); c.moveTo(X + 6, -9); c.lineTo(X + 7 + beat * 5, 6); c.stroke();
    }
    c.restore();
    if (this.ride !== 'boat') {
      c.save(); c.translate(wrap(w * 0.93 + (w < 700 ? 560 : 300) - t * 13 - this.lx * 0.3), this.horizon + (this.ground - this.horizon) * 0.36); c.scale(-u * 0.5, u * 0.5); c.lineCap = c.lineJoin = 'round';
      bumboat(c, p, { roll: 0, crank: 0, t, speed: 40, facing: -1 }, false); c.restore();
    }
    c.save(); c.translate(wrap(w * 0.12 + 350 + t * 17 - this.lx * 0.55), this.horizon + (this.ground - this.horizon) * 0.55); c.scale(u * 0.62, u * 0.62); c.lineCap = c.lineJoin = 'round'; otters(c, p, t); c.restore();
  }

  private drawRide(c: Ctx) {
    const { w, pal: p, t, off } = this, k = RIDES[this.ride], u = Math.min(this.unit, (w * 0.94) / (2 * k.half)), reach = w / 2 + k.half * u + 40, x = w / 2 + clamp(this.v * 0.12, -w * 0.12, w * 0.12) + off * reach * this.facing;
    const roll = (this.x * this.facing + off * reach) / u;
    let y = this.ground;
    if (k.on === 'water') y = this.ground - u * (this.place.water ?? 3.3);
    if (k.on === 'air') {
      // The cable hangs a little under the cabin
      y = this.horizon - u * 1.2; if (this.ride === 'cablecar') { const show = 1 - Math.abs(off), sag = u * 0.9, up = u * 2.4;
      c.strokeStyle = css(mix(p.near, p.deep, 0.4), Math.min(1, show * 3)); c.lineWidth = Math.max(1.4, u * 0.09); c.beginPath(); c.moveTo(-10, y - up); c.quadraticCurveTo(x * 0.55, y - sag * 0.2, x, y); c.quadraticCurveTo(x + (w - x) * 0.45, y - sag * 0.2, w + 10, y - up); c.stroke(); }
    }
    c.save(); c.translate(x, y); c.scale(u * this.facing, u); c.lineCap = c.lineJoin = 'round';
    if (k.on === 'road') { c.fillStyle = 'rgb(0 0 0 / .2)'; c.beginPath(); c.ellipse(0, 0.04, k.half, 0.2, 0, 0, TAU); c.fill(); }
    k.draw(c, p, { roll, crank: Math.abs(this.v) > 6 || off ? this.crank : 0.5, t, speed: this.v + off * 200, facing: this.facing, sign: this.place.name });
    c.restore();
  }

  /** What stands between the water and the footpath. */
  private drawShore(c: Ctx) {
    const { w, hgt, ground: g, unit: u, pal: p } = this, top = g - u * 1.5, x0 = this.lx - w / 2;
    const each = (gap: number, pad: number, draw: (x: number, n: number) => void) => { for (let n = Math.floor((x0 - pad) / gap); n * gap < x0 + w + pad; n++) draw(n * gap - x0, n); };
    c.fillStyle = css(mix(p.deep, p.rail, 0.35)); c.fillRect(0, top - u * 0.55, w, u * 0.7);
    c.fillStyle = css(p.verge); c.fillRect(0, top, w, hgt - top);
    // Bougainvillea along the water
    each(u * 1.5, u * 3, (x, n) => {
      const bloom = rnd(Math.floor(n / 7)) > 0.42, r = u * (0.55 + rnd(n) * 0.35);
      c.fillStyle = css(rnd(n + 9) > 0.5 ? p.verge2 : mix(p.verge, p.verge2, 0.5)); c.beginPath(); c.ellipse(x, top + u * 0.1, r * 1.25, r, 0, 0, TAU); c.fill();
      if (bloom) for (let k = 0; k < 7; k++) { c.fillStyle = css(mix(rnd(k + n) > 0.4 ? [232, 62, 140] : [255, 128, 176], p.deep, p.lit * 0.42)); c.beginPath(); c.arc(x + (rnd(k * 3 + n) - 0.5) * r * 2.1, top - r * 0.75 + rnd(k * 7 + n) * r * 0.9, u * 0.13, 0, TAU); c.fill(); }
    });
    each(u * 68, u * 32, (x, n) => { for (const [o, hh] of [[26.5, 11.5], [30, 9.5]]) { c.save(); c.translate(x + o * u, top + u * 0.4); c.scale(u, u); palm(c, p, hh + rnd(n) * 1.4, this.t, n * 3 + o); c.restore(); } });
    c.strokeStyle = css(p.rail); c.lineWidth = Math.max(1.6, u * 0.09);
    c.beginPath(); for (const k of [2.0, 1.45, 0.95]) { c.moveTo(0, top - u * k + u * 0.4); c.lineTo(w, top - u * k + u * 0.4); } each(u * 3.2, 10, (x) => { c.moveTo(x, top - u * 1.65); c.lineTo(x, top + u * 0.3); }); c.stroke();
    each(u * 26, u * 6, (x) => {
      const X = x + u * 10, H = u * 9;
      c.strokeStyle = css(mix(p.rail, p.near, 0.25)); c.lineWidth = u * 0.17; c.beginPath(); c.moveTo(X, top + u * 0.4); c.lineTo(X, top - H); c.quadraticCurveTo(X, top - H - u * 0.6, X + u * 1.3, top - H - u * 0.6); c.stroke();
      if (p.lamp > 0.05) { const lx = X + u * 1.3, ly = top - H - u * 0.5, l = c.createRadialGradient(lx, ly, 0, lx, ly, u * 4); l.addColorStop(0, `rgb(255 226 160 / ${0.6 * p.lamp})`); l.addColorStop(1, 'rgb(255 226 160 / 0)'); c.fillStyle = l; c.fillRect(lx - u * 4, ly - u * 4, u * 8, u * 8); }
      c.fillStyle = p.lamp > 0.4 ? '#fff2cf' : css(p.rail); c.beginPath(); c.ellipse(X + u * 1.3, top - H - u * 0.5, u * 0.5, u * 0.16, 0, 0, TAU); c.fill();
    });
  }

  /** Footpath, people, road, and the plants close to the eye. The same everywhere. */
  private drawRoad(c: Ctx) {
    const { w, hgt, ground: g, unit: u, pal: p } = this, x0 = this.x - w / 2;
    const each = (gap: number, pad: number, draw: (x: number, n: number) => void) => { for (let n = Math.floor((x0 - pad) / gap); n * gap < x0 + w + pad; n++) draw(n * gap - x0, n); };
    const walk = g - u * 1.25, road = g - u * 0.55;
    c.fillStyle = css(p.verge); c.fillRect(0, walk, w, hgt - walk);
    c.fillStyle = css(p.path); c.fillRect(0, walk, w, u * 0.8); c.fillStyle = css(mix(p.path, p.verge2, 0.2)); each(u * 2, 4, (x) => c.fillRect(x, walk, 1, u * 0.6));
    c.fillStyle = css(mix(p.path, p.white, 0.5)); c.fillRect(0, road - u * 0.1, w, u * 0.16);
    const tar = mix(mix(p.path, p.near, 0.62), p.deep, 0.12); c.fillStyle = css(tar); c.fillRect(0, road + u * 0.06, w, u * 2.2);
    c.fillStyle = css(p.line, 0.85); each(u * 4, u * 2, (x) => c.fillRect(x, g + u * 0.72, u * 1.9, u * 0.13));
    if (p.lamp > 0.05) each(u * 26, u * 9, (x) => { const X = x + u * 11.3, l = c.createRadialGradient(0, 0, 0, 0, 0, u * 7); l.addColorStop(0, `rgb(255 226 160 / ${0.34 * p.lamp})`); l.addColorStop(1, 'rgb(255 226 160 / 0)'); c.save(); c.translate(X, g); c.scale(1, 0.2); c.fillStyle = l; c.fillRect(-u * 7, -u * 6, u * 14, u * 14); c.restore(); });
    const span = Math.max(w + u * 16, u * 74);
    WALKERS.forEach((a, i) => {
      const x = ((((i * 0.21 + 0.1) * span + a.v * u * 0.9 * this.t - this.x) % span) + span) % span - u * 8;
      if (x > w + u * 8) return;
      c.save(); c.translate(x, walk + u * 0.5); c.scale(u * 0.9 * Math.sign(a.v), u * 0.9); walker(c, p, a, this.t + i); c.restore();
    });
    if (RIDES[this.ride].on === 'road') this.drawRide(c);
    // Long grass and leaves close to the eye
    each(u * 1.1, u * 3, (x, n) => {
      const hh = u * (0.6 + rnd(n + 40) * 1.1), X = x + rnd(n) * u, Y = road + u * 3.1; c.fillStyle = css(rnd(n + 3) > 0.5 ? p.verge2 : mix(p.verge, p.verge2, 0.45));
      for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(X + k * u * 0.12, Y); c.quadraticCurveTo(X + k * u * 0.3, Y - hh * 0.7, X + k * u * 0.5 + Math.sin(this.t * 1.3 + n) * u * 0.07, Y - hh); c.quadraticCurveTo(X + k * u * 0.45, Y - hh * 0.5, X + k * u * 0.12 + u * 0.16, Y); c.fill(); }
    });
    const lawn = c.createLinearGradient(0, road + u * 2.8, 0, hgt); lawn.addColorStop(0, css(p.verge2)); lawn.addColorStop(1, css(mix(p.verge2, p.deep, 0.35)));
    c.fillStyle = lawn; c.fillRect(0, road + u * 2.8, w, hgt);
    // Big leaves frame the picture
    const size = u * clamp(w / 105, 5.5, 13);
    for (const s of [-1, 1]) [[-0.62, 0.8, 0.35], [-0.12, 1, 0.12], [0.3, 0.86, 0], [0.72, 0.66, 0.05], [1.12, 0.5, 0.2]].forEach(([a, l, o], i) => {
      c.save(); c.translate((s < 0 ? 0 : w) + s * u * (0.6 - this.gaze * s * 0.7) - s * o * size * 0.5, hgt + size * 0.16); c.scale(-s, 1);
      leaf(c, css(mix(mix(p.verge2, p.verge, 0.25 + 0.5 * rnd(i + s + 4)), p.deep, 0.08)), css(mix(p.verge, p.line, 0.35), 0.75), size * l, a * 0.9 + Math.sin(this.t * 0.8 + i * 1.3 + s) * 0.02); c.restore();
    });
  }
}
