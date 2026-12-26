# EV charging points

`pipeline/city/chargers.py`, drawn by `src/city/chargers`. LTA publishes charger locations only through DataMall, which needs an account key, so two open sources are used.

- **OpenStreetMap** charging stations in the open: 40, at their mapped position.
- **Overture places** (Shell Recharge listings from Uberall and AllThePlaces; the licence of each record is checked): 109. These points can be metres off, so each is moved to the nearest line of HDB's surveyed car park outlines, at most 30 m away.
- **HDB Car Parks Outlines**, data.gov.sg.
- **Left out:** 278 records inside a mapped building, mostly multi-storey car parks and malls, 12 tagged as indoors, 17 with no surveyed car park line within 30 m, 4 on a road and 3 that repeat a site.
- **Checked:** five mapped sites against the listings, within 300 m. That is a loose check: the two sources seldom hold the same site.
- **Made up:** two chargers per site, their look, the sign and the way they face.
- **Gaps:** most chargers in Singapore are run by operators that neither source lists.
- Sites on the drawn asphalt move to the nearest free spot: up to 5 m for a mapped one, 15 m for a listed one. 2 of 149 find none and are left out.
- **In HDB car parks:** 86 sites stand at the head of the nearest two painted lots that have room, facing them. A listed site may move up to 40 m for this, a mapped one 8 m. No charger stands on a painted lot, where cars are parked.

**Close up:** The screen and labels are made up. The pictures come from one sheet drawn in `src/city/sheet.ts`, shared by petrol stations, chargers, walkways and furniture.
