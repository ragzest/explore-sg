# Playgrounds and courts

- **Sources:** playground and pitch outlines from OpenStreetMap through Overture Maps (ODbL). Playgrounds and fitness areas from [NParks Park Facilities](https://data.gov.sg/datasets/d_14d807e20158338fd578c2913953516e/view), Singapore Open Data Licence.
- **Recorded:** the outline of 1,696 playgrounds and 1,729 courts, the sport where OpenStreetMap has it, and the position of 153 more playgrounds and 339 fitness areas in parks.
- **Made up:** the equipment and its colours, the shape of the rubber floor on large playgrounds, benches and notices, hoops, nets, fences and court colours. Where NParks gives only a point, the floor is a circle of 13 m (playground) or 9 m (fitness area).
- **Method:** `pipeline/city/play.py` leaves out whatever lies on or under a building or on a road, takes walls, roads and courts out of the floors, then places equipment with room around it, clear of trunks, street furniture, walkway posts and every footpath. Climbing sets come in three sizes, by the area of the floor. An outline above 160 m² often holds lawn and paths too, so there the rubber floor lies only round the equipment (an estimate), inside the outline. A mapped pitch is split into as many courts of the official size as fit; lines shrink by up to 30% on small ones, and futsal courts more. A small pitch without a known sport gets a plain hard floor.
- **Dragons:** the two tiled dragon playgrounds, at Lorong 6 Toa Payoh and Ang Mo Kio Avenue 3, are modelled by hand. Their positions are mapped, their size and colours are estimates.
- **Checked:** five playgrounds that are in both sources, less than 40 m apart.
- **Gaps:** OpenStreetMap has far fewer playgrounds than there are. HDB publishes no list of them, nor of fitness corners between the blocks. Courts on roofs and in halls are not drawn. Trees may stand on a floor until the trees part is built again.
- **Order:** after trees, furniture, linkways, people and nav.
- **Picture:** `src/city/play/atlas.webp` is drawn by `paint.ts` and saved by `node tools/play-atlas.mjs`. Run that after a change to `paint.ts`.
