# Bus interchanges

Rebuild with `python pipeline/city/interchanges.py`, after `buslanes.py`, `shelters.py`, `city/people.py`, `city/parked.py` and `city/fences.py`. It takes 20 seconds.

- **Recorded:** the outlines of the interchanges and terminals, from OpenStreetMap through Overture Maps (ODbL), and the road that buses drive in them (`public/bus`).
- **Estimates:** the bays. They stand in rows beside the buses' own road, nose to the road, only where the ground is clear of buildings, roofs, paths, trees, posts, fences, shelters and passing buses. A yard has up to 40. Buses wait in about six of ten. The asphalt on the islands and corners of a yard is an estimate too: it fills what lies between the bays and the buses' road, and leaves out buildings, paths and kerbs.
- **Where:** 13 interchanges and terminals with an open yard, such as Bukit Batok, Choa Chu Kang, Sembawang, Yio Chu Kang and Eunos.
- **How it is drawn:** the lines are those of the kerbside lots (`src/city/parked`), and the buses are the traffic's own models, so one interchange costs one draw call more.
- **Gaps:** interchanges inside a building are the halls of [the tunnels part](tunnels.md), which has their berths. Terminals that are only a point on the map have no bays. The waiting buses never leave.
