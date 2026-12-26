# Garden shelters, beach huts, palms and umbrellas

Many small buildings on the map have an outline and nothing else: no use, no height, no name. Drawn like any other building they become plain boxes on a lawn or a beach. This part draws them as open shelters in Gardens by the Bay, and as huts under thatch on Sentosa's beaches. Data comes from `pipeline/city/pavilions.py`, models are in `src/city/pavilions/index.ts`.

- **Mapped (OpenStreetMap through Overture, ODbL):** where each shelter and hut stands, its size and direction, and the beaches. Where the map has toilets, the building gets walls.
- **Made up:** that these buildings are shelters and huts at all, their height, posts, roofs, benches and bars. Every palm and every umbrella: palms stand in loose groups on dry sand, umbrellas in short rows 15 m from the water. They keep clear of buildings, roads, cycling paths and the trees of the part `trees`.
- **Lodges:** 27 restaurants, bars and shops within 25 m of the sand have no height on the map, and were drawn like offices of up to six floors. They keep their mapped outline and get one floor, plaster walls, glass doors and a wide roof. `names.py` hangs their names lower to match, so run it after this part.
- **Bungy tower:** AJ Hackett's tower at Siloso is 47 m on the map. Its lattice legs, lift, deck and colours are made up.
- **Bayfront Plaza** (`plaza.ts`): the outlines of the SG50 Lattice, Floral Fantasy and Bayfront Pavilion are mapped. The lattice is [almost 50 metres wide and 16 metres tall, with some 11,000 perforated aluminium panels](https://pda.designsingapore.org/presidents-design-award/award-recipients/2018/the-future-of-us-pavilion.html); here it has about 850 larger ones. The map gives 16 m to the outline of Floral Fantasy next door, which would be an office of five floors; it is drawn with one floor, an estimate. The feet, arches, fins and planted roofs are made up, no openly licensed photograph was found.
- **Larger buildings in the gardens** without a height or a use become lodges with one floor too.
- **Taken away:** two strips 96 and 53 m long and under 8 m wide, traced from the air. They are Dragonfly Bridge and a boardwalk, which other parts draw, and stood there as flats.
- **Left alone:** buildings with a height, a number of floors, a use or a name of their own, larger than 420 m² or far from rectangular, unless they are lodges, and small ones that another part draws a sign, a shopfront or a porch on.
- **Checks:** the Singapore Tourism Board's point for Gardens by the Bay and two station exits from LTA. No independent position was found for the beaches here; the part `shore` checks Siloso Beach.
- **Run again** after the building tiles, the streets, the trees, or the parts that draw on walls change.
