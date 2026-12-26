# Viaducts and trains

Rebuild with `python pipeline/city/rail.py`, after `decks.py`.

- **Track:** OpenStreetMap, by way of Overture Maps (ODbL). Every open MRT, LRT and Sentosa Express track, with its bridges and tunnels.
- **Check on what is above ground:** URA's Master Plan 2019 rail lines, amended 2025 (Singapore Open Data Licence). It agrees at 99.2% of 50,000 points. The rest are mostly around Sengkang, where URA's file has no line above ground near the mapped LRT, and at Tanah Merah.
- **Position check:** LTA's station exits at seven stations across the island.

## A trap in the data

Overture joins OpenStreetMap ways and records which part of the joined line is a bridge (`between`). One North South Line piece is 13 km long, and only its first 56 m are a bridge. Read as a whole, it put a viaduct over Fort Canning Road. `tracks()` cuts every line at those marks first, and so does `rail_pieces()` in `build.py`, for the coloured line of the map.

## What is worked out

- **Heights.** No open dataset has them. A plain viaduct carries its rails 9.5 m above the ground (LRT 8.5 m), a platform 11.5 m (9 m), and track over a flyover clears the flyover's own height by 7.2 m. Between those points it climbs at no more than 3.2% (LRT 5.5%). Platforms are level.
- **Piers.** About 32 m apart, moved so that none stands on a road or another track, and beside cycling paths where there is room. Their real positions are not recorded.
- **Trains.** They follow the mapped track on the left, stop at every station, and brake and pull away at normal rates. How often they come is typical, not a timetable. MRT trains have 6 cars of 22.8 m, LRT trains 2 cars. Fronts, doors, windows, wheels and roof units are simplified, as are the liveries, which carry no logos. On a trip, trains further than 2.2 km away are left out.

## How it is drawn

- `track.ts` makes one mesh for each 3 km square: deck, parapets, piers, embankments. `material.ts` paints rails, sleepers and the third rail on it.
- **Noise barriers.** They stand where LTA's releases of [December 2018](https://www.lta.gov.sg/content/ltagov/en/newsroom/2018/12/2/railway-noise-barriers-at-16-more-locations.html) and [October 2019](https://www.lta.gov.sg/content/ltagov/en/newsroom/2019/10/1/contract_for_phase3_railway_noise_barrier.html), and news reports about them, name a station: Jurong East, Yew Tee, Marsiling, Admiralty, Sembawang, Ang Mo Kio, Bishan, Eunos, Clementi, Lakeside and Pioneer, and all the way from Yio Chu Kang to Ang Mo Kio and from Lakeside to Boon Lay. We could read summaries only, not the tables with exact places. So 450 m to either side of a named station, a height of 2.3 m, and both sides of the track are estimates. At Bukit Gombak, Marsiling, Khatib, Queenstown and Clementi they run past the platforms, as the photos named in `stations.md` and those of [2021](https://commons.wikimedia.org/wiki/File:NS8_Marsiling_MRT_station_exterior_20210217_152414.jpg), [2025](https://commons.wikimedia.org/wiki/File:NS3_Bukit_Gombak_MRT_Station_Exterior_202501.jpg) and [2024](https://commons.wikimedia.org/wiki/File:NS14_Khatib_MRT_Station_Exterior_202411_2.jpg) show. At other stations none stand within 140 m of the middle, because a [photo of Eunos in September 2026](https://commons.wikimedia.org/wiki/File:(SGP-Singapore)_Eunos_MRT_Station_Exterior_2026-09-25_-_1.jpg) shows none beside the end of the platform. The same photo is the source of the low railing and the black stains on parapets elsewhere. More barriers exist than are drawn.
- **Tunnel ramps:** the ground has no thickness and cannot be cut open. The shader follows the view through a flat strip down to the walls and floor of the ramp. Trains sink through the strip.
- **Heights stretch with the land** (`tall()`), like flyovers, so what clears a road in one map style clears it in all.

## Gaps

- North East, Circle, Downtown and Thomson-East Coast trains never appear, because those lines run in tunnels.
- The Changi Airport Skytrain has its track but no trains.
- The KTM railway at Woodlands is left out. Lines under construction are only on the map.
