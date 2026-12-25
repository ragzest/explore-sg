# Building sites

Towers under construction, with cranes, safety nets and hoardings, on the plots that are mapped as construction sites.
Before this part, 2,843 planned buildings, or parts of them, were drawn as if they were finished.

**Sources.**

- OpenStreetMap plots tagged `landuse=construction`, through the `land_use` layer of Overture Maps. Plots last edited before 2022 are left out, because the work is probably done.
- URA Sale Sites on data.gov.sg: when each plot was sold.

**Recorded:** which plots are building sites and their edges, and the outlines and planned heights in the building map.

**Made up:**

- **How far each building is.** Nobody publishes this. In order of preference:
  1. The stage the builder reports, turned into a share, for the three projects in `KNOWN` in `sites.py`.
  2. The time since the land sale: the frame starts after 26 months and tops out after 50.
  3. Otherwise, which includes nearly all HDB projects, a share between 30 and 90 percent that depends on the name.
- Cranes, nets, wall panels, colours and safety boards. No builder's name is shown.
- Hoardings follow the edge of the plot, and are left open where a road, on the network or as drawn, or a standing building is in the way.

**Not replaced:** HDB blocks with a record in HDB's register, schools, sheds and heritage buildings inside a plot. Plots over 20 hectares, such as reclaimed land and airfields, get no hoarding.

**Check.** Five plots must have items within 120 m of the same plot in URA's own record: Zyon Grand, Promenade Peak, One Marina Gardens, Penrith and Skye at Holland. URA's record gives the sale date, but no position is taken from it.

**Distances.** Full detail to 280 m, simpler frames to 1 km, only cranes to 3 km. The dark cores of the frames are always there, in pieces of 6 km, so unfinished towers stay on the skyline. While travelling, pieces further than 8 km away are left out, also by boat.

**Run it again** after `build.py`, because it looks up which mapped buildings to replace. Then run `names.py`, which takes name signs off buildings that are not there yet.
