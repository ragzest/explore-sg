# Building standards

Rules for everyone who adds to the city. How to send in a change is in [CONTRIBUTING.md](../CONTRIBUTING.md).

This page began as notes between people who each looked after one area, in "threads". Read "the integration thread", "the streets thread" and so on as whoever maintains that area. From outside the project, ask by opening an issue. "The user's Mac" is the machine the speed is measured on.

The system behind the map is in [ARCHITECTURE.md](ARCHITECTURE.md), the datasets in [DATA.md](DATA.md).

## Add a city part

A part is one kind of thing: petrol stations, bus stops, trees. It has a few folders and files of its own, and **adding one edits no shared file**. Copy `exits`, the smallest example.

| What | Where |
| --- | --- |
| Pipeline step | `pipeline/city/<id>.py`, ends by calling `publish()` from `common.py` |
| Data | `public/city/<id>/`, written by `publish()`, never by hand |
| Drawing | `src/city/<id>/index.ts`, default export of type `Open` |
| Note | `docs/city/<id>.md`: sources, method, gaps |

The engine finds the folder by itself. It then loads the code after the first view is up, streams the data, builds and frees blocks around the camera, adds a switch under Layers, and lists the sources under About the data. The tests cover it too. If a part breaks, only that part disappears.

```ts
const open: Open = (city) => ({
  rings: [150, 700],                      // metres where detail changes; not drawn past the last
  block(spots, tile, lod) { ... },        // one 500 m block: return a mesh or group, or null
  root,                                   // optional: always in the scene, for things seen from afar
  tick(dt, time) { ... },                 // optional: only if something moves
});
```

- `scatter(model, material, spots)` in `src/city/kit.ts` draws many copies of a model in one call, standing on the ground.
- `city.stand(object, x, y)` does the same for a single model.
- Extra numbers per item go in `items` and arrive as `tile.<section>[spot.i]`. Shapes that are not points go in `extra` files, read with `city.load()`.
- **Taking over from the base map.** `takes=["trees"]` hides the base trees within your last ring. `"viaducts"` and `"trains"` hide those everywhere. `replaces=[(x, y)]` removes the mapped building around each point, near and far, so your model can stand there. The point must lie inside the outline: use Shapely's `representative_point()`, not the centre. Do not rebuild the tiles for this. Bicycles and cars still treat the old outline as solid, so stay close to it.

## Coordinates and ground height

- Scene metres: x east, y north, from SVY21 (EPSG:3414) E 28000, N 38000. `scene(lon, lat)` in Python, `toLatLon` in TypeScript. Measure in metres, never in degrees.
- three.js axes: `(x, up, -y)`. Headings are radians clockwise from north.
- Models are in metres, stand on y = 0 and face -z.
- **Ground height is never stored.** It comes from `Terrain`, and the map stretches it (`uLift`). Use `grounded(material)`, `city.stand()` or `city.ground()`. On a flyover, ask `Decks.at()`.
- The ground is a painted surface with no thickness. Anything flat on it needs a real height of at least 3 cm, or has to join the painted roads (streets thread).
- **Solid things.** Whatever a rider would run into is solid, see `src/travel/solids.ts`. Boxes made with `Builder.box()` or `post()` count by themselves if they start below head height and rise above 35 cm. For any other model, put a list of `{ x, y, heading, w, l, z0, z1 }` (metres, heights from the ground) in `userData.solids` of the object that `block()` returns, or of the part's `root`. Things that move give a function to `solids.moving`, which is asked once a frame and hands over records with an `id`, a `kind` and a `speed` too. Fill in the same records each time. Everybody reads them back from `solids.movers`, where the user's own vehicle has the id `'me'`. Keep them off the middle of roads and paths, or nobody gets past.

## Street level

The bar is the riding view of *Ride Around San Francisco*: what stands near the camera looks like the real thing, not like a model of it. The map view keeps its simple look. Detail costs nothing where nobody sees it, so spend it close by:

| Distance | What to draw |
| --- | --- |
| 0 to 40 m | Everything a rider would notice: trees with bark, branches and leaf clusters; cars with glass, wheels, lamps and gaps between panels; people with faces, clothes and a natural walk; joints, frames, stains |
| 40 to 150 m | The same outline and colours, without the small parts |
| 150 m to your last ring | A few dozen triangles, or a card. The change must not be visible |

- **Materials.** Up to 150 m use `MeshStandardMaterial` or `MeshPhysicalMaterial`. Wrap it in `shiny()` from `src/city/kit.ts`, last, after `grounded()`: it then reflects the sky at the right time of day and is as bright as the plain materials beside it. Without `shiny()` metal and glass come out black. Farther out use `MeshLambertMaterial`.
- **Paint and glass.** Car paint: `clearcoat: 1, clearcoatRoughness: 0.05, roughness: 0.45`. Window glass: `roughness: 0.05`, dark colour, not see-through. Do not use `transmission`: it draws the whole scene twice.
- **Texture everything large.** No plain colour on a surface wider than 30 cm within 40 m. Add colour, a normal map, and roughness where it is uneven. Vary the colour a little from item to item, and break up repeats.
- **Leaves** are cards with `alphaTest` around 0.5 and mipmaps that keep their coverage, never `transparent`. Bend their normals outwards from the crown so that it is lit as one soft shape.
- **Contact.** The sun's shadow map is about 16 cm per texel at street level. Anything under 1 m, and everyone's feet, also needs a soft dark patch on the ground, or it seems to float.
- **Movement.** Leaves sway, people walk without sliding feet, wheels turn as fast as the car goes. Do it in the vertex shader for crowds.

## Budgets

Measured with `node tools/look.mjs`, main pass, at 1280 x 720. Within a trip, detailed tiles load up to about 1.8 km away and buildings are drawn up to 8 km away (from a boat, twice as far).

| | One part | Everything |
| --- | --- | --- |
| Triangles in any street view | see below; otherwise 150,000 | 6.5 million |
| Draw calls in any street view | 30 | 700 |
| Shader programs in a ride, shadow variants included | 4 | 130 |
| Meshes per block | 3 | |
| Files on disk | 5 MB, no file over 1 MB. Trees have 11 MB, planting 7, people 6, in files under 100 KB | 48 MB |
| Textures, inside that | 1.5 MB, loaded at street level only | 10 MB |
| Loaded before the first view | the manifest only, under 60 KB | 5 MB |

A shader program costs time once, not in every frame. On a fast Mac (M4 Max) the 144 programs of a ride through four places take 1.9 seconds to compile in the background on a first visit, 13 ms each, and one after the other they would take 14 seconds. A computer with fewer cores waits several times longer, and until then the part is missing from the picture. So count them after riding to the same four places: `go=bicycle,12419,-345,0`, `2290,-8135`, `1222,-8440` and `2536,-6543`. The map, the garage and other vehicles add their own, and a count from a long visit says little.

- Two materials that differ only by a number share one program: give both the same key and the number with `own()` from `src/engine/materials.ts`.
- See-through material with two sides needs `forceSinglePass: true`, or three.js draws it twice, with two programs.

On the test Mac (M4 Max) a street frame takes about 12 ms, and 60 frames a second needs 16.6. On 2026-12-26 Tampines Avenue 7 was drawn there with extra copies of what stands in it, in a window as large as the screen (1728 x 1080):

| Draw calls | Triangles | One frame |
| --- | --- | --- |
| 503 | 4.2 million | 11.7 ms |
| 813 | 5.9 million | 14.3 ms |
| 824 | 7.3 million | 14.7 ms |
| 1,134 | 9.0 million | 18.8 ms |

The copies cover the originals, so this says nothing about new see-through layers or heavier materials. Laptops and phones are untested; there the app lowers its resolution first and then its distances.

- **New detail** reuses a material that is there and adds at most 15 draw calls and 250,000 triangles to any street view. More than that has to replace something.
- **Effects over the whole picture**, such as rain, haze, reflections and image filters, get 2 ms together. They belong to one part, light and weather.
- **Weather and time of day** change numbers in shaders that are there already. A switch during a ride never compiles anything.
- **Small things far away** are the first place to save: whatever is under 2 m, or in one large mesh for the whole island, is hidden when nobody can see it.
- `node tools/ride.mjs` rides through the city and must pass; CI runs it.

How a street view is shared out, at the most:

| | Triangles | Draw calls | One of them, up close |
| --- | --- | --- | --- |
| Buildings, far and near | 900,000 | 110 | |
| Detail on walls: balconies, shopfronts, air conditioners | 400,000 | 40 | |
| Hawker centres, markets, coffee shops | 100,000 | 5 | 60,000 |
| Road surface, kerbs, markings, street furniture | 600,000 | 125 | |
| Trees and planting | 900,000 | 50 | 8,000 |
| Moving and parked vehicles | 450,000 | 45 | 12,000 |
| People | 300,000 | 15 | 6,000 |
| Your own vehicle and rider | 80,000 | 35 | |
| Railways and stations | 300,000 | 35 | |
| Everything else together | 470,000 | 90 | |
| Not given out yet: ask the architect | 2,000,000 | 150 | |

- At most 20 people, 15 vehicles and 25 trees are at full detail at once. Phones: half.
- Aim for: small street object 50 to 300 triangles near, 12 to 50 far. Station or petrol station 5,000. Hand-made landmark 20,000.
- Nothing smaller than 0.5 m past 300 m. Nothing small past 900 m.
- **Nothing before it is needed.** A part makes its materials, pictures and always-present objects when someone comes near, not when the app starts. Load pictures with `picture()` from `src/engine/picture.ts`.
- **Share materials.** A new kind of material costs more than thousands of triangles: the browser has to compile it, and on the user's Mac that froze the picture for 1 to 4 seconds each time (PR 105). Use vertex colours, one atlas and the materials that are there, instead of a variant for every colour or model.
- Create models and materials once, at the top of the module. Never in `block()`, except geometry marked `userData.own = true`, which the engine then frees.
- Shadows only for things over about 1 m. No extra lights: use emissive colour with `city.night`.
- Phones get 60% of your distances automatically. Use `city.lite` to drop more.

## Space

Nothing passes through anything, and nothing stands where it cannot. One list serves everyone:

- **Placing.** In the pipeline, `Space` in `pipeline/city/space.py` knows the buildings and the asphalt as the app draws them. Use it before `publish()`: `xy[~space.built(xy, .5) & ~space.road(xy) & ~space.cycling(xy)]`. `cycling` is a red cycling path or the middle of a mapped cycleway, park connectors included. A thing that is recorded on a road, because the map is not exact, moves to the nearest free spot within 5 m. If there is none, leave it out. `python pipeline/city/space.py <id>` counts what is wrong, and `test_space.py` fails when a part gets worse. When you fix some, lower your limit there.
- **Solid things** are in `src/travel/solids.ts`: fixed ones from `Builder.box()` or `userData.solids`, moving ones in `solids.movers`. Whoever moves reads this list and stops, waits or steers round. Do not keep a second one.
- **Where to go.** Each kind of traffic has one network, and its movers never leave it:

| Who | Where |
| --- | --- |
| Cars, lorries, motorcycles | `data/nav` edges with the CAR flag, in the direction of FWD and BACK, on the left, in the lanes of `city/traffic` |
| Buses | their recorded route, in the same lanes, and stops from LTA |
| Bicycles, scooters | `data/nav` edges with the BIKE flag |
| People | the footpaths of `city/people`. They cross at crossings only |
| Boats | the water map, `data/waters.bin` |
| Trains, aircraft | their tracks, taxiways and flight paths |

- **Who gives way.** Red lights and zebra crossings first, then whoever is behind. Two movers must never touch: slow down early instead of stopping dead. When a mover is stuck for 10 seconds, it may fade out where the camera does not look. It never jumps.
- **Ground.** Everything rests on the ground or on a deck at its own level. Something wide on a slope sinks its lowest corner in, it does not float.
- **Measuring movers.** `node tools/ride-audit.mjs --list` runs traffic and people in eight neighbourhoods without drawing, counts who leaves the road, enters a building or overlaps, and names the worst spots. It takes half a minute and runs on every pull request. When you fix something, lower its limit there.
- Checks between movers look only at neighbours within about 60 m of each other and only near the camera, and cost less than 1 ms a frame in total.

## Assets

- Prefer models made in code. They are small and match the look.
- Textures: WebP, or drawn on a canvas. At most 2048 px on a side, best as one atlas per part, with `anisotropy` 8 for anything lying flat. Load them when the first near block is built, not at the start. Lettering is drawn, not photographed.
- Photographed textures and scanned materials are welcome when they are CC0 or on the list below. Credit each one in the manifest.
- Outside models: glTF binary, only with a licence on the list below, credited in the manifest. Check the licence of the single file, not of the website. Cut them down to the triangle counts above. No brand badges.
- Data: the container format in `pipeline/container.py`. `publish()` handles it.
- No real brand logos. Use the brand's colours and a plain name, and only where the real place has that brand.

## Where data comes from

- Every item stands at a **recorded position**. Never scatter things at random and present them as real. If a dataset gives only an area, such as a forest, items inside it are filled in and `estimated` says so.
- `measured` and `estimated` are shown to users in plain words. Say what is recorded and what is made up.
- `sources` needs name, publisher, link, licence and date. How you matched, cleaned and estimated goes in your own note, `docs/city/<id>.md`. Leave `docs/DATA.md` alone, or every branch conflicts there.
- Accepted: Singapore Open Data Licence, ODbL, CC BY, CC0, MIT, public domain, CDLA-Permissive-2.0, Apache-2.0. The last two ask that their text goes with the data: it is in `public/licences/`, link it from the source's `credit`. In Overture's places layer check the licence of each record. CC BY-SA 3.0 and 4.0 are accepted for sound recordings only: each clip stays a file of its own, the manifest names the author, page, licence and what was changed, and a `LICENCE.txt` beside the files says the clips are under the same licence. Not accepted: Google Maps or Street View, OneMap content that needs a token, anything marked proprietary, non-commercial or no-derivatives.
- **Notices.** Whoever adds a scan, model, sound, font or data source from outside also adds it to `THIRD_PARTY_NOTICES.md`, in the same pull request.
- Prefer the official register over OpenStreetMap, and OpenStreetMap over a guess. Do not mix duplicates: match the two within a stated distance.

## Location checks

`pipeline/tests/test_city.py` runs on every part, in CI:

- At least three `checks`: real places with a position from a **different** source, each within 300 m or less. Spread them across the island.
- At least 99.5% of items on land, or on water if `stands="water"`.
- Source, licence, file sizes, and tile format.

Then look at it. Compare five places with a map or photo, and say in the pull request which ones.

## Shared files

| Files | Owner |
| --- | --- |
| `src/city/*.ts`, `pipeline/city/space.py`, `pipeline/tests/test_space.py` (except your own limit), `pipeline/city/common.py`, `Engine.ts`, `worker.ts`, this document | Integration |
| `materials.ts` road and ground, `decks`, `palette.ts` except its lights | Streets |
| `air.ts`, `sky.ts`, `hours.ts`, `palette.ts` (lights), the light and shadows in `Engine.ts`, weather | Light and weather |
| `src/travel/` | Bicycle and car |
| `landmarks.ts`, `landmarks.json` | Landmarks |
| `facades.ts`, `solids.ts`, `styles.py`: HDB styles (1 to 5, 18), from the void deck up | HDB |
| The same files: ground floors with shops and markets (`SHOPS`, `MARKET`) in HDB blocks and shophouses, and the part `hawkers` | Hawker centres and shops |
| The same files: every other style, malls included | Condominiums and commercial |
| `src/engine/batch.ts`, `gate.ts`, `patch()` in `materials.ts` | Integration |

Where two kinds of thing meet:

| Thing | Owner |
| --- | --- |
| Shopfronts, shop interiors and shop names, also in malls and HDB blocks | Hawker centres and shops |
| Outside walls of malls, offices and condominiums | Condominiums and commercial |
| Void decks, playgrounds and HDB car parks | HDB |
| Road signs, lamp posts, kerbs, gratings in the road, and how traffic behaves | Streets |
| Models and movement of cars, lorries, motorcycles, bicycles, taxis and boats | Vehicles |
| Buses, bus stops and interchanges | Bus |
| Benches, bins, bollards, post boxes, notice boards, drain covers on footpaths, and the part `furniture` | Street details |
| Petrol stations, EV chargers, footbridges, covered walkways, substations | Infrastructure |
| Sun, sky, clouds, haze, rain, wet ground, reflections: `hours.ts`, `sky.ts`, `reflect.ts` | Light and weather |

- **Batches** (`src/engine/batch.ts`). Meshes that a `block()` returns and that use `built()` or `sheet()` are joined with everything else of that material, over all blocks and parts, and cost one draw call together. You need to do nothing for it. For a material of your own that comes from `patch()`, wrap it in `batched()`. A mesh that you move, hide or change after `block()` has returned must have `userData.batch = false`. What an instanced mesh draws is not joined.
- The stencil buffer is shared bit by bit. Bit 1 belongs to `canals`, bit 2 to `tunnels` and bit 4 to the shadows of `people` (never set back, because they are drawn once a frame). Take the next free bit, mask it, set it back to 0 after your last draw, and add it here.
- Need something from a shared file? Make the smallest change that works, in its own pull request, and merge it the same hour.
- **`public/data/tiles`, `overview.bin` and `index.json` cannot be merged by Git.** Only one thread rebuilds them at a time. Ask the integration thread first. If main has moved, rebuild on top of it.
- **A tile rebuild gets a pause.** All the reruns below take about 25 minutes. When yours are ready to start, ask the integration thread: until your merge, nobody else merges `public/data/nav`, `public/data/streets`, `public/bus/lanes.bin` or `public/city/{traffic,parked,people,names,sites}`. Code may still be merged.
- After a tile rebuild, rerun what reads the buildings: `lines.py`; in `city/`: `rail`, `stations`, `exits`, `petrol`, `utilities`, `tanks`, `sites`, `names`, `airport`, `ports`; then `nav.py`, `footing.py` and `tours.py`; then `city/traffic.py`, `city/parked.py`, `buslanes.py`, `city/trees.py clear` for trees that stand on the new lines, and `city/people.py walk` followed by `city/people.py files`. In this order. If the tests still name a missing building, rerun the part they name.
- After a rebuild of `public/data/streets`, rerun in `city/`: `furniture`, `chargers`, `utilities`, `petrol`, `walkways`, `linkways`, in any order. They keep off the asphalt.
- **Addresses.** The live site serves `public/data` and `public/city` from folders named after their contents. Use `city.url()` or `ctx.url()`, and never write `/data/` or `/city/` into code. `node tools/ride.mjs` fails on a file that is not there.
- Do not reformat or rename in files you do not own.

## Pull requests

**The checks on GitHub are paused since 26 December 2026.** There is no green to wait for: run the tests of step 1 yourself, then merge. See [Paused checks](MAINTAINING.md#paused-checks).

1. Merge `main` in, then run `npm test`, `npm run build` and `python -m pytest pipeline`.
2. Run `node tools/look.mjs --out before` on main and `--out after` on the branch, with your own places added. Look at the pictures, by day and at night.
   Then run `npm run build && node tools/ride.mjs`. It opens the site as a first visitor and as somebody whose page is older than the last update, rides through the city and fails if a shader is waited for in a frame, a script holds up a frame, or a street passes the budgets. CI runs it too. Each new material is a new shader to compile, so share materials between parts and models where you can.
3. In the description: before and after, the cost lines, the sources, and the five places compared.
4. Merge when green. Keep each one small enough to review in ten minutes.
