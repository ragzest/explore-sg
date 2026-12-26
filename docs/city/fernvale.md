# Fernvale Link

The estate around Block 415B Fernvale Link in Sengkang, made after photographs that the project's owner took there on 26 December 2026. The photographs are not in this repository, and nothing in the app is made directly from them.

- **Sources:** outlines of the blocks, the deck, its pavilions and the condominium from OpenStreetMap through Overture Maps (ODbL). [HDB Existing Building](https://data.gov.sg/datasets/d_16b157c52ed637edd6ba1232e026258d/view) and LTA's bus stops only check that things are in the right place.
- **What it replaces:** the map calls the car park deck between Blocks 414 to 416 a building with shops, which was drawn with shopfronts nobody has there. The six buildings across Buangkok Drive had the look of any low condominium.
- **The deck:** its outline is mapped. It lies 4.4 m above the sea, level with the pavement of Buangkok Drive, or 30 cm above the land where that is higher. Lawns, paths, beds, trees, the playground, the ventilation boxes, the louvres and the two ways in are estimates. The playground stands where the photographs were taken from. The second pavilion is taken to match the first.
- **The condominium:** the long sides and the direction come from the outline. Four floors, a gable about every 25 m, the pitch of the roof, windows and awnings are read off by eye.
- **Beside the pavement:** the pale retaining wall and the covered way to Block 415B are estimates.
- **Buangkok Drive:** nobody has surveyed its kerbs or paint here. Three lanes a side (9.6 m), the bus bays and the yellow box are read off the photographs and listed in `SEEN`, `BAYS` and `BOXES` of `pipeline/roads.py`, so the asphalt, kerbs, lanes, traffic and buses all follow them. The bay on the south side is shallower than the real one, because a mapped footpath lies right behind it. Grass, trees and hedges on the median, concrete in the bays and the lamps belong to this part, and their exact places are estimates.
- **The blocks:** their paint, window frames and numbers are in `src/engine/seen.ts`.
- **Method:** `pipeline/city/fernvale.py` cuts the floor into triangles, keeps plants off paths and walls, and takes the shopfronts and shop names off the deck. Run it again after a tile rebuild, and after `streets.py`. It takes 10 seconds.
- **Gaps:** riders cannot go onto the deck: its outline stays solid. Its paths have no people. The real playground has a net and more panels, and its log has a face of rings.
