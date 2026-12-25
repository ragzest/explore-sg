import * as THREE from 'three';

/** Joints of a body, as the people data names them. Left and right carry `.L` and `.R`. */
const PARENT: Record<string, string> = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck' };
for (const s of ['.L', '.R']) Object.assign(PARENT, { ['shoulder' + s]: 'chest', ['upperArm' + s]: 'shoulder' + s, ['lowerArm' + s]: 'upperArm' + s, ['hand' + s]: 'lowerArm' + s, ['upperLeg' + s]: 'hips', ['lowerLeg' + s]: 'upperLeg' + s, ['foot' + s]: 'lowerLeg' + s, ['toe' + s]: 'foot' + s });

type Side = '.L' | '.R';
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();

/** Rotation that takes direction `from` with `fromUp` beside it to direction `to` with `toUp` beside it. */
export function turn(from: THREE.Vector3, fromUp: THREE.Vector3, to: THREE.Vector3, toUp: THREE.Vector3, out = new THREE.Quaternion()) {
  const basis = (m: THREE.Matrix4, f: THREE.Vector3, up: THREE.Vector3) => { y.copy(f).normalize(); x.crossVectors(y, up).normalize(); z.crossVectors(x, y); return m.makeBasis(x, y, z); };
  basis(m1, to, toUp); basis(m2, from, fromUp);
  return out.setFromRotationMatrix(m1.multiply(m2.transpose()));
}

/**
 * Bends a body so that hands and feet are where a bicycle or scooter needs them.
 * Every joint rests without rotation, so all directions here are those of the model: x to the right, y up, facing -z.
 */
export class Pose {
  readonly bones: Record<string, THREE.Bone> = {};
  private world: Record<string, THREE.Quaternion> = {};
  private rest: Record<string, THREE.Vector3> = {};
  /** `rest` is the position of every joint of the standing body, in metres. */
  constructor(rest: Record<string, THREE.Vector3Like>) {
    for (const [name, p] of Object.entries(rest)) {
      const o = (this.bones[name] = new THREE.Bone());
      o.name = name; this.world[name] = o.quaternion.clone(); this.rest[name] = new THREE.Vector3(p.x, p.y, p.z);
    }
    for (const name in this.bones) {
      const p = PARENT[name];
      this.bones[name].position.copy(this.rest[name]);
      if (p) { this.bones[name].position.sub(this.rest[p]); this.bones[p].add(this.bones[name]); }
    }
  }
  get hips() { return this.bones.hips; }
  /** Turns a joint of the trunk: `pitch` bends forward, `yaw` looks to the right, `roll` leans to the right. */
  bend(name: string, pitch: number, yaw = 0, roll = 0) { this.set(name, q.setFromEuler(e.set(-pitch, -yaw, -roll, 'YXZ'))); }
  /** Position of a joint now, in the space of the model. */
  at(name: string, out = new THREE.Vector3()): THREE.Vector3 {
    const p = PARENT[name];
    if (!p) return out.copy(this.bones[name].position);
    const from = this.at(p, new THREE.Vector3());
    return out.copy(this.bones[name].position).applyQuaternion(this.world[p]).add(from);
  }
  /** Places the foot or hand joint at `target`; the knee or elbow points towards `pole`. */
  reach(kind: 'Arm' | 'Leg', side: Side, target: THREE.Vector3, pole: THREE.Vector3) {
    const top = `upper${kind}${side}`, mid = `lower${kind}${side}`, end = (kind === 'Arm' ? 'hand' : 'foot') + side;
    const l1 = this.rest[top].distanceTo(this.rest[mid]), l2 = this.rest[mid].distanceTo(this.rest[end]);
    const from = this.at(top, a), to = b.copy(target).sub(from), far = Math.min(to.length(), (l1 + l2) * 0.9985);
    to.normalize();
    const along = (l1 * l1 + far * far - l2 * l2) / (2 * far), off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const side3 = c.copy(pole).addScaledVector(to, -pole.dot(to)).normalize();
    const joint = d.copy(to).multiplyScalar(along).addScaledVector(side3, off), hand = to.clone().multiplyScalar(far).sub(joint);
    // At rest elbows point back and knees forward
    const rest = new THREE.Vector3(0, 0, kind === 'Arm' ? 1 : -1), up = side3.clone();
    this.turnTo(top, turn(new THREE.Vector3().subVectors(this.rest[mid], this.rest[top]), rest, joint, up));
    this.turnTo(mid, turn(new THREE.Vector3().subVectors(this.rest[end], this.rest[mid]), rest, hand, up));
  }
  /** Gives a joint a rotation in the space of the model, whatever its parents do. */
  turnTo(name: string, world: THREE.Quaternion) {
    const p = PARENT[name];
    this.world[name].copy(world);
    this.bones[name].quaternion.copy(world);
    if (p) this.bones[name].quaternion.premultiply(q.copy(this.world[p]).invert());
    this.follow(name);
  }
  private set(name: string, local: THREE.Quaternion) {
    this.bones[name].quaternion.copy(local);
    const p = PARENT[name];
    this.world[name].copy(local); if (p) this.world[name].premultiply(this.world[p]);
    this.follow(name);
  }
  private follow(name: string) {
    for (const kid of this.bones[name].children) if (this.world[kid.name]) { this.world[kid.name].multiplyQuaternions(this.world[name], kid.quaternion); this.follow(kid.name); }
  }
}
