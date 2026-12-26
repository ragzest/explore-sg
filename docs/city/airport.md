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

**Terminals.** `pipeline/city/terminals.py` replaces the mapped boxes of Terminals 1 to 4, which were all 30 m tall with one flat roof.

- *Recorded:* the outlines (OpenStreetMap), the roads and decks that pass through them, and these sizes: Terminal 3 is 25 m tall ([SOM](https://www.som.com/project/changi-international-airport-terminal-3)) with 916 skylights of 12.5 m² ([TYLin](https://www.tylin.com/node/132)), Terminal 4 is 25 m tall with a skylit gallery of 300 by 18 m ([Archinect](https://archinect.com/GreenA/project/changi-airport-terminal-4)), Terminal 1 has a 204 m canopy over its kerb, a glass front 12 m high and a glazed ridge on its roof ([TravelDaily](https://www.traveldailynews.asia/asia-pacific/changi-airport-terminal-1-tropical-city/)).
- *Measured from space:* the other heights, 16 to 24 m, rounded from Google Open Buildings 2.5D Temporal (2023, CC BY 4.0). Piers read 15 to 20 m there. Large flat roofs and corner blocks read unevenly, so those can be several metres out.
- *Worked out:* each outline is cut into halls, corner blocks, links and piers. Where a road runs below, the building starts 5.6 m up on columns. Over a kerb on a deck only the roof is left. Walls near aircraft stands get service bays and a long window for the gate lounges, walls towards the city get glass or panels.
- *Read off photographs*, listed below: the older wings of Terminals 1 and 2 with bands of grey panels, dark windows between them and a green or blue stripe under the coping. The red letters "SINGAPORE CHANGI AIRPORT" on the roof between gates C3 and B10. The open grille around Terminal 3's roof, its trusses and dark ends. The roof over Terminal 4's kerb (its outline is mapped) and the wall of plants with the name beside it. The bent glass roofs over the kerb of Terminal 2. Positions follow gate numbers and mapped outlines, sizes are by eye and can be a few metres out.
- *Uncertain:* the glass roofs of Terminal 2 are on a photo from before its expansion of 2023. No later photo was found. The photos of Terminal 1's kerb are older than its renewal of 2012, so they were not used.
- *Made up:* the pattern of posts, doors and windows elsewhere, the slope of the metal roofs, the exact places of skylights, ridges and the gallery, plant on the roofs, and where the names of Terminals 1, 2 and 3 stand.
- *Photographs, Wikimedia Commons, used only to look at:* [airside at gate B10](https://commons.wikimedia.org/wiki/File:Singapore_Changi_Airport_Airside.jpg) (Tzydurianman, CC0), [Terminal 1](https://commons.wikimedia.org/wiki/File:Changi_Airport_Terminal_1.jpg) (Nigos, CC BY-SA 4.0), [Terminal 2 kerb](https://commons.wikimedia.org/wiki/File:Changi_Airport,_Terminal_2,_Departure_Driveway.JPG) (Terence Ong, CC BY 2.5), [Terminal 3 kerb](https://commons.wikimedia.org/wiki/File:Changi_Airport_Terminal_3_Departure_Kerbside.jpg) (Cagccwiki, CC BY-SA 3.0), [Terminal 4 impression](https://commons.wikimedia.org/wiki/File:Artists_impression_of_the_driveway_to_Terminal_4_departure_kerbside_at_Changi_Airport.jpg) (Changi Airport Group, CC BY 3.0), [Terminal 4 wall](https://commons.wikimedia.org/wiki/File:Singapore_Changi_Airport_Terminal_4,_exterior_wall_logo_1.jpg) (JuneAugust, CC BY-SA 4.0).
- Jewel and the tower belong to the landmarks. The forecourt between Terminal 1 and Jewel stays open.
- Bicycles and cars still treat the mapped outline as solid.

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
