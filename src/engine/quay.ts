import * as THREE from 'three';
import { bar, faces, M, mesh, Pile, v, type V } from './landmark-kit';
import { Lit, type Shine } from './lit';
import shapes from './shapes.json';

/**
 * Clarke Quay: painted warehouses under tiled roofs, tall translucent canopies on steel trees over the streets between them,
 * and two rows of round terraces with bell-shaped umbrellas along the river. Outlines, streets and the river's edge are
 * mapped (shapes.json); heights, colours and spacing are by eye after photographs, see docs/LANDMARKS.md.
 */
const Q = shapes.civic.quay;
const PAINTS: Record<string, string[]> = {
  foundry: ['#efe2bd', '#e7c777', '#f1ece0', '#c4d6c2'], cannery: ['#f1ece0', '#e3b59a', '#efe2bd', '#bfd0d8'], merchants: ['#e7c777', '#efe2bd'],
  blockd: ['#f1ece0', '#efe2bd'], east: ['#e7c777', '#e5bd6a'], small: ['#c4d6c2'], traders: ['#efe2bd', '#e3b59a', '#c4d6c2', '#f1ece0'],
};
const TRIM = '#f8f4e8', TILES = ['#7f4a3a', '#764435', '#875141'], GUTTER = '#8d8a84', SHUTTERS = ['#5b8076', '#7d95a0', '#8a6a4f', '#4f6f86'], AWNING = ['#7c3b32', '#3f5d54', '#c9b78d', '#38506b'];
const STEEL = '#dfe5e6', RIM = '#c4632f', DECK = '#8b7a66';
type P2 = [number, number];
const three = (a: number[]) => Array.from({ length: a.length / 3 }, (_, i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]] as V);

/** Rooms behind glass, by the paint they have in daylight: how strongly they shine after dark. */
const ROOMS: Record<string, number> = { '#4d463e': 1.15, '#3b444a': 0.75, '#46545a': 0.45, '#46545b': 0.04 };
/** Turns painted shapes into ones that street lamps light after dark: each keeps its own colour, brightest near the ground. */
function lamplit(pile: Pile, strength: number, fade: number) {
  const g = pile.geometry(), p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, l = new Lit(), hue = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const color = `#${hue.setRGB(c.getX(i), c.getY(i), c.getZ(i)).getHexString()}`, room = ROOMS[color];
    const s: Shine = room ? { hue: '#ffc27a', power: room } : { hue: color, power: Math.max(0.03, strength * Math.min(1, 1.1 - p.getY(i) / fade)) };
    l.corner([p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)], color, s);
    if (i % 3 === 2) l.tri(i - 2, i - 1, i);
  }
  return l.mesh();
}

/** The outline moved inwards by `by` metres, corner by corner. The rings run anticlockwise as seen from above. */
function inset(r: P2[], by: number): P2[] {
  const n = r.length;
  return r.map((q, i) => {
    const a = r[(i + n - 1) % n], b = r[(i + 1) % n], la = Math.hypot(q[0] - a[0], q[1] - a[1]), lb = Math.hypot(b[0] - q[0], b[1] - q[1]);
    const na = [-(q[1] - a[1]) / la, (q[0] - a[0]) / la], nb = [-(b[1] - q[1]) / lb, (b[0] - q[0]) / lb], k = by / Math.max(0.4, 1 + na[0] * nb[0] + na[1] * nb[1]);
    return [q[0] + (na[0] + nb[0]) * k, q[1] + (na[1] + nb[1]) * k];
  });
}
/** The part of a polygon where x·n ≥ d. */
function clip(r: P2[], nx: number, ny: number, d: number): P2[] {
  const out: P2[] = [];
  r.forEach((a, i) => {
    const b = r[(i + 1) % r.length], s = a[0] * nx + a[1] * ny - d, t = b[0] * nx + b[1] * ny - d;
    if (s >= 0) out.push(a);
    if (s >= 0 !== t >= 0) out.push([a[0] + ((b[0] - a[0]) * s) / (s - t), a[1] + ((b[1] - a[1]) * s) / (s - t)]);
  });
  return out;
}

/** A block of two-storey warehouses: a painted front for every few bays, and one roof after the other behind it. */
function block(p: Pile, corners: V[], paints: string[]) {
  const ring = corners.map(([x, y]) => [x, y] as P2), n = ring.length, low = Math.min(...corners.map((c) => c[2])), high = Math.max(...corners.map((c) => c[2]));
  const eave = Math.max(low + 7.6, high + 5.2), paint: Record<string, V[][]> = {}, put = (c: string, q: V[]) => (paint[c] ??= []).push(q);
  let area = 0;
  ring.forEach((a, i) => { const b = ring[(i + 1) % n]; area += (a[0] * b[1] - b[0] * a[1]) / 2; });
  const deep = area < 500 ? 4 : 6, rise = deep * 0.5;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1]), e = [(b[0] - a[0]) / long, (b[1] - a[1]) / long], g = (u: number) => corners[i][2] + ((corners[(i + 1) % n][2] - corners[i][2]) * u) / long;
    // u along the wall, up, and metres in front of it
    const at = (u: number, y: number, out = 0): V => [a[0] + e[0] * u + e[1] * out, y, -(a[1] + e[1] * u - e[0] * out)];
    const panel = (c: string, u0: number, u1: number, y0: number, y1: number, out: number) => put(c, [at(u0, y0, out), at(u1, y0, out), at(u1, y1, out), at(u0, y1, out)]);
    /** A strip that stands out of the wall, with its top and lower side. */
    const ledge = (c: string, u0: number, u1: number, y0: number, y1: number, out: number) => { panel(c, u0, u1, y0, y1, out); put(c, [at(u0, y1, out), at(u1, y1, out), at(u1, y1), at(u0, y1)]); put(c, [at(u0, y0), at(u1, y0), at(u1, y0, out), at(u0, y0, out)]); };
    const bays = Math.max(1, Math.round(long / 4.6)), w = long / bays;
    for (let k = 0; k < bays; k++) {
      const u = k * w, m = u + w / 2, y = Math.max(g(u), g(u + w)), house = Math.floor((k + i * 3) / 3), color = paints[house % paints.length], own = (k * 7 + i * 5 + house) % 11, sill = Math.max(y + 4.4, eave - 3.4);
      panel(color, u, u + w, Math.min(g(u), g(u + w)) - 0.6, eave, 0);
      if (w < 2.6) continue;
      const half = Math.min(1.75, w / 2 - 0.45);
      // Ground floor: an opening with a lit room behind glass, a white frame, and here and there an awning
      panel(TRIM, m - half - 0.16, m + half + 0.16, y, y + 3.35, 0.04);
      faces(p, [[at(m - half, y + 0.1, 0.07), at(m + half, y + 0.1, 0.07), at(m + half, y + 3.15, 0.07), at(m - half, y + 3.15, 0.07)]], own % 4 ? '#4d463e' : '#3b444a');
      for (const s of own % 3 ? [-0.33, 0.33] : [0]) panel(own % 2 ? '#3a3f40' : TRIM, m + s * half * 2 - 0.05, m + s * half * 2 + 0.05, y, y + 3.15, 0.1);
      panel(own % 2 ? '#3a3f40' : TRIM, m - half, m + half, y + 2.35, y + 2.45, 0.1);
      if (own % 3 === 0) { const c = AWNING[house % AWNING.length], q: V[] = [at(m - half - 0.2, y + 2.6, 1.7), at(m + half + 0.2, y + 2.6, 1.7), at(m + half + 0.2, y + 3.35, 0.05), at(m - half - 0.2, y + 3.35, 0.05)]; put(c, q); put(c, [...q].reverse()); panel(c, m - half - 0.2, m + half + 0.2, y + 2.35, y + 2.6, 1.7); }
      else if (own % 3 === 1) ledge(['#33393b', '#6b3a2e', '#2f4a44'][house % 3], m - half, m + half, y + 3.4, y + 3.95, 0.14);
      // Upper floor: tall windows between louvred shutters
      if (eave - sill > 1.6) for (const s of w > 4 ? [-1, 1] : [0]) {
        const c = m + s * w * 0.23, top = eave - 0.65;
        panel(TRIM, c - 0.98, c + 0.98, sill - 0.12, top + 0.12, 0.04);
        faces(p, [[at(c - 0.42, sill, 0.07), at(c + 0.42, sill, 0.07), at(c + 0.42, top, 0.07), at(c - 0.42, top, 0.07)]], (own + (s > 0 ? 3 : 0)) % 5 < 2 ? '#46545b' : '#46545a');
        for (const t of [-1, 1]) panel(SHUTTERS[house % SHUTTERS.length], c + t * 0.68 - 0.24, c + t * 0.68 + 0.24, sill, top, 0.1);
      }
      if (k % 3 === 0 || k === bays - 1) for (const q of k === bays - 1 ? [u, u + w - 0.35] : [u]) panel(TRIM, q, q + 0.35, y - 0.3, eave, 0.09);
    }
    ledge(TRIM, 0, long, eave - 0.35, eave, 0.3);
    const course = Math.max(g(0), g(long)) + 4.05;
    if (eave - course > 2.4) ledge(TRIM, 0, long, course, course + 0.16, 0.14);
  });
  // The roof along the fronts rises to a ridge and falls to a gutter; gabled roofs fill the middle
  const rim = inset(ring, -0.7), top = inset(ring, deep), well = inset(ring, deep * 1.7), up = (r: P2, y: number): V => [r[0], y, -r[1]];
  ring.forEach((_, i) => {
    const j = (i + 1) % n, long = Math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]), parts = Math.max(1, Math.round(long / 9)), mix = (r: P2[], t: number): P2 => [r[i][0] + (r[j][0] - r[i][0]) * t, r[i][1] + (r[j][1] - r[i][1]) * t];
    for (let k = 0; k < parts; k++) {
      const s = k / parts, t = (k + 1) / parts, c = TILES[(k + i) % 3];
      put(c, [up(mix(rim, s), eave - 0.35), up(mix(rim, t), eave - 0.35), up(mix(top, t), eave + rise), up(mix(top, s), eave + rise)]);
      put(c, [up(mix(top, s), eave + rise), up(mix(top, t), eave + rise), up(mix(well, t), eave + rise * 0.4), up(mix(well, s), eave + rise * 0.4)]);
    }
    put(TRIM, [up(rim[i], eave - 0.6), up(rim[j], eave - 0.6), up(rim[j], eave - 0.35), up(rim[i], eave - 0.35)]);
    bar(p, v(top[i][0], eave + rise + 0.05, -top[i][1]), v(top[j][0], eave + rise + 0.05, -top[j][1]), 0.4, 0.3, '#69392c');
  });
  // Gables run across the longest side
  let best = 0, dir = [1, 0];
  ring.forEach((a, i) => { const b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; dir = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; } });
  const along = well.map((q) => q[0] * dir[0] + q[1] * dir[1]), a0 = Math.min(...along), a1 = Math.max(...along), strips = Math.max(1, Math.round((a1 - a0) / 11)), half = (a1 - a0) / strips / 2, foot = eave + rise * 0.4;
  const flat = (r: P2[], c: string, h: (q: P2) => number) => { for (let k = 1; k + 1 < r.length; k++) { const q = [r[0], r[k], r[k + 1]].map((q) => up(q, h(q))); put(c, [q[0], q[1], q[2], q[2]]); } };
  if (area < 1500) flat(well, GUTTER, () => foot);
  else for (let s = 0; s < strips; s++) {
    const mid = a0 + half * (2 * s + 1), h = (q: P2) => foot + Math.max(0, half - Math.abs(q[0] * dir[0] + q[1] * dir[1] - mid)) * 0.5;
    for (const side of [-1, 1]) {
      const part = clip(clip(well, dir[0] * side, dir[1] * side, mid * side), -dir[0] * side, -dir[1] * side, -(mid + side * half) * side);
      flat(part, TILES[(s + (side > 0 ? 1 : 0)) % 3], h);
      part.forEach((a, i) => { const b = part[(i + 1) % part.length]; if (h(a) + h(b) > foot * 2 + 0.1) { const q: V[] = [up(a, foot), up(b, foot), up(b, h(b)), up(a, h(a))]; put('#d9cfba', q); } });
    }
  }
  for (const [c, q] of Object.entries(paint)) faces(p, q, c);
}

/** A steel tree with a canopy of clear cushions: its trunk stands beside the middle of the street, its branches reach over the roofs. */
function tree(p: Pile, film: V[][], x: number, y: number, z: number, along: V, l: number, w: number, crown: number, aside: number) {
  const [ax, , az] = along, at = (a: number, c: number, h: number) => v(x + ax * a - az * c, y + h, z + az * a + ax * c), foot = at(0, aside, 0), neck = at(0, aside * 0.8, crown * 0.52);
  p.add(new THREE.CylinderGeometry(0.55, 0.75, 1.1, 10).translate(foot.x, foot.y + 0.4, foot.z), '#7e8c8d');
  bar(p, foot, neck, 0.62, 0.62, STEEL);
  // The cushions sag between ribs; the edge hangs lower than the middle
  const N = 12, edge = Array.from({ length: N }, (_, k) => { const t = ((k + 0.5) / N) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), m = Math.max(Math.abs(c), Math.abs(s)) ** 0.75; return at((c / m) * l, (s / m) * w, crown - 1.7 + (k % 2) * 0.25); });
  const hub = at(0, 0, crown + 0.7), ring = edge.map((q) => q.clone().lerp(hub, 0.42).setY(y + crown + 0.35));
  for (let k = 0; k < N; k++) {
    const a = edge[k], b = edge[(k + 1) % N], c = ring[k], d = ring[(k + 1) % N], q = (u: THREE.Vector3): V => [u.x, u.y, u.z];
    film.push([q(a), q(b), q(d), q(c)], [q(c), q(d), q(hub), q(hub)]);
    bar(p, a, b, 0.16, 0.16, STEEL); bar(p, a, c, 0.12, 0.16, STEEL); bar(p, c, hub, 0.1, 0.14, STEEL);
    if (k % 2) bar(p, neck, c, 0.17, 0.17, STEEL);
  }
}

/** A round terrace with an orange rim, a table for four, and a bell-shaped umbrella that hangs from a bent steel stem. */
function bell(p: Pile, cloth: Pile, x: number, y: number, z: number, turn: number, water: boolean) {
  const R = 2.5, up = 0.42;
  p.lathe(x, y, z, water ? [[0.4, -1.3], [R * 0.75, -0.5], [R, 0.1], [R, up]] : [[R, -0.3], [R, up]], RIM, 12).add(new THREE.CircleGeometry(R, 12).rotateX(-Math.PI / 2).translate(x, y + up, z), DECK);
  cloth.lathe(x, y, z, [[2.42, 2.75], [2.32, 3.1], [1.6, 3.75], [0.25, 4.12]], '#ffffff', 12);
  p.lathe(x, y, z, [[2.47, 2.66], [2.47, 2.8]], '#a8a0c4', 12);
  const c = Math.cos(turn), s = Math.sin(turn), stem = [[2.4, 0.2], [2.5, 3.8], [1.9, 5.5], [0.8, 6], [0, 5.1], [0, 4.1]].map(([a, h]) => v(x + c * a, y + h, z + s * a));
  for (let i = 0; i + 1 < stem.length; i++) bar(p, stem[i], stem[i + 1], 0.13, 0.13, STEEL);
  p.add(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 8).translate(x, y + up + 0.74, z), '#efe9dc').box(x, y + up, z, 0.1, 0.74, 0.1, '#4a4a48');
  for (let k = 0; k < 4; k++) { const a = turn + 0.8 + (k * Math.PI) / 2, q = x + Math.cos(a) * 1.15, r = z + Math.sin(a) * 1.15; p.box(q, y + up, r, 0.42, 0.45, 0.42, '#7a6048').add(new THREE.BoxGeometry(0.06, 0.45, 0.42).rotateY(-a).translate(q + Math.cos(a) * 0.24, y + up + 0.66, r + Math.sin(a) * 0.24), '#7a6048'); }
}

/** The two lattice towers of the reverse bungee, and the ball that hangs between them. */
function sling(p: Pile, [x, north, y]: V) {
  const H = 34, tops: THREE.Vector3[] = [], RED = '#c8342d';
  for (const s of [-1, 1]) {
    const cx = x + s * 6.5, z = -north, r = 0.8;
    p.box(cx, y - 0.3, z, 3, 0.7, 3, '#a9a59b');
    const leg = (i: number, h: number) => v(cx + [r, -r, -r, r][i % 4], y + h, z + [r, r, -r, -r][i % 4]);
    for (let i = 0; i < 4; i++) {
      bar(p, leg(i, 0.3), leg(i, H), 0.16, 0.16, i % 2 ? '#f1efe8' : RED);
      for (let k = 0; k < 10; k++) bar(p, leg(i, 0.4 + k * 3.35), leg(i + 1, 0.4 + (k + 1) * 3.35), 0.08, 0.08, '#f1efe8');
    }
    tops.push(v(cx - s, y + H, z));
  }
  const ball = v(x, y + 3.2, -north);
  for (const t of tops) bar(p, t, ball, 0.05, 0.05, '#3b3f42');
  p.add(new THREE.IcosahedronGeometry(1.35, 1).translate(ball.x, ball.y, ball.z), '#d9a92c').box(x, y - 0.2, -north, 5, 1.6, 5, '#8f959a');
}

export function quay() {
  const group = new THREE.Group(), p = new Pile(), tents = new Pile(), trees = new Pile(), cloth = new Pile(), film: V[][] = [];
  for (const [name, ring] of Object.entries(Q.blocks)) block(p, three(ring), PAINTS[name]);
  // Canopies along the four streets, and a wider one over the fountain at their crossing
  Q.streets.forEach((s) => {
    const line = three(s).map(([x, n, y]) => v(x, y, -n)), a = line[0], b = line[line.length - 1], long = Math.hypot(b.x - a.x, b.z - a.z), way: V = [(b.x - a.x) / long, 0, (b.z - a.z) / long], from = 13, n = Math.round((long - from) / 14), step = (long - from) / n;
    for (let k = 0; k < n; k++) {
      const t = ((from + step * (k + 0.5)) / long) * (line.length - 1), i = Math.floor(t), q = line[i].clone().lerp(line[i + 1], t - i);
      tree(trees, film, q.x, q.y, q.z, way, step / 2 + 0.15, 9.5, 13.6 + (k % 2) * 0.9, k % 2 ? 3.7 : -3.7);
    }
  });
  tree(trees, film, 0, 0, 0, [1, 0, 0], 14, 14, 16.5, 5.6);
  // The fountain: jets out of the paving in a ring
  p.add(new THREE.CircleGeometry(4.2, 24).rotateX(-Math.PI / 2).translate(0, 0.09, 0), '#7f8f94');
  for (let k = 0; k < 12; k++) { const t = (k / 12) * Math.PI * 2; bar(trees, v(Math.cos(t) * 3.6, 0.1, Math.sin(t) * 3.6), v(Math.cos(t) * 2.4, 2, Math.sin(t) * 2.4), 0.05, 0.05, '#eef6f8'); }
  // Two rows of terraces at the river's edge
  for (const row of Q.edge) {
    const edge = three(row);
    edge.forEach(([x, n, y], i) => {
      const a = edge[Math.max(0, i - 1)], b = edge[Math.min(edge.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), out = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l], turn = Math.atan2(-out[1], out[0]);
      bell(tents, cloth, x + out[0] * 3.2, y, -(n + out[1] * 3.2), turn + 0.5, true);
      if (i + 1 < edge.length) { const m = [(x + edge[i + 1][0]) / 2, (n + edge[i + 1][1]) / 2]; bell(tents, cloth, m[0] - out[0] * 1.9, y, -(m[1] - out[1] * 1.9), turn + Math.PI - 0.5, false); }
    });
  }
  sling(p, three(Q.ride)[0]);
  const clear = new Pile();
  faces(clear, film, '#ffffff');
  const roof = mesh(clear.geometry(), M.vault);
  roof.castShadow = false; roof.renderOrder = 2;
  const canopies = new THREE.Group(), terraces = new THREE.Group();
  canopies.add(lamplit(trees, 0.5, 26), roof);
  terraces.add(lamplit(tents, 0.32, 14), mesh(cloth.geometry(), M.pillow));
  group.add(lamplit(p, 0.42, 11));
  return { x: Q.x, y: Q.y, groups: { quay: group, canopies, terraces } };
}
