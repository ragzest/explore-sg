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
| Kallang to Pasir Ris, without Eunos | A shallow vault between white ribs that reach round to below the tracks | Photos of [Tampines, 2024](https://commons.wikimedia.org/wiki/File:EW2_Tampines_MRT_Station_Exterior_202411_2.jpg) and [Bedok, 2020](https://commons.wikimedia.org/wiki/File:EW5_Bedok_MRT_Exterior_20201017_161449.jpg), and [Art and architecture on the MRT](https://en.wikipedia.org/wiki/Art_and_architecture_on_the_Mass_Rapid_Transit_(Singapore)) |
| Eunos | One long gable in two tiers, after Malay houses, with timber struts at its open ends | same, and [photo of September 2026](https://commons.wikimedia.org/wiki/File:(SGP-Singapore)_Eunos_MRT_Station_Exterior_2026-09-25_-_1.jpg) by S5A-0043 |
| Bukit Batok, Boon Lay | A gable of orange tiles with two short raised roofs on its ridge | Photos of [Bukit Batok, 2024](https://commons.wikimedia.org/wiki/File:Bukit_Batok_MRT_Station_Exterior_202411.jpg) by Fanz226 and [Boon Lay, 2021](https://commons.wikimedia.org/wiki/File:EW27_Boon_Lay_MRT_station_exterior_20210120_171717.jpg) by ZKang123 |
| Bukit Gombak, Choa Chu Kang (MRT and LRT), Yishun, Khatib | The same tiled gable in red to brown | Photos of [Bukit Gombak, 2025](https://commons.wikimedia.org/wiki/File:NS3_Bukit_Gombak_MRT_Station_Exterior_202501.jpg), [Choa Chu Kang](https://commons.wikimedia.org/wiki/File:NS4_Choa_Chu_Kang_NSL_exterior.jpg), [Yishun](https://commons.wikimedia.org/wiki/File:NS13_Yishun_Exterior_1.jpg), [Khatib, 2024](https://commons.wikimedia.org/wiki/File:NS14_Khatib_MRT_Station_Exterior_202411_2.jpg) |
| Kranji, Marsiling, Admiralty, Sembawang | A lower metal gable that covers the tracks, in dark green, purple-brown, blue-grey and dark red | Photos of [Kranji, 2020](https://commons.wikimedia.org/wiki/File:NS7_Kranji_MRT_Exterior_20201118_140502.jpg), [Marsiling, 2021](https://commons.wikimedia.org/wiki/File:NS8_Marsiling_MRT_station_exterior_20210217_152414.jpg), [Admiralty](https://commons.wikimedia.org/wiki/File:NS10_Admiralty_exterior_1.jpg), [Sembawang, 2024](https://commons.wikimedia.org/wiki/File:NS11_Sembawang_MRT_Station_Exterior_202412.jpg) |
| Woodlands | One grey arch | Photos of [Woodlands, 2020](https://commons.wikimedia.org/wiki/File:NS9_TE2_Woodlands_MRT_Exterior_20201118_115759.jpg) |
| Queenstown, Clementi | A concrete slab with light blue awnings and boxes with louvres. Redhill, Commonwealth and Buona Vista take the same shape in grey, which is a guess | Photos of [Queenstown, 2024](https://commons.wikimedia.org/wiki/File:EW19_Queenstown_MRT_Station_Exterior_202412.jpg) and [Clementi, 2021](https://commons.wikimedia.org/wiki/File:EW23_Clementi_MRT_Exterior_20211207_120431.jpg) |
| Yio Chu Kang | Flat, with a deep pale edge | [Photo](https://commons.wikimedia.org/wiki/File:NS15_Yio_Chu_Kang_exterior_1.jpg) |
| Bangkit | A dark blue arch. The other stations of that line take the arch in grey, which is a guess | [Photo](https://commons.wikimedia.org/wiki/File:BP9_Bangkit_Station_exterior.jpg) |
| Riviera | Curved and blue-green. Other rounded LRT roofs take this colour too, which is a guess | [Photo of 2022](https://commons.wikimedia.org/wiki/File:PE4_Riviera_LRT_exterior_20221015_093406.jpg) by ZKang123 |
| Chinese Garden, Lakeside | Curved, with raised eaves | same |
| Jurong East | Flat space frame, dark red | same, and [photo of 2020](https://commons.wikimedia.org/wiki/File:NS1_EW24_Jurong_East_MRT_exterior_close_up_20200918_141808.jpg) |
| Expo | A long ellipse, and a disc 38 m wide over the hall | same, and [State of Buildings](https://stateofbuildings.sg/places/expo-mrt-station) |
| Ang Mo Kio | Flat, with dark panels | [Photo of November 2024](https://commons.wikimedia.org/wiki/File:View_of_Ang_Mo_Kio_MRT_Station_202411_2.jpg) |
| Canberra | A long grey wave on slanting white legs, over glass walls | [Photo of 2025](https://commons.wikimedia.org/wiki/File:NS12_Canberra_MRT_Station_Exterior_202501.jpg) and [Indesign Live](https://www.indesignlive.com/singapore/project-news/canberra-mrt-station-goes-nautical) |

The photos were looked at and are not part of the app. Sizes read from them are by eye. All other roofs are estimates: a low pitched roof at Yew Tee and Dover, or a rounded one for Pioneer to Tuas, Sengkang and Punggol.

Colours of single stations are in `src/city/stations/looks.ts`.

## What is worked out

- **Size:** an MRT platform is 138 m long, for six cars. An LRT platform is 36 m, for two. Widths come from the mapped tracks.
- **Heights:** those of the part `rail`. Nobody publishes them.
- **Ticket halls:** on the ground under the platforms, or hung above the road where one runs below. In that case bridges reach the exits across the road, unless a building is in the way.
- **Inside a ticket hall:** gates, ticket machines, escalators, shops, doors and louvres show from up to 450 m. Their layout is the same everywhere and is an estimate: nobody publishes floor plans. Where the ground slopes, steps lead up to the floor. The shops carry no names, because they are not real ones.
- **Signs:** the station's name and codes in a plain typeface. The dark blue-green follows a [photo of Hougang, 2024](https://commons.wikimedia.org/wiki/File:Hougang_Station_Exit_A_03-12-2024(1).jpg) by LN9267. They carry no logos.

## Gaps

- Real colours, floor plans, lifts and people inside are missing.
- Stairs from a bridge run along the road, and may lead the other way in reality.
- At Tanah Merah the platform for the Changi branch is drawn at its own height, about 2 m above the others.
- Imbiah and Resorts World on Sentosa lie too low to count as elevated, and are not drawn.
- Stations below ground show their entrances only: see `exits.md`.
