# MRT entrances and exits

Rebuild with `python pipeline/city/exits.py`, after `lines.py` and `stations.py`.

- **Exits:** [LTA MRT Station Exit](https://data.gov.sg/datasets/d_b39d3a0871985372d7e1637193335da5/view), 16 December 2026, Singapore Open Data Licence. It gives the position, station and code of 624 exits.
- **Entrance buildings:** outlines from OpenStreetMap, by way of Overture Maps (ODbL). This part draws them in place of the plain mapped building.
- **Position check:** five stations in OpenStreetMap.

## What stands at each exit

| Exits | What is drawn |
| --- | --- |
| 206 with a mapped entrance outline | A glass entrance on that outline, open where the exit is |
| 103 at underground stations without one | A shelter 7 to 9.5 m deep. It is an estimate, and it keeps clear of roads and buildings |
| 106 inside malls and offices | A sign post at the nearest side in the open air, at most 60 m away |
| 189 at stations on viaducts | A sign post. The hall is in the part `stations` |
| 20 others | A sign post at the recorded place, for lack of room |

Signs show the exit's letter or number in black on yellow, with the station's name and codes. They carry no logos.

Every post is then checked against the buildings and roads that the app draws, and moves to the nearest free spot if it stands in one: 56 posts moved, 15.5 m at most. Shelters keep off the drawn asphalt and step aside by up to 6 m for that. A door opens on the side nearest to LTA's point that does not face asphalt. No exit is inside a building or on a road. 31 of the mapped outlines still overlap drawn asphalt, because the two maps disagree there.

## Gaps

- The glass, the roof and the way the stairs run are the same everywhere. Older entrances, such as those of 1987, look different in reality.
- The lift, wall panels, posters and lamps inside an entrance, and the gates, machines and benches in a long one, are the same idea everywhere and are estimates.
- The ground cannot be cut open, so the stairs and escalators are drawn by a shader on a flat patch of floor. They stand still, and no train or hall shows below.
- LTA records a point for each exit, not which way it faces. A door is on the nearest side of its outline.
- An outline above 1,500 m², such as Stadium, stays a building and gets a sign post. The outline of Dhoby Ghaut station below the ground is taken off the map.
