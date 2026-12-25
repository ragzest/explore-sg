# People on foot

Sixteen different people walk on Singapore's mapped footpaths, wait for the green man, stop to look at their phones and go about in pairs. **Every person is invented.** So is where they come from and where they go.

| What you see | Where it comes from | Real or estimated |
| --- | --- | --- |
| Footpaths, cycling paths, crossings | OpenStreetMap through Overture | Mapped. Where a path strays onto the road that LTA surveyed, it is moved to just behind the kerb: up to 8 m for pavements, 3 m for others |
| Pavements beside roads where nobody mapped one | The middle of the strip that [streets.py](../STREETS.md) draws there | **Estimate** |
| Links between paths, over the mouths of side roads | Loose ends less than 6 m apart, or 16 m if they point at each other. Never through a wall | **Estimate** |
| Which crossings have lights | LTA Traffic Signal Aspect: a pedestrian light within 7 m that faces along the crossing | Measured. The timing is the made-up one of `signals.ts` |
| How busy a street is | Shops, food places and sights in Overture, MRT exits, bus stops and hawker centres, blurred over 45 m and 130 m | **Estimate.** From 1 person per 100 m on an ordinary path up to 50. Checked by eye only: there is no open count of people on foot |
| Bodies, faces, hair, clothes | MakeHuman's base assets, CC0 | A mix of ages, builds and of Chinese, Malay, Indian and other looks, dressed for the heat. The shares and colours in `looks.ts` are a guess and not census figures |
| How they walk | Typical hip, knee and ankle angles of adults over a stride, as gait textbooks show them | Approximate: a few points on each curve, set by hand. No motion capture |

The items of this part are the 11,698 mapped crossings. They are checked against five MRT exits from LTA.

## How it runs

- `pipeline/cast.py` shapes each body, fits hair and clothes, adds the shorts, headscarf, skirts, bags and slippers that MakeHuman lacks, drops what nobody can see, and thins the rest to about 5,300, 1,400, 350 and 130 triangles. Folds and soft shade are painted into one 2048 px picture for all sixteen. Shirts and trousers are painted white and get their colour in the browser.
- `gait.ts` works out every pose once, when people first load, and `draw.ts` keeps them in a texture. The feet do not slide: the length of a stride comes from how far the standing foot moves, and each person's steps follow the distance they really cover.
- `crowd.ts` streams the paths in 1.5 km tiles, finds the ones around you, nearest first, until about 160 people would be on them (60 on phones), and moves people along. They keep left, pass each other, and step aside for you.
- Everybody is one draw call, their shadows a second, and a soft spot under their feet a third. Bodies are not in the city's shadow map, which is redrawn too seldom for them: their shadows are the bodies themselves laid flat away from the sun.
- Whoever is on the road is listed in `afoot` of the traffic part, which brakes for them.
- `guests.ts` lets another part place people that this one draws. The bus part does so for passengers within 130 m; farther off they stay simple figures. How many wait at a stop is invented.
- `rider.ts` loads `rider.bin`, the person on the bicycle and the scooter, with twice the triangles, a picture of their own and their hands closed.

## Files

`walk_x_y.bin` holds the paths of a tile, `walks.bin` lists those tiles, `cast_0..3.bin` hold four people each, and `picture.bin` their colours. Nothing but the manifest loads until you come down to the street; then about 2 MB.

Run `python pipeline/city/people.py` again after `streets.py` or `build.py`: people keep to its pavements and out of its buildings. `python pipeline/city/people.py cast` remakes only the people and `walk` only the paths. It needs `pip install pymeshlab xatlas scikit-image embreex trimesh pillow`.

## Gaps

- Nobody uses stairs, footbridges, underpasses or void decks yet, and nobody goes in or out of a door.
- People do not look out for cars. Cars brake for them, but now and then somebody walks into the side of a car that is already passing.
- There are no umbrellas, and nobody sits, runs or uses a wheelchair or a pram.
- Two people can brush through each other in a tight spot.
