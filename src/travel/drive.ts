import { wrap } from './path';
import type { Body, Course, Move, Pose } from './types';

export interface Craft extends Pose { speed: number; steer: number; side: number }
export interface Controls { throttle: number; brake: number; steer: number; sprint?: boolean }

/** One step of free movement: a bicycle model, with the course deciding where it may end. */
export function step(c: Craft, input: Controls, body: Body, course: Course, dt: number): Move {
  let guide = course.guide?.(c, c.speed, input.steer, body) ?? null;
  // Shift goes on past a red light
  if (guide?.red && input.sprint) guide = { ...guide, maxSpeed: guide.open ?? guide.maxSpeed, hold: false, red: false };
  const v = Math.abs(c.speed);
  // Steering: the user's own, or gently along the road when the wheel is left alone
  const limit = Math.min(body.steer, Math.atan((body.wheelbase * body.grip) / Math.max(v * v, 0.1)));
  let want = input.steer * limit;
  if (!input.steer && guide && c.speed > 0) {
    const off = wrap(Math.atan2(guide.x - c.x, guide.y - c.y) - c.heading), far = Math.max(2, Math.hypot(guide.x - c.x, guide.y - c.y));
    want = Math.abs(off) > 2 ? 0 : Math.max(-limit, Math.min(limit, Math.atan((2 * body.wheelbase * Math.sin(off)) / far)));
  }
  c.steer += (want - c.steer) * (1 - Math.exp((-dt * 3) / body.steerTime));

  // Speed: pushing harder the slower you go, easing off into bends unless the user is braking anyway
  const push = input.sprint ? (body.sprint ?? 1) : 1, most = body.maxSpeed * push;
  const top = Math.min(most, input.throttle && guide ? Math.max(guide.maxSpeed * push, guide.hold ? 0.25 : 2.5) : most);
  let a = 0;
  if (input.brake) a = c.speed > 0.2 ? -body.brake : c.speed > -body.maxReverse ? -body.accel * 0.6 : 0;
  else if (c.speed < 0) a = input.throttle ? body.brake : body.coast * 2;
  else if (input.throttle) a = c.speed > top + 0.4 ? -body.brake * 0.55 : body.accel * push * Math.max(0, 1 - (c.speed / top) ** 2);
  else a = -body.coast * (0.4 + v / body.maxSpeed);
  if (guide?.hold && input.throttle && !input.brake && c.speed >= 0) {
    if (guide.maxSpeed < 0.25) a = -Math.min(body.brake, c.speed / Math.max(dt, 0.05));
    else if (c.speed > top) a = -Math.min(body.brake, (c.speed - top) / 0.15);
  }
  const next = c.speed + a * dt;
  c.speed = !input.throttle && !input.brake && c.speed * next <= 0 ? 0 : next;

  const turn = (c.speed / body.wheelbase) * Math.tan(c.steer), heading = c.heading + turn * dt;
  const mid = c.heading + (turn * dt) / 2, d = c.speed * dt;
  const to = { x: c.x + Math.sin(mid) * d, y: c.y + Math.cos(mid) * d, heading };
  const m = course.move(c, to, body);
  if (m.hit > 0 && dt > 0) {
    // Sliding along a kerb costs little; running straight into something stops the craft
    const lost = Math.min(1, m.hit / Math.max(Math.abs(d), 1e-3));
    c.speed *= 1 - lost * lost * 0.12;
  }
  if (guide?.red && input.throttle && v < 2) m.warning = 'Red light';
  let facing = heading;
  if (m.hit > 0 && m.along !== undefined && Math.abs(c.speed) > 0.05) {
    let line = m.along + (c.speed < 0 && Math.cos(m.along - heading) < 0 ? Math.PI : 0);
    // At a sharp corner the way on is not along this kerb: face the road ahead, or the kerb would hold the craft there
    if (guide && input.throttle && c.speed > 0) {
      const on = Math.atan2(guide.x - c.x, guide.y - c.y), off = wrap(on - heading), bend = Math.abs(wrap(on - line));
      if (bend > 0.6 && (!input.steer || input.steer * off > 0)) line = on;
    }
    facing += wrap(line - heading) * Math.min(1, dt * 3.5);
  }
  c.x = m.x; c.y = m.y; c.heading = wrap(facing); c.side = c.speed * turn;
  return m;
}
