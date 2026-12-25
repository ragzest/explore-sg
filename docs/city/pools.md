# Swimming pools

`pipeline/city/pools.py`, drawn by `src/city/pools` with the material of the covered linkways. The water is part of the ground (`waterBody()` in `src/engine/water.ts`).

| What you see | Where it comes from |
| --- | --- |
| Where a pool is and its outline | OpenStreetMap |
| Deck, stone rim, loungers, sunshades, ladders, lifebuoys | **Made up**. Pools under 90 m² get a deck only |
| Lanes | **Made up**, in straight pools longer than 48 m |
| Tiles under water, ripples and the net of sunlight on them | **Made up** |

- Decks and loungers keep clear of buildings, roads, footpaths, parking lots, fences, trunks, posts and other water.
- 1,584 pools are indoors, on a roof or on a podium. They get no deck, because the height of the roof is not known well enough. 118 more lie on building sites.
- **Order:** after the building tiles, the streets, the trees, the furniture, the footpaths and the [fences](fences.md). It takes about 15 seconds.
