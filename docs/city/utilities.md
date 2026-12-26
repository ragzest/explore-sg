# Substations, telecom masts and floodlights

`pipeline/city/utilities.py`, drawn by `src/city/utilities`. Source: OpenStreetMap, through Overture Maps (ODbL).

- **Recorded:** the outline of 589 small electricity substations (14 to 700 m²), and the position of 34 telecom masts and 29 floodlight towers. 612 plain boxes of the base map are replaced.
- **Made up:** one storey of 4.1 m, louvred doors on the wall that faces the road, wall colours, and usual heights where none is mapped: 35 m for a mast, 25 m for a floodlight.
- **Checked:** ten substations against URA's Master Plan 2025 plots zoned as utility, each within 60 m. Only 16% of all substations lie within 30 m of such a plot. Most stand on housing or industrial plots that URA does not zone separately, so the check covers a part of them.
- **No pylons:** every power tower and nearly every overhead line in the map data around Singapore stands in Johor. The one short line mapped here (83 m) is left out.
- **Left out:** 29 masts and lights on top of buildings, 159 substations without a small outline (large ones stay ordinary buildings), 33 without a building (in the open or below ground), 33 inside a larger building.
- **In a lane:** 11 substations stand in a drawn lane with no clear place within 5 m, so they are left out, and their plain box too. One moved aside.

**Close up:** the steel doors, warning signs, vents, rain pipes and streaks on the walls are made up after photos of real ones, and use the sheet in `src/city/sheet.ts`.
