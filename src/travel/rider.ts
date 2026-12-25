import * as THREE from 'three';
import { backpack, helmet, strap } from './gear';
import { fuse } from './parts';
import { Pose, turn } from './pose';

/** A clothed body with one skin over all joints, standing on y = 0 and facing -z. */
export interface Body { rest: Record<string, THREE.Vector3Like>; mesh?(bones: Record<string, THREE.Bone>): THREE.Object3D }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), SIDES = ['.L', '.R'] as const;
type Side = (typeof SIDES)[number];
const sign = (s: Side) => (s === '.L' ? -1 : 1);

/** Someone who rides: a posed body with helmet and backpack. Points are in the space of the vehicle, in metres. */
export class Rider {
  readonly root = new THREE.Group();
  readonly pose: Pose;
  private load = new THREE.Group();
  private look = 0; private roll = 0; private breath = 0;
  constructor(private body: Body, pack = true) {
    const p = (this.pose = new Pose(body.rest));
    this.root.add(p.hips);
    if (body.mesh) this.root.add(body.mesh(p.bones));
    const cap = helmet(); cap.position.set(0, 0.115, -0.022); cap.rotation.x = 0.1; fuse(cap); p.bones.head.add(cap);
    if (!pack) return;
    const load = this.load, bag = backpack(); bag.position.set(0, 0.09, 0.125); bag.rotation.x = -0.06; load.add(bag); p.bones.chest.add(load);
    for (const s of [1, -1]) {
      // Over the shoulder, down the front of the chest and back under the arm
      const line = strap([[s * 0.075, 0.26, 0.13], [s * 0.095, 0.275, 0.05], [s * 0.105, 0.245, -0.05], [s * 0.115, 0.13, -0.115], [s * 0.14, 0.0, -0.1], [s * 0.172, -0.05, 0.0], [s * 0.15, -0.07, 0.12]], 0.052, (q) => V(q.x * 0.35, q.y - 0.05, q.z - 0.02));
      load.add(line);
    }
    fuse(load);
  }
  /** Leans the trunk and turns the head into the bend. `pitch` is shared between hips, spine and chest. */
  trunk(hips: THREE.Vector3, pitch: [number, number, number], m: { steer: number; speed: number; time: number }, dt: number, lift = 0) {
    const p = this.pose, soft = Math.min(1, dt * 3.5), into = Math.min(1, Math.abs(m.speed) / 3);
    this.look += (m.steer * 1.1 - this.look) * soft; this.roll += (m.steer * 0.35 * into - this.roll) * soft;
    this.breath = Math.sin(m.time * 1.7) * 0.008;
    p.hips.position.copy(hips);
    p.bend('hips', pitch[0], this.look * 0.08, -this.roll * 0.3 + lift);
    p.bend('spine', pitch[1] + this.breath, this.look * 0.12, this.roll * 0.4 - lift * 0.7);
    p.bend('chest', pitch[2] - this.breath, this.look * 0.15, this.roll * 0.4 - lift * 0.4);
    // The eyes stay on the road, whatever the back does; a small wander keeps the head alive
    const bent = pitch[0] + pitch[1] + pitch[2], idle = Math.sin(m.time * 0.43) * Math.sin(m.time * 0.29) * 0.09;
    p.bend('neck', -bent * 0.4, this.look * 0.3 + idle, 0);
    p.bend('head', -bent * 0.48 + 0.05, this.look * 0.45 + idle, -this.roll * 0.5);
  }
  /** Closes a hand round a grip. `ahead` is the way the knuckles point. */
  hold(side: Side, grip: THREE.Vector3, ahead = V(-sign(side) * 0.12, -0.35, -1), elbow = V(sign(side) * 0.75, -1, 0.25)) {
    const r = this.body.rest, k = sign(side), finger = new THREE.Vector3().copy(r['hand' + side] as THREE.Vector3).sub(r['lowerArm' + side] as THREE.Vector3).normalize(), palm = V(-k * -finger.y, -k * finger.x, 0).normalize();
    if (palm.y > 0) palm.negate();
    const q = turn(finger, palm, ahead.clone().normalize(), V(0, -1, 0.35));
    const wrist = finger.clone().multiplyScalar(0.082).addScaledVector(palm, 0.026).applyQuaternion(q).negate().add(grip);
    this.pose.reach('Arm', side, wrist, elbow); this.pose.turnTo('hand' + side, q);
  }
  /** Puts the ball of a foot on a point. `heel` lifts the heel, `out` turns the toes outwards. */
  step(side: Side, ball: THREE.Vector3, heel = 0, out = 0.12, knee = V(sign(side) * 0.12, 0.1, -1), toe = 0) {
    const r = this.body.rest, f = r['foot' + side], t = r['toe' + side], q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-heel, -sign(side) * out, 0, 'YXZ'));
    const ankle = V(f.x - t.x, f.y, f.z - t.z).applyQuaternion(q).add(ball);
    this.pose.reach('Leg', side, ankle, knee); this.pose.turnTo('foot' + side, q);
    if (this.pose.bones['toe' + side]) this.pose.turnTo('toe' + side, new THREE.Quaternion().setFromEuler(new THREE.Euler(-heel * (1 - toe), -sign(side) * out, 0, 'YXZ')));
  }
  /** Seen through the rider's own eyes the head and pack are left out, but arms, hands and legs stay. */
  eyes(own: boolean) { this.pose.bones.head.scale.setScalar(own ? 1e-3 : 1); this.load.visible = !own; }
}

let body: Promise<Body> | undefined;
/** Puts a rider on a vehicle as soon as the body has loaded. */
export function ride(root: THREE.Object3D) {
  const seat: { now?: Rider } = {};
  (body ??= loadBody()).then((b) => { seat.now = new Rider(b); root.add(seat.now.root); }).catch(() => (body = undefined));
  return seat;
}
const loadBody = async (): Promise<Body> => (window as unknown as { standin: Body }).standin;
