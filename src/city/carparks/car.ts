import * as THREE from 'three';

/** Parts of a car, told apart by the shader through `aPart`. */
const BODY = 0, GLASS = 1;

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

/** A small family car, 4.4 m long, for cars some way off: about 35 triangles. Nobody's model in particular. */
export function car() {
  const t: number[][] = [];
  loft(t, [[-2.12, .84, .25, .8], [2.14, .84, .25, .92]], BODY);
  loft(t, [[-1.0, .74, .85, .88], [-.4, .68, .85, 1.42], [1.15, .67, .85, 1.45], [1.75, .74, .85, .9]], GLASS, BODY);
  return shape(t);
}

/** The same car from more than 150 m: 20 triangles. */
export function farCar() {
  const t: number[][] = [];
  loft(t, [[-2.12, .84, .25, .86], [2.14, .84, .25, .9]], BODY);
  loft(t, [[-.75, .70, .85, 1.42], [1.45, .70, .85, 1.42]], GLASS, BODY);
  return shape(t);
}
