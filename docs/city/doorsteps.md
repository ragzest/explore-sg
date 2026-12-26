# Steps and ramps of void decks

`pipeline/city/doorsteps.py`, drawn by `src/city/doorsteps` with the material of the [street furniture](furniture.md).

The floor of a void deck is level and the land is not. On most sides the floor stands above the grass, and without steps nobody could get in.

**Where the entrances are is an estimate.** Nobody publishes it. The blocks, the footpaths, the car parks and the height of the land are real, and an entrance stands where a footpath or the lane of a car park comes closest.

| What you see | How it is placed |
| --- | --- |
| Entrances, 13,821 at 6,032 of 8,865 blocks with a void deck | 1,256 stand where the [people](people.md) of the city walk into a void deck. The others are between two columns, at most 11 m from a drawn footpath or car park, the nearest first. At least 17 m apart, five a block at most |
| Steps, 7,832 | Where the floor is 17 cm to 1.5 m above the ground. Each is 15 cm high and 30 cm deep |
| Ramps with handrails, 3,112 | One a block, along the wall, where there is room for a slope of 1 in 12. That is the usual limit for wheelchairs |
| Paths with brick edges, 57 km | From the steps straight to the footpath or car park |

- **How it looks** follows a photo of a [footpath in Ang Mo Kio](https://commons.wikimedia.org/wiki/File:Tree-lined_footpath_between_HDB_blocks_in_Ang_Mo_Kio.jpg), which has a rim of red bricks. The yellow studs on the landing warn people who cannot see the steps.
- **Room:** nothing stands on a road, a lot, a footpath, a playground, in another building, or where a tree, shrub, lamp or bench is. No path ends between parked cars.
- **Checked:** `test_space.py` checks buildings, roads and cycling paths, `src/tests/doorsteps.test.ts` the sizes.
- **Gaps:** about 2,800 blocks have no entrance, because no footpath or lane is near enough or something is in the way. People step up beside the wall rather than on each step.
- **Order:** last, after `people.py`, `everyday.py`, `verges.py` and `carparks.py`. It takes about a minute.
