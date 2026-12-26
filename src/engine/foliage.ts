import * as THREE from 'three';
import { mesh } from './landmark-kit';

/**
 * Plants for the hand-made landmarks: planted walls and clumps of leaves. One small sheet, painted here when it is first
 * needed. Its left half is a dense wall of leaves, its right half a loose clump cut out along its edge, a palm frond below.
 */
const S = 512;
function paint(c: HTMLCanvasElement) {
  c.width = c.height = S;
  const x = c.getContext('2d')!; let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const leaf = (px: number, py: number, long: number, wide: number, turn: number, light: number, tint?: string) => {
    x.save(); x.translate(px, py); x.rotate(turn);
    x.fillStyle = tint ?? `hsl(${88 + rnd() * 26}, ${26 + rnd() * 22}%, ${light}%)`;
    x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(long * 0.45, -wide, long, 0); x.quadraticCurveTo(long * 0.45, wide, 0, 0); x.fill();
    x.strokeStyle = `rgba(255,255,230,.16)`; x.lineWidth = 1; x.beginPath(); x.moveTo(1, 0); x.lineTo(long * 0.9, 0); x.stroke(); x.restore();
  };
  // The wall: dark behind, then layer over layer, lighter towards the front. Wrapped so that it repeats
  x.fillStyle = '#26331f'; x.fillRect(0, 0, S / 2, S);
  x.save(); x.beginPath(); x.rect(0, 0, S / 2, S); x.clip();
  for (let i = 0; i < 2300; i++) {
    const k = i / 2300, px = rnd() * S / 2, py = rnd() * S, long = 13 + rnd() * 20, turn = Math.PI / 2 + (rnd() - 0.5) * 2.6, bloom = k > 0.6 && rnd() < 0.05 ? ['#b8465f', '#c9803a', '#d9c05a', '#a3568f'][Math.floor(rnd() * 4)] : undefined;
    const light = 24 + k * 30 + rnd() * 8, s0 = seed;
    for (const dx of [-S / 2, 0, S / 2]) for (const dy of [-S, 0, S]) if (px + dx > -40 && px + dx < S / 2 + 40 && py + dy > -40 && py + dy < S + 40) { seed = s0; leaf(px + dx, py + dy, long, long * 0.3, turn, light, bloom); }
  }
  x.restore();
  // The clump. A solid heart keeps it from thinning out in the distance
  const m = S * 0.75, n = S * 0.25;
  x.fillStyle = '#2f4025'; x.beginPath(); x.arc(m, n, 84, 0, 7); x.fill();
  for (let i = 0; i < 620; i++) { const k = i / 620, a = rnd() * 6.283, r = Math.sqrt(rnd()) * 100 * (1 - k * 0.15); leaf(m + Math.cos(a) * r, n + Math.sin(a) * r, 16 + rnd() * 12, 6, a + (rnd() - 0.5) * 1.8, 26 + k * 28 - (Math.sin(a) * r) / 9); }
  // A palm frond, root at the bottom
  x.strokeStyle = '#8b8f52'; x.lineWidth = 5; x.beginPath(); x.moveTo(m, S - 2); x.lineTo(m, S / 2 + 14); x.stroke();
  for (let i = 0; i < 46; i++) { const k = i / 46, y = S - 14 - k * 225, long = 104 * Math.sin(0.35 + k * 2.55); for (const s of [-1, 1]) leaf(m, y, long, 6.5, s > 0 ? -0.45 - k * 0.5 : Math.PI + 0.45 + k * 0.5, 30 + rnd() * 18); }
}
let leaves: THREE.MeshLambertMaterial | null = null;
function material() {
  if (leaves) return leaves;
  leaves = new THREE.MeshLambertMaterial({ vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide, emissive: '#fff0d2', emissiveIntensity: 0 });
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'), t = new THREE.CanvasTexture(c);
    paint(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    leaves.map = leaves.emissiveMap = t;
  }
  return leaves;
}
/** Planted places are lit from below after dark. */
export const lightLeaves = (night: number) => { if (leaves) leaves.emissiveIntensity = night * 0.3; };

type P = readonly [number, number, number];
const WALL = [0, 0, 0.5, 1], CLUMP = [0.5, 0.5, 1, 1], FROND = [0.5, 0, 1, 0.5], E = 1.5 / S;
export class Foliage {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private u: number[] = [];
  private tint = new THREE.Color();
  get size() { return this.p.length / 9; }
  /** Corners in order round the quad, with their normals. */
  private quad(q: P[], n: P[], [l, b, r, t]: number[], color: string, dark = 1) {
    this.tint.set(color);
    const uv = [[l + E, b + E], [r - E, b + E], [r - E, t - E], [l + E, t - E]];
    for (const i of [0, 1, 2, 0, 2, 3]) { const k = i < 2 ? dark : 1; this.p.push(...q[i]); this.n.push(...n[i]); this.u.push(...uv[i]); this.c.push(this.tint.r * k, this.tint.g * k, this.tint.b * k); }
  }
  /** A planted drum: [radius, height] pairs from the bottom up. */
  drum(x: number, z: number, steps: number[][], sides: number, tint: (i: number, k: number) => string) {
    for (let k = 0; k + 1 < steps.length; k++) for (let i = 0; i < sides; i++) {
      const at = (j: number, s: number): P => { const a = (j / sides) * Math.PI * 2; return [x + Math.cos(a) * steps[s][0], steps[s][1], z + Math.sin(a) * steps[s][0]]; };
      const out = (j: number): P => { const a = (j / sides) * Math.PI * 2; return [Math.cos(a), 0.15, Math.sin(a)]; };
      this.quad([at(i + 1, k), at(i, k), at(i, k + 1), at(i + 1, k + 1)], [out(i + 1), out(i), out(i), out(i + 1)], WALL, tint(i, k));
    }
    return this;
  }
  /** A planted wall along a line of points on the ground plan. */
  wall(line: readonly (readonly [number, number])[], y0: number, y1: number, out: number, tint: (i: number) => string) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n: P = [((b[1] - a[1]) / d) * out, 0.2, (-(b[0] - a[0]) / d) * out];
      this.quad([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [n, n, n, n], WALL, tint(i));
    }
    return this;
  }
  /** A bush: `cards` pictures standing through each other, lit as one round shape. */
  clump(x: number, y: number, z: number, r: number, turn: number, color: string, cards = 3) {
    for (let i = 0; i < cards; i++) {
      const a = turn + (i / cards) * Math.PI, c = Math.cos(a) * r, s = Math.sin(a) * r, h = r * 0.95, lean = Math.sin(a * 3) * r * 0.25;
      const q: P[] = [[x - c + lean * s / r, y - h, z - s], [x + c + lean * s / r, y - h, z + s], [x + c, y + h, z + s], [x - c, y + h, z - s]];
      this.quad(q, q.map(([px, py, pz]) => { const v = [px - x, (py - y) * 0.6 + r * 0.75, pz - z], d = Math.hypot(...v); return [v[0] / d, v[1] / d, v[2] / d] as P; }), CLUMP, color, 0.62);
    }
    return this;
  }
  /** A palm's crown, without its stem. */
  palm(x: number, y: number, z: number, r: number, turn: number, color: string, fronds = 9) {
    for (let i = 0; i < fronds; i++) {
      const a = turn + (i / fronds) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), w = r * 0.24, up = r * (0.34 + 0.2 * (i % 3)), at = (f: number, h: number, k: number): P => [x + c * r * f - s * w * k, y + h, z + s * r * f + c * w * k], n: P = [c * 0.3, 0.9, s * 0.3], m: P = [c * 0.7, 0.6, s * 0.7];
      const [l, b, q, t] = FROND, half = (b + t) / 2;
      this.quad([at(0, 0, -1), at(0, 0, 1), at(0.55, up, 1), at(0.55, up, -1)], [n, n, n, n], [l, b, q, half], color, 0.7);
      this.quad([at(0.55, up, -1), at(0.55, up, 1), at(1, up * 0.35, 1), at(1, up * 0.35, -1)], [n, n, m, m], [l, half, q, t], color);
    }
    return this;
  }
  mesh() {
    const g = new THREE.BufferGeometry(), f = (a: number[], k: number) => new THREE.Float32BufferAttribute(a, k);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('uv', f(this.u, 2));
    return mesh(g, material());
  }
}
/** Greens that differ a little from plant to plant. */
export const GREENS = ['#ffffff', '#e4f0cf', '#cfe0b8', '#f2f0c8', '#bcd3b4', '#dfe9d8'];
