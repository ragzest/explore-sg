# Road tunnels and bus interchanges indoors

Rebuild with `python pipeline/city/tunnels.py`, after `decks.py`, `bus.py` and any change to the building tiles. It takes a few minutes.

- **Where roads run:** [OpenStreetMap](https://www.openstreetmap.org/copyright), by way of Overture Maps (ODbL): roads marked as tunnel, with their level, and roads that cross a building's outline.
- **Which roads matter:** every tunnel of a public road, and every road that a bus service uses (`public/bus`).
- **Woodlands Bus Interchange** is on [Level B1](https://en.wikipedia.org/wiki/Woodlands_Bus_Interchange), so it is the one interchange below the street.

## What is drawn

| Kind | Where | How |
| --- | --- | --- |
| Ramp | The open road up to 95 m before a tunnel | Sinks at up to 8.5%, between concrete walls. It ends early where another road joins at street level |
| Tunnel | Mapped tunnels below the street | 6.6 m below the street, 5.4 m high, with lamps |
| Hall | Bus roads that cross a building at street level | A passage through the building, 5.4 m high, with a doorway at each end |

In the first version buses drove through 30.6 km of buildings, counted over every service. Now 33 m are left, on two services.

## How the inside is drawn

The ground is one surface and buildings are solid, so neither is cut. `src/city/tunnels` marks the openings in bit 2 of the stencil, moves everything behind them out of the way in the depth buffer, and then draws the inside. When the camera itself is inside, it does this for the whole picture. Vehicles that go inside must be drawn after that: give them a `renderOrder` of 20 or more.

Only squares of 500 m within 750 m of the rider are built, one at a time. The map view shows no tunnels.

`tunnels(ctx)` in `src/travel/tunnels.ts` tells anyone else how deep a road is: `find(x, y, dx, dy, reach)` gives metres below the street, the kind, and the distance from the middle to the wall.

## Gaps

- Depths, slopes, walls, roofs and lamps are estimates. No open source records them.
- Interchanges other than Woodlands stand at street level. Some, such as Pasir Ris, may not.
- Halls are passages as wide as their lanes. Berths, waiting areas and signs are left out.
- Traffic does not go down with the road yet: other vehicles still drive on the ground above.

## Streets that run under a building

The map tags some ordinary streets as tunnels though they lie at street level, such as Ang Mo Kio Avenue 12, Kirk Terrace and Hillview Connect. `pipeline/roads.py` treats a street of class 5 or bigger at level 0 as a street, so it keeps its asphalt. Where a building stands over it, the passage gets a doorway and asphalt inside, like the halls of the bus interchanges. The height of these passages, 5.4 m, is an estimate.
