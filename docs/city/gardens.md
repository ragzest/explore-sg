# Front yards and entrances

`pipeline/city/gardens.py`, drawn by `src/city/gardens` with the material of the [hawker centres](hawkers.md).

| What you see | Where it comes from |
| --- | --- |
| Where a yard is, how wide and how deep | The outline of the house (OpenStreetMap) and the pavement, path or road in front of it. The side of the house that is nearest to a street counts as its front. **Estimate**: plot boundaries are not open data |
| Walls, gates, posts, paving, potted plants | **Made up**, from what is usual at terraced houses |
| Car porches | **Made up**, at nine in ten yards that are at least 4.7 m deep |
| Roof over the way into offices, hotels and condominium towers | **Estimate**: on the side nearest to a street. Where the real entrance is, is not in open data |
| Doors under that roof, and the steps up to them | **Estimate**. Steps stand where the floor is 0.2 to 2.6 m above the pavement and no footpath is in the way. A floor above the pavement without room for steps gets no doors |
| Parked cars | **Made up**, in about half of the porches |

- A yard ends 25 cm before the first road, pavement, footpath, building, tree, post, parking lot or water in front of the house. Where that is less than 1.5 m, there is no wall.
- Where another building is closer than the street, there is no wall, because it would cross something.
- An entrance roof stays clear of the road, of other buildings and of posts, and gets shallower to fit. If 1.5 m does not fit either, there is none. Where people or riders pass under it, it hangs from the wall instead of standing on posts.
- Neighbours share the wall between them.
- Walls and gates are solid for riders. The parked cars are in `standing`, so the traffic part draws them.
- Houses that stand far back, or that no street is mapped for, have no yard yet.
- **Order:** after the building tiles, the terrain, the streets, the trees, the furniture, the footpaths, the lots and the [mapped fences](fences.md). It takes about a minute. Then `names.py`, which writes the names of offices and hotels on the edge of the roof.
- **Afterwards** run `pipeline/city/plots.py`, which gives [a garden wall](plots.md) to the houses that get no yard here.
