/** Colours and small helpers shared by everything on the title screen. */
export type Sky = 'day' | 'dusk' | 'night';
export type RGB = [number, number, number];
export interface Palette {
  top: RGB; mid: RGB; low: RGB; glow: RGB; glowA: number; cloud: RGB; shade: RGB; cloudA: number; stars: number;
  water: RGB; deep: RGB; far: RGB; near: RGB; warm: RGB; edge: number; lit: number; tree: RGB; tree2: RGB; white: RGB; steel: RGB;
  path: RGB; line: RGB; verge: RGB; verge2: RGB; rail: RGB; lamp: number;
}
const h = (s: string): RGB => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as RGB;
export const P: Record<Sky, Palette> = {
  day: {
    top: h('#1f8fb0'), mid: h('#6cc3cc'), low: h('#d8f0de'), glow: h('#fffbe0'), glowA: 0.5, cloud: h('#ffffff'), shade: h('#a9d9de'), cloudA: 0.95, stars: 0,
    water: h('#7fcdcb'), deep: h('#1f8c98'), far: h('#a5d3d4'), near: h('#4d8f9f'), warm: h('#d9cdb2'), edge: 0.12, lit: 0, tree: h('#2f7d55'), tree2: h('#4c9c5f'), white: h('#fbfaf2'), steel: h('#7fb4bf'),
    path: h('#d9cbb0'), line: h('#fff8e6'), verge: h('#3f9a5b'), verge2: h('#23704a'), rail: h('#f7f5ea'), lamp: 0,
  },
  dusk: {
    top: h('#35276b'), mid: h('#b8407f'), low: h('#ffab5c'), glow: h('#ffd27a'), glowA: 0.6, cloud: h('#ff9f86'), shade: h('#8d3f83'), cloudA: 0.85, stars: 0.25,
    water: h('#f08d6b'), deep: h('#42286b'), far: h('#c76a86'), near: h('#4f2c68'), warm: h('#82406f'), edge: 0.1, lit: 0.5, tree: h('#2e2450'), tree2: h('#43305f'), white: h('#f3b9a4'), steel: h('#8d5688'),
    path: h('#8a5a78'), line: h('#ffd7ad'), verge: h('#3a2d5c'), verge2: h('#281f48'), rail: h('#e9a79b'), lamp: 1,
  },
  night: {
    top: h('#070d26'), mid: h('#12305a'), low: h('#2c6f86'), glow: h('#ff7a5c'), glowA: 0.42, cloud: h('#31598a'), shade: h('#142c52'), cloudA: 0.5, stars: 1,
    water: h('#1f5a78'), deep: h('#08142f'), far: h('#23577a'), near: h('#0f2545'), warm: h('#1a2f50'), edge: 0.08, lit: 1, tree: h('#0c2a33'), tree2: h('#123a3f'), white: h('#a9c2d2'), steel: h('#2f5f80'),
    path: h('#33415f'), line: h('#c9c4a8'), verge: h('#113138'), verge2: h('#0a2029'), rail: h('#7d93aa'), lamp: 1,
  },
};
export const css = (c: RGB, a = 1) => `rgb(${c[0] | 0} ${c[1] | 0} ${c[2] | 0} / ${a})`;
export const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const blend = (a: Palette, b: Palette, k: number) =>
  Object.fromEntries(Object.entries(a).map(([n, v]) => { const w = b[n as keyof Palette]; return [n, Array.isArray(v) ? mix(v as RGB, w as RGB, k) : v + ((w as number) - v) * k]; })) as unknown as Palette;
export const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const TAU = Math.PI * 2;
export type Ctx = CanvasRenderingContext2D;
export const line = (c: Ctx, w: number, s: string, ...q: number[]) => { c.lineWidth = w; c.strokeStyle = s; c.beginPath(); c.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 2) c.lineTo(q[i], q[i + 1]); c.stroke(); };
export const fill = (c: Ctx, s: string, d: string) => { c.fillStyle = s; c.fill(new Path2D(d)); };
export const disc = (c: Ctx, s: string, x: number, y: number, r: number, ry = r) => { c.fillStyle = s; c.beginPath(); c.ellipse(x, y, r, ry, 0, 0, TAU); c.fill(); };
/** Two-bone joint: where the knee or elbow goes. */
export const joint = (ax: number, ay: number, bx: number, by: number, l1: number, l2: number, side: number): [number, number] => {
  const d = Math.min(Math.hypot(bx - ax, by - ay), l1 + l2 - 0.001), k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), o = Math.sqrt(Math.max(0, l1 * l1 - k * k)) * side, dx = (bx - ax) / d, dy = (by - ay) / d;
  return [ax + dx * k - dy * o, ay + dy * k + dx * o];
};
