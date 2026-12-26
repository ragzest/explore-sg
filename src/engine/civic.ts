import * as THREE from 'three';
import { boxOf } from './solids';
import { bar, M, mesh, Pile, v } from './landmark-kit';
import { WORSHIP } from './worship';
import { COURTS, gatename, rainbow } from './courts';
import { alexandra, waves } from './ridges';
import { quay } from './quay';
import { hive, keppel } from './towers';
import shapes from './shapes.json';

/**
 * The Civic District and the mouth of the Singapore River: the Civilian War Memorial, the Cenotaph, and
 * Cavenagh, Anderson and Elgin Bridge. Where they stand comes from the map; see docs/LANDMARKS.md for heights.
 * Local axes: x along the bridge or the longer side, y up, z across.
 */
const WHITE = '#f4f2ec', PAINT = '#dfe2df', GRANITE = '#b9b1a3', PALE = '#e6dfd0', PAVING = '#c9c1b3', SHADOW = '#8f8a80', BRONZE = '#5c4a34';

/** A square block that narrows towards the top. */
function taper(p: Pile, x: number, z: number, y0: number, y1: number, low: number, high: number, color: string, lean = [0, 0]) {
  const g = new THREE.BoxGeometry(1, y1 - y0, 1), q = g.attributes.position;
  for (let i = 0; i < q.count; i++) { const up = q.getY(i) > 0, k = up ? high : low; q.setXYZ(i, x + q.getX(i) * k + (up ? lean[0] : 0), q.getY(i) + (y0 + y1) / 2, z + q.getZ(i) * k + (up ? lean[1] : 0)); }
  g.computeVertexNormals();
  p.add(g, color);
}

/** Four white columns, one for each community, that lean together over an urn. */
function memorial(p: Pile, w: number, d: number) {
  const TOP = 68;
  for (let k = 0; k < 3; k++) p.box(0, k * 0.3, 0, (w - k * 1.4) * 2, 0.3, (d - k * 1.4) * 2, k % 2 ? '#d9d4c8' : '#e3ded3');
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    // Each column is an angle in plan, open towards its neighbours, so light falls between them
    const lean = [-x * 1.12, -z * 1.12];
    taper(p, x * 2.75, z * 2.75, 0.9, TOP, 2.3, 1.75, WHITE, lean);
    taper(p, x * 3.55, z * 3.55, 0.9, TOP, 1.5, 1.05, WHITE, lean);
  }
  p.lathe(0, 0.9, 0, [[0.9, 0], [0.9, 0.5], [0.5, 0.7], [0.75, 1.3], [0.8, 1.9], [0.45, 2.3], [0.5, 2.5], [0, 2.8]], BRONZE, 14);
}

/** A stepped granite pylon with a sarcophagus on top, between two low walls that carry the names. */
function cenotaph(p: Pile, w: number, d: number) {
  for (let k = 0; k < 4; k++) p.box(0, k * 0.22, 0, (w - k * 0.9) * 2, 0.22, (d - k * 0.9) * 2, k % 2 ? '#c4bcae' : '#cfc8ba');
  const y = 0.88;
  for (const s of [-1, 1]) {
    p.box(s * 4.9, y, 0, 5.2, 3, 1.1, GRANITE).box(s * 4.9, y + 3, 0, 5.4, 0.3, 1.4, PALE).box(s * 7.3, y, 0, 0.9, 3.7, 1.5, GRANITE).box(s * 7.3, y + 3.7, 0, 1.1, 0.25, 1.7, PALE);
    for (const z of [-1, 1]) p.box(s * 4.6, y + 0.7, z * 0.57, 3.6, 1.8, 0.05, BRONZE);
  }
  p.box(0, y, 0, 5.2, 2.2, 3.4, GRANITE).box(0, y + 2.2, 0, 5.4, 0.3, 3.6, PALE);
  p.box(0, y + 2.5, 0, 4.7, 7.5, 2.9, GRANITE).box(0, y + 10, 0, 4.9, 0.35, 3.1, PALE).box(0, y + 10.35, 0, 4.2, 3.6, 2.5, GRANITE).box(0, y + 13.95, 0, 4.7, 0.5, 3, PALE);
  p.box(0, y + 14.45, 0, 3.6, 0.6, 2.2, GRANITE).box(0, y + 15.05, 0, 3.2, 1.5, 1.8, PALE).gable(0, y + 16.55, 0, 2, 0.85, 3.4, PALE);
  for (const z of [-1, 1]) p.add(new THREE.TorusGeometry(0.85, 0.2, 6, 18).translate(0, y + 11.9, z * 1.3), PALE);
}

/** Height of the footbridge that the part `walkways` draws here, at x metres from its middle. */
const camber = (x: number, half: number) => Math.min(4.8, 0.1 + (4.7 * (half - Math.abs(x))) / 26);
/** Granite pylons at both ends, and flat iron bars that fan out from their heads to the deck. */
function cavenagh(p: Pile, half: number) {
  const Z = 4.35, H = 9.4, step = 2.2, n = Math.round((half * 2) / step);
  for (const e of [-1, 1]) {
    for (const s of [-1, 1]) {
      const x = e * (half - 1.2), z = s * (Z + 0.35);
      p.box(x, 0, z, 2.5, 0.7, 2.3, GRANITE).box(x, 0.7, z, 2, 2.6, 1.9, GRANITE).box(x, 3.3, z, 2.2, 0.35, 2.1, GRANITE).box(x, 3.65, z, 1.85, 4.1, 1.75, '#c3bbad');
      p.box(x, 7.75, z, 2.25, 0.35, 2.15, PALE);
      // The head is hollow: the bars run through it
      for (const a of [-1, 1]) p.box(x, 8.1, z + a * 0.72, 1.8, 1.5, 0.35, PALE);
      p.box(x, 9.6, z, 2.3, 0.3, 2.2, PALE).lathe(x, 9.9, z, [[0.7, 0], [0.45, 0.35], [0.12, 0.5], [0.16, 0.8], [0, 1.1]], PALE, 8);
      // Down to the ground behind the pylon, five bars side by side, and forward to the deck
      for (let k = -2; k <= 2; k++) bar(p, v(x, H - 0.7, z + k * 0.2), v(x + e * 11, 0.15, z + s * 0.7 + k * 0.24), 0.11, 0.34, PAINT);
      p.box(x + e * 11, 0, z + s * 0.7, 1.4, 0.35, 1.7, GRANITE);
      for (const [k, reach] of [9, 15.5, 22, 28].entries()) bar(p, v(x, H - 0.6 + k * 0.22, z), v(x - e * reach, camber(Math.abs(x) - reach, half) + 0.5, s * Z), 0.16, 0.24, PAINT);
    }
    const x = e * (half - 1.2);
    p.box(x, 6.2, 0, 0.35, 0.3, Z * 2 - 1, PAINT).box(x, 7.4, 0, 0.35, 0.3, Z * 2 - 1, PAINT);
    for (let k = 0; k < 8; k++) { const z = (k - 3.5) * 0.98; p.add(new THREE.TorusGeometry(0.38, 0.08, 4, 10).rotateY(Math.PI / 2).translate(x, 6.95, z), PAINT); }
    p.box(x, 7.7, 0, 0.2, 0.9, 1.5, PAINT).add(new THREE.CylinderGeometry(0.75, 0.75, 0.2, 12).rotateZ(Math.PI / 2).translate(x, 8.6, 0), PAINT);
    p.lathe(x, 5.1, 0, [[0.05, 0], [0.24, 0.15], [0.3, 0.7], [0.05, 0.95], [0.03, 1.1]], BRONZE, 6);
  }
  // Wrought iron along the edge of the deck: two rails, posts and a cross in every bay
  for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
    const a = -half + 2.6 + ((half * 2 - 5.2) * k) / n, b = -half + 2.6 + ((half * 2 - 5.2) * (k + 1)) / n, ya = camber(a, half), yb = camber(b, half), z = s * 3.72;
    bar(p, v(a, ya + 1.12, z), v(b, yb + 1.12, z), 0.16, 0.14, PAINT); bar(p, v(a, ya - 0.3, z), v(b, yb - 0.3, z), 0.24, 0.62, PAINT);
    bar(p, v(a, ya, z), v(b, yb + 1.1, z), 0.07, 0.09, PAINT); bar(p, v(a, ya + 1.1, z), v(b, yb, z), 0.07, 0.09, PAINT);
    p.box(a, ya - 0.6, z, 0.14, 1.75, 0.14, PAINT);
  }
}

/** The drawn road of Anderson Bridge lies between these two, metres to the side of the mapped middle. */
const ROAD = [-7.9, 0.5];
/** Two riveted trusses that rise to the middle, light arches from one to the other, and stone gateways over the footways. */
function anderson(p: Pile, half: number) {
  const L = half - 8, west = ROAD[1] + 1, east = ROAD[0] - 1, n = 16, high = (x: number) => 3 + 3.2 * Math.cos((x / L) * (Math.PI / 2)) ** 0.8;
  const at = (k: number) => -L + (2 * L * k) / n;
  for (const z of [west, east]) {
    for (let k = 0; k < n; k++) {
      const a = at(k), b = at(k + 1), ya = high(a), yb = high(b), m = (a + b) / 2;
      bar(p, v(a, ya, z), v(b, yb, z), 0.85, 0.5, PAINT);
      p.box(m, -0.9, z, b - a, 1.75, 0.6, PAINT);
      p.box(a, 0.8, z, 0.38, ya - 0.8, 0.5, PAINT);
      // Plates close the bays at the ends; the others have a diagonal each way
      if (k < 1 || k > n - 2) { p.box(m, 0.8, z, b - a, Math.min(ya, yb) - 0.7, 0.2, PAINT); continue; }
      const up = a < 0;
      bar(p, v(up ? a : b, 0.85, z + 0.12), v(up ? b : a, up ? yb : ya, z + 0.12), 0.16, 0.42, PAINT); bar(p, v(up ? b : a, 0.85, z - 0.12), v(up ? a : b, up ? ya : yb, z - 0.12), 0.1, 0.2, PAINT);
    }
    p.box(L, 0.8, z, 0.38, high(L) - 0.8, 0.5, PAINT);
  }
  const mid = (west + east) / 2, r = (west - east) / 2;
  for (let k = 4; k <= n - 4; k += 1) {
    const x = at(k), y = high(x), N = 10, arc = (i: number, up: number) => { const t = (i / N) * Math.PI; return v(x, y - 0.1 + Math.sin(t) * (2.2 + up), mid + Math.cos(t) * (r + up * 0.4)); };
    for (let i = 0; i < N; i++) { bar(p, arc(i, 0), arc(i + 1, 0), 0.12, 0.12, PAINT); bar(p, arc(i, 0.45), arc(i + 1, 0.45), 0.12, 0.12, PAINT); bar(p, arc(i, i % 2 ? 0 : 0.45), arc(i + 1, i % 2 ? 0.45 : 0), 0.06, 0.08, PAINT); }
  }
  // Raised footways outside the trusses, on the same girders
  for (const [z0, z1] of [[west + 0.3, 13.3], [east - 0.3, east - 3.4]]) {
    const z = (z0 + z1) / 2, w = Math.abs(z1 - z0), out = z1 + Math.sign(z1) * 0.15;
    p.box(0, 0.12, z, L * 2 + 6, 0.24, w, PAVING).box(0, -1, z, L * 2 - 4, 1.1, w - 0.3, SHADOW).box(0, -0.7, out, L * 2 - 2, 1.1, 0.3, PAINT);
    p.box(0, 1.35, out, L * 2, 0.12, 0.14, PAINT).box(0, 0.65, out, L * 2, 0.07, 0.08, PAINT);
    for (let k = 0; k <= n * 2; k++) p.box(-L + (L * k) / n, 0.36, out, 0.14, 1, 0.14, PAINT);
    for (const e of [-1, 1]) {
      const x = e * (L + 2.3), low = Math.min(z0, z1) + 0.45, up = Math.max(z0, z1) - 0.1;
      for (const q of [low, up]) p.box(x, 0, q, 2.6, 0.8, 1.7, GRANITE).box(x, 0.8, q, 2.2, 3.1, 1.3, PALE).box(x, 3.9, q, 2.5, 0.3, 1.6, PALE);
      const span = up - low, half2 = span / 2 - 0.6, c = (up + low) / 2, N = 8;
      for (let i = 0; i < N; i++) { const t0 = (i / N) * Math.PI, t1 = ((i + 1) / N) * Math.PI, q = Math.min(half2, 1.6); bar(p, v(x, 3.3 + Math.sin(t0) * q * 0.75, c + Math.cos(t0) * half2), v(x, 3.3 + Math.sin(t1) * q * 0.75, c + Math.cos(t1) * half2), 2, 0.55, PALE); }
      p.box(x, 4.2, c, 2.2, 1.1, span + 1.2, PALE).box(x, 5.3, c, 2.6, 0.35, span + 1.8, PALE).box(x, 5.65, c, 1.8, 0.5, span * 0.6, PALE);
    }
  }
}

/** Metres above the ground that the lanes of Elgin Bridge lie, from the road data. */
const lanes = (x: number, half: number) => 5.8 - 0.75 * (x / half) ** 2;
/** A black iron post with five round lamps. */
function lamp(p: Pile, x: number, y: number, z: number) {
  p.lathe(x, y, z, [[0.4, 0], [0.16, 0.5], [0.1, 2.9], [0.16, 3.1], [0, 3.3]], '#2f3331', 8);
  p.box(x, y + 2.75, z, 1.5, 0.08, 0.08, '#2f3331').box(x, y + 2.75, z, 0.08, 0.08, 1.5, '#2f3331');
  for (const [a, up, b] of [[0.7, 3.05, 0], [-0.7, 3.05, 0], [0, 3.05, 0.7], [0, 3.05, -0.7], [0, 3.6, 0]]) p.add(new THREE.IcosahedronGeometry(0.27, 1).translate(x + a, y + up, z + b), '#fbf6e6');
}
/** Three white concrete arches above the road, held together over the lanes, with slender hangers and lamps at the ends. */
function elgin(p: Pile, half: number, sides: number[]) {
  const L = half - 4, n = 18, up = (x: number) => lanes(x, half) + 0.4 + 7.4 * (1 - Math.abs(x / L) ** 2.2), at = (k: number) => -L + (2 * L * k) / n;
  for (const z of sides) {
    for (let k = 0; k < n; k++) {
      const a = at(k), b = at(k + 1), ya = lanes(a, half), yb = lanes(b, half);
      bar(p, v(a, up(a), z), v(b, up(b), z), 0.95, 1, WHITE);
      if (k > 1 && k < n - 1) p.box(a, ya - 0.2, z, 0.22, up(a) - ya, 0.34, WHITE);
      bar(p, v(a, ya - 0.2, z), v(b, yb - 0.2, z), 0.5, 1.2, WHITE);
      bar(p, v(a, ya + 1.05, z), v(b, yb + 1.05, z), 0.42, 0.16, WHITE);
    }
    for (const e of [-1, 1]) {
      const x = e * (L + 0.9), y = lanes(x, half);
      p.box(x, y - 1, z, 2.6, 2.9, 1.5, WHITE).box(x, y + 1.9, z, 2.9, 0.22, 1.8, WHITE);
      p.add(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 14).rotateZ(Math.PI / 2).translate(x + e * 1.33, y + 1, z), '#2f3331');
      lamp(p, x, y + 2.1, z);
    }
  }
  // Beams from arch to arch where they are high enough to drive under, with a zigzag of thin struts between them
  for (let i = 0; i + 1 < sides.length; i++) for (let k = 5; k <= n - 5; k += 2) {
    const x = at(k), a = sides[i], b = sides[i + 1];
    p.box(x, up(x) - 0.35, (a + b) / 2, 0.45, 0.5, b - a, WHITE);
    if (k < n - 5) for (const [q, r] of [[a, (a + b) / 2], [(a + b) / 2, b]]) { const w = at(k + 2); bar(p, v(q === a ? x : w, up(q === a ? x : w), q), v(q === a ? w : x, up(q === a ? w : x), r), 0.2, 0.2, WHITE); }
  }
}

const BRIDGES: Record<string, (p: Pile, half: number) => void> = { cavenagh, anderson, rainbow, elgin: (p, half) => elgin(p, half, [-8.1, 1.6, 10.9]) };
export interface Place { id: string; x: number; y: number; group: THREE.Group }
/** Models that stand by themselves, without an entry in landmarks.json: where each goes, and a group that faces the right way. */
export function civic(): Place[] {
  const out: Place[] = [];
  const put = (id: string, x: number, y: number, turn: number, p: Pile) => {
    const group = new THREE.Group();
    group.add(mesh(p.geometry(), id === 'civilian' || id === 'cenotaph' ? M.flood : M.petal));
    group.rotation.y = turn;
    out.push({ id, x, y, group });
  };
  shapes.civic.memorials.forEach((ring, i) => {
    const b = boxOf(ring, ring.length / 2), p = new Pile(), long = b.w >= b.d;
    (i ? cenotaph : memorial)(p, Math.max(b.w, b.d), Math.min(b.w, b.d));
    put(i ? 'cenotaph' : 'civilian', b.x, b.y, b.angle + (long ? 0 : Math.PI / 2), p);
  });
  for (const [id, [x0, y0, x1, y1]] of Object.entries(shapes.civic.bridges)) {
    const p = new Pile();
    BRIDGES[id](p, Math.hypot(x1 - x0, y1 - y0) / 2);
    put(id, (x0 + x1) / 2, (y0 + y1) / 2, Math.atan2(y1 - y0, x1 - x0), p);
  }
  for (const [id, draw] of [['waves', waves], ['alexandra', alexandra]] as const) {
    const { x, y, path } = shapes.civic.ridges[id], p = new Pile();
    draw(p, path);
    put(id, x, y, 0, p);
  }
  const drawn = { ...WORSHIP, ...COURTS };
  for (const [id, [x, y, east, north]] of Object.entries(shapes.civic.worship)) {
    const p = new Pile();
    drawn[id].draw(p);
    put(id, x, y, Math.atan2(north, east) + drawn[id].turn, p);
    if (id === 'hawpar') out[out.length - 1].group.add(gatename());
  }
  const { x, y, groups } = quay();
  for (const [id, group] of Object.entries(groups)) out.push({ id, x, y, group });
  out.push({ id: 'keppel', ...keppel() }, { id: 'hive', ...hive() });
  return out;
}
