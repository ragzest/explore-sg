# Architecture

```
data/raw  --build.py-->  public/data  --worker-->  typed arrays  -->  Engine (three.js)  <-->  React UI
(downloads)              (static files)            (geometry)
```

| Concern | Where |
| --- | --- |
| Download | `pipeline/download.py` |
| Cleaning, matching, tiling | `pipeline/build.py`, rules in `heights.py`, settings in `config.py` |
| Terrain | `pipeline/terrain.py`, then `src/engine/terrain.ts` |
| Flyovers and bridges | `pipeline/roads.py`, `pipeline/decks.py`, then `src/engine/decks.ts` |
| Asset format | `pipeline/container.py` and `src/data/container.ts` |
| Geometry | `src/engine/geometry.ts`, run in `worker.ts` |
| Rendering | `src/engine/Engine.ts`, `materials.ts`, `palette.ts`, `landmarks.ts`, `labels.ts` |
| Interface | `src/App.tsx`, `src/ui/` |

## Decisions

**Vite and React, no server.** Everything is static, so there is nothing for Next.js to render.

**Plain three.js instead of React Three Fiber.** The scene is a few hundred streamed buffers with custom shaders, not a component tree. React owns the panels and calls the engine.

**Footprints on the wire, not meshes.** A tile holds quantised outlines and a height per building. The worker extrudes them. The whole country is about 23 MB of files, and a first visit loads about 3.5 MB of it.

**A small binary container instead of 3D Tiles or PMTiles.** Files are gzip, with named typed-array sections. A new dataset is a new section, which older renderers ignore.

**Painter's order for the ground.** Land, parks, water and roads share one surface. They draw in a fixed order without writing depth, so they never flicker. An invisible copy of the bare terrain draws first and does write depth, which is what hides things behind a hill. Ground layers are tested a few metres nearer than they are, so they always win against it.

**One height grid for everything.** `terrain.bin` is a 60 m grid (about 180 KB). The worker cuts ground polygons along the grid, so they bend with it, and stands each building on its own ground level with a foundation down to the lowest corner. Roads, rail, trees and labels read the same grid from a texture or in code. A new layer only has to call `terra()` in a shader or `Terrain.at()`.

**Flyovers are solid.** `decks.bin` holds the centreline of every raised road, with metres above the ground and measured width every 10 m. They draw after the ground and write depth, so what passes beneath is hidden. `new Decks(sections).at(x, north, dirX, dirNorth)` gives a vehicle its height above the terrain: scene height is `(Terrain.at(x, north) + lift) * U.uLift.value`. In Python, `decks.raised()` has the same heights by Overture segment.

**Hills and buildings stretch together.** Miniature view scales heights. Ground height is part of building geometry, so one factor (`uLift`) moves both and nothing floats. Slopes are also lit as if 1.9 times steeper, as on a relief map.

## Level of detail

- Far: one overview file with about 60,000 larger buildings, simplified and split per tile for culling.
- Near (camera under 8.5 km): 1.5 km tiles with every building, minor roads, trees, roofs and painted block numbers. At most 16 at a time, 7 on phones. Unused tiles are freed.
- Roads and MRT lines set their width in the shader, so they stay visible from any height.
- Facades are drawn in the fragment shader and fade to a flat average before they can shimmer.

## Other performance choices

- One material and one draw call per tile of buildings. Mode, time of day and data colours are uniforms, so switching costs nothing.
- Nearly flat 240 m blocks are drawn as one cell. Ground is split into 6 km squares, so what is out of view is skipped.
- Trees are GPU instances placed from two numbers each.
- The shadow map redraws only when the view has moved far enough to matter.
- Render resolution drops on slow devices and recovers.
- Picking reuses the drawn triangles and a small lookup from triangle to building.

## Debugging

Open the app with `?still` to stop the render loop. The engine is then at `window.sg`, and `sg.tick(0.1)` draws one frame. The address bar always holds the current view, so any bug can be shared as a link.
