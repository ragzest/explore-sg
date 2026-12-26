import * as THREE from 'three';
import { mesh } from './landmark-kit';
import { U } from './materials';

/**
 * Things at Marina Bay that shine by themselves after dark: Supertrees, hotel rooms, crowns of towers. Everything is one
 * material, so it costs one shader: each corner carries its own paint and the colour of its own light, and a few small
 * pictures (leaves, rooms, the skin of a funnel) come from one sheet painted here when it is first needed.
 *
 * `LIT.show` runs from 0, the ordinary lighting, to 1, the light show, in which the colours of the Supertrees change.
 */
export const LIT = { night: { value: 0 }, show: { value: 0 } };
const S = 1024, N = 4, C = S / N;
/** Pictures on the sheet, by column and row from the top left. */
export const CELL = { spiky: [0, 0], red: [1, 0], fern: [2, 0], vine: [3, 0], wall: [0, 1], skin: [1, 1], room1: [2, 1], room2: [3, 1], room3: [0, 2], room4: [1, 2], plain: [2, 2], glass: [3, 2], floor1: [0, 3], floor2: [1, 3], names: [2, 3] } as const;
export type Cell = keyof typeof CELL;
/** Names on the towers across the bay, in plain lettering: [text, letters, board]. Two columns of eight on the sheet. */
const SIGNS = { maybank: ['MAYBANK', '#2a2208', '#ffd21a'], jpmorgan: ['J.P. MORGAN', '#fff', '#111'], guocoland: ['GUOCOLAND', '#f4e8ff', '#1c1030'], capitaland: ['CAPITALAND', '#fff6c8', '#111'], hsbc: ['HSBC', '#fff', '#c4121c'], dbs: ['DBS', '#fff', '#c4121c'], chartered: ['STANDARD CHARTERED', '#fff', '#0c5fae'], boc: ['BOC', '#fff', '#2a0c10'], uob: ['UOB', '#fff', '#c4121c'], fullerton: ['THE FULLERTON HOTEL', '#ffe14a', '#1a160c'] } as const;
export type Sign = keyof typeof SIGNS;
const LINE = C / 8;
/** How many times as wide as high the board with a name is. */
export const boardOf = (name: Sign) => Math.min(8, (SIGNS[name][0].length + 1.2) * 0.62);

function paint(c: HTMLCanvasElement) {
  c.width = c.height = S;
  const x = c.getContext('2d')!; let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cell = (name: Cell, draw: () => void) => { const [i, j] = CELL[name]; x.save(); x.translate(i * C, j * C); x.beginPath(); x.rect(0, 0, C, C); x.clip(); draw(); x.restore(); };
  const blade = (px: number, py: number, a: number, long: number, wide: number, bend: number, fill: string) => {
    const ex = px + Math.cos(a) * long, ey = py + Math.sin(a) * long + bend, mx = px + Math.cos(a) * long * 0.55, my = py + Math.sin(a) * long * 0.62, nx = -Math.sin(a) * wide, ny = Math.cos(a) * wide;
    x.fillStyle = fill; x.beginPath(); x.moveTo(px - nx * 0.6, py - ny * 0.6); x.quadraticCurveTo(mx - nx, my - ny, ex, ey); x.quadraticCurveTo(mx + nx, my + ny, px + nx * 0.6, py + ny * 0.6); x.fill();
  };
  // Air plants and bromeliads: blades that spring from one point, the lighter ones in front
  const rosette = (count: number, wide: number, hue: (k: number) => string) => () => { for (let i = 0; i < count; i++) { const k = i / count, a = -Math.PI / 2 + ((i * 0.618) % 1 - 0.5) * 5.4; blade(C / 2, C * 0.56, a, C * (0.46 - 0.14 * k) * (0.8 + rnd() * 0.2), wide, C * 0.05 * rnd(), hue(k)); } };
  cell('spiky', rosette(74, 3.4, (k) => `hsl(${72 + rnd() * 30}, ${16 + rnd() * 18}%, ${34 + k * 38 + rnd() * 8}%)`));
  cell('red', rosette(40, 6, (k) => `hsl(${k > 0.45 ? 348 + rnd() * 18 : 80 + rnd() * 20}, ${42 + rnd() * 26}%, ${32 + k * 34 + rnd() * 8}%)`));
  cell('fern', () => { for (let i = 0; i < 300; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * C * 0.36, k = i / 300; blade(C / 2 + Math.cos(a) * r, C / 2 + Math.sin(a) * r, a + (rnd() - 0.5), 20 + rnd() * 18, 7, 6, `hsl(${84 + rnd() * 30}, ${28 + rnd() * 20}%, ${18 + k * 30 + rnd() * 10}%)`); } });
  cell('vine', () => { for (let i = 0; i < 26; i++) { const px = C * (0.12 + 0.76 * rnd()), end = C * (0.55 + 0.42 * rnd()); for (let y = C * 0.03 + rnd() * 20; y < end; y += 7) for (const s of [0, Math.PI]) blade(px + Math.sin(y * 0.03 + i) * 6, y, s + (s ? -0.7 : 0.7) + (rnd() - 0.5) * 0.6, 15 + rnd() * 8, 5, 3, `hsl(${88 + rnd() * 28}, ${26 + rnd() * 20}%, ${20 + rnd() * 34}%)`); } });
  cell('wall', () => { x.fillStyle = '#1b2118'; x.fillRect(0, 0, C, C); for (let i = 0; i < 700; i++) blade(rnd() * C, rnd() * C, Math.PI / 2 + (rnd() - 0.5) * 2.4, 12 + rnd() * 16, 5, 3, `hsl(${82 + rnd() * 34}, ${20 + rnd() * 16}%, ${11 + (i / 700) * 22 + rnd() * 8}%)`); });
  // The skin of a funnel: cloth in panels between seams, with a few shadows of what is behind it
  cell('skin', () => {
    x.fillStyle = '#f3ecdc'; x.fillRect(0, 0, C, C);
    for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(120,100,70,${0.03 + rnd() * 0.06})`; x.fillRect(rnd() * C, rnd() * C, 8 + rnd() * 26, 20 + rnd() * 80); }
    x.fillStyle = 'rgba(70,60,45,.4)'; for (let i = 1; i < 4; i++) x.fillRect((i * C) / 4 - 1, 0, 2, C); for (let i = 1; i < 8; i++) x.fillRect(0, (i * C) / 8 - 1, C, 2);
  });
  // Hotel rooms behind their glass: ceiling, wall, curtains to the sides, a lamp or two
  const room = (wall: string, cloth: string, lamp: number, drawn: number) => () => {
    x.fillStyle = '#8d8a84'; x.fillRect(0, 0, C, C); const g = x.createLinearGradient(0, 20, 0, C); g.addColorStop(0, '#fff'); g.addColorStop(0.25, wall); g.addColorStop(1, '#6d5c48');
    x.fillStyle = g; x.fillRect(10, 26, C - 20, C - 44);
    x.fillStyle = 'rgba(60,42,28,.55)'; x.fillRect(40 + lamp * 60, C * 0.66, 120, C * 0.22);
    const r = x.createRadialGradient(lamp * C, C * 0.5, 2, lamp * C, C * 0.5, 70); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(10, 26, C - 20, C - 44);
    for (const [a, b] of [[10, 10 + drawn * C], [C - 10 - drawn * C * 0.7, C - 10]]) for (let i = a; i < b; i += 9) { x.fillStyle = cloth; x.globalAlpha = 0.75 + 0.25 * Math.sin(i); x.fillRect(i, 26, 9, C - 44); } x.globalAlpha = 1;
    x.fillStyle = '#3a3a3a'; x.fillRect(C / 2 - 3, 26, 6, C - 44); x.fillRect(0, 0, C, 22); x.fillRect(0, C - 16, C, 16); x.fillRect(0, 0, 8, C); x.fillRect(C - 8, 0, 8, C);
  };
  cell('room1', room('#e9d3a8', '#cdbb98', 0.3, 0.14)); cell('room2', room('#d9c9ae', '#b7a68a', 0.7, 0.3)); cell('room3', room('#efe3c8', '#e4d6b8', 0.5, 0.42)); cell('room4', room('#c9ad80', '#8d7a5c', 0.22, 0.08));
  cell('plain', () => { x.fillStyle = '#fff'; x.fillRect(0, 0, C, C); });
  cell('glass', () => { const g = x.createLinearGradient(0, 0, 0, C); g.addColorStop(0, '#fff'); g.addColorStop(1, '#a9b4b8'); x.fillStyle = g; x.fillRect(0, 0, C, C); x.fillStyle = '#4a4f52'; for (let i = 0; i < 4; i++) x.fillRect((i * C) / 4, 0, 5, C); x.fillRect(0, 0, C, 9); x.fillRect(0, C * 0.6, C, 5); });
  // A stretch of an office floor: ceiling lights in rows, a few people's desks, some blinds
  const office = (blinds: number) => () => { x.fillStyle = '#cfc8b6'; x.fillRect(0, 0, C, C); x.fillStyle = '#fff'; for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) x.fillRect(i * 32 + 6, 22 + j * 20, 20, 7); x.fillStyle = '#7d7466'; x.fillRect(0, C * 0.72, C, C * 0.28); for (let i = 0; i < 8; i++) { if (rnd() < blinds) { x.fillStyle = 'rgba(190,180,160,.9)'; x.fillRect(i * 32, 12, 32, C * (0.3 + rnd() * 0.5)); } x.fillStyle = '#33383b'; x.fillRect(i * 32, 0, 3, C); } x.fillStyle = '#33383b'; x.fillRect(0, 0, C, 12); x.fillRect(0, C - 20, C, 20); };
  (Object.keys(SIGNS) as Sign[]).forEach((name, i) => {
    const [text, ink, board] = SIGNS[name], w = boardOf(name) * LINE, px = (2 + (i >> 3)) * C, py = 3 * C + (i % 8) * LINE;
    x.fillStyle = board; x.fillRect(px, py, C, LINE); x.fillStyle = ink; x.font = `700 ${LINE * 0.72}px "Helvetica Neue", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, px + w / 2, py + LINE * 0.54, w * 0.92);
  });
  cell('floor1', office(0.2)); cell('floor2', office(0.6));
}

/** What the lights do: kind 0 keeps its colour, 1 funnels, 2 plants, 3 steel, 4 lamps. `code` is the tree, plus how far round its trunk. */
const SHOW = /* glsl */ `
  uniform float uNight_, uShow_, uTime; attribute vec4 aLamp; attribute vec3 aCode; varying vec3 vShine;
  vec3 wheel(float t){ // blue, violet, magenta, violet, red, blue
    t = fract(t) * 5.; float f = smoothstep(.25, .75, fract(t)); int i = int(t);
    vec3 a = i == 0 ? vec3(.05, .06, 1.) : i == 1 ? vec3(.34, .08, 1.) : i == 2 ? vec3(.90, .06, .72) : i == 3 ? vec3(.34, .08, 1.) : vec3(1., .06, .05);
    vec3 b = i == 0 ? vec3(.34, .08, 1.) : i == 1 ? vec3(.90, .06, .72) : i == 2 ? vec3(.34, .08, 1.) : i == 3 ? vec3(1., .06, .05) : vec3(.05, .06, 1.);
    return mix(a, b, f);
  }
  vec3 shine(vec4 lamp, vec3 code, float high){
    vec3 own = lamp.rgb * lamp.a * 5.1; if (code.x < .5 || uShow_ < .001) return own * uNight_;
    float tree = floor(code.y), side = fract(code.y), power = max(own.r, max(own.g, own.b)), beat = .8 + .2 * sin(uTime * 2.4 + tree * 1.7);
    vec3 hue = code.x < 1.5 ? wheel(uTime * .035 + tree * .06 + high * .004) * 1.25
      : code.x < 2.5 ? wheel(uTime * .035 + tree * .06 + (side < .5 ? .72 : .12) - high * .003) * 1.5
      : code.x < 3.5 ? wheel(uTime * .035 + tree * .06 + .22) * 1.35
      : mix(vec3(.78, .25, 1.), vec3(1., .58, .42), step(.55, fract(tree * .37 + floor(uTime / 9.) * .5))) * (.35 + .9 * smoothstep(.2, .8, .5 + .5 * sin(uTime * 1.9 - high * .22 + tree)));
    return mix(own, hue * power * beat, uShow_) * uNight_;
  }`;
const uniforms = { uNight_: LIT.night, uShow_: LIT.show, uTime: U.uTime, uPx: U.uPx };

let made: THREE.MeshLambertMaterial | null = null, sparks: THREE.ShaderMaterial | null = null;
function material() {
  if (made) return made;
  const m = made = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.35, emissive: '#ffffff' });
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'), t = new THREE.CanvasTexture(c);
    paint(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; m.map = t;
  }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uPx;${SHOW}`).replace('#include <begin_vertex>', `#include <begin_vertex>
      // Thin rods never get thinner than about half a pixel, or they would flicker. Far away the thinnest go, or a crown of twigs would close up into one shape
      if (aCode.z > 0.) { float least = uPx * distance((modelMatrix * vec4(position, 1.)).xyz, cameraPosition) * .3; transformed += normal * (max(least, aCode.z) * (aCode.z < .09 ? 1. - smoothstep(1.8, 3., least / aCode.z) : 1.) - aCode.z); }
      vShine = shine(aLamp, aCode, position.y);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vShine;').replace('#include <emissivemap_fragment>', `#ifdef USE_MAP
      totalEmissiveRadiance = vShine * sampledDiffuseColor.rgb;
      #else
      totalEmissiveRadiance = vShine;
      #endif`);
  };
  m.customProgramCacheKey = () => 'lit';
  return m;
}
function sparkMaterial() {
  return sparks ??= new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { ...uniforms, uRatio: { value: 1 } },
    vertexShader: /* glsl */ `uniform float uPx, uRatio; varying vec3 vHue; ${SHOW}
      void main(){
        vec4 p = viewMatrix * modelMatrix * vec4(position, 1.); float d = max(length(p.xyz), .1); p.xyz *= 1. - min(.3, .6 / d); gl_Position = projectionMatrix * p;
        float wide = aCode.z / (uPx * d); gl_PointSize = clamp(wide, 4.5, 90.) * uRatio;
        vHue = shine(aLamp, aCode, position.y) * min(1., .45 + wide / 9.) * exp(-d / 2600.); if (uNight_ < .02) gl_Position = vec4(2., 2., 2., 1.);
      }`,
    fragmentShader: /* glsl */ `varying vec3 vHue;
      void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; float core = exp(-r * r * 26.); gl_FragColor = vec4(mix(vHue, vec3(max(vHue.r, max(vHue.g, vHue.b))), core * .55) * (core * 1.5 + exp(-r * 5.) * .55 * (1. - r)), 1.); }`,
  });
}
/** Points are measured in the pixels of the screen, not of the page. */
export const sparkRatio = (ratio: number) => { if (sparks) sparks.uniforms.uRatio.value = ratio; };

export type P3 = readonly [number, number, number];
/** The light a corner gives off after dark: its colour and how strong, up to 5. */
export interface Shine { hue: string; power: number; kind?: number; code?: number }
const tint = new THREE.Color();
const bytes = (hex: string) => { tint.set(hex); return [tint.r * 255, tint.g * 255, tint.b * 255].map(Math.round); };
const DARK: Shine = { hue: '#000000', power: 0 };

/** Collects coloured shapes, each corner with its own light, into one mesh. */
export class Lit {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private l: number[] = []; private k: number[] = []; private u: number[] = []; private ix: number[] = [];
  private known = new Map<string, number[]>();
  private rgb(hex: string) { let v = this.known.get(hex); if (!v) this.known.set(hex, v = bytes(hex)); return v; }
  get triangles() { return this.ix.length / 3; }
  corner(p: P3, n: P3, color: string, s: Shine = DARK, u = 0.625, v = 0.375, thick = 0) {
    this.p.push(...p); this.n.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), 0); this.c.push(...this.rgb(color), 255);
    this.l.push(...this.rgb(s.hue), Math.min(255, Math.round(s.power * 50))); this.k.push(s.kind ?? 0, s.code ?? 0, thick); this.u.push(Math.round(u * 65535), Math.round(v * 65535));
    return this.p.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.ix.push(a, b, c); }
  /** Four corners in order round the face, first the lower left. `out` is where it looks. One light, or one for each corner. */
  quad(q: readonly P3[], out: P3, color: string, s: Shine | readonly Shine[] = DARK, cell: Cell = 'plain') {
    const [i, j] = CELL[cell], e = cell === 'plain' ? 0.4 : 0.012, l = (i + e) / N, r = (i + 1 - e) / N, t = 1 - (j + e) / N, b = 1 - (j + 1 - e) / N, d = Math.hypot(...out) || 1, n: P3 = [out[0] / d, out[1] / d, out[2] / d];
    const uv = [[l, b], [r, b], [r, t], [l, t]], [x, y, z] = [0, 1, 2].map((k) => this.corner(q[k], n, color, Array.isArray(s) ? s[k] : s as Shine, uv[k][0], uv[k][1])), w = this.corner(q[3], n, color, Array.isArray(s) ? s[3] : s as Shine, uv[3][0], uv[3][1]);
    // Corners run anticlockwise seen from outside, whichever way they came
    const f = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], g = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
    const same = (f[1] * g[2] - f[2] * g[1]) * out[0] + (f[2] * g[0] - f[0] * g[2]) * out[1] + (f[0] * g[1] - f[1] * g[0]) * out[2] > 0;
    if (same) this.ix.push(x, y, z, x, z, w); else this.ix.push(x, z, y, x, w, z);
    return this;
  }
  /** A ready shape in one colour. `shine` gives the light at a height. */
  add(g: THREE.BufferGeometry, color: string, shine: (y: number) => Shine) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, from = this.p.length / 3;
    for (let i = 0; i < p.count; i++) this.corner([p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)], color, shine(p.getY(i)));
    if (g.index) for (let i = 0; i < g.index.count; i++) this.ix.push(from + g.index.getX(i)); else for (let i = 0; i < p.count; i++) this.ix.push(from + i);
    return this;
  }
  /** A lit board with a name, `high` metres tall, its middle at `at`. */
  sign(name: Sign, at: P3, out: readonly [number, number], high: number, power = 1.1) {
    const i = Object.keys(SIGNS).indexOf(name), d = Math.hypot(...out), rx = out[1] / d, rz = -out[0] / d, w = (boardOf(name) * high) / 2, l = (2 + (i >> 3)) / N + 0.001, r = l + (boardOf(name) * LINE) / S - 0.002, t = 1 - (3 * C + (i % 8) * LINE + 1) / S, b = t - (LINE - 2) / S;
    const k = ([[-1, -1, l, b], [1, -1, r, b], [1, 1, r, t], [-1, 1, l, t]] as const).map(([p, q, u, v]) => this.corner([at[0] + rx * w * p, at[1] + (q * high) / 2, at[2] + rz * w * p], [out[0] / d, 0, out[1] / d], '#ffffff', { hue: '#ffffff', power }, u, v));
    this.ix.push(k[0], k[1], k[2], k[0], k[2], k[3]);
    return this;
  }
  /** A thin rod through some points, `r` its radius at each end. `shine` gives the light at each point. */
  rod(pts: readonly P3[], r0: number, r1: number, color: string, shine: (i: number) => Shine = () => DARK, sides = 3, closed = false) {
    const m = pts.length, at: number[][] = [];
    for (let i = 0; i < m; i++) {
      const a = pts[closed ? (i + m - 1) % m : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % m : Math.min(m - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, t = [(b[0] - a[0]) / d, (b[1] - a[1]) / d, (b[2] - a[2]) / d];
      const flat = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], s = [flat[1] * t[2] - flat[2] * t[1], flat[2] * t[0] - flat[0] * t[2], flat[0] * t[1] - flat[1] * t[0]], q = Math.hypot(s[0], s[1], s[2]) || 1, e = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]];
      const r = r0 + ((r1 - r0) * i) / Math.max(1, m - 1), light = shine(i);
      at.push(Array.from({ length: sides }, (_, k) => { const w = (k / sides) * Math.PI * 2, c = Math.cos(w) / q, f = Math.sin(w) / q, n: P3 = [s[0] * c + e[0] * f, s[1] * c + e[1] * f, s[2] * c + e[2] * f]; return this.corner([pts[i][0] + n[0] * r, pts[i][1] + n[1] * r, pts[i][2] + n[2] * r], n, color, light, 0.625, 0.375, r); }));
    }
    for (let i = 0; i < (closed ? m : m - 1); i++) for (let k = 0; k < sides; k++) { const a = at[i], b = at[(i + 1) % m], l = (k + 1) % sides; this.ix.push(a[k], a[l], b[l], a[k], b[l], b[k]); }
    return this;
  }
  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.c), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(this.u), 2, true)); g.setAttribute('aLamp', new THREE.BufferAttribute(new Uint8Array(this.l), 4, true)); g.setAttribute('aCode', new THREE.Float32BufferAttribute(this.k, 3)); g.setIndex(this.ix);
    return mesh(g, material());
  }
}
/** Small bare lamps with a glow round them, all in one draw call. */
export class Sparks {
  private p: number[] = []; private l: number[] = []; private k: number[] = [];
  /** `size` is how wide the glow is, in metres. */
  add(p: P3, s: Shine, size = 1.6) { this.p.push(...p); this.l.push(...bytes(s.hue), Math.min(255, Math.round(s.power * 50))); this.k.push(s.kind ?? 0, s.code ?? 0, size); return this; }
  points() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('aLamp', new THREE.BufferAttribute(new Uint8Array(this.l), 4, true)); g.setAttribute('aCode', new THREE.Float32BufferAttribute(this.k, 3));
    const o = new THREE.Points(g, sparkMaterial()); o.renderOrder = 19; return o;
  }
}
