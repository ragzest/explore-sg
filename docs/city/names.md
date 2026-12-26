# Building names

7,598 names on the walls and over the doors of malls, hotels, offices, factories, schools, civic buildings and condominiums.

**Source.** OpenStreetMap building names, as they arrive in `public/data/tiles` through Overture Maps. Four malls without a name there get it from the places layer of Overture Maps, which has them inside the same outline: VivoCity, KAP Mall, Hougang Green and East Village. Factories and warehouses without a name there get that of a firm which the places layer has inside the outline, if its name says that it makes, stores, builds or repairs something. With six or more such firms in it, a building stays without a name. No name is made up.

**Which names.** Block, tower and unit numbers, tank numbers, site offices, substations and military sites are left out, and so are names mostly in another script, because the glyph sheet holds capitals, digits and punctuation only. Names longer than 36 letters are cut at a comma or dash, or left out. A name shared by many buildings, such as an industrial estate, appears once per 150 m, on the biggest.

**Where on the building.** This is a guess. Of all walls, the step picks one that is long enough, faces the nearest road and has nothing taller within 14 m in front of it. Condominium names go over the entrance floor, all others under the roof. A mall over 2,500 square metres shows its name on a second side. Letter height follows the building's height, and is larger on malls and hotels.

**Look.** One plain typeface and a few plain colours. No logos and no brand lettering.

**Check.** The step stops if six malls do not come out within 350 m of the MRT exits that LTA surveyed: Northpoint City (Yishun), Tampines Mall, Causeway Point (Woodlands), Westgate (Jurong East), Plaza Singapura (Dhoby Ghaut), VivoCity (HarbourFront).

**Run it again** after `build.py` or `terrain.py`, because the letters hang on the outlines and heights those write.

**Gaps.** Walls curved in short pieces get small letters or none.
