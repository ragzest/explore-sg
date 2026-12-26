# Licences and third-party notices

**The [MIT License](LICENSE) covers this project's own code and documentation. It does not cover the map data, scans, recordings, models, fonts and packages listed here.** Those belong to other people and keep their own terms, also inside a copy or fork of this repository.

This page explains the terms in plain words. It is not legal advice, and where it differs from a licence, the licence counts.

## What you have to do

| You want to | Do this |
| --- | --- |
| Use the code without the data | Keep the [LICENSE](LICENSE) file with it. A visible credit is not required, but welcome: "Based on [Explore SG](https://github.com/ragzest/explore-sg)" |
| Host the app, or a changed version | Keep the "© OpenStreetMap" link on the map and the **About the data** panel with every source in it. Both are part of the app |
| Publish a screenshot or video | Credit "Explore SG, © OpenStreetMap contributors", and name other sources that the picture leans on |
| Use the files in `public/data`, `public/city` or `public/bus` elsewhere | Credit the sources below. If you change them and publish the result, share your changed database under the ODbL too |
| Reuse the bird and insect recordings | Credit the recordist, link the licence, say what you changed, and keep the same licence |

Commercial use is allowed by every licence below, as long as you meet its terms.

## Which file has which terms

| Files | What they are | Terms |
| --- | --- | --- |
| `src`, `pipeline`, `tools`, `docs`, configuration | Code and text | [MIT](LICENSE), except for the files named below |
| `public/data`, `public/bus` | Map data made from OpenStreetMap and the other sources below | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) as a database, plus the credits of each source |
| `public/city/<part>` | Data of one part of the city | The licences in that folder's `manifest.json`. Where OpenStreetMap is among them, ODbL 1.0 as a database |
| `pipeline/unbridged.bin`, `pipeline/landmarks.json`, `src/engine/shapes.json`, `src/landing/skyline.json` | Small extracts of the same map data | ODbL 1.0 |
| `pipeline/tests/reference.json` | Extracts of official registers, used in tests | Singapore Open Data Licence |
| `public/city/sounds/{koel,koel1,hornbill,hornbill1,cicadas}.bin`, `pipeline/city/recordings/*.mp3` | Recordings of animals | CC BY-SA 3.0 or 4.0, one by one in [LICENCE.txt](pipeline/city/recordings/LICENCE.txt) |
| `public/city/people/{cast_0,cast_1,cast_2,cast_3,picture,rider}.bin` | People, made from MakeHuman | CC0 1.0 |
| `public/textures`, `src/city/trees/bark.webp`, `src/city/cover/litter.webp` | Some are scans from Poly Haven, the others are painted by our own scripts | CC0 1.0 for the scans, MIT for the rest |
| Other pictures in `src/city` | Painted by our own scripts | MIT |
| `public/brand` | The Explore SG logo | MIT. The lettering is drawn with Bricolage Grotesque |
| `docs/images` | Pictures of the app | MIT for our part. The map in them needs the OpenStreetMap credit |

Rights in the mixed map data that are ours to give are given under the ODbL 1.0. We cannot give rights that belong to the sources. Under the Singapore Open Data Licence in particular, someone who receives the data from us should get their own licence from the agency, free, at [data.gov.sg](https://data.gov.sg/open-data-licence).

The complete processed database is in this repository, and `pipeline` holds the method that made it. That is the copy the ODbL asks us to offer.

## Data

**OpenStreetMap, through Overture Maps.** © OpenStreetMap contributors, available under the [Open Database License](https://www.openstreetmap.org/copyright). Release 2026-12-16.0 of [Overture Maps](https://docs.overturemaps.org/attribution/), Overture Maps Foundation. Some building outlines in it come from Microsoft ML Buildings (ODbL), Google Open Buildings (CC BY 4.0) and Esri Community Maps (CC BY 4.0).

**Overture places.** Overture Maps Foundation, with records from Meta, Microsoft, Foursquare, Uberall and AllThePlaces, under [CDLA-Permissive-2.0](public/licences/CDLA-Permissive-2.0.txt), [Apache-2.0](public/licences/Apache-2.0.txt) or CC0, record by record. Changed here: selected, matched to buildings, shortened and moved to the kerb or a wall, and, for the search, the addresses that several records agree on.

**Singapore government data.** Contains information from datasets of HDB, LTA, NEA, NParks, SLA, STB, URA and, for the tests, the Hotels Licensing Board, NHB, the People's Association and SCDF, accessed in December 2026 from [data.gov.sg](https://data.gov.sg) and [LTA DataMall](https://datamall.lta.gov.sg), made available under the terms of the [Singapore Open Data Licence version 1.0](https://data.gov.sg/open-data-licence). Each dataset is named with a link in [docs/DATA.md](docs/DATA.md) and in the manifests. **No agency has checked, approved or endorsed this project.** The licence gives no rights in personal data, trademarks, patents or designs.

**Bus data** comes by way of [sgbusdata](https://github.com/cheeaun/sgbusdata). Its MIT licence covers its code only. The bus records are © Land Transport Authority. Lines that sgbusdata patched from OneMap or Citymapper are not used.

**Copernicus DEM.** Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30. [Terms](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf).

**Other data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)**, all changed here (cut out, resampled and summarised):

- [Open Buildings 2.5D Temporal](https://sites.research.google/gr/open-buildings/temporal/), Google Research
- [Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/), Meta and World Resources Institute. Source imagery © 2016 Vantor
- [WorldCover 10 m 2021 v200](https://esa-worldcover.org/en), © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium

**[HDB 3D model](https://github.com/ualsg/hdb3d-data)**, NUS Urban Analytics Lab, made from data of HDB, OpenStreetMap contributors and OneMap. Used only to link street codes to street names. The model itself is not in this repository. Its authors ask for this citation: Biljecki F (2020), Exploration of open data in Southeast Asia to generate 3D building models, [doi:10.5194/isprs-annals-vi-4-w1-2020-37-2020](https://doi.org/10.5194/isprs-annals-vi-4-w1-2020-37-2020).

## Scans, models and sounds

- **[Poly Haven](https://polyhaven.com), CC0 1.0:** Asphalt 01, Concrete Pavement, Painted Plaster Wall, Factory Brick, Bark Brown 02, Palm Tree Bark, Leafy Grass.
- **MakeHuman base assets, CC0 1.0:** bodies, skin, hair and clothes, MakeHuman team, from the npm package [ara3d-data](https://www.npmjs.com/package/ara3d-data).
- **Recordings, CC BY-SA:** Asian koel by Jappalang (3.0), oriental pied hornbill by Rushenb (4.0), cicadas by Amada44 (3.0), all from Wikimedia Commons. Links and changes are in [LICENCE.txt](pipeline/city/recordings/LICENCE.txt).

Photographs that the notes in `docs` link to were only looked at. They are not in this repository.

## Font and packages

- [Bricolage Grotesque](https://github.com/ateliertriay/bricolage), © 2022 The Bricolage Grotesque Project Authors, [SIL Open Font License 1.1](public/licences/OFL-1.1.txt).
- `public/textures/letters.webp` holds the shapes of letters from Inter, Liberation Serif and Carlito (all SIL Open Font License 1.1) and from WenQuanYi Zen Hei and FreeSerif (GPL with font exception), drawn by `pipeline/city/shopnames.py`. No font file is in the repository.
- three.js, React and earcut, and what they bring along. The build writes their notices to `dist/licences/packages.txt`, which goes out with the site.

## Names, brands and symbols

None of the licences here gives rights in a name, logo or trademark. Names of companies, bus services, stations and shops appear only to say what stands at a place. They belong to their owners, who have no part in this project.

**The Merlion** needs extra care. The Singapore Tourism Board states that it is protected under the Singapore Tourism Board Act, and that using the symbol or something like it can need permission. The app has a hand-made model of the statue in `src/engine/merlion.ts`. Our licence cannot give you that permission: read the [Board's conditions](https://www.stb.gov.sg/content/stb/en/assistance-and-licensing/other-assistance-resources-overview/STB-owned-Logos/STB-owned-Assets-Merlion-Symbol.html) before you reuse the model or sell something that shows it.

If you publish a changed version, please give it a name and logo of its own, so that people can tell the two apart.

## No warranty

The code comes "as is", as [LICENSE](LICENSE) says, and so does the data. Positions, heights and routes can be wrong, old or estimated. **Do not use it for navigation, on land, water or in the air, or for any decision where a mistake could hurt someone.**

## Something is missing or wrong

If your work is here without the right credit, or should not be here, please [open an issue](https://github.com/ragzest/explore-sg/issues/new?template=licence.yml). We put such reports first.
