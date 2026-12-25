import earcut from 'earcut';
import * as THREE from 'three';
import { Builder, built, type Uv } from '../build';
import type { Sections } from '../../data/schema';
import type { Open, Spot } from '../types';

/**
 * Building sites. A frame is a stack of floors on columns around a dark core: finished walls at the bottom, open floors
 * above, safety nets round the top. The cores are always there, so unfinished towers show on the skyline.
 */
const FRAME = 0, HOARDING = 1, CRANE = 2, FLOOR = 3.3, UNIT = 0.025, INSET = 1.7, FENCE = 2.7, PIECE = 6000;
type P2 = [number, number];
type P3 = [number, number, number];

// ---- one picture: plain white in the corner, concrete, a precast wall with a window, a net, painted fence panels
const W = 1024, H = 1024;
const at = (x: number, y: number, w: number, h: number): Uv => [(x + 2) / W, 1 - (y + h - 2) / H, (x + w - 2) / W, 1 - (y + 2) / H];
const CONCRETE = at(0, 0, 256, 256), PRECAST = [at(256, 0, 256, 256), at(512, 0, 256, 256)], NET = at(768, 0, 256, 256), PANEL = at(0, 256, 1024, 160), WALLS = at(512, 512, 512, 512); // sixteen wall panels, for frames further away

function noise(x: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, depth: number) {
  const d = x.getImageData(x0, y0, w, h);
  let seed = x0 * 7 + y0 + 1;
  for (let i = 0; i < d.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const k = (seed / 2147483647 - 0.5) * depth;
    for (let c = 0; c < 3; c++) d.data[i + c] += k;
  }
  x.putImageData(d, x0, y0);
}
function concrete(x: CanvasRenderingContext2D, x0: number, w: number) {
  x.fillStyle = '#bdbab2'; x.fillRect(x0, 0, w, 256);
  for (let i = 0; i < 26; i++) { // pours, damp patches and streaks
    x.fillStyle = i % 3 ? 'rgba(70,68,62,.05)' : 'rgba(255,255,250,.07)';
    x.fillRect(x0 + ((i * 71) % w), (i * 37) % 200, 6 + ((i * 29) % 70), 30 + ((i * 53) % 120));
  }
}
function paint() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  concrete(x, 0, 256);
  x.strokeStyle = 'rgba(60,58,52,.35)'; x.lineWidth = 1.5;
  for (const k of [64, 128, 192]) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k, 256); x.stroke(); }
  x.fillStyle = 'rgba(50,48,44,.5)';
  for (let i = 0; i < 16; i++) { x.beginPath(); x.arc(32 + (i % 4) * 64, 40 + (i >> 2) * 60, 2.2, 0, 7); x.fill(); } // tie holes
  // Precast panels: primed, with the window in or still a hole
  for (const k of [0, 1]) {
    const o = 256 + k * 256;
    concrete(x, o, 256);
    x.fillStyle = 'rgba(245,243,236,.55)'; x.fillRect(o, 0, 256, 256);
    x.fillStyle = '#8b8880'; x.fillRect(o, 0, 3, 256); x.fillRect(o, 252, 256, 4);
    x.fillStyle = '#77746c'; x.fillRect(o + 46, 56, 164, 124);
    x.fillStyle = k ? '#20262a' : '#3b4a50'; x.fillRect(o + 52, 64, 152, 114);
    if (!k) { x.fillStyle = '#6d8088'; x.fillRect(o + 52, 64, 152, 30); x.fillStyle = '#d9dad6'; for (const v of [52, 125, 200]) x.fillRect(o + v, 64, 5, 114); x.fillRect(o + 52, 64, 152, 5); }
  }
  // Shade net, tinted by the site's colour
  x.fillStyle = '#e4e4e0'; x.fillRect(768, 0, 256, 256);
  x.strokeStyle = 'rgba(0,0,0,.2)'; x.lineWidth = 1;
  for (let k = 0; k < 256; k += 8) { x.beginPath(); x.moveTo(768 + k, 0); x.lineTo(768 + k, 256); x.moveTo(768, k); x.lineTo(1024, k); x.stroke(); }
  x.fillStyle = 'rgba(40,40,36,.55)'; for (const k of [0, 126, 252]) { x.fillRect(768 + k, 0, 4, 256); x.fillRect(768, k, 256, 4); }
  // Fence: ribbed steel sheets with posts, a kick board, and safety boards without any company's name
  for (let k = 0; k < W; k++) { const v = 226 + 18 * Math.sin((k / 9) * Math.PI); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(k, 256, 1, 160); }
  x.fillStyle = 'rgba(0,0,0,.28)'; for (let k = 0; k < W; k += 170) x.fillRect(k, 256, 4, 160);
  x.fillStyle = 'rgba(70,60,45,.35)'; x.fillRect(0, 398, W, 18);
  x.fillStyle = '#fff'; x.fillRect(196, 296, 118, 70); x.fillRect(706, 296, 118, 70);
  x.fillStyle = '#1b7a3e'; x.fillRect(196, 296, 118, 24); x.fillStyle = '#c8281e'; x.fillRect(706, 296, 118, 24);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 17px "Bricolage Grotesque Variable", Arial, sans-serif';
  x.fillStyle = '#fff'; x.fillText('SAFETY FIRST', 255, 309); x.fillText('DANGER', 765, 309);
  x.fillStyle = '#222'; x.font = '600 14px "Bricolage Grotesque Variable", Arial, sans-serif';
  x.fillText('Wear your helmet', 255, 334); x.fillText('and safety shoes', 255, 351); x.fillText('Construction site', 765, 334); x.fillText('Keep out', 765, 351);
  noise(x, 0, 0, 768, 256, 16);
  for (let i = 0; i < 16; i++) x.drawImage(c, 256, 0, 256, 256, 512 + (i % 4) * 128, 512 + (i >> 2) * 128, 128, 128);
  x.fillStyle = '#fff'; x.fillRect(0, H - 12, 12, 12);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** What shows between the floors from far away: one floor, repeated up the core. */
function storeys() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 32;
  const x = c.getContext('2d')!;
  x.fillStyle = '#55534e'; x.fillRect(0, 0, 64, 32);
  x.fillStyle = '#a9a69e'; x.fillRect(0, 0, 64, 5); x.fillRect(0, 0, 7, 32);
  x.fillStyle = '#6d6a63'; x.fillRect(30, 5, 14, 27);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

const NETS = ['#3f8f5b', '#3f77ad', '#5f9d74', '#8f9499', '#2f6e9c'], FENCES = ['#e9ebea', '#5f9f78', '#e6e4da', '#6f9dc0', '#dfe5e8', '#cfd8d0'], STEEL = ['#d9a521', '#c6402c', '#e2e3df', '#d9a521'];

/** A straight steel bar between two points. */
function bar(b: Builder, p: P3, q: P3, w: number) {
  const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
  const s = new THREE.Vector3().crossVectors(d, Math.abs(d.z) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)).normalize(), t = new THREE.Vector3().crossVectors(s, d), h = w / 2;
  const c = (o: P3, i: number, j: number): P3 => [o[0] + (s.x * i + t.x * j) * h, o[1] + (s.y * i + t.y * j) * h, o[2] + (s.z * i + t.z * j) * h];
  for (const [i, j, k, l, n] of [[1, -1, 1, 1, s], [-1, 1, -1, -1, s.clone().negate()], [1, 1, -1, 1, t], [-1, -1, 1, -1, t.clone().negate()]] as [number, number, number, number, THREE.Vector3][])
    b.quad(c(p, i, j), c(p, k, l), c(q, k, l), c(q, i, j), [n.x, n.y, n.z]);
}
/** A lattice boom: long bars at the corners and a zigzag on each side. */
function lattice(b: Builder, p: P3, q: P3, w: number, step: number) {
  const a = new THREE.Vector3(...p), d = new THREE.Vector3(...q).sub(a), n = Math.max(1, Math.round(d.length() / step)), up = Math.abs(d.z) > d.length() * 0.9;
  const s = new THREE.Vector3().crossVectors(d, up ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)).normalize().multiplyScalar(w / 2), t = new THREE.Vector3().crossVectors(s, d).normalize().multiplyScalar(w / 2);
  const c = (k: number, i: number): P3 => { const m = i % 4, v = a.clone().addScaledVector(d, k / n).addScaledVector(s, m === 0 || m === 3 ? -1 : 1).addScaledVector(t, m < 2 ? -1 : 1); return [v.x, v.y, v.z]; };
  for (let i = 0; i < 4; i++) bar(b, c(0, i), c(n, i), w * 0.1);
  for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) bar(b, c(k, k % 2 ? i : i + 1), c(k + 1, k % 2 ? i + 1 : i), w * 0.055);
}

function crane(b: Builder, s: Spot, top: number, tone: number, lod: number) {
  const f: P2 = [Math.sin(s.heading), Math.cos(s.heading)], out = (d: number, z: number): P3 => [s.x + f[0] * d, s.y + f[1] * d, z];
  const reach = 34 + (tone % 14), rise = 0.35 + (tone % 7) * 0.12; // a luffing jib, held up over the streets
  const tip = out(1 + reach * Math.cos(rise), top + 2 + reach * Math.sin(rise)), head = out(-3.5, top + 11);
  b.at(s.x, s.y).paint(STEEL[tone % STEEL.length]);
  if (lod) { bar(b, out(0, 0), out(0, top + 1), 1.1); bar(b, out(1, top + 2), tip, 0.7); bar(b, out(-3.5, top + 1.5), head, 0.5); b.box(...(out(-5.5, 0).slice(0, 2) as P2), s.heading, 2.6, 6, top, top + 2.4); return; }
  lattice(b, out(0, 0), out(0, top), 1.9, 2.4);
  lattice(b, out(1.5, top + 2), tip, 1.4, 2.2);
  bar(b, out(-1, top + 1), head, 0.28); bar(b, out(-6.5, top + 1.5), head, 0.22);
  b.box(...(out(-3, 0).slice(0, 2) as P2), s.heading, 2.2, 9.5, top, top + 0.7, true);
  b.paint('#77797a'); b.box(...(out(-6.5, 0).slice(0, 2) as P2), s.heading, 2.8, 2, top + 0.4, top + 3, true);
  bar(b, head, tip, 0.07);
  const hook = Math.max(6, top - 12); bar(b, tip, [tip[0], tip[1], hook], 0.06); b.box(tip[0], tip[1], s.heading, 0.5, 0.5, hook - 0.8, hook, true);
  const side: P2 = [f[1], -f[0]]; b.paint('#eef0ef'); b.box(s.x + side[0] * 1.8, s.y + side[1] * 1.8, s.heading, 1.5, 2, top + 0.7, top + 2.9, true);
  b.paint('#2a3338'); b.box(s.x + side[0] * 1.8 + f[0] * 1.01, s.y + side[1] * 1.8 + f[1] * 1.01, s.heading, 1.3, 0.05, top + 1.4, top + 2.7);
  b.paint('#ff2a1c', 1.6); b.box(tip[0], tip[1], s.heading, 0.4, 0.4, tip[2], tip[2] + 0.4); // red lamp for aircraft
}

function frame(b: Builder, ring: P2[], done: number, all: number, tone: number, lod: number) {
  const top = done * FLOOR, clad = done >= all ? done : Math.max(0, Math.min(done - 5, Math.floor(done * 0.75) - 2)), net = NETS[tone % NETS.length], n = ring.length;
  const edges = ring.map((p, i) => { const q = ring[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return { p, l, n: [(q[1] - p[1]) / l, (p[0] - q[0]) / l] as P2, d: [(q[0] - p[0]) / l, (q[1] - p[1]) / l] as P2 }; });
  for (const { p, l, n: o, d } of edges) {
    const side: P3 = [o[0], o[1], 0], on = (t: number, out: number, z: number): P3 => [p[0] + d[0] * t + o[0] * out, p[1] + d[1] * t + o[1] * out, z];
    const wall = (t0: number, t1: number, z0: number, z1: number, out: number, uv: Uv) => b.quad(on(t0, out, z0), on(t1, out, z0), on(t1, out, z1), on(t0, out, z1), side, uv);
    const bays = Math.max(1, Math.round(l / (lod ? 14 : 3.4))), w = l / bays;
    b.paint('#ffffff');
    if (lod) for (let k = 1; k < clad; k += 4) { // four floors at once
      const up = Math.min(4, clad - k), uv: Uv = [WALLS[0], WALLS[1], WALLS[2], WALLS[1] + ((WALLS[3] - WALLS[1]) * up) / 4];
      for (let i = 0; i < bays; i++) wall(w * i, w * (i + 1), k * FLOOR, (k + up) * FLOOR, 0, l < 3 ? CONCRETE : uv);
    }
    else for (let k = 1; k < clad; k++) for (let i = 0; i < bays; i++) wall(w * i, w * (i + 1), k * FLOOR, (k + 1) * FLOOR, 0, l < 1.8 ? CONCRETE : PRECAST[k > clad - 3 ? 1 : 0]);
    for (let k = clad < 2 ? 1 : clad; k <= done; k++) {
      const z = k * FLOOR, m: Uv = [CONCRETE[0], CONCRETE[1], CONCRETE[2], CONCRETE[1] + 0.05];
      b.paint('#ffffff'); wall(0, l, z - 0.32, z, 0, m);
      if (lod) continue;
      const inner = (zz: number, face: number) => b.quad(on(0, 0, zz), on(l, 0, zz), on(l, -INSET - 0.1, zz), on(0, -INSET - 0.1, zz), [0, 0, face], CONCRETE);
      inner(z - 0.32, -1); inner(z, 1);
      if (k < done) { b.paint('#d8a92a'); wall(0, l, z + 0.98, z + 1.04, -0.1, [0.001, 0.001, 0.001, 0.001]); wall(0, l, z + 0.5, z + 0.55, -0.1, [0.001, 0.001, 0.001, 0.001]); } // guard rails
    }
    // Columns from the ground through the open floors
    if (l > (lod ? 5 : 2.2)) {
      const c = Math.max(1, Math.round(l / 6.5)), turn = Math.atan2(o[0], o[1]);
      b.paint('#c4c1b8');
      for (let i = 0; i < c; i++) {
        const [x, y] = on(((i + 0.5) * l) / c, -0.4, 0);
        b.post(x, y, turn, 0.6, 0.5, clad < 2 ? top : FLOOR);
        if (!lod) { if (clad >= 2) b.box(x, y, turn, 0.6, 0.5, clad * FLOOR, top); if (done < all) for (const e of [-0.2, 0.2]) b.box(x + d[0] * e, y + d[1] * e, turn, 0.05, 0.05, top, top + 1.3); }
      }
    }
    // Nets hang round the top floors
    if (done < all && done > 2) { b.paint(net); for (let i = 0; i < bays; i++) wall(w * i, w * (i + 1), top - FLOOR * 2 + 0.3, top + 1.5, 0.35, NET); if (!lod) b.quad(on(0, 0.33, top - FLOOR * 2 + 0.3), on(l, 0.33, top - FLOOR * 2 + 0.3), on(l, 0.33, top + 1.5), on(0, 0.33, top + 1.5), [-o[0], -o[1], 0], NET); }
  }
  // The top floor
  const caps = earcut(ring.flat());
  b.paint('#ffffff');
  for (let k = 0; k < caps.length; k += 3) {
    const t = [caps[k], caps[k + 1], caps[k + 2]].map((i) => ring[i]), u = (p: P2): P2 => [CONCRETE[0] + ((((p[0] - ring[0][0]) / 60) % 1) + 1) % 1 * 0.2, CONCRETE[1] + ((((p[1] - ring[0][1]) / 60) % 1) + 1) % 1 * 0.4];
    b.tri([...t[0], top], [...t[1], top], [...t[2], top], [0, 0, 1], [u(t[0]), u(t[1]), u(t[2])]);
  }
}

const open: Open = async (city) => {
  const [s] = await Promise.all([city.load('frames.bin'), document.fonts?.load('700 17px "Bricolage Grotesque Variable"').catch(() => [])]);
  const material = built(paint()), hull = built(storeys());
  const starts = (n: ArrayLike<number>) => { const o = [0]; for (let i = 0; i < n.length; i++) o.push(o[i] + n[i]); return o; };
  const fAt = starts(s.f_n), cAt = starts(s.c_n);
  const ring = (xy: Sections[string], from: number, to: number, x: number, y: number): P2[] => Array.from({ length: to - from }, (_, k) => [x + xy[(from + k) * 2] * UNIT, y + xy[(from + k) * 2 + 1] * UNIT]);
  const ringOf = (i: number, x: number, y: number) => ring(s.f_xy, fAt[i], fAt[i + 1], x, y);

  // Cores in pieces of 6 km, so the ones behind the camera are skipped
  const root = new THREE.Group(), pieces = new Map<string, { b: Builder; x: number; y: number }>();
  for (let i = 0; i < s.f_n.length; i++) {
    const x = s.f_at[i * 2] / 10, y = s.f_at[i * 2 + 1] / 10, top = s.f_done[i] * FLOOR - 0.4, core = ring(s.c_xy, cAt[i], cAt[i + 1], x, y);
    const cx = (Math.floor(x / PIECE) + 0.5) * PIECE, cy = (Math.floor(y / PIECE) + 0.5) * PIECE, key = `${cx},${cy}`;
    if (!pieces.has(key)) pieces.set(key, { b: new Builder(cx, cy), x: cx, y: cy });
    const { b } = pieces.get(key)!;
    b.at(x, y).paint('#ffffff');
    core.forEach((p, k) => {
      const q = core[(k + 1) % core.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l > 0.3) b.quad([...p, 0], [...q, 0], [...q, top], [...p, top], [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0], [0, 0, l / 6.5, s.f_done[i]]);
    });
    const caps = earcut(core.flat());
    for (let k = 0; k < caps.length; k += 3) b.tri([...core[caps[k]], top], [...core[caps[k + 1]], top], [...core[caps[k + 2]], top], [0, 0, 1], [[0.05, 0.95], [0.05, 0.95], [0.05, 0.95]]);
  }
  const far = [...pieces.values()].map(({ b, x, y }) => { const m = b.mesh(hull, false); root.add(m); return { m, x, y }; });

  return {
    root,
    // On a road trip nobody sees further than 8 km, as for the mapped buildings
    tick() {
      const { focus, riding } = city;
      for (const { m, x, y } of far) m.visible = !riding || Math.hypot(Math.max(0, Math.abs(x - focus.x) - PIECE / 2), Math.max(0, Math.abs(y - focus.y) - PIECE / 2)) < 8000;
    },
    rings: [280, 1000, 3000],
    block(spots: Spot[], tile: Sections, lod: number) {
      const b = new Builder(spots[0].x, spots[0].y);
      for (const p of spots) {
        const tone = tile.p_tone[p.i];
        if (p.kind === CRANE) crane(b, p, tile.p_tall[p.i] / 10, tone, lod);
        else if (p.kind === FRAME && lod < 2) { const i = tile.p_ref[p.i]; b.at(p.x, p.y); frame(b, ringOf(i, p.x, p.y), s.f_done[i], s.f_all[i], tone, lod); }
        else if (p.kind === HOARDING && !lod) {
          const l = tile.p_size[p.i] / 20, f: P2 = [Math.sin(p.heading), Math.cos(p.heading)], r: P2 = [f[1], -f[0]], shift = ((p.i * 170) % 512) / W;
          const q = (i: number, z: number, o: number): P3 => [p.x + (r[0] * i * l) / 2 + f[0] * o, p.y + (r[1] * i * l) / 2 + f[1] * o, z];
          const uv: Uv = [PANEL[0] + shift * 0.96, PANEL[1], PANEL[0] + shift * 0.96 + (l / 12.8) * 0.48, PANEL[3]];
          b.at(p.x, p.y).paint(FENCES[tone % FENCES.length]);
          for (const k of [1, -1]) b.quad(q(k, 0, 0.04 * k), q(-k, 0, 0.04 * k), q(-k, FENCE, 0.04 * k), q(k, FENCE, 0.04 * k), [f[0] * k, f[1] * k, 0], uv, true);
        }
      }
      return b.size ? b.mesh(material, lod < 2) : null;
    },
  };
};
export default open;
