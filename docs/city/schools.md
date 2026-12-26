# School gates

`pipeline/city/schools.py`, drawn by `src/city/schools` with the material of the covered linkways. `pipeline/city/names.py` writes the names.

The grounds of each school, its name and the roads into it are on OpenStreetMap. The rest is an **estimate**: whether there is a gate, a wall, a guard post or a flagpole, where exactly it stands, and how it looks.

| What you see | How it is placed |
| --- | --- |
| A wall with the school's name | Beside the widest road into the grounds, just inside their edge, or facing the nearest road where no road leads in. One for each school or college with a name of up to 36 letters |
| A sliding gate that stands open | On that road, where it crosses the edge or a little further in |
| A guard post | Behind the gate, where there is room |
| Three flagpoles, one with the national flag | 6 to 30 m behind the wall |

- Buildings, roads, footpaths, trees, posts, fences and garden walls stay free. A school without room for something does not get it: 349 have a name wall, 229 a gate, 76 a guard post and 276 flagpoles.
- The gate stands square to its lane, at most 15 m inside the grounds.
- Letters are plain. There are no crests, and the second flag is a plain colour.
- **Order:** after the building tiles, the streets, the trees, the footpaths, `fences.py` and `plots.py`. Then `names.py`. It takes about half a minute.
- The positions are checked against the plots that URA's Master Plan 2019 keeps for four schools. 92 % of the name walls stand within 10 m of a plot for education; the others are mostly private schools and training centres on other land.
