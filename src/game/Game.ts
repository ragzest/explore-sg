import type { Engine } from '../engine/Engine';
import { MODES } from '../travel/modes';
import type { TravelState, View } from '../travel/types';
import { around, course, KINDS, type Course, type Place } from './core/data';
import { courseOf, mission, type Mission } from './core/missions';
import { apply, fresh, type Gain, type Happened, type Save } from './core/progress';
import { advance, begin, progress, targets } from './core/session';
import { id, onDevice, type Store } from './core/store';
import { Markers, type Mark } from './markers';
import { snap } from './photos';
import { chime } from './sound';

export type Tab = 'play' | 'missions' | 'island' | 'passport';
export interface Result { mission: Mission; secs: number; gains: Gain[]; medal: number; best: boolean; failed?: string }
/** What the display shows on the move. */
export interface Live { target?: { name: string; d: number; /** Radians to the right of where the player looks. */ turn: number }; count?: [number, number]; secs: number; /** 1 to 3: how near a hidden place is. */ warm: number; tick?: string }

/** Modes the game plays with. Buses and cable cars go by themselves. */
export const RIDES = MODES.filter((m) => ['bicycle', 'scooter', 'car', 'boat'].includes(m.id));
const HOUR = 16.6, SHOWN: Place['kind'][] = ['landmark', 'estate', 'park', 'hidden', 'waters'];

/** One game on one engine. React reads `save`, `live` and the rest after each `changed`. */
export class Game {
  save: Save = fresh(0, '');
  loaded = false; private shut = false;
  tab: Tab = 'play';
  live: Live = { secs: 0, warm: 0 };
  /** Shown one after the other. */
  gains: (Gain & { key: number })[] = [];
  result: Result | null = null;
  trip: TravelState | null = null;
  /** False when the browser refuses to keep anything. */
  kept = true;
  private version = 0; private heard = new Set<() => void>(); private n = 0;
  private marks?: Markers; private off: (() => void)[] = [];
  private fair = 0; private wait = 0; private last = { x: 0, y: 0, knocks: 0 }; private moved = 0; private next = 0; private dirty = false;
  private line: { c: Course; along: Float32Array; s: number } | null = null;
  private shot = ''; private shotIn = 0;
  /** What Explore had chosen, to put back afterwards. */
  private theirs: { mode: string; id: string; colour: string }[] = [];
  private view: View; private auto: boolean;

  constructor(readonly engine: Engine, private canvas: HTMLCanvasElement, private store: Store = onDevice) {
    const t = engine.travel;
    this.view = t.view; this.auto = t.auto;
    for (const m of ['car', 'bicycle']) { const c = t.chosen(m); if (c) this.theirs.push({ mode: m, id: c.vehicle.id, colour: c.colour }); }
    t.auto = false;
  }
  async open() {
    const s = await this.store.load();
    if (this.shut) return;
    this.save = s; this.loaded = true;
    if (s.active) this.follow(mission.get(s.active.id)!);
    this.engine.setMode('real'); this.engine.setHour(this.hour); this.engine.clearSelection(); this.engine.focusArea(null);
    this.engine.invite((host) => {
      const m = (this.marks = new Markers((x, y) => host.ground(x, y)));
      return { root: m.root, tick: (dt) => this.tick(dt), drawn: () => this.drawn(), dispose: () => m.dispose() };
    });
    this.look();
    const away = () => { if (this.dirty) this.keep(); }, every = setInterval(away, 4000), hide = () => { if (document.hidden) away(); };
    addEventListener('pagehide', away); document.addEventListener('visibilitychange', hide);
    this.off.push(() => { clearInterval(every); removeEventListener('pagehide', away); document.removeEventListener('visibilitychange', hide); }, this.store.watch((s) => { if (!this.engine.travel.active) { this.save = s; this.changed(); } }));
    this.changed();
  }
  /** Leaves the engine as the game found it. The caller puts back the style and the time of day. */
  close() {
    const t = this.engine.travel;
    this.shut = true;
    if (this.loaded) { this.note(); this.keep(); }
    this.off.forEach((f) => f());
    this.engine.invite(null);
    this.engine.controls.autoRotate = false;
    if (t.active) this.engine.stopTravel();
    t.auto = this.auto; t.setView(this.view); t.onAction = undefined;
    for (const v of this.theirs) t.choose(v.id, v.colour);
  }

  // ------------------------------------------------------------ for React
  subscribe = (f: () => void) => { this.heard.add(f); return () => { this.heard.delete(f); }; };
  snapshot = () => this.version;
  changed() { this.version++; for (const f of this.heard) f(); }
  set(tab: Tab) { this.tab = tab; this.changed(); }
  /** The menu opened or closed. Escape rides on from the result too. */
  menu(on: boolean) { if (!on && this.result && this.trip) this.onward(); }
  async photo() {
    const b = await this.engine.photo();
    if (!b) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = 'explore-sg.jpg'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    this.engine.travel.say('Photo saved');
  }

  // ------------------------------------------------------------ progress
  private get mission() { return this.save.active ? mission.get(this.save.active.id) : undefined; }
  get hour() { return this.mission?.hour ?? HOUR; }
  tell(e: Happened, quiet = false) {
    const { save, gains } = apply(this.save, e, Date.now());
    this.save = save; this.dirty = true;
    if (!quiet) this.say(gains);
    return gains;
  }
  private play(name: Parameters<typeof chime>[0]) { if (this.trip?.sound) chime(name); }
  private say(gains: Gain[]) { if (gains.length) { this.play(gains.some((g) => g.kind === 'level' || g.kind === 'area') ? 'good' : 'place');  this.gains = [...this.gains, ...gains.map((g) => ({ ...g, key: ++this.n }))]; this.changed(); } }
  heardGain(key: number) { this.gains = this.gains.filter((g) => g.key !== key); this.changed(); }
  /** Writes where the player is into the save. */
  private note() {
    const t = this.engine.travel;
    if (!t.active || !t.mode) return;
    if (this.moved) { this.tell({ type: 'moved', mode: t.mode.id, m: this.moved }); this.moved = 0; }
    const { x, y, heading } = t.pose, at = { mode: t.mode.id, x: Math.round(x), y: Math.round(y), heading: +heading.toFixed(2) };
    this.save = { ...this.save, at, active: this.save.active && { ...this.save.active, at } };
  }
  private keep() { this.note(); this.dirty = false; void this.store.save(this.save).then((ok) => { if (ok !== this.kept) { this.kept = ok; this.changed(); } }); }

  // ------------------------------------------------------------ riding
  /** Behind the hub, the camera circles over the place where the player stopped. */
  private look() {
    const { x, y } = this.save.at;
    this.engine.flyTo({ x, y, dist: 900, polar: 1.12 }, !this.engine.travel.active);
    this.engine.controls.autoRotate = true; this.engine.controls.autoRotateSpeed = 0.35;
  }
  /** Sets off near a place, or goes on from where the player is. */
  async ride(modeId = this.save.at.mode, at?: { x: number; y: number; heading: number }) {
    const e = this.engine, t = e.travel, mode = RIDES.find((m) => m.id === modeId) ?? RIDES[0], id = this.save.ride[mode.id];
    this.result = null; this.tab = 'play';
    if (t.active && t.mode?.id === mode.id && !at) { t.setMenu(false); this.changed(); return; }
    e.controls.autoRotate = false;
    t.choose(id, this.save.paint[id]);
    if (t.active && at) await t.jumpTo(mode, at); else await e.startTravel(mode, at ?? (t.active ? undefined : this.save.at));
    if (t.active) { t.setMenu(false); this.last = { x: t.pose.x, y: t.pose.y, knocks: t.knocks }; this.wait = 0; }
    this.changed();
  }
  /** To another part of the island. What lies right there counts only after a short ride, so nobody collects the map by jumping. */
  async travelTo(modeId: string, to: { x: number; y: number }) { this.fair = 120; this.set('play'); await this.ride(modeId, { x: to.x, y: to.y, heading: 0 }); }
  /** Back to the hub with the city behind it. */
  rest() { this.note(); this.keep(); if (this.engine.travel.active) this.engine.stopTravel(); this.look(); this.changed(); }

  start(m: Mission) {
    this.fair = 0;
    this.save = { ...this.save, active: begin(m) }; this.dirty = true;
    this.live = { secs: 0, warm: 0 };
    this.follow(m); this.engine.setHour(this.hour);
    const now = this.engine.travel.mode?.id ?? this.save.at.mode, mode = m.modes.includes(now) ? now : m.modes[0];
    const away = mode !== now && !m.start ? { ...this.save.at } : undefined;
    return this.ride(mode, m.start ?? away);
  }
  /** Takes up the mission where it was left. */
  resume() {
    const a = this.save.active, m = this.mission;
    if (!a || !m) return this.ride();
    const t = this.engine.travel;
    if (t.active && m.modes.includes(t.mode!.id)) return this.ride(t.mode!.id);
    return this.ride(a.at?.mode ?? m.modes[0], a.at ?? m.start);
  }
  drop() { this.save = { ...this.save, active: null }; this.line = null; this.dirty = true; this.engine.setHour(this.hour); this.changed(); }
  private follow(m: Mission) {
    const c = courseOf(m);
    if (!c) { this.line = null; return; }
    const along = new Float32Array(c.line.length / 2);
    for (let i = 1; i < along.length; i++) along[i] = along[i - 1] + Math.hypot(c.line[i * 2] - c.line[i * 2 - 2], c.line[i * 2 + 1] - c.line[i * 2 - 1]);
    this.line = { c, along, s: 0 };
  }
  get route() { return this.line?.c; }

  /** Metres along the route, looked for near the last place and not beyond the gate after next. */
  private where(x: number, y: number) {
    const { c, along } = this.line!, gate = this.save.active!.gate, n = c.gates.length, len = along[along.length - 1];
    const from = Math.max(0, (gate / n) * len - 60), to = Math.min(len, ((gate + 1) / n) * len + 40);
    let best = Infinity, s = from;
    for (let i = 1; i < along.length; i++) {
      if (along[i] < from || along[i - 1] > to) continue;
      const ax = c.line[i * 2 - 2], ay = c.line[i * 2 - 1], ex = c.line[i * 2] - ax, ey = c.line[i * 2 + 1] - ay, l2 = ex * ex + ey * ey || 1, f = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l2));
      const d = (ax + ex * f - x) ** 2 + (ay + ey * f - y) ** 2;
      if (d < best) { best = d; s = along[i - 1] + Math.sqrt(l2) * f; }
    }
    return s;
  }

  private tick(dt: number) {
    const t = this.engine.travel, a = this.save.active, m = this.mission;
    if (!t.active || !t.mode) { this.marks?.show([], { x: 0, y: 0 }, 0, dt); this.marks?.lead(null, null, 0, 0); return; }
    const { x, y, heading } = t.pose, raise = Math.max(0, t.altitude - this.ground(x, y));
    const goals = a && m && !this.result ? targets(a, x, y, this.save) : [];
    this.show(goals, x, y, raise, dt);
    if (this.trip?.paused || this.trip?.loading || this.result) { this.last = { x, y, knocks: t.knocks }; return; }
    if ((this.wait += dt) < 0.1) return;
    const step = this.wait, d = Math.hypot(x - this.last.x, y - this.last.y), m1 = d < 6 + step * 60 ? d : 0, bumps = t.knocks - this.last.knocks;
    this.wait = 0; this.last = { x, y, knocks: t.knocks };
    if (bumps) this.tell({ type: 'bump' });
    if ((this.moved += m1) > 25) { this.tell({ type: 'moved', mode: t.mode.id, m: this.moved }); this.moved = 0; }
    const near = around(x, y, 360), here = near.filter(({ p, d }) => d < p.r).map(({ p }) => p), news = here.filter((p) => !this.save.found[p.id]), day = this.save.days;
    const today = Object.keys(day)[0], seen = new Set(day[today]?.seen);
    this.fair = Math.max(0, this.fair - m1);
    if (this.fair) here.length = 0;
    for (const p of here) if (!seen.has(p.id)) { this.tell({ type: 'reached', place: p.id }); if (news.includes(p) && SHOWN.includes(p.kind)) { this.shot = p.id; this.shotIn = 2; } }
    if (this.save.active && m) {
      const r = advance(this.save.active, { mode: t.mode.id, x, y, dt: step, m: m1, bumps, here: here.map((p) => p.id), fresh: news.map((p) => p.id) });
      this.save = { ...this.save, active: r.a };
      if (r.tick) this.play('step');
      if (r.tick) this.live = { ...this.live, tick: r.tick };
      if (r.failed) { this.finish(m, r.a.secs, r.a.knocks, r.failed); return; }
      if (r.done) { this.finish(m, r.a.secs, r.a.knocks); return; }
    }
    if ((this.next -= step) > 0) return;
    this.next = 0.2;
    const g = goals[0], active = this.save.active, hidden = near.find(({ p }) => p.kind === 'hidden' && !this.save.found[p.id]);
    this.live = {
      secs: active?.secs ?? 0, tick: this.live.tick, warm: hidden ? (hidden.d < 90 ? 3 : hidden.d < 190 ? 2 : 1) : 0,
      count: active && m ? [progress(active), m.goal.type === 'ride' ? m.goal.m : m.goal.type === 'route' ? course.get(m.goal.course)!.gates.length : m.goal.type === 'visit' ? m.goal.n ?? m.goal.places.length : m.goal.n] : undefined,
      target: g && { name: g.name, d: g.d, turn: Math.atan2(Math.sin(Math.atan2(g.x - x, g.y - y) - heading), Math.cos(Math.atan2(g.x - x, g.y - y) - heading)) },
    };
    this.changed();
  }
  private ground(x: number, y: number) { return this.floor?.(x, y) ?? 0; }
  private get floor() { return this.marks?.at; }

  private show(goals: ReturnType<typeof targets>, x: number, y: number, raise: number, dt: number) {
    const marks: Mark[] = goals.slice(0, 4).map((g, i) => ({ x: g.x, y: g.y, colour: '#ffd24a', h: this.line ? 26 : 90, r: this.line ? (this.line.c.mode === 'boat' ? 20 : 9) : 14, faint: !!this.line && i > 0 }));
    const aim = new Set(goals.map((g) => g.id));
    for (const { p, d } of around(x, y, 900)) if (marks.length < 7 && p.kind !== 'hidden' && !this.save.found[p.id] && !aim.has(p.id) && d > p.r) marks.push({ x: p.x, y: p.y, colour: KINDS[p.kind].colour, h: 38, r: 9, faint: true });
    this.marks?.show(marks, { x, y }, raise, dt);
    if (this.line && this.save.active && !this.result) { this.line.s = this.where(x, y); this.marks?.lead(this.line.c.line, this.line.along, this.line.s, this.line.c.mode === 'boat' ? 0.3 : raise); }
    else this.marks?.lead(null, null, 0, 0);
  }

  /** Draws what there is to find over the round map. Things too far away sit on its rim. */
  radar(c: CanvasRenderingContext2D, size: number, reach: number) {
    const { x, y, heading } = this.engine.travel.pose, r = size / 2, k = r / reach, a = this.save.active, cos = Math.cos(heading), sin = Math.sin(heading);
    const dot = (p: { x: number; y: number }, colour: string, w: number, rim: boolean) => {
      const dx = p.x - x, dy = p.y - y; let px = (dx * cos - dy * sin) * k, py = -(dx * sin + dy * cos) * k;
      const d = Math.hypot(px, py), edge = r - 9;
      if (d > edge) { if (!rim) return; px *= edge / d; py *= edge / d; }
      c.beginPath(); c.arc(r + px, r + py, w, 0, 7); c.fillStyle = colour; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
    };
    for (const { p } of around(x, y, reach)) if (p.kind !== 'hidden' && !this.save.found[p.id]) dot(p, KINDS[p.kind].colour, 4.5, false);
    if (a) for (const g of targets(a, x, y, this.save).slice(0, this.line ? 1 : 3).reverse()) dot(g, '#ffd24a', 6, true);
  }
  /** Forgets everything. */
  async reset() { this.engine.stopTravel(); this.line = null; this.result = null; this.gains = []; this.tab = 'play'; this.save = fresh(Date.now(), id()); await this.store.save(this.save); this.look(); this.changed(); }

  private finish(m: Mission, secs: number, knocks: number, failed?: string) {
    const gains = failed ? [] : this.tell({ type: 'done', mission: m.id, secs, knocks }, true), own = gains.find((g) => g.kind === 'mission');
    this.result = { mission: m, secs, gains, medal: own?.medal ?? 0, best: !!own?.best, failed };
    this.save = { ...this.save, active: null }; this.line = null; this.live = { secs: 0, warm: 0 };
    this.play(failed ? 'bad' : 'good');
    this.engine.travel.setMenu(true);
    this.keep(); this.changed();
  }
  /** Closes the result and rides on. */
  onward() { this.result = null; this.engine.setHour(this.hour); if (this.engine.travel.active) this.engine.travel.setMenu(false); this.changed(); }

  private drawn() {
    if (!this.shot || --this.shotIn > 0) return;
    const id = this.shot; this.shot = '';
    snap(this.canvas, id, () => this.changed());
  }
}
