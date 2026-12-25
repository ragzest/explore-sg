# Building standards

Rules for everyone who adds to the city. The system behind the map is in [ARCHITECTURE.md](ARCHITECTURE.md), the datasets in [DATA.md](DATA.md).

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

## Budgets

Measured with `node tools/look.mjs`, main pass, at 1280 x 720. On 25 December 2026 the base map drew 110 to 380 calls and 1.6 to 3.5 million triangles in street and neighbourhood views.

| | One part | Everything |
| --- | --- | --- |
| Triangles in any street view | 150,000; trees and building detail 500,000 | 6 million |
| Draw calls in any street view | 30 | 700 |
| Meshes per block | 3 | |
| Files on disk | 5 MB, no file over 1 MB. Trees have 11 MB, in files under 100 KB | 40 MB |
| Loaded before the first view | the manifest only, under 60 KB | 5 MB |

- Aim for: small street object 50 to 300 triangles near, 12 to 50 far. Station or petrol station 5,000. Hand-made landmark 20,000.
- Nothing smaller than 0.5 m past 300 m. Nothing small past 900 m.
- Create models and materials once, at the top of the module. Never in `block()`, except geometry marked `userData.own = true`, which the engine then frees.
- Shadows only for things over about 1 m. No extra lights: use emissive colour with `city.night`.
- Phones get 60% of your distances automatically. Use `city.lite` to drop more.

## Assets

- Prefer models made in code. They are small and match the look.
- Textures: WebP or drawn on a canvas, at most 1024 px, 200 KB per part. Lettering is drawn, not photographed.
- Outside models: glTF binary, only with a licence on the list below, credited in the manifest.
- Data: the container format in `pipeline/container.py`. `publish()` handles it.
- No real brand logos. Use the brand's colours and a plain name, and only where the real place has that brand.

## Where data comes from

- Every item stands at a **recorded position**. Never scatter things at random and present them as real. If a dataset gives only an area, such as a forest, items inside it are filled in and `estimated` says so.
- `measured` and `estimated` are shown to users in plain words. Say what is recorded and what is made up.
- `sources` needs name, publisher, link, licence and date. How you matched, cleaned and estimated goes in your own note, `docs/city/<id>.md`. Leave `docs/DATA.md` alone, or every branch conflicts there.
- Accepted: Singapore Open Data Licence, ODbL, CC BY, CC0, MIT, public domain, CDLA-Permissive-2.0, Apache-2.0. The last two ask that their text goes with the data: it is in `public/licences/`, link it from the source's `credit`. In Overture's places layer check the licence of each record. Not accepted: Google Maps or Street View, OneMap content that needs a token, anything marked proprietary, non-commercial or no-derivatives.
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
| `src/city/*.ts`, `pipeline/city/common.py`, `Engine.ts`, `worker.ts`, this document | Integration |
| `materials.ts` road and ground, `decks`, `palette.ts`, `hours.ts` | Streets |
| `src/travel/` | Bicycle and car |
| `landmarks.ts`, `landmarks.json` | Landmarks |
| `facades.ts`, `solids.ts`, `styles.py`: HDB styles (1 to 5, 18) | HDB |
| The same files: every other style | Condominiums and commercial |

- Need something from a shared file? Make the smallest change that works, in its own pull request, and merge it the same hour.
- **`public/data/tiles`, `overview.bin` and `index.json` cannot be merged by Git.** Only one thread rebuilds them at a time. Ask the integration thread first. If main has moved, rebuild on top of it.
- Do not reformat or rename in files you do not own.

## Pull requests

1. Merge `main` in, then run `npm test`, `npm run build` and `python -m pytest pipeline`.
2. Run `node tools/look.mjs --out before` on main and `--out after` on the branch, with your own places added. Look at the pictures, by day and at night.
3. In the description: before and after, the cost lines, the sources, and the five places compared.
4. Merge when green. Keep each one small enough to review in ten minutes.
