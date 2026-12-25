# Stations on viaducts

Rebuild with `python pipeline/city/stations.py`, after `rail.py`.

- **Which stations:** every place where a train of the part `rail` stops above ground. That makes 86 sets of platforms at 84 stations.
- **Platforms and tracks:** OpenStreetMap, by way of Overture Maps (ODbL). Island or side platforms follow from where the platforms are mapped between the tracks.
- **Building outlines:** OpenStreetMap. This part replaces them, and keeps what reaches beyond the platforms as a low wing.
- **Exits:** [LTA MRT Station Exit](https://data.gov.sg/datasets/d_b39d3a0871985372d7e1637193335da5/view) (Singapore Open Data Licence). Bridges over the road end at these points.
- **Position check:** LTA's exits at seven stations across the island, and URA's register of rail stations for all but VivoCity, which it does not list. The middle of URA's station lies 6 m from the line of our platforms at the median, and 37 m at most (Buona Vista).

## Roofs

A few follow published descriptions:

| Stations | Roof | Source |
| --- | --- | --- |
| Kallang to Pasir Ris | A row of shallow domes | [Art and architecture on the MRT](https://en.wikipedia.org/wiki/Art_and_architecture_on_the_Mass_Rapid_Transit_(Singapore)) |
| Eunos | Tiers that rise to points, after Malay houses | same |
| Chinese Garden, Lakeside | Curved, with raised eaves | same |
| Jurong East | Flat space frame | same |
| Expo | A long ellipse, and a disc 38 m wide over the hall | same, and [State of Buildings](https://stateofbuildings.sg/places/expo-mrt-station) |
| Ang Mo Kio | Flat, with dark panels | [Photo of November 2024](https://commons.wikimedia.org/wiki/File:View_of_Ang_Mo_Kio_MRT_Station_202411_2.jpg) |
| Canberra | Waves | [Indesign Live](https://www.indesignlive.com/singapore/project-news/canberra-mrt-station-goes-nautical) |

All other roofs are estimates: a low pitched roof, or a rounded one for Tuas, Sengkang and Punggol.

## What is worked out

- **Size:** an MRT platform is 138 m long, for six cars. An LRT platform is 36 m, for two. Widths come from the mapped tracks.
- **Heights:** those of the part `rail`. Nobody publishes them.
- **Ticket halls:** on the ground under the platforms, or hung above the road where one runs below. In that case bridges reach the exits across the road, unless a building is in the way.
- **Inside a ticket hall:** gates, ticket machines, escalators, shops, doors and louvres show from up to 450 m. Their layout is the same everywhere and is an estimate: nobody publishes floor plans. Where the ground slopes, steps lead up to the floor. The shops carry no names, because they are not real ones.
- **Signs:** the station's name and codes in a plain typeface. They carry no logos.

## Gaps

- Real colours, floor plans, lifts and people inside are missing.
- Stairs from a bridge run along the road, and may lead the other way in reality.
- At Tanah Merah the platform for the Changi branch is drawn at its own height, about 2 m above the others.
- Imbiah and Resorts World on Sentosa lie too low to count as elevated, and are not drawn.
- Stations below ground show their entrances only: see `exits.md`.
