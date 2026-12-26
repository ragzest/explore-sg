import earcut from 'earcut';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Sections } from '../../data/schema';
import { polygons } from '../../engine/geometry';
import { own, patch } from '../../engine/materials';
import type { Open, Spot } from '../types';

// Keep in step with pipeline/city/piers.py
// Decks: 0 fixed on piles, 1 floating, 2 solar panels, 3 floats of a fountain. Items:
const PILE = 1, RAIL = 2, MOTOR = 3, SAIL = 4, GUIDE = 5, LAMP = 6;
/** Height of each deck above still water, and how thick it is, in metres. Estimates. */
const DECK = [{ top: 2.6, thick: 0.7 }, { top: 0.55, thick: 0.75 }, { top: 0.55, thick: 0.35 }, { top: 0.3, thick: 0.4 }];
const CHUNK = 3000, REACH = 9000;

function tinted(g: THREE.BufferGeometry, colour: string) {
  const out = g.index ? g.toNonIndexed() : g, n = out.getAttribute('position').count, a = new Float32Array(n * 3), c = new THREE.Color(colour);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.deleteAttribute('uv'); out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: string) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour);

/** A hull 1 long and 1 wide with the waterline at y = 0, bow at -z. `sheer` lifts the bow. */
function hull(side: number, sheer: number, colour: string, deck: string) {
  const ring = [[0, -0.5], [0.24, -0.33], [0.42, -0.12], [0.48, 0.12], [0.44, 0.5], [-0.44, 0.5], [-0.48, 0.12], [-0.42, -0.12], [-0.24, -0.33]], pos: number[] = [], top: number[] = [], n = ring.length;
  const rise = (z: number) => side + sheer * Math.max(0, -z) * 2;
  for (let i = 0; i < n; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % n], a = [ax * 0.86, -0.2, az * 0.94], b = [bx * 0.86, -0.2, bz * 0.94], c = [bx, rise(bz), bz], d = [ax, rise(az), az];
    for (const v of [a, c, b, a, d, c]) pos.push(...v);
    if (i > 0 && i < n - 1) for (const [x, z] of [ring[0], ring[i + 1], ring[i]]) top.push(x, rise(z) - 0.03, z);
  }
  const make = (p: number[], c: string) => { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return tinted(g, c); };
  return [make(pos, colour), make(top, deck)];
}
/** Motor yacht of 1 by 1 by 1: width and length are scaled to the berth, heights with the length. */
const motor = mergeGeometries([
  ...hull(0.09, 0.05, '#f6f6f2', '#d9c9a8'), box(0.62, 0.075, 0.46, 0, 0.15, 0.04, '#fbfbf8'), box(0.64, 0.034, 0.47, 0, 0.165, 0.03, '#1e2a33'),
  box(0.5, 0.055, 0.24, 0, 0.215, 0.08, '#f4f4f0'), box(0.52, 0.022, 0.25, 0, 0.222, 0.07, '#22303a'), box(0.58, 0.012, 0.32, 0, 0.262, 0.12, '#ffffff'), box(0.03, 0.08, 0.012, 0, 0.3, 0.2, '#d8dadb'),
])!;
const sail = mergeGeometries([
  ...hull(0.075, 0.03, '#f3f1ea', '#c9b48c'), box(0.36, 0.045, 0.34, 0, 0.11, 0.0, '#ffffff'), box(0.37, 0.016, 0.3, 0, 0.115, 0, '#26343d'),
  tinted(new THREE.CylinderGeometry(0.02, 0.028, 1.25, 5).scale(1, 1, 0.3).translate(0, 0.7, -0.06), '#dfe2e3'), box(0.06, 0.035, 0.4, 0, 0.21, 0.15, '#2c4a78'),
])!;
const boatFar = mergeGeometries([box(0.86, 0.12, 0.92, 0, 0.05, 0.02, '#f2f2ee'), box(0.55, 0.12, 0.42, 0, 0.17, 0.05, '#c9ced0')])!;

const pile = tinted(new THREE.CylinderGeometry(0.3, 0.3, 2.6, 7, 1, true).translate(0, 1, 0), '#8d8a83');
const guide = mergeGeometries([tinted(new THREE.CylinderGeometry(0.17, 0.17, 3.2, 6).translate(0, 1.6, 0), '#7e8487'), tinted(new THREE.ConeGeometry(0.2, 0.3, 6).translate(0, 3.35, 0), '#f0f0ec')])!;
const rail = mergeGeometries([box(0.07, 1.1, 0.07, -0.5, 3.15, 0, '#7b858a'), box(1, 0.07, 0.07, 0, 3.7, 0, '#8c969a'), box(1, 0.035, 0.035, 0, 3.4, 0, '#8c969a'), box(1, 0.035, 0.035, 0, 3.1, 0, '#8c969a')])!;

/** Stands on the water. A deck that reaches the shore climbs with the land instead of vanishing into it. */
const AFLOAT = /* glsl */ `
  #ifdef USE_INSTANCING
    transformed.y += max(terra(instanceMatrix[3].xz).x * uLift - REST, 0.) / length(instanceMatrix[1].xyz);
  #endif`;
const items = (rest: number) => own(patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'piers-items', { vertPars: 'uniform float uRest;', vert: AFLOAT.replace('REST', 'uRest') }), { uRest: rest });
const shade = patch(new THREE.MeshDepthMaterial(), 'piers-depth', { vert: AFLOAT.replace('REST', '0.6') });
const afloat = items(0.6), fixed = items(2.4);

const deckMaterial = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'piers-deck', {
  vertPars: 'attribute vec4 aDeck; attribute vec2 aFoot; varying vec3 vDeck; varying vec2 vAt; varying float vTop;',
  // Solar arrays lie on reservoirs, whose level is the height of the ground there
  vert: `float land = terra(aDeck.x > 1.5 ? aFoot : position.xz).x * uLift; transformed.y = aDeck.x > 1.5 ? position.y + land : max(position.y, land + aDeck.w); vDeck = aDeck.xyz; vAt = position.xz; vTop = normal.y;`,
  fragPars: 'varying vec3 vDeck; varying vec2 vAt; varying float vTop; uniform float uData;',
  frag: /* glsl */ `
    float a = vDeck.y; vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * vAt; float w = max(fwidth(p.x), fwidth(p.y));
    vec3 col = vec3(.52, .50, .47) * (.9 + .2 * vnoise(p * .7));
    if (vDeck.x > 2.5) {
      // Dark floats with a pipe along them and a nozzle every 1.5 m
      float fine = 1. - smoothstep(.08, .5, w), pipe = 1. - smoothstep(.10, .14, abs(fract(p.y / 1.6) - .5) * 1.6), jet = 1. - smoothstep(.16, .2, length((fract(p / vec2(1.5, 1.6)) - .5) * vec2(1.5, 1.6)));
      col = vec3(.075, .082, .088) * (.85 + .3 * vnoise(p * .9)) + vec3(.10, .11, .115) * max(pipe * .6, jet) * fine;
    } else if (vDeck.x > 1.5) {
      // Rows of modules 2.3 by 1.1 m, with a walkway after every eighth and a gap every 30 m
      float row = fract(p.y / 11.) * 11., fade = 1. - smoothstep(.25, 1.2, w), walk = max(step(9.4, row), step(28.6, fract(p.x / 30.) * 30.));
      vec2 cell = fract(vec2(p.x / 2.3, row / 1.175)); float frame = max(step(.965, cell.x), step(.93, cell.y));
      vec3 panel = mix(vec3(.018, .035, .085), vec3(.03, .055, .12), vnoise(p * .05)); vec3 V = normalize(cameraPosition - vec3(vAt.x, 0., vAt.y));
      panel += vec3(.35, .45, .55) * pow(1. - max(V.y, 0.), 4.) * .6;
      col = mix(mix(panel, vec3(.42, .45, .47), frame * fade * .8), vec3(.50, .52, .52), walk * mix(.35, 1., fade));
    } else if (vDeck.x > .5) {
      float plank = step(.93, fract(p.x / .28)) * (1. - smoothstep(.05, .22, w));   // boards across the walkway
      col = vec3(.50, .43, .34) * (.86 + .28 * h21(vec2(floor(p.x / .28), 1.)) * (1. - smoothstep(.1, .5, w))) * (1. - .45 * plank);
    } else {
      float joint = max(step(.985, fract(p.x / 6.)), step(.985, fract(p.y / 6.))) * (1. - smoothstep(.08, .4, w));
      col *= 1. - .35 * joint;
    }
    if (vTop < .5) col *= .8;
    diffuseColor.rgb = mix(col, vec3(.8), uData * .8);`,
});

/** Every deck in the country, cut into squares so that what is out of view is skipped. */
function decks(s: Sections) {
  const P = new Map<string, { pos: number[]; normal: number[]; deck: number[]; foot: number[] }>();
  for (const { i, flat, holes, ends } of polygons(s, 'd', 0.1)) {
    const kind = s.d_kind[i], { top, thick } = DECK[kind], turn = (s.d_turn[i] / 255) * Math.PI, key = `${Math.floor(flat[0] / CHUNK)}_${Math.floor(flat[1] / CHUNK)}`;
    let c = P.get(key);
    if (!c) P.set(key, (c = { pos: [], normal: [], deck: [], foot: [] }));
    const fx = flat[0], fz = -flat[1];
    const put = (x: number, y: number, h: number, nx: number, ny: number, nz: number) => { c.pos.push(x, h, -y); c.normal.push(nx, ny, nz); c.deck.push(kind, turn, 0, h === top ? 0.25 : 0.25 - thick); c.foot.push(fx, fz); };
    const tri = earcut(flat, holes);
    for (let t = 0; t < tri.length; t++) put(flat[tri[t] * 2], flat[tri[t] * 2 + 1], top, 0, 1, 0);
    for (let r = 0, from = 0; r < ends.length; from = ends[r++]) for (let a = from; a < ends[r]; a++) {
      const b = a + 1 < ends[r] ? a + 1 : from, ax = flat[a * 2], ay = flat[a * 2 + 1], bx = flat[b * 2], by = flat[b * 2 + 1], l = Math.hypot(bx - ax, by - ay) || 1, nx = (by - ay) / l, nz = (bx - ax) / l, low = top - thick;
      for (const [x, y, h] of [[ax, ay, top], [ax, ay, low], [bx, by, low], [ax, ay, top], [bx, by, low], [bx, by, top]]) put(x, y, h, nx, 0, nz);
    }
  }
  const root = new THREE.Group();
  for (const { pos, normal, deck, foot } of P.values()) {
    const g = new THREE.BufferGeometry();
    for (const [k, v, n] of [['position', pos, 3], ['normal', normal, 3], ['aDeck', deck, 4], ['aFoot', foot, 2]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
    g.computeBoundingSphere(); g.boundingSphere!.radius += 60;
    const m = new THREE.Mesh(g, deckMaterial);
    m.receiveShadow = true;
    root.add(m);
  }
  return root;
}

/** What a float of the light show carries: two moving lamps under clear domes, a pump box, and a ring of nozzles. The float lies along z. */
const lamp = (() => {
  const parts = [box(0.9, 0.35, 1.1, 0, 0.48, 0, '#8d9498'), box(0.5, 0.12, 5, 0, 0.36, 0, '#4a5054')];
  for (const z of [-1.9, 1.9]) parts.push(box(0.75, 0.22, 0.75, 0, 0.42, z, '#33383b'), tinted(new THREE.SphereGeometry(0.36, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.53, z), '#c9d3d6'));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; parts.push(tinted(new THREE.CylinderGeometry(0.05, 0.07, 0.4, 5).translate(Math.cos(a) * 0.38, 0.8, Math.sin(a) * 0.42), '#b9bfc1')); }
  return mergeGeometries(parts)!;
})();

const TINT = ['#ffffff', '#ffffff', '#f4f1e8', '#dfe6ea', '#9fb2c2', '#ffffff'].map((c) => new THREE.Color(c));
function lay(model: THREE.BufferGeometry, material: THREE.Material, spots: Spot[], scale: (s: Spot, k: THREE.Vector3) => THREE.Vector3, shadow: boolean, tint = false) {
  const m = new THREE.InstancedMesh(model, material, spots.length), at = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), k = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach((s, i) => {
    m.setMatrixAt(i, at.compose(p.set(s.x, 0, -s.y), q.setFromAxisAngle(up, -s.heading), scale(s, k)));
    if (tint) m.setColorAt(i, TINT[Math.abs(Math.round(s.x * 7 + s.y * 3)) % TINT.length]);
  });
  m.computeBoundingSphere(); m.boundingSphere!.radius += 60;
  m.castShadow = shadow; m.receiveShadow = true; m.customDepthMaterial = shade;
  return m;
}

const open: Open = async (city) => {
  const root = decks(await city.load('decks.bin'));
  return {
    root, rings: [260, 1300],
    tick() {
      const reach = city.lite ? REACH * 0.6 : REACH;
      for (const m of root.children as THREE.Mesh[]) { const b = m.geometry.boundingSphere!; m.visible = b.center.distanceTo(city.eye) - b.radius < reach; }
    },
    block(spots, tile, lod) {
      const g = new THREE.Group(), of = (k: number) => spots.filter((s) => s.kind === k), size = (s: Spot) => tile.p_len[s.i] / 8;
      const boat = (s: Spot, k: THREE.Vector3) => { const l = size(s); return k.set(0.24 * l + 0.9, l * 0.9, l); }, one = (_: Spot, k: THREE.Vector3) => k.set(1, 1, 1), wide = (s: Spot, k: THREE.Vector3) => k.set(size(s), 1, 1);
      const put = (kind: number, model: THREE.BufferGeometry, material: THREE.Material, scale: typeof boat, tint = false) => { const l = of(kind); if (l.length) g.add(lay(model, material, l, scale, !lod && kind !== RAIL, tint)); };
      if (lod) {
        const l = spots.filter((s) => s.kind === MOTOR || s.kind === SAIL);
        if (l.length) g.add(lay(boatFar, afloat, l, boat, false, true));
        put(PILE, pile, fixed, one);
      } else {
        put(MOTOR, motor, afloat, boat, true); put(SAIL, sail, afloat, boat, true); put(GUIDE, guide, afloat, one); put(PILE, pile, fixed, one); put(LAMP, lamp, afloat, one); put(RAIL, rail, fixed, wide);
      }
      return g.children.length ? g : null;
    },
  };
};

export default open;
