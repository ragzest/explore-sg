# Overhead bridges, footbridges and boardwalks

`pipeline/city/walkways.py`, drawn by `src/city/walkways`. Source: OpenStreetMap, through Overture Maps (ODbL).

**Recorded:** the line of every path mapped as a bridge, the stairs that join it, which parts have a roof, and the level.

**Estimated, by these rules:**

| What | Rule |
| --- | --- |
| Deck over a road | 6.1 m above the ground, one storey (6 m) more when it is mapped above a flyover |
| Deck over the Marina and the Singapore River | 4.8 m above the water, with 4.3 m clear under the middle of the bridge for boats. The ends ramp down to the banks |
| Footway beside a road bridge that is drawn hardly higher than its banks | As low as the road: 0.45 m. Eleven pieces, such as those of Anderson Bridge |
| Links between buildings, and roofed bridges that cross neither road nor water | 5.1 m |
| Other bridges, such as over canals and in parks | 0.45 m |
| Way down | Mapped stairs come down to the ground. Without any, the bridge becomes a ramp where there is room before the road, or else ends at a lift tower |
| Paths that leave a bridge and turn back beside themselves | They are ramps on the map, so a slope goes down along them, 14 m long for each metre up where there is room and at least 6 m. The railing of the bridge is open where they join. If the map has a roof over the path, it rises with the slope, and `linkways.py`, which runs after this one, leaves it out |
| Bridges for cycling that have no such room | A slope goes on down along the mapped path, 14 m long for each metre up where there is room and at least 6 m. It stays 4.2 m above any road and clear of buildings. Without room, the bridge keeps its lift tower |
| Stairs whose mapped line ends on a drawn road | No stair or ramp is lower than 4.2 m above asphalt. 173 flights are made shorter and steeper (at least 7.5 m long), 51 move aside by up to 1.2 m, 91 turn on their landing towards the nearest free pavement, and 23 become lift towers because nothing fits |
| Low decks | End where the drawn asphalt begins |
| Widths | 2.6 m, cycling 3.4 m, stairs 2.2 m. Cavenagh Bridge 7 m, Henderson Waves 6 m |
| Piers | At least 14 m apart, never on a road, nor in water used by boats |
| Bougainvillea | On every footbridge over a road. Common on real ones, but not recorded one by one |

The deck follows the ground below it at a fixed height, so a long bridge over a slope slopes a little.

**Checked:** four bridges against the positions in Wikipedia, each within 120 m.

**Gaps:** the Helix is a landmark model and the jet bridges at Changi belong to the airport part, so both are left out here. So is the Fort Siloso Skywalk, which `pipeline/city/sentosa.py` draws at its real height. The shapes of Henderson Waves, Alexandra Arch and Cavenagh Bridge come from `src/engine/ridges.ts` and `civic.ts`; this part draws only their decks and railings. Henderson Waves runs straight from bank to bank instead of following the ground. LTA publishes how many overhead bridges there are (553 in 2017), but not where, so completeness is not measured. Pieces inside mapped buildings are cut away.

`pipeline/city/spans.py` and `src/city/span.ts` cut lines into short straight spans with mitred corners, for any part made of lines.

**Low decks over water.** Where a mapped path runs over open water and no bridge is recorded, a timber deck lies 10 cm above the water: 204 stretches, 6.1 km. That there is a deck is inferred from the path. It lies this low because riders and walkers follow the ground there. The railing stops where such paths meet.

- Drains and streams that the map knows only as a line do not count. In the tiles they are water too, but the verge or the pavement of a road is usually drawn over them, so a deck would stand on dry land.
- Paths over water that boats use get no deck, because it would block them: 26 stretches, nearly all in Marina Bay. The script prints them. It reads `public/data/waters.bin`, so run it after `waters.py`.

**Close up:** Flowers, lamps, paving, stains on the concrete, tiles and lift doors are made up, and so is the colour of a roof, which changes every 900 m. The look follows photos of real bridges. Bridges are drawn up to 700 m away. The pictures come from one sheet drawn in `src/city/sheet.ts`, shared by petrol stations, chargers, walkways and furniture.
