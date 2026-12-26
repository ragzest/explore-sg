# Street furniture

`pipeline/city/furniture.py`, drawn by `src/city/furniture`. Official registers come first. An OpenStreetMap record of the same thing close by is dropped.

| What | Count | Source |
| --- | --- | --- |
| Recycling bins | 10,626 | NEA list of HDB blocks with a bin. It gives the block, not the spot, so the bin stands beside the block on the side of the nearest lane |
| Notice boards, map boards | 1,910 and 587 | NParks Park Facilities, OpenStreetMap |
| Benches | 1,176 | OpenStreetMap |
| Bicycle racks | 528 | LTA Bicycle Rack with number of places and shelter, OpenStreetMap |
| Litter bins, bollards | 426 and 418 | OpenStreetMap |
| Vending machines, guideposts, fire hydrants | 300, 162 and 145 | OpenStreetMap |
| Drinking fountains, post boxes | 124 and 82 | NParks, OpenStreetMap |

- **Left out:** anything inside a mapped building or tagged as indoors, and anything whose position falls on a road.
- **Made up:** the look of everything, the way it faces (towards the nearest path), and the parked bicycles, which fill about half of the places. A rack shows at most 42 places, fewer where a building is in the way.
- **Checked:** five MRT stations by their Wikipedia positions, each within 300 m of an item. The registers cannot be checked item by item.
- Post boxes follow photos of 2024 and 2025 at [Paya Lebar](https://commons.wikimedia.org/wiki/File:Near_Paya_Lebar_Station_post_box_03-12-2024.jpg) and [Beauty World](https://commons.wikimedia.org/wiki/File:Near_Beauty_World_Centre_post_box_09-08-2025.jpg), the large recycling bin [an HDB estate](https://commons.wikimedia.org/wiki/File:Recycling_bin_in_Singapore_public_housing_estates.jpg).
- **Gaps:** most benches and litter bins in Singapore are not mapped. In HDB estates [everyday things](everyday.md) fills them in by rule. LTA's rack file was last updated in June 2024.

**Clear of roads.** What the records put on the drawn asphalt moves to the nearest free spot within 5 m (`settle()` in `pipeline/city/mapped.py`). A bollard moves at most 1.5 m, because it closes a path at one point. A recycling bin may move 14 m, because its spot is a guess. What finds no spot is left out: 229 bollards and 58 other things. Racks that reached into a road are smaller than recorded (128). The counts in the table are from before this. The totals are now 16,221 items.

**Close up:** Notices, the park map, labels and the goods in vending machines are made up. The pictures come from one sheet drawn in `src/city/sheet.ts`, shared by petrol stations, chargers, walkways and furniture.
