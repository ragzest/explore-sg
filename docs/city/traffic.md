# Moving traffic

Cars, taxis, vans, lorries, buses and motorcycles that keep to the real lanes, follow one another and wait at red lights.

- **Recorded:** road lines, directions and signed speed limits (Overture, from OpenStreetMap); lane markings, kerbs, stop lines and the position and facing of traffic lights (LTA). The items of this part are 9,817 places where traffic stops for a light, checked against five junctions in OpenStreetMap.
- **Measured from those:** each road is cut across every 8 m, and the space between the lines there gives the lanes. That worked for 80% of 4,745 km of public road. The rest have lanes about 3.4 m wide, side by side from the centre line.
- **Stop lines:** LTA's stop line type is missing at many junctions, so another solid line across the lanes, or the first crossing line, stands in for it there. A line counts only if a light within 32 m faces the traffic.
- **Made up:** every vehicle, its colour and its way through the city, how busy each class of road is, and the timing of the lights. The mix of vehicles is a guess, not a count.
- **How it runs:** `drive.ts` moves up to 90 vehicles within 350 m of a rider, or 180 on the map below 900 m; phones get 45% of that. Speed follows the intelligent driver model. Back wheels are towed by the front ones, so bends look natural. Vehicles also brake for the rider.
- **Files:** `lanes_x_y.bin` has one row for each edge of `public/data/nav/x_y.bin`, in the same order. Run `python pipeline/city/traffic.py` again after `pipeline/nav.py`.
- **Gaps:** no overtaking or lane changes away from junctions, no filter arrows, nobody gives way at junctions without lights, and buses do not call at stops. You can ride through a vehicle.
