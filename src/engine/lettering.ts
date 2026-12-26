import * as THREE from 'three';
import { mesh } from './landmark-kit';

/** Plain lettering for the names on the hand-made landmarks: one small sheet, painted when the first name is wanted. No logos. */
const NAMES = ['MARINA BAY SANDS', 'THE SHOPPES', 'THEATRE', 'ARTSCIENCE MUSEUM', 'ESPLANADE', 'THE FULLERTON HOTEL', 'SINGAPORE FLYER', 'JEWEL', 'UNIVERSAL STUDIOS', 'SINGAPORE', 'RESORTS WORLD SENTOSA', 'SENTOSA', 'SKYHELIX', 'PALAWAN BEACH', 'FORT SILOSO', 'HYDROELECTRIC PLANT', 'JURASSIC PARK RAPIDS ADVENTURE', 'HAW PAR VILLA'];
const W = 1024, H = 64, wide = NAMES.map((n) => n.length * 40);
let sheet: THREE.MeshLambertMaterial | null = null;
function material() {
  if (sheet) return sheet;
  sheet = new THREE.MeshLambertMaterial({ vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: 0.35 });
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'), x = (c.width = W, c.height = H * NAMES.length, c.getContext('2d')!), t = new THREE.CanvasTexture(c);
    x.fillStyle = '#fff'; x.font = `600 58px "Helvetica Neue", Arial, sans-serif`; x.textBaseline = 'middle';
    NAMES.forEach((n, i) => { wide[i] = Math.min(W - 8, x.measureText(n).width); x.fillText(n, 4, H * (i + 0.5) + 4, W - 8); });
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    sheet.map = sheet.emissiveMap = t;
  }
  return sheet;
}
export const lightLetters = (night: number) => { if (sheet) sheet.emissiveIntensity = 0.35 + night * 0.6; };

type P = readonly [number, number, number];
export class Lettering {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private u: number[] = [];
  /** `name` centred on `at`, with capitals about `high` metres tall, read by someone it faces: `out` points at them on the ground plan. */
  add(name: string, at: P, out: readonly [number, number], high: number, color = '#ffffff') {
    material();
    const i = NAMES.indexOf(name), tint = new THREE.Color(color); if (i < 0) throw new Error(`no lettering for ${name}`);
    const tall = high / 0.66, half = (tall * wide[i]) / H / 2, d = Math.hypot(...out), rx = out[1] / d, rz = -out[0] / d;
    const u1 = (wide[i] + 8) / W, v0 = 1 - (i + 1) / NAMES.length, v1 = 1 - i / NAMES.length, q = [[-1, -1, 0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, 0, v1]];
    for (const k of [0, 1, 2, 0, 2, 3]) { const [s, t, a, b] = q[k]; this.p.push(at[0] + rx * half * s, at[1] + (tall / 2) * t, at[2] + rz * half * s); this.n.push(out[0] / d, 0, out[1] / d); this.u.push(a, b); this.c.push(tint.r, tint.g, tint.b); }
    return this;
  }
  /** `name` running round an upright cylinder, read from outside, its middle at angle `turn` from +x. */
  wrap(name: string, r: number, y: number, high: number, turn: number, color = '#f4f5f6') {
    material();
    const i = NAMES.indexOf(name), tall = high / 0.66, long = (tall * wide[i]) / H, N = 16, tint = new THREE.Color(color), v0 = 1 - (i + 1) / NAMES.length, v1 = 1 - i / NAMES.length;
    for (let j = 0; j < N; j++) for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const f = (j + s) / N, a = turn - ((f - 0.5) * long) / r;
      this.p.push(Math.cos(a) * r, y + tall * (t - 0.5), Math.sin(a) * r); this.n.push(Math.cos(a), 0, Math.sin(a)); this.u.push((f * (wide[i] + 8)) / W, t ? v1 : v0); this.c.push(tint.r, tint.g, tint.b);
    }
    return this;
  }
  mesh() {
    const g = new THREE.BufferGeometry(), f = (a: number[], k: number) => new THREE.Float32BufferAttribute(a, k);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('uv', f(this.u, 2));
    const o = mesh(g, material()); o.castShadow = false; return o;
  }
}
