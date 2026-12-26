# Everyday things beside paths and on squares

`pipeline/city/everyday.py`, drawn by `src/city/everyday` with the picture sheet and material of the [street furniture](furniture.md).

[Street furniture](furniture.md) holds what is on record. That leaves ordinary estates and most squares nearly bare, because hardly anybody maps benches or bins. This part fills the gap.

**Where everything stands is an estimate.** Nobody publishes it. What is recorded is where the blocks, footpaths, cycling paths, roads and car park entrances are, and things are put only where all else that is drawn leaves room.

| What you see | How it is placed |
| --- | --- |
| Block boards, 1,622 | At the recorded entrance of an HDB car park, facing the road. **Street and block numbers are real**: those of HDB's register within 170 m, on the same side of the road, of the street of the nearest block. Three rows at most |
| Benches 9,389, tables with a bench 7,307, round stone tables with four stools 7,733 | Beside footpaths within 38 m of a block and cycling paths within 61 m, facing the path, on level ground. None closer than 34, 75 and 60 m to the next |
| Litter bins, 20,896 with those of the squares below | At a bench first, then along the paths, 32 m apart |
| Planters, 54,522 with those of the squares below | In rows along some paved stretches near blocks and shops |
| Barriers 5,867, yellow bollards 5,284 | On either side of a footpath where it meets a lane, never on it |
| Hydrants 6,728, grey power and telephone cabinets 5,425 | Near lamp posts at the kerb of roads where people walk, about 100 m apart. SCDF counts about 23,000 hydrants in Singapore |
| Drains with gratings, 50 km, with a covered pit at each end, and flat covers, 15,024 | Along one side of about half of the paths, in runs of at least 8 m. The concrete touches the paving |
| Granite seats 23,739, recycling stations of three colours 2,273, more planters and bins | Beside paths within 20 m of malls and offices or 45 m of an MRT exit. Also in rows on squares and wide pavements there: mapped squares, and blank land that is drawn as paving ([ground cover](cover.md)), 4.5 and 11 m from the walls and 4 m clear of mall entrances |
| Direction signs, 762 | Beside such paths, 6 to 160 m from an MRT exit. **Names and directions are real**: the nearest open station within 700 m and up to three malls within 450 m |
| A blue and a green wheeled bin, 2,762 | Outside the wall of about half of the landed houses, on the side without the gate |

- **How things look** follows photos on Wikimedia Commons: the hydrant ([Merchant Road](https://commons.wikimedia.org/wiki/File:Fire_hydrant_along_Merchant_Road,_Singapore_-_20140506.jpg) and [an HDB block](https://commons.wikimedia.org/wiki/File:Fire_hydrant_singapore.jpg)), the board and the railings ([Block 717 Tampines](https://commons.wikimedia.org/wiki/File:(SGP-Singapore)_Block_717_Tampines_2024-05-17.jpg)), the tiled seats on washed pebbles ([Block 317 Ang Mo Kio](https://commons.wikimedia.org/wiki/File:Block_317_Ang_Mo_Kio_Street_31_-_2022-11-07.jpg)), the grey bin and cabinets ([Woodlands Avenue 7](https://commons.wikimedia.org/wiki/File:Woodlands_Avenue_7_08-08-2025.jpg)). Everything is modelled in code; no photo is used.
- The recycling stations follow [Orchard Road](https://commons.wikimedia.org/wiki/File:NEA_recycling_bins,_Orchard_Road.JPG), the wheeled bins [a private estate](https://commons.wikimedia.org/wiki/File:Recycling_bin_in_private_estates_around_Singapore.jpg).
- Neighbours share colours: tiles change every 260 m, the kind of bin every 1.4 km. That is made up.
- **Room:** nothing upright stands within 95 cm of the middle of a footpath, on a drawn path, road, car park, playground, court, shelter or in a building, nor within 3.5 m of a bus shelter. Boxes and posts are solid for riders. Covers and drains are flat.
- **Checked:** five MRT stations by their Wikipedia positions, each within 300 m of an item. `test_space.py` checks buildings, roads and cycling paths.
- **Gaps:** nothing in parks and condominiums. Bicycle racks are only where they are on record. People do not sit on these seats yet. Void decks and playgrounds are other parts.
- **Order:** last, after `furniture.py`, `trees.py`, `people.py walk`, `fences.py`, `plots.py`, `play.py`, `carparks.py`, `shopfronts.py` and the bus shelters. It takes about 4 minutes.
