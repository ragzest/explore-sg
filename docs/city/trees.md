# Trees

About two million trees, each at a real spot. `pipeline/city/trees.py` finds them, `src/city/trees/` draws them.

## Sources

- **[Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/)**, Meta and World Resources Institute, CC BY 4.0. Tree height for every metre of ground, worked out from satellite pictures. The ones over Singapore date from 2015 to 2019, nearly all from 2017 or later.
- **[Heritage Trees](https://data.gov.sg/datasets/d_644ff187b6d14d6316f47284a4a6c81f/view)**, National Parks Board, 21 October 2025: position and species of 255 trees.
- **[Coastal and Marine Habitat Map 2018](https://data.gov.sg/datasets/d_18bcfe0a1b8c77f9b4493cef72ffd717/view)**, National Parks Board: where the mangroves are.
- **OpenStreetMap** trees, through Overture Maps: about 5,000 single trees, a few with a species.

## How a tree is found

1. A treetop is the highest point within a window of 5 to 11 m, wider for taller trees. Long ridges, where a row has grown together, get more tops until no crown is too long.
2. Every leafy square metre goes to its nearest top. That area gives the crown's width.
3. A heritage or mapped tree replaces the treetop next to it.
4. Tops over a road, path, building, bus shelter or petrol station are where a crown leans over. The trunk steps back to open ground, or the tree is left out if that is too far. Thick trunks keep more room from a path. A tree that would still stand in the middle of a mapped road or path is left out, unless it is on record. Crowns reach at most a metre into a building. Nothing grows on the aprons, taxiways and runways that the airport part draws, so run `airport.py` first. Driving lanes of HDB car parks count as roads. `planting.py` and then `carparks.py` have to run after this.
5. Nothing stands on water, runways, pitches or flyovers, or more than 5 m from land, so ships and most cranes drop out.

## What is estimated

- **Species**, except for trees on record. The shape is chosen from height, crown width and place: wide crowns are mostly rain trees, slim ones palms or mahogany, and neighbours along a road match. The colours and the flowering share are ours.
- **Closed forest** is stored as clumps on a 22 m grid that unfold into four trees each, and elsewhere trees under 7 m apart are merged. Without this the files would be three times as large.
- **New estates.** Within 55 m of a block finished since 2018, and on mapped building sites, the old wood is removed. Young trees every 9 m on the verges stand in for what was planted there.

## How it is drawn

- Trees give way to the rider: whatever stands within about 3 m of the line from the camera to the rider fades out, trunk and branches too, and so do leaves hanging lower than about 3 m close by. The ground does not hide what lies below it, so trunks are cut off at ground level.
- Trunks are solid: those within 60 m of the rider are in the shared list of `src/travel/solids.ts` (`trunks.ts`).
- A casuarina far wider than the species grows is drawn as a broad-leaved tree instead.
- In the Realistic view, forest ground away from the street is shaded as a closed canopy of crowns about ten metres wide (`canopy()` in `src/engine/materials.ts`, from a pattern painted once by `src/city/cover/crowns.ts`). The crowns there are a pattern, not measured trees.
- Bark is scanned: Bark Brown 02 for trunks and Palm Tree Bark for palms (Poly Haven, CC0, 138 KB together), made grey by `pipeline/city/scans.py` and coloured per species. These are general scans, not bark of the Singapore species. Leaves are painted in code. The sheet is 2048 px, or 1024 px on small machines.
- Up to 26 trees within 38 m in full, 1,000 to 5,600 triangles each, up to 230 within 120 m simpler, and flat cards out to 1.5 km. The base map's trees take over after that.
- The cards are pictures of the full models from three heights, taken when the part opens. The same cards, turned to the sun, cast every tree's shadow.
- Leaves within 8.5 m of the camera thin out, and none are left at 3.5 m, so a crown never hides the road.

## Gaps

- Trees felled or planted after the pictures were taken, outside new estates.
- Very tall objects without a mapped outline can pass for a tree.
- Past 1.5 km the base map's scattered trees still show. The `cover` part hides those on open ground, such as the Changi airfield.
- A few species share one shape: fourteen shapes stand for all of Singapore's trees. Eleven come from `trees.py`. `src/city/trees/index.ts` turns some of the small trees and palms without a species on record into frangipani, traveller's palms and royal palms, which is an estimate.
- Bird's nest ferns on the limbs of rain trees, angsanas and figs, one crown in sixteen with coppery young leaves, and the taller trees that stand out of closed forest are made up, from what is usual here.
- The wood round the Supertrees is mapped as broad trees; `trees.py grove` turns it into palms and clears the paths. Run it after the tree map is rebuilt. Running it twice changes nothing more.
- The paved yards of bus interchanges (`public/city/interchanges`) count as ground to keep clear, so run `trees.py clear` and `verges.py` after a change there. The tree map is older than some of them.
