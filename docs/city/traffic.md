# Moving traffic

Cars, taxis, vans, box lorries, tippers, cement mixers, container lorries, lorries taking people to work, single and double-deck buses, motorcycles, delivery riders, police cars and ambulances that keep to the real lanes, follow one another and wait at red lights.

- **Recorded:** road lines, directions and signed speed limits (Overture, from OpenStreetMap); lane markings, kerbs, stop lines and the position and facing of traffic lights (LTA). The items of this part are 9,817 places where traffic stops for a light, checked against five junctions in OpenStreetMap.
- **Measured from those:** each road is cut across every 8 m, and the space between the lines there gives the lanes. That worked for 80% of 4,745 km of public road. The rest have lanes about 3.4 m wide, side by side from the centre line.
- **Stop lines:** LTA's stop line type is missing at many junctions, so another solid line across the lanes, or the first crossing line, stands in for it there. A line counts only if a light within 32 m faces the traffic.
- **Made up:** every vehicle, its colour and its way through the city, how busy each class of road is, and the timing of the lights.
- **The mix:** starts from [LTA's vehicle population](https://data.gov.sg/datasets/d_f8876e8c0959ba5bcfa2c40cf6d25dab/view), where February 2018 is the last month published (64% cars, 16% goods vehicles and buses, 15% motorcycles, 2% taxis). Taxis, buses and delivery riders are raised by guess, because they are out all day. The share of each kind of lorry is a guess.
- **Taxi colours:** each operator's main colour, in proportion to its [fleet in March 2026](https://www.thestar.com.my/aseanplus/aseanplus-news/2026/03/22/singapores-last-five-yellow-top-taxi-drivers-nearing-end-of-the-road). The split of 7,579 taxis between blue Comfort and yellow CityCab is a guess, and one colour stands for an operator that uses several.
- **Other colours:** green buses follow the common Singapore livery. Police and ambulance markings are simplified and carry no crests, delivery boxes carry no brands, and there is no lettering besides number plates.
- **How it runs:** `drive.ts` moves up to 90 vehicles within 350 m of a rider, or 180 on the map below 900 m; phones get 45% of that. Speed follows the intelligent driver model. Back wheels are towed by the front ones, so bends look natural. Vehicles also brake for the rider, and for people listed in `afoot` in `standing.ts`.
- **Joining lanes:** where two lanes become one, the vehicle nearer to that spot goes first.
- **Close up:** the nearest 15 vehicles have rounded bodies, spoked wheels that turn, door gaps, lamps and paint that reflects the sky. Number plates look like Singapore's, but the last letter is always wrong for the number, so none can belong to a real car.
- **Files:** `lanes_x_y.bin` has one row for each edge of `public/data/nav/x_y.bin`, in the same order. Run `python pipeline/city/traffic.py` again after `pipeline/nav.py`.
- **Gaps:** no overtaking or lane changes away from junctions, no filter arrows, nobody gives way at junctions without lights, and buses do not call at stops. You can ride through a vehicle.
