import * as THREE from 'three';
import { GLASS, type Fittings } from './fittings';
import { patch } from './materials';

/** Balconies, sunshades and canopies are drawn this close to the camera, in metres. */
const REACH = 260;
const PLACE = /* glsl */ `
  attribute vec4 aAt, aSize, aCol; uniform float uShow[14];
  /** From the unit box to the wall: x along it, z outwards. */
  vec3 onWall(vec3 p){ float s = sin(aSize.w), c = cos(aSize.w); return vec3(p.z * s - p.x * c, p.y, -p.x * s - p.z * c); }`;
const VERT = 'transformed = onWall(position * aSize.xyz) + vec3(aAt.x, aAt.y + aAt.w, aAt.z); transformed.y *= uLift;';
const HIDE = `int cat = int(mod(aCol.w, ${GLASS}.) + .5); if (uShow[cat] < .5) gl_Position = vec4(0., 0., 2., 1.);`;
/** From the map the camera can be inside a building. Its walls do not show from there, so what hangs on them goes too. */
const BEHIND = `vec2 off_ = cameraPosition.xz - (modelMatrix * vec4(aAt.x, 0., aAt.z, 1.)).xz;
  if (cameraPosition.y > (aAt.w + 8.) * uLift && dot(off_, off_) < 14400. && dot(off_, onWall(vec3(0., 0., 1.)).xz) < -.3) gl_Position = vec4(0., 0., 2., 1.);`;

const make = (glass: boolean) => {
  const m = patch(new THREE.MeshLambertMaterial(glass ? { transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true } : {}), `fittings${glass}`, {
    vertPars: `${PLACE} uniform vec3 uCat[14]; uniform float uGlass, uData; varying vec3 vTone;`, vert: VERT,
    vertEnd: `${HIDE} ${BEHIND} vTone = mix(mix(uCat[cat], aCol.rgb / 255., mix(.62, 1., uGlass)), vec3(.8, .82, .83), uData);`,
    fragPars: 'varying vec3 vTone; uniform float uNight;', frag: `diffuseColor.rgb = vTone * mix(vec3(1.), vec3(.50, .56, .74), uNight);`,
  }), inner = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { inner.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = onWall(normal);'); };
  return m;
};
const solid = make(false), rail = make(true), depth = patch(new THREE.MeshDepthMaterial(), 'fittingsDepth', { vertPars: PLACE, vert: VERT, vertEnd: HIDE });
/** One metre each way, standing on y = 0 with its back to the wall. The hidden back is left out. */
const unit = (() => {
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0.5), n = g.getAttribute('normal'), keep: number[] = [], ix = g.index!.array;
  for (let i = 0; i < ix.length; i += 3) if (n.getZ(ix[i]) > -0.5) keep.push(ix[i], ix[i + 1], ix[i + 2]);
  g.setIndex(keep);
  return g;
})();

/** A glass rail is a single sheet. */
const sheet = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 1);

export function fittingMeshes(f: Fittings) {
  const root = new THREE.Group();
  for (let c = 0; c < f.start.length - 1; c++) {
    for (const glass of [false, true]) {
      const pick: number[] = [], box = new THREE.Box3(), p = new THREE.Vector3();
      for (let i = f.start[c]; i < f.start[c + 1]; i++) if (f.tone[i * 4 + 3] >= GLASS === glass) { pick.push(i); box.expandByPoint(p.set(f.at[i * 4], f.at[i * 4 + 1] + f.at[i * 4 + 3], f.at[i * 4 + 2])); }
      if (!pick.length) continue;
      const g = new THREE.InstancedBufferGeometry(), take = <T extends Float32Array | Uint8Array>(a: T, out: T) => { pick.forEach((i, k) => out.set(a.subarray(i * 4, i * 4 + 4), k * 4)); return new THREE.InstancedBufferAttribute(out, 4); };
      for (const k of ['position', 'normal']) g.setAttribute(k, (glass ? sheet : unit).getAttribute(k));
      g.setIndex((glass ? sheet : unit).index);
      g.setAttribute('aAt', take(f.at, new Float32Array(pick.length * 4))); g.setAttribute('aSize', take(f.size, new Float32Array(pick.length * 4))); g.setAttribute('aCol', take(f.tone, new Uint8Array(pick.length * 4)));
      g.instanceCount = pick.length;
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      g.boundingSphere.radius = g.boundingSphere.radius * 1.5 + 60; // walls stretch with the land
      const m = new THREE.Mesh(g, glass ? rail : solid);
      m.castShadow = !glass; m.receiveShadow = true; m.customDepthMaterial = depth; m.renderOrder = glass ? 4 : 0; m.visible = false;
      m.userData.box = box;
      root.add(m);
    }
  }
  root.userData.fittings = true;
  return root;
}

const eye = new THREE.Vector3();
/** Shows only what is near enough to see. */
export function showFittings(root: THREE.Object3D, camera: THREE.Camera, reach = 1) {
  for (const m of root.children) m.visible = (m.userData.box as THREE.Box3).distanceToPoint(eye.copy(camera.position).sub(root.position)) < REACH * reach;
}
