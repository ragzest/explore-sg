import earcut from 'earcut';
import * as THREE from 'three';
import type { Sections } from '../../data/schema';
import { polygons } from '../../engine/geometry';
import { NEARER, groundMaterial, patch } from '../../engine/materials';
import type { Open } from '../types';

/**
 * Canals below street level, without a hole in the ground. The outline is drawn into the stencil at street level, where
 * hills may hide it. Then the low water and the sides are drawn only inside it, before the roads that cross.
 */
const CHUNK = 1500, REACH = 2200;
/** Bit 1 of the stencil belongs to canals, see docs/STANDARDS.md. */
const BIT = { stencilWrite: true, stencilRef: 1, stencilFuncMask: 1, stencilWriteMask: 1 };
/** After the painted ground (-16) and before the roads (-14). */
const ORDER = [-15.6, -15.5, -15.4];

const opening = patch(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), 'canals-opening', {
  vertPars: 'attribute float aSink;', vert: 'transformed.y = terra(position.xz).x * uLift;', vertEnd: NEARER,
});
opening.setValues({ ...BIT, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });

function inside<T extends THREE.Material>(m: T) {
  // The surface that hides things behind hills lies above the water, so the outline alone decides what shows
  m.setValues({ ...BIT, depthFunc: THREE.AlwaysDepth, depthWrite: false, stencilFunc: THREE.EqualStencilFunc });
  return m;
}
/** Puts bit 1 back to nothing over the whole picture. */
const wipe = new THREE.ShaderMaterial({ ...BIT, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ZeroStencilOp, colorWrite: false, depthWrite: false, depthTest: false,
  vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.); }' });

/** The same water as everywhere else, only lower. */
const water = inside(groundMaterial());
const paint = water.onBeforeCompile;
water.onBeforeCompile = (s, r) => {
  paint.call(water, s, r);
  s.vertexShader = s.vertexShader.replace('attribute float aKind;', 'attribute float aKind, aSink;').replace('transformed.y *= uLift;', 'transformed.y = terra(position.xz).x * uLift - aSink;');
};
water.customProgramCacheKey = () => 'canals-water';

const side = inside(patch(new THREE.MeshLambertMaterial({ side: THREE.FrontSide }), 'canals-side', {
  vertPars: 'attribute float aSink; attribute vec2 aSide; varying vec3 vSide;',
  vert: 'transformed.y = terra(position.xz).x * uLift - aSink * aSide.y + .05; vSide = vec3(aSide.x, aSink * aSide.y, aSink);',
  fragPars: 'varying vec3 vSide; uniform float uData;',
  frag: /* glsl */ `
    // x runs along the canal, y is depth below the street, z the depth of the water here
    float w = fwidth(vSide.x) + fwidth(vSide.y), near = 1. - smoothstep(.05, .5, w), up = vSide.z - vSide.y;
    vec3 col = vec3(.47, .45, .40) * (.86 + .28 * vnoise(vSide.xy * vec2(.35, 1.1)));
    float streak = vnoise(vec2(vSide.x * 2.3, vSide.y * .22)) * vnoise(vec2(vSide.x * .5, 3.));
    col *= 1. - .55 * smoothstep(.22, .62, streak) * smoothstep(0., .7, vSide.y);                   // rain stains
    col = mix(col, vec3(.13, .15, .075), smoothstep(.75, .15, up + .3 * (vnoise(vSide.xx * .8) - .5)) * .85);  // algae above the water
    col *= 1. - .45 * near * smoothstep(.035, .0, abs(fract(vSide.x / 6.) - .5) * 6.);               // joints
    diffuseColor.rgb = mix(col, vec3(.72), uData * .85);`,
}));

function build(s: Sections) {
  interface Cut { flat: number[]; kind: number[]; sink: number[]; pos: number[]; normal: number[]; low: number[]; wall: number[] }
  const P = new Map<string, Cut>();
  let first = 0;
  const at = (x: number, y: number) => {
    const key = `${Math.floor(x / CHUNK)}_${Math.floor(y / CHUNK)}`;
    let c = P.get(key);
    if (!c) P.set(key, (c = { flat: [], kind: [], sink: [], pos: [], normal: [], low: [], wall: [] }));
    return c;
  };
  for (const { flat, holes, ends } of polygons(s, 'c', 0.1)) {
    const depth = (i: number) => s.c_sink[first + i] / 20, tri = earcut(flat, holes);
    for (let t = 0; t < tri.length; t += 3) {
      const c = at(flat[tri[t] * 2], flat[tri[t] * 2 + 1]);
      for (const i of [tri[t], tri[t + 1], tri[t + 2]]) { c.flat.push(flat[i * 2], 0, -flat[i * 2 + 1]); c.kind.push(5); c.sink.push(depth(i)); }
    }
    // Outside rings run anticlockwise and holes clockwise, so the canal is always on the left
    for (let r = 0, from = 0; r < ends.length; from = ends[r++]) for (let a = from, run = 0; a < ends[r]; a++) {
      const b = a + 1 < ends[r] ? a + 1 : from, ax = flat[a * 2], ay = flat[a * 2 + 1], bx = flat[b * 2], by = flat[b * 2 + 1], l = Math.hypot(bx - ax, by - ay);
      if (l < 0.01) continue;
      const c = at(ax, ay), da = depth(a), db = depth(b);
      if (da + db > 0.1) for (const [x, y, d, u, v] of [[ax, ay, da, run, 0], [bx, by, db, run + l, 0], [ax, ay, da, run, 1], [bx, by, db, run + l, 0], [bx, by, db, run + l, 1], [ax, ay, da, run, 1]]) {
        c.pos.push(x, 0, -y); c.normal.push(-(by - ay) / l, 0, -(bx - ax) / l); c.low.push(d); c.wall.push(u, v);
      }
      run += l;
    }
    first += ends[ends.length - 1];
  }
  const root = new THREE.Group();
  for (const c of P.values()) {
    const make = (data: [string, number[], number][]) => {
      const g = new THREE.BufferGeometry();
      for (const [k, v, n] of data) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
      g.computeBoundingSphere(); g.boundingSphere!.radius += 120;
      return g;
    };
    const low = make([['position', c.flat, 3], ['aKind', c.kind, 1], ['aSink', c.sink, 1]]), walls = make([['position', c.pos, 3], ['normal', c.normal, 3], ['aSink', c.low, 1], ['aSide', c.wall, 2]]);
    [[low, opening], [low, water], [walls, side]].forEach(([g, m], i) => {
      if (!(g as THREE.BufferGeometry).getAttribute('position').count) return;
      const o = new THREE.Mesh(g as THREE.BufferGeometry, m as THREE.Material);
      o.renderOrder = ORDER[i]; o.receiveShadow = i > 0; o.visible = false;
      root.add(o);
    });
  }
  return root;
}

const open: Open = async (city) => {
  const root = new THREE.Group(), canals = build(await city.load('outlines.bin'));
  const clean = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), wipe);
  clean.frustumCulled = false; clean.renderOrder = ORDER[2] + 0.05;
  root.add(canals, clean);
  return {
    root,
    tick() {
      // From the street, the drop of a far canal cannot be seen
      const reach = Math.min(city.lite ? REACH * 0.6 : REACH, 500 + city.eye.y * 8);
      clean.visible = false;
      for (const o of canals.children as THREE.Mesh[]) {
        const b = o.geometry.boundingSphere!;
        o.visible = b.center.distanceTo(city.eye) - b.radius < reach;
        clean.visible ||= o.visible;
      }
    },
  };
};
export default open;
