import * as THREE from 'three';
import type { Landmark } from '../data/schema';
import { frame, localRing, loft, middle, oriented, Pile, resample } from './landmark-kit';

/**
 * City-centre landmarks. Where an entry in landmarks.json says "keep", the real building stands in the
 * tiles already and the model here adds what a footprint cannot hold: domes, colonnades, towers, bridges.
 */
const STONE = '#efe9dc', WHITE = '#f6f4ee', CLAY = '#a5523a', DARK = '#3c4a52', GOLD = '#d8a93f', RED = '#a32c22', TIMBER = '#5e2f22', LEAF = '#5f8f45';

/** A hipped roof with the hollow slope and lifted corners of a Chinese temple hall. Half sizes w and d. */
function temple(p: Pile, y: number, w: number, d: number, over: number, rise: number, ridge: number, x = 0, z = 0) {
  const N = 8, K = 5, W = w + over, D = d + over, run = Math.min(W, D) * (1 - ridge), pos: number[] = [], ix: number[] = [];
  const put = (sx: number, sz: number, t: number, along: number) => {
    const a = W - run * t, b = D - run * t, corner = Math.abs(along) ** 4;
    pos.push(x + (sx ? sx * a : along * a), y + rise * t ** 1.7 + corner * (1 - t) ** 3 * rise * 0.28, z + (sz ? sz * b : along * b));
  };
  for (const [sx, sz, f] of [[0, 1, 1], [1, 0, -1], [0, -1, -1], [-1, 0, 1]]) {
    const o = pos.length / 3;
    for (let k = 0; k <= K; k++) for (let i = 0; i <= N; i++) put(sx, sz, k / K, ((i / N) * 2 - 1) * f);
    for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const a = o + k * (N + 1) + i, b = a + 1, c = a + N + 1; ix.push(a, b, c + 1, a, c + 1, c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  const W1 = W - run, D1 = D - run;
  p.add(g, '#5b5a55').box(x, y - 0.25, z, W * 2 - 0.5, 0.3, D * 2 - 0.5, TIMBER);
  if (ridge < 0.35) p.box(x, y + rise - 0.2, z, Math.max(W1, 0.35) * 2, 0.8, Math.max(D1, 0.35) * 2, '#4a4946');
  return { w: W1, d: D1 };
}

/** The stepped, figure-covered tower over the gate of a South Indian temple. */
function gopuram(p: Pile, x: number, z: number, w: number, d: number, h: number) {
  const paint = ['#dcc08a', '#86aeb4', '#cf9a8c', '#a9b98c', '#f0e6d0', '#c3a3b4', '#dcb07e', '#8f9fbe'], tiers = 6;
  p.box(x - w * 0.36, 0, z, w * 0.28, h * 0.27, d, '#e9dcc0').box(x + w * 0.36, 0, z, w * 0.28, h * 0.27, d, '#e9dcc0').box(x, h * 0.21, z, w, h * 0.08, d, '#d8c08e').box(x, 0, z - d * 0.2, w * 0.44, h * 0.21, 0.2, '#5a3322');
  let y = h * 0.29;
  for (let t = 0; t < tiers; t++) {
    const k = 1 - t * 0.115, a = w * k, b = d * k, q = (h * 0.58) / tiers;
    p.box(x, y, z, a * 0.9, q, b * 0.86, paint[(t * 3) % 8]).box(x, y + q * 0.84, z, a, q * 0.16, b, '#f2e6c9');
    const n = Math.round(a / 0.8);
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const c = paint[(i * 5 + t * 3 + (s > 0 ? 1 : 0)) % 8], u = x + ((i + 0.5) / n - 0.5) * a * 0.94, tall = q * (0.5 + 0.28 * ((i * 7 + t) % 3) / 2);
      p.box(u, y, z + s * b * 0.46, 0.42, tall, 0.5, c).add(new THREE.IcosahedronGeometry(0.2, 0).translate(u, y + tall + 0.12, z + s * b * 0.46), '#e3b98d');
    }
    y += q;
  }
  const a = w * 0.19, r = d * 0.15;
  p.add(new THREE.CylinderGeometry(r, r, a * 2, 14).rotateZ(Math.PI / 2).translate(x, y + r * 0.6, z), '#c9907c');
  for (let i = 0; i < 5; i++) p.lathe(x + ((i + 0.5) / 5 - 0.5) * a * 1.9, y + r * 1.5, z, [[0.22, 0], [0.34, 0.3], [0.12, 0.6], [0.16, 0.8], [0, 1.4]], GOLD, 8);
}

/** Clipped hedge and small trees along a roof garden. */
function garden(p: Pile, x: number, y: number, z: number, w: number, d: number, seed: number) {
  p.box(x, y, z, w, 0.5, d, LEAF);
  for (let i = 0; i < w / 4; i++) {
    const r = 1 + ((i * 37 + seed * 11) % 10) / 12;
    p.add(new THREE.IcosahedronGeometry(r, 0).translate(x - w / 2 + 2 + i * 4, y + r + 0.6, z + (((i * 53 + seed * 7) % 10) / 10 - 0.5) * d * 0.6), i % 3 ? LEAF : '#79a653');
  }
}

export const MONUMENTS: Record<string, (l: Landmark, g: THREE.Group) => void> = {
  pinnacle(l, g) {
    // Seven towers in a hooked line, joined by sky gardens on the 26th and 50th storeys
    const c = l.shapes.map((_, i) => middle(localRing(l, i))), top = l.shapes[0].h, p = new Pile();
    for (let i = 0; i + 1 < c.length; i++) {
      const [a, b] = [c[i], c[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), q = new Pile();
      for (const y of [(top * 25) / 50, top - 1]) {
        q.box(0, y, 0, len, 2.6, 11, WHITE).box(0, y + 0.8, 0, len, 1, 11.2, DARK);
        for (const s of [-1, 1]) q.box(0, y + 2.6, s * 5.4, len, 1.3, 0.15, '#cfe0e2');
        garden(q, 0, y + 2.6, 0, len, 5, i);
      }
      const m = q.mesh();
      m.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
      m.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      g.add(m);
    }
    c.forEach(([x, z], i) => garden(p, x, top + 0.2, z, 15, 9, i));
    g.add(p.mesh());
  },
  gallery(l, g) {
    // The former Supreme Court: a pediment on six columns. The mapped dome stands in the tiles
    const a = frame(l, 0), p = new Pile(), z = a.d + 1.6;
    p.box(0, 0, z, 27, 4.6, 5, STONE).columns(-12.5, 12.5, 4.6, z + 1, 13, 6, 0.95, STONE).box(0, 19.8, z, 28, 1.2, 6, STONE).gable(0, 21, z, 28, 5.2, 6, WHITE);
    for (const s of [-1, 1]) p.columns(s * 14, s * (a.w - 3) || 0, 4.6, a.d + 0.5, 13, Math.max(3, Math.round((a.w - 17) / 4)), 0.7, STONE);
    a.group.add(p.mesh());
    // The former City Hall: a long row of Corinthian columns above a flight of steps
    const b = frame(l, 1), q = new Pile(), half = Math.min(b.w - 6, 34);
    for (let i = 0; i < 5; i++) q.box(0, 0, b.d + 1.2 + i * 0.9, half * 1.5, 3.4 - i * 0.68, 1, STONE);
    q.box(0, 0, b.d + 0.6, half * 2, 5, 2.4, STONE).columns(-half, half, 5, b.d + 1.1, 13.5, 18, 0.8, WHITE);
    b.group.add(q.mesh());
    g.add(a.group, b.group);
  },
  supremecourt(l, g) {
    // The Court of Appeal sits in a disc held above the roof
    const [cx, cz] = middle(localRing(l, 0)), y = l.shapes[0].h, p = new Pile();
    p.lathe(cx, y - 1, cz, [[13, 0], [13, 5]], DARK, 32);
    p.lathe(cx, y + 3, cz, [[13, 0], [24, 0.6], [31, 2.6]], '#c3cace', 56).lathe(cx, y + 5.6, cz, [[31, 0], [32, 0.8], [32, 2.4], [31, 3.2]], '#6f8f9c', 56).lathe(cx, y + 8.8, cz, [[31, 0], [22, 1.8], [10, 2.7], [0, 2.9]], '#d7dcde', 56);
    g.add(p.mesh());
  },
  victoria(l, g) {
    const f = frame(l, 0), p = new Pile(), z = f.d - 5;
    p.box(0, 0, z, 8.4, 27, 8.4, WHITE).box(0, 27, z, 9.6, 1.1, 9.6, STONE).box(0, 28.1, z, 7.2, 8, 7.2, WHITE).box(0, 36.1, z, 8.6, 0.9, 8.6, STONE);
    for (let k = 0; k < 4; k++) {
      const face = (q: THREE.BufferGeometry, off: number) => q.translate(0, 0, off).rotateY((k * Math.PI) / 2).translate(0, 32.4, z);
      p.add(face(new THREE.CylinderGeometry(2.3, 2.3, 0.3, 28).rotateX(Math.PI / 2), 3.65), DARK).add(face(new THREE.CylinderGeometry(2.05, 2.05, 0.4, 28).rotateX(Math.PI / 2), 3.7), '#fdfaf0');
      p.add(face(new THREE.BoxGeometry(0.18, 1.7, 0.1).translate(0, 0.7, 0), 3.95), '#222').add(face(new THREE.BoxGeometry(1.2, 0.18, 0.1).translate(0.5, 0, 0), 3.95), '#222');
      for (const y of [-26, -17.5, -9.5]) p.add(face(new THREE.BoxGeometry(2, 4.6, 0.2).translate(0, y, 0), 4.16), DARK);
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) p.box(a * 2.7, 37, z + b * 2.7, 1, 4.6, 1, WHITE);
    p.box(0, 41.6, z, 7.2, 0.8, 7.2, STONE).lathe(0, 42.4, z, [[3.4, 0], [3.4, 1.6], [3, 3.4], [2, 5], [0.9, 5.8], [0.9, 7.8], [0.5, 8.6], [0.1, 9], [0, 11.6]], WHITE);
    p.columns(-9, 9, 0.6, f.d + 2.2, 8, 6, 0.5, WHITE);
    f.group.add(p.mesh());
    g.add(f.group);
  },
  parkview(l, g) {
    // The stepped crown of a 1930s New York tower
    const ring = oriented(localRing(l, 0)), y = l.height - 1, [cx, cz] = middle(ring), f = frame(l, 0), p = new Pile(), W = Math.min(f.w, 17), D = Math.min(f.d, 13);
    p.box(0, 0, 0, W * 1.5, 7, D * 1.5, '#84694a').box(0, 7, 0, W * 1.05, 6, D * 1.05, '#927652').box(0, 13, 0, W * 0.6, 5, D * 0.6, '#84694a').lathe(0, 18, 0, [[2.4, 0], [1.4, 3], [0.3, 6], [0, 12]], '#c79a4e', 8);
    for (const a of [-1, 1]) for (const b of [-1, 1]) p.box(a * W * 0.62, 7, b * D * 0.62, 1.6, 4.6, 1.6, '#c79a4e');
    f.group.add(p.mesh());
    f.group.position.set(cx, y, cz);
    g.add(f.group);
  },
  sultan(l, g) {
    // The two onion domes come from the map. The dark ring of glass bottle ends under them does not
    const p = new Pile();
    for (const [x, y] of [[2879, -6390], [2833, -6371]]) p.lathe(x - l.x, 16.4, -(y - l.y), [[5.3, 0], [5.5, 0.2], [5.5, 1.5], [5.2, 1.7]], '#2f2a26', 28).lathe(x - l.x, 28.4, -(y - l.y), [[0.3, 0], [0.1, 4], [0, 4.2]], GOLD, 6);
    g.add(p.mesh());
  },
  toothrelic(l, g) {
    const f = frame(l), p = new Pile(), w = f.w - 5, d = f.d - 7, wall = '#efe6d3';
    p.box(0, 0, 0, (w + 3) * 2, 1.2, (d + 4) * 2, STONE);
    const hall = (y: number, a: number, b: number, h: number, bays: number) => {
      p.box(0, y, 0, a * 2, h, b * 2, wall);
      for (let i = 0; i <= bays; i++) for (const s of [-1, 1]) p.box(((i / bays) * 2 - 1) * a, y, s * b, 0.7, h, 0.7, RED);
      const n = Math.max(2, Math.round((bays * b) / a));
      for (let i = 0; i <= n; i++) for (const s of [-1, 1]) p.box(s * a, y, ((i / n) * 2 - 1) * b, 0.7, h, 0.7, RED);
      for (let i = 0; i < bays; i++) for (const s of [-1, 1]) p.box((((i + 0.5) / bays) * 2 - 1) * a, y + 0.6, s * (b + 0.06), (a * 2) / bays - 1.5, h - 1.7, 0.2, i === (bays - 1) / 2 ? RED : TIMBER);
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) p.box(s * (a + 0.06), y + 0.6, (((i + 0.5) / n) * 2 - 1) * b, 0.2, h - 1.7, (b * 2) / n - 1.5, TIMBER);
      p.box(0, y + h - 0.7, 0, a * 2 + 0.9, 0.7, b * 2 + 0.9, RED).box(0, y + h, 0, a * 2 + 1.8, 0.45, b * 2 + 1.8, GOLD);
    };
    hall(1.2, w, d, 6.6, 9); temple(p, 8.2, w, d, 2.8, 2.6, 0.72);
    hall(9.6, w * 0.9, d * 0.88, 4.4, 9); temple(p, 14.4, w * 0.9, d * 0.88, 2.4, 2.2, 0.75);
    hall(15.8, w * 0.8, d * 0.78, 4, 7); temple(p, 20.2, w * 0.8, d * 0.78, 3.2, 6, 0.05);
    // The small pagoda on the roof, and the gate towers on the street
    p.lathe(0, 25, 0, [[2.6, 0], [2.6, 3]], RED, 8).lathe(0, 27.8, 0, [[3.9, 0], [2.2, 0.8], [0.4, 2.2], [0.2, 3.6], [0, 4.6]], '#5b5a55', 8);
    for (const s of [-1, 1]) { p.box(s * w * 0.7, 0, d + 3.6, 5, 5.4, 4.6, wall); temple(p, 5.6, 2.5, 2.3, 1.3, 2, 0.1, s * w * 0.7, d + 3.6); }
    f.group.add(p.mesh());
    g.add(f.group);
  },
  mariamman(l, g) {
    const f = frame(l), p = new Pile();
    gopuram(p, 0, f.d - 2.4, 12, 7, 17);
    f.group.add(p.mesh());
    g.add(f.group);
  },
  laupasat(l, g) {
    // A Victorian cast-iron market: eight sides, open under two tiers of roof, with a clock turret
    const r = oriented(localRing(l, 0)), [cx, cz] = middle(r), p = new Pile(), posts = resample(r, 48), k = 0.965;
    p.add(loft(r, [[0, 1], [0.35, 1]], true), '#cfc7b8');
    for (const [x, z] of posts) p.add(new THREE.CylinderGeometry(0.16, 0.2, 5.2, 8).translate(cx + (x - cx) * k, 2.9, cz + (z - cz) * k), WHITE);
    for (const [x, z] of resample(r, 24)) p.add(new THREE.CylinderGeometry(0.2, 0.24, 8.4, 8).translate(cx + (x - cx) * 0.6, 4.4, cz + (z - cz) * 0.6), WHITE);
    p.add(loft(r, [[5.1, 1.01], [5.6, 1.02], [5.7, 1.02], [8.8, 0.6]], true), CLAY);
    p.add(loft(r, [[8.6, 0.585], [10.6, 0.585]], true), WHITE).add(loft(r, [[9, 0.59], [10.2, 0.59]], true), DARK);
    p.add(loft(r, [[10.5, 0.63], [10.7, 0.64], [14.2, 0.14]], true), CLAY);
    p.lathe(cx, 13.8, cz, [[3.3, 0], [3.3, 5], [3.7, 5.2], [3.7, 5.6]], WHITE, 8).lathe(cx, 19.4, cz, [[3.9, 0], [2.4, 1.6], [1.4, 3.6], [0.3, 5], [0, 7.6]], CLAY, 8);
    for (let i = 0; i < 8; i++) p.add(new THREE.CylinderGeometry(0.95, 0.95, 0.2, 18).rotateX(Math.PI / 2).translate(0, 0, 3.12).rotateY((i + 0.5) * (Math.PI / 4)).translate(cx, 17.2, cz), i % 2 ? '#fdfaf0' : DARK);
    g.add(p.mesh());
  },
  standrew(l, g) {
    // The tower stands at the west end; +z runs out through it
    const f = frame(l, 0, [-0.45, -0.89]), p = new Pile(), D = f.d, W = f.w, tower = D - 7;
    const lancet = (x: number, y: number, z: number, w: number, h: number, side: number) => {
      const q = side ? new THREE.BoxGeometry(0.2, h, w) : new THREE.BoxGeometry(w, h, 0.2);
      p.add(q.translate(x, y + h / 2, z), DARK).add(new THREE.ConeGeometry(w * 0.7, w * 1.1, 4).rotateY(Math.PI / 4).scale(side ? 0.2 : 1, 1, side ? 1 : 0.2).translate(x, y + h + w * 0.5, z), DARK);
    };
    const nave = Math.min(6.5, W * 0.42), aisle = Math.min(12.5, W * 0.8), end = -D + 1, len = tower - end, mid = (tower + end) / 2;
    p.box(0, 0, mid, nave * 2, 16, len, WHITE).gable(0, 16, mid, nave * 2 + 0.8, 6.5, len, '#8d8f8c');
    p.box(0, 0, mid, aisle * 2, 8, len - 6, WHITE).box(0, 8, mid, aisle * 2 + 0.6, 0.6, len - 5.4, '#b9b8b2');
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
      const z = end + 5 + (i / 9) * (len - 9);
      lancet(s * (aisle + 0.05), 2, z + 1.6, 1.2, 3.8, 1); lancet(s * (nave + 0.05), 10, z + 1.6, 1, 3.2, 1);
      p.box(s * (aisle + 0.5), 0, z - 0.6, 1.2, 9.4, 0.8, WHITE).lathe(s * (aisle + 0.5), 9.4, z - 0.6, [[0.6, 0], [0, 2.6]], WHITE, 4);
    }
    // Transept
    p.box(0, 0, mid - len * 0.12, W * 2 - 1, 13, 9, WHITE);
    p.add(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-4.9, 0), new THREE.Vector2(4.9, 0), new THREE.Vector2(0, 5.4)]), { depth: W * 2 - 1, bevelEnabled: false }).translate(0, 13, -W + 0.5).rotateY(Math.PI / 2).translate(0, 0, mid - len * 0.12), '#8d8f8c');
    // Tower and spire
    p.box(0, 0, tower, 10, 32, 10, WHITE).box(0, 32, tower, 10.8, 1.4, 10.8, STONE);
    for (const y of [11, 22]) for (const q of [-2, 2]) { lancet(q, y, tower + 5.05, 1.5, 6, 0); lancet(q, y, tower - 5.05, 1.5, 6, 0); lancet(5.05, y, tower + q, 1.5, 6, 1); lancet(-5.05, y, tower + q, 1.5, 6, 1); }
    lancet(0, 0.2, tower + 5.05, 3, 4.6, 0);
    for (const a of [-1, 1]) for (const b of [-1, 1]) p.box(a * 4.9, 0, tower + b * 4.9, 1.5, 34, 1.5, WHITE).lathe(a * 4.9, 34, tower + b * 4.9, [[1, 0], [0, 6]], WHITE, 4);
    p.lathe(0, 33.4, tower, [[4.2, 0], [4.2, 3], [2.9, 11], [1.4, 21], [0, 29.6]], WHITE, 8);
    f.group.add(p.mesh());
    g.add(f.group);
  },
};
