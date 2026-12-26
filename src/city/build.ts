import * as THREE from 'three';
import { batched } from '../engine/batch';
import { patch } from '../engine/materials';
import { matters, type Solid } from '../travel/solids';

type V2 = readonly [number, number];
const DEEP = -0.5;
type V3 = readonly [number, number, number];
/** A patch of the texture: left, bottom, right, top, from 0 to 1. The bottom left pixel is white, for plain colours. */
export type Uv = readonly [number, number, number, number];
const PLAIN: Uv = [0.001, 0.001, 0.001, 0.001];

/**
 * Collects many small shapes of a block into one mesh, so a whole petrol station costs one draw call.
 *
 * Coordinates are scene metres, x east, y north, and z up from the ground. Each shape stands on the ground of one point,
 * its anchor. So a canopy stays level on a slope and a pump under it still touches the ground.
 */
export class Builder {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private a: number[] = []; private u: number[] = []; private g: number[] = [];
  private ox = 0; private oy = 0;
  private col = new THREE.Color('#fff');
  private shine = 0;
  /** Corners at height 0 stand on their own ground instead of the anchor's. */
  private feet = false;
  /** Boxes that a rider would run into. See src/travel/solids.ts. */
  private solids: Solid[] = [];
  constructor(private cx: number, private cy: number) {}

  /** Following shapes stand on the ground at this point. */
  at(x: number, y: number) { this.ox = x; this.oy = y; return this; }
  /** Colour of the following shapes, and how much they light up at night. */
  paint(colour: THREE.ColorRepresentation, shine = 0) { this.col.set(colour); this.shine = shine; return this; }
  /**
   * An upright post from the ground below it up to `z1` above the anchor, such as a column under a level roof. The ground
   * hides nothing that is less than half a metre under it, so never sink a shape into it to be safe: use this.
   */
  post(x: number, y: number, heading: number, w: number, d: number, z1: number) { this.feet = true; this.box(x, y, heading, w, d, 0, z1); this.feet = false; }
  /** An upright sheet from under the ground up to `z1` above the anchor, such as the edge of a floor on a slope. It goes deep enough to hide the foot of a wall behind it. */
  skirt(a: V2, b: V2, z1: number, n: V3) { this.feet = true; this.quad([...a, DEEP], [...b, DEEP], [...b, z1], [...a, z1], n); this.feet = false; }
  /** An upright sheet from the ground up to `za` and `zb` above the anchor, such as the side of a ramp. */
  side(a: V2, b: V2, za: number, zb: number, n: V3) { this.feet = true; this.quad([...a, 0], [...b, 0], [...b, zb], [...a, za], n); this.feet = false; }
  get size() { return this.p.length / 9; }

  /** One triangle. With `own`, every corner stands on its own ground. It faces the side that `n` points to, whatever the order of its corners. */
  tri(a: V3, b: V3, c: V3, n: V3, uv?: [V2, V2, V2], own = false) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const flip = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2] < 0;
    for (const k of flip ? [0, 2, 1] : [0, 1, 2]) {
      const v = k === 0 ? a : k === 1 ? b : c, t = uv ? uv[k] : [PLAIN[0], PLAIN[1]];
      this.p.push(v[0] - this.cx, v[2], this.cy - v[1]); this.n.push(n[0] * 127, n[2] * 127, -n[1] * 127, 0);
      this.c.push(this.col.r, this.col.g, this.col.b); this.g.push(this.shine);
      if (own || (this.feet && (v[2] === 0 || v[2] === DEEP))) this.a.push(v[0] - this.cx, this.cy - v[1]); else this.a.push(this.ox - this.cx, this.cy - this.oy);
      this.u.push(t[0], t[1]);
    }
  }
  /** Four corners in order: bottom left, bottom right, top right, top left, as seen from the front. */
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, uv: Uv = PLAIN, own = false) {
    const [l, o, r, t] = uv;
    this.tri(a, b, c, n, [[l, o], [r, o], [r, t]], own); this.tri(a, c, d, n, [[l, o], [r, t], [l, t]], own);
  }
  /** An upright box around a point: `w` along the heading's right hand, `d` along the heading, from z0 to z1. No underside. */
  box(x: number, y: number, heading: number, w: number, d: number, z0: number, z1: number, under = false) {
    if (matters(z0, z1)) this.solids.push({ x, y, heading, w, l: d, z0, z1 });
    const f = [Math.sin(heading), Math.cos(heading)], r = [f[1], -f[0]];
    const q = (i: number, j: number, z: number): V3 => [x + r[0] * i * w / 2 + f[0] * j * d / 2, y + r[1] * i * w / 2 + f[1] * j * d / 2, z];
    for (const [i, j, k, l, n] of [[1, 1, -1, 1, f], [-1, -1, 1, -1, [-f[0], -f[1]]], [1, -1, 1, 1, r], [-1, 1, -1, -1, [-r[0], -r[1]]]] as [number, number, number, number, number[]][])
      this.quad(q(i, j, z0), q(k, l, z0), q(k, l, z1), q(i, j, z1), [n[0], n[1], 0]);
    this.quad(q(-1, -1, z1), q(1, -1, z1), q(1, 1, z1), q(-1, 1, z1), [0, 0, 1]);
    if (under) this.quad(q(-1, -1, z0), q(1, -1, z0), q(1, 1, z0), q(-1, 1, z0), [0, 0, -1]);
  }
  /** Notes a roof high up, over the deck of a bridge, for the camera of whoever rides there. Draws nothing. */
  shelter(x: number, y: number, heading: number, w: number, l: number, z0: number) { this.solids.push({ x, y, heading, w, l, z0, z1: z0 + 0.3, roof: true }); return this; }
  /** An upright round post of `n` sides, solid for riders like a box. */
  column(x: number, y: number, radius: number, z0: number, z1: number, n = 8, top = false) {
    if (matters(z0, z1)) this.solids.push({ x, y, heading: 0, w: radius * 2, l: radius * 2, z0, z1 });
    const q = (k: number, z: number): V3 => [x + Math.sin((k / n) * Math.PI * 2) * radius, y + Math.cos((k / n) * Math.PI * 2) * radius, z];
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * Math.PI * 2;
      this.quad(q(k, z0), q(k + 1, z0), q(k + 1, z1), q(k, z1), [Math.sin(a), Math.cos(a), 0]);
      if (top) this.tri([x, y, z1], q(k, z1), q(k + 1, z1), [0, 0, 1]);
    }
  }
  /** An upright panel with a picture, facing along the heading, its centre `out` metres in front of the point. */
  panel(x: number, y: number, heading: number, out: number, w: number, z0: number, z1: number, uv: Uv) {
    const f = [Math.sin(heading), Math.cos(heading)], r = [f[1], -f[0]], cx = x + f[0] * out, cy = y + f[1] * out;
    // Seen from the front, the heading's right hand is on the left
    const q = (i: number, z: number): V3 => [cx - r[0] * i * w / 2, cy - r[1] * i * w / 2, z];
    this.quad(q(-1, z0), q(1, z0), q(1, z1), q(-1, z1), [f[0], f[1], 0], uv);
  }

  mesh(material: THREE.Material, shadow = true) {
    const g = new THREE.BufferGeometry(), f = (v: number[], k: number) => new THREE.BufferAttribute(new Float32Array(v), k);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 4, true));
    g.setAttribute('color', f(this.c, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('aAt', f(this.a, 2)); g.setAttribute('aGlow', f(this.g, 1));
    g.computeBoundingSphere(); g.boundingSphere!.radius += 800; // the ground is added in the shader
    const m = new THREE.Mesh(g, material);
    m.position.set(this.cx, 0, -this.cy);
    m.userData.own = true; m.userData.solids = this.solids; m.customDepthMaterial = depth; m.castShadow = shadow; m.receiveShadow = true;
    return m;
  }
}

const VERT = 'transformed.y += terra(aAt + modelMatrix[3].xz).x * uLift;';
const depth = patch(new THREE.MeshDepthMaterial(), 'built-depth', { vertPars: 'attribute vec2 aAt;', vert: VERT });
/**
 * The material for Builder meshes. Create it once, at the top of the module. Up close, surfaces are a little uneven: worn
 * patches, and streaks down walls. Undersides get the light that a bright ground throws back up at them by day.
 * A shine below 0 is lit by day too, such as lamps under a canopy.
 */
export const built = (map?: THREE.Texture) => batched(patch(new THREE.MeshLambertMaterial({ vertexColors: true, map: map ?? null }), map ? 'built-map' : 'built', {
  vertPars: 'attribute vec2 aAt; attribute float aGlow; varying float vGlow, vDown, vWall; varying vec3 vAt;',
  vert: `${VERT} vGlow = aGlow; vDown = max(0., -normal.y); vWall = 1. - abs(normal.y); vAt = (modelMatrix * vec4(position, 1.)).xyz;`,
  fragPars: 'varying float vGlow, vDown, vWall; varying vec3 vAt; uniform float uNight;',
  frag: `{ float near = 1. - smoothstep(25., 90., distance(cameraPosition.xz, vAt.xz));
    if (near > 0. && abs(vGlow) < .6) diffuseColor.rgb *= 1. + near * (.2 * (vnoise(vAt.xz * 1.3 + vAt.y) - .5) + vWall * .16 * (vnoise(vec2((vAt.x + vAt.z) * 7., vAt.y * .8)) - .6)); }`,
  fragEnd: 'outgoingLight += diffuseColor.rgb * (vGlow < 0. ? -vGlow : vGlow * uNight + vDown * .2 * (1. - uNight));',
}));
