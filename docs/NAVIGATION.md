# Navigation

Type a place, press Start, and a car or bicycle drives there along real roads. Nothing asks a server: the search, the road map and the planner are files of this site and run in the browser, each in its own worker, so the picture never waits for them.

| Part | Where |
| --- | --- |
| Search and addresses | `src/search/`, `pipeline/addresses.py` |
| Road map: which road leads to which, and forbidden turns | `pipeline/routing.py`, read by `src/nav/roadmap.ts` |
| The best way, as a line on the lanes | `src/nav/planner.ts`, `line.ts` |
| Directions | `src/nav/turns.ts`, `words.ts` |
| The line on the map and on the road | `src/nav/ribbon.ts` |
| Planner, vehicle chooser, directions on the screen | `src/nav/Navigate.tsx`, `art.tsx`, `nav.css` |
| Vehicles, driving, collisions, cameras | `src/travel/`, see [ARCHITECTURE.md](ARCHITECTURE.md) |

`src/nav` knows nothing about vehicles beyond car or bicycle, and `src/travel` nothing about planning. They meet in two calls: `travel.follow(route)` and `travel.trip()`, which tells how far the journey is.

## Search

`addresses.json` has 18,398 street addresses, 18,074 of them with a postal code, and 8,932 malls, schools, clinics, hotels and other places. HDB blocks were in the search before and come from HDB's own records.

- Overture's layer of Singapore addresses is marked proprietary, and OneMap needs an account token, which must not be in a public repository. So the addresses come from the 155,000 places in Overture's open places layer, which state their own address. Where the places at one address agree on where it is, that is the address.
- Checked against 7,030 addresses of HDB blocks, half are within 16 m, 90% within 62 m and 95% within 114 m.
- An address where no listed shop, office or clinic stands, such as many private houses, is not found by its number. Its street is.

## The way

`routing.py` joins the pieces of `public/data/nav` between two junctions into links and keeps the part of the network in which every place can reach every other: 8,202 km for cars and 13,882 km for bicycles. A link knows its direction, length and cost. Cars also get 12,922 forbidden turns from OpenStreetMap. Another 707, over three roads or more, are left out. The same turns go to the traffic as `turns.bin`.

- **Cost** is time at the usual speed of a road, plus time for turns, more for a right turn across traffic. Cars avoid car parks and service roads. Bicycles prefer paths and never use an expressway, or a footbridge that has only stairs: paths that climb more than 1 in 4 are left out.
- **Start and end** are looked for around the place, not on expressways, bridges or in tunnels. A vehicle that is moving starts in the direction in which it points.
- **The line** keeps to the left. On roads with surveyed lanes it takes the lane that leads to the next turn, and changes lanes well before it.
- **Time** counts speed limits and bends, and a delay for each junction. On streets with lights it counts 56% of the limit, set after one drive from Toa Payoh to Marina Bay Sands through the traffic of the app: 8.2 km in 18.5 minutes. It stays an estimate.

`plan-car.bin` (1.1 MB) or `plan-bicycle.bin` (2.5 MB) is fetched when the first journey is planned, and then the network tiles along the way.

## On the way

- The blue line is one mesh and one draw call, laid 760 m ahead and renewed every 60 m.
- 30 m off the line, or with no way back to it, the planner is asked for a new route from where the vehicle is. Changing between car and bicycle does the same.
- "I want to drive it myself" keeps the line and the directions and leaves the wheel to the user.
- The vehicle drives all of the way. "Skip the journey and appear there" is the only jump, and says so.

## Checks

`src/tests/nav.test.ts` plans five journeys on the real files: an HDB estate to a mall, a home to Marina Bay, a neighbourhood to an MRT station, one across the island by expressway, and a bicycle on park connectors. It checks each against the network, the direction of the traffic included, and drives it to the end without a jump. It also fails when `routing.py` has not run since `nav.py`.

`node tools/journey.mjs --to "Marina Bay Sands"` does the same in a real browser with all the traffic, through the search box and the Start button, and keeps pictures.

## Not there yet

- Directions are not spoken.
- Road works, closures by time of day and the live state of traffic are not known.
- ERP charges are not part of the time or cost.
