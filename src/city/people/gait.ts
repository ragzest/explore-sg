import * as THREE from 'three';
import { HANDLE, HOLD } from './wheels';

/**
 * How people move. Joint angles follow the typical curves for adults who walk on the level (hip, knee and ankle
 * over one stride, as gait textbooks show them), set by hand as a few points on each curve. Nothing is motion captured.
 */
export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', ...['L', 'R'].flatMap((s) => ['shoulder', 'upperArm', 'lowerArm', 'hand', 'upperLeg', 'lowerLeg', 'foot', 'toe'].map((b) => `${b}.${s}`))];
export const PARENT = [-1, 0, 1, 2, 3, ...[5, 13].flatMap((s) => [2, s, s + 1, s + 2, 0, s + 4, s + 5, s + 6])];
const at = Object.fromEntries(BONES.map((b, i) => [b, i]));
const TAU = Math.PI * 2, DEG = Math.PI / 180;

export type Clip = 'walk' | 'walkPhone' | 'stand' | 'phone' | 'sit' | 'sitPhone' | 'eat' | 'run' | 'walkHold' | 'hold' | 'walkPush' | 'push' | 'slide' | 'twist' | 'stretch' | 'talk' | 'dribble' | 'throw';
/** First row and number of rows of each clip in a person's part of the pose texture. */
export const CLIPS: Record<Clip, { from: number; frames: number; seconds: number }> = {
  walk: { from: 0, frames: 24, seconds: 1 }, walkPhone: { from: 24, frames: 24, seconds: 1 }, stand: { from: 48, frames: 16, seconds: 8 }, phone: { from: 64, frames: 16, seconds: 9 },
  sit: { from: 80, frames: 16, seconds: 11 }, sitPhone: { from: 96, frames: 16, seconds: 9 }, eat: { from: 112, frames: 24, seconds: 5 }, run: { from: 136, frames: 24, seconds: 0.75 },
  // With an umbrella in the right hand
  walkHold: { from: 160, frames: 24, seconds: 1 }, hold: { from: 184, frames: 16, seconds: 8 },
  // Behind a pram, with both hands on its handle
  walkPush: { from: 200, frames: 24, seconds: 1 }, push: { from: 224, frames: 16, seconds: 8 },
  // On a slide or a seesaw with the legs ahead, on a turning disc with both hands on the ring, and morning exercise
  slide: { from: 240, frames: 16, seconds: 2 }, twist: { from: 256, frames: 24, seconds: 2.6 }, stretch: { from: 280, frames: 24, seconds: 7 },
  // In a conversation: one hand explains, then the head nods while the other person speaks
  talk: { from: 304, frames: 32, seconds: 8 },
  // With a basketball. hoops.ts says how far through they are
  dribble: { from: 336, frames: 12, seconds: 0.5 }, throw: { from: 348, frames: 24, seconds: 0.9 },
};
/** Height of the seat that people sit on, metres, and how far the hip joints are above it. */
export const SEAT = 0.45, HIPS = 0.09;
export const ROWS = 372, WIDTH = (BONES.length + 2) * 3;
/** Two more bones for the lower half of a long robe, left and right. Whoever walks in one lifts it with both legs and hardly with the knees, otherwise it would bend like a trouser leg. */
export const HEM = { L: BONES.length, R: BONES.length + 1 } as const;
const KNEE_LIFTS = 0.35, BOTH_LIFT = 0.27;
/** Where the hem of one side goes: with the shin when sitting or standing, mostly with the thighs when walking. */
function hem(m: THREE.Matrix4[], s: 'L' | 'R', walks: boolean) {
  if (!walks) return m[at[`lowerLeg.${s}`]];
  const out = new THREE.Matrix4(), e = out.elements.fill(0);
  for (const o of ['L', 'R'] as const) for (const [bone, part] of [['lowerLeg', KNEE_LIFTS], ['upperLeg', 1 - KNEE_LIFTS]] as const) m[at[`${bone}.${o}`]].elements.forEach((v, i) => { e[i] += v * part * (o === s ? 1 - BOTH_LIFT : BOTH_LIFT); });
  return out;
}

/** A closed curve through [share of the stride, degrees]. */
const loop = (pts: [number, number][]) => (t: number) => {
  t -= Math.floor(t);
  const n = pts.length;
  let i = 0;
  while (i < n - 1 && pts[i + 1][0] <= t) i++;
  const p = (k: number): [number, number] => { const q = pts[((k % n) + n) % n]; return [q[0] + Math.floor(k / n), q[1]]; };
  const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)], w = c[0] - b[0], u = (t - b[0]) / w;
  const m0 = ((c[1] - a[1]) / (c[0] - a[0])) * w, m1 = ((d[1] - b[1]) / (d[0] - b[0])) * w, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * b[1] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * c[1] + (u3 - u2) * m1;
};
// The stride starts when the heel of that foot lands. Bending forward is positive, and so is lifting the toes
const HIP = loop([[0, 25], [0.12, 21], [0.3, 4], [0.5, -11], [0.6, -5], [0.72, 14], [0.86, 27], [0.94, 27]]);
const KNEE = loop([[0, 4], [0.13, 17], [0.28, 9], [0.4, 5], [0.5, 10], [0.6, 34], [0.72, 60], [0.84, 38], [0.94, 6]]);
const ANKLE = loop([[0, 1], [0.07, -5], [0.2, 3], [0.42, 9], [0.52, 4], [0.62, -16], [0.72, -7], [0.85, 1]]);
// The same for an easy run, in which a foot is on the ground for a little over a third of the stride
const RUN = 0.36, RUN_HIP = loop([[0, 33], [0.12, 24], [0.24, 7], [0.36, -10], [0.45, -9], [0.6, 14], [0.78, 42], [0.9, 41]]);
const RUN_KNEE = loop([[0, 14], [0.13, 38], [0.25, 28], [0.36, 16], [0.48, 48], [0.62, 88], [0.76, 78], [0.9, 28]]);
const RUN_ANKLE = loop([[0, 4], [0.14, 17], [0.25, 8], [0.36, -20], [0.48, -16], [0.7, 0], [0.9, 5]]);

/**
 * Limbs were modelled spread out. This turns one to hang down, `out` radians from upright: `upper` for the first bone and
 * `lower`, on top of that, for the second.
 */
function hang(joints: THREE.Vector3[], names: [string, string, string], s: 'L' | 'R', out: number, end: number) {
  const [a, b, c] = names.map((n) => joints[at[`${n}.${s}`]]), x = s === 'L' ? -1 : 1, down = (v: number) => new THREE.Vector3(x * Math.sin(v), -Math.cos(v), 0);
  const upper = new THREE.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), down(out));
  const lower = new THREE.Quaternion().setFromUnitVectors(c.clone().sub(b).applyQuaternion(upper).normalize(), down(end));
  return { upper, back: upper.clone().invert(), lower, whole: lower.clone().multiply(upper) };
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const rot = (axis: THREE.Vector3, deg: number) => new THREE.Quaternion().setFromAxisAngle(axis, deg * DEG);

/** Degrees by which the collarbones slope more with the arms down. */
const SINK = 11;
/** Degrees at the shoulder and the elbow at which the hand is on the handle of a pram. */
function grip(joints: THREE.Vector3[]) {
  const [a, b, c] = ['upperArm.R', 'lowerArm.R', 'hand.R'].map((n) => joints[at[n]]), u = a.distanceTo(b), l = b.distanceTo(c), down = a.y - HANDLE.y + 0.01, d = Math.min(Math.hypot(HOLD - 0.05, down), (u + l) * 0.995);
  const upper = Math.acos((u * u + d * d - l * l) / (2 * u * d)), bend = Math.acos((u * u + l * l - d * d) / (2 * u * l));
  return [(Math.atan2(HOLD - 0.05, down) - upper) / DEG, 180 - bend / DEG];
}

/** Rotation of every bone relative to its parent, at a share `t` of the clip. */
function pose(clip: Clip, t: number, joints: THREE.Vector3[], wide: number, thigh = 0, step = 1) {
  const q = BONES.map(() => new THREE.Quaternion()), run = clip === 'run', walk = run || clip === 'walk' || clip === 'walkPhone' || clip === 'walkHold' || clip === 'walkPush', phone = clip === 'walkPhone' || clip === 'phone' || clip === 'sitPhone', w = t * TAU;
  const eat = clip === 'eat', sits = clip === 'sit' || clip === 'sitPhone' || eat;
  // From the plate to the mouth and back, once a round
  const bite = eat ? THREE.MathUtils.smoothstep(Math.sin(w), -0.2, 0.75) : 0;
  // Shoulder and elbow that bring the hands to the handle
  const slide = clip === 'slide', twist = clip === 'twist', stretch = clip === 'stretch' ? 0.5 - 0.5 * Math.cos(w) : 0;
  // Half of the time each of the two speaks
  const says = clip === 'talk' ? THREE.MathUtils.smoothstep(Math.sin(w), -0.1, 0.35) : 0, beat = says * Math.sin(w * 5);
  // Up to the chest, over the head at 0.6, and down again
  const plays = clip === 'dribble' || clip === 'throw', up = clip === 'throw' ? THREE.MathUtils.smoothstep(t, 0.15, 0.6) * (1 - THREE.MathUtils.smoothstep(t, 0.75, 1)) : 0, hold = clip === 'throw' ? 1 - THREE.MathUtils.smoothstep(t, 0.7, 1) : 0;
  const push = clip === 'walkPush' || clip === 'push' || twist, reach = push ? grip(joints) : [0, 0];
  const set = (b: string, ...r: THREE.Quaternion[]) => { for (const k of r) q[at[b]].multiply(k); };
  // t = 0 is the right heel landing
  const yaw = walk ? 5 * Math.cos(w) : twist ? 26 * Math.sin(w) : sits || slide || plays || stretch ? 0 : 2 * Math.sin(w), list = walk ? 3.2 * Math.sin(w) : sits || slide || twist || clip === 'stretch' || plays ? 0 : 2.2 + 0.8 * Math.sin(w);
  set('hips', rot(Y, yaw), rot(Z, list), rot(X, slide ? 12 : 0));
  set('spine', rot(Z, -list * 0.7), rot(Y, -yaw * 0.9), rot(X, run ? -7 : walk ? -3 : eat ? -9 - 3 * bite : sits ? 4 : plays ? -9 + 7 * up : slide ? -9 : -1));
  set('chest', rot(Y, -yaw * 0.9), rot(Z, -list * 0.3), rot(X, phone ? -3 : walk ? 0 : 0.8 * Math.sin(w * 2)));
  set('neck', rot(Y, yaw * 0.5), rot(X, phone ? -12 : 1));
  set('head', rot(Y, phone || eat ? 0 : walk ? yaw * 0.3 : twist || plays ? 0 : clip === 'talk' ? 5 * Math.sin(w) : 14 * Math.sin(w) * Math.sin(w * 0.5 + 0.6)), rot(X, phone ? -17 : eat ? -14 + 10 * bite : clip === 'talk' ? -2 + (1 - says) * 5 * Math.max(0, Math.sin(w * 4)) * -1 : 1));
  for (const s of ['L', 'R'] as const) {
    const x = s === 'L' ? -1 : 1, u = t + (s === 'L' ? 0.5 : 0), leg = hang(joints, ['upperLeg', 'lowerLeg', 'foot'], s, walk ? 0.0 : 0.035, walk ? 0.0 : 0.02), slack = s === 'R' ? 1 : 0;
    const [hip, knee, ankle] = slide ? [50 + 2 * x, 9 + 3 * x, 0] : twist ? [3, 6, 3] : plays ? [14 - 12 * up, 26 - 22 * up, 12 - 10 * up] : sits ? [thigh + slack, thigh + slack * (eat ? 9 : 5), slack * (eat ? 8 : 4)] : walk ? (run ? [RUN_HIP(u), RUN_KNEE(u), RUN_ANKLE(u)] : [HIP(u) * step, KNEE(u) * step, ANKLE(u) * step]) : [1 + slack * 8, 2 + slack * 15, 1 + slack * 7];
    set(`upperLeg.${s}`, rot(Z, -list), rot(X, hip), leg.upper);
    set(`lowerLeg.${s}`, leg.back, rot(X, -knee), leg.lower, leg.upper);
    set(`foot.${s}`, leg.whole.clone().invert(), rot(X, ankle), rot(Y, -x * (walk ? 5 : 11)));
    const arm = hang(joints, ['upperArm', 'lowerArm', 'hand'], s, wide, wide * 0.4), swing = walk ? -Math.cos(u * TAU + 0.25) : 0;
    // Phone at chest height, elbow by the side and the hand in front of the body
    const held = (phone || clip === 'walkHold' || clip === 'hold') && s === 'R', fork = eat && s === 'R';
    const lift = push ? reach[0] : clip === 'throw' ? 3 + 25 * hold + 122 * up : clip === 'dribble' ? (s === 'R' ? 14 + 8 * Math.cos(w) : 12) : slide ? 30 + 6 * Math.sin(w) : says && s === 'R' ? 3 + says * 17 + beat * 5 : clip === 'stretch' ? 3 + 162 * stretch : held ? (phone ? 21 : 24) + 2 * swing : fork ? 34 + 14 * bite : eat ? 32 : sits ? 12 : run ? 24 * swing - 6 : 3 + 19 * swing, elbow = push ? reach[1] : clip === 'throw' ? 9 + 91 * hold - 75 * up : clip === 'dribble' ? (s === 'R' ? 52 + 16 * Math.cos(w) : 30) : slide ? 34 : says && s === 'R' ? 9 + says * 66 + beat * 12 : clip === 'stretch' ? 12 : held ? (phone ? 112 : 84) : fork ? 66 + 58 * bite : eat ? 68 : sits ? 37 : run ? 88 + 12 * swing : walk ? 16 + 9 * swing : 9;
    // The bodies were modelled with raised arms. Shoulders sink with the arms, or they would stand up square
    const sink = push || eat ? 0 : SINK * Math.max(0, 1 - lift / 70);
    set(`shoulder.${s}`, rot(Z, -x * sink));
    set(`upperArm.${s}`, rot(Z, x * sink), rot(X, lift), arm.upper);
    set(`lowerArm.${s}`, arm.back, rot(Y, held ? 30 : run ? x * 18 : eat ? x * (fork ? 22 + 14 * bite : 30) : sits ? x * 8 : 0), rot(X, elbow), arm.lower, arm.upper);
  }
  return q;
}

/** Bone matrices of a posed skeleton, before the body is set down on the ground. */
function posed(q: THREE.Quaternion[], joints: THREE.Vector3[]) {
  const out: THREE.Matrix4[] = [], turn: THREE.Quaternion[] = [], one = new THREE.Vector3(1, 1, 1);
  BONES.forEach((_, i) => {
    const p = PARENT[i], r = p < 0 ? q[i].clone() : turn[p].clone().multiply(q[i]), where = p < 0 ? joints[i].clone() : joints[i].clone().applyMatrix4(out[p]);
    turn.push(r);
    out.push(new THREE.Matrix4().compose(where, r, one).multiply(new THREE.Matrix4().makeTranslation(-joints[i].x, -joints[i].y, -joints[i].z)));
  });
  return out;
}

/** Points under the soles that can touch the ground: heel, ball and toes of a foot. */
const sole = (joints: THREE.Vector3[], s: 'L' | 'R') => {
  const a = joints[at[`foot.${s}`]], b = joints[at[`toe.${s}`]], long = a.z - b.z;
  return [[`foot.${s}`, new THREE.Vector3(a.x, 0, a.z + long * 0.4)], [`foot.${s}`, new THREE.Vector3(b.x, 0, b.z)], [`toe.${s}`, new THREE.Vector3(b.x, 0, b.z - long * 0.42)]] as [string, THREE.Vector3][];
};

export interface Baked { /** ROWS x WIDTH texels: the top three rows of each bone's matrix. */ data: Float32Array; /** Metres walked in one stride of two steps. */ stride: number; /** The same at a run. */ running: number }

/** Works out every pose of one person. `wide` is how far the arms hang from the body, in radians, and `step` how long the steps are: less than 1 in a long robe. */
export function bake(joints: THREE.Vector3[], wide = 0.17, step = 1): Baked {
  const data = new Float32Array(ROWS * WIDTH * 4), feet = [...sole(joints, 'L'), ...sole(joints, 'R')], v = new THREE.Vector3();
  const heel: number[] = [], fast: number[] = [], sunk: number[] = [];
  // How far the thighs slope, so that short and tall people sit equally high with their feet on the floor
  const leg = joints[at['lowerLeg.R']].y, long = joints[at['upperLeg.R']].y - leg;
  const thigh = 90 - Math.asin(THREE.MathUtils.clamp((SEAT + HIPS - leg) / long, -0.3, 0.6)) / DEG;
  for (const [name, c] of Object.entries(CLIPS) as [Clip, (typeof CLIPS)[Clip]][]) for (let f = 0; f < c.frames; f++) {
    const q = pose(name, f / c.frames, joints, wide, thigh, step);
    let m = posed(q, joints);
    if (name.startsWith('walk') || name === 'run') {
      // Toes stay flat while the heel lifts
      for (const s of ['L', 'R']) { v.set(0, 0, -1).transformDirection(m[at[`foot.${s}`]]); const down = Math.asin(THREE.MathUtils.clamp(-v.y, -1, 1)) / DEG; q[at[`toe.${s}`]].copy(rot(X, THREE.MathUtils.clamp(down, 0, 32))); }
      m = posed(q, joints);
    }
    // The lowest foot carries the body, but on a slide the seat of the trousers does
    let low = Infinity;
    for (const [b, p] of feet) low = Math.min(low, v.copy(p).applyMatrix4(m[at[b]]).y);
    if (name === 'slide') low = v.copy(joints[at['upperLeg.R']]).applyMatrix4(m[at['upperLeg.R']]).y - HIPS;
    // Runners leave the ground between two steps, along the arc of a jump
    if (name === 'run') {
      const half = c.frames / 2, last = Math.floor(RUN * c.frames), k = f % half;
      sunk[f] = low;
      if (k > last) { const a = sunk[f - k + last], b = sunk[0], u = (k - last) / (half - last); low = a + (b - a) * u - 0.16 * u * (1 - u); }
      fast.push(v.copy(joints[at['foot.R']]).applyMatrix4(m[at['foot.R']]).z);
    }
    // Standing people stay over the same spot
    if (name === 'walk') heel.push(v.copy(joints[at['foot.R']]).applyMatrix4(m[at['foot.R']]).z);
    [...m, hem(m, 'L', name.startsWith('walk')), hem(m, 'R', name.startsWith('walk'))].forEach((k, b) => { const e = k.elements, o = ((c.from + f) * WIDTH + b * 3) * 4; data.set([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13] - low, e[2], e[6], e[10], e[14]], o); });
  }
  // The foot that carries the body moves back at walking speed. Measured while it is flat on the ground
  const n = CLIPS.walk.frames, i0 = Math.round(n * 0.12), i1 = Math.round(n * 0.42);
  return { data, stride: (heel[i1] - heel[i0]) / ((i1 - i0) / n), running: (fast[7] - fast[2]) / (5 / n) };
}
