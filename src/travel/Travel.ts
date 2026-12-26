import * as THREE from 'three';
import { Ahead } from './ahead';
import { step, type Craft } from './drive';
import { Input, type Action } from './input';
import { network } from './network';
import { Path, wrap } from './path';
import { Pilot } from './flight/pilot';
import { HIGH, RAMP } from './tunnels';
import { thud } from './sounds';
import { HEAD, solids, type Mover } from './solids';
import { VIEWS, type Context, type Course, type Flight, type Model, type Motion, type Move, type Pose, type Route, type Sound, type Speaker, type TravelMode, type TravelState, type Trip, type View } from './types';
import { fitted, usual, vehicle, type Vehicle } from './vehicles';
import { Where } from './where';

/** What travel needs from the engine. */
export interface Host extends Context {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; target: THREE.Vector3; canvas: HTMLCanvasElement;
  night(): number;
  /** Distance to the first building along a ray, up to `far`. */
  blocked(ray: THREE.Ray, far: number): number;
}

/** Direction from the craft to a camera behind it, at an angle above the ground. */
const slope = (yaw: number, el: number) => new THREE.Vector3(-Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el));
const ease = (t: number) => t * t * (3 - 2 * t);
const FOV: Record<View, number> = { third: 55, first: 66, high: 50, free: 55 };

/** On a calculated trip: metres beside the line, and radians off its direction, from which the craft still drives back onto it. */
const JOIN = 8, FACING = 1;
/** Metres from the line, and seconds without a way back, after which a new route is needed. */
const LOST = 30, WAIT = 3;
/** Seconds without a key until the craft follows its trip again. */
const HANDS = 2.5;

interface Guided {
  path: Path; s: number; paused: boolean; stop: number; wait: number; ahead: Ahead;
  /** The stop whose place lies on a stop line, and where to halt for it instead. */
  early?: { stop: number; s: number };
  /** Only on calculated trips: the user drives, seconds without a key, seconds without a way back, and when it arrived. */
  manual?: boolean; idle: number; lost: number; off: boolean; arrived: number;
  /** Radians that the craft points away from the line. */
  yaw: number; was: number;
  /** Metres from the place that the line gives it, right after it took up the trip. */
  gap: { x: number; y: number };
}

/** Runs one travel mode at a time: movement, camera, sound and guided routes. */
export class Travel {
  mode: TravelMode | null = null;
  view: View = 'third';
  private course?: Course;
  private courses = new Map<string, Course>();
  private models = new Map<string, Model>();
  private routeLists = new Map<string, Promise<Route[]>>();
  private model?: Model;
  private craft: Craft = { x: 0, y: 0, heading: 0, speed: 0, steer: 0, side: 0 };
  private input?: Input;
  readonly rig = new THREE.Group();
  private shade: THREE.Mesh;
  private last: Move = { x: 0, y: 0, hit: 0 };
  private distance = 0; private time = 0;
  private camYaw = 0; private pitch = 0; private roll = 0; private height = 0; private room = Infinity; private nextRoom = 0;
  /** Radians the view from above is steeper, to look over the roofs. */
  private over = 0; private steep = 0;
  /** Height that the camera stays under while the craft is below a low roof. */
  private roof = Infinity;
  /** How hard the last bump still shakes the camera, 0 to 1. */
  private shake = 0; private nextKnock = 0; private stuck = 0; private lift = 0; private pinned = 0; private asked = 0; private held = { x: 0, y: 0 }; private aside: Pose | null = null;
  private blend: { t: number; dur: number; pos: THREE.Vector3; quat: THREE.Quaternion; fov: number; /** Flies past here, high above the street behind the craft. */ via?: THREE.Vector3 } | null = null;
  private guided: Guided | null = null;
  private flights = new Map<string, Flight>();
  /** Set while the craft is one that flies. */
  flight: Flight | null = null;
  /** Up in the air, where the city is seen from above. With some room between the two heights, so that it does not flicker. */
  aloft = false;
  /** The trip while the craft keeps to its line by itself. */
  private get rails() { return this.guided?.manual ? null : this.guided; }
  /** Set to false for trips that only show the way, with the user driving all of it. */
  auto = true;
  private picked = new Map<string, { vehicle: Vehicle; colour: string }>();
  /** The course knows which road the guided trip is on. */
  private tracked = false;
  private note = ''; private noteFor = 0;
  private loading = false; private token = 0;
  private nextState = 0; private nextPrepare = 0;
  private audio?: AudioContext; private out?: GainNode; private sound?: Sound; private air?: Speaker;
  private muted = false; private menu = false;
  readonly where: Where; private nextWhere = 0;

  constructor(private host: Host, private emit: (s: TravelState | null) => void) {
    this.where = new Where(network(host), host);
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blob(), color: '#10202a', transparent: true, depthWrite: false, opacity: 0.55 }));
    this.shade.renderOrder = 3;
    this.rig.add(this.shade);
    this.rig.visible = false;
    host.scene.add(this.rig);
    const me: Mover = { id: 'me', kind: 'car', x: 0, y: 0, heading: 0, speed: 0, w: 0, l: 0, z0: 0, z1: 0 };
    solids.moving.add((_x, _y, _reach, see) => {
      const m = this.mode, c = this.craft;
      // In a tunnel nobody on the street above meets us
      if (!m || m.fixed || this.aloft || this.height < host.ground(c.x, c.y) - 3) return;
      me.kind = this.flight ? 'plane' : m.id === 'bus' || m.id === 'boat' || m.id === 'car' ? m.id : 'cycle';
      me.x = c.x; me.y = c.y; me.heading = c.heading; me.speed = c.speed; me.w = m.body.width; me.l = m.body.length;
      me.z0 = Math.max(0, this.height - host.ground(c.x, c.y)); me.z1 = me.z0 + (m.body.tall ?? HEAD);
      me.plan = this.rails && m.id !== 'boat' ? this.rails.ahead.plan : undefined;
      see(me);
    });
  }
  /** Bumps into something since the page opened. */
  knocks = 0;
  /** Drawn height of the craft. */
  get altitude() { return this.height; }
  /** The road or path under the user, by its id in the network, see `Course.road`. */
  get road() { return this.course?.road?.(this.pose); }
  get active() { return !!this.mode; }
  /** Where the craft is now. */
  get pose(): Pose & { speed: number } { return this.craft; }
  /** The car or bicycle of a mode, and its paint. */
  chosen(mode: string) { const v = usual(mode); return this.picked.get(mode) ?? (v && { vehicle: v, colour: v.colours[0] }); }
  /** Which car or bicycle the model of its mode is. Each mode keeps one model, so changing between modes builds nothing. */
  private worn = new Map<string, string>();
  /** Puts the craft of a mode into the scene. */
  private wear(mode: TravelMode) {
    const old = this.model, pick = this.chosen(mode.id), key = pick ? `${pick.vehicle.id} ${pick.colour}` : mode.id;
    let model = this.models.get(mode.id);
    if (!model || this.worn.get(mode.id) !== key) {
      const before = model;
      model = mode.model(this.host, pick && { id: pick.vehicle.id, colour: pick.colour });
      // Drawn after tunnels and halls, which push everything drawn before them out of sight
      for (const part of [model.root, model.cockpit]) part?.traverse((o) => { o.renderOrder += 20; });
      this.models.set(mode.id, model); this.worn.set(mode.id, key);
      (before?.root.userData.dispose as (() => void) | undefined)?.();
    }
    if (old) { this.rig.remove(old.root); if (old.cockpit) this.rig.remove(old.cockpit); }
    this.model = model;
    this.rig.add(model.root);
    if (model.cockpit) this.rig.add(model.cockpit);
  }
  /** Chooses the car or bicycle to go by, standing or on the way. Start its mode as usual if that is not running yet. */
  choose(id: string, colour?: string) {
    const v = vehicle(id);
    if (!v) return;
    const was = this.chosen(v.mode), now = { vehicle: v, colour: colour ?? v.colours[0] };
    this.picked.set(v.mode, now);
    if (this.mode?.id !== v.mode) return;
    this.mode = fitted(this.mode, v);
    const paint = this.model?.root.userData.paint as ((colour: string) => void) | undefined;
    if (was?.vehicle !== v) this.wear(this.mode);
    else if (paint && was.colour !== now.colour) { paint(now.colour); this.worn.set(v.mode, `${v.id} ${now.colour}`); }
    this.shade.scale.set(v.body.width * 1.7, 1, v.body.length * 1.25);
    this.craft.speed = Math.min(this.craft.speed, v.body.maxSpeed);
    this.push();
  }
  /** Code of the stop where the craft is waiting. */
  get calling() { const g = this.guided; return g && g.wait > 0 ? g.path.stops[g.stop]?.code : undefined; }

  /** Starts a mode near a point, or swaps the craft when already travelling. */
  async enter(mode: TravelMode, near: Pose | null, far = false): Promise<boolean> {
    const token = ++this.token, h = this.host, ride = this.chosen(mode.id);
    if (ride) mode = fitted(mode, ride.vehicle);
    let course = this.courses.get(mode.id);
    if (!course) this.courses.set(mode.id, (course = mode.course(h)));
    this.loading = true; this.push();
    // The craft stays where it is until the roads over there are loaded
    const want = this.mode && !(far && near) ? this.craft : near ?? mode.home;
    let lost = false, away = false;
    const fail = () => { lost = true; return null; };
    let at = await course.place(want.x, want.y, near || this.mode ? want.heading : mode.home.heading).catch(fail);
    if (!at) { at = await course.place(mode.home.x, mode.home.y, mode.home.heading).catch(fail); away = true; }
    const join = at && mode.begin ? await mode.begin(h, at).catch(() => null) : null;
    if (token !== this.token) return false;
    this.loading = false;
    if (!at) { this.say(lost ? 'The map for this did not load. Check your connection and try again' : mode.nowhere); this.push(true); return false; }
    const { camera } = h, high = Math.hypot(camera.position.x - at.x, camera.position.z + at.y, camera.position.y);
    const near2 = !!this.mode && Math.hypot(at.x - this.craft.x, at.y - this.craft.y) < 60, up = this.flight ? this.flight.air.above : 0;
    if (this.mode || high < 150) this.blendFrom(near2 ? (mode.flight ? 2.2 : up > 30 ? Math.min(3.4, 1.8 + up / 300) : 0.9) : 2.4);
    else {
      // From the map: fly down over the roofs and level out along the street
      this.blendFrom(Math.min(6, 2.6 + high / 900));
      if (this.blend) { const back = Math.min(260, high * 0.5); this.blend.via = new THREE.Vector3(at.x - Math.sin(at.heading) * back, h.ground(at.x, at.y) + back * 0.42 + (mode.flight ? 90 : 0), -at.y + Math.cos(at.heading) * back); }
    }
    this.silence();
    const from = !!this.mode && !this.flight && near2;
    this.wear(mode);
    this.flight = mode.flight ? this.flights.get(mode.id) ?? mode.flight(h, () => this.chosen(mode.id)?.vehicle.id) : null;
    if (this.flight) { this.flights.set(mode.id, this.flight); this.flight.say = (text) => this.say(text); this.aloft = true; } else this.aloft = false;
    this.shade.scale.set(mode.body.width * 1.7, 1, mode.body.length * 1.25);
    this.mode = mode; this.course = course; this.guided = null;
    this.jump(at, from ? 14 : undefined);
    if (away) this.say(mode.nowhere);
    this.input ??= new Input(h.canvas, (a) => this.action(a));
    this.settle();
    if (this.menu) this.setMenu(false);
    this.rig.visible = true;
    if (join) this.follow(join.route, 0, join.stop);
    this.play();
    this.push();
    return true;
  }

  /** Moves to another part of the city in the same craft. */
  jumpTo(mode: TravelMode, near: Pose) { return this.enter(mode, near, true); }

  private jump(at: Pose, above?: number) {
    Object.assign(this.craft, at, { speed: 0, steer: 0, side: 0 });
    this.last = { x: at.x, y: at.y, hit: 0 };
    this.camYaw = at.heading; this.pitch = this.roll = 0; this.height = this.surface(at.x, at.y);
    if (this.flight) { this.flight.begin(at, above); this.height = this.flight.air.altitude; }
    if (this.input) { this.input.yaw = this.input.pitch = 0; }
    this.course?.prepare(at.x, at.y);
  }

  /** Leaves travel. The engine takes the camera back. */
  exit() {
    this.token++;
    this.silence();
    this.input?.dispose(); this.input = undefined;
    this.mode = null; this.guided = null; this.flight = null; this.aloft = false; this.menu = false; this.where.line = null; this.rig.visible = false; this.blend = null; this.loading = false;
    this.emit(null);
  }
  dispose() { this.exit(); void this.audio?.close(); }

  private action(a: Action) {
    if (a === 'view') this.setView(VIEWS[(VIEWS.indexOf(this.view) + 1) % VIEWS.length]);
    else if (a === 'horn') this.horn();
    else if (a === 'hold') this.pause();
    else if (a === 'turn') this.turn();
    else if (a === 'reset') this.reset();
    else if (a === 'sound') this.setSound(this.muted);
    else if (a === 'menu') this.setMenu(!this.menu);
    else this.onAction?.(a);
  }
  /** Keys the interface handles itself: map, photo, routes and changing mode. */
  onAction?: (a: Action) => void;
  /** Opens the pause menu. The user's vehicle brakes to a stop, and the city goes on around it. */
  setMenu(on: boolean) {
    this.menu = on;
    if (this.input) { this.input.asleep = on; this.input.release(); }
    if (this.audio && this.out) this.out.gain.setTargetAtTime(on ? 0 : 0.5, this.audio.currentTime, 0.15);
    this.push();
  }
  /** Back to the middle of the nearest road or path, or to a good height for looking around. */
  reset() {
    if (this.flight) { this.flight.level(200); return; }
    if (this.rails || !this.mode) return;
    void this.course?.place(this.craft.x, this.craft.y, this.craft.heading).then((p) => { if (p && !this.rails) { this.blendFrom(0.8); this.jump(p); } });
  }
  setView(v: View) { if (v === this.view) return; this.blendFrom(v === 'high' || this.view === 'high' ? 1.2 : 0.7); this.view = v; this.aim(); this.push(); }
  /** Looks straight ahead again. The free camera then stays wherever the user turns it. */
  private aim() { const i = this.input; if (i) { i.yaw = i.pitch = 0; i.zoom = 1; this.settle(); } this.camYaw = this.craft.heading; this.over = this.steep = 0; this.nextRoom = 0; }
  /** What the keys and the wheel do in this craft and view. */
  private settle() {
    const i = this.input;
    if (!i) return;
    i.still = this.view === 'free'; i.flying = !!this.flight;
    // Up there people look around for longer, and from further away
    i.patience = this.flight ? 6 : 1.6; i.far = this.flight ? 12 : 5;
  }
  pad(k: string, on: boolean) { this.input?.pad(k, on); }
  stick(which: 'left' | 'right', x: number, y: number) { this.input?.stick(which, x, y); }
  horn() { this.sound?.horn?.(); }
  turn() {
    if (this.flight) { this.flight.turn(); return; }
    if (this.rails || !this.course) return;
    const at = this.course.turn?.(this.craft) ?? { ...this.craft, heading: wrap(this.craft.heading + Math.PI) };
    this.blendFrom(1.1); this.jump(at);
  }

  // ------------------------------------------------------------ guided routes
  routes(mode = this.mode) {
    if (!mode?.routes) return Promise.resolve([]);
    let p = this.routeLists.get(mode.id);
    if (!p) { p = mode.routes(this.host); p.catch(() => this.routeLists.delete(mode.id)); this.routeLists.set(mode.id, p); }
    return p;
  }
  /** Follows a route from one of its stops, from its start, or from the nearest point when the craft is already on it. */
  follow(route: Route | null, from = 0, board = -1) {
    if (!this.mode) return;
    if (this.flight) {
      const at = route && !route.trip ? Pilot.start(route, this.craft.x, this.craft.y) : null;
      if (at) { this.blendFrom(2.4); this.jump(at, 150); }
      this.flight.follow(route); this.push(); return;
    }
    if (!route) {
      this.guided = null;
      // Hand over with the same position and speed, on the course the craft is allowed on
      const { x, y, heading } = this.craft;
      if (this.tracked) { this.push(); return; }
      void this.course?.place(x, y, heading).then((p) => { if (p && !this.guided && Math.hypot(p.x - this.craft.x, p.y - this.craft.y) > 12 && this.craft.speed < 0.5) this.jump(p); });
      this.push();
      return;
    }
    if (route.trip) { this.set(new Path(route, this.mode.body)); return; }
    const path = new Path(route, this.mode.body), near = path.nearest(this.craft.x, this.craft.y), here = near.distance < 25;
    const s = board >= 0 ? path.stops[board].s : from || (here ? near.s : 0), p = path.pose(s, this.mode.body.wheelbase);
    if (!here || from || board >= 0) { this.blendFrom(2.4); this.jump(p); }
    this.guided = { path, s, paused: false, stop: path.stops.findIndex((q) => q.s > s - 1), wait: 0, ahead: new Ahead(), idle: 0, lost: 0, off: false, arrived: 0, yaw: 0, was: 0, gap: { x: 0, y: 0 } };
    if (this.guided.stop < 0) this.guided.stop = path.stops.length;
    this.tracked = false;
    this.push();
  }
  /** Sets off on a calculated trip from where the craft stands, or lets the user drive to it. */
  private set(path: Path) {
    const was = this.guided, manual = !this.auto || !!was?.manual;
    // Without a course that knows the road, the user could not take over
    this.guided = { path, s: path.nearest(this.craft.x, this.craft.y).s, paused: false, stop: 0, wait: 0, ahead: new Ahead(), idle: 0, lost: 0, off: false, arrived: 0, yaw: 0, was: 0, gap: { x: 0, y: 0 }, manual: true };
    if (!manual) this.board();
    this.push();
  }
  /** Back onto the line of the trip, if that is near and goes the same way. The craft keeps its place and direction, and drives the rest. */
  private board() {
    const g = this.guided!, c = this.craft, p = g.path.pose(g.s, 2), dx = c.x - p.x, dy = c.y - p.y, sin = Math.sin(p.heading), cos = Math.cos(p.heading);
    const s = Math.max(0, Math.min(g.path.length, g.s + dx * sin + dy * cos)), aside = dx * cos - dy * sin, yaw = wrap(c.heading - p.heading);
    if (Math.abs(aside) > JOIN || Math.abs(yaw) > FACING || Math.abs(dx * sin + dy * cos) > 4 || c.speed < -0.1) return false;
    Object.assign(g, { s, yaw, manual: false, idle: 0, lost: 0, off: false });
    g.ahead = new Ahead(); g.ahead.aside = g.was = aside;
    const q = g.ahead.pose(g.path, s, aside, this.mode!.body);
    g.gap = { x: c.x - q.x, y: c.y - q.y };
    this.tracked = false;
    return true;
  }
  /** The user drives. Keeps an eye on how far the trip is, and hands back when nobody has touched a key for a while. */
  private along(dt: number) {
    const g = this.guided!, c = this.craft, i = this.input!;
    let near = g.path.nearest(c.x, c.y, g.s - 60, g.s + 250);
    if (near.distance > LOST) near = g.path.nearest(c.x, c.y);
    g.s = near.s;
    if (!g.arrived && g.path.length - g.s < 15 && near.distance < 15 && Math.abs(c.speed) < 1) { g.arrived = this.time; this.say('You have arrived'); this.push(); }
    if (g.arrived) return;
    g.idle = i.steer || i.throttle || i.brake || i.looking || this.menu ? 0 : g.idle + dt;
    const back = this.auto && g.idle > HANDS && this.board();
    if (back) { this.say('Following your route again'); this.push(); return; }
    // Nobody steers and the line is out of reach
    g.lost = near.distance > JOIN || (this.auto && g.idle > HANDS) ? g.lost + dt : 0;
    g.off = near.distance > LOST || g.lost > WAIT;
  }
  /** How far the calculated trip is. Cheap enough to ask for each frame. */
  trip(): Trip | null {
    const g = this.guided;
    if (!g?.path.route.trip) return null;
    const p = g.path.at(g.s), s = g.path.raw(g.s), length = g.path.total;
    return { route: g.path.route, s, left: g.arrived ? 0 : length - s, length, speed: Math.abs(this.craft.speed), x: p.x, y: p.y, manual: !!g.manual, off: g.off, arrived: !!g.arrived };
  }
  /** Flies to a place, if the craft can. */
  flyTo(x: number, y: number, name: string) { if (this.flight) { this.flight.follow(this.flight.to(x, y, name)); this.push(); } }
  pause(on = !(this.guided ?? this.flight?.guided)?.paused) { this.flight?.pause(on); if (this.guided) { this.guided.paused = on; this.push(); } }
  /** Jumps to a stop or a share of the route. */
  seek(s: number) {
    const g = this.guided;
    if (!g || !this.mode) return;
    this.blendFrom(1.6);
    g.ahead = new Ahead(); g.early = undefined;
    g.s = Math.max(0, Math.min(g.path.length, s)); g.wait = 0;
    g.stop = g.path.stops.findIndex((q) => q.s > g.s - 1);
    if (g.stop < 0) g.stop = g.path.stops.length;
    this.jump(g.path.pose(g.s, this.mode.body.wheelbase));
  }
  stops() { return this.guided?.path.stops ?? []; }

  private drive(dt: number) {
    const g = this.guided!, c = this.craft, body = this.mode!.body, i = this.input!;
    const trip = g.path.route.trip;
    if (g.arrived) { c.speed = 0; if (this.time - g.arrived > 1.5 && (i.steer || i.throttle || i.brake)) this.follow(null); return; }
    if (trip && i.steer && this.course) {
      // Same place, same speed. The course has to know the road first
      if (this.tracked || this.course.track?.(c)) { g.manual = true; g.idle = g.lost = 0; this.say('You have the wheel'); this.push(); this.free(dt); return; }
    } else if (i.steer && this.course && !g.path.stops.length) { this.follow(null); this.say('You have the wheel'); return; }
    const p = g.path.pose(g.s, body.wheelbase), next = g.path.stops[g.stop], points = (d: number) => g.path.middle(Math.min(g.path.length, g.s + d));
    // A stop on the line of a traffic light: halt before the line, where the light holds the bus afterwards
    if (next && this.tracked && next.s - g.s < 40 && g.wait <= 0) { const d = this.course?.light?.(c, c.speed, body, true, points); if (typeof d === 'number' && d > 0 && g.s + d < next.s + 0.4 && g.s + d > next.s - 9) g.early = { stop: g.stop, s: g.s + d - 0.2 }; }
    const stop = next && (g.early?.stop === g.stop ? { ...next, s: g.early.s } : next);
    let want = g.paused || this.menu ? 0 : p.max * (i.brake ? 0 : i.throttle ? 1.35 : 1);
    if (stop) want = Math.min(want, Math.sqrt(Math.max(0, 2 * body.brake * 0.3 * (stop.s - g.s - 0.3))));
    const end = g.path.route.loop ? Infinity : Math.sqrt(Math.max(0, 2 * body.brake * 0.3 * (g.path.length - g.s)));
    want = Math.min(want, end, body.maxSpeed);
    // Boats keep clear of each other through their own course, and a cable car hangs from its cable
    const line = this.tracked ? this.course?.light?.(c, c.speed, body, false, points) : null;
    if (typeof line === 'number') want = Math.min(want, Math.sqrt(2 * body.brake * 0.3 * line));
    g.ahead.off = this.tracked && this.course?.off ? (p, body) => this.course!.off!(p, body) : undefined;
    if (!this.mode!.fixed && this.mode!.id !== 'boat' && dt) want = Math.min(want, g.ahead.look(g.path, g.s, c.speed, body, g.path.route.levels ? (s) => { const p = g.path.at(s); return g.path.surface(s, this.host) - this.host.ground(p.x, p.y); } : this.height - this.host.ground(c.x, c.y), dt, Math.min(typeof line === 'number' ? line : Infinity, g.wait > 0 || g.paused || this.menu ? 0 : stop ? Math.max(0, stop.s - g.s) : Infinity), this.course?.rank?.()));
    if (g.ahead.bell) { g.ahead.bell = false; this.horn(); }
    if (g.wait > 0) { g.wait -= dt; want = 0; if (g.wait <= 0) g.stop++; }
    else if (stop && stop.s - g.s < 1.2 && c.speed < 0.6) { g.wait = stop.wait; c.speed = 0; want = 0; }
    c.speed += Math.max(-body.brake * dt, Math.min(body.accel * 0.7 * dt, want - c.speed));
    if (c.speed < 0.02 && want === 0) c.speed = 0;
    const from = g.s, side = g.ahead.aside; g.s += c.speed * dt;
    if (g.s >= g.path.length && g.path.route.loop) { g.s -= g.path.length; g.stop = 0; }
    g.s = Math.min(g.s, g.path.length);
    const q = g.ahead.pose(g.path, g.s, g.ahead.aside, body);
    // Points where it goes when it moves over, and swings from its own direction into that of the line
    if (trip) {
      const on = g.s - from, far = Math.hypot(g.gap.x, g.gap.y), left = far ? Math.max(0, 1 - (on * 0.3) / far) : 0;
      g.yaw += ((on > 0.005 ? Math.atan2(side - g.was, on) : 0) - g.yaw) * (1 - Math.exp(-on / 3));
      q.heading = wrap(q.heading + g.yaw);
      g.was = side; g.gap.x *= left; g.gap.y *= left;
      q.x += g.gap.x; q.y += g.gap.y;
    }
    const turn = dt ? wrap(q.heading - c.heading) / dt : 0;
    const k = 1 - Math.exp(-dt * 8);
    c.side += (c.speed * turn - c.side) * k;
    c.steer += ((c.speed > 0.5 ? Math.atan((turn * body.wheelbase) / c.speed) : 0) - c.steer) * k;
    c.x = q.x; c.y = q.y; c.heading = q.heading;
    // The course knows roads by their middle line, and an outer lane can be far from it
    this.tracked = this.course?.track?.(g.path.middle(g.s), q.level) ?? false;
    this.last = { x: q.x, y: q.y, hit: 0, name: q.name, limit: q.limit || undefined, limitGuess: g.path.route.limitGuess };
    if (trip && g.path.length - g.s < 0.4 && c.speed < 0.6) { g.arrived = this.time; c.speed = 0; this.say('You have arrived'); this.push(); }
  }

  // ------------------------------------------------------------ each frame
  private surface(x: number, y: number) { return this.rails?.path.route.levels ? this.host.ground(x, y) : this.course?.height?.(x, y) ?? this.host.ground(x, y); }

  /** Hides the moment in which the rider carries or pushes the bicycle. */
  private fade() { this.lift = 0.45; this.host.canvas.animate?.([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], 1000); }
  /** The user drives, wherever the course allows. */
  private free(dt: number) {
    const c = this.craft, input = this.input!, mode = this.mode!, course = this.course!;
    // Short steps, so a slow frame can never carry the craft through a wall
    const n = Math.max(1, Math.ceil(dt / 0.02));
    let knock = 0;
    for (let k = 0; k < n; k++) { const v = Math.abs(c.speed); this.last = step(c, input, mode.body, course, dt / n); if (this.last.struck) knock = Math.max(knock, v - Math.abs(c.speed)); }
    if (knock > 0.35 && this.time > this.nextKnock) { this.knocks++; this.nextKnock = this.time + 0.5; this.shake = Math.min(1, 0.25 + knock * 0.35); if (this.audio && this.out && this.sound) thud(this.audio, this.out, this.shake); }
    // Held at the end of a road: up or down the stairs if there are any, and otherwise, or when steering, turn round there
    if (this.lift > 0 && (this.lift -= dt) <= 0) { const at = this.aside ?? course.carry?.(c); this.aside = null; if (at) this.jump(at); }
    this.stuck = this.last.end && input.throttle && this.lift <= 0 && Math.abs(c.speed) < 0.6 ? this.stuck + dt : 0;
    if (this.stuck > 0.9) {
      this.stuck = 0;
      if (input.steer || !course.climb?.(c)) this.turn();
      else this.fade();
    }
    // Pinned by something small for a while: off the bicycle and past it on foot
    if (!input.throttle || input.throttle < 0 || this.last.end || this.lift > 0 || Math.hypot(c.x - this.held.x, c.y - this.held.y) > 0.7) { this.pinned = this.asked = 0; this.held = { x: c.x, y: c.y }; }
    else if ((this.pinned += dt) > this.asked + 2.5) {
      this.asked = this.pinned;
      const past = course.round?.(c, mode.body, this.pinned);
      if (past) { this.aside = past; this.fade(); } else if (past === null) this.turn();
    }
    if (this.guided) this.along(dt);
  }

  update(dt: number) {
    const mode = this.mode, input = this.input, c = this.craft;
    if (!mode || !input || !this.course || !this.model) return;
    this.time += dt;
    input.update(dt, Math.abs(c.speed));
    if (this.menu) { input.throttle = input.steer = 0; input.brake = c.speed > 0.25 ? 1 : 0; }
    const x0 = c.x, y0 = c.y, z0 = this.height;
    if (this.flight) {
      this.last = this.flight.step(c, input, this.menu, dt); this.height = this.flight.air.altitude; c.steer = c.side = 0;
      this.aloft = this.flight.air.above > (this.aloft ? 45 : 75);
      // On its way from another view, the camera travels along
      if (this.blend) { const d = new THREE.Vector3(c.x - x0, this.height - z0, y0 - c.y); this.blend.pos.add(d); this.blend.via?.add(d); }
    } else if (this.rails) this.drive(dt);
    else this.free(dt);
    this.distance += Math.abs(c.speed) * dt;
    this.where.tend();
    // Both fetch the roads around the craft and forget those far off, which on a jump are the ones being waited for
    if (!this.loading && this.time > this.nextPrepare) { this.nextPrepare = this.time + 0.25; this.course.prepare(c.x, c.y); }
    if (!this.loading && this.time > this.nextWhere) { this.nextWhere = this.time + 0.6; this.where.update(c, this.last.name); }

    if (this.flight) { this.pitch = this.flight.pitch; this.roll = this.flight.roll; } else this.sit(dt);
    this.rig.position.set(c.x, this.height + 0.03, -c.y);
    this.rig.rotation.set(this.pitch, -c.heading, 0, 'YXZ');
    const first = this.view === 'first' && (!this.blend || this.blend.t > (this.flight ? 0.9 : 0.55)), night = this.host.night();
    for (const part of [this.model.root, this.model.cockpit]) if (part) part.rotation.z = -this.roll;
    this.model.root.visible = !first || !this.model.cockpit;
    if (this.model.cockpit) {
      const cabin = this.model.cockpit, k = this.flight?.near ?? 1;
      cabin.visible = first;
      // Larger and further off looks the same from the seat
      if (this.flight) { cabin.scale.setScalar(k); cabin.position.set(...mode.eyes.eye).multiplyScalar(1 - k).applyEuler(cabin.rotation); }
    }
    this.shade.visible = !this.flight || this.flight.air.landed;
    (this.shade.material as THREE.MeshBasicMaterial).opacity = 0.5 - 0.25 * night;
    const m: Motion = { speed: c.speed, steer: c.steer, throttle: this.rails ? (c.speed < 0.3 ? 0 : 0.5) : input.throttle, braking: !!input.brake || (!!this.guided && this.guided.wait > 0), distance: this.distance, night, time: this.time, view: this.view, waiting: !!this.guided && this.guided.wait > 0, air: this.flight?.air };
    this.model.update(m, dt);
    this.sound?.update(m);
    this.look(dt, m);
    if (this.noteFor > 0 && (this.noteFor -= dt) <= 0) this.note = '';
    if (this.time > this.nextState) { this.nextState = this.time + 0.15; this.push(); }
  }
  /** Sits the craft on the surface: height, slope and lean. */
  private sit(dt: number) {
    const c = this.craft, b = this.mode!.body, s = Math.sin(c.heading), o = Math.cos(c.heading), half = b.wheelbase / 2;
    const g = this.rails?.path.route.levels ? this.rails : null;
    const front = g ? g.path.surface(g.s + half, this.host) : this.surface(c.x + s * half, c.y + o * half), back = g ? g.path.surface(g.s - half, this.host) : this.surface(c.x - s * half, c.y - o * half);
    const right = g ? 0 : this.surface(c.x + o * b.width, c.y - s * b.width), left = g ? 0 : this.surface(c.x - o * b.width, c.y + s * b.width);
    const k = 1 - Math.exp(-dt * 9), y = (front + back) / 2;
    // Standing still it stays on the ground while that settles after the start.
    // A big step means the road under us has just loaded, so the camera goes along with it
    if (Math.abs(y - this.height) > 6 && !this.blend) this.host.camera.position.y += y - this.height;
    this.height = Math.abs(y - this.height) > 6 ? y : this.height + (y - this.height) * (Math.abs(c.speed) < 0.2 ? 1 : 1 - Math.exp(-dt * 16));
    this.pitch += (Math.atan2(front - back, b.wheelbase) - this.pitch) * k;
    this.roll += (Math.atan2(left - right, b.width * 2) * (b.lean > 0 ? 0 : 1) + THREE.MathUtils.clamp(c.side * b.lean, -0.5, 0.5) - this.roll) * k;
  }

  private look(dt: number, m: Motion) {
    const { camera, target } = this.host, mode = this.mode!, free = this.view === 'free', high = this.view === 'high' && !this.covered, c = this.craft, i = this.input!, pos = new THREE.Vector3();
    // From above it looks further ahead, over the roofs. Under a roof it comes down behind the craft
    const near = mode.eyes, e = high ? { ...near, back: Math.max(24, near.back * 1.7), up: Math.max(30, near.up * 2.4), ahead: 11 } : near;
    if (!free && !this.flight) this.camYaw += wrap(c.heading - this.camYaw) * (1 - Math.exp(-dt * (high ? 1.3 : 2.2 + Math.abs(c.speed) * 0.09)));
    let fov = 0;
    if (this.flight) fov = this.flight.look(camera, target, this.view, i, dt);
    else if (this.view === 'first') {
      this.rig.updateMatrixWorld();
      pos.set(...e.eye).applyMatrix4(this.model!.root.matrixWorld);
      // A little of the road comes through the frame, and the head turns into bends
      pos.y += Math.sin(this.distance * 1.9) * 0.006 * Math.min(1, Math.abs(m.speed) / 6);
      const yaw = c.heading + i.yaw + c.steer * 0.35, p = this.pitch - (e.tilt ?? 0.05) - i.pitch * 0.8;
      target.set(pos.x + Math.sin(yaw) * Math.cos(p) * 12, pos.y + Math.sin(p) * 12, pos.z - Math.cos(yaw) * Math.cos(p) * 12);
      camera.position.copy(pos);
    } else {
      const yaw = this.camYaw + i.yaw, zoom = i.zoom, dist = Math.hypot(e.back, e.up) * zoom * (1 + Math.min(0.25, Math.abs(m.speed) * 0.007));
      const el = THREE.MathUtils.clamp(Math.atan2(e.up, e.back) + i.pitch + Math.max(0, zoom - 1.4) * 0.12 + this.over, 0.03, 1.45);
      const ahead = free ? 0 : e.ahead * Math.max(0, Math.cos(i.yaw)) / Math.max(1, zoom * 0.7);
      target.set(c.x + Math.sin(this.camYaw) * ahead, this.height + near.up * 0.42, -c.y - Math.cos(this.camYaw) * ahead);
      const from = new THREE.Vector3(c.x, this.height + near.up * 0.55, -c.y), dir = slope(yaw, el);
      this.over += ((high ? this.steep : 0) - this.over) * (1 - Math.exp(-dt * 2.5));
      if (this.time > this.nextRoom) { this.nextRoom = this.time + 0.2; let hit = this.covered ? Infinity : this.host.blocked(new THREE.Ray(from, dir), dist + 1);
        // Rather steeper than closer
        if (high) { this.steep = hit < dist ? Math.min(0.5, this.steep + 0.25) : this.steep && this.host.blocked(new THREE.Ray(from, slope(yaw, el - this.over + this.steep - 0.25)), dist + 1) >= dist ? this.steep - 0.25 : this.steep; if (this.steep < 0.5) hit = Infinity; }
         this.room = hit < dist + 1 ? Math.max(1.5, hit - 0.8) : Infinity; this.roof = this.ceiling(from, dir, Math.min(dist, this.room)); }
      pos.copy(from).addScaledVector(dir, Math.min(dist, this.room));
      pos.y = Math.min(pos.y, this.roof);
      if (high || !this.tuck(pos, Math.min(dist, this.room))) pos.y = Math.max(pos.y, this.surface(pos.x, -pos.z) + 0.7);
      if (this.blend) camera.position.copy(pos); else { const k = 1 - Math.exp(-dt * 14); camera.position.lerp(pos, camera.position.distanceTo(pos) > Math.max(60, dist) ? 1 : k); }
    }
    if (!this.flight) { camera.lookAt(target); if (this.view === 'first') camera.rotateZ(-this.roll * 0.6); }
    if (this.shake > 0.01) {
      this.shake *= Math.exp(-dt * 6);
      const a = this.shake * (this.view === 'first' ? 0.02 : 0.012);
      camera.rotateX(Math.sin(this.time * 47) * a); camera.rotateZ(Math.sin(this.time * 39 + 1) * a);
    }
    fov ||= FOV[this.view] + Math.min(7, Math.abs(m.speed) * 0.28);
    if (camera.aspect < 1) fov = Math.min(82, fov * 1.22);
    if (this.blend) {
      const f = this.blend;
      // Whoever sets off already does not want to wait for it
      f.t = Math.min(1, f.t + (dt / f.dur) * (f.via && i.throttle ? 2.2 : 1));
      const k = ease(f.t);
      if (f.via) { const u = 1 - k; camera.position.multiplyScalar(k * k).addScaledVector(f.via, 2 * u * k).addScaledVector(f.pos, u * u); }
      else camera.position.lerpVectors(f.pos, camera.position, k);
      camera.quaternion.slerpQuaternions(f.quat, camera.quaternion.clone(), k);
      fov = f.fov + (fov - f.fov) * k;
      if (f.t >= 1) this.blend = null;
    }
    camera.fov = fov;
  }
  /** How high the camera may be when something low hangs over the craft or between it and the camera, such as the roof of a covered walkway. */
  private ceiling(from: THREE.Vector3, dir: THREE.Vector3, dist: number) {
    let low = Infinity;
    for (let d = 0; d <= dist; d += 1.5) {
      const x = from.x + dir.x * d, y = -from.z - dir.z * d;
      for (const s of solids.near(x, y, 3)) if (s.z0 > HEAD && Math.hypot(s.x - x, s.y - y) < 2) {
        // Neither one below the bridge we are on, nor one on a bridge far above
        const z = this.host.ground(x, y) + s.z0;
        if (z > from.y + 0.6 && z < from.y + 5) low = Math.min(low, z);
      }
    }
    return low - 0.3;
  }
  /** Something is overhead on the guided route. */
  /** In a road tunnel or an indoor bus interchange. */
  get covered() { const g = this.rails; if (!g) return this.course?.covered?.(this.craft.x, this.craft.y) ?? false; const c = g.path.below(g.s).cover; return c !== 255 && c !== RAMP; }
  /** Brings the camera along behind the craft, between the walls and under the roof of a tunnel. False out on the street. */
  private tuck(pos: THREE.Vector3, back: number) {
    const g = this.rails;
    if (!g?.path.route.down) return false;
    let most = Infinity, near = false;
    // Closer in bends, or a corner of the wall hides the craft
    const line = (s: number) => { const p = g.path.at(s); if (s >= 0) return p; const a = g.path.at(3); return { x: p.x + (a.x - p.x) * s / 3, y: p.y + (a.y - p.y) * s / 3 }; };
    const bus = line(g.s), off = (d: number, k: number) => { const e = line(g.s - d), m = line(g.s - k), x = e.x - bus.x, y = e.y - bus.y; return Math.abs((m.x - bus.x) * y - (m.y - bus.y) * x) / (Math.hypot(x, y) || 1); };
    if (this.covered) while (back > 10 && Math.max(off(back, back * 0.3), off(back, back * 0.5), off(back, back * 0.7)) > 1.6) back -= 1;
    // Against the end wall of a hall there is no room behind, so look out from the front of the roof
    if (this.covered && g.s + (g.path.route.behind ?? 99) < back) { back = g.s + (g.path.route.behind ?? 99) - 1; if (back < 9) { back = -7; const p = g.path.at(g.s + 40); this.host.target.set(p.x, this.height + 3, -p.y); } }
    for (let k = -8; k <= back; k += 2) {
      const b = g.path.below(g.s - k);
      if (b.cover === 255) continue;
      near = true;
      if (b.cover === RAMP) continue;
      const p = line(g.s - k);
      // The line of sight has to pass under the edge of the roof too
      most = Math.min(most, this.host.ground(p.x, p.y) - b.down + HIGH - 0.8 + Math.max(0, k - 2) * 0.3);
    }
    if (!near) return false;
    const p = line(g.s - back), b = g.path.below(g.s - back), w = b.cover === 255 ? 0 : b.cover === RAMP ? Math.min(1, b.down / 3) : 1;
    // From nearer the middle of the road, clear of the wall beside the lane
    const l = Math.hypot(bus.x - p.x, bus.y - p.y) || 1, inward = back > 0 ? b.side * 0.7 / l : 0, x = p.x + (bus.y - p.y) * inward, y = p.y - (bus.x - p.x) * inward;
    pos.x += (x - pos.x) * w; pos.z += (-y - pos.z) * w;
    pos.y = Math.max(Math.min(pos.y, most), this.host.ground(pos.x, -pos.z) - b.down + 0.7);
    return true;
  }
  private blendFrom(dur: number) {
    const { camera } = this.host, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.blend = still ? null : { t: 0, dur, pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov };
  }

  say(text: string) { this.note = text; this.noteFor = 5; }

  // ------------------------------------------------------------ sound
  setSound(on: boolean) { this.muted = !on; if (on) this.play(); else this.silence(); this.push(); }
  /** For the sounds of the surroundings. Null while the sound is off and on the map. */
  get speaker() { return this.sound ? this.air ?? null : null; }
  private play() {
    if (this.muted || !this.mode?.sound || this.sound) return;
    try {
      this.audio ??= new AudioContext();
      this.air ??= { audio: this.audio, out: this.audio.destination };
      void this.audio.resume();
      // Without a click on this page yet, the browser keeps it quiet until the first one
      if (this.audio.state !== 'running') for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { if (this.sound) void this.audio?.resume(); }, { once: true });
      this.out = this.audio.createGain();
      this.out.gain.value = 0; this.out.gain.linearRampToValueAtTime(0.5, this.audio.currentTime + 0.8);
      this.out.connect(this.audio.destination);
      this.sound = this.mode.sound(this.audio, this.out);
    } catch { this.sound = undefined; }
  }
  private silence() {
    const s = this.sound, o = this.out, a = this.audio;
    this.sound = undefined;
    if (!s || !o || !a) return;
    o.gain.cancelScheduledValues(a.currentTime); o.gain.setTargetAtTime(0, a.currentTime, 0.08);
    setTimeout(() => { s.stop(); o.disconnect(); }, 400);
  }

  push(always = false) {
    if (!this.mode && !this.loading && !always) return;
    const g = this.guided, stop = g?.path.stops[g.stop], l = this.last;
    const f = this.flight?.guided;
    this.where.line = (g?.path.route ?? f?.route)?.points ?? null; this.where.wide = !!this.flight;
    this.emit({
      mode: this.mode?.id ?? '', vehicle: this.mode ? this.chosen(this.mode.id)?.vehicle.id : undefined, view: this.view, speed: Math.abs(this.craft.speed), name: l.name, limit: l.limit, limitGuess: l.limitGuess, warning: l.warning, note: this.note, distance: this.distance,
      route: g ? { id: g.path.route.id, name: g.path.route.name, progress: g.s / g.path.length, paused: g.paused, next: stop?.name, nextIn: stop ? stop.s - g.s : undefined, waiting: g.wait > 0, stop: g.stop }
        : f ? { id: f.route.id, name: f.route.trip ? `To ${f.route.name}` : f.route.name, progress: f.s / f.length, paused: f.paused, next: f.next?.name, nextIn: f.next ? Math.max(0, f.next.at - f.s) : undefined, waiting: false, stop: f.stop } : undefined,
      air: this.flight ? { ...this.flight.air } : undefined, sight: this.flight?.sight ?? undefined, sights: this.flight?.sights,
      loading: this.loading, sound: !this.muted, paused: this.menu, cross: this.where.cross, area: this.where.area,
    });
  }
}

/** Soft contact shadow under the craft. */
function blob() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 6, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.72)'); g.addColorStop(0.7, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
