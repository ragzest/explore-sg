# Garden walls

`pipeline/city/plots.py`, drawn by `src/city/plots` with the wall of [Fences and walls](fences.md) and the same material.

[Front yards](gardens.md) gives a wall to houses whose front is within 14 m of the street. About half of the landed houses get none that way, many of them bungalows on large plots, and few apartment blocks have a mapped fence. This part closes those plots.

| What you see | Where it comes from |
| --- | --- |
| Where the wall runs | The edge of the land for homes in URA's Master Plan land use, where a street runs along it and the nearest building on that land is a private home within 40 m. About 1,100 km. HDB estates stay open |
| That a wall stands there, 1.8 m high, and its colour | **Estimate**, one colour for a whole stretch |
| Gates, about 19,000 | **Estimate**: one for each house or low apartment block at most, 3.8 m wide, where the wall comes nearest to it. Always closed. Driveways that are on the map stay open |
| What a gate looks like: slats, bars or panels, a small tiled roof, lamps, a letterbox, a bell, bougainvillea | **Estimate**, picked by the number of the house in our list. There are no house numbers on the gates, because none are in the data used here |

- Hedges that show above about two thirds of the walls, and bougainvillea that hangs over some, are an **estimate** made in the app (`src/city/plots/wall.ts`).
- Where the edge lies on a pavement, the wall stands up to 2.4 m aside. What still meets a road, a footpath, a building, a parking lot, water, a trunk, a post, a mapped fence or a front yard is left out.
- The edges of single plots are not in open data, so there are no walls between neighbours.
- Walls and gates are solid for riders.
- **Order:** after `gardens.py`, and after everything that has `gardens.py` run again. It takes about 3 minutes.
