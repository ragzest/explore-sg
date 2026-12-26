# People on foot

Sixteen different people walk on Singapore's mapped footpaths, wait for the green man, stop to look at their phones and go about in pairs. **Every person is invented.** So is where they come from and where they go.

| What you see | Where it comes from | Real or estimated |
| --- | --- | --- |
| Footpaths, cycling paths, crossings | OpenStreetMap through Overture | Mapped. Where a path strays onto the road that LTA surveyed, it is moved to just behind the kerb: up to 8 m for pavements, 3 m for others |
| Pavements beside roads where nobody mapped one | The middle of the strip that [streets.py](../STREETS.md) draws there, but not on strips of up to 13 m between two carriageways | **Estimate** |
| Links between paths, over the mouths of side roads | Loose ends less than 6 m apart, or 16 m if they point at each other. Never through a wall | **Estimate** |
| Narrow strips in front of shophouses in the old town | The gap between LTA's kerb and the pillars, where it is at least 0.7 m wide | **Estimate**. The five-foot ways themselves are painted on flat walls, so nobody can stand in them |
| Footbridges and their stairs | The decks and flights that the walkways part draws, tied to the nearest path within 6 m of their foot | Where a bridge is, is mapped. Its height and the way off it are an **estimate** |
| Who sits on a bench | The benches of the furniture part. Four in ten places are taken by day | Where a bench stands is mapped, who sits there is invented |
| Runners | About one in five of those who wear shorts and are on a quiet path, at about 2.6 m a second | Invented |
| Which crossings have lights | LTA Traffic Signal Aspect: a pedestrian light within 7 m that faces along the crossing | Measured. The timing is the made-up one of `signals.ts` |
| How busy a street is | Shops, food places and sights in Overture, MRT exits, bus stops and hawker centres, blurred over 45 m and 130 m | **Estimate.** From 2.5 people per 100 m on a quiet path up to 50. Checked by eye only: there is no open count of people on foot |
| Bodies, faces, hair, clothes | MakeHuman's base assets, CC0 | A mix of ages, builds and of Chinese, Malay, Indian and other looks, dressed for the heat. The shares and colours in `looks.ts` are a guess and not census figures |
| How they walk | Typical hip, knee and ankle angles of adults over a stride, as gait textbooks show them | Approximate: a few points on each curve, set by hand. No motion capture |

The items of this part are the 10,666 stretches where a mapped crossing runs over a road. 1,488 mapped crossings are moved between the dots that LTA painted for them (`lta_lane`, type A4), because people cross there. By how much: 1.9 m in the middle. They are checked against five MRT exits from LTA.

## How it runs

- `pipeline/cast.py` shapes each body, fits hair and clothes, adds the shorts, headscarf, skirts, bags and slippers that MakeHuman lacks, drops what nobody can see, and thins the rest to about 5,300, 1,400, 350 and 130 triangles. Folds and soft shade are painted into one 2048 px picture for all sixteen. Shirts and trousers are painted white and get their colour in the browser.
- `gait.ts` works out every pose once, when people first load, and `draw.ts` keeps them in a texture. The feet do not slide: the length of a stride comes from how far the standing foot moves, and each person's steps follow the distance they really cover.
- `crowd.ts` streams the paths in 1.5 km tiles, finds the ones around you, nearest first, until about 160 people would be on them (60 on phones), and moves people along. They keep left, pass each other, and step aside for you.
- **Nobody walks through anything.** `obstacles.py` collects every lamp post, light, sign, trunk, shrub, bin, bench, rack and walkway post that the other parts draw, and hoardings count as walls. Each path knows what stands beside it and how far away the next wall is. People steer around things from 1.8 m away, turn into another street where nothing is wide enough, and are pushed apart if they still touch.
- **Roads.** Paths are cut where they run onto LTA's road surface: a way over of up to 16 m is the mouth of a side road, longer stretches are left out. So is whatever runs over more than 4 m of water with neither a deck nor a pavement drawn on it, or under an open bridge with less than 2.4 m of room. Next to a kerb nobody steps past it to make room. Without lights people wait at the kerb until no car is close, and after 12 seconds go as soon as cars can still stop.
- **Bridges.** `pipeline/overhead.py` joins the short pieces of the walkways part into lines with a height at every point (`u_edge`, `u_up`). People on different levels do not see each other.
- People are in `solids.movers` of `src/travel/solids.ts`, so that whoever drives sees them. They read the same list to wait for vehicles, walk around ones that stand on a crossing, and step aside for bicycles on the footpath.
- People more than 30 m away move in every second frame and beyond 80 m in every fourth, which keeps this below 0.2 ms a frame.
- Everybody is one draw call, their shadows a second, and a soft spot under their feet a third. Bodies are not in the city's shadow map, which is redrawn too seldom for them: their shadows are the bodies themselves laid flat away from the sun.
- Whoever is on the road is listed in `afoot` of the traffic part, which brakes for them.
- `guests.ts` lets another part place people that this one draws, standing, sitting or eating at a table. The nearest 90 are drawn, and where there are more than 40 of them, fewer people walk by. `benches.ts` uses it for benches. The bus part does so for passengers within 130 m; farther off they stay simple figures. How many wait at a stop is invented.
- `rider.ts` loads `rider.bin`, the person on the bicycle and the scooter, with twice the triangles, a picture of their own and their hands closed.

## Files

`walk_x_y.bin` holds the paths of a tile, `walks.bin` lists those tiles, `cast_0..3.bin` hold four people each, and `picture.bin` their colours. Nothing but the manifest loads until you come down to the street; then about 2 MB.

Run `python pipeline/city/people.py` again after `streets.py`, `build.py`, `roadside.py`, or the trees, planting, furniture, linkways, walkways or sites part: people keep to the pavements, out of buildings and around what stands there. `python pipeline/city/people.py cast` remakes only the people and `walk` only the paths. It needs `pip install pymeshlab xatlas scikit-image embreex trimesh pillow`.

People use the escalators at 191 of the 308 MRT entrances that have a glass house over them. The door is where the exits part has it. **Estimated:** where the escalators lie behind it, and that people go down on the left one and come up on the other. `pipeline/wells.py` leads the paths there and has to agree with `src/city/exits/index.ts`, which draws the opening. The ground cannot be cut open, so the shader draws whoever is below it over the opening, in the right order, and cuts off what lies outside it. That works for the entrance nearest to the camera, which is the only one one can look into.

People look at shop windows and at the goods outside. `pipeline/shoppers.py` finds the places: a side of the window away from the door, clear of the road, walls, parked cars, posts, crates and the footpath. The shops are the made-up ones of the [shopfronts](shopfronts.md) part. Three in ten of the free places are kept, 24 people at most are shown within 90 m, and who stands there changes every 150 seconds, out of sight. All of that is invented. Shops with steps up to the door have nobody, and neither have malls.

After new footpaths run `fences.py`, `gardens.py`, `pools.py`, `plots.py`, `beds.py`, `yards.py`, `shopfronts.py` and then `people.py shops`.

Footpaths that lie in the way of a bus line are left out (6 km), and so are those through the ramps of road bridges, which are walls with a road on top, and over the seats at the back of bus shelters.

People use the drawn bridges, park connectors and boardwalks that a path leads to within 25 m, with no wall, road or water between. On a deck longer than 60 m they stroll even where no path is mapped near its end.

Residents sit at the stone tables, on the benches and in the armchairs in the void decks of HDB blocks, wait for the lift and look for post (`residents.ts`), up to 34 within 75 m. **Made up:** where the furniture and the lifts are, that 60% of the tables, half of the benches and 55% of the lifts are in use by day, and who is there. `src/engine/stands.ts` lists the furniture as it is drawn.

People walk through the void decks too. `pipeline/voiddecks.py` leads paths around the lift cores, columns and furniture, as the app draws them, from the path on one side of a block to the path on the other, or only to the lifts. **Mapped:** a few dozen of these ways, from footpaths that OpenStreetMap has under a block. **Guessed:** all others, about 3,100, the 10 people on every 100 m of them, and the way over the lawn between the block and the nearest path, 18 m at most. A block has none where the floor is more than 45 cm above the ground, or where a wall, road, fence or tree is in the way. `node tools/void-decks.mjs` writes what stands under the blocks and has to run before `people.py`, also after a change to void deck furniture.

Children play on the climbing sets, swings, spring animals and seesaws of the [playgrounds](play.md), and residents use the fitness corners (`playing.ts`), up to 26 within 90 m. On a climbing set they go up the steps, slide down and run round to the steps again, within the room that `play.py` keeps free around it. At three in four basketball courts three people practise at one basket (`hoops.ts`): the ball bounces, flies and falls as gravity has it, and nobody misses. **Made up:** who is there, how many, and that a grown-up often watches. Fewer come at night.

About one in eight on a busy path stands still: two who talk face to face, one speaking while the other nods, or somebody with a phone. Shirts have made-up prints (`PRINTS` in `looks.ts`): stripes, checks, flowers, dots, a picture on the chest, or batik on a long dress. The shader in `draw.ts` draws them, and folds and strands of hair close up, so they cost no draw call. A long robe follows both thighs and hardly the knees, and its wearer takes shorter steps.

About one in 45 who set out pushes a pram, and one in 100 is in a powered wheelchair. **Both shares are made up.** A pram finds its way like a person, with somebody fixed behind it. Neither uses stairs, escalators or anything steeper than one in ten, others keep 10 cm further away from them, and they turn slowly. `wheels.ts` builds both, and they are drawn in the same call as the bodies.

## Gaps

- Swings, seesaws, spring animals and the pedals at fitness corners do not move under those who sit on them. Nobody uses pull-up bars, air walkers, rope domes or roundabouts, and nobody plays on courts other than those for basketball.
- Nobody walks on the pavements of road bridges, uses underpasses, or goes in or out of a shop. 117 of the 308 MRT entrances have no way in, because no path comes within 25 m of the door or the escalators do not fit.
- Umbrellas are only against the sun. They are closed under covered walkways and void decks, from one moment to the next. Two adults side by side have none. The wheels of prams and wheelchairs do not turn, and no child can be seen in a pram.
- Trees in closed forest are stored as clumps, so people on a forest trail do not see them. Things that change with time, such as passengers at bus stops, are not in their way either.
