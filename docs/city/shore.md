# Beaches and sea walls

- **Sources:** [NParks coastal habitat map](https://data.gov.sg/datasets/d_18bcfe0a1b8c77f9b4493cef72ffd717/view), Singapore Open Data Licence. Outlines are the ones the map already draws, from OpenStreetMap through Overture, ODbL.
- **Method:** the coast and the banks of lakes over 30 m wide are walked in 9 m steps. Each step takes the nearest surveyed edge within 22 m: rock bund, natural rock, beach or mangrove. Sandflats, mudflats and coastal vegetation lie beside an edge, so they only count when nothing else is near. A step next to drawn sand is a beach.
- **Beaches are not drawn twice.** The sand is still the painted ground. This part adds only wet sand and foam on top.
- **Made up:** each rock, the heights, foam, and reeds on reservoir banks. Where the survey has no edge, the coast is drawn as a sea wall. The Marina Reservoir and Sentosa Cove get a railed promenade all the way round, which is an estimate.
- **Mangrove and mud** have no edge here on purpose. The trees belong to the tree part.
- **Canals:** both sides of every canal and drain that is mapped with its width get a low concrete wall, a sloping side and a green railing, broken where a road or path crosses. Where the canal runs is recorded; the wall and railing are estimates. Tidal creeks beside mangrove are left natural. The water lies about at street level, not metres below it, because the ground cannot be cut yet.
- **Breakwaters and tidal gates:** breakwaters that are mapped as a line, such as those off Changi, become rock mounds. The tidal gates at Jurong and Pandan stand where they are mapped, but the piers, gates and hoists are a general model, not a survey.
- **Gaps:** gates of the other dams, whose place on the dam is not mapped, drains that are mapped only as a line, and the coasts of Johor and Batam.
- **Look:** `src/city/shore/index.ts`. Every corner follows the ground, and nothing is drawn below sea level, because the sea hides nothing.
