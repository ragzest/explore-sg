# Shopfronts

`pipeline/city/shopfronts.py`, drawn by `src/city/shopfronts`. It uses the picture and the material of the [hawker centres](hawkers.md).

- **Sources:** HDB Property Information (which blocks have shops), HDB Existing Building (used as a check) and the building outlines of the base map.
- **Recorded:** which blocks have shops on the ground floor, and their outlines.
- **Checked:** every block with shops whose number exists only once in HDB's register has a shop bay within 60 m of its place on HDB's own map.
- **Made up:** everything else. Which shop sells what comes from the wall shader (`tradeOf()` in `src/engine/facades.ts`, repeated in `shopfronts.py`), so crates of fruit stand under the sign of a fruit shop. A shop that is shut by day or at night has nothing outside.
- **Room:** goods, tables and steps are only placed where the strip in front of the shop is clear of roads, car parks, playgrounds, courts, parked cars, water, footpaths, trees, posts and other buildings. Awnings only have to miss buildings, trunks and roads.
- **On a slope** a block stands level, so some shops are above the pavement. Up to 0.5 m they get a raised step with stairs at the door, where there is room for it. Where the pavement is lower than that, by up to 3.4 m, the shop's door and window reach down to the pavement (`src/engine/facades.ts`), as at People's Park.
- **Shophouses** get signs that stick out from a pillar, 4 m above the floor, and blinds between the pillars. Both are made up. A sign only hangs on a side that looks onto a street, and stays 35 cm clear of the road, posts and trees. A narrow house has them on its short sides only.
- **Colours of shophouses** are made up too (`terraceTrim()` in `src/engine/facades-terrace.ts`). About half have mouldings and friezes in a strong second colour, a sixth in a darker shade of the wall, the rest in cream, after a photo of Arab Street. A rain pipe runs down beside each party wall.
- **Side walls at the end of a row** (`sidewall()` in the same file) are blank on the map, so what is on them is made up: pipes, air conditioners, small shutters, faded advertisements that name a trade and no firm, repaired plaster, and bare brick on one in five. Terrace houses only get pipes and air conditioners.
- **In the five-foot way** (`wayside()` in `src/engine/facades.ts`) shopkeepers put out goods on low stands, bolts of cloth and garlands on a rail, stools and small tables, or pots of plants. The wall shader draws them at their depth behind the pillars, so they cost no triangles. What stands where is made up and suits the trade. The way to the door stays free, and shut shops have nothing out.
- **Tables** only stand in front of places that sell food. Where two walls meet in an inner corner, they stay clear of the shops on the other wall.
  They have loose plastic chairs. Minimarts and provision shops have shelves, fruit crates and stacked cans outside. Both follow photos of real shops, but what lies where is made up.
- **Car parks with shops** on the ground floor in HDB's register get shops all round that floor instead of parked cars (`decksOf()` in `src/engine/solids.ts`).
- **People** sit at the nearest tables, up to 24, drawn by the part [people](people.md). Who sits where is made up.
- **Paving** runs 3 m around the shops, and 5 m where two rows of tables stand.

## How it runs

- One mesh for each block of 500 m, shown within 200 m, with small things within 60 m. At most 70,000 triangles in the fullest block.
- Run `shopfronts.py` again after the building tiles, the streets, the car parks, the playgrounds or the footpaths change. It takes about 80 seconds.
- `src/tests/shopfronts.test.ts` holds the limits and checks that the way in stays free.
- After a rebuild of the tiles: `sites.py`, `hawkers.py`, `shopnames.py`, `shopfronts.py`, `names.py`.
- **Inside a place to eat** (`tables()` in `src/engine/facades.ts`) round tables with stools stand in two rows with people at some of them, before stalls or a counter, and a menu hangs on the side wall. All of it is made up and drawn by the wall shader.
- **Inside other shops without shelves** (`fittings()` in the same file) the side walls carry what the trade needs: chairs to wait on in clinics and tuition centres, places with mirrors at hairdressers, washing machines, glass cases at opticians and jewellers, fish tanks and sofas. All of it is made up.
- **Fronts of malls and offices without a name on record** show a plain board. Under flats and in shophouses they keep the sign with their trade, as many real shops there have.
- **Roofs of deep shophouses and terraces** come in two or three low gables one behind the other (`src/engine/solids.ts`), because such houses have an air well between their blocks. How many a house has follows from its depth and is a guess.
- Shops with a [real name on record](shopnames.md) sell what that record says, instead of what the wall shader picks.
