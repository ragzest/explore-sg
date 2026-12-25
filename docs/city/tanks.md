# Storage tanks

2,017 tanks, silos, water tanks and cooling towers, mostly at the refineries and depots on Jurong Island, Pulau Bukom and Pulau Sebarok.

**Source.** OpenStreetMap, through the `infrastructure` layer of Overture Maps: storage tanks, gasometers, silos, water towers and cooling towers. Only round outlines between 2.5 and 110 m wide, on land in Singapore. A tank mapped twice counts once.

**Recorded:** the position, and the width, taken from the area of the outline.

**Made up:**

- Height, from the width: 1.5 times the width for tanks under 8 m wide, otherwise 10 to 22 m, growing slowly. Silos, cooling towers and water tanks have rules of their own in `height()`.
- Roof: open with a floating deck from 30 m wide, a shallow cone below that. Common practice, not a record.
- Colours and stairs.

**Replaces** 1,634 mapped buildings with the same outline, which were drawn as round offices and sheds.

**Check.** Tanks must stand within 200 m of Pulau Bukom, Pulau Ular and Pulau Sebarok as named in SLA's National Map.

**Gaps.**

- Tanks tagged `gasometer` are drawn as ordinary tanks. Some may be round pressure vessels.
- Covered reservoirs, chimneys, flares and pipelines are not drawn. Chimneys and flares do not reach this Overture layer.
- Beyond 2.8 km nothing stands there.

**Run it again** after `build.py`, because it looks up which mapped buildings to replace.
