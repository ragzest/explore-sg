# Everyday things between HDB blocks

`pipeline/city/everyday.py`, drawn by `src/city/everyday` with the picture sheet and material of the [street furniture](furniture.md).

[Street furniture](furniture.md) holds what is on record. That leaves ordinary estates nearly bare, because hardly anybody maps benches or bins. This part fills the gap.

**Where everything stands is an estimate.** Nobody publishes it. What is recorded is where the blocks, footpaths, cycling paths, roads and car park entrances are, and things are put only where all else that is drawn leaves room.

| What you see | How it is placed |
| --- | --- |
| Block boards, 1,626 | At the recorded entrance of an HDB car park, facing the road. **Street and block numbers are real**: those of HDB's register within 170 m, on the same side of the road, of the street of the nearest block. Three rows at most |
| Benches 9,405, tables with a bench 7,280, round stone tables with four stools 7,660 | Beside footpaths within 38 m of a block and cycling paths within 61 m, facing the path, on level ground. None closer than 34, 75 and 60 m to the next |
| Litter bins, 8,290 | At a bench first, then along the paths, 32 m apart |
| Planters, 14,076 | In rows along some paved stretches near blocks and shops |
| Barriers 5,621, yellow bollards 5,206 | On either side of a footpath where it meets a lane, never on it |
| Hydrants 6,725, grey power and telephone cabinets 5,438 | Near lamp posts at the kerb of roads where people walk, about 100 m apart. SCDF counts about 23,000 hydrants in Singapore |
| Drains with gratings, 66 km, and flat covers, 14,851 | Along one side of about half of the paths |

- **How things look** follows photos on Wikimedia Commons: the hydrant ([Merchant Road](https://commons.wikimedia.org/wiki/File:Fire_hydrant_along_Merchant_Road,_Singapore_-_20140506.jpg) and [an HDB block](https://commons.wikimedia.org/wiki/File:Fire_hydrant_singapore.jpg)), the board and the railings ([Block 717 Tampines](https://commons.wikimedia.org/wiki/File:(SGP-Singapore)_Block_717_Tampines_2024-05-17.jpg)), the tiled seats on washed pebbles ([Block 317 Ang Mo Kio](https://commons.wikimedia.org/wiki/File:Block_317_Ang_Mo_Kio_Street_31_-_2022-11-07.jpg)), the grey bin and cabinets ([Woodlands Avenue 7](https://commons.wikimedia.org/wiki/File:Woodlands_Avenue_7_08-08-2025.jpg)). Everything is modelled in code; no photo is used.
- Neighbours share colours: tiles change every 260 m, the kind of bin every 1.4 km. That is made up.
- **Room:** nothing upright stands within 95 cm of the middle of a footpath, on a drawn path, road, car park, playground, court, shelter or in a building. Boxes and posts are solid for riders. Covers and drains are flat.
- **Checked:** five MRT stations by their Wikipedia positions, each within 300 m of an item. `test_space.py` checks buildings, roads and cycling paths.
- **Gaps:** nothing outside HDB estates yet. Void decks and playgrounds are other parts.
- **Order:** last, after `furniture.py`, `trees.py`, `people.py walk`, `fences.py`, `plots.py`, `play.py`, `carparks.py`, `shopfronts.py` and the bus shelters. It takes about 4 minutes.
