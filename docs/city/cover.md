# Ground cover

Grass, trees and bare soil on land that the map leaves blank, such as Marina East, the ground west of Changi Airport and Tuas.

`pipeline/city/cover.py` reads one window of the [ESA WorldCover 2021 v200](https://esa-worldcover.org/en) map (CC BY 4.0, 10 m cells, from Sentinel-1 and Sentinel-2 pictures of 2021) and writes `public/city/cover/cover.webp`, 423 KB. The window is kept in the git-ignored `data/raw/worldcover.npy`.

- Each pixel is 20 m. Red is the share of grass, shrubs, crops and wetland, green trees and mangrove, blue bare soil. What is left is built up and keeps the paving.
- Only plain land is coloured. Where OpenStreetMap has a park, a forest, water, an estate or another area, that is drawn as before.
- The picture also holds parks, lawns, golf courses and airfields. There it does not colour the ground, but hides the trees that the base map scatters over them, where a cell is at least 75% open ground and under 15% trees. Those trees show only beyond the 1.5 km reach of the `trees` part.
- Of the 253 km² of blank land, 15% is grass, 25% trees and 8% bare soil.
- `src/city/cover/index.ts` only loads the picture. The ground shader reads it (`coverAt()` in `src/engine/materials.ts`), so it costs no draw calls or triangles.

## Measured and estimated

Measured: which kind of ground lies where, in 2021. Estimated: the look of the grass and soil, and the exact edges, which are broken up with noise because a cell is far coarser than a street view.

## Gaps

- Land cleared, built on or planted since 2021 is not shown.
- Low grass between buildings is often classed as built up.
- Johor and Batam are not coloured.
