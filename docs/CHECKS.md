# Checks

Two kinds: against official registers, and of the map against itself.

## Against official registers

`pipeline/tests/test_city.py` checks that a part follows the standards and lands near a few chosen places. `pipeline/tests/test_reference.py` goes further: it compares the finished map with whole registers. Both run in CI. `python pipeline/reference.py` refreshes the registers, which are kept small in `pipeline/tests/reference.json`.

All registers come from data.gov.sg under the Singapore Open Data Licence. Their links and dates are in that file.

| What | Compared with | Result on 26 December 2026 |
| --- | --- | --- |
| Which stations are open | LTA station exits | All agree. They follow the same register, see below |
| Where stations are | URA rail station boxes, LTA exits | All within 120 m |
| Viaducts | Stations that URA has underground | None over an underground station |
| Buildings | 129 hawker centres, 129 community clubs, 21 fire stations, 468 hotels, 77 monuments | A building at 819 of 824 addresses. The rest are two small lodges and three monuments without a building, such as the Padang |
| Tower heights | Published heights of four towers | All within 8 m |
| Bus stops | LTA's survey of bus stops | Half within 0.04 m, 99% within 17 m. The survey's records date from August and September 2026, so stops that LTA moved later differ by up to 165 m |
| Land and sea | SLA National Map | Next to nothing lost. About 1.8% extra, nearly all land under reclamation |

**Not fully independent:** the exit signs are built from LTA station exits, and the boat map uses the SLA National Map. Which stations are open also follows LTA's exits (`pipeline/railstations.py`), so that row only shows that nothing was lost on the way. The land outlines and the names and places of most stations come from OpenStreetMap, so those comparisons still count.

## Known errors

`KNOWN` in the test lists what is wrong today, so that nothing new slips in. Take a line out when it is fixed.

None at the moment.

Fixed since: Skywaters Residences, Newport Residences, Zyon Grand and Promenade Peak are still being built and were drawn finished. The part [sites](city/sites.md) now draws them, and every other mapped construction site, as unfinished.

## Not checked, because no open register exists

Deck heights, tree positions, the look of any building, and most heights of private buildings.

## Everything in its place

These compare the files that the app loads with each other, for the whole island and on every pull request. They run in Python, not in the browser.

- `pipeline/city/space.py` finds things that stand still in the wrong place: more than 1 m inside a building or on the asphalt. Its limits are in `test_space.py`.
- `pipeline/placement.py` follows what moves, and looks at the buildings themselves. Its limits are in `test_placement.py`.

`python pipeline/placement.py` prints all counts. `python pipeline/placement.py floating 40` lists the forty worst places of one check, with an address for the app. A limit is what was found when it was last lowered. It only ever goes down.

| Check | What counts as wrong |
| --- | --- |
| `roads-walls`, `paths-walls`, `people-walls` | A road, a rider's path or a footpath runs through a building |
| `roads-asphalt`, `traffic-road`, `buses-road` | A public road, a traffic lane or a bus route leaves the asphalt for over 3 m, outside tunnels. The ramps to bridges and covered streets count as road too |
| `paint-road` | A lane marking lies more than 0.7 m off the road for over 1 m |
| `kerbs-walls` | A kerb runs through a building. After `streets.py` and `kerbs.py`, run `streets.py paint` |
| `stops` | A bus shelter stands on a road or in a building |
| `stops-red` | A bus shelter stands on a red cycling path |
| `red-water` | A red cycling path lies on open water |
| `roads-blocked` | A building stands in the middle four fifths of a public road |
| `traffic-walls`, `buses-walls` | A car or a bus would scrape a building. Bus routes are counted in pieces of 4 m along the line that the bus drives |
| `traffic-stale` | `traffic.py` has not run since `nav.py`, so lanes belong to the wrong roads |
| `riders-water` | Somewhere within the clear width of a road or path, a wheel would be over water or beside a bridge deck for over 3 m, or run into the stairs, a pier or a lift of a footbridge |
| `riders-road` | A bicycle at the edge of a public road is off the asphalt. One point every 5 m, on each side it may ride |
| `paths-water`, `people-water` | A path crosses open water, over 3 m from the bank, where no road, pavement, pier or deck is drawn |
| `people-road` | A pavement, not a crossing, runs along the asphalt |
| `boats` | A boat route or lane has less clear water than half the width of its boat, or crosses a building |
| `lots-walls`, `lots-lots`, `lots-lanes` | A parking lot in use reaches into a building, another lot or a driven lane |
| `floating` | Part of a building starts in the air with nothing under it. Roofs on posts and shelters don't count |
| `doubled` | Two different buildings share ground and neither lies inside the other |

**Limits of these checks.** Outlines are off by up to a metre or so between LTA's surveys and OpenStreetMap, so a small count is noise. Whether two vehicles touch each other while they drive is tested in the app's own tests, not here.
