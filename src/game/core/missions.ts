import { spot } from './air';
import { COURSES, course, PLACES, type Course, type Kind } from './data';

export type Category = 'explore' | 'drive' | 'cycle' | 'water' | 'air' | 'special';
export const CATEGORIES: Record<Category, { name: string; note: string }> = {
  explore: { name: 'Exploration', note: 'Landmarks, neighbourhoods, parks and hidden places' },
  drive: { name: 'Driving', note: 'Complete routes and arrive in good time' },
  cycle: { name: 'Cycling', note: 'Park connectors and quiet paths' },
  water: { name: 'Water', note: 'The river, the bay and the islands' },
  air: { name: 'From the air', note: 'By helicopter: sights, rings, landings and photographs' },
  special: { name: 'Special', note: 'Singapore themes, some only at their time of year' },
};

export type Goal =
  /** Go to these places, in any order. `n` of them are enough when it is given. */
  | { type: 'visit'; places: string[]; n?: number }
  /** Find `n` places that are new to the player. */
  | { type: 'find'; kind?: Kind; n: number }
  /** Pass every gate of a route in order. `timed` gives medals, `clean` allows no bumps. */
  | { type: 'route'; course: string; timed?: boolean; clean?: boolean }
  /** By helicopter: fly up to these, land on them, or take their picture. `secret` ones have to be found by their clues. */
  | { type: 'air'; how: 'see' | 'land' | 'photo'; places: string[]; n?: number; secret?: boolean }
  /** Travel so many metres. */
  | { type: 'ride'; m: number; clean?: boolean };

export interface Mission {
  id: string; cat: Category; name: string; brief: string;
  /** 1 easy, 2 medium, 3 hard. */
  level: 1 | 2 | 3;
  /** What the player may use. The first is the one it starts with. */
  modes: string[];
  goal: Goal; xp: number;
  /** Where it begins. Left out: where the player is. */
  start?: { x: number; y: number; heading: number };
  /** Hour of the day while it runs. */
  hour?: number;
  /** Has to be done before. */
  after?: string;
  /** First and last day of the year, MM-DD. It may run over New Year. */
  season?: [string, string];
}

const landmarks = (...ids: string[]) => ids;
const route = (id: string, extra: { timed?: boolean; clean?: boolean } = {}): Pick<Mission, 'goal' | 'start'> => {
  const c = course.get(id);
  if (!c) throw new Error(`No route ${id}`);
  return { goal: { type: 'route', course: id, ...extra }, start: { x: c.start[0], y: c.start[1], heading: c.heading } };
};
/** In the air, where the bay lies ahead. */
const ALOFT = { x: 4300, y: -7250, heading: -2 };
const BAY = { x: 2319, y: -8180, heading: 0.4 };

export const MISSIONS: Mission[] = [
  { id: 'first', cat: 'explore', name: 'First evening by the bay', level: 1, modes: ['bicycle', 'scooter'], start: BAY, xp: 150, brief: 'Start beside the Merlion, ride past the Esplanade and find the Helix Bridge.', goal: { type: 'visit', places: landmarks('merlion', 'esplanade', 'helix') } },
  { id: 'five', cat: 'explore', name: 'Five icons', level: 1, modes: ['bicycle', 'scooter', 'car'], xp: 250, brief: 'Visit any five of these famous places. Choose your own way between them.', goal: { type: 'visit', n: 5, places: landmarks('mbs', 'flyer', 'supertrees', 'gallery', 'raffles', 'sultan', 'toothrelic', 'ion', 'museum', 'stadium') } },
  { id: 'hoods', cat: 'explore', name: 'Three new neighbourhoods', level: 1, modes: ['bicycle', 'scooter', 'car'], xp: 200, brief: 'Go where you have not been. Three neighbourhoods that are new to you will do.', goal: { type: 'find', kind: 'neighbourhood', n: 3 } },
  { id: 'faiths', cat: 'explore', name: 'Houses of faith', level: 2, modes: ['bicycle', 'scooter', 'car'], start: { x: 1260, y: -8700, heading: 0.7 }, xp: 320, brief: 'Temples, mosques and churches stand side by side in the old town. Visit six.', goal: { type: 'visit', n: 6, places: landmarks('toothrelic', 'mariamman', 'thian', 'armenian', 'goodshepherd', 'standrew', 'sultan', 'hajjah', 'veerama', 'gafoor') } },
  { id: 'civic', cat: 'explore', name: 'The Civic District', level: 1, modes: ['bicycle', 'scooter'], start: { x: 1960, y: -7560, heading: 3 }, xp: 260, brief: 'Courts, theatres and museums around the old cricket ground. See them all.', goal: { type: 'visit', places: landmarks('gallery', 'victoria', 'standrew', 'chijmes', 'acm', 'oldhill') } },
  { id: 'estates', cat: 'explore', name: 'Ten HDB stories', level: 3, modes: ['bicycle', 'scooter', 'car'], xp: 600, brief: 'Most of Singapore lives in HDB flats. Visit ten estates with a story of their own.', goal: { type: 'visit', n: 10, places: PLACES.filter((p) => p.kind === 'estate').map((p) => p.id) } },
  { id: 'green', cat: 'explore', name: 'City in nature', level: 2, modes: ['bicycle', 'scooter', 'car'], xp: 300, brief: 'Find four parks that are new to you.', goal: { type: 'find', kind: 'park', n: 4 } },
  { id: 'treasure', cat: 'explore', name: 'Treasure hunt', level: 2, modes: ['bicycle', 'scooter', 'car'], xp: 400, brief: 'Hidden finds are not on your map. Read a clue in your passport, then go and look. Find two.', goal: { type: 'find', kind: 'hidden', n: 2 } },

  { id: 'quarters', cat: 'drive', name: 'Chinatown to Little India', level: 1, modes: ['car'], xp: 200, brief: 'South Bridge Road, the civic district and Serangoon Road, gate by gate.', ...route('car:quarters') },
  { id: 'orchard', cat: 'drive', name: 'Orchard Road to the bay', level: 2, modes: ['car'], xp: 280, brief: 'The shopping belt, the old town and the skyline, against the clock.', ...route('car:orchard', { timed: true }) },
  { id: 'faber', cat: 'drive', name: 'Up Mount Faber', level: 2, modes: ['car'], xp: 260, brief: 'A winding road to the hilltop. Touch nothing on the way.', ...route('car:faber', { clean: true }) },
  { id: 'eastwest', cat: 'drive', name: 'Katong to Kampong Glam', level: 2, modes: ['car'], xp: 280, brief: 'From the old sea front to the old sultan’s town.', ...route('car:eastwest', { timed: true }) },
  { id: 'westside', cat: 'drive', name: 'Jurong to Clementi', level: 2, modes: ['car'], xp: 280, brief: 'Along the train line through the west.', ...route('car:westside', { timed: true }) },
  { id: 'heartland', cat: 'drive', name: 'Heartland drive', level: 3, modes: ['car'], xp: 380, brief: 'Toa Payoh, Bishan and Ang Mo Kio without a scratch.', ...route('car:heartland', { clean: true }) },
  { id: 'punggolbay', cat: 'drive', name: 'Punggol to Marina Bay', level: 3, modes: ['car'], xp: 550, brief: 'From the newest town to the heart of the city, within the target time.', ...route('car:punggolbay', { timed: true }) },
  { id: 'airport', cat: 'drive', name: 'Late arrival', level: 3, modes: ['car'], hour: 21, xp: 520, brief: 'Your guests have landed. Take them from Changi to the city along the coast.', ...route('car:airport', { timed: true }) },

  { id: 'loop', cat: 'cycle', name: 'Around Marina Bay', level: 1, modes: ['bicycle', 'scooter'], xp: 180, brief: 'One loop around the bay, past everything on the postcards.', ...route('bicycle:marina') },
  { id: 'connector', cat: 'cycle', name: 'Punggol to Coney Island', level: 1, modes: ['bicycle', 'scooter'], xp: 260, brief: 'Follow the park connector from the waterway to the wild shore.', ...route('bicycle:punggol') },
  { id: 'eastcoast', cat: 'cycle', name: 'East Coast breeze', level: 2, modes: ['bicycle'], xp: 320, brief: 'Eight kilometres along the beach. How fast are your legs?', ...route('bicycle:eastcoast', { timed: true }) },
  { id: 'bedok', cat: 'cycle', name: 'Reservoir lap', level: 2, modes: ['bicycle', 'scooter'], xp: 260, brief: 'One lap of Bedok Reservoir without bumping into anything.', ...route('bicycle:bedok', { clean: true }) },
  { id: 'lake', cat: 'cycle', name: 'Lakeside', level: 1, modes: ['bicycle', 'scooter'], xp: 240, brief: 'Gardens, bridges and herons around Jurong Lake.', ...route('bicycle:jurong') },
  { id: 'kallang', cat: 'cycle', name: 'Down the Kallang River', level: 3, modes: ['bicycle'], xp: 480, brief: 'From Bishan Park to the basin, through the heartlands.', ...route('bicycle:kallang', { timed: true }) },
  { id: 'rail', cat: 'cycle', name: 'The Rail Corridor', level: 3, modes: ['bicycle'], xp: 480, brief: 'Twelve green kilometres on the old line to Malaysia.', ...route('bicycle:railcorridor') },

  { id: 'river', cat: 'water', name: 'Up and down the river', level: 1, modes: ['boat'], xp: 220, brief: 'Take a bumboat along the Singapore River and out into the bay.', ...route('boat:river') },
  { id: 'basin', cat: 'water', name: 'To the Kallang Basin', level: 2, modes: ['boat'], xp: 280, brief: 'Under the bridges to the stadium. Watch the banks.', ...route('boat:kallang', { timed: true }) },
  { id: 'ubin', cat: 'water', name: 'The Ubin crossing', level: 1, modes: ['boat'], xp: 240, brief: 'From Changi Point to the island where time went slower.', ...route('boat:ubin') },
  { id: 'southern', cat: 'water', name: 'Southern Islands', level: 3, modes: ['boat'], xp: 520, brief: 'St John’s, Kusu and the Sisters’ Islands in one round trip.', ...route('boat:southern', { timed: true }) },
  { id: 'reservoirs', cat: 'water', name: 'Sweet water', level: 2, modes: ['boat'], start: { x: 10200, y: -2090, heading: 0 }, xp: 360, brief: 'Singapore drinks from its reservoirs. Sail on two of them. Change waters from the island map.', goal: { type: 'visit', n: 2, places: ['w-macritchie', 'w-bedok', 'w-seletar', 'w-jurong', 'w-pandan'] } },

  { id: 'wings', cat: 'air', name: 'First flight', level: 1, modes: ['helicopter'], start: ALOFT, xp: 220, brief: 'The bay from above. Fly past the Flyer, Marina Bay Sands, the Supertrees and the Merlion, in any order.', goal: { type: 'air', how: 'see', places: ['a-flyer', 'a-mbs', 'a-trees', 'a-merlion'] } },
  { id: 'rings', cat: 'air', name: 'Rings over the bay', level: 1, modes: ['helicopter'], xp: 260, brief: 'Golden rings hang over the water, around the Flyer and behind the three towers. Fly through all of them.', ...route('helicopter:bay', { timed: true }) },
  { id: 'heartair', cat: 'air', name: 'Heartlands from above', level: 2, modes: ['helicopter'], start: { x: 2900, y: -4300, heading: -0.4 }, xp: 360, brief: 'Slab blocks, playgrounds and parks, laid out like a game of blocks. See six towns the way their planners drew them.', goal: { type: 'air', how: 'see', places: ['a-slope', 'a-toapayoh', 'a-bishan', 'a-rainbow', 'a-waterway', 'a-tampines'] } },
  { id: 'postcards', cat: 'air', name: 'Aerial photographer', level: 2, modes: ['helicopter'], start: ALOFT, hour: 18.6, xp: 360, brief: 'The light is golden, and a magazine wants postcards. Bring each of four landmarks into the frame and take its picture.', goal: { type: 'air', how: 'photo', n: 4, places: ['a-mbs', 'a-flyer', 'a-stadium', 'a-durian', 'a-cbd', 'a-pinnacle', 'a-sultan'] } },
  { id: 'riverrun', cat: 'air', name: 'Up the river', level: 3, modes: ['helicopter'], after: 'rings', xp: 420, brief: 'From the bay between the towers to Robertson Quay, low over the water and against the clock.', ...route('helicopter:river', { timed: true }) },
  { id: 'landings', cat: 'air', name: 'Soft landings', level: 2, modes: ['helicopter'], start: ALOFT, xp: 380, brief: 'Three green places have room for a helicopter. Hover, come down gently, and touch the grass.', goal: { type: 'air', how: 'land', places: ['l-east', 'l-padang', 'l-bishan'] } },
  { id: 'lookouts', cat: 'air', name: 'Seen only from above', level: 3, modes: ['helicopter'], xp: 520, brief: 'Some places show their shape only to birds. Read the clues, look down, and find three of them.', goal: { type: 'air', how: 'see', secret: true, n: 3, places: ['s-clover', 's-guilin', 's-pagoda', 's-barrage', 's-seletar'] } },
  { id: 'coastrun', cat: 'air', name: 'Coast run to Changi', level: 2, modes: ['helicopter'], xp: 420, brief: 'Twenty-two kilometres along the beach, past the ships at anchor and round the end of the runways.', ...route('helicopter:coast', { timed: true }) },
  { id: 'nightflight', cat: 'air', name: 'City lights', level: 2, modes: ['helicopter'], hour: 20.5, start: { x: 5100, y: -6900, heading: -1.9 }, xp: 320, brief: 'After dark the city turns into a map of lights. Fly past five of its brightest places.', goal: { type: 'air', how: 'see', places: ['a-stadium', 'a-flyer', 'a-mbs', 'a-cbd', 'a-pinnacle'] } },

  { id: 'night', cat: 'special', name: 'City of lights', level: 1, modes: ['bicycle', 'scooter', 'car'], hour: 20.5, start: BAY, xp: 260, brief: 'After dark the bay puts on its jewels. Visit five of them by night.', goal: { type: 'visit', places: landmarks('mbs', 'artscience', 'helix', 'flyer', 'esplanade') } },
  { id: 'railways', cat: 'special', name: 'The last train', level: 2, modes: ['bicycle', 'scooter', 'car'], start: { x: 640, y: -9700, heading: 0 }, xp: 380, brief: 'Trains to Malaysia left the city until 2011. Visit the two stations they left behind.', goal: { type: 'visit', places: ['tprail', 'btrail'] } },
  { id: 'christmas', cat: 'special', name: 'Lights on Orchard Road', level: 1, modes: ['bicycle', 'scooter', 'car'], hour: 20, season: ['12-01', '01-06'], start: { x: -500, y: -6060, heading: 2 }, xp: 300, brief: 'The year ends under a canopy of lights. Ride from ION to the cathedral.', goal: { type: 'visit', places: ['ion', 'n-somerset', 'museum', 'goodshepherd'] } },
  { id: 'cny', cat: 'special', name: 'Lunar New Year in Chinatown', level: 1, modes: ['bicycle', 'scooter', 'car'], hour: 19.5, season: ['01-20', '02-25'], start: { x: 1900, y: -8250, heading: 3.5 }, xp: 300, brief: 'Lanterns, pineapple tarts and a temple full of incense.', goal: { type: 'visit', places: ['n-chinatown', 'toothrelic', 'thian', 'mariamman'] } },
  { id: 'nday', cat: 'special', name: 'Majulah', level: 2, modes: ['bicycle', 'scooter', 'car'], season: ['08-01', '08-31'], start: BAY, xp: 400, brief: 'Singapore turned independent on 9 August 1965. Visit where it was governed, housed and celebrated.', goal: { type: 'visit', places: ['gallery', 'stadium', 'stirling', 'merlion'] } },
  { id: 'deepavali', cat: 'special', name: 'Deepavali lights', level: 1, modes: ['bicycle', 'scooter', 'car'], hour: 20, season: ['10-15', '11-20'], start: { x: 1980, y: -6150, heading: 0.5 }, xp: 300, brief: 'Little India shines for the festival of lights.', goal: { type: 'visit', places: ['n-little-india', 'veerama', 'tan', 'mustafa'] } },
  { id: 'race', cat: 'special', name: 'Night circuit', level: 3, modes: ['car'], hour: 21, season: ['09-10', '10-14'], after: 'orchard', xp: 450, brief: 'Every autumn the bay becomes a race track. Drive it clean, at the speed limit.', ...route('car:orchard', { timed: true, clean: true }) },
];
export const mission = new Map(MISSIONS.map((m) => [m.id, m]));

/** Seconds for bronze, silver and gold. Gold wants a clean line, not a broken speed limit. */
export function medals(c: Course): [number, number, number] {
  if (c.mode === 'car') return [2.3, 1.8, 1.45].map((k) => Math.round((c.free * k) / 5) * 5) as [number, number, number];
  if (c.mode === 'helicopter') return [22, 30, 38].map((v) => Math.round(c.m / v / 5) * 5) as [number, number, number];
  const top = c.mode === 'boat' ? { bumboat: 6, launch: 13, electric: 3.2 }[c.boat ?? 'bumboat']! : 7.5;
  return [0.5, 0.66, 0.8].map((k) => Math.round(c.m / (top * k) / 5) * 5) as [number, number, number];
}
export const MEDALS = ['Bronze', 'Silver', 'Gold'] as const;
/** 0 for none, up to 3 for gold. */
export const medal = (c: Course, secs: number) => medals(c).filter((t) => secs <= t).length;

/** Today in Singapore, whatever the player's own clock says. */
export const today = (now = Date.now()) => new Date(now + 8 * 3600e3).toISOString().slice(0, 10);
export function inSeason(m: Mission, now = Date.now()) {
  if (!m.season) return true;
  const d = today(now).slice(5), [a, b] = m.season;
  return a <= b ? d >= a && d <= b : d >= a || d <= b;
}
/** Things a mission counts up to. */
export const steps = (m: Mission) => (m.goal.type === 'visit' || m.goal.type === 'air' ? m.goal.n ?? m.goal.places.length : m.goal.type === 'find' ? m.goal.n : m.goal.type === 'route' ? course.get(m.goal.course)!.gates.length : m.goal.m);
export const courseOf = (m: Mission) => (m.goal.type === 'route' ? course.get(m.goal.course) : undefined);
export { COURSES };
/** What still has to be found by its clue. */
export const clues = (m: Mission, got: string[]) => (m.goal.type === 'air' && m.goal.secret ? m.goal.places.filter((id) => !got.includes(id)).map((id) => spot.get(id)!) : []);
