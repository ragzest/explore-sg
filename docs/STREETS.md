# Streets

`pipeline/streets.py` cuts one file per 1.5 km tile into `public/data/streets`. `src/engine/streets.ts` turns a file into meshes in the worker, and `src/engine/street-layer.ts` streams and draws them around the camera. Where a tile has streets on screen, the older ribbon roads step aside (`uPaved` in `materials.ts`).

| What you see | Where it comes from | Measured? |
| --- | --- | --- |
| Edge of the road, traffic islands | LTA Road Kerb Line | Measured. Where no kerb was surveyed, a usual width for that class of road |
| Which ground between kerbs is road | Nothing inside a station entrance, unless a mapped road runs through. A closed kerb without lane paint inside is an island or a median. Ground behind a kerb is road only if a centreline or lane paint runs there. OpenStreetMap's lines are often a few metres off, so a line on the wrong side of a kerb is left out where the painted road next to it has no line of its own | Worked out |
| Lane lines, yellow boxes, stop lines, bus lanes, crossing lines | LTA Lane Marking | Measured, drawn in the widths and dashes LTA lists for each type |
| Lane lines on main roads that LTA has not surveyed, such as Tengah, Jurong Island, the airport roads and the new Rochor Road: about 400 km | Midway between the lanes that traffic drives in (`guessed()` in `streets.py`), in LTA's usual pattern for that kind of road. Only where less than a quarter of the road has lines on record. Small streets stay bare | **Estimate** |
| Asphalt under newer roads, 6 km in short pieces, mostly slip roads | A strip along OpenStreetMap's line where it leaves the surveyed road (`missing()` and `mended()` in `streets.py`) | The line is mapped, the width is an **estimate** |
| Yellow tactile tiles and lowered kerbs where people cross | At lights and zebras (`pipeline/crossings.py`) | The places are mapped. Tiles, their size and the lowered kerb are an **estimate** |
| Lane arrows | LTA Arrow Marking | Position, direction and type are measured. The outline is ours |
| Zebra crossings | OpenStreetMap crossings that have LTA zigzag lines and no traffic light | Position is mapped. The bars are ours |
| Footpaths, park connectors | OpenStreetMap | Mapped, also under roofs and viaducts. Widths are estimates: 1.7 m, or 2.2 m for cycling paths |
| Red cycling paths with a bicycle mark | LTA Cycling Path, drawn on OpenStreetMap's line where that is within 8 m, because bicycles follow it | Mapped. [LTA](https://lta.gov.sg/content/ltagov/en/newsroom/2024/8/news-releases/enhancing-pedestrian-safety-on-public-paths.html) coats new ones red and makes them 2 m wide. Which older ones are still grey is not recorded, so all are red here. Marks are 50 m apart, as in LTA's standard details; where exactly they are is not recorded |
| Pavements and grass beside roads without a mapped path | Nothing: a usual verge and pavement for that class of road | **Estimate** (`p_kind` 1 and 2 in the files) |
| Black and white kerbs | At closed islands, medians up to 7 m wide and bends tighter than about 30 m, as in street photos on Wikimedia Commons. Blocks of 0.6 m | **Estimate**. No open record |
| Height of a kerbstone | 13 cm everywhere | **Estimate** |
| Grain of asphalt and paving | Scans "Asphalt 01" and "Concrete Pavement" from [Poly Haven](https://polyhaven.com), CC0 | Real surfaces, though not from Singapore |
| Wear, cracks and patches | Painted from noise by `pipeline/textures.py` | Decoration |
| Tyre tracks, oil, skid marks, sealed patches and cracks along each lane | Drawn along the lanes that traffic drives in (`wear()` in `streets.ts`, `WORN` in `street-layer.ts`). Nobody publishes the state of the asphalt | Decoration, in lanes that are measured |
| Kerb channels, drain gratings and manhole covers | No open record. Gratings stand every 18 m along the kerb, covers on a scattered grid | Decoration |

Markings on flyovers are told from those on the road below by their direction, because LTA does not publish the level of a marking.

Everything keeps to the shared scene metres (x east, y north, from SVY21 28000 E, 38000 N). File coordinates are 1/40 m from the tile centre.

`uStreet` runs from 0 on the map to 1 at street level, and blends the map colours into real materials.
Paint is widened to about a pixel and faded by the same factor, so far lines do not flicker.

Contains information from LTA datasets accessed on 25 December 2026 from data.gov.sg, made available under the terms of the [Singapore Open Data Licence version 1.0](https://data.gov.sg/open-data-licence). © OpenStreetMap contributors.

Where LTA has lane markings but OpenStreetMap has no road yet, such as the second carriageway of Punggol Central, the surface is grown from the markings (`unmapped()` in `streets.py`). Where a mapped road is narrower than its paint, the surface is widened to the paint. LTA also maps what is inside road tunnels: markings, arrows, words and signs that lie in a tunnel and on no surface road are left out (`buried()` in `streets.py`, `below()` in `roadside.py`). Kerbs and guessed verges are left out inside HDB car parks.

Markings are cut at the edge of the tile and end with the asphalt. An edge line that the two surveys put up to a metre outside the kerb moves just inside it. `python pipeline/streets.py paint` rebuilds only the markings on the stored surface, in about five minutes, and cuts kerbs off where a building stands over a driveway. Run it after `streets.py` and again after `kerbs.py` and `city/traffic.py`. `python pipeline/crossings.py` comes last of all, after `city/people.py`, because `paint` takes its tiles away. `paint` ends with `python pipeline/dry.py`, which can also run alone (six seconds): it takes red cycling paths off open water, where LTA's line runs beside the bridge that carries the path.

`python pipeline/deckpiers.py`, after `nav.py`, `footing.py` and `city/people.py`, takes the piers of flyovers off the roads and paths below. Where the real ones stand is not recorded. A pier in the way moves along its deck, or goes if there is no clear place near. `roadside.py` puts a lamp or sign that stood in the middle of a footpath at its side, 1 m from the line people walk, because the maps often give only a rough middle of the path.

Where the two maps disagree, `settle()` in `nav.py` moves a road line sideways onto the asphalt. It spreads a shift over six times its length, so nobody swerves, and leaves an expressway alone that would have to move more than 3 m. `past_tips()` lets a slip road join just past the kerbed tip of an island when OpenStreetMap joins it before the tip.

Near the camera only: the map loads street tiles below 1.4 km, and kerbs stop at 300 m, signs at 450 m, markings at 900 m and posts at 1 km. Surfaces are cut into 500 m squares so that what is out of view is skipped.

Widths, bus bays and yellow boxes seen on photographs of roads without a survey are tables in `pipeline/roads.py` (`SEEN`, `BAYS`, `BOXES`). After adding a row, change `e_half` and `e_room` of those edges in `public/data/nav` in place instead of running `nav.py`, which numbers all edges afresh. Then run `streets.py x,y` for the tiles, `city/traffic.py`, `streets.py paint x,y`, `crossings.py`, `buslanes.py` and `shelters.py`.

## Beside the road

`pipeline/roadside.py` writes `public/data/roadside`, `src/engine/roadside.ts` stands everything on the ground or on its flyover in the worker, and `roadside-layer.ts` draws it as instances.

| What you see | Where it comes from | Measured? |
| --- | --- | --- |
| Lamp posts | LTA Lamp Post | Position is measured. Heights (10 m on main roads, 6.5 m elsewhere) and the arm towards the nearest road are estimates |
| Traffic lights | LTA Traffic Signal Aspect | Position, type and direction are measured. The post that carries an overhead light, and the timing, are made up: `signals.ts`. Lights at a junction are sorted by the way they face: two phases where two roads cross, three where three do (471 of 3,144 junctions) |
| Street name plates | LTA Traffic Sign | Position is measured, the name is the nearest street's. Short forms (Rd, Ave, Bt), size and the end that holds them follow photos |
| Posts of zebra crossings | LTA Traffic Signal Aspect | Position is measured. Bands and globe follow photos. A blue crossing sign surveyed within 4 m hangs on the same post |
| Road signs | LTA Traffic Sign | Position, type and direction are measured. The artwork is drawn from the sign's description in `sign-atlas.ts`. Height limits and lane signs over the road hang from the bridge they were surveyed at, or from an arm with an estimated post at the kerb |
| Words on the road | LTA Word Marking | Position and text are measured. Letters are 2.4 m long, or shorter where the next word of a phrase follows closely |
| Guard rails | LTA Guardrail | Line is measured, height is a usual 0.75 m. One counts as standing on a flyover only where most of it runs along that flyover |

Posts that stood on the asphalt or in a building step aside by at most 3.2 m (8 m for overhead lights, 12 m for overhead signs); what finds no room there is left out. `roadside.py` prints how many

LTA records overhead lights and arrow boards a quarter turn from the way they face. That was found by comparing them with the lane arrows nearby.

## Sky and light

`sky.ts` draws a dome with drifting clouds that fades in at street level. The clouds are invented; the sun follows the time of day. In a travel mode the shadow map covers about 200 m around a point ahead of the rider, so shadows there are sharp. `groundMaterial` adds lawn, paving and soil textures within about 1 km of the camera.
