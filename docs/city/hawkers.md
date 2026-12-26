# Hawker centres and markets

`pipeline/city/hawkers.py`, drawn by `src/city/hawkers`. The picture with signs, kitchens, dishes and produce is painted by `pipeline/hawkerart.py`.

- **Sources:** NEA's register of hawker centres (place, name, cooked food stalls), NEA's List of Government Markets Hawker Centres (market stalls), NEA's List of Licensed Eating Establishments (stall numbers such as 02-71, which tell the floor), and the building outlines of the base map.
- **Recorded:** where each centre is, its name, its outline, and how many stalls it has. 109 halls of 100 centres, and five more on an upper floor of a building that stays as it is. Centres under construction are left out.
- **Checked:** against food centres and markets named in OpenStreetMap, each within 60 m.
- **Laid out by rule:** nobody publishes where the stalls are. The hall is split between market and cooked food by what the registered stalls need, with the cooked food nearer the road. Stalls stand back to back in as few islands as hold them all, tables fill the space between, and nothing overlaps. In 15 halls the outline is too small or crooked for the last few stalls, and `hawkers.py` prints which.
- **Tables in the open** stand in the courtyard of Newton, clear of trees, paths and bins. Their number, places and parasols are made up. Other centres may have some too, but are not drawn with them.
- **People** at the nearest tables, counters and queues are made up, at most 78 at the food stalls and 50 in the market. They are drawn by the part [people](people.md).
- **Made up:** what each stall sells and its sign (common dishes, no real stall names), which stalls are shut, colours, roof shape, fans, lamps, the people behind the counters and in the queues. The letters on the front are plain, not the centre's real sign.
- **Tables:** three halls in five have long tables with fixed stools, the others round ones. One stall in five is shut. Both shares, the air ducts over the stalls of high halls and the tray return signs follow photos of a few centres, and which hall has what is made up.
- **Upper floor:** where the map gives a height for two storeys and nothing else is known, the ground floor is open and the upper one is a closed wall with windows.
- **Centres on several floors:** 21 have open upper floors or closed ones by what is published about them. Where the register only says that the food is upstairs and the centre has a market too, the market is drawn on the ground floor, which is our reading. Only the stalls on the ground floor are laid out one by one. Upstairs shows a row of stalls along the edge, which is made up.

  | Centre | From the ground up | Known from |
  | --- | --- | --- |
  | Tiong Bahru | market, food | Time Out; its courtyard is on the map |
  | Geylang Serai | market, food | MyGuide Singapore; Time Out puts the food upstairs too |
  | Hougang Avenue 1 Block 105 | market, food, 2 car park decks | Time Out, sethlui.com; 4 floors and a car park in HDB's register |
  | Taman Jurong | market, 2 of food, 2 car park decks | ourneighbourhood.jrtc.org.sg (3 floors of stalls, 2 of parking); which car park is where is a guess, and so is the height |
  | Amoy Street | food, food | Wikipedia, stall numbers #01 and #02; the height is a guess |
  | Berseh | food, food | stall numbers #01 and #02 |
  | Golden Mile | food, 2 closed floors with the army market | Roots, johorkaki; half of the stalls are in the basement, a guess |
  | Tekka | market and food, closed floor with shops | Wikipedia; 2 floors in HDB's register |
  | Toa Payoh Lorong 1 Block 127 | market, food | johorkaki; stall numbers 02 |
  | Holland Drive 44, Mei Chin Road 159, Tanjong Pagar Plaza 6, Circuit Road 80 | market, food | stall numbers 02; the market below is our reading |
  | Dunman | food, food | stall numbers 01 and 02 |
  | Pasir Ris Central | food, food | Coconuts Singapore; the height is a guess |
  | Yishun Park | food, 2 car park decks | sgfoodfeed.blogspot.sg |
  | Ci Yuan, Bukit Panjang | food, closed floors | stall numbers 01 |
  | Margaret Drive | food, food | sethlui.com; stall numbers 01 and 02 |
  | Senja | food, food | Time Out and Mothership call it two storeys; that both have stalls is our reading |
  | Holland Village | market and food, closed floor | stall numbers 01 |
- **Food upstairs in a building that stays:** Chinatown Complex (Roots: food on the second level, shops on the ground, market in the basement), Shunfu Mart, Bukit Merah Central and Hong Lim (stall numbers 02) and Fernvale (third floor, opening speech on pmo.gov.sg). `uppers()` hangs an open corridor with lit stalls on their walls, 1.1 m deep, but not over a road or where another building stands. The corridor and the row of stalls are made up. Hong Lim also has stalls on the ground floor, which shows as ordinary shops.
- **Two more are upstairs:** Anchorvale Village (Time Out: level 2) and Kampung Admiralty (Wikipedia: level 2). Their corridor is only as long as their stalls need.
- **On the ground floor of a larger building:** Albert Centre (sethlui.com: level 1), People's Park (Roots: first level; stall numbers 01) and Jalan Kukoh (stall numbers 01). `GROUND` opens the wall nearest the registered place, as long as the stalls need, where the floor is less than 1.8 m above the pavement and nothing stands in the way. Which wall is open is a guess. Steps lead up where there is room.
- **Nine newer centres**, where the addresses of their stalls in Overture Places give the floor (#01, #02, #03): upstairs at Market Street (floors 2 and 3, also Mothership), One Punggol, Punggol Coast and Buangkok; on the ground floor at Marsiling Mall, Our Tampines Hub, Bukit Canberra and Woodleigh Village. Their front is as long as the stalls need, and which wall it is on is a guess.
- **East Coast Lagoon** is a village of small roofs (Roots). `HUTS` makes each outline of more than 30 m² within 75 m a hall of its own: stalls under the two large ones, tables under the others. The height of 5.4 m is a guess.
- **On a slope** the floor follows the land and the roof stays level.

## How it runs

- All roofs are one mesh that is always there. Within 300 m the inside of a hall is drawn and the dark core that stands for it folds away; within 90 m come stools, crockery, glass cases, fans and lamps, for whatever is less than 18 m from the edge.
- One material, which petrol stations use as well, and one picture. At most 60,000 triangles for the largest hall, and usually half of that.
- `src/tests/hawkers.test.ts` holds those limits and checks that everything stands inside its hall.
- People at the stalls are `guests` of the people part.
- Run `hawkers.py` again after the building tiles change, and then `names.py`, which leaves the name on these buildings to this part.

## Gaps

- Bukit Batok West keeps the painted front of the base map: the floor of its building is more than 1.3 m above the pavement on every side.
- East Coast Lagoon has room for about 26 of its 63 stalls under the roofs on the map.
- Upper floors have no stairs outside, no diners and no parked cars.
- Riders cannot go in: the mapped outline still counts as solid.
