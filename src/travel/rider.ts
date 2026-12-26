import * as THREE from 'three';
import { BONES, loadRider, PART } from '../city/people/rider';
import { backpack, helmet, straps } from './gear';
import { fuse } from './parts';
import { Pose, turn } from './pose';

/** A clothed body with one skin over all joints, standing on y = 0 and facing -z. */
export interface Body { rest: Record<string, THREE.Vector3Like>; /** The same skin without head and trunk. */ limbs: THREE.BufferGeometry; mesh(bones: Record<string, THREE.Bone>): { skin: THREE.SkinnedMesh; straps: THREE.SkinnedMesh } }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), SIDES = ['.L', '.R'] as const;
type Side = (typeof SIDES)[number];
const sign = (s: Side) => (s === '.L' ? -1 : 1);

/** Someone who rides: a posed body with helmet and backpack. Points are in the space of the vehicle, in metres. */
export class Rider {
  readonly root = new THREE.Group();
  readonly pose: Pose;
  private parts: ReturnType<Body['mesh']>;
  private whole: THREE.BufferGeometry;
  private load = new THREE.Group();
  private look = 0; private roll = 0; private breath = 0;
  /** `gear` is the helmet and backpack of someone on two wheels. */
  constructor(private body: Body, gear = true) {
    const p = (this.pose = new Pose(body.rest));
    this.root.add(p.hips);
    this.parts = body.mesh(p.bones);
    this.root.add(this.parts.skin, this.parts.straps);
    this.whole = this.parts.skin.geometry;
    if (!gear) { this.parts.straps.removeFromParent(); return; }
    const cap = helmet(); cap.position.set(0, 0.1, -0.012); cap.rotation.x = 0.1; fuse(cap); p.bones.head.add(cap);
    const load = this.load, bag = backpack(); bag.position.set(0, 0.09, 0.125); bag.rotation.x = -0.06; load.add(bag); p.bones.chest.add(load);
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
  hold(side: Side, grip: THREE.Vector3, ahead = V(-sign(side) * 0.12, -0.35, -1), elbow = V(sign(side) * 0.55, -1, 0.3)) {
    const r = this.body.rest, k = sign(side), finger = new THREE.Vector3().copy(r['hand' + side] as THREE.Vector3).sub(r['lowerArm' + side] as THREE.Vector3).normalize(), palm = V(-k * -finger.y, -k * finger.x, 0).normalize();
    if (palm.y > 0) palm.negate();
    const q = turn(finger, palm, ahead.clone().normalize(), V(0, -1, 0.35));
    const wrist = finger.clone().multiplyScalar(0.082).addScaledVector(palm, 0.026).applyQuaternion(q).negate().add(grip);
    this.pose.reach('Arm', side, wrist, elbow); this.pose.turnTo('hand' + side, q);
  }
  /** Puts the ball of a foot on a point. `heel` lifts the heel, `out` turns the toes outwards. */
  step(side: Side, ball: THREE.Vector3, heel = 0, out = 0.12, knee = V(sign(side) * 0.12, 0.1, -1), toe = 0) {
    const r = this.body.rest, f = r['foot' + side], t = r['toe' + side], q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-heel, -sign(side) * out, 0, 'YXZ'));
    const ankle = V(f.x - t.x, f.y, f.z - t.z - 0.045).applyQuaternion(q).add(ball);
    this.pose.reach('Leg', side, ankle, knee); this.pose.turnTo('foot' + side, q);
    if (this.pose.bones['toe' + side]) this.pose.turnTo('toe' + side, new THREE.Quaternion().setFromEuler(new THREE.Euler(-heel * (1 - toe), -sign(side) * out, 0, 'YXZ')));
  }
  /** Seen through the rider's own eyes only arms, hands and legs are drawn: the camera sits where the head would be. */
  eyes(own: boolean) {
    this.pose.bones.head.visible = this.load.visible = this.parts.straps.visible = !own;
    this.parts.skin.geometry = own ? this.body.limbs : this.whole;
  }
}

let body: Promise<Body> | undefined;
/** Puts a rider on a vehicle as soon as the body has loaded. */
export function ride(root: THREE.Object3D, gear = true) {
  const seat: { now?: Rider } = {};
  (body ??= loadBody()).then((b) => { seat.now = new Rider(b, gear); root.add(seat.now.root); }).catch(() => (body = undefined));
  return seat;
}
async function loadBody(): Promise<Body> {
  const { geometry, map, joints } = await loadRider(`${import.meta.env.BASE_URL}${__CITY__}/people/rider.bin`);
  // A brighter olive for the jacket, so that it stands out from the road
  const part = geometry.attributes.part, tint = new Float32Array(part.count * 3).fill(1);
  for (let i = 0; i < part.count; i++) if (part.getX(i) === PART.TOP) tint.set([2.1, 1.95, 1.35], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  const index = geometry.index!.array, bone = geometry.attributes.skinIndex, weight = geometry.attributes.skinWeight, limb = BONES.map((b) => /Arm|hand|Leg|foot|toe/.test(b)), keep: number[] = [];
  const held = (i: number) => { let w = 0; for (let k = 0; k < 4; k++) if (limb[bone.getComponent(i, k)]) w += weight.getComponent(i, k); return w > 0.8; };
  for (let i = 0; i < index.length; i += 3) if (held(index[i]) && held(index[i + 1]) && held(index[i + 2])) keep.push(index[i], index[i + 1], index[i + 2]);
  const limbs = new THREE.BufferGeometry();
  Object.assign(limbs.attributes, geometry.attributes); limbs.setIndex(keep);
  // Over the shoulder, down the chest and back under the arm to the foot of the pack
  const over = [1, -1].map((s) => ([[0.07, 1.4, 0.1], [0.085, 1.45, 0.03], [0.09, 1.44, -0.05], [0.098, 1.37, -0.12], [0.11, 1.26, -0.15], [0.15, 1.17, -0.1], [0.17, 1.13, -0.02], [0.13, 1.11, 0.08]] as [number, number, number][]).map(([x, y, z]) => [s * x, y, z] as [number, number, number]));
  const web = straps(geometry, over, new THREE.Vector3(0, 1.27, -0.03));
  const cloth = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.85, bumpMap: map, bumpScale: 1.2 }), webbing = new THREE.MeshStandardMaterial({ color: '#1f2b41', roughness: 0.9, side: THREE.DoubleSide });
  return {
    limbs,
    rest: Object.fromEntries(BONES.map((b, i) => [b, joints[i]])),
    mesh(bones) {
      const bend = (g: THREE.BufferGeometry, m: THREE.Material) => {
        const o = new THREE.SkinnedMesh(g, m);
        o.bind(new THREE.Skeleton(BONES.map((b) => bones[b]), joints.map((j) => new THREE.Matrix4().makeTranslation(-j.x, -j.y, -j.z))), new THREE.Matrix4());
        o.frustumCulled = false;
        return o;
      };
      return { skin: bend(geometry, cloth), straps: bend(web, webbing) };
    },
  };
}
