import type { Course } from './data';

/** Something to look at, land on or take a picture of from a helicopter. */
export interface Spot { id: string; name: string; x: number; y: number; /** Metres above the ground that a camera should aim at. */ up: number; /** Within so many metres it counts as reached. */ r: number; /** For those that are not on the map. */ clue?: string }
const P = (id: string, name: string, x: number, y: number, up: number, r: number, clue?: string): Spot => ({ id, name, x, y, up, r, clue });
export const SPOTS: Spot[] = [
  P('a-flyer', 'Singapore Flyer', 3317, -7798, 90, 260), P('a-mbs', 'Marina Bay Sands', 3000, -8480, 150, 280), P('a-trees', 'Supertree Grove', 3407, -8624, 30, 240), P('a-merlion', 'Merlion', 2357, -8088, 5, 240), P('a-durian', 'Esplanade', 2454, -7753, 20, 240),
  P('a-stadium', 'National Stadium', 4566, -6136, 50, 320), P('a-sultan', 'Sultan Mosque', 2858, -6381, 25, 240), P('a-cbd', 'Raffles Place', 1880, -8400, 160, 320), P('a-pinnacle', 'The Pinnacle@Duxton', 885, -9240, 110, 280), P('a-jewel', 'Jewel Changi Airport', 17409, 32, 25, 420),
  P('a-toapayoh', 'Toa Payoh', 1945, -2447, 40, 400), P('a-bishan', 'Bishan-Ang Mo Kio Park', 1723, 73, 0, 420), P('a-rainbow', 'The rainbow block', 7041, 555, 30, 340), P('a-waterway', 'Punggol Waterway', 7900, 5300, 0, 460), P('a-tampines', 'Tampines', 13384, -778, 30, 460), P('a-slope', 'The sloping blocks', 3768, -2936, 35, 340),
  P('s-clover', 'The round block', -196, 956, 40, 240, 'In Ang Mo Kio, near Lower Peirce Reservoir, one HDB block stands on a clover leaf. From the street nobody notices.'),
  P('s-guilin', 'Little Guilin', -8717, -16, 5, 320, 'Bukit Gombak hides a lake between cliffs, where granite was once dug out of the hill.'),
  P('s-pagoda', 'The pagoda island', -11608, -2359, 25, 260, 'Out west, seven storeys rise from an island in a lake. A white bridge leads there.'),
  P('s-barrage', 'The green roof of the Barrage', 4134, -8763, 10, 240, 'Where the river meets the sea, a dam wears a lawn that winds up like a snail.'),
  P('s-seletar', 'Black and white houses', 3610, 5271, 8, 280, 'Beside the runway in the north, British officers left houses with streets named after London.'),
  P('l-padang', 'The Padang', 2160, -7690, 0, 130), P('l-east', 'Gardens by the Bay East', 4039, -7909, 0, 200), P('l-bishan', 'Bishan-Ang Mo Kio Park', 1723, 73, 0, 260), P('l-westcoast', 'West Coast Park', -7846, -7029, 0, 230),
];
export const spot = new Map(SPOTS.map((s) => [s.id, s]));

type Leg = [x: number, y: number, z: number];
/** A smooth line through the legs, a point about every 20 m, with a gate about every `gap` metres. Heights are above the sea. */
function flight(id: string, name: string, gap: number, legs: Leg[]): Course {
  const p: Leg[] = [], at = (i: number) => legs[Math.max(0, Math.min(legs.length - 1, i))];
  for (let i = 0; i + 1 < legs.length; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 20));
    for (let k = 0; k < n; k++) { const t = k / n, q = (j: 0 | 1 | 2) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); p.push([q(0), q(1), q(2)]); }
  }
  p.push(at(legs.length - 1));
  const along = [0];
  for (let i = 1; i < p.length; i++) along.push(along[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const m = along.at(-1)!, n = Math.round(m / gap), pick = Array.from({ length: n }, (_, k) => p[k === n - 1 ? p.length - 1 : along.findIndex((s) => s >= ((k + 1) * m) / n)]);
  const e = p[Math.min(3, p.length - 1)], s = p[0];
  return {
    id: `helicopter:${id}`, mode: 'helicopter', name, m, free: 0, heading: Math.atan2(e[0] - s[0], e[1] - s[1]), start: [s[0], s[1]], gates: pick.map((q) => [q[0], q[1]]), high: pick.map((q) => q[2]),
    line: new Float32Array(p.flatMap((q) => [q[0], q[1]])), z: new Float32Array(p.map((q) => q[2])),
  };
}
/** Routes in the air. */
export const FLIGHTS: Course[] = [
  flight('bay', 'Rings over the bay', 330, [[4350, -7180, 140], [3850, -7420, 125], [3400, -7560, 120], [2900, -7870, 95], [2640, -8080, 80], [2660, -8420, 85], [2830, -8860, 130], [3250, -8950, 125], [3750, -8800, 95], [3960, -8400, 80], [3900, -7950, 95], [3650, -7620, 120]]),
  flight('river', 'Up the river', 260, [[2840, -8300, 80], [2580, -8200, 75], [2390, -8020, 75], [2230, -7985, 75], [2080, -8110, 80], [1920, -8100, 85], [1815, -7980, 85], [1760, -7830, 80], [1600, -7755, 75], [1430, -7745, 75], [1280, -7780, 80], [1190, -7650, 80], [1000, -7650, 80], [790, -7690, 80], [605, -7805, 85]]),
  flight('coast', 'Coast run', 900, [[4300, -8500, 120], [5400, -7650, 90], [7300, -7300, 70], [9600, -6760, 65], [12200, -5900, 65], [14700, -4850, 75], [16600, -4300, 80], [18600, -2700, 80], [19500, -200, 75], [19300, 2300, 75], [18100, 3500, 90]]),
];
