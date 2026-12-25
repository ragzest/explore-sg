# Landmarks

`pipeline/landmarks.json` lists them, `src/engine/landmarks.ts` and `monuments.ts` draw them, and `landmark-kit.ts` holds the shared shapes.

| Field | Meaning |
| --- | --- |
| `replaces` | Overture record ids of the buildings the model stands in for |
| `keep` | Ids of buildings that stay in the tiles. The model, if there is one, only adds to them |
| `look` | Style, wall and roof colour, ground floor or published height laid over kept buildings |
| `domes` | `[x, y, from, to, colour]`: a mapped drum that is really a dome |
| `street`, `front` | The street the entrance faces, or the direction itself as (east, north) |

Positions, outlines and most heights come from OpenStreetMap through Overture. Columns, clock faces, roof tiers, temple figures and window details are drawn by hand from general knowledge of each building, not measured.

Heights taken from other published sources:

- Parkview Square, 144 m: [Wikipedia](https://en.wikipedia.org/wiki/Parkview_Square)
- Victoria Theatre clock tower, 54 m: [National Heritage Board](https://www.roots.gov.sg/places/places-landing/places/national-monuments/victoria-theatre-and-concert-hall)
- The Pinnacle@Duxton, 156 m and sky gardens on the 26th and 50th storeys: [Wikipedia](https://en.wikipedia.org/wiki/The_Pinnacle@Duxton). The towers themselves are drawn at 143 m, from the HDB storey count.
- St Andrew's Cathedral spire, about 63 m: one travel blog only, so treat it as approximate.
- Old Hill Street Police Station, 927 windows: [Ministry of Digital Development and Information](https://www.mddi.gov.sg/who-we-are/ohsps/)

Mapped roof shapes `dome`, `onion` and `pyramidal` become solids of their own (`roofed` in `build.py`), so domes and spires elsewhere on the island show up too.
