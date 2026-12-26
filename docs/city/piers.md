# Jetties, marinas and floating solar

- **Source:** piers, marinas and floating solar arrays in OpenStreetMap, through Overture Maps (ODbL).
- **Recorded:** the outline of 405 fixed and 85 floating decks, of the 8 floats that carry the fountains of the light show on Marina Bay, of 25 floating solar arrays: Tengeh, its test bed, Bedok, Lower Seletar and the Strait of Johor off Woodlands. Piers mapped as a line get a width of 4 m, or 2.6 m if they float, unless the map gives one. Pontoons near a mapped marina count as floating.
- **Made up:** deck heights (2.6 m, or 0.55 m afloat), piles, railings and the panel pattern. **The yachts are invented.** They lie only in free water beside a mapped marina pontoon, along the short fingers and stern-to on the long ones, with about one berth in seven left empty.
- **Light show on Marina Bay:** the outlines are mapped. The lights of the show stand on floating barges less than a metre above the water ([AVNetwork](https://avnetwork.com/news/marina-bay-sands-water-show-uses-tempest)). Made up: where one float ends and the next begins, and the lamps, pump boxes and nozzles on them.
- **Boats keep clear.** `keep.bin` holds the outlines of the yachts and solar farms. `pipeline/waters.py` reads every `public/city/*/keep.bin`, so run it again after this.
- **Gaps:** buoys, beacons and most fish farms are missing, because these sources do not have them. Bicycles cannot ride onto the jetties.
- **Look:** `src/city/piers/index.ts`. Decks are one file, always in the scene and cut into 3 km squares. The rest streams.
