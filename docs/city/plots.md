# Garden walls of large houses

`pipeline/city/plots.py`, drawn by `src/city/plots` with the wall of [Fences and walls](fences.md) and the same material.

[Front yards](gardens.md) gives a wall to houses whose front is within 14 m of the street. About 32,500 of 67,800 landed houses get none that way, many of them bungalows on large plots. This part closes those plots.

| What you see | Where it comes from |
| --- | --- |
| Where the wall runs | The edge of the land for landed houses in URA's Master Plan land use, where a street runs along it and a house without a front wall is within 30 m. 546 km |
| That a wall stands there, 1.8 m high, and its colour | **Estimate**, one colour for a whole stretch |
| Gates, 12,428 of them | **Estimate**: one for each house at most, 3.8 m wide, where the wall comes nearest to it. Always closed |

- Where the edge lies on a pavement, the wall stands up to 2.4 m aside. What still meets a road, a footpath, a building, a parking lot, water, a trunk, a post, a mapped fence or a front yard is left out.
- The edges of single plots are not in open data, so there are no walls between neighbours.
- Walls and gates are solid for riders.
- **Order:** after `gardens.py`, and after everything that has `gardens.py` run again. It takes about 3 minutes.
