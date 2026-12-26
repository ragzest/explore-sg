# Petrol stations

`pipeline/city/petrol.py`, drawn by `src/city/petrol`.

- **Sources:** OpenStreetMap buildings (ODbL) and Overture places (each record's own licence is checked: CDLA-Permissive-2.0, CC0 or Apache-2.0).
- **Recorded:** the position and outline of 177 canopies, and their brand. 153 brands come from the OpenStreetMap name, 16 from a places point within 45 m of an unnamed mapped roof, 7 from a places point that lies on a plain building of the size and shape of a canopy (400 to 1,000 m², close to a rectangle), and one from Shell's own listing, which contradicts the map. A places point alone never puts a station on the map, because the points can be tens of metres off.
- **Checked:** OpenStreetMap stations across the island against the places layer, each within 100 m.
- **Made up:** canopy height (4.9 m clear), columns, the pump layout, the shop where none is mapped, the price sign's place on the verge, and the forecourt, which is the canopy plus 5 m without the road. Pump islands run along the nearest road in rows 7.6 m apart, inside the real outline. No prices are shown, because none are recorded.
- **Cars at the pumps:** made up. A car fills up at just under half of the places that are under the canopy and off the lanes. The traffic part draws them.
- **Brands:** colours and plain names only, no logos.
- **Gaps:** three stations in Shell's listing are left out because the map is unclear there (Serangoon North Avenue 5, Changi Road, Tampines Avenue 2). More than 30 places points in Singapore have no mapped canopy near them, so those stations, and any that neither source names, are missing. Bicycles and cars still treat the old outline as solid.

`src/city/build.ts` collects small shapes into one mesh per block. Each shape stands on the ground of its own anchor, so a canopy stays level on a slope while the pumps under it touch the ground. `pipeline/city/mapped.py` reads OpenStreetMap layers and the outlines on the base map. Other parts can use both.

Pumps, price signs and shops keep off the lanes that run through a station (708 pumps remain). Five canopies have their middle above a lane, which is right: cars drive under them.

**Close up:** The tall sign with its list of fuels and services, the banners, the pump faces, hoses, lamps, the shop's shelves and the things outside it (ice chest, gas bottles, tyre air) are made up too, and the same at every station. The pictures come from one sheet drawn in `src/city/sheet.ts`, shared by petrol stations, chargers, walkways and furniture.
