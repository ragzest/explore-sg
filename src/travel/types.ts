import type { VehicleId } from './garage';
import type * as THREE from 'three';
import type { Index } from '../data/schema';
import type { Input } from './input';

/** Scene metres: x east, y north. Heading is in radians, clockwise from north. */
export interface Pose { x: number; y: number; heading: number }

/** How a craft moves. Metres, seconds. */
export interface Body {
  length: number; width: number;
  /** Metres up to which things block it. 1.75 when left out, which is a person's height. */
  tall?: number;
  /** Distance between axles. Longer means wider turns. */
  wheelbase: number;
  maxSpeed: number; maxReverse: number;
  accel: number; brake: number;
  /** Slows the craft when nothing is pressed. */
  coast: number;
  /** Sideways acceleration it can hold, which limits how fast it takes a bend. */
  grip: number;
  /** Largest steering angle, radians. */
  steer: number;
  /** Seconds to reach full steering. */
  steerTime: number;
  /** Top speed while holding Shift, as a multiple of maxSpeed. */
  sprint?: number;
  /** Radians of lean per m/s² sideways. Positive leans into the bend (bicycle), negative rolls out (car). */
  lean: number;
}

/** Where a move ended after the course has had its say. */
export interface Move {
  x: number; y: number;
  /** Metres the craft was pushed back by a kerb, wall or bank. 0 when it moved freely. */
  hit: number;
  /** Direction of the kerb, wall or bank that was touched. The craft is eased round to it instead of sticking. */
  along?: number;
  /** Street, path or water name, for the readout. */
  name?: string;
  /** Posted or typical limit, m/s. */
  limit?: number;
  /** True when the limit is a typical value for the road class, not a mapped one. */
  limitGuess?: boolean;
  /** Short advice, such as 'Wrong way'. */
  warning?: string;
  /** Ran into something solid. */ struck?: boolean;
  /** The road goes no further, and one may turn round here. */ end?: boolean;
}

/** Help with steering while the user is not steering. */
export interface Guide {
  /** A point ahead to aim for. */
  x: number; y: number;
  /** Speed that is comfortable for what lies ahead, m/s. */
  maxSpeed: number;
  /** Something is in the way: come to a full stop rather than creep on. */
  hold?: boolean;
  /** It is a traffic light that is not green. `open` is the speed without it. */
  red?: boolean; open?: number;
}

/**
 * Decides where a craft may go. This is the only thing that keeps cars on roads and boats on water,
 * so `move` must never return a position that is not allowed.
 */
export interface Course {
  /** Load what is needed around a point. Called several times a second, so it must be cheap when nothing changes. */
  prepare(x: number, y: number): void;
  /** Nearest allowed place to start, or null when there is none within reach. Waits for data. */
  place(x: number, y: number, heading?: number): Promise<Pose | null>;
  move(from: Pose, to: Pose, body: Body): Move;
  guide?(at: Pose, speed: number, steer: number, body: Body): Guide | null;
  /** Height of the surface in drawn scene units. Leave it out to follow the terrain. */
  height?(x: number, y: number): number;
  /** Is there a roof over the road here, as in a tunnel? */
  covered?(x: number, y: number): boolean;
  /** Metres to the stop line of a traffic light ahead that is not green. */
  light?(at: Pose, speed: number, body: Body, /** Whatever its colour, and however late. */ any?: boolean, /** The middle of the road of a guided trip so many metres on. */ route?: (ahead: number) => Pose): number | null;
  /** How minor the road is that the craft is on. The higher gives way to the lower. */
  rank?(): number;
  /** The road or path that the craft is on, by its id in the network, whether it goes against the traffic there, and the side with more room to turn round: -1 left, 1 right. */
  road?(at: Pose): { id: string; against: boolean; room: -1 | 1 } | undefined;
  /** Told where a guided trip is, so that `height` and a later `move` know which road that is. False when unknown. */
  track?(at: Pose, level?: number): boolean;
  /** Metres that the craft would stand outside every road around here that it may use, 0 inside. */
  off?(at: Pose, body: Body): number;
  /** Where this way ends at stairs or a lift: carries the craft to the other end of them. Null where there are none. */
  carry?(at: Pose): Pose | null;
  /** The same without going there, and how many metres up it is. */
  climb?(at: Pose): (Pose & { up: number }) | null;
  /** Past small things that pin the craft: where it goes on. Undefined while it is right to wait, null when there is no way past. */
  round?(at: Pose, body: Body, waited: number): Pose | null | undefined;
  /** Turn round where a U-turn does not fit. */
  turn?(at: Pose): Pose;
}

export interface Stop { /** Metres along the route. */ at: number; name: string; /** Seconds to wait. */ wait: number; code?: string }
export interface Route {
  id: string; name: string; note: string;
  /** x, y pairs in scene metres, already on the correct side of the road. */
  points: ArrayLike<number>;
  /** Cruising speed, m/s. Bends and stops slow it further. */
  speed: number;
  /** Speed limit from point i to i + 1, m/s, where it is known. */
  limits?: ArrayLike<number>;
  /** True when those limits are typical values, not mapped ones. */
  limitGuess?: boolean;
  /** Storeys above the ground at each point, for routes over bridges, and how far left of the road's middle the points lie, metres. */
  levels?: ArrayLike<number>; side?: ArrayLike<number>;
  /** Metres above the ground at each point of a path, on footbridges too. Below 0 on roads, which take their height from `levels`. */
  up?: ArrayLike<number>;
  /** Street name from each point index on: [[0, 'Orchard Road'], ...] */
  names?: [number, string][];
  stops?: Stop[];
  loop?: boolean;
  /** Calculated from where the craft stands: it never jumps onto the route, and the user may take the wheel for a while. */
  trip?: boolean;
  /** Metres above the sea at each point, for flights. */
  air?: ArrayLike<number>;
  /** Metres below the street at each point, for ramps and tunnels, and what is overhead there (RAMP, TUNNEL or HALL in tunnels.ts, 255 for the open street). */
  down?: Float32Array; cover?: Uint8Array;
  /** Metres between the start and the end wall of the hall it is in. */
  behind?: number;
}

/** What a model or a sound can react to. */
export interface Motion {
  speed: number; /** Steering angle now, radians, positive to the right. */ steer: number;
  throttle: number; braking: boolean; distance: number; night: number; time: number; view: View;
  /** True while waiting at a stop. */ waiting: boolean;
  /** Only for what flies. */
  air?: Air;
}
/** How a flight goes, for its model, its sound and the display. */
export interface Air {
  /** Metres above the ground or roof below, and above the sea. */
  above: number; altitude: number;
  /** The height that it keeps to, above the sea. */ hold: number;
  /** Metres a second. */ climb: number;
  /** Radians, clockwise from north. */ heading: number;
  /** How fast the rotor turns, 0 to 1, and how hard it pulls, 1 in a hover. */
  rotor: number; pull: number;
  landed: boolean;
}
export interface Model {
  /** Faces -z, stands on y = 0, origin at the centre of the craft. */
  root: THREE.Object3D;
  /** Shown instead of `root` in first person, in the same coordinates. */
  cockpit?: THREE.Object3D;
  update(m: Motion, dt: number): void;
}
export interface Sound { update(m: Motion): void; horn?(): void; stop(): void }

/** Where sound goes. The same object for as long as the page has one AudioContext. */
export interface Speaker { readonly audio: AudioContext; readonly out: AudioNode }

/** From behind, from the seat, from high above and behind, and a camera that stays where the user turns it. */
export type View = 'third' | 'first' | 'high' | 'free';
export const VIEWS: View[] = ['third', 'first', 'high', 'free'];
export interface Eyes {
  /** Third person: metres behind, metres up, and how far ahead of the craft to look. */
  back: number; up: number; ahead: number;
  /** First person: eye position in model coordinates. */
  eye: [number, number, number];
  /** First person: how far the gaze drops below level, radians. */
  tilt?: number;
}

/** The user's own craft in the air. It has its own physics and cameras, and Travel runs it in place of its own. */
export interface Flight {
  readonly air: Air; readonly pitch: number; readonly roll: number;
  /** The guided flight, or null. */
  readonly guided: { route: Route; s: number; length: number; paused: boolean; stop: number; next?: { name: string; at: number } } | null;
  /** What there is to see here, once each time it comes near. */
  readonly sight: { id: string; name: string; note: string } | null;
  /** How much closer the cabin is drawn around the eye. Far things then need less precise depth. */
  readonly near: number;
  /** Appears hovering there. */
  begin(at: Pose, /** Metres above what is below. */ above?: number): void;
  step(at: Pose & { speed: number }, input: Input, busy: boolean, dt: number): Move;
  /** Puts the camera, and returns its field of view. */
  look(camera: THREE.PerspectiveCamera, target: THREE.Vector3, view: View, input: Input, dt: number): number;
  follow(route: Route | null): void;
  pause(on: boolean): void;
  /** Climbs or sinks to so many metres above what is below. */
  level(above: number): void;
  /** Round to where it came from. */
  turn(): void;
  /** A flight from here to a place. */
  to(x: number, y: number, name: string): Route;
  /** Says something once, and tells of every place that comes into view. */
  say?: (text: string) => void; found?: (s: { id: string; name: string; x: number; y: number }) => void;
  /** Names what there is to see on the way. */
  sights: boolean;
}

export interface Context {
  index: Index;
  /** Address of a file under public/data. */
  url(path: string): string;
  /** Drawn ground height at a point. */
  ground(x: number, y: number): number;
  /** Drawn height of a flyover above that ground, for a road running along (dx, dy). See Decks.at. */
  deck(x: number, y: number, dx: number, dy: number, level: number): number;
  /** Metres from a point on a flyover or bridge to its nearer barrier, or null when none is there. */
  barrier?(x: number, y: number, dx: number, dy: number, level: number): number | null;
  /** The highest roof within so many metres of a point, in drawn metres above the sea. 0 where nothing is built. */
  roof?(x: number, y: number, reach: number): number;
}

export interface TravelMode {
  id: string; name: string;
  /** Key in src/ui/icons.tsx. */
  icon: string;
  /** What B sounds, for the key hints. 'horn' when left out. */
  horn?: string;
  /** Always on a route, such as a cable car, so there is no exploring freely. */
  fixed?: boolean;
  body: Body; eyes: Eyes;
  /** Where to begin when the camera is too far out to mean one place. */
  home: Pose;
  /** What the note says when nothing suitable is near. */
  nowhere: string;
  course(ctx: Context): Course;
  model(ctx: Context, chosen?: { id: VehicleId; colour: string }): Model;
  routes?(ctx: Context): Promise<Route[]>;
  /** A route to join at once, from one of its stops, when the mode starts at a place. */
  begin?(ctx: Context, at: Pose): Promise<{ route: Route; stop: number } | null>;
  sound?(audio: AudioContext, out: AudioNode): Sound;
  /** It flies. Then this moves it, and the course only finds places to begin. */
  flight?(ctx: Context, /** Which one was chosen. */ chosen: () => string | undefined): Flight;
  /** Other names for the cameras, with a few words about each. */
  cameras?: Record<View, [string, string]>;
}

/** How far a calculated trip is, for directions and the time of arrival. */
export interface Trip {
  route: Route;
  /** Metres along the route's points, metres to go, and metres in all. */
  s: number; left: number; length: number;
  speed: number;
  /** Nearest point on the route. */
  x: number; y: number;
  /** The user drives, or the craft cannot get back to the line by itself: a new route is needed. */
  manual: boolean; off: boolean;
  arrived: boolean;
}

/** Sent to the interface a few times a second. */
export interface TravelState {
  mode: string; /** Id in vehicles.ts, for cars and bicycles. */ vehicle?: string; view: View; speed: number;
  name?: string; limit?: number; /** Metres since the first ride. */ distance?: number; limitGuess?: boolean; warning?: string; note?: string;
  route?: { id: string; name: string; progress: number; paused: boolean; next?: string; nextIn?: number; waiting?: boolean; /** Index of the next stop. */ stop: number };
  loading: boolean; sound: boolean; paused: boolean;
  /** Only in the air. */
  air?: Air; sight?: { id: string; name: string; note: string }; sights?: boolean;
  /** Nearest other street, and the planning area. */
  cross?: string; area?: string;
}
