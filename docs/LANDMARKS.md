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

`python pipeline/shapes.py` writes `src/engine/shapes.json`: the twelve trees of the Supertree Grove, the line of the OCBC Skyway, the floors of the Flyer's terminal, and `gone`, points inside mapped buildings that are not drawn because a model stands there. Run it again when `data/raw` changes. All of it comes from OpenStreetMap through Overture.

Heights taken from other published sources:

- Supertree Grove (`src/engine/gardens.ts`): tree heights as mapped, 36 to 50 m. Skyway 22 m up and 128 m long: [OCBC](https://www.ocbc.com/group/media/release/2012/ocbc-gardens-by-the-bay-skyway). Branches, plants and crown widths are by eye. The plants are pictures painted by `src/engine/foliage.ts`. The three trees each of the Golden and Silver Gardens are not drawn yet.
- Singapore Flyer (`src/engine/flyer.ts`): 165 m, 28 capsules: [Wikipedia](https://en.wikipedia.org/wiki/Singapore_Flyer). Ladder-like rim held by cables: [Arup](https://www.arup.com/projects/singapore_flyer). Legs, capsule size and the garden are by eye. It turns once in five minutes, faster than the real one.
- ArtScience Museum (`src/engine/icons.ts`), ten fingers, the tallest 60 m, on ten columns and a lattice: [ICE](https://www.ice.org.uk/what-is-civil-engineering/what-do-civil-engineers-do/artscience-museum). Arup gives 62 m. Direction and height of each finger were read by eye off two photographs, one from the west ([Commons](https://commons.wikimedia.org/wiki/File:2016_Singapur,_Downtown_Core,_Marina_Bay_Sands_i_ArtScience_Museum_(06).jpg)) and one from the north ([Commons](https://commons.wikimedia.org/wiki/File:Singapore_(SG),_ArtScience_Museum_and_Marina_Bay_Sands_Hotel_--_2019_--_4679.jpg)): tallest in the north, low towards the bay. An earlier version had the tall side in the south, taken from satellite heights; the photographs show that was wrong. All fingers are cut from one bowl of 50 m radius, which is an estimate.
- Jewel (`src/engine/icons.ts`): outline and 37 m height as mapped. The ends of link bridges in the outline are smoothed away. The opening is a little south of the middle: [Architectural Record](https://architecturalrecord.com/articles/14153-jewel-changi-airport-by-safdie-architects), which also counts about 9,000 triangular panes; the model has about 3,300. How far south, the tint of the glass, the waterfall, the terraces and what grows on them are by eye.
- Marina Bay Sands (`src/engine/sands.ts`), 55 hotel floors: [Architect Magazine](https://www.architectmagazine.com/?p=120880). 340 m deck with a 66 m overhang and two slabs per tower: [Wikipedia](https://en.wikipedia.org/wiki/Marina_Bay_Sands). The outlines are mapped. How far each slab leans at each height, the room grid, lit rooms, balcony plants and roof garden layout are drawn by eye. So are the louvres, canopies and names on Bayfront Avenue (`src/engine/bayfront.ts`); the outlines of the two glass halls between the towers are mapped, their heights are estimates. Some sources count 57 storeys.
- The Shoppes, its three halls, the Crystal Pavilion and Apple's dome (`src/engine/shoppes.ts`): outlines, heights and the slope of the stepped roofs as mapped. The dome is 30 m across and 17 m high with 10 ribs: [Dezeen](https://www.dezeen.com/2020/09/09/apple-marina-bay-sands-store-spherical-singapore-foster-partners/). The glass vault, window bars, facets and what is inside are by eye.
- Flower Dome, Cloud Forest, Esplanade and National Stadium (`src/engine/domes.ts`): outlines and heights as mapped, except the stadium's height, which is by eye. Arched outer ribs and the 35 m waterfall: [Archinect](https://archinect.com/WilkinsonEyre/project/cooled-conservatories-gardens-by-the-bay). Stadium 310 m across: [Indesign Live](https://www.indesignlive.com/projects/newnationalstadium). Esplanade has fewer and larger sunshades here than the real one, which has thousands. The stadium's moving roof runs north-east to south-west by eye, since its pitch is not mapped.
- The Fullerton Hotel (`src/engine/fullerton.ts`): outline and heights mapped (OpenStreetMap). The Doric columns, ground floor courses and windows are laid out by eye.
- Names on landmarks (`src/engine/lettering.ts`) are plain lettering, not the real signs.
- Merlion (`src/engine/merlion.ts`), 8.6 m: [Wikipedia](https://en.wikipedia.org/wiki/Merlion_Park). It faces east: [National Library Board](https://eresources.nlb.gov.sg/infopedia/articles/SIP_938_2004-12-27.html). It is drawn at its true size. The sculpture, plinth and water jet are by eye; the jet reaches 15 m, a figure seen only on a video page. The two shops beside it have mapped outlines and no mapped height: one storey is a guess.
- Civilian War Memorial, the Cenotaph, Cavenagh, Anderson and Elgin Bridge (`src/engine/civic.ts`): plinths, lines of the bridges and their road as mapped. Memorial 68 m: [National Heritage Board](https://www.roots.gov.sg/Collection-Landing/listing/1192706); other sources say 61 to 70 m. Cenotaph about 60 feet, with a sarcophagus on top: [National Heritage Board](https://www.roots.gov.sg/muse/articles/monument-focus-the-cenotaph). Pylons, stay bars, trusses, arches and lamps, and their heights, are by eye after photographs on Wikimedia Commons, which are not in the repository. Cavenagh Bridge rises more in the middle than the real one, so that the boats in the app pass below it.
- Parkview Square, 144 m: [Wikipedia](https://en.wikipedia.org/wiki/Parkview_Square)
- Victoria Theatre clock tower, 54 m: [National Heritage Board](https://www.roots.gov.sg/places/places-landing/places/national-monuments/victoria-theatre-and-concert-hall)
- The Pinnacle@Duxton, 156 m and sky gardens on the 26th and 50th storeys: [Wikipedia](https://en.wikipedia.org/wiki/The_Pinnacle@Duxton). The towers themselves are drawn at 143 m, from the HDB storey count.
- St Andrew's Cathedral spire, about 63 m: one travel blog only, so treat it as approximate.
- Old Hill Street Police Station, 927 windows: [Ministry of Digital Development and Information](https://www.mddi.gov.sg/who-we-are/ohsps/)

Mapped roof shapes `dome`, `onion` and `pyramidal` become solids of their own (`roofed` in `build.py`), so domes and spires elsewhere on the island show up too.
