# Shrubs, hedges and tree pits

`pipeline/city/planting.py` places them after `trees.py` has run, `src/city/planting/` draws them within 165 m of the camera, those within 34 m in full. All plants share one pool per kind, whatever block they are in, so a view takes about ten draw calls.

- **Source:** the same [Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) as the trees (Meta and World Resources Institute, CC BY 4.0, pictures from 2015 to 2019), and the roads, paths and areas of the base map (OpenStreetMap, LTA).
- **Recorded:** where low plants grow. These are patches 0.9 to 2.6 m high with nothing taller than 3.4 m within 3 m, one plant per 5.5 m square, within 22 m of a road or path.
- **Estimated:**
  - What each plant is. `src/city/planting/plants.ts` picks from plants that are common in Singapore's roadside beds: ixora, bougainvillea, heliconia, bird's nest fern, red cordyline, spider lily, yellow duranta, green shrubs and trimmed hedges. Neighbours within 14 m share a kind. In mapped forest there are only ferns, bird's nest ferns and green shrubs. A hedge is only drawn within 4 m of a kerb, path or wall, and runs along it.
  - Undergrowth in mapped forest within 11 m of a road or path.
  - Tree pits: a square of soil under every tree that stands on paved ground near a road, on a pavement or on a square.
- **Gaps:** plants under tall trees cannot be seen from above. Lawns that nobody mapped still count as paved ground, so some trees there get a pit.

Low plants only stand where the app paints something they can grow in: parks, lawns, forest, verges, estate ground, and plain land that the satellites of the `cover` part saw green. Bare paving, plazas and built-up plots have none, also where the canopy map shows something low, which may be a parasol or a planter.

Esplanade Bridge has bougainvillea in its median: 134 beds of 2 m, placed by `bridges()` along the median of `decks.bin` and raised to the deck in `src/city/planting/`. That pink bougainvillea grows there is known from [a photo of 2012](https://commons.wikimedia.org/wiki/File:Transcab_taxi_on_Esplanade_Bridge,_Singapore_-_20121027.jpg). Its colour, height of 0.7 m and density are estimates. Run `planting.py` again if the median moves.

## Beds around condominiums

`pipeline/city/beds.py` adds 76,700 beds of 2 m along the walls of condominiums and private apartment blocks to the same files. It takes about 40 seconds.

- **All of it is an estimate.** Nobody maps these beds, and the canopy map cannot tell something this narrow from the wall. What is recorded is where the walls, roads, paths and fences are.
- Each building has a trimmed hedge (70%) or shrubs at the wall, in places lower shrubs in front, and gaps of 6 m. On paved ground there is soil with a concrete edge, in a lawn there is none.
- A bed keeps clear of roads, footpaths, lots, fences, posts, pools, porches and other buildings. It is left out where a building or a wall hides it from the nearest road, or where that road is more than 25 m away.
- `p_kind` from 6 on is a bed: 6 + plant at the wall (0 shrub, 1 hedge, 2 flowering) + 3 × plant in front (0 none, 1 shrub, 2 flowering) + 9 with soil. `src/city/planting/bed.ts` turns it into plants. From more than 70 m away only the row at the wall is drawn.
- **Order:** after `planting.py`, which drops the beds, and after the tiles, streets, footpaths, `fences.py`, `gardens.py`, `pools.py` and `plots.py`.
