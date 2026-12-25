# Shrubs, hedges and tree pits

`pipeline/city/planting.py` places them after `trees.py` has run, `src/city/planting/` draws them within 230 m of the camera.

- **Source:** the same [Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) as the trees (Meta and World Resources Institute, CC BY 4.0, pictures from 2015 to 2019), and the roads, paths and areas of the base map (OpenStreetMap, LTA).
- **Recorded:** where low plants grow. These are patches 0.9 to 2.6 m high with nothing taller than 3.4 m within 3 m, one plant per 5.5 m square, within 22 m of a road or path.
- **Estimated:**
  - What each plant is. Neighbours within 40 m share a kind. A hedge is only drawn within 4 m of a kerb, path or wall, and runs along it.
  - Undergrowth in mapped forest within 11 m of a road or path.
  - Tree pits: a square of soil under every tree that stands on paved ground near a road, on a pavement or on a square.
- **Gaps:** plants under tall trees cannot be seen from above. Lawns that nobody mapped still count as paved ground, so some trees there get a pit.

Low plants only stand where the app paints something they can grow in: parks, lawns, forest, verges, estate ground, and plain land that the satellites of the `cover` part saw green. Bare paving, plazas and built-up plots have none, also where the canopy map shows something low, which may be a parasol or a planter.

Esplanade Bridge has bougainvillea in its median: 134 beds of 2 m, placed by `bridges()` along the median of `decks.bin` and raised to the deck in `src/city/planting/`. That pink bougainvillea grows there is known from [a photo of 2012](https://commons.wikimedia.org/wiki/File:Transcab_taxi_on_Esplanade_Bridge,_Singapore_-_20121027.jpg). Its colour, height of 0.7 m and density are estimates. Run `planting.py` again if the median moves.
