/** Three people who practise at one basket and share a ball. Pure functions of time, so that nothing can drift apart. The ball flies and falls as gravity has it. */
export const BALL = 0.12, RIM = 3.05;
const G = 9.81, BOUNCE = 0.5, HAND = 0.84, CHEST = 1.2, RELEASE = 2.2, HOP = 0.18;
/** Seconds of each part of a turn: bouncing the ball, lifting it, the flight, the fall through the net, and the bounce to the next player. */
const DRIBBLE = 4 * BOUNCE, LIFT = 0.5, FLIGHT = 1, FALL = 0.62, PASS = 0.75, AFTER = 0.4;
export const TURN = DRIBBLE + LIFT + FLIGHT + FALL + PASS;
/** Where they stand, metres across and towards the middle of the court from the rim. */
export const SPOTS = [[-3.1, 2.5], [0.5, 4.5], [3.3, 2.1]] as const;
/** The clip somebody is in, how far through it, and how high they are off the ground. */
export interface Play { pose?: 'dribble' | 'throw'; at: number; hop: number }
type P3 = [number, number, number];

/** Where the ball is in front of the player at spot `k`, who faces the rim: metres to the right, ahead and up. */
const held = (k: number, right: number, ahead: number, up: number): P3 => {
  const [u, v] = SPOTS[k], l = Math.hypot(u, v), x = -u / l, y = -v / l;
  return [u + y * right + x * ahead, v - x * right + y * ahead, up];
};
const mix = (a: P3, b: P3, f: number): P3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
/** From a to b in `seconds`, on the arc of something that was thrown. */
const arc = (a: P3, b: P3, t: number, seconds: number): P3 => { const p = mix(a, b, t / seconds); p[2] += (G / 2) * t * (seconds - t); return p; };

/** The ball, in metres from the point on the ground under the rim: across, towards the middle of the court, and up. */
export function ball(time: number): P3 {
  const turn = Math.floor(time / TURN), k = ((turn % 3) + 3) % 3, next = (k + 1) % 3;
  let t = time - turn * TURN;
  const side = held(k, 0.28, 0.35, HAND);
  if (t < DRIBBLE) { const s = (t / BOUNCE) % 1; side[2] = BALL + (HAND - BALL) * Math.abs(2 * s - 1) ** 1.6; return side; }
  if ((t -= DRIBBLE) < LIFT) { const f = t / LIFT, chest = held(k, 0.05, 0.34, CHEST); return f < 0.4 ? mix(side, chest, f / 0.4) : mix(chest, held(k, 0.05, 0.28, RELEASE), (f - 0.4) / 0.6); }
  if ((t -= LIFT) < FLIGHT) return arc(held(k, 0.05, 0.28, RELEASE), [0, 0, RIM], t, FLIGHT);
  if ((t -= FLIGHT) < FALL) return arc([0, 0, RIM], [0, 0.1, BALL], t, FALL);
  return arc([0, 0.1, BALL], held(next, 0.28, 0.35, HAND), t - FALL, PASS);
}
/** What the player at spot `k` does. */
export function play(time: number, k: number): Play {
  const turn = Math.floor(time / TURN), t = time - turn * TURN;
  if (((turn % 3) + 3) % 3 !== k) return { at: 0, hop: 0 };
  if (t < DRIBBLE) return { pose: 'dribble', at: (t / BOUNCE) % 1, hop: 0 };
  const s = t - DRIBBLE;
  if (s >= LIFT + AFTER) return { at: 0, hop: 0 };
  // Off the ground around the moment the ball leaves the hands
  return { pose: 'throw', at: s < LIFT ? (s / LIFT) * 0.6 : 0.6 + ((s - LIFT) / AFTER) * 0.399, hop: HOP * Math.max(0, 1 - ((s - LIFT) / 0.22) ** 2) };
}
