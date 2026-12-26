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

## Verges, medians, footpaths, viaduct columns and HDB blocks

`pipeline/city/verges.py` adds runs of 6 m to the same files: trimmed hedges, rows of one shrub, hedges with low flowers in front, and low ground cover. It takes about ten minutes.

- **All of it is an estimate.** Real roads and estates have such beds, but no open data says where, and the canopy map cannot tell something this narrow from the lawn. Which stretch of 36 m has one, and of what, is drawn by lot: 85% of medians, 30% of verges, 30% of footpath edges and 42% of HDB walls. Many of those drop out for want of room, and so does a plain hedge or ground cover with no neighbour. None stand in forest, wetland or golf courses.
- Runs stand on both sides of 1,000 or so viaduct columns, wherever the map has grass there. No run goes through a column.
- A run needs grass under all of it, as the app paints it. It keeps clear of asphalt, car parks, footpaths, cycling paths, lots, walls, fences, trunks, posts, other plants and water, 5 m from every crossing and 6 m from bus shelters. In medians it is at most 0.9 m high, so that drivers see over it.
- `p_kind` from 24 on is a run: 24 hedge, 25 shrubs, 26 hedge and flowers, 27 ground cover. `runOf()` in `src/city/planting/bed.ts` turns it into plants.
- **Order:** after `beds.py`, and after a change to the streets, footpaths, trees or street furniture.

## Blades of grass

`src/city/planting/turf.ts` draws tufts of grass within 19 m of the rider, close together along kerbs, paths and lawn edges and thin inside a lawn. In forest they are taller, darker and stand in clumps. They are drawn with one call and at most 2,600 at a time, and they are an estimate with no data file. Where grass may stand comes from the map the app already has: grass in the street files, and lawns, parks and estates in the ground files and `overview.bin`, less paving, roads, playgrounds, buildings and 2.6 m around each building.

## Concrete planters

The part `everyday` places the planters and draws the concrete. `src/city/planting/planters.ts` reads their positions from its files while the app runs and draws the leaves within 65 m of the camera, from the same pools as all other plants: a clipped hedge, or three ixoras where the precinct has flowers. What grows in a planter, and how high, is an estimate that both parts take from `src/city/everyday/planter.ts`. A small green block stays inside the leaves and is all that is seen farther away.
