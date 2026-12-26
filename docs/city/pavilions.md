# Garden shelters, beach huts, palms and umbrellas

Many small buildings on the map have an outline and nothing else: no use, no height, no name. Drawn like any other building they become plain boxes on a lawn or a beach. This part draws them as open shelters in Gardens by the Bay, and as huts under thatch on Sentosa's beaches. Data comes from `pipeline/city/pavilions.py`, models are in `src/city/pavilions/index.ts`.

- **Mapped (OpenStreetMap through Overture, ODbL):** where each shelter and hut stands, its size and direction, and the beaches. Where the map has toilets, the building gets walls.
- **Made up:** that these buildings are shelters and huts at all, their height, posts, roofs, benches and bars. Every palm and every umbrella: palms stand in loose groups on dry sand, umbrellas in short rows 15 m from the water. They keep clear of buildings, roads, cycling paths and the trees of the part `trees`.
- **Left alone:** buildings with a height, a number of floors, a use or a name of their own, larger than 420 m² or far from rectangular, and those that another part draws a sign, a shopfront or a porch on.
- **Checks:** the Singapore Tourism Board's point for Gardens by the Bay and two station exits from LTA. No independent position was found for the beaches here; the part `shore` checks Siloso Beach.
- **Run again** after the building tiles, the streets, the trees, or the parts that draw on walls change.
