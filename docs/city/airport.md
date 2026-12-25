# Airports

Changi and Seletar: 217 parked aircraft, 662 ground vehicles, 167 jet bridge tunnels, 4 runways, 11 moving aircraft, and the painted lines and lamps.

**Source.** OpenStreetMap through Overture's `infrastructure` layer: runways, taxiways, aprons with their stand numbers, gates and jet bridges. Grass comes from its `land_use` layer.

**Recorded:** the outline and number of each stand, gates, runway ends and widths, taxiway centre lines, and 58 jet bridges, all at Terminals 1 to 4.

**Worked out from the outline.** A stand is drawn wide at the back for the wings and narrow at the front for the nose, and both sides mirror each other. The aircraft faces along the axis that mirrors the outline best, towards the gate. The largest type that fits the width and length is parked there.

**Made up:**

- Which stands are taken (84% at gates, 50% elsewhere), the aircraft, and their colours. No airline names or logos.
- Aircraft on aprons without marked stands, such as all of Seletar. They stand in rows.
- The moving aircraft. At Changi one lands every 165 seconds on each of the two mapped civil runways, always towards the north. It taxis past the terminals to the other runway and takes off again. One small jet does rounds at Seletar. They follow the mapped taxiways, but the timetable, the route choice, the speeds and the 3 degree approach are not from real flights. They never come closer than 200 m to each other. They drive past the stands and do not park.
- All ground vehicles. They stand where such vehicles work: loading on the right side, fuel under the right wing, tug at the nose.
- Bridges at gates without a mapped one, the slope of every bridge, and the 5.2 m floor of the lounges.
- Lines and lamps. They follow the international standard, ICAO Annex 14: a stop line 90 m from the runway centre, runway edge lamps every 60 m, centre lamps every 30 m. The mapped data has none of them.

**Replaces** 179 mapped "buildings" on aprons and taxiways. They are aircraft and jet bridges that were traced as buildings from aerial pictures.

**Left out on purpose.** The two air bases that share the runways stay as the base map draws them. Nothing is added there, except the surface of runway 02R/20L, which is openly mapped.

**Check.** The reference point of Changi in Singapore's Aeronautical Information Publication, Seletar in OurAirports, and Changi Airport MRT station from LTA. Runway ends agree with OurAirports, see the pull request.

**Gaps.**

- Runway 02L/20R has a displaced threshold in the north, which is not drawn.
- The grass strip at Seletar is not marked.
- Bicycles and cars cannot tell that an aircraft is solid.
- Stand numbers are not painted.

**Run it again** after `build.py`, because it looks up which mapped buildings to replace.
