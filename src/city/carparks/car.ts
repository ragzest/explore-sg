import * as THREE from 'three';

/** Parts of a car, told apart by the shader through `aPart`. */
const BODY = 0, GLASS = 1, DARK = 2, LAMP = 3, TAIL = 4;

/** Lofts a body through cross sections given as [z, half width, bottom, top], front first. The car faces -z. */
function loft(out: number[][], sections: number[][], part: number, roof = part) {
  const ring = ([z, w, lo, hi]: number[]) => [[-w, lo, z], [w, lo, z], [w, hi, z], [-w, hi, z]];
  const quad = (a: number[], b: number[], c: number[], d: number[], p: number) => { for (const v of [a, b, c, a, c, d]) out.push([...v, p]); };
  for (let i = 0; i + 1 < sections.length; i++) {
    const a = ring(sections[i]), b = ring(sections[i + 1]);
    quad(a[1], a[2], b[2], b[1], part); quad(a[2], a[3], b[3], b[2], roof); quad(a[3], a[0], b[0], b[3], part);
  }
  const f = ring(sections[0]), r = ring(sections[sections.length - 1]);
  quad(f[0], f[3], f[2], f[1], part); quad(r[1], r[2], r[3], r[0], part);
}

function shape(tris: number[][]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flatMap((v) => v.slice(0, 3)), 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(tris.map((v) => v[3]), 1));
  g.computeVertexNormals();
  return g;
}

/** A small family car, 4.4 m long: about 150 triangles near, 35 far. Nobody's model in particular. */
export function car(near: boolean) {
  const t: number[][] = [];
  if (!near) {
    loft(t, [[-2.12, .84, .25, .8], [2.14, .84, .25, .92]], BODY);
    loft(t, [[-1.0, .74, .85, .88], [-.4, .68, .85, 1.42], [1.15, .67, .85, 1.45], [1.75, .74, .85, .9]], GLASS, BODY);
    return shape(t);
  }
  // Bonnet, doors and boot, then the cabin: glass all round, a painted roof and pillars
  loft(t, [[-2.12, .66, .34, .6], [-2.0, .82, .22, .72], [-1.05, .87, .2, .9], [-.9, .88, .2, .93], [1.7, .88, .2, .97], [2.08, .82, .24, .93], [2.16, .74, .36, .8]], BODY);
  loft(t, [[-1.08, .78, .88, .9], [-.42, .68, .88, 1.41], [1.12, .67, .88, 1.43], [1.78, .74, .88, .98]], GLASS);
  loft(t, [[-.44, .66, 1.39, 1.43], [.3, .67, 1.39, 1.48], [1.16, .65, 1.39, 1.45]], BODY);
  for (const s of [-1, 1]) {
    for (const [z0, z1, w] of [[-.46, -.36, .72], [.28, .4, .73], [1.0, 1.12, .715]]) {
      const lo = [s * .8, .9], hi = [s * (w - .035), 1.42], q = [[lo[0], lo[1], z0], [lo[0], lo[1], z1], [hi[0], hi[1], z1], [hi[0], hi[1], z0]];
      for (const k of s > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) t.push([...q[k], BODY]);
    }
  }
  for (const z of [-1.36, 1.36]) for (const s of [-1, 1]) {      // wheels, six-sided
    const x = s * .9, rim: number[][] = [];
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; rim.push([x, .31 + Math.sin(a) * .31, z + Math.cos(a) * .31]); }
    for (let k = 1; k < 5; k++) { const f = [rim[0], rim[k], rim[k + 1]]; for (const v of s > 0 ? f.reverse() : f) t.push([...v, DARK]); }
  }
  for (const s of [-1, 1]) {
    const x = s * .62, box = (z: number, p: number, lo: number, hi: number) => { const a = [[x - .2, lo, z], [x + .2, lo, z], [x + .2, hi, z], [x - .2, hi, z]]; const o = z < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]; for (const k of o) t.push([...a[k], p]); };
    box(-2.13, LAMP, .5, .64); box(2.18, TAIL, .62, .8);
  }
  return shape(t);
}
