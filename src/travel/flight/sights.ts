import type { Route } from '../types';

/** Something worth a look from the air. */
export interface Sight { id: string; name: string; note: string; x: number; y: number; /** Metres from which it counts as seen. */ r: number; kind: 'landmark' | 'town' | 'green' | 'water' }
const S = (id: string, kind: Sight['kind'], name: string, x: number, y: number, note: string, r = 650): Sight => ({ id, kind, name, x, y, r, note });

/** Places from the app's own lists of landmarks and parks, with what one sees of them from above. Positions in scene metres. */
export const SIGHTS: Sight[] = [
  S('mbs', 'landmark', 'Marina Bay Sands', 3040, -8442, 'Three hotel towers joined by the SkyPark, a 340 m rooftop deck.'),
  S('gardens', 'green', 'Gardens by the Bay', 3470, -8500, 'Two glass conservatories and a grove of Supertrees up to 50 m tall, on land won from the sea.'),
  S('flyer', 'landmark', 'Singapore Flyer', 3317, -7798, 'A 165 m observation wheel. You are now looking at it from its better side: above.', 520),
  S('esplanade', 'landmark', 'Esplanade', 2454, -7753, 'Two spiked shells that locals nicknamed the Durian.', 480),
  S('cbd', 'landmark', 'Raffles Place', 1880, -8330, 'The towers of the business district. The tallest stand 280 m high, a limit once set for aircraft.', 520),
  S('padang', 'landmark', 'The Padang', 2140, -7680, 'The green in front of the old City Hall, where National Day has often been celebrated.', 420),
  S('pinnacle', 'town', 'The Pinnacle@Duxton', 890, -9178, 'Seven HDB towers of fifty storeys, joined by two gardens in the sky.', 520),
  S('tanjongpagar', 'water', 'Tanjong Pagar', 1353, -9400, 'Guoco Tower, the tallest building in Singapore, beside the old port.', 520),
  S('barrage', 'water', 'Marina Barrage', 4134, -8763, 'This dam turned the bay into a reservoir of fresh water in 2008.'),
  S('stadium', 'landmark', 'National Stadium', 4566, -6136, 'One of the largest free-spanning domes in the world, beside the Kallang Basin.', 700),
  S('kampongglam', 'landmark', 'Kampong Gelam', 2858, -6381, 'The golden domes of Sultan Mosque among rows of shophouses.', 420),
  S('orchard', 'landmark', 'Orchard Road', -145, -6187, 'The shopping street began as a lane between nutmeg orchards.', 700),
  S('botanic', 'green', 'Botanic Gardens', -2193, -5219, 'Founded in 1859, and a UNESCO World Heritage Site since 2015.', 800),
  S('dawson', 'town', 'SkyVille@Dawson', -2609, -7090, 'HDB towers made of small villages, each sharing a garden in the sky.', 600),
  S('faber', 'green', 'Mount Faber', -1757, -9743, 'The hill over the harbour, where the cable car sets off for Sentosa.', 650),
  S('sentosa', 'water', 'Sentosa', -700, -11500, 'Once a military base called Pulau Blakang Mati, now an island of beaches and resorts.', 1100),
  S('southern', 'water', 'Southern Islands', 1740, -15100, 'St John’s, Lazarus and Kusu Island, half an hour from the city by ferry.', 1500),
  S('eastcoast', 'water', 'East Coast Park', 9000, -6420, 'Fifteen kilometres of beach, all of it on reclaimed land. Ships wait at anchor offshore.', 1100),
  S('geylang', 'town', 'Geylang', 6098, -4117, 'Numbered lanes of shophouses either side of one long road.', 700),
  S('toapayoh', 'town', 'Toa Payoh', 1945, -2447, 'One of the first HDB towns. Royal guests were shown it from the roof of block 53.', 800),
  S('macritchie', 'green', 'MacRitchie Reservoir', -400, -1500, 'The oldest reservoir, from 1868, with rainforest all around it.', 1000),
  S('peirce', 'green', 'Upper Peirce Reservoir', -2321, 1418, 'Water and forest in the middle of the island. Half of Singapore’s wild species live around here.', 1100),
  S('bukittimah', 'green', 'Bukit Timah Hill', -7000, -1500, 'At about 163 m the highest natural point of the country.', 1000),
  S('amk', 'town', 'Ang Mo Kio', 1525, 1133, 'A classic HDB town: slab blocks, a town centre and a round block with a plan like a clover leaf.', 900),
  S('bishan', 'green', 'Bishan-Ang Mo Kio Park', 1723, 73, 'Here the Kallang River was freed from its concrete canal and winds through the park again.', 700),
  S('punggol', 'town', 'Punggol Waterway', 7900, 5300, 'The youngest HDB town, along a waterway dug between two reservoirs.', 1000),
  S('coney', 'green', 'Coney Island', 9810, 5472, 'A strip of casuarina forest off Punggol, kept wild.', 900),
  S('tampines', 'town', 'Tampines', 13384, -778, 'A checkerboard of flats, parks and schools that won the World Habitat Award in 1992.', 1000),
  S('bedok', 'water', 'Bedok Reservoir', 10242, -1871, 'A former sand quarry, now a lake to paddle on.', 900),
  S('changi', 'landmark', 'Changi Airport and Jewel', 17409, 32, 'A glass dome with a 40 m waterfall between the terminals. Real helicopters need a clearance to come this close.', 1200),
  S('ubin', 'water', 'Pulau Ubin', 15240, 4900, 'The last kampongs, old granite quarries and mangroves.', 1400),
  S('sembawang', 'water', 'Sembawang', 315, 11216, 'Old shipyards on the strait, with Johor on the other side.', 1100),
  S('kranji', 'green', 'Kranji Marshes', -11485, 6552, 'Freshwater marsh and farmland, the emptiest corner of the main island.', 1300),
  S('jurong', 'water', 'Jurong Lake Gardens', -11740, -2200, 'Islands, a pagoda and gardens in a lake made from a river.', 1000),
  S('westcoast', 'water', 'Pasir Panjang port', -5600, -8900, 'Cranes and container stacks along kilometres of quay.', 1200),
  S('tuas', 'water', 'Tuas', -21500, -8500, 'Factories and shipyards at the western tip, and the port of the future.', 2500),
];
export const sight = new Map(SIGHTS.map((s) => [s.id, s]));

/** x, y and metres above the sea, with the name of what is there to see. */
type Leg = [x: number, y: number, z: number, name?: string];
const tour = (id: string, name: string, note: string, speed: number, legs: Leg[], loop = false): Route => {
  let at = 0;
  const stops: Route['stops'] = [];
  legs.forEach(([x, y, , what], i) => { if (i) at += Math.hypot(x - legs[i - 1][0], y - legs[i - 1][1]); if (what) stops.push({ at, name: what, wait: 0 }); });
  return { id, name, note, speed, points: legs.flatMap(([x, y]) => [x, y]), air: legs.map((l) => l[2]), stops, loop };
};
/** Sightseeing flights. They pass beside what there is to see, on the side where the view is open. */
export const TOURS: Route[] = [
  tour('skyline', 'Marina Bay skyline', 'Once around the bay, with the towers on both sides', 26, [
    [4600, -7300, 210], [3900, -7450, 190, 'Singapore Flyer'], [3050, -7500, 180], [2500, -7450, 200, 'Esplanade'], [2150, -7600, 230, 'The Padang'], [2420, -8050, 200], [2560, -8450, 230, 'Raffles Place'],
    [2500, -9000, 270], [2850, -9250, 280, 'Marina Bay Sands'], [3500, -9050, 230, 'Gardens by the Bay'], [4000, -8650, 190, 'Marina Barrage'], [4250, -8000, 180], [4600, -7300, 210],
  ], true),
  tour('heartlands', 'Heartlands', 'HDB towns between forest and river, from Toa Payoh to Punggol', 42, [
    [2900, -4300, 240], [2200, -2800, 220, 'Toa Payoh'], [1500, -600, 220, 'Bishan-Ang Mo Kio Park'], [1400, 1300, 220, 'Ang Mo Kio'], [3300, 1700, 240], [5700, 2400, 230], [6900, 3700, 230, 'Sengkang'], [7900, 5000, 210, 'Punggol Waterway'], [9500, 5900, 180, 'Coney Island'],
  ]),
  tour('coast', 'East coast to Changi', 'Beach on one side, ships at anchor on the other', 50, [
    [4200, -8200, 180], [5600, -7500, 160], [7300, -7250, 140, 'East Coast Park'], [9600, -6700, 140], [12200, -5850, 150], [14800, -4700, 170], [15800, -2600, 230], [16500, -900, 260, 'Changi Airport and Jewel'], [16900, 1500, 240], [17300, 3300, 170, 'Changi Point'],
  ]),
  tour('green', 'Reservoirs and forest', 'The green middle of the island, and its highest hill', 45, [
    [-1200, -5600, 220], [-2100, -5000, 220, 'Botanic Gardens'], [-1200, -2700, 230], [-500, -1500, 210, 'MacRitchie Reservoir'], [-1700, 300, 220], [-2500, 1500, 200, 'Upper Peirce Reservoir'], [-3000, 4200, 210, 'Upper Seletar Reservoir'], [-5200, 2500, 260], [-6700, -300, 310], [-6500, -1700, 330, 'Bukit Timah Hill'],
  ]),
  tour('south', 'Harbour, Sentosa and the islands', 'From the business district over the port to the southern beaches', 45, [
    [2300, -9500, 260], [1000, -9800, 230, 'Tanjong Pagar'], [-900, -10150, 200, 'Mount Faber'], [-2100, -10900, 180], [-1700, -11900, 160, 'Sentosa'], [100, -12600, 150], [1300, -14300, 160], [1900, -15600, 170, 'Southern Islands'], [3300, -13700, 180], [3700, -11000, 200], [3300, -9500, 230, 'Marina Bay Sands'],
  ]),
  tour('island', 'Right across Singapore', 'Tuas to Changi in one flight, high above everything', 68, [
    [-21000, -8000, 420, 'Tuas'], [-16500, -5200, 420], [-11700, -2700, 420, 'Jurong Lake Gardens'], [-7200, -1200, 460, 'Bukit Timah Hill'], [-2400, -300, 440, 'MacRitchie Reservoir'], [1700, 200, 420, 'Bishan'], [6200, 1100, 420, 'Hougang'], [12500, -300, 420, 'Tampines'], [16300, 800, 400, 'Changi Airport and Jewel'],
  ]),
];
