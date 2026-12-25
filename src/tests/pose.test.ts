import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Pose } from '../travel/pose';

const rest: Record<string, THREE.Vector3Like> = { hips: { x: 0, y: 0.95, z: 0 }, spine: { x: 0, y: 1.05, z: 0 }, chest: { x: 0, y: 1.22, z: 0 }, neck: { x: 0, y: 1.48, z: 0.02 }, head: { x: 0, y: 1.57, z: 0 } };
for (const [s, k] of [['.L', -1], ['.R', 1]] as const) Object.assign(rest, {
  ['shoulder' + s]: { x: k * 0.04, y: 1.42, z: 0 }, ['upperArm' + s]: { x: k * 0.17, y: 1.41, z: 0.02 }, ['lowerArm' + s]: { x: k * 0.36, y: 1.22, z: 0.03 }, ['hand' + s]: { x: k * 0.53, y: 1.05, z: -0.02 },
  ['upperLeg' + s]: { x: k * 0.09, y: 0.91, z: 0 }, ['lowerLeg' + s]: { x: k * 0.1, y: 0.5, z: 0 }, ['foot' + s]: { x: k * 0.11, y: 0.08, z: 0.03 }, ['toe' + s]: { x: k * 0.12, y: 0.02, z: -0.1 },
});
/** Where three.js itself puts a joint, to check the pose keeps the same books. */
const real = (p: Pose, name: string) => { p.hips.updateWorldMatrix(false, true); return new THREE.Vector3().setFromMatrixPosition(p.bones[name].matrixWorld); };

describe('body pose', () => {
  it('puts hands and feet where they are asked to be, with the trunk bent', () => {
    const p = new Pose(rest);
    p.hips.position.set(0.02, 0.95, 0.2); p.bend('hips', 0.3, 0.1); p.bend('spine', 0.2, 0, 0.1); p.bend('chest', 0.15);
    for (const [s, k] of [['.L', -1], ['.R', 1]] as const) {
      const hand = new THREE.Vector3(k * 0.24, 1.03, -0.3), foot = new THREE.Vector3(k * 0.12, 0.35, 0.1);
      p.reach('Arm', s, hand, new THREE.Vector3(k * 0.4, -1, 0.3)); p.reach('Leg', s, foot, new THREE.Vector3(0, 0.2, -1));
      expect(real(p, 'hand' + s).distanceTo(hand)).toBeLessThan(1e-4);
      expect(real(p, 'foot' + s).distanceTo(foot)).toBeLessThan(1e-4);
      expect(p.at('foot' + s).distanceTo(real(p, 'foot' + s))).toBeLessThan(1e-4);
      // The knee is in front of the line from hip to foot, the elbow below the line from shoulder to hand
      expect(real(p, 'lowerLeg' + s).z).toBeLessThan((real(p, 'upperLeg' + s).z + foot.z) / 2);
      expect(real(p, 'lowerArm' + s).y).toBeLessThan((real(p, 'upperArm' + s).y + hand.y) / 2);
    }
  });
  it('stretches towards a point out of reach and never past the length of the limb', () => {
    const p = new Pose(rest);
    p.reach('Leg', '.R', new THREE.Vector3(0.1, -2, 0), new THREE.Vector3(0, 0, -1));
    expect(real(p, 'foot.R').y).toBeGreaterThan(0.05);
    expect(real(p, 'foot.R').y).toBeLessThan(0.12);
  });
});
