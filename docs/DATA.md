# Data

What you must do when you reuse any of this is in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

## Sources

| Source | Used for | Licence | Access |
| --- | --- | --- | --- |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) through [Overture Maps](https://docs.overturemaps.org/) `2026-12-16.0` | Buildings, 3D building parts, roads, rail, stations, land, water, land use, planning areas | ODbL 1.0 | Public S3, no key |
| Microsoft ML Buildings, Google Open Buildings, Esri Community Maps, all inside Overture | Outlines where OSM has none | ODbL or CC BY 4.0, see [Overture attribution](https://docs.overturemaps.org/attribution/) | Same |
| [HDB Existing Building](https://data.gov.sg/datasets/d_16b157c52ed637edd6ba1232e026258d/view), November 2026 | Official block outlines, block numbers, postal codes | [Singapore Open Data Licence](https://data.gov.sg/open-data-licence) | Public API, no key |
| [HDB Property Information](https://data.gov.sg/datasets/d_17f5382f26140b1fdae0ba2ef6239d2f/view), October 2026 | Street, storeys, completion year, homes, type | Same | Same |
| [SLA National Map Line](https://data.gov.sg/datasets/d_10480c0b59e65663dfae1028ff4aa8bb/view), December 2026 | 20 m contour lines, which shape the hills | Same | Same |
| [LTA Kerb Line](https://data.gov.sg/datasets/d_45d62178079823aea49a2a7d3d7803c7/view), [LTA Vehicular Bridge/Underpass/Flyover](https://data.gov.sg/datasets/d_97268dd70d5634bbed12c7845852ec4b/view) | Surveyed deck widths, bridge names | Same | Same |
| [SLA National Map Polygon](https://data.gov.sg/datasets/d_29f066d67df3eae91df8a42f443863c8/view), December 2026 | Official coastlines, the Causeway | Same | Same |
| [NParks Coastal and Marine Habitat Map 2018](https://data.gov.sg/datasets/d_18bcfe0a1b8c77f9b4493cef72ffd717/view) | Reefs, seagrass, mudflats and shores that boats keep off | Same | Same |
| [URA SDCP Activity Waterbody](https://data.gov.sg/datasets/d_d9d92f27221a3572202e0c167488e1f8/view) | Extent of the Marina Reservoir waterways that boats use | Same | Same |
| [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) | Ground between contours, low ground, reservoir levels | [Free with notice](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf), shown in the app under About the data | Public S3, no key |
| [LTA DataMall](https://datamall.lta.gov.sg/) bus stops, bus routes and service map, 1 December 2026, through the [sgbusdata](https://github.com/cheeaun/sgbusdata) mirror | Bus services, stops, stop order, distances | Singapore Open Data Licence, © Land Transport Authority | GitHub, no key |
| [URA Master Plan 2025](https://data.gov.sg/datasets/d_a8c3546b26712e35021f3a681d0353ae/view): land use, conserved buildings, landed housing areas, monuments | What an untagged building is, and which are shophouses | Singapore Open Data Licence | Same |
| [HDB resale flat prices](https://data.gov.sg/datasets/d_8b84c4ee58e3cfc0ece0d773c8ca6abc/view), 1990 to date | Flat model of each block (New Generation, Model A, Maisonette and so on) | Same | Same |
| [Google Open Buildings 2.5D Temporal](https://sites.research.google/gr/open-buildings/temporal/), June 2023 | Heights of buildings with no record | CC BY 4.0 | Public bucket, no key |
| LTA road surveys: kerbs, lane and arrow markings, lamp posts, traffic lights, signs, guard rails | Street surfaces and everything beside the road, listed in [STREETS.md](STREETS.md) | Singapore Open Data Licence | Public API, no key |
| City parts (station exits and so on) | One note each in [docs/city](city), sources in `public/city/<id>/manifest.json` | See each | See each |
| [NUS Urban Analytics Lab HDB 3D model](https://github.com/ualsg/hdb3d-data) (Biljecki, 2020) | Linking HDB street codes to street names | MIT, with credit to NUS UAL, HDB, OSM and OneMap | GitHub |

Deliberately not used: Overture's Singapore **address** layer, which is marked proprietary. OneMap geocoding needs an account token and is not needed for this approach.

## How HDB records meet footprints

The official outlines carry a block number and a street **code**. The property table has a street **name**. Nothing published links the two, so `street_codes` does:

1. Blocks that also appear in the 2019 NUS model vote on the name for each code.
2. Newer streets match by comparing the set of block numbers on each side. A name is used only if it clearly beats every other candidate.

This names 653 of 660 codes and attaches a record to 13,386 of 13,509 outlines. As an independent check, 99.6% of blocks on roads that OSM maps lie within 300 m of the OSM road with that name.

An official outline replaces any mapped building that it covers by more than half.

## Heights

Best source first. The app shows which one applies to each building.

1. HDB storeys: 3.6 m ground floor, 2.8 m per floor above, 2 m of roof.
2. OSM height.
3. OSM storeys at 3.3 m each.
4. Estimate: median satellite height inside the outline, where the satellite sees a building there.
5. Estimate: median storeys of up to 8 buildings of the same type within 250 m.
6. Estimate: a default for the building type.

Where 5 or 6 applies, a building under 60 m² that stands alone gets one storey, 2.7 to 3.3 m (an estimate, `hut_height`): mostly guard posts, stores and pump houses. Half of the buildings of 15 to 30 m² with recorded storeys have one. `pipeline/huts.py` does the same for tiles that are already built.

Between HDB blocks the map holds about 10,200 outlines without a name, an address or a kind. The land is zoned residential, so they passed for landed houses. `pipeline/precinct.py` takes a nameless "house" within 40 m of an HDB block for a service building of the estate, unless it stands in a group of more than four, as landed houses do. **Estimates:** that rule, one storey where no height is recorded, and which of them are pavilions on posts (about 2,400 compact ones of 15 to 160 m²) and which are closed huts. The outlines are real. The same step reads HDB's register for buildings without homes: about 330 of them have no shops or market on record, and about 120 more have no record at all. Neither are drawn as shops, unless their name says so, because the register misses shopping centres that HDB sold, such as The Clementi Mall. 48 of these are over 2,000 m², have at most two storeys, are later than 2000 and carry at least two blocks. They become car parks with a garden on the roof. **Estimates:** that rule, the height of 3.4 m a storey, the paths, beds and play floors of the garden, and the cars. HDB's list of car parks has a covered, basement or multi-storey car park at about half of those over 4,000 m². About 50 low buildings are mapped with a pyramid roof and nothing under it: posts under those that stand in estates and schools, and walls under the others, are estimates.

The satellite heights were checked against HDB storey counts. Up to 40 m the typical block reads about 2 m high, and a single block can easily be 10 m out. Between 40 and 60 m HDB blocks read more than 10 m high. The data tops out near 95 m, so towers still depend on records.

All of these numbers are in `pipeline/config.py` and `pipeline/heights.py`.

## Terrain

`pipeline/terrain.py` finds the smoothest surface that passes through the official contours. Copernicus fills in the rest, but it measures treetops and roofs, so it counts for little under forest or buildings, and forest is lowered by 7 m. Ground between two contours is then held between their heights, and lakes are laid flat: every pond, quarry lake and reservoir over 2,000 m² gets one level, which is an estimate from the low part of its surface. The banks beside it follow on the 60 m grid, so quarry cliffs come out as steep slopes. About one lake in five still tilts by up to 7 m at an edge, where it shares a grid cell with the sea or with another lake across a dam. The Singapore River, Kallang, Geylang and Rochor waterways are one sheet of water behind the Marina Barrage, so the ground under and beside them is set to 0.5 m.

Bukit Timah Hill comes out at 161 m. The surveyed height is 163.6 m. Expect errors of a few metres elsewhere, and more where low ground is densely built. Cuttings, embankments and anything narrower than 60 m are smoothed away. Rail lies on the ground or at a fixed height above it.

## Flyovers and bridges

Where a road is raised comes from OpenStreetMap, and its width from LTA's kerb lines. **Deck heights are estimates**, because nobody publishes them. `pipeline/decks.py` gives a road 6.2 m over any road it crosses (3.6 m over a path), keeps long viaducts at 6.2 m per mapped level, leaves 6.2 m over rivers and 10 m over sea that boats use, and brings approaches down at 5.5% on the bridge and 8% on the ground. Only the Benjamin Sheares Bridge has its height set by hand. Pier positions are made up, but kept off the roads below.

## Bus routes

`pipeline/bus.py` writes `public/bus`. LTA publishes each service as a list of stops in order, with the distance driven so far. The road between stops is worked out by routing on the OSM roads:

- One-way streets and turn bans are respected. Where that leaves no way through, as in some terminals, the ban is ignored for that leg only.
- A stop is matched to the side of the road where a bus would board it, and all stops of a trip are matched together.
- LTA's own drawing of the route steers the choice of road. It is not shipped. 98.2% of the distance driven lies within 30 m of it.
- Of 802 directions, 23 have no usable drawing and rely on the shortest way that fits LTA's distances. They are listed in `public/bus/report.json`.
- The median route length differs from LTA's by 1.7%. LTA rounds to 100 m.
- Two trips are cut short where the road is missing from the map: 186 and 254.

`pipeline/buslanes.py` then writes `public/bus/lanes.bin`: how far left of the middle a bus drives, every 8 m, taken from the lanes of [the moving traffic](city/traffic.md). It is the leftmost lane, or the rightmost one in the last 72 m before a right turn. That is known for 95% of the distance; elsewhere it is a guess from the road's width. Where that line comes within 1.6 m of a building or leaves the asphalt, the lane moves over by up to 6 m, but not into the oncoming lanes. At a stop the bus stands 35 cm from the kerb, in the bay if there is one: it crosses up to 9 m for that, in the 40 m before the stop or more. This works at 96% of stops; at the others the asphalt shows no edge, or a wall is too near. A point's level and width in `bus.bin` are those of the road that leads to it, and both ends of every bridge are kept. **Run it again after `city/traffic.py`.**

`pipeline/busdecks.py` writes `public/bus/decks.json`: the services that run single deckers only. LTA publishes the kind of bus only in its live feed, which needs a key. The Ministry of Transport [counted 176 such services](https://www.mot.gov.sg/news-resources/newsroom/data-on-deployment-of-single-deck-buses-during-peak-periods-and-declined-enhancement-requests--and-assessing-loading-against-actual-bus-capacity-deployed/) in August 2026, without naming them. 27 are named by [Land Transport Guru](https://landtransportguru.net/fleet-restrictions/), a hobby site we could only read in search excerpts. **Estimate:** the other 149 are the shortest services. Short trips of a single deck service (27A) and City Direct services also get a single decker.

`pipeline/shelters.py` writes `public/bus/shelters.json`: the size of the shelter at each stop and where it stands. The stop is LTA's. OpenStreetMap says that 27 stops have no shelter. **Estimates:** every other stop has one, 11.4 m long where six or more services call and 7.8 m elsewhere, shorter or narrower where the pavement is tight. It moves up to 9 m along the kerb and 6 m back (8 m where nothing fits closer), so that it stands on no road, building, fence, covered walkway or footbridge, and no path runs through its seats. It also stays off the red cycling paths, which it leaves on its road side or behind it; at 1 stop there is no room and it still stands on one. A stop without room gets a pole, and 33 get nothing, most of them inside a building or an interchange. The shelter in `src/travel/shelter.ts` keeps [the 1.8 m that LTA asks for between bollards and seats](https://corenet.gov.sg/media/2391980/revision_to_standard_details_of_road_elements.pdf). The stop signs (bus plate, number, name, green tiles with the services, times), the straight roof on tapered beams, the frosted glass, the dark paving with a yellow edge and the bollards follow photos of real stops: some taken at Buangkok Drive for this project, others on Wikimedia Commons, such as [after Bukit Panjang Station](https://commons.wikimedia.org/wiki/File:After_Bukit_Panjang_Station_bus_stop_09-08-2025.jpg). The green board on the roof has LTA's name of the road and the number of the stop on it (`BUS_ROOF_NUM` in LTA Bus Stop; 67799 was read from a photo). Where the record has no proper number, the board shows the road alone. `python pipeline/shelters.py numbers` writes only these numbers. That every stop but the older ones has such a board is an estimate. The stops with six or more services have a slab sign, like the one [after Bayfront Station](https://commons.wikimedia.org/wiki/File:After_Bayfront_Station_Exit_E_bus_stop_11-08-2025.jpg). Older HDB estates often have an arched turquoise roof; which stops do is not published, so a third of the stops named after a block get one as a guess. Interchanges and terminals in the open have a boarding platform with a higher roof, steel rails and their name on a board; its shape is an estimate. Where services pass a stop on different roads or in different directions, it stands on the side that most of them use, out of the places nearest to LTA's point. LTA's emblem is left out. Its other sizes, the map and the times are made up, and flowers fill the place of advertisements. Where a covered walkway passes over the sign, the sign stands at the other end (31 stops) or is a low one (19).

Bus speeds are typical values for the width of the road, and the app says so. Buses go down into tunnels and through indoor interchanges, see [docs/city/tunnels.md](city/tunnels.md).

The mirror also holds lines patched from OneMap and Citymapper. Those are not used.

## Building types and styles

A building's type comes from its OSM tag first. Without one, the zone it stands on in the Master Plan decides, which settled 33,419 buildings that were unknown before. A zone is what the land is planned for, so a few will be wrong.

`pipeline/styles.py` then picks one of 21 facade styles from the records: HDB generation from flat model and completion year, shophouse from URA's conserved buildings, and so on. A style changes how a building is drawn, never its outline or height. OSM wall and roof colours are used where mapped (about 2,700 walls and 17,400 roofs); other colours are invented. The ridge of a shophouse or terrace house runs along its row, which `rowsOf()` in `src/engine/solids.ts` reads from the houses that touch it.

Condominiums, offices, hotels, malls and factories each have five wall designs, in `src/engine/facades-city.ts`. **Which one a building gets is made up**: no open dataset records it. Neighbouring towers of similar height are treated as one estate and share a design (`kin()` in `src/engine/solids.ts`). Wall materials, rain stains on walls and roofs, joints between panels, window grilles, doors, shutters, wall lamps and what stands in a lobby are made up too. The render and brick are scans of real walls, though not of walls in Singapore: [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall) and [factory_brick](https://polyhaven.com/a/factory_brick) from Poly Haven, CC0 1.0.

Shops at street level have 48 everyday trades, 32 for streets and estates and 16 for malls. `pipeline/shopart.py` paints a sign, the back of the shop and the goods near the window for each. About 20,000 shop fronts carry the real name of a shop in that building, see [shop names](city/shopnames.md). For the others, **which trade is where is made up**, and their signs name a trade and no shop. Which shops are shut and what stands in them is always made up. Where HDB records shops on the ground floor of a block, that is real.

Shophouses have three kinds of front above the shop, in `src/engine/facades-terrace.ts`: plain with timber shutters and vents, ornate with arches, pilasters and tiles, and Art Deco with steel windows and long ledges. Conserved shophouses come from URA, but **which one has which front is made up**.

Low buildings without a type on record, such as kiosks, shelters and pump houses in parks, are drawn as one storey with a rendered, timber or glass front. Which front is made up.

Public roads that run through a building are left open: the building starts 5.5 m above them.

HDB Property Information also gives each block its homes by type (one-room to executive). The commonest type (`b_flat`) and homes per floor (`b_floor`) travel with the block and steer its facade.

Estimated on every HDB block, because nobody publishes it: the order of rooms along a wall, which side the corridor is on, the paint scheme, window grilles, which windows stand open, air conditioners, laundry, washing machines, plants, pipes, and what is in void decks: tables, benches, chairs, potted plants, drinks machines, notices, and the colours of columns and floors. The wall lines, storeys, flat types, block numbers and street names are real. The paint of Tampines Street 71 and 72, strong red with cream ends and teal window hoods, follows a [photograph of Block 717](https://commons.wikimedia.org/wiki/File:(SGP-Singapore)_Block_717_Tampines_2024-05-17.jpg) (S5A-0043, 2024, CC BY 4.0); its neighbours are assumed to match. Blocks 412 to 416 of Fernvale Link and the blocks around them follow photographs taken there by the project's owner on 26 December 2026, which are not part of this repository: colours, window frames, panels and the place of the block number are read off by eye, which windows are framed follows a repeating pattern (`src/engine/seen.ts`). Precinct pavilions stand where HDB's register has them. Those finished before 2005 get hipped tiled roofs on posts with brick feet, after a [photograph in Ang Mo Kio](https://commons.wikimedia.org/wiki/File:Ang_Mo_Kio_Street_31_-_2022-11-07.jpg) (Wzhkevin, 2022, CC BY-SA 4.0); that all of them look alike is an estimate, and so is their height.

Multi-storey car parks have an open deck for each storey on record. Columns, stair towers, ramps, the cars on the decks, and whether a parapet has a painted stripe, a steel rail or plants are estimates. A ramp runs straight up the middle where cars can turn at both ends: 970 of 1,352 car parks have the room, and the others show none.

The lift and stair cores of void decks are estimates too: where they stand, two lifts on one side, letterboxes, a riser and a hose reel on the other, stairs at the ends. Where people walk into a void deck, with its steps, ramp and path, is also an estimate: see [doorsteps](city/doorsteps.md). So is the strip of concrete with a drain along the foot of the block.

Rain streaks, stains and faded paint on HDB walls are made up. How dirty a block is does not follow its age, because blocks are repainted every few years.

Roofs of HDB blocks follow the completion year: water tanks on the lift rooms at first, clay tile hats from 1988 to 2005, an open concrete frame on tall blocks after 2009. Which block has what is an estimate. So are the rows of solar panels on about six blocks in ten, and the water pipes.

The walls of landed houses are made up too: ledges and frames round the windows, a stone or darker ground floor, timber battens, brick bands and the outdoor units of air conditioners (`houseWall()` in `src/engine/walls.ts`). Storeys are spread evenly up to the eaves, 2.7 to 4 m each.

What stands on the roofs of offices, malls, factories, sheds and condominiums is made up from what is usual there: lift rooms, cooling machines, screens around them, cranes for window cleaners, air ducts, glass roofs, tanks and solar panels (`furnish()` in `src/engine/solids.ts`). No open dataset records it.

OSM marks basements with a level below zero, but also gives one to stations, shops and blocks that stand in the open. The pipeline drops such an outline only under another building, or where the satellite sees no building and OSM does not count two storeys: 65 outlines.

## Navigable water

`pipeline/waters.py` decides where a boat may go. It does not use every water polygon. A spot counts only if all of these hold:

- **Mapped as water**, and inside Singapore's limits (OpenStreetMap limits, SLA boundary with Malaysia).
- **Clear of anything solid:** land from both OpenStreetMap and SLA, piers, breakwaters, dams, weirs, and the feet of road bridges and MRT viaducts. The Marina Barrage and the Causeway are real barriers here.
- **Deep enough:** not a reef or rock in OpenStreetMap, and not a reef, seagrass, mudflat or shore in the NParks survey. The one exception is a 30 m strip along each mapped ferry line, because ferries prove those channels.
- **Allowed:** outside the waters MINDEF tells the public to avoid. The islands and bases are named in its notices, but the circles around them (`BOAT_PROHIBITED`) are estimates.
- **Connected** to a known boating spot. Inland that means Marina Bay with its rivers, and MacRitchie, Bedok, Lower Seletar, Pandan and Jurong Lake. Other reservoirs and all drains and ponds are left out.

Four guided routes follow ferry lines mapped in OpenStreetMap. The two Marina Bay routes are planned through the widest water between real boarding points, so they are close to what the river boats do but are not an operator's published track.

There is no open depth chart, fairway or anchorage data in these sources, so depth is inferred from habitats only. This is for exploring, **not for navigation**.

**The colour of the water** comes from `public/data/shore.webp`, made by `pipeline/shoremap.py` on a 40 m grid. It holds the distance to land, the reefs, flats and beaches of the NParks coastal habitat map, and how muddy the water is. Mud is an estimate: more behind the Causeway and beside mangroves and mudflats. Wide inland water is drawn as a clear reservoir, narrow water as a silty river or canal. Wave size, and the lamps that shine on the water at night, are made up, though the lamps only appear where there are buildings.

**Ships and other boats are invented.** Ships lie in nine real anchorages of the port. Their positions were read from extracts of the Port Regulations and MPA's port information, and `BOAT_ANCHORAGES` replaces each outline with a circle, so the edges are estimates. Which ships are there, and how many, is made up. Their hulls are cut out of the water map, so no boat or route passes through one. Other boats keep to starboard of the guided routes, and wait outside stretches too narrow for two boats while another comes through. No bridge stands in the middle of the river: `decks.py` leaves the piers of road bridges out of the fairway, so those spans are estimates.

The browser gets a grid of distances to the nearest obstacle, always rounded down. `src/data/waters.ts` reads it so that a boat can never be shown closer to land than it is.

## Roads and paths to travel on

`pipeline/nav.py` turns the OSM roads and paths in Overture into a network: 8,700 km open to cars and 14,600 km open to bicycles. It keeps one-way streets, access rules and names.

- About a quarter of the pieces have a mapped speed limit. The app calls the rest a typical limit, which is a guess from the road class.
- Cars can drive the long road tunnels that `pipeline/city/tunnels.py` draws. Tunnels that are not drawn are left out, except short underpasses, which stay so that roads connect and are drawn on the surface. Bicycles are kept off expressways.
- The network is cut within 0.65 m of a building outline (1.2 m on service roads for cars), so a road that really passes under a building ends there for now. Small low outlines, under 150 m² and 8 m tall, do not close a public road: they stand where a footbridge or covered walkway crosses.

`pipeline/tours.py` plans the guided routes over that network. `pipeline/tours.json` lists the places each one goes through, which are our choice. The way between them follows mapped roads, one-way streets included, and mapped paths. Journeys to any place, and the addresses in the search, are in [NAVIGATION.md](NAVIGATION.md).

## Coordinates

Downloads are WGS84 degrees. Everything is projected to SVY21 (EPSG:3414, metres) before any distance or area is measured. The scene origin is E 28000, N 38000.

## Refresh

The steps read each other's results, so keep the order. Some also read the result of a later step; they then use the version that is in the repository. Redrawing the logo or the people also needs `pipeline/requirements-art.txt`.

```sh
python3 -m venv .venv && . .venv/bin/activate
pip install -r pipeline/requirements.txt
python pipeline/download.py --force   # about 800 MB into data/raw
python pipeline/build.py              # about 90 s, rewrites public/data
python pipeline/shoremap.py           # about 10 s, must follow build.py
python pipeline/waters.py             # about 60 s, must follow build.py
python pipeline/terrain.py            # about 25 s, must follow waters.py
python pipeline/decks.py              # about 25 s, must follow terrain.py
python pipeline/waters.py             # again, so that boats keep clear of the bridge piers decks.py has just placed
python pipeline/lines.py              # about 5 s, the coloured MRT lines and the list of stations, must follow build.py
python pipeline/streets.py            # about 25 min on 4 cores, must follow decks.py
python pipeline/roadside.py           # about 40 s, must follow streets.py
python pipeline/bus.py                # about 75 s, independent of the other two
python pipeline/buslanes.py           # 2 to 3 minutes, after bus.py, nav.py, city/traffic.py and city/tunnels.py
python pipeline/shelters.py           # 1 minute, after buslanes.py, city/linkways.py, city/walkways.py, city/trees.py, city/people.py and city/fences.py
python pipeline/nav.py                # about 65 s, must follow build.py: roads and paths for bicycles and cars
python pipeline/footing.py            # about 5 min, must follow nav.py, decks.py, streets.py, city/walkways.py and city/tunnels.py: keeps riders between the kerbs, off the water and out of footbridge stairs
python pipeline/tours.py              # about 10 s, must follow footing.py: guided routes
python pipeline/joins.py              # 30 s, must follow footing.py: short links where a path stops just before the next one
python pipeline/routing.py            # about 50 s, must follow nav.py: the road map for journeys
python pipeline/addresses.py          # about 5 s, must follow build.py and nav.py: street addresses and places for the search
for f in pipeline/city/*.py; do python $f; done   # city parts, last: some read the steps above
python pipeline/city/linkways.py      # again, because it leaves out the roofs over the ramps that walkways.py lays
python -m pytest pipeline
```

Near its end `build.py` runs `malls.py`. OpenStreetMap files many malls, ION Orchard among them, as plain commercial buildings. A building becomes a mall if the places layer of Overture Maps (CDLA Permissive 2.0) has a shopping mall of the same name in it: 74 buildings. Which shops face the street is made up.

`build.py` also runs `buried.py`. OpenStreetMap maps canals and drains where they run through a pipe under a road or a lawn, and 123 km of them were drawn as open water. A stretch counts as underground if its `tunnel` or `covered` tag says so. A level below 0 alone does not, because open canals have it too where roads cross them. The script also takes apart ground outlines that cross themselves after rounding, which made sand and forest spill over the sea.

`pipeline/kerbs.py` then keeps the streets free; run it after `streets.py` and `nav.py`. OpenStreetMap holds bus shelters, guard posts and kiosks as nameless outlines, which got the height of an unknown building. An outline where the app draws a bus stop goes, other small ones at the kerb become open roofs 3.2 m high (an estimate), and anything still on a lane is cut back to the kerb. Lanes include the surveyed asphalt under the lines that buses and cars drive. A building named as temporary that stands on a lane goes: its road has been built since. Pieces that hung over the road with nothing under them come down first. Link bridges stay. Where the map has only the upper floors of a building, the walls now go down to what is below; how it really looks there is not known. An outline that stands across one of HDB's own blocks gives way to it (`overlaps.py`), because it is mostly the block that stood there before.

`pipeline/setback.py` runs right after it. Many houses come from outlines traced on satellite pictures, which lie a few metres off and touched the asphalt. It moves such a building away from the road by at most 4 m, if nothing stands there. Parts that still reach over the asphalt are cut back, and small nameless ones that lie mostly on it go. Moved: 4,740 buildings, by 2.2 m on average. Where they stand now is an estimate.

`build.py` ends with `overlaps.py`, which trims building parts that have a wall or a roof in the same plane, because those flicker. OpenStreetMap often draws a podium and its tower as two overlapping outlines, or one building twice. The part that reaches higher stays whole and the other gives way, so what the two cover together stays the same. Slivers under 0.2 m (1.6 m on the outlines of the whole island) are lost. A building that lies wholly inside another shrinks out of sight and can still be searched for.

`node tools/flicker.mjs --out DIR view...` moves the camera by a few millimetres and paints every pixel that changes.

To move to a newer Overture release, change `OVERTURE_RELEASE` in `pipeline/config.py`. When HDB data changes, update `HDB_DATE` there too.

`public/data/report.json` records every count from the last build: matches, rejects, height sources, failed rail links.

## Known gaps

- 123 HDB outlines, mostly small service buildings, have no property record.
- Most low-rise and industrial heights are estimates.
- Johor and Batam are drawn flat.
- Six rail links do not route, because part of the track is still mapped as under construction.
- OSM does not say when a station is built but closed to passengers. `NOT_OPEN` in `pipeline/build.py` lists those by hand.
