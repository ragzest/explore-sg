# Mall entrances

`pipeline/city/mallfronts.py`, drawn by `src/city/mallfronts` with the material of the covered linkways. `pipeline/city/names.py` puts the mall's name over the doors.

Everything about the entrances is an **estimate**, their places too: nobody publishes where the doors of a mall are. What is recorded is where its walls, the streets, the footpaths and the station exits are.

| What you see | How it is placed |
| --- | --- |
| 394 entrances at 199 of 216 malls | One to four for each mall by its size, at least 30 m apart, in walls over 11 m long with 6 m free in front. Walls near a station exit, a street or a footpath come first |
| A canopy at 332 of them | 2.4 to 4.5 m deep, as far as posts, trees and the road leave room. It hangs from the wall, so people walk under it |
| A glass front over the doors at 185 | At malls over 13 m high. It ends 6.4 m under the roof, where the name of the mall is |
| 70 screens and the signs that stick out from the wall | Beside the best entrance of a mall over 16 m high. The pictures on them are made up |
| The name over the doors | The mall's own name in OpenStreetMap, in a plain typeface |
| ION's glass canopy, Tangs' green roofs and its tower | Drawn by `known.ts` over the outlines on the map. Shapes are estimated from photos |

- Malls are the buildings that are drawn with shop fronts (`MALL` in `pipeline/styles.py`), over 700 square metres and 7 m high.
- The shops beside the doors belong to the walls of the building. See `docs/city/shopfronts.md`.
- **Order:** after the building tiles, the streets, the trees, the footpaths, the linkways, `fences.py` and `exits.py`. Then `names.py`. It takes about half a minute.
- The entrances are checked against five station exits beside malls, which LTA surveyed.
