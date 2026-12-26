import earcut from 'earcut';
import * as THREE from 'three';
import { batched } from '../../engine/batch';
import { lampHeads } from '../../engine/halos';
import type { Sections } from '../../data/schema';
import { NEARER, SURFACE, patch } from '../../engine/materials';
import { flat, lit } from '../glow';
import { grounded, scatter } from '../kit';
import { guest } from '../parked';
import { standing, touch, type Standing } from '../traffic/standing';
import type { Open, Spot } from '../types';
import { car, farCar } from './car';
import { headsOf, pole, posts, solidsOf, type Post } from './posts';

/** HDB surface car parks: asphalt inside the surveyed kerbs, painted lots, and some parked cars. */
const TILE = 1500, UNIT = 0.05, WIDE = 2.4, LONG = 4.8, BEND = 24, KERB = 0.13;
const FULL = 0.62; // share of lots with a car in them, a guess
const PAINT = ['#e9eaea', '#e9eaea', '#c4c7ca', '#c4c7ca', '#8d9296', '#5b6065', '#1d1f22', '#1d1f22', '#26364f', '#7c1f1f', '#5d5346', '#2f5a68'].map((c) => new THREE.Color(c));

/** Older estates have interlocking pavers in place of tar: everywhere, or only under the lots. Which car park has what is a guess. */
const PAVED = 0.45, PAVED_LOTS = 0.7;
// aLot is metres along and into a row of lots, then 8 * number of its first lot + 2 * paving + red. Off the lots it is the heading of the pavers, -1, 2 * paving.
// Paving is 0 for tar, 1 for pavers under the lots only, 2 for pavers everywhere
const ground = batched(patch(new THREE.MeshLambertMaterial({ depthWrite: false }), 'carpark-ground', {
  flat: true,
  vertPars: 'attribute vec3 aLot; varying vec3 vLot;',
  vert: 'transformed.y += terra(position.xz).x * uLift; vLot = aLot;',
  vertEnd: NEARER,
  fragPars: `varying vec3 vLot; uniform vec3 uRoadCol[8]; uniform float uNight; ${SURFACE}
    const int DIGIT[10] = int[10](63, 6, 91, 79, 102, 109, 125, 7, 127, 111);
    float bar(vec2 q, vec2 a, vec2 b){ vec2 d = b - a; return length(q - a - d * clamp(dot(q - a, d) / dot(d, d), 0., 1.)); }
    // Distance to a stencilled digit, 1 wide and 2 high
    float digit(vec2 q, int n){
      int on = DIGIT[n]; float d = 9.;
      if ((on & 1) > 0) d = min(d, bar(q, vec2(0., 2.), vec2(1., 2.))); if ((on & 2) > 0) d = min(d, bar(q, vec2(1., 2.), vec2(1.)));
      if ((on & 4) > 0) d = min(d, bar(q, vec2(1.), vec2(1., 0.))); if ((on & 8) > 0) d = min(d, bar(q, vec2(0.), vec2(1., 0.)));
      if ((on & 16) > 0) d = min(d, bar(q, vec2(0.), vec2(0., 1.))); if ((on & 32) > 0) d = min(d, bar(q, vec2(0., 1.), vec2(0., 2.)));
      if ((on & 64) > 0) d = min(d, bar(q, vec2(0., 1.), vec2(1.)));
      return d;
    }
    // Grey concrete pavers of 22 x 11 cm with zigzag sides. q runs along them, p is the place on the map
    vec3 pavers(vec2 q, vec2 p, float w){
      vec2 c = vec2(q.x / .225, (q.y + .016 * (abs(fract(q.x / .1125) - .5) * 4. - 1.)) / .1125); c.x += .5 * mod(floor(c.y), 2.);
      vec2 f = min(fract(c), 1. - fract(c)) * vec2(.225, .1125);
      float near_ = 1. - smoothstep(.02, .07, w), joint = (1. - smoothstep(.005, .007 + w, min(f.x, f.y))) * near_, moss = smoothstep(.45, .8, vnoise(p * .31));
      vec3 col = mix(vec3(.235, .230, .212), vec3(.200, .192, .178), vnoise(p * .09)) * (1. + .30 * near_ * (h21(floor(c)) - .5));
      col *= 1. + 1.1 * (texture2D(uWear, p / 24.).r - .5) + .5 * (texture2D(uGrain, p / 1.7).r - .5) * near_;
      return mix(col * (1. - .10 * (1. - near_)), mix(vec3(.055, .052, .046), vec3(.060, .080, .030), moss), joint * .85);
    }`,
  frag: /* glsl */ `
    vec2 p = vec2(vGround.x, -vGround.y);
    float away = distance(cameraPosition, vec3(vGround.x, 0., vGround.y));
    vec3 col = mix(uRoadCol[6] * .94, asphalt(p, away) * 1.06, uStreet);
    float w = max(fwidth(p.x), fwidth(p.y));
    bool lot = vLot.y > -.5; int mark = int(vLot.z + .5), laid = (mark >> 1) & 3;
    if (laid == 2 || (laid == 1 && lot)) {
      float s = sin(vLot.x), c = cos(vLot.x);
      col = mix(col, pavers(lot ? vLot.xy : vec2(c * p.x - s * p.y, s * p.x + c * p.y), p, w), uStreet); gTar *= .4;
    }
    if (lot) {
      float side = abs(fract(vLot.x / 2.4 + .5) - .5) * 2.4, back = abs(vLot.y - .06), front = abs(vLot.y - 4.74);
      float line = max(1. - smoothstep(.05, .05 + w, side), 1. - smoothstep(.05, .05 + w, back));
      // On pavers only the corners are marked
      if (laid > 0) line = max((1. - smoothstep(.05, .05 + w, side)) * step(min(back, front), .45), (1. - smoothstep(.05, .05 + w, min(back, front))) * step(side, .4));
      line *= mix(1., .35, smoothstep(.12, .6, w)) * (1. - smoothstep(.6, 1.6, w));
      // The lot's number, read from the lane
      if (w < .05 && uStreet > 0.) {
        int n = (mark >> 3) + int(vLot.x / 2.4) + 1; vec2 q = vec2(1.2 - mod(vLot.x, 2.4), 4.52 - vLot.y) / .12;
        float d = 9., wide = n > 99 ? 3. : n > 9 ? 2. : 1.;
        q.x += wide * .95 - .45;
        for (float k = wide - 1.; k > -.5; k--) { d = min(d, digit(q - vec2(k * 1.9, 0.), n % 10)); n /= 10; }
        line = max(line, 1. - smoothstep(.15, .15 + w / .12, d));
      }
      // Oil drips where engines stand
      float oil = smoothstep(1., .1, length(vec2(side - 1.2, (vLot.y - 3.4) * .7))) * vnoise(p * 2.3);
      col *= 1. - .35 * oil * uStreet;
      col = mix(col, (mark & 1) > 0 ? vec3(.55, .09, .07) : vec3(.80, .80, .77), line * (.6 + .35 * vnoise(p * 7.)));
    }
    diffuseColor.rgb = col;`,
  fragEnd: 'outgoingLight += diffuseColor.rgb * LAMPLIGHT * uNight * uStreet;',
}));
const kerbs = batched(grounded(new THREE.MeshLambertMaterial({ color: '#b3aea4' })));
/** Within so many metres of the viewer the traffic part draws the cars. uHand is the middle of that circle and its radius. */
const HAND = 90, uHand = { value: new THREE.Vector3() };
const paint = patch(new THREE.MeshLambertMaterial(), 'carpark-car', {
  vertPars: 'uniform vec3 uHand; attribute float aPart; flat varying int vPart; varying vec3 vN, vAt;',
  vert: `
    #ifdef USE_INSTANCING
      if (distance(vec2(instanceMatrix[3].x, -instanceMatrix[3].z), uHand.xy) < uHand.z) transformed *= 0.; // the traffic part draws this one
      transformed.y += terra(instanceMatrix[3].xz).x * uLift; vN = mat3(instanceMatrix) * normal; vAt = (instanceMatrix * vec4(transformed, 1.)).xyz;
    #endif
    vPart = int(aPart + .5);`,
  fragPars: 'flat varying int vPart; varying vec3 vN, vAt; uniform vec3 uSky; uniform float uNight;',
  frag: /* glsl */ `
    vec3 r = reflect(normalize(vAt - cameraPosition), normalize(vN));
    if (vPart == 1) diffuseColor.rgb = mix(vec3(.02, .025, .03), uSky * .8, .12 + .5 * smoothstep(.1, .8, r.y));
    else diffuseColor.rgb = mix(diffuseColor.rgb, uSky, .16 * smoothstep(.2, 1., r.y));`,
});
const inner = paint.onBeforeCompile;
paint.onBeforeCompile = (s, r) => { inner.call(paint, s, r); s.uniforms.uHand = uHand; };
const simple = car(), simplest = farCar();

const chance = (x: number, y: number) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };

/** Cuts long edges in half until the shape can follow the land. Neighbours share edges, so they cut them alike. */
function bend(p: number[][], out: number[][]) {
  const [a, b, c] = p, far = (u: number[], v: number[]) => Math.hypot(u[0] - v[0], u[1] - v[1]), l = [far(a, b), far(b, c), far(c, a)], k = l.indexOf(Math.max(...l));
  if (l[k] <= BEND) { out.push(a, b, c); return; }
  const q = [p[k], p[(k + 1) % 3], p[(k + 2) % 3]], m = [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2];
  bend([q[0], m, q[2]], out); bend([m, q[1], q[2]], out);
}

interface Row { x: number; y: number; heading: number; n: number }
interface Lot { rings: number[][]; rows: Row[]; mouths: number[] }
function read(s: Sections, tx: number, ty: number): Lot[] {
  const cx = (tx + 0.5) * TILE, cy = (ty + 0.5) * TILE, xy = (a: ArrayLike<number>, i: number) => [cx + a[i * 2] * UNIT, cy + a[i * 2 + 1] * UNIT];
  let c = 0, r = 0;
  const lots = Array.from(s.s_rings, (n) => {
    const rings: number[][] = [];
    for (let k = 0; k < n; k++) { const ring: number[] = []; for (let j = s.s_n[r++]; j > 0; j--) ring.push(...xy(s.s_xy, c++)); rings.push(ring); }
    return { rings, rows: [], mouths: [] } as Lot;
  });
  s.w_of.forEach((of, i) => { const [x, y] = xy(s.w_xy, i); lots[of].rows.push({ x, y, heading: (s.w_dir[i] / 65536) * Math.PI * 2, n: s.w_n[i] }); });
  s.o_of.forEach((of, i) => { lots[of].mouths.push(...xy(s.o_xy, i)); });
  return lots;
}

function surface(lots: Lot[]) {
  const P: number[] = [], L: number[] = [];
  const add = (v: number[], u: number, w: number, sort: number) => { P.push(v[0], 0, -v[1]); L.push(u, w, sort); };
  const laid = lots.map(({ rings: [r] }) => { const k = chance(r[0], r[1]); return k < PAVED ? 2 : k < PAVED_LOTS ? 1 : 0; });
  for (const [i, { rings, rows }] of lots.entries()) {
    const flat = rings.flat(), holes: number[] = [];
    let n = 0;
    for (const r of rings.slice(0, -1)) holes.push((n += r.length / 2));
    const tri = earcut(flat, holes), out: number[][] = [], at = (i: number) => [flat[i * 2], flat[i * 2 + 1]];
    for (let i = 0; i < tri.length; i += 3) {
      const a = at(tri[i]), b = at(tri[i + 1]), c = at(tri[i + 2]);
      bend((b[0] - a[0]) * (c[1] - a[1]) > (c[0] - a[0]) * (b[1] - a[1]) ? [a, b, c] : [a, c, b], out);
    }
    for (const v of out) add(v, rows[0]?.heading ?? 0, -1, laid[i] * 2);
  }
  // Rows come after every surface, so paint always lies on top
  for (const [i, { rows }] of lots.entries()) { let count = 0; for (const { x, y, heading, n } of rows) {
    const s = Math.sin(heading), c = Math.cos(heading), sort = count * 8 + laid[i] * 2 + (chance(y, x) < 0.14 ? 1 : 0);
    count += n;
    const v = (u: number, w: number) => [x + c * u + s * w, y - s * u + c * w];
    for (let k = 0; k < n; k += 8) {
      const a = k * WIDE, b = Math.min(n, k + 8) * WIDE;
      for (const [u, w] of [[a, 0], [b, LONG], [a, LONG], [a, 0], [b, 0], [b, LONG]]) add(v(k ? u : u || -0.06, w), u, w, sort);
    }
  } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aLot', new THREE.Float32BufferAttribute(L, 3));
  return g;
}

/** A low kerb just outside the asphalt, left out where a drive comes in, and the lamp posts, so that both are one mesh. */
function edging(lots: Lot[], lamps: Post[]) {
  const P: number[] = [];
  for (const p of lamps) for (const v of pole(p)) P.push(v);
  for (const { rings, mouths } of lots) for (const ring of rings) for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length, dx = ring[j] - ring[i], dy = ring[j + 1] - ring[i + 1], l = Math.hypot(dx, dy);
    if (l < 0.02) continue;
    // Short pieces only where there may be an opening, long ones that still follow the land elsewhere
    let gate = false;
    for (let m = 0; m < mouths.length && !gate; m += 2) gate = Math.hypot(mouths[m] - (ring[i] + ring[j]) / 2, mouths[m + 1] - (ring[i + 1] + ring[j + 1]) / 2) < l / 2 + 4;
    const n = Math.ceil(l / (gate ? 5 : 15));
    const ox = (dy / l) * 0.14, oy = (-dx / l) * 0.14;   // the asphalt is on the left
    for (let k = 0; k < n; k++) {
      const ax = ring[i] + (dx * k) / n, ay = ring[i + 1] + (dy * k) / n, bx = ax + dx / n, by = ay + dy / n, mx = (ax + bx) / 2, my = (ay + by) / 2;
      let open = false;
      for (let m = 0; m < mouths.length; m += 2) if (Math.hypot(mouths[m] - mx, mouths[m + 1] - my) < 4) { open = true; break; }
      if (open) continue;
      const q = (a: number[], b: number[], c: number[], d: number[]) => { for (const v of [a, b, c, a, c, d]) P.push(v[0], v[2], -v[1]); };
      const a = [ax, ay], b = [bx, by], c = [bx + ox, by + oy], d = [ax + ox, ay + oy];
      q([...b, -0.1], [...a, -0.1], [...a, KERB], [...b, KERB]); q([...b, KERB], [...a, KERB], [...d, KERB], [...c, KERB]);
      q([...d, -0.1], [...c, -0.1], [...c, KERB], [...d, KERB]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals();
  return g;
}

function cars(lots: Lot[]): Spot[] {
  const out: Spot[] = [];
  for (const { rows } of lots) for (const { x, y, heading, n } of rows) for (let k = 0; k < n; k++) {
    const u = (k + 0.5) * WIDE, h = chance(x + u, y);
    if (h > FULL) continue;
    const j = h / FULL, w = LONG / 2 + (j - 0.5) * 0.3, s = Math.sin(heading), c = Math.cos(heading);
    out.push({ x: x + c * u + s * w, y: y - s * u + c * w, heading: heading + (chance(y, u) < 0.45 ? Math.PI : 0) + (chance(u, x) - 0.5) * 0.05, kind: Math.floor(chance(x, y + u) * PAINT.length), i: 0 });
  }
  return out;
}

/** The same cars for the traffic part, which has better models of them. */
const detailed = (full: Spot[]): Standing[] => full.map(({ x, y, heading, kind }) => {
  const c = PAINT[kind], v = guest(x, y, heading, 0, WIDE, LONG, true)!;
  return { ...v, x, y, heading, colour: v.name === 'van' ? v.colour : [c.r, c.g, c.b] };
});

const open: Open = (city) => {
  /** Cars in the blocks around the viewer. Those within HAND metres are handed to the traffic part and left out here. */
  const near = new Map<string, Standing[]>();
  let fresh = false, wait = 0;
  const files = new Map<string, Promise<Lot[]>>();
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => {
    const o = new THREE.Mesh(g, m);
    g.computeBoundingSphere(); g.boundingSphere!.radius += 800; // the ground is added in the shader
    o.renderOrder = order; o.receiveShadow = true; o.userData.own = true;
    return o;
  };
  return {
    rings: [150, 420, 1600],
    tick(dt) {
      const { x, y, distance } = city.focus, on = city.riding || distance < 900, h = uHand.value;
      if ((wait -= dt) > 0 && !fresh && on === h.z > 0) return;
      if (!fresh && on === h.z > 0 && Math.hypot(x - h.x, y - h.y) < 8) return;
      wait = 0.4; fresh = false; h.set(x, y, on ? HAND : 0);
      const list: Standing[] = [];
      if (on) for (const [k, cars] of near) {
        if (cars.length && Math.hypot(cars[0].x - x, cars[0].y - y) > 2500) { near.delete(k); continue; }
        for (const c of cars) if (Math.hypot(c.x - x, c.y - y) < HAND) list.push(c);
      }
      standing.set('hdb', list); touch();
    },
    async block(spots, tile, lod) {
      const tx = Math.floor(spots[0].x / TILE), ty = Math.floor(spots[0].y / TILE), key = `${tx}_${ty}`;
      let file = files.get(key);
      if (!file) files.set(key, (file = city.load(`a${key}.bin`).then((s) => read(s, tx, ty))));
      const all = await file, lots = spots.map((s) => all[tile.p_id[s.i]]), g = new THREE.Group();
      // Over the painted streets, under the paint on public roads
      g.add(mesh(surface(lots), ground, -12.3));
      if (lod < 2) {
        const lamps = lots.flatMap(({ rows }) => posts(rows));
        if (lod === 0) { const o = mesh(edging(lots, lamps), kerbs, 0); o.userData.solids = solidsOf(lamps); g.add(o); }
        if (lamps.length) lit(g, () => lampHeads(headsOf(lamps, flat(city))));
      }
      if (lod < 2) {
        const full = cars(lots), block = `${key} ${spots[0].i}`;
        if (lod === 0) near.set(block, detailed(full)); else near.delete(block);
        fresh = true;
        if (full.length && !(city.lite && lod)) g.add(scatter(lod ? simplest : simple, paint, full, { shadow: false, colour: (s) => PAINT[s.kind] }));
      }
      return g;
    },
  };
};
export default open;
