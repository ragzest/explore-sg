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

**Seletar's control tower.** It stands where the aerodrome chart in Singapore's Aeronautical Information Publication (AIP, chart AD-2-WSSL-ADC-1) draws it, laid on the mapped building. That can be some 3 m out. The Civil Aviation Authority gives a height of 32 m above the sea, about 23 m above the ground. The glass all around is real, the rest of the shape is made up. The beacon flashes white and green in turn, every 2.5 seconds, as the chart says. The Changi tower belongs to the landmarks.

**Displaced threshold.** Aircraft may not touch down on the first 740 m of runway 20R (AIP AD 2.12). Arrows mark that part.

**Check against the AIP of 24 December 2026.** It is copyrighted, so nothing is copied from its stand tables. They were only used to compare:

- Runway ends lie 1 to 17 m from the published ones, nearly all of it along the runway.
- 67 stands from all aprons were compared. 64 published points lie on or within 12 m of a mapped stand of the same place, and the centre line is typically 2 m off, at most 8 m for nine in ten.
- The published point is near the middle of the aircraft, judging by a dozen aircraft that were traced from aerial pictures. At gates the aircraft here stand 2 to 10 m closer to the building than the traced ones. Elsewhere they were up to 20 m too far forward, so they now stand in the middle of the stand.
- Stand 514 faces the wrong way or has an odd outline. Its published point lies 25 m beside the centre line here.

**Gaps.**

- Seletar has official stands too, but they are not in OpenStreetMap, so its rows are made up.
- The grass strip at Seletar is not marked.
- Bicycles and cars cannot tell that an aircraft is solid.
- Stand numbers are not painted.

**Run it again** after `build.py`, because it looks up which mapped buildings to replace.
