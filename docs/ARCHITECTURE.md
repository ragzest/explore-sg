# Architecture

How the map gets from open data to the screen, and why it is built this way. Rules for adding to it are in [STANDARDS.md](STANDARDS.md).

**New here? Read in this order:**

1. `src/App.tsx`: the panels, and where the engine starts.
2. `src/engine/Engine.ts`: camera, streaming of tiles, the draw loop.
3. `src/engine/worker.ts` with `src/data/container.ts`: from a file to shapes.
4. `src/city/exits`, `pipeline/city/exits.py` and [city/exits.md](city/exits.md): one part of the city from start to end.
5. `src/travel/Travel.ts`: how a trip takes over the camera.

What happens when somebody opens the site: the page loads the index, the overview of the island and the terrain. The worker turns them into shapes, and the engine draws the first view. Only then do the city parts load, each with its `manifest.json`. From there on everything follows the camera: what comes near is fetched, what is left behind is freed.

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
| Street surfaces | `pipeline/streets.py`, `textures.py`, then `src/engine/streets.ts`, `street-layer.ts`; see [STREETS.md](STREETS.md) |
| Lamps, lights, signs | `pipeline/roadside.py`, then `src/engine/roadside.ts`, `roadside-layer.ts`; see [STREETS.md](STREETS.md) |
| Coloured MRT lines of the map | `pipeline/lines.py`, `rail.bin`. The track is the city part `rail` |
| Stations: names, codes, places, open or not | `pipeline/railstations.py`, written by `lines.py` to `stations.json`. The copy inside `index.json` is older and not read by the app |
| Navigable water and boat routes | `pipeline/waters.py`, then `src/data/waters.ts` |
| Asset format | `pipeline/container.py` and `src/data/container.ts` |
| Geometry | `src/engine/geometry.ts` for the ground, `solids.ts` for buildings, run in `worker.ts` |
| HDB blocks | room layout shared by wall and fittings in `src/engine/facades-hdb.ts`; ledges, air conditioners, laundry, plants and void deck furniture placed in `estate.ts` (worker) and drawn near the camera only by `estate-mesh.ts` |
| Building facades | `src/engine/facades.ts`, private buildings in `facades-city.ts`, upper floors of shophouses in `facades-terrace.ts`, shops in `shop()` (signs, interiors and goods painted by `pipeline/shopart.py`), wall materials and doors in `walls.ts` (textures from `pipeline/walls.py`), balconies and canopies in `fittings.ts` |
| Rendering | `src/engine/Engine.ts`, `materials.ts`, `palette.ts`, `landmarks.ts`, `monuments.ts`, `landmark-kit.ts`, `labels.ts` |
| City parts: street objects, stations, trees and so on | `pipeline/city/`, `src/city/`, see [STANDARDS.md](STANDARDS.md) |
| Travel modes | `src/travel/`, network from `pipeline/nav.py` |
| Search | `src/search/`, addresses from `pipeline/addresses.py` |
| Journeys: planning, directions, the line on the road | `src/nav/`, road map from `pipeline/routing.py`, see [NAVIGATION.md](NAVIGATION.md) |
| Interface | `src/App.tsx`, `src/ui/` |
| Game Mode | `src/game/`, places and routes from `pipeline/game.py` |
| Title screen and logo | `src/landing/`, see [BRAND.md](BRAND.md) |

## Decisions

**Vite and React, no server.** Everything is static, so there is nothing for Next.js to render.

**Plain three.js instead of React Three Fiber.** The scene is a few hundred streamed buffers with custom shaders, not a component tree. React owns the panels and calls the engine.

**Footprints on the wire, not meshes.** A tile holds quantised outlines and a height per building. The worker extrudes them. The whole country is about 23 MB of files. With streets, roadside objects, routes and city parts it comes to about 80 MB, all streamed around the camera, and opening the island map loads about 5 MB of it.

**A small binary container instead of 3D Tiles or PMTiles.** Files are gzip, with named typed-array sections. A new dataset is a new section, which older renderers ignore.

**Painter's order for the ground.** Land, parks, water and roads share one surface. They draw in a fixed order without writing depth, so they never flicker. An invisible copy of the bare terrain draws first and does write depth, which is what hides things behind a hill. Ground layers are tested a few metres nearer than they are, so they always win against it.

**One height grid for everything.** `terrain.bin` is a 60 m grid (about 180 KB). The worker cuts ground polygons along the grid, so they bend with it, and stands each building on its own ground level with a foundation down to the lowest corner. Roads, rail, trees and labels read the same grid from a texture or in code. A new layer only has to call `terra()` in a shader or `Terrain.at()`.

**Flyovers are solid.** `decks.bin` holds the centreline of every raised road, with metres above the ground and measured width every 10 m. Two decks side by side with kerbs less than 4.6 m apart have a median between them, half built by each (`d_midl`, `d_midr`): photos show it on Esplanade Bridge, elsewhere it is an estimate. They draw after the ground and write depth, so what passes beneath is hidden. `new Decks(sections).at(x, north, dirX, dirNorth, level)` gives a vehicle its height above the terrain: scene height is `(Terrain.at(x, north) + lift) * U.uLift.value`. In Python, `decks.raised()` has the same heights by Overture segment.

**Hills and buildings stretch together.** Miniature view scales heights. Ground height is part of building geometry, so one factor (`uLift`) moves both and nothing floats. Slopes are also lit as if 1.9 times steeper, as on a relief map.

## Travel modes

`Travel.ts` runs one mode at a time and owns the camera while it does. A mode is one `TravelMode` object in `src/travel/modes/`: size and handling, camera positions, a model, and a `Course`.

**The course is the collision system.** Every step of movement goes through `Course.move`, which may only return an allowed position. For bicycles and cars that is `NetworkCourse`: the craft stays inside the corridor of the road or path it is on, or of one connected to it, so it cannot reach a road that merely crosses overhead. `pipeline/nav.py` moves public roads onto the drawn asphalt, cuts the network where it would pass through a building and narrows each corridor to what is clear of walls. `pipeline/footing.py` then ends it at the kerb, at the wall of a tunnel, and where the deck or the ground ends (`e_room`, for every point), moves paths off the water onto the bank, closes the ones that have no bank within 5 m, and gives paths on footbridges their height (`e_up`). A path may still cross a drain up to 3 m wide without a deck. A test drives thousands of random metres and checks the result against the building outlines.

**Free and guided.** Free movement is a bicycle model with the user's throttle and steering. When the user is not steering, the craft eases along the road and slows for bends. A car keeps to the lanes of the traffic (`Network.lanesOf`): it settles in the one it is nearest to, so moving over changes lanes. A guided `Route` is a line of points that the craft follows at a speed that suits its bends, limits and stops. To add one for bicycles or cars, add its places to `pipeline/tours.json` and run `pipeline/tours.py`. During a guided trip `Course.track` keeps note of the road, so that steering away from it on a flyover does not drop the craft to the street below.

**Calculated trips never jump.** A `Route` with `trip: true` is followed from where the craft stands: it takes up the line with its own place, direction and speed, and drives the difference away. Steering gives the user the wheel, on the same physics as free movement. After 2.5 s without a key the craft takes the line up again if it is within 8 m and points the same way (`travel.auto = false` turns that off). `travel.trip()` gives the distance along the route, what is left, the nearest point, `arrived`, and `off` when a new route is needed.

**Cars and bicycles come in kinds.** `vehicles.ts` lists them for the interface, `garage.ts` has their models, sizes, paints and the driver's eye, and `handling.ts` their power, grip and lean. `travel.choose(id, colour)` works standing or on the way.

**Four cameras.** From behind, from the seat, from above (it gets steeper rather than closer when a building is in the way, and comes down under a roof), and a free one that stays where the user turns it. Looking around never interrupts a trip.

**The bus follows records, not the user.** `busroute.ts` turns an LTA service into a guided `Route`: the middle of each road from `public/bus`, moved into the lane that the traffic uses (`lanes.bin`). `TravelMode.begin` boards the nearest service at once, and `BusPanel.tsx` is the picker. A route that crosses bridges carries its mapped level at each point, so `Path.surface` can find the right deck. `stops.ts` draws the shelters for every mode. "Drive it yourself" hands the bus to `NetworkCourse`, like a car.

`rider.ts` seats one person on the bicycle and the scooter: `pose.ts` bends the body so that hands and feet stay on grips, pedals, deck and road, and `gear.ts` adds the helmet and backpack. The body comes from `public/city/people/rider.bin`, made by `pipeline/cast.py` from MakeHuman's body, clothes and hair (CC0, MakeHuman project). It is an invented person. Pass the still parts of a vehicle through `fuse()` in `parts.ts`, which joins them into a few draw calls.

**The helicopter has physics of its own.** A mode with `flight` hands its movement and cameras to a `Flight` (`flight/pilot.ts`), and Travel keeps the rest: model, sound, blending, menu. `flight/physics.ts` knows no screen or map: the rotor pulls straight up out of the cabin, so the craft has to tilt to go anywhere, and an autopilot finds the tilt for the speed that the stick asks for, holds the height, and climbs over what is ahead. Guided flights (`flight/sights.ts`) go through the same physics with a computed stick. What is ahead comes from `Context.roof`: `flight/roofs.ts` draws the simplified buildings and landmarks onto a 10 m grid of heights, one tile a frame around the craft. `flight/shell.ts` builds the cabins: a smooth skin from cross sections, with windows, stripes and doors cut into it exactly. What it must not hit comes from `flight/roofs.ts`, a 10 m grid of the highest point of everything built. `Engine.scout()` feeds it a little in each frame: the overview first, then near tiles, flyovers, landmarks and whatever parts of the city build themselves. A part with a tall model for the whole island marks it with `userData.tall`.

**Seen from above** (`travel.aloft`, more than 75 m up, until below 45 m) the engine draws as the map does: buildings to 26 km by their size on the screen, detailed tiles further out and more of them ahead, wider shadows, and no parts that only matter at street level. `node tools/air.mjs` takes pictures and measures there. The cockpit is drawn up to nine times larger around the eye, which looks the same and leaves enough depth precision for the far city.

**To add a mode:** write `src/travel/modes/<id>.ts`, add it to the array in `modes/index.ts`, and add an icon. The switcher, cameras, readout, sound button and route list need no changes.

Open `#go=car,2290,-8135,3.1` (mode, x, y, heading) to start a trip at a place.

**Boats are held by distance, not by outlines.** `Waters` stores metres of clear water on a grid, and never overstates it. `WaterCourse` checks five points along the hull and pushes any that touch back into open water, so a boat slides along a bank. The middle of the boat always keeps half a beam of water around it. The waters a boat starts in decide which of the three boats it is.

**Other vessels are one draw call per kind.** `Fleet` draws ships at anchor and small boats as instances, on the map and on trips, under the Moving traffic layer. Small boats more than 2.5 km from the camera are not drawn. `Sailing` moves the boats without graphics: they give way to the traveller and wait outside narrow stretches (`Lane.tight`), and `WaterCourse` stops the traveller from passing through any boat in the shared list (`src/travel/solids.ts`), where `Fleet` puts them.

**Map files get a new address whenever they change.** Pages ask for `data-<hash>/` instead of `data/`, so a browser never mixes new code with map files it cached earlier. Any such address leads to the newest files (`vercel.json`), and a new version takes along the scripts of the last day (`vite.config.ts`), so a page that is open during an update goes on. It loads the new version once nobody has touched it for a minute. Code must build addresses from the `DATA` base in `App.tsx`, never from a fixed `/data/`.

## Game Mode

Explore, Map and Game are three ways into one city. Game Mode is a guest: `App.tsx` loads `src/game/` only when somebody opens it, and nothing outside that folder imports from it.

**It touches the engine in few places.** `Engine.invite()` adds a group to the scene and calls it once a frame (`Guest`). The game rides with `startTravel()` like everybody else, and reads `travel.pose` and the counter `travel.knocks`. On its way out it puts back the camera, the steering help and the chosen vehicles, and `App.tsx` puts back the style, the time of day, and the ride or the view from before. `node tools/modes.mjs` goes through all three modes and checks that.

**Rules are apart from everything else.** `src/game/core/` has no screen, clock or storage. `apply(save, event, now)` in `progress.ts` is the only code that changes a player's progress, and `advance()` in `session.ts` the only code that moves a mission on. Both are plain functions, so a server could run the same files over the same events and check a result. `Store` in `store.ts` is where progress is kept: this browser for now. A server would be a second `Store`.

**Missions from the air** (`core/air.ts`) have their own list of sights and their own routes, with a height for every gate. A place in the passport is found by helicopter only low and slow, or by landing: flying over it does not count.

**What there is to find** is listed by hand in `pipeline/game.json`. `pipeline/game.py` gives every place a point that a car, bicycle or boat can reach and writes `src/game/data/places.json`, with the routes of the missions. Rerun it after `nav.py`, `footing.py` or `tours.py`. The short notes about places are our own words.

**To add a mission,** add an entry to `MISSIONS` in `missions.ts`. Its goal is one of four kinds: visit places, find new ones, pass the gates of a route, or travel a distance. Challenges are in `daily.ts` and follow from the date alone, so everybody gets the same ones. Badges are in `badges.ts`.

**The garage** is a scene of its own on the city's canvas: while `Guest.stage` is set, the engine draws that instead of the city, through the same gate. It has the same kinds of lamps, and vehicles come from `src/travel/garage.ts` like everywhere else. What has to be done for each vehicle and paint is in `core/garage.ts`. Explore offers all vehicles as before.

**Ghosts.** A ride on a route is kept as the metres along it every two seconds (`core/ghost.ts`), so a ride of ten minutes takes some 300 letters. The best ride of each route goes along the next time, and a link (`#race=...`) carries a ride to a friend. Links are checked before use: anybody can write one.

**The arrow** follows a legal way to the goal (`core/guide.ts`), from the same planner as the journeys of Explore. On a route it follows the route. It plans again when the player is on another road or path than planned (`travel.road`), goes against the traffic, or rides back. A path beside the road counts as another way, because no kerb lets one across. Boats, and whatever flies, get a straight arrow: `CRAFTS` lists who is led along roads.

**Every week has a theme** that pays double and a route of its own, both from the date (`core/daily.ts`).

**Markers add no shader.** Columns, rings and arrows are at most 17 draw calls with the same kind of material as the soft shade under every craft.

## Level of detail

- Far: one overview file with about 60,000 larger buildings, simplified and split per tile for culling.
- Near (camera under 8.5 km): 1.5 km tiles with every building, minor roads, trees, roofs and painted block numbers. At most 16 at a time, 7 on phones. Unused tiles are freed.
- Roads and MRT lines set their width in the shader, so they stay visible from any height.
- Facades are drawn in the fragment shader and fade to a flat average before they can shimmer. Walls stay flat: the shader splits each into bays, then follows the view ray into the window, corridor, balcony or shop in that bay, and works out sun and shade there. So depth costs no triangles.
- Void decks, columns, pitched roofs, parapets and rooftop plant are real geometry, and only in near tiles.

## Other performance choices

- One material and one draw call per tile of buildings. Mode, time of day and data colours are uniforms, so switching costs nothing.
- Nearly flat 240 m blocks are drawn as one cell. Ground is split into 6 km squares, so what is out of view is skipped.
- Trees are GPU instances placed from two numbers each.
- The shadow map redraws only when the view has moved far enough to matter.
- Render resolution drops on slow devices and recovers.
- Picking reuses the drawn triangles and a small lookup from triangle to building.

## Debugging

Open the app with `?still` to stop the render loop. The engine is then at `window.sg`, and `sg.tick(0.1)` draws one frame. The address bar always holds the current view, so any bug can be shared as a link.
