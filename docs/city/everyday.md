# Everyday things beside paths and on squares

`pipeline/city/everyday.py`, drawn by `src/city/everyday` with the picture sheet and material of the [street furniture](furniture.md).

[Street furniture](furniture.md) holds what is on record. That leaves ordinary estates and most squares nearly bare, because hardly anybody maps benches or bins. This part fills the gap.

**Where everything stands is an estimate.** Nobody publishes it. What is recorded is where the blocks, footpaths, cycling paths, roads and car park entrances are, and things are put only where all else that is drawn leaves room.

| What you see | How it is placed |
| --- | --- |
| Block boards, 1,620 | At the recorded entrance of an HDB car park, facing the road. **Street and block numbers are real**: those of HDB's register within 170 m, on the same side of the road, of the street of the nearest block. Three rows at most |
| Benches 19,767, tables with a bench 7,295, round stone tables with four stools 7,692 | Beside footpaths within 38 m of a block and cycling paths within 61 m, facing the path, on level ground. None closer than 34, 75 and 60 m to the next |
| Litter bins, 32,438 with those of the squares and shops below | At a bench first, then along the paths, 32 m apart |
| Planters, 67,369 with those of the squares and shops below | In rows along some paved stretches near blocks and shops |
| Barriers 5,886, yellow bollards 5,325 | On either side of a footpath where it meets a lane, never on it |
| Hydrants 6,755, grey power and telephone cabinets 5,423 | Near lamp posts at the kerb of roads where people walk, about 100 m apart. SCDF counts about 23,000 hydrants in Singapore |
| Drains with gratings, 289 km, with a covered pit at each end, and flat covers, 19,419 | Along one side of about half of the paths, in runs of at least 8 m. The concrete touches the paving. Most of the length runs along the edge of the 3 m of paving in front of shops |
| Granite seats 23,641, recycling stations of three colours 2,268, more planters and bins | Beside paths within 20 m of malls and offices or 45 m of an MRT exit. Also in rows on squares and wide pavements there: mapped squares, and blank land that is drawn as paving ([ground cover](cover.md)), 4.5 and 11 m from the walls and 4 m clear of mall entrances |
| Bicycle racks for 5 to 9 bicycles, 2,356, and more benches, planters, bins and covers | In a row 7 m off the shops under HDB blocks, on paved ground. Racks at least 75 m from the next, those on record included |
| Park shelters, 79, and barbecue pits, 205 | **On record**: the 109 shelters and 225 pits of NParks' [Park Facilities](https://data.gov.sg/datasets/d_14d807e20158338fd578c2913953516e/view), at the nearest free spot within 13 and 8 m. The others found none, often because the shelter is already on the map as a building. How they look is made up |
| Timber benches with bins in parks (3,215), woods and lawns (841) and condominiums (1,401) | Beside the paths, 55, 170 and 40 m apart, facing the path. Condominiums get planters too, away from the public road |
| Direction signs, 753 | Beside such paths, 6 to 160 m from an MRT exit. **Names and directions are real**: the nearest open station within 700 m and up to three malls within 450 m |
| A blue and a green wheeled bin, 2,756 | Outside the wall of about half of the landed houses, on the side without the gate |

- **How things look** follows photos on Wikimedia Commons: the hydrant ([Merchant Road](https://commons.wikimedia.org/wiki/File:Fire_hydrant_along_Merchant_Road,_Singapore_-_20140506.jpg) and [an HDB block](https://commons.wikimedia.org/wiki/File:Fire_hydrant_singapore.jpg)), the board and the railings ([Block 717 Tampines](https://commons.wikimedia.org/wiki/File:(SGP-Singapore)_Block_717_Tampines_2024-05-17.jpg)), the tiled seats on washed pebbles ([Block 317 Ang Mo Kio](https://commons.wikimedia.org/wiki/File:Block_317_Ang_Mo_Kio_Street_31_-_2022-11-07.jpg)), the grey bin and cabinets ([Woodlands Avenue 7](https://commons.wikimedia.org/wiki/File:Woodlands_Avenue_7_08-08-2025.jpg)). Everything is modelled in code; no photo is used.
- The recycling stations follow [Orchard Road](https://commons.wikimedia.org/wiki/File:NEA_recycling_bins,_Orchard_Road.JPG), the wheeled bins [a private estate](https://commons.wikimedia.org/wiki/File:Recycling_bin_in_private_estates_around_Singapore.jpg).
- Neighbours share colours: tiles change every 260 m, the kind of bin every 1.4 km. That is made up.
- **Room:** nothing upright stands within 95 cm of the middle of a footpath, on a drawn path, road, car park, playground, court, shelter, the steps and ramps of a [void deck](doorsteps.md) or in a building, nor within 3.5 m of a bus shelter. Boxes and posts are solid for riders. Covers and drains are flat.
- **Checked:** five MRT stations by their Wikipedia positions, each within 300 m of an item. `test_space.py` checks buildings, roads and cycling paths.
- **Gaps:** benches and bins in parks are not where they really stand, unless they are on record. People do not sit on these seats yet. Void decks and playgrounds are other parts.
- **Order:** last, after `furniture.py`, `trees.py`, `people.py walk`, `fences.py`, `plots.py`, `play.py`, `carparks.py`, `shopfronts.py` and the bus shelters. It takes about 8 minutes.
