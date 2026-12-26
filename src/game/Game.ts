import type { Engine, Guest } from '../engine/Engine';
import { aboard } from '../travel/modes/boat';
import { HULLS } from '../travel/modes/boats';
import { GARAGE, type VehicleId } from '../travel/garage';
import { MODES } from '../travel/modes';
import type { TravelState, View } from '../travel/types';
import { vehicle } from '../travel/vehicles';
import { spot as lookout } from './core/air';
import { around, KINDS, suits, place, type Course, type Place } from './core/data';
import { clues, courseOf, mission, steps, type Mission } from './core/missions';
import { ahead, beside, CRAFTS, Guide, measure, spot, type Goal, type Ways } from './core/guide';
import { metresAt, pack, rivalOf, secondsAt, STEP, unpack, type Rival } from './core/ghost';
import { apply, fresh, type Gain, type Happened, type Save } from './core/progress';
import { advance, begin, GATE, progress, targets } from './core/session';
import { id, onDevice, type Store } from './core/store';
import * as THREE from 'three';
import { Markers, type Mark } from './markers';
import { snap } from './photos';
import type { Stage } from './stage';
import { chime } from './sound';

export type Tab = 'play' | 'missions' | 'island' | 'garage' | 'passport';
export interface Result { mission: Mission; /** What was reached on the way. */ got: string[]; secs: number; gains: Gain[]; medal: number; best: boolean; failed?: string; run?: string; foe?: { name: string; secs: number; own: boolean } }
/** What the display shows on the move. */
export interface Live { target?: { name: string; d: number; /** Radians to the right of where the player looks. */ turn: number }; count?: [number, number]; secs: number; /** Seconds behind the ghost. Ahead of it is below zero. */ gap?: number; /** 1 to 3: how near a hidden place is. */ warm: number; tick?: string; /** What the camera sees of a list of pictures to take, or '' when there is nothing in it. */ frame?: string; /** Hints to what still has to be found. */ clues?: string[] }

/** Modes the game plays with. Buses and cable cars go by themselves. */
export const RIDES = MODES.filter((m) => ['bicycle', 'scooter', 'car', 'boat', 'helicopter'].includes(m.id));
/** From here on, radians, the arrow means: turn round. */
export const ROUND = 2.3;
const HOUR = 16.6, SHOWN: Place['kind'][] = ['landmark', 'estate', 'park', 'hidden', 'waters'];

/** One game on one engine. React reads `save`, `live` and the rest after each `changed`. */
export class Game {
  save: Save = fresh(0, '');
  loaded = false; private shut = false;
  tab: Tab = 'play';
  /** Mission to open next in the list. */
  pick = '';
  live: Live = { secs: 0, warm: 0 };
  /** Shown one after the other. */
  gains: (Gain & { key: number })[] = [];
  result: Result | null = null;
  trip: TravelState | null = null;
  /** Who sent a link, until it is raced or put away. */
  rival: Rival | null = null;
  /** The earlier ride that goes along: a friend's, or the player's own best. */
  foe: { name: string; avatar: string; colour: string; secs: number; run: number[]; own: boolean } | null = null;
  /** False when the browser refuses to keep anything. */
  kept = true;
  private version = 0; private heard = new Set<() => void>(); private n = 0;
  private marks?: Markers; private eye?: THREE.Camera; private guest?: Guest; private floor?: Stage; private off: (() => void)[] = [];
  private fair = 0; private wait = 0; private last = { x: 0, y: 0, knocks: 0 }; private moved = 0; private next = 0; private dirty = false;
  private line: { c: Course; along: Float32Array; s: number; /** Metres beside it. */ off: number } | null = null;
  private guide: Guide; private aimed = '';
  private shot = ''; private shotIn = 0; private taken: string[] = []; private roof?: (x: number, y: number, reach: number) => number;
  /** What Explore had chosen, to put back afterwards. */
  private theirs: { mode: string; id: string; colour: string }[] = [];
  private view: View; private auto: boolean;

  constructor(readonly engine: Engine, readonly canvas: HTMLCanvasElement, ways: Ways, private store: Store = onDevice) {
    this.guide = new Guide(ways);
    const t = engine.travel;
    this.view = t.view; this.auto = t.auto;
    for (const m of ['car', 'bicycle', 'helicopter']) { const c = t.chosen(m); if (c) this.theirs.push({ mode: m, id: c.vehicle.id, colour: c.colour }); }
    t.auto = false;
  }
  async open(link = '') {
    const s = await this.store.load();
    if (this.shut) return;
    this.save = s; this.loaded = true; this.rival = rivalOf(link);
    const come = () => { const r = rivalOf(location.hash); if (r) { this.rival = r; this.tab = 'play'; if (this.engine.travel.active) this.engine.travel.setMenu(true); history.replaceState(null, '', '#game'); this.changed(); } };
    addEventListener('hashchange', come); this.off.push(() => removeEventListener('hashchange', come));
    if (s.active) { this.follow(mission.get(s.active.id)!); this.foe = this.own(s.active.id); }
    this.engine.setMode('real'); this.engine.setHour(this.hour); this.engine.clearSelection(); this.engine.focusArea(null);
    this.engine.invite((host) => {
      this.eye = host.camera; this.roof = host.roof;
      const m = (this.marks = new Markers((x, y) => host.ground(x, y)));
      return (this.guest = { root: m.root, tick: (dt) => { this.floor?.tick(dt); this.tick(dt); }, drawn: () => this.drawn(), dispose: () => m.dispose() });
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
    this.engine.controls.autoRotate = false; this.stage(null);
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
    const g = this.mission?.goal;
    if (this.trip?.mode === 'helicopter' && g?.type === 'air' && g.how === 'photo' && !this.result) {
      const [id] = this.framed();
      if (!id) { this.engine.travel.say('Nothing from the list is in the picture'); return; }
      this.play('step'); this.taken.push(id); this.shot = id; this.shotIn = 2;
      return;
    }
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
    t.choose(id, this.colour(id));
    if (t.active && at) await t.jumpTo(mode, at); else await e.startTravel(mode, at ?? (t.active ? undefined : this.save.at));
    if (t.active) { t.setMenu(false); this.last = { x: t.pose.x, y: t.pose.y, knocks: t.knocks }; this.wait = 0; }
    this.changed();
  }
  /** To another part of the island. What lies right there counts only after a short ride, so nobody collects the map by jumping. */
  async travelTo(modeId: string, to: { x: number; y: number }) { this.fair = 120; this.set('play'); await this.ride(modeId, { x: to.x, y: to.y, heading: 0 }); }
  // ------------------------------------------------------------ garage
  stage(s: Stage | null) { this.floor = s ?? undefined; if (this.guest) this.guest.stage = this.floor; }
  paint(id: string, hex: string) {
    this.save = { ...this.save, paint: { ...this.save.paint, [id]: hex } };
    if (this.save.ride[vehicle(id)?.mode ?? ''] === id) this.engine.travel.choose(id, hex);
    this.keep(); this.changed();
  }
  /** Makes a vehicle the one to go by. */
  prefer(id: string) {
    const v = vehicle(id);
    if (!v || !this.save.vehicles[id]) return;
    this.save = { ...this.save, ride: { ...this.save.ride, [v.mode]: id } };
    this.engine.travel.choose(id, this.colour(id));
    this.keep(); this.changed();
  }
  private colour(id: string) { return this.save.paint[id] ?? (id in GARAGE ? GARAGE[id as VehicleId].colours[0].hex : undefined); }

  /** Back to the hub with the city behind it. */
  rest() { this.note(); this.keep(); if (this.engine.travel.active) this.engine.stopTravel(); this.look(); this.changed(); }

  /** The player's own best ride on a route. */
  private own(id: string): Game['foe'] {
    const r = this.save.missions[id], run = r?.run && r.best ? unpack(r.run) : [];
    return run.length > 2 ? { name: 'Your best', avatar: this.save.avatar, colour: this.save.colour, secs: r.best!, run, own: true } : null;
  }
  /** A picture for the ghost, drawn from the one on the display. */
  face(svg: SVGSVGElement) {
    const copy = svg.cloneNode(true) as SVGSVGElement, img = new Image(), colour = this.foe?.colour ?? '#fff';
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); copy.setAttribute('width', '256'); copy.setAttribute('height', '256');
    img.onload = () => {
      const e = document.createElement('canvas'), c = e.getContext('2d')!;
      e.width = e.height = 256; c.beginPath(); c.arc(128, 128, 126, 0, 7); c.fillStyle = '#fff'; c.fill(); c.beginPath(); c.arc(128, 128, 114, 0, 7); c.clip(); c.fillStyle = colour; c.fillRect(0, 0, 256, 256); c.drawImage(img, 0, 0, 256, 256);
      const t = new THREE.CanvasTexture(e); t.colorSpace = THREE.SRGBColorSpace;
      if (this.shut) t.dispose(); else this.marks?.face(t, colour);
    };
    img.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  }
  start(m: Mission, rival?: Rival | null) {
    this.foe = rival ? { ...rival, run: unpack(rival.run), own: false } : this.own(m.id);
    if (rival) this.rival = null;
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
  drop() { this.foe = null; this.save = { ...this.save, active: null }; this.line = null; this.dirty = true; this.engine.setHour(this.hour); this.changed(); }
  private follow(m: Mission) {
    const c = courseOf(m);
    if (!c) { this.line = null; return; }
    this.line = { c, along: measure(c.line), s: 0, off: 0 };
  }

  /** Metres along the route, looked for near the last place and not beyond the gate after next. */
  private where(x: number, y: number) {
    const { c, along } = this.line!, gate = this.save.active!.gate, n = c.gates.length, len = along[along.length - 1];
    return beside({ line: c.line, along }, x, y, Math.max(0, (gate / n) * len - 60), Math.min(len, ((gate + 1) / n) * len + 40));
  }
  /** The place to lead to. The nearest one, but not a new one at every corner: only when another is twice as near. */
  private choose(goals: ReturnType<typeof targets>) {
    const was = goals.find((g) => g.id === this.aimed), g = !was || this.line || goals[0].d < was.d * 0.5 ? goals[0] : was;
    this.aimed = g?.id ?? '';
    return g;
  }
  /** Is the player on the route of the mission? Then its own line leads. */
  private get onCourse() { return !!this.line && !!this.save.active && !this.result && (!CRAFTS[this.line.c.mode] || this.line.off < 35); }
  /** The way to show on the round map. */
  get way() { return this.guide.way && !this.onCourse ? this.guide.way.line : this.save.active ? this.line?.c.line ?? null : null; }

  private tick(dt: number) {
    const t = this.engine.travel, a = this.save.active, m = this.mission;
    if (!t.active || !t.mode) { this.marks?.show([], { x: 0, y: 0 }, 0, dt); this.marks?.ghost(null, this.eye!, 0, 1); this.marks?.lead(null, null, 0, 0); return; }
    const { x, y, heading } = t.pose, raise = Math.max(0, t.altitude - this.ground(x, y));
    const goals = a && m && !this.result ? targets(a, x, y, this.save) : [], to = this.choose(goals), goal: Goal | null = to ? { ...to, r: place.get(to.id)?.r ?? GATE[t.mode.id] ?? 12 } : null, craft = CRAFTS[t.mode.id];
    this.show(goals, x, y, raise, dt);
    if (this.trip?.paused || this.trip?.loading || this.result) { this.last = { x, y, knocks: t.knocks }; return; }
    if ((this.wait += dt) < 0.1) return;
    const step = this.wait, d = Math.hypot(x - this.last.x, y - this.last.y), m1 = d < 6 + step * 60 ? d : 0, bumps = t.knocks - this.last.knocks;
    this.wait = 0; this.last = { x, y, knocks: t.knocks };
    const road = t.road;
    this.guide.update(step, craft, { x, y, heading, edge: road?.id, against: road?.against }, this.onCourse ? null : goal);
    if (bumps) this.tell({ type: 'bump' });
    if ((this.moved += m1) > 25) {
      if (t.mode.id === 'boat') { const hull = aboard(), kind = Object.entries(HULLS).find(([, h]) => h === hull)?.[0]; if (kind && !this.save.vehicles[kind]) this.tell({ type: 'aboard', vehicle: kind }); }
      this.tell({ type: 'moved', mode: t.mode.id, m: this.moved }); this.moved = 0; }
    // Whoever flies over a place has not been there. Low and slow counts, and so does landing
    const air = t.mode.id === 'helicopter' ? t.flight?.air : undefined, up = !!air && (air.above > 45 || t.pose.speed > 12);
    const near = around(x, y, 360).filter(({ p }) => !air || suits(p, 'helicopter')), here = near.filter(({ p, d }) => !up && d < p.r).map(({ p }) => p), news = here.filter((p) => !this.save.found[p.id]), day = this.save.days;
    const today = Object.keys(day)[0], seen = new Set(day[today]?.seen);
    this.fair = Math.max(0, this.fair - m1);
    if (goal && !air && this.guide.arrived(goal)) { const p = place.get(goal.id); if (p && !here.includes(p)) { here.push(p); if (!this.save.found[p.id]) news.push(p); } }
    if (this.fair) here.length = 0;
    for (const p of here) if (!seen.has(p.id)) { this.tell({ type: 'reached', place: p.id }); if (news.includes(p) && SHOWN.includes(p.kind)) { this.shot = p.id; this.shotIn = 2; } }
    if (this.save.active && m) {
      let a = this.save.active;
      if (this.line && (a.run?.length ?? 0) < Math.min(2400, Math.floor(a.secs / STEP))) a = { ...a, run: [...(a.run ?? []), Math.max(a.run?.at(-1) ?? 0, Math.round(this.line.s))] };
      const r = advance(a, { mode: t.mode.id, x, y, air: air && { z: air.altitude, above: air.above, landed: air.landed, shot: this.taken.splice(0) }, dt: step, m: m1, bumps, here: here.map((p) => p.id), fresh: news.map((p) => p.id) });
      this.save = { ...this.save, active: r.a };
      if (r.tick) this.play('step');
      if (r.tick) this.live = { ...this.live, tick: r.tick };
      if (r.failed) { this.finish(m, r.a.secs, r.a.knocks, r.failed); return; }
      if (r.done) { this.finish(m, r.a.secs, r.a.knocks); return; }
    }
    if ((this.next -= step) > 0) return;
    this.next = 0.2;
    const active = this.save.active, aim = goal && this.aim(goal, t.pose.speed, x, y), hidden = near.find(({ p }) => p.kind === 'hidden' && !this.save.found[p.id]);
    this.live = {
      secs: active?.secs ?? 0, gap: active && this.foe && this.line ? active.secs - secondsAt(this.foe.run, this.line.s, this.foe.secs, this.line.along.at(-1)!) : undefined, tick: this.live.tick, warm: (air && this.secret(x, y)) ?? (hidden && !up ? (hidden.d < 90 ? 3 : hidden.d < 190 ? 2 : 1) : 0),
      count: active && m ? [progress(active), steps(m)] : undefined,
      frame: active && m?.goal.type === 'air' && m.goal.how === 'photo' && air ? lookout.get(this.framed()[0])?.name ?? '' : undefined, clues: active && m && air ? clues(m, active.got).map((p) => p.clue!) : undefined,
      target: aim && this.save.active ? { name: goal.name, d: aim.left, turn: this.turn(Math.atan2(aim.x - x, aim.y - y) - heading) } : undefined,
    };
    this.changed();
  }
  /** Where the arrow points: along the route of the mission, along the way to the goal, or straight there. */
  private aim(goal: Goal, speed: number, x: number, y: number) {
    const l = this.line, craft = CRAFTS[this.engine.travel.mode!.id], straight = { x: goal.x, y: goal.y, left: Math.hypot(goal.x - x, goal.y - y) };
    if (!craft) return straight;
    if (!l || !this.onCourse) return this.guide.aim(craft, speed, goal) ?? straight;
    const len = l.along.at(-1)!, gate = ((this.save.active!.gate + 1) / l.c.gates.length) * len;
    return l.s > len - 5 ? straight : { ...spot({ line: l.c.line, along: l.along }, Math.min(len, l.s + ahead(craft, speed))), left: Math.max(straight.left, gate - l.s) };
  }
  /** Radians to the right, up to half a turn. Turning round goes to the side with room, because beside a kerb the other one leads nowhere. */
  private turn(by: number) {
    const a = Math.atan2(Math.sin(by), Math.cos(by)), room = this.engine.travel.road?.room;
    return Math.abs(a) > ROUND && room ? Math.abs(a) * room : a;
  }
  /** Places on the list of pictures that the camera sees now, the best placed first. */
  private framed(): string[] {
    const g = this.mission?.goal, got = this.save.active?.got ?? [], eye = this.eye as THREE.PerspectiveCamera | undefined;
    if (g?.type !== 'air' || g.how !== 'photo' || !eye) return [];
    const v = new THREE.Vector3(), out: { id: string; off: number }[] = [], c = eye.position;
    for (const id of g.places) {
      if (got.includes(id)) continue;
      const p = lookout.get(id)!, z = this.ground(p.x, p.y) + p.up, d = Math.hypot(p.x - c.x, p.y + c.z);
      v.set(p.x, z, -p.y).project(eye);
      // Near enough to know what it is, and not cut off at the side
      if (v.z > 1 || Math.abs(v.x) > 0.62 || Math.abs(v.y) > 0.72 || d < 90 || d > (p.r * 3.4) / Math.tan((eye.fov * Math.PI) / 360)) continue;
      let hid = false;
      for (let i = 2; i < 26 && !hid; i++) { const f = i / 26; if (d * (1 - f) > p.r * 0.6) hid = (this.roof?.(c.x + (p.x - c.x) * f, -c.z + (p.y + c.z) * f, 0) ?? 0) > c.y + (z - c.y) * f; }
      if (!hid) out.push({ id, off: Math.hypot(v.x, v.y) });
    }
    return out.sort((a, b) => a.off - b.off).map((o) => o.id);
  }
  /** 1 to 3: how near something is that is only known by its clue. */
  private secret(x: number, y: number) {
    const m = this.mission, a = this.save.active;
    if (!m || !a || m.goal.type !== 'air' || !m.goal.secret) return undefined;
    const d = Math.min(...clues(m, a.got).map((p) => Math.hypot(p.x - x, p.y - y) / p.r));
    return d < 2 ? 3 : d < 5 ? 2 : d < 11 ? 1 : 0;
  }
  /** The way through a gate of the route, radians from north. */
  private through(x: number, y: number) {
    const { c, along } = this.line!, l = { line: c.line, along }, { s } = beside(l, x, y), a = spot(l, Math.max(0, s - 15)), b = spot(l, s + 15);
    return Math.atan2(b.x - a.x, b.y - a.y);
  }
  private ground(x: number, y: number) { return this.marks?.at(x, y) ?? 0; }

  private show(goals: ReturnType<typeof targets>, x: number, y: number, raise: number, dt: number) {
    const sky = this.engine.travel.mode!.id === 'helicopter', land = this.mission?.goal, rings = sky && !!this.line?.c.high;
    if (this.marks) this.marks.root.visible = !this.shot; // not in the player's pictures
    if (sky) raise = 0;
    const marks: Mark[] = rings ? [] : goals.slice(0, 4).map((g, i) => (sky ? { x: g.x, y: g.y, colour: '#ffd24a', h: 330, r: land?.type === 'air' && land.how === 'land' ? 24 : 40, faint: i > 0 } : { x: g.x, y: g.y, colour: '#ffd24a', h: this.line ? 26 : 90, r: this.line ? (this.line.c.mode === 'boat' ? 20 : 9) : 14, faint: !!this.line && i > 0 }));
    this.marks?.hoops(rings ? goals.map((g) => ({ x: g.x, y: g.y, z: g.z ?? 100, turn: this.through(g.x, g.y) })) : [], GATE.helicopter * 0.8);
    const aim = new Set(goals.map((g) => g.id));
    if (!sky || (this.engine.travel.flight?.air.above ?? 0) < 130) for (const { p, d } of around(x, y, 900)) if (marks.length < 7 && (!sky || suits(p, 'helicopter')) && p.kind !== 'hidden' && !this.save.found[p.id] && !aim.has(p.id) && d > p.r) marks.push({ x: p.x, y: p.y, colour: KINDS[p.kind].colour, h: 38, r: 9, faint: true });
    this.marks?.show(marks, { x, y }, raise, dt);
    if (this.line && this.save.active && !this.result) { const { s, d } = this.where(x, y); this.line.s = s; this.line.off = d; }
    const way = this.guide.way;
    if (this.line && this.onCourse) this.marks?.lead(this.line.c.line, this.line.along, this.line.s, this.line.c.mode === 'boat' ? 0.3 : raise, undefined, this.line.c.z);
    else if (way && goals.length) this.marks?.lead(way.line, way.along, this.guide.s, raise, way.up);
    else this.marks?.lead(null, null, 0, 0);
    this.marks?.ghost(this.shade(x, y), this.eye!, raise, this.line?.c.mode === 'boat' ? 2.4 : sky ? 6 : 1);
  }
  /** Where the ghost is now. */
  private shade(x: number, y: number) {
    const f = this.foe, l = this.line, a = this.save.active;
    if (!f || !l || !a || this.result || a.secs > f.secs + 4) return null;
    const { along, c } = l, s = metresAt(f.run, a.secs, f.secs, along.at(-1)!);
    let i = 1;
    while (i < along.length - 1 && along[i] < s) i++;
    const k = Math.min(1, (s - along[i - 1]) / (along[i] - along[i - 1] || 1)), gx = c.line[i * 2 - 2] + (c.line[i * 2] - c.line[i * 2 - 2]) * k, gy = c.line[i * 2 - 1] + (c.line[i * 2 + 1] - c.line[i * 2 - 1]) * k;
    return { x: gx, y: gy, d: Math.hypot(gx - x, gy - y), z: c.z && c.z[i - 1] + (c.z[i] - c.z[i - 1]) * k };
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
    const ghost = this.shade(x, y); if (ghost) dot(ghost, this.foe!.colour, 5, true);
    if (a) for (const g of targets(a, x, y, this.save).slice(0, this.line ? 1 : 3).reverse()) dot(g, '#ffd24a', 6, true);
  }
  /** Forgets everything. */
  async reset() { this.engine.stopTravel(); this.line = null; this.result = null; this.gains = []; this.tab = 'play'; this.save = fresh(Date.now(), id()); await this.store.save(this.save); this.look(); this.changed(); }

  private finish(m: Mission, secs: number, knocks: number, failed?: string) {
    const f = this.foe, got = this.save.active?.run, run = got?.length ? pack(got) : undefined;
    const gains = failed ? [] : this.tell({ type: 'done', mission: m.id, secs, knocks, run }, true), own = gains.find((g) => g.kind === 'mission');
    this.result = { mission: m, got: this.save.active?.got ?? [], secs, gains, medal: own?.medal ?? 0, best: !!own?.best, failed, run, foe: f ? { name: f.name, secs: f.secs, own: f.own } : undefined };
    this.foe = null;
    this.save = { ...this.save, active: null }; this.line = null; this.live = { secs: 0, warm: 0 };
    this.play(failed ? 'bad' : 'good');
    this.engine.travel.setMenu(true);
    this.keep(); this.changed();
  }
  /** Closes the result and rides on. */
  onward() { this.result = null; this.engine.setHour(this.hour); if (this.engine.travel.active) this.engine.travel.setMenu(false); this.changed(); }

  private drawn() {
    if (this.floor || !this.shot || --this.shotIn > 0) return;
    const id = this.shot; this.shot = '';
    snap(this.canvas, id, () => this.changed());
  }
}
