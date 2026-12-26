import * as THREE from 'three';
import { U, lifted, patch } from '../../engine/materials';

/** Heights are measured from the sea and stretch with the land. `aGlow` is how much of its own colour a face gives off at night. */
export const solid = patch(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), 'station', {
  vertPars: 'attribute float aGlow; varying float vGlow; varying vec3 vAt; varying vec2 vPit;', vert: 'vPit = uv; vAt = transformed; transformed.y *= uLift; vGlow = aGlow;',
  fragPars: /* glsl */ `varying float vGlow; varying vec3 vAt; varying vec2 vPit; uniform float uNight;
    // Courses of roof tiles, each a little different, that blend into one tone from afar
    float tiles(vec2 at){
      vec2 n = at / vec2(.24, .34), soft = clamp(fwidth(n), .02, 1.);
      float shade = 1. - .34 * smoothstep(.78 - soft.y, .8, fract(n.y)) * (1. - smoothstep(.25, .8, soft.y));
      shade *= 1. + .13 * sin(n.x * 6.2832) * (1. - smoothstep(.2, .6, soft.x));
      return shade * (.95 + .16 * (h21(floor(n)) - .5) * (1. - smoothstep(.3, 1., max(soft.x, soft.y))) + .16 * vnoise(at * vec2(.9, .16)));
    }
    // A flat patch of floor that shows stairs between two escalators going down, because the ground cannot be cut open.
    // 'at' is metres along and across, 'to' the unit vector down the stairs, w half the width, l the length of the opening
    vec3 pit(vec2 at, vec2 to, float w, float l){
      vec3 v = normalize(vAt - cameraPosition);
      float along = dot(v.xz, to), across = dot(v.xz, vec2(-to.y, to.x)), fall = v.y + .58 * along;
      float steps = fall < -.001 ? -.58 * at.x / fall : 60., wall = abs(across) < .001 ? 60. : ((across > 0. ? w : -w) - at.y) / across, head = along > .001 ? (l - at.x) / along : 60.;
      if (fall > .001) head = max(head, (.58 * (l - at.x) - .9) / fall); else if (head * v.y < -.9) head = 60.;
      float t = min(min(steps, wall), min(head, 30.));
      vec2 q = at + vec2(along, across) * t; float down = -v.y * t, lane = abs(q.y) / w;
      vec3 c;
      if (head < min(steps, wall)) c = mix(vec3(.62, .61, .58), vec3(1.15, 1.1, 1.), q.x > l + .05 ? smoothstep(.1, .08, abs(lane - .5)) : 0.);
      else if (steps < wall) {
        float tread = fract(q.x / .31), soft = clamp(fwidth(q.x / .31), .02, 1.);
        c = mix(vec3(.50, .49, .46), vec3(.24, .25, .26), step(.36, lane));
        c *= 1. - .45 * smoothstep(.62, .62 + soft, tread) * (1. - smoothstep(.3, .9, soft));
        c = mix(c, vec3(.75, .62, .15), step(.36, lane) * smoothstep(.93 - soft, .93, tread) * .6);
        c = mix(c, vec3(.05), smoothstep(.03, .02, abs(lane - .36)));
      } else {
        float rise = -down + .58 * q.x;
        c = mix(vec3(.66, .65, .61), vec3(.05), smoothstep(.06, .04, abs(rise - .95)));
        c *= 1. - .12 * step(.96, fract(q.x / .6)) - .12 * step(.96, fract(down / .6));
      }
      // Glass sides with a black handrail beside each escalator
      for (int i = 0; i < 2; i++) {
        float k = ((i == 0 ? -.36 : .36) * w - at.y) / (abs(across) < .001 ? .001 : across), up = v.y * k + .58 * (at.x + along * k);
        if (k > 0. && k < t && up > 0. && up < .97) c = up > .86 ? vec3(.04) : mix(c, vec3(.55, .62, .63), .35);
      }
      return c * mix(1., .4, clamp(down / 5., 0., 1.));
    }`,
  // Weather: soft patches and streaks that run down
  frag: 'if (vGlow < -.5) diffuseColor.rgb = pit(vPit, normalize(vColor.xy * 2. - 1.), vColor.z * 4., -vGlow); else { if (vPit.x > 500.) diffuseColor.rgb *= tiles(vPit); diffuseColor.rgb *= 1. + ((vnoise(vec2((vAt.x + vAt.z) * 1.7, vAt.y * .16)) - .5) * .13 + (vnoise(vAt.xz * .4 + vAt.y * .3) - .5) * .09) * (1. - smoothstep(60., 300., distance(cameraPosition.xz, vAt.xz))); if (vPit.x < 500. && vGlow < .07) { vec3 face = normalize(cross(dFdx(vAt), dFdy(vAt))); float run = vnoise(vec2((vAt.x + vAt.z) * 1.6, vAt.y * .2)) * vnoise(vec2((vAt.x - vAt.z) * .21, 5.)); diffuseColor.rgb *= 1. - .42 * smoothstep(.2, .7, run) * (1. - abs(face.y)) * (1. - smoothstep(60., 320., distance(cameraPosition.xz, vAt.xz))); } }', fragEnd: 'outgoingLight += diffuseColor.rgb * (vGlow < -.5 ? .5 : vGlow) * uNight;',
});
export const glass = lifted(new THREE.MeshLambertMaterial({ color: '#a9c4c6', transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, flatShading: true }));
/** The same shader as the shadows of flyovers: each new kind costs time to compile. Exits use all four materials of this file as well. */
export const depth = lifted(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }));
export const lettering = (map: THREE.Texture) => patch(new THREE.MeshBasicMaterial({ map }), 'station-sign', {
  vert: 'transformed.y *= uLift;', fragPars: 'uniform float uNight;', frag: 'diffuseColor.rgb *= mix(.92, .85, uNight);',
});
/** The ground without the stretch of the map style. Nothing can be built in the first instant, while the land still rises. */
export const flatGround = (ground: (x: number, y: number) => number) => (x: number, y: number) => ground(x, y) / Math.max(U.uLift.value, 1e-6);

/** Where the first tile coordinate of a tiled roof begins. */
export const TILES = 1000;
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
  /** A pit with stairs, drawn on a flat patch: first corner at the top of the stairs. `to` points down them, l and w are its length and half its width. */
  pit(q: [P3, P3, P3, P3], to: [number, number], l: number, w: number) {
    this.colour.setRGB(to[0] / 2 + 0.5, 0.5 - to[1] / 2, w / 4, THREE.LinearSRGBColorSpace); this.glow = -l;
    const s = Math.sign((q[0][0] - q[1][0]) * to[1] - (q[0][2] - q[1][2]) * to[0]) || 1;
    const at: [number, number][] = [[0, w * s], [0, -w * s], [l, -w * s], [l, w * s]], i = at.map(([a, c], k) => this.put(q[k], a, c))[0];
    this.ix.push(i, i + 1, i + 2, i, i + 2, i + 3); this.glow = 0;
  }
  /** A sheet of rows of points, each joined to the next. `tiles` gives metres along and down a tiled roof, from TILES on: the shader draws the courses. */
  sheet(rows: P3[][], tiles?: (row: number, i: number) => [number, number]) {
    const ids = rows.map((r, k) => r.map((q, i) => this.put(q, ...(tiles?.(k, i) ?? []))));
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
