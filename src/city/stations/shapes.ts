import * as THREE from 'three';
import { U, lifted, patch } from '../../engine/materials';

/** Heights are measured from the sea and stretch with the land. `aGlow` is how much of its own colour a face gives off at night. */
export const solid = patch(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), 'station', {
  vertPars: 'attribute float aGlow; varying float vGlow; varying vec3 vAt;', vert: 'vAt = transformed; transformed.y *= uLift; vGlow = aGlow;',
  fragPars: 'varying float vGlow; varying vec3 vAt; uniform float uNight;',
  // Weather: soft patches and streaks that run down
  frag: 'diffuseColor.rgb *= 1. + ((vnoise(vec2((vAt.x + vAt.z) * 1.7, vAt.y * .16)) - .5) * .13 + (vnoise(vAt.xz * .4 + vAt.y * .3) - .5) * .09) * (1. - smoothstep(60., 300., distance(cameraPosition.xz, vAt.xz)));', fragEnd: 'outgoingLight += diffuseColor.rgb * vGlow * uNight;',
});
export const glass = lifted(new THREE.MeshLambertMaterial({ color: '#a9c4c6', transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide, flatShading: true }));
/** The same shader as the shadows of flyovers: each new kind costs time to compile. Exits use all four materials of this file as well. */
export const depth = lifted(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }));
export const lettering = (map: THREE.Texture) => patch(new THREE.MeshBasicMaterial({ map }), 'station-sign', {
  vert: 'transformed.y *= uLift;', fragPars: 'uniform float uNight;', frag: 'diffuseColor.rgb *= mix(.92, .85, uNight);',
});
/** The ground without the stretch of the map style. Nothing can be built in the first instant, while the land still rises. */
export const flatGround = (ground: (x: number, y: number) => number) => (x: number, y: number) => ground(x, y) / Math.max(U.uLift.value, 1e-6);

type P3 = readonly [x: number, h: number, y: number];
/** Collects faces for one mesh. Points are x east, height, y north. */
export class Faces {
  private p: number[] = []; private c: number[] = []; private g: number[] = []; private uv: number[] = []; private ix: number[] = []; private n = 0;
  private colour = new THREE.Color(); private glow = 0;
  paint(colour: string, glow = 0) { this.colour.set(colour); this.glow = glow; return this; }
  private put(q: P3, u = 0, v = 0) { this.p.push(q[0], q[1], -q[2]); this.c.push(this.colour.r, this.colour.g, this.colour.b); this.g.push(this.glow); this.uv.push(u, v); return this.n++; }
  quad(a: P3, b: P3, c: P3, d: P3, uv?: [number, number, number, number]) {
    const [u0, v0, u1, v1] = uv ?? [0, 0, 0, 0], i = this.put(a, u0, v0); this.put(b, u1, v0); this.put(c, u1, v1); this.put(d, u0, v1);
    this.ix.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** A sheet of rows of points, each joined to the next. */
  sheet(rows: P3[][]) {
    const ids = rows.map((r) => r.map((q) => this.put(q)));
    for (let r = 0; r + 1 < ids.length; r++) for (let i = 0; i + 1 < ids[r].length; i++) this.ix.push(ids[r][i], ids[r][i + 1], ids[r + 1][i], ids[r + 1][i], ids[r][i + 1], ids[r + 1][i + 1]);
  }
  /** An upright box on a rectangle given by its middle, half sizes and direction. */
  box(x: number, y: number, dx: number, dy: number, half: number, wide: number, h0: number, h1: number, top = true) {
    const at = (s: number, o: number, h: number): P3 => [x + dx * s * half - dy * o * wide, h, y + dy * s * half + dx * o * wide], C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const [a, b] = [C[i], C[(i + 1) % 4]]; this.quad(at(a[0], a[1], h0), at(b[0], b[1], h0), at(b[0], b[1], h1), at(a[0], a[1], h1)); }
    if (top) for (const h of [h0, h1]) this.quad(at(-1, -1, h), at(1, -1, h), at(1, 1, h), at(-1, 1, h));
  }
  /** A flat roof on any outline. */
  lid(ring: [number, number][], h: number) {
    const ids = ring.map(([x, y]) => this.put([x, h, y]));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring.map(([x, y]) => new THREE.Vector2(x, y)), [])) this.ix.push(ids[a], ids[b], ids[c]);
  }
  mesh(material: THREE.Material) {
    if (!this.n) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n * 3).fill(127), 3, true));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.g, 1)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.ix); g.computeBoundingSphere();
    g.boundingSphere!.radius += 500;
    const m = new THREE.Mesh(g, material);
    m.userData.own = true;
    return m;
  }
}
