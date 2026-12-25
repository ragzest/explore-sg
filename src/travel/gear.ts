import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { gloss, glow, grain, mesh, paint, tube } from './parts';

type P3 = [number, number, number];
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Vented helmet. Origin is the middle of the head, facing -z. `r` is half the width of the head with hair. */
export function helmet(r = 0.088, shell = '#f3f3ee') {
  const g = new THREE.Group(), dark = paint('#17191b', { shininess: 40 }), web = paint('#1c1e20');
  const geo = new THREE.SphereGeometry(1, 96, 60, 0, Math.PI * 2, 0, Math.PI * 0.56), pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const white = new THREE.Color(shell), black = new THREE.Color('#121415'), c = new THREE.Color(), W = r + 0.024;
  // Vents: long teardrops in five rows that run from front to back, sunk into the shell
  const rows = [0, 0.36, -0.36, 0.72, -0.72];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), along = Math.atan2(z, Math.max(y, 0.02));
    let vent = 0;
    rows.forEach((at, k) => {
      const flare = 1 + 0.16 * Math.cos(along), off = Math.abs(x - at * flare);
      for (const [from, to] of Math.abs(k) < 3 ? [[-1.25, -0.5], [-0.32, 0.42], [0.62, 1.3]] : [[-1.0, -0.2], [0.05, 0.95]]) {
        const t = (along - from) / (to - from);
        if (t > 0 && t < 1) vent = Math.max(vent, 1 - smooth(0.62, 1, off / (0.115 * Math.sin(Math.PI * t ** 0.8) ** 0.6 + 1e-3)));
      }
    });
    const ridge = 1 + 0.018 * Math.cos(x * 17.4) * smooth(0.1, 0.5, y), s = (ridge - vent * 0.13) * (1 - 0.05 * smooth(0.15, -0.2, y));
    // Longer than wide, lower at the back of the neck, cut higher over the brow
    pos.setXYZ(i, x * W * s, (y * 0.98 + 0.1 * z * smooth(0.5, -0.1, y) * -1) * W * 1.03 * s, z * W * 1.24 * s);
    c.copy(white).lerp(black, smooth(0.25, 0.75, vent)); c.toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const skin = gloss('#ffffff', 0.05); skin.vertexColors = true; skin.side = THREE.DoubleSide;
  g.add(new THREE.Mesh(geo, skin));
  // Dark rim that follows the lower edge
  const rim: P3[] = [], last = pos.count - 97;
  for (let i = 0; i < 96; i += 4) rim.push([pos.getX(last + i), pos.getY(last + i), pos.getZ(last + i)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim.map((p) => new THREE.Vector3(...p)), true), 96, 0.0055, 8, true), dark));
  g.add(mesh(new RoundedBoxGeometry(0.05, 0.02, 0.012, 3, 0.005), dark, 0, -0.045, r * 1.12), mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 18).rotateX(Math.PI / 2), paint('#c8261a'), 0, -0.045, r * 1.12 + 0.009));
  // Straps: front and rear meet under the ear and go on to the chin
  for (const s of [1, -1]) {
    const x = s * (r - 0.002);
    g.add(tube([[x * 1.04, -0.01, -0.05], [x * 0.98, -0.06, -0.022], [x * 0.9, -0.085, -0.008]], 0.0035, web), tube([[x * 1.02, -0.02, 0.055], [x * 0.96, -0.06, 0.016], [x * 0.9, -0.085, -0.008]], 0.0035, web), tube([[x * 0.9, -0.085, -0.008], [x * 0.66, -0.122, -0.03], [0, -0.14, -0.04]], 0.0035, web));
  }
  return g;
}

/** Day pack in navy with orange cords. Origin is the middle of the side that rests on the back, the pack is behind it (+z). */
export function backpack(body = '#24324b', cord = '#e0672c') {
  const g = new THREE.Group(), cloth = grain(body, 12, 4), panel = grain('#2c3c58', 12, 3), dark = paint('#14181f'), zip = paint('#0e1116', { shininess: 60 }), rope = paint(cord);
  // A rounded box pushed out of shape: fuller at the bottom, narrower on top, with soft dents
  const soft = (w: number, h: number, d: number, r: number, m: THREE.Material, creases: number) => {
    const geo = new RoundedBoxGeometry(w, h, d, 9, r), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), v = y / h, back = z > -d * 0.3 ? 1 : 0;
      const belly = 1 + 0.12 * Math.cos((v + 0.18) * Math.PI) * back, fold = back * creases * (Math.sin(y * 62 + Math.sin(x * 19) * 1.6) * 0.5 + Math.sin(x * 41 + y * 27) * 0.5);
      p.setXYZ(i, x * (1 - 0.13 * Math.max(0, v) ** 1.5 * 2) * (1 + fold * 6), y + Math.sin(x * 14) * 0.003 * back, z * belly + fold);
    }
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, m);
  };
  const main = soft(0.3, 0.46, 0.17, 0.062, cloth, 0.0028), pocket = soft(0.245, 0.2, 0.062, 0.028, panel, 0.0018);
  main.position.set(0, 0, 0.085); pocket.position.set(0, -0.105, 0.183); pocket.rotation.x = 0.04;
  g.add(main, pocket);
  // Zips: a long arch over the main body, one across the pocket
  g.add(tube([[-0.133, -0.02, 0.158], [-0.128, 0.11, 0.16], [-0.088, 0.186, 0.166], [0, 0.202, 0.17], [0.088, 0.186, 0.166], [0.128, 0.11, 0.16], [0.133, -0.02, 0.158]], 0.0036, zip, 48), tube([[-0.1, -0.022, 0.206], [0, -0.016, 0.212], [0.1, -0.022, 0.206]], 0.0032, zip), tube([[0.1, -0.022, 0.207], [0.106, -0.04, 0.215], [0.104, -0.062, 0.214]], 0.0028, rope));
  // Bungee cord laced between loops
  const lace: P3[] = [[-0.07, 0.15, 0.172], [0.07, 0.1, 0.18], [-0.07, 0.05, 0.184], [0.07, 0.002, 0.186]], lace2 = lace.map(([x, y, z]) => [-x, y, z] as P3);
  for (const row of [lace, lace2]) for (let i = 0; i < 3; i++) g.add(tube([row[i], row[i + 1]], 0.003, rope, 2));
  for (const [x, y, z] of [...lace, ...lace2]) g.add(mesh(new RoundedBoxGeometry(0.014, 0.012, 0.01, 2, 0.003), dark, x, y, z - 0.002));
  g.add(mesh(new RoundedBoxGeometry(0.042, 0.024, 0.005, 2, 0.002), glow('#d8352a'), 0.055, -0.075, 0.217), tube([[-0.035, 0.215, 0.03], [-0.025, 0.25, 0.028], [0.025, 0.25, 0.028], [0.035, 0.215, 0.03]], 0.006, dark));
  for (const s of [1, -1]) {
    const side = soft(0.03, 0.17, 0.1, 0.014, dark, 0.001);
    side.position.set(s * 0.15, -0.125, 0.09); g.add(side);
  }
  return g;
}

/** Shoulder straps through points given in the space of the chest, flat like webbing with padding. */
export function strap(points: P3[], width: number, out: (p: THREE.Vector3) => THREE.Vector3, colour = '#1b2536') {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), at: number[] = [], pos: number[] = [], n = 40;
  for (let i = 0; i <= n; i++) {
    const p = curve.getPoint(i / n), t = curve.getTangent(i / n), up = out(p).normalize(), side = t.clone().cross(up).normalize();
    for (const [u, v] of [[-1, 0], [-0.8, 0.011], [0.8, 0.011], [1, 0]]) pos.push(...p.clone().addScaledVector(side, (u * width) / 2).addScaledVector(up, v).toArray());
    if (i < n) for (let k = 0; k < 3; k++) { const a = i * 4 + k; at.push(a, a + 4, a + 1, a + 1, a + 4, a + 5); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(at); geo.computeVertexNormals();
  return new THREE.Mesh(geo, paint(colour, { side: THREE.DoubleSide }));
}
