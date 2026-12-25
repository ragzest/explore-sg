import type { Station } from './index';
import type { Faces } from './shapes';

type P3 = [number, number, number];
const STEP = 8, BAY = 4;                       // metres between the points of the axis, and between columns
const TILE = '#cfcabd', PALE = '#e3e0d7', FRAME = '#59656a', DARK = '#23292c', STEEL = '#aeb5b7';
/** Shop fronts in a station: awning colour and the tone of what is on the shelves. No real shop is meant. */
const SHOPS: [string, string][] = [['#b4472f', '#d9b98c'], ['#2f6d55', '#cfc7a4'], ['#d09a2c', '#d8c6a8'], ['#355f8c', '#c4ccd0']];

/** The ticket hall as seen from the street: columns, open bays, shops, and inside the gates, machines and stairs up to the platform. */
export function hall(t: Station, ground: (x: number, y: number) => number, under: number, f: Faces, g: Faces, sign: (at: [number, number], along: [number, number], half: number, h: number) => void) {
  const m = t.axis.length >> 1, mid = t.light ? 1 : 3, inset = t.light ? 0.5 : 1.6, over = t.hall === 2, half = mid * STEP;
  /** `s` metres along from the middle, `o` metres in from the edge: positive from the low side, and `far` from the other. */
  const at = (s: number, o: number, h: number, far = false): P3 => {
    const v = m + s / STEP, i = Math.min(t.axis.length - 2, Math.max(0, Math.floor(v))), k = v - i, mix = (a: number[]) => a[i] + (a[i + 1] - a[i]) * k;
    const w = far ? mix(t.hi) - inset - o : mix(t.lo) + inset + o;
    const c = (q: 0 | 1) => t.axis[i][q] + (t.axis[i + 1][q] - t.axis[i][q]) * k + (t.across[i][q] + (t.across[i + 1][q] - t.across[i][q]) * k) * w;
    return [c(0), h, c(1)];
  };
  const wide = Math.min(...[-mid, 0, mid].map((k) => t.hi[m + k] - t.lo[m + k])) - 2 * inset, d = t.across[m], run: [number, number] = [d[1], -d[0]];
  const low = ground(...t.axis[m]), corners = [-half, 0, half].flatMap((s) => [at(s, 0, 0), at(s, 0, 0, true)]).map((q) => ground(q[0], q[2]));
  const F = over ? low + 5.15 : Math.max(...corners) + 0.12, base = low + 5, top = Math.min(under - 0.3, F + (over ? 3 : 3.7));
  const box = (s: number, o: number, a: number, b: number, h0: number, h1: number, lid = true) => { const q = at(s, o, 0); f.box(q[0], q[2], run[0], run[1], a, b, h0, h1, lid); };
  const flat = (h: number, o0 = 0, s0 = -half, s1 = half, o1?: number) => { for (let s = s0; s < s1 - 0.01; s += STEP) { const e = Math.min(s1, s + STEP); f.quad(at(s, o0, h), at(e, o0, h), o1 === undefined ? at(e, o0, h, true) : at(e, o1, h), o1 === undefined ? at(s, o0, h, true) : at(s, o1, h)); } };

  if (over) { f.paint('#c9c6be'); flat(base); }
  f.paint('#b3aea2', 0.3); flat(F);
  f.paint('#e9e8e2', 0.5); flat(top - 0.02, 0.1);
  f.paint('#fff6e2', 1.3); for (const o of [0.2, 0.5, 0.8]) flat(top - 0.05, wide * o - 0.09, -half + 1, half - 1, wide * o + 0.09);

  // The four sides, a bay at a time. `u` runs along a side, `n` points out of the hall
  const side = (p: (u: number, h: number) => P3, count: number, kind: (k: number) => number) => {
    for (let k = 0; k < count; k++) {
      const a = p(k / count, 0), b = p((k + 1) / count, 0), l = Math.hypot(b[0] - a[0], b[2] - a[2]), x: [number, number] = [(b[0] - a[0]) / l, (b[2] - a[2]) / l], n = [x[1], -x[0]];
      const q = (s: number, h: number, out = 0): P3 => [a[0] + x[0] * s + n[0] * out, h, a[2] + x[1] * s + n[1] * out];
      const pane = (s0: number, s1: number, h0: number, h1: number, out = 0, to = f) => to.quad(q(s0, h0, out), q(s1, h0, out), q(s1, h1, out), q(s0, h1, out));
      const bar = (s: number, h0: number, h1: number, w: number, out = 0) => { const c = q(s, 0, out); f.box(c[0], c[2], x[0], x[1], w, w, h0, h1, false); };
      // Down to the ground and no deeper, or it shows through the pavement
      const [ga, gb] = over ? [base, base] : [ground(a[0], a[2]) - 0.05, ground(b[0], b[2]) - 0.05];
      f.paint('#6f7371', 0.03); f.quad(q(0, ga), q(l, gb), q(l, F), q(0, F)); if (kind(k) > 1) pane(0.28, l, F, F + 0.45, 0.04);
      // Above the openings: a beam, louvres for the plant rooms, and a tiled band up to the platform
      f.paint(PALE, 0.08); pane(0, l, top - 0.35, top + 0.35, 0.12); f.paint(TILE, 0.05);
      const rest = under - top - 0.35;
      if (rest > 2.4) {
        const v0 = top + 0.95, v1 = Math.min(under - 0.5, v0 + 2.2);
        pane(0, l, top + 0.35, v0); pane(0, l, v1, under); f.paint('#6d7576', 0.04); pane(0.3, l - 0.3, v0, v1, -0.14);
        f.paint('#b9bab3', 0.04); for (let h = v0 + 0.1; h < v1 - 0.1; h += 0.3) f.quad(q(0.3, h, 0.02), q(l - 0.3, h, 0.02), q(l - 0.3, h + 0.2, -0.12), q(0.3, h + 0.2, -0.12));
      } else pane(0, l, top + 0.35, under);
      f.paint(PALE, 0.1); bar(0, ga, under, 0.28, 0.04);
      const what = kind(k), foot = q(l / 2, 0, 1), rise = F - ground(foot[0], foot[2]);
      if (!what && !over && rise > 0.2) {
        // Steps down to the ground, where it lies lower than the floor
        const n = Math.min(12, Math.ceil(rise / 0.17));
        f.paint('#bdb8ac', 0.05); for (let i = 0; i < n; i++) { const h = F - (rise * i) / n, z = i * 0.3; f.quad(q(0.28, h, z), q(l - 0.28, h, z), q(l - 0.28, h, z + 0.3), q(0.28, h, z + 0.3)); pane(0.28, l - 0.28, h - rise / n, h, z + 0.3); }
        for (const e of [0.28, l - 0.28]) f.quad(q(e, F), q(e, F, 0.3), q(e, F - rise, n * 0.3), q(e, F - rise));
      }
      if (what === 1) {
        // Glass in a frame
        pane(0.28, l, F + 0.05, top - 0.35, 0, g); f.paint(FRAME, 0.05); for (const s of [l / 3, (2 * l) / 3]) bar(s, F, top - 0.35, 0.04); pane(0.28, l, F, F + 0.18, 0.03); pane(0.28, l, F + 2.35, F + 2.43, 0.03);
      } else if (what === 2) {
        const [awning, goods] = SHOPS[(k + count) % SHOPS.length];
        f.paint('#efe9dc', 0.75); pane(0.28, l, F, top - 0.35, -2.4); f.paint(goods, 0.7); for (const h of [0.35, 0.95, 1.55]) pane(0.6, l - 0.4, F + h, F + h + 0.38, -2.32);
        f.paint(TILE, 0.1); for (const s of [0.28, l]) f.quad(q(s, F), q(s, F, -2.4), q(s, top, -2.4), q(s, top));
        f.paint('#8a6d4d', 0.35); pane(0.9, l - 0.9, F, F + 1, -0.5); f.quad(q(0.9, F + 1, -0.5), q(l - 0.9, F + 1, -0.5), q(l - 0.9, F + 1, -1.1), q(0.9, F + 1, -1.1));
        f.paint(awning, 0.8); pane(0.28, l, F + 2.55, top - 0.35, 0.05);
      } else if (what === 3) {
        f.paint(TILE, 0.05); pane(0.28, l, F, top - 0.35, -0.05); f.paint('#8f989a', 0.05); pane(l / 2 - 0.95, l / 2 + 0.95, F, F + 2.2, 0); f.paint(DARK); pane(l / 2 - 0.02, l / 2 + 0.02, F, F + 2.2, 0.02);
      }
    }
    const c = p(1, 0); f.paint(PALE, 0.1).box(c[0], c[2], run[0], run[1], 0.28, 0.28, over ? base : ground(c[0], c[2]) - 0.05, under, false);
  };
  const bays = Math.round((2 * half) / BAY), ends = Math.max(2, Math.round(wide / BAY));
  // An open way through at both ends of the paid area, shops and rooms along its middle
  const plan = (k: number) => over ? 1 : t.light ? [0, 1, 1, 0][k] ?? 1 : [0, 0, 1, 2, 2, 3, 3, 2, 2, 1, 0, 0][k] ?? 1;
  side((u, h) => at(-half + 2 * half * u, 0, h), bays, plan);
  side((u, h) => at(half - 2 * half * u, 0, h, true), bays, plan);
  const end = (s: number, back: boolean) => (u: number, h: number): P3 => { const a = at(s, 0, h), b = at(s, 0, h, true), v = back ? 1 - u : u; return [a[0] + (b[0] - a[0]) * v, h, a[2] + (b[2] - a[2]) * v]; };
  side(end(half, false), ends, () => (over ? 1 : 0)); side(end(-half, true), ends, () => (over ? 1 : 0));
  // The name over the way in at both ends
  if (!over) for (const e of [-1, 1]) { const a = at(e * (half + 0.42), wide / 2, 0), n = t.across[m]; sign([a[0], a[2]], [n[0] * e, n[1] * e], t.light ? 1.6 : 3, top - 0.35); }

  // Inside: a core with rooms, escalators that climb from both ends of it, gates in front of them, and ticket machines
  if (t.light || wide < 9) return;
  const c = wide / 2, core = 6;
  f.paint(TILE, 0.35); box(0, c, core, 2.2, F, top, false); f.paint('#4d6f73', 0.7); for (const o of [-2.24, 2.24]) box(0, c + o, core - 1.5, 0.03, F + 1, F + 2.5, false);
  for (const e of [-1, 1]) {
    const s0 = e * (core + 8), s1 = e * core;
    for (const [o, w, tone] of [[-1.5, 0.55, '#5b6265'], [1.5, 0.55, '#5b6265'], [0, 0.8, '#a39d90']] as const) {
      for (let i = 0, n = 18; i < n; i++) {
        const [a, b] = [i / n, (i + 1) / n].map((v) => s0 + (s1 - s0) * v), [h, up] = [i / n, (i + 1) / n].map((v) => F + (top - F) * v), l = c + o - w, r = c + o + w;
        f.paint(tone, 0.12); f.quad(at(a, l, h), at(a, r, h), at(a, r, up), at(a, l, up)); f.paint(tone, 0.45); f.quad(at(a, l, up), at(a, r, up), at(b, r, up), at(b, l, up));
      }
      f.paint(STEEL, 0.3); for (const r of [-w, w]) f.quad(at(s0, c + o + r, F), at(s1, c + o + r, top - 0.05), at(s1 + e, c + o + r, top - 0.05), at(s0, c + o + r, F + 0.95));
    }
    const line = e * (core + 10.5);
    f.paint('#c3c8c9', 0.35); for (let o = 1.6; o < wide - 1.5; o += 0.95) box(line, o, 0.85, 0.12, F, F + 1.02);
    f.paint('#3fbf6b', 1.3); for (let o = 1.6; o < wide - 1.5; o += 1.9) box(line, o, 0.88, 0.06, F + 0.82, F + 0.9);
    f.paint('#d8dcdc', 0.3); box(e * (half - 4), 0.7, 1.6, 0.35, F, F + 1.9); f.paint('#5fa3c9', 1.2); for (const x of [-0.9, 0, 0.9]) { const q = at(e * (half - 4) + x, 1.07, 0); f.box(q[0], q[2], run[0], run[1], 0.26, 0.02, F + 1.15, F + 1.55, false); }
  }
}
