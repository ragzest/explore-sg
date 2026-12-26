/**
 * How a helicopter moves. It knows no screen, map or keys: `fly` takes where it is, what the pilot asks for and how high
 * the city is, and moves it on by one short step. As in a real one, the rotor always pulls straight up out of the cabin, so
 * the only way to go anywhere is to tilt, and the only way to stop is to tilt back. The pilot asks for a speed, and an
 * autopilot like those in real helicopters finds the tilt for it, holds the height, and hovers when nothing is asked.
 */
export interface Airframe {
  /** Metres a second: ahead, backwards and sideways. */
  speed: number; back: number; aside: number;
  /** Metres a second up and down. Higher up both get faster, or a kilometre would take minutes. */
  climb: number; sink: number;
  /** Most metres per second squared that it changes its speed by. */
  push: number;
  /** Radians a second that it turns in a hover, and sideways pull it takes in a bend. */
  turn: number; pull: number;
  /** How quickly it follows the stick, 1 for average. */
  nimble: number;
  /** Metres from the middle to the tips of the rotor. */
  reach: number;
}
export interface Craft3 {
  x: number; y: number; /** Metres above the sea. */ z: number;
  vx: number; vy: number; vz: number;
  heading: number; /** Radians a second. */ spin: number;
  /** Nose up and right side down, radians, and how fast they change. */
  pitch: number; roll: number; dp: number; dr: number;
  /** The height it goes back to by itself. */
  hold: number;
  /** Turning of the rotor, 0 to 1. */
  rotor: number;
  landed: boolean; /** Seconds on the ground. */ rested: number;
  time: number;
}
/** What the pilot asks for, each from -1 to 1: forward, right, turn right, up. */
export interface Stick { ahead: number; side: number; turn: number; lift: number }
/** Highest thing that is solid at a place, in metres above the sea: ground, water with its waves, or a roof. */
export type Floor = (x: number, y: number) => number;

export const G = 9.81, CEILING = 1500;
/** Metres kept between the skids and a roof on the way over it. */
export const CLEAR = 9;
/** Tilt at top speed, which fights the drag of the air. */
const LEAN = 0.16, STEEPEST = 0.62;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export const parked = (x: number, y: number, z: number, heading: number): Craft3 => ({ x, y, z, vx: 0, vy: 0, vz: 0, heading, spin: 0, pitch: 0, roll: 0, dp: 0, dr: 0, hold: z, rotor: 1, landed: false, rested: 0, time: 0 });
/** Climbing is slow and careful near the ground, and fast with nothing around. */
export const pace = (above: number) => 1 + clamp((above - 60) / 300, 0, 1.4);

export interface Flown { /** It had to climb over something by itself. */ over: boolean; /** Metres a second lost by touching something. */ knock: number }

/** What lies ahead on this course: how fast it has to climb for it, and how fast it may fly at all. */
export function scan(c: Craft3, f: Airframe, floor: Floor) {
  const v = Math.hypot(c.vx, c.vy);
  let climb = -Infinity, most = Infinity, high = -Infinity;
  if (v < 1.5) return { climb, most, high };
  const ux = c.vx / v, uy = c.vy / v, up = f.climb * 1.5, far = Math.min(900, 25 + v * 9), step = Math.max(8, far / 48);
  for (let d = 6; d < far; d += step) {
    // Things beside its path count less far out, so it can fly along a street between towers
    const top = floor(c.x + ux * d, c.y + uy * d), rise = top + CLEAR - c.z;
    if (rise <= 0) continue;
    high = Math.max(high, top + CLEAR);
    const t = Math.max(0.2, (d - f.reach) / v);
    climb = Math.max(climb, (rise * 1.2) / t);
    most = Math.min(most, Math.max(0, (d - f.reach - 3) * up) / rise);
  }
  return { climb, most, high };
}

export function fly(c: Craft3, s: Stick, f: Airframe, floor: Floor, dt: number): Flown {
  c.time += dt;
  const under = floor(c.x, c.y), above = c.z - under, sin = Math.sin(c.heading), cos = Math.cos(c.heading);
  const out: Flown = { over: false, knock: 0 };
  // ---- engine: idles after landing, and stops when nobody flies on
  const wants = s.lift > 0.05, rpm = !c.landed || wants ? 1 : c.rested > 25 ? 0 : 0.68;
  c.rotor += clamp(rpm - c.rotor, -dt * 0.09, dt * (c.rotor < 0.6 ? 0.22 : 0.4));
  if (c.landed) {
    c.rested += dt; c.vx = c.vy = c.vz = c.spin = 0; c.z = under;
    c.pitch *= Math.exp(-dt * 5); c.roll *= Math.exp(-dt * 5); c.dp = c.dr = 0; c.hold = c.z;
    if (wants && c.rotor > 0.97) { c.landed = false; c.rested = 0; c.vz = 0.6; }
    return out;
  }
  // ---- where to: speeds along and across the nose
  let u = c.vx * sin + c.vy * cos, w = c.vx * cos - c.vy * sin;
  const low = clamp(above / 3, 0.12, 1), see = scan(c, f, floor); // no racing along with the skids in the grass
  const most = Math.min(f.speed * low, Math.max(see.most, 0));
  const wantU = clamp((s.ahead > 0 ? s.ahead * f.speed : s.ahead * f.back) * low, -most, most), wantW = clamp(s.side * f.aside * low, -most, most);
  const drag = (G * Math.tan(LEAN)) / f.speed, blocked = see.most < Math.hypot(u, w) - 1, hard = blocked ? 2 : 1;
  const au = clamp((wantU - u) / 1.5, -f.push * hard, f.push), aw = clamp((wantW - w) / 1.1, -f.pull, f.pull);
  // A turn at speed is a banked one, the tighter the slower
  const v = Math.hypot(u, w), bend = clamp(f.pull / Math.max(v, 0.1), 0, f.turn);
  c.spin += (s.turn * Math.min(f.turn, bend) - c.spin) * (1 - Math.exp(-dt * 3.4 * f.nimble));
  // ---- tilt: a spring that settles without swinging, plus the small unrest of the air
  const air = 0.006 * (1 - 0.55 * Math.min(1, v / f.speed)), t = c.time;
  const wantP = clamp(-(au + drag * u) / G, -STEEPEST, STEEPEST) + air * (Math.sin(t * 1.3) + 0.6 * Math.sin(t * 2.9 + 1)), wantR = clamp((aw + drag * w + c.spin * u) / G, -1.2, 1.2);
  const k = 3.6 * f.nimble, roll = Math.atan(wantR) + air * (Math.sin(t * 1.7 + 2) + 0.5 * Math.sin(t * 3.7));
  c.dp += (k * k * (Math.atan(wantP) - c.pitch) - 2 * k * c.dp) * dt; c.pitch += c.dp * dt;
  c.dr += (k * k * (clamp(roll, -STEEPEST * 1.25, STEEPEST * 1.25) - c.roll) - 2 * k * c.dr) * dt; c.roll += c.dr * dt;
  // ---- the rotor pulls where the cabin tilts, and the air holds back
  const fu = -Math.tan(c.pitch) * G - drag * u, fw = Math.tan(c.roll) * G - drag * w;
  c.vx += (fu * sin + fw * cos) * dt; c.vy += (fu * cos - fw * sin) * dt;
  c.heading += c.spin * dt; c.heading = Math.atan2(Math.sin(c.heading), Math.cos(c.heading));
  // ---- height: what was asked, else back to the height it holds, and over whatever is in the way
  const quick = pace(above);
  let want: number;
  if (Math.abs(s.lift) > 0.05) { want = s.lift > 0 ? s.lift * f.climb * quick : s.lift * f.sink * quick; c.hold = clamp(c.z + c.vz * 0.55, under, CEILING); }
  // A long way to a chosen height goes faster still
  else { const rush = quick * (1 + 0.5 * clamp((Math.abs(c.hold - c.z) - 60) / 120, 0, 1)); want = clamp((c.hold - c.z) * 0.6, -f.sink * rush, f.climb * rush); }
  // The last metres are gentle, unless it only passes low over a roof on its way
  if (v < 4) want = Math.max(want, -Math.max(0.7, above * 0.55)); else want = Math.max(want, -Math.max(0, above - CLEAR) * 0.9);
  if (c.z > CEILING - 40) want = Math.min(want, (CEILING - c.z) * 0.4);
  if (see.climb > want) { want = Math.min(see.climb, f.climb * 2); out.over = see.climb > 1.5; }
  if (v >= 4 && above < CLEAR) want = Math.max(want, (CLEAR - above) * 1.4);
  c.vz += clamp((want - c.vz) / 0.45, -7, want > f.climb * quick ? 14 : 8) * dt;
  // ---- move, and never into anything
  const nx = c.x + c.vx * dt, ny = c.y + c.vy * dt;
  c.z += c.vz * dt;
  if (floor(nx, ny) > c.z + 1.2) { out.knock = Math.hypot(c.vx, c.vy); c.vx *= -0.15; c.vy *= -0.15; c.vz = Math.max(c.vz, f.climb * 0.6); }
  else { c.x = nx; c.y = ny; }
  const base = floor(c.x, c.y);
  if (c.z <= base + 0.02) {
    out.knock = Math.max(out.knock, -c.vz - 1.6);
    c.z = base;
    if (Math.hypot(c.vx, c.vy) < 2.5 && s.lift <= 0.05) { c.landed = true; c.rested = 0; }
    c.vz = Math.max(0, c.vz);
  }
  return out;
}

/** The stick for a point to fly to, at a speed of its own. */
export function steer(c: Craft3, f: Airframe, to: { x: number; y: number; z: number }, speed: number): Stick {
  const off = Math.atan2(Math.sin(Math.atan2(to.x - c.x, to.y - c.y) - c.heading), Math.cos(Math.atan2(to.x - c.x, to.y - c.y) - c.heading));
  c.hold = to.z;
  // First turn, then go
  return { ahead: clamp(speed / f.speed, 0, 1) * clamp(1.35 - Math.abs(off), 0.05, 1), side: 0, turn: clamp(off * 2.2, -1, 1), lift: 0 };
}
