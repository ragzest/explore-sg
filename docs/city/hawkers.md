# Hawker centres and markets

`pipeline/city/hawkers.py`, drawn by `src/city/hawkers`. The picture with signs, kitchens, dishes and produce is painted by `pipeline/hawkerart.py`.

- **Sources:** NEA's register of hawker centres (place, name, cooked food stalls), NEA's List of Government Markets Hawker Centres (market stalls), and the building outlines of the base map.
- **Recorded:** where each centre is, its name, its outline, and how many stalls it has. 97 halls of 88 centres. Centres under construction are left out.
- **Checked:** against food centres and markets named in OpenStreetMap, each within 60 m.
- **Laid out by rule:** nobody publishes where the stalls are. The hall is split between market and cooked food by what the registered stalls need, with the cooked food nearer the road. Stalls stand back to back in as few islands as hold them all, tables fill the space between, and nothing overlaps. In 15 halls the outline is too small or crooked for the last few stalls, and `hawkers.py` prints which.
- **People** at the nearest tables, counters and queues are made up, at most 78 at a time. They are drawn by the part [people](people.md).
- **Made up:** what each stall sells and its sign (common dishes, no real stall names), which stalls are shut, colours, roof shape, fans, lamps, the people behind the counters and in the queues. The letters on the front are plain, not the centre's real sign.
- **Upper floor:** where HDB records two storeys, the ground floor is open and the upper one is a closed wall with windows.
- **On a slope** the floor follows the land and the roof stays level.

## How it runs

- All roofs are one mesh that is always there. Within 300 m the inside of a hall is drawn and the dark core that stands for it folds away; within 90 m come stools, crockery, glass cases, fans and lamps.
- One material, which petrol stations use as well, and one picture. At most 60,000 triangles for the largest hall, and usually half of that.
- `src/tests/hawkers.test.ts` holds those limits and checks that everything stands inside its hall.
- People at the stalls are `guests` of the people part.
- Run `hawkers.py` again after the building tiles change, and then `names.py`, which leaves the name on these buildings to this part.

## Gaps

- 25 centres are inside larger buildings or on upper floors, such as Tekka, Chinatown Complex, Albert Centre and Tiong Bahru. They keep the painted front of the base map.
- Newton's tables in the open courtyard are missing.
- Riders cannot go in: the mapped outline still counts as solid.
