# Overhead bridges, footbridges and boardwalks

`pipeline/city/walkways.py`, drawn by `src/city/walkways`. Source: OpenStreetMap, through Overture Maps (ODbL).

**Recorded:** the line of every path mapped as a bridge, the stairs that join it, which parts have a roof, and the level.

**Estimated, by these rules:**

| What | Rule |
| --- | --- |
| Deck over a road | 6.1 m above the ground, one storey (6 m) more when it is mapped above a flyover |
| Deck over the Marina and the Singapore River | 4.8 m above the water, with 4.3 m clear under the middle of the bridge for boats. The ends ramp down to the banks |
| Links between buildings, and roofed bridges that cross neither road nor water | 5.1 m |
| Other bridges, such as over canals and in parks | 0.45 m |
| Way down | Mapped stairs come down to the ground. Without any, the bridge becomes a ramp where there is room before the road, or else ends at a lift tower |
| Widths | 2.6 m, cycling 3.4 m, stairs 2.2 m |
| Piers | At least 14 m apart, never on a road, nor in water used by boats |
| Bougainvillea | On every footbridge over a road. Common on real ones, but not recorded one by one |

The deck follows the ground below it at a fixed height, so a long bridge over a slope slopes a little.

**Checked:** four bridges against the positions in Wikipedia, each within 120 m.

**Gaps:** the Helix is a landmark model and the jet bridges at Changi belong to the airport part, so both are left out here. Special shapes such as Henderson Waves and Alexandra Arch are plain decks. LTA publishes how many overhead bridges there are (553 in 2017), but not where, so completeness is not measured. Pieces inside mapped buildings are cut away.

`pipeline/city/spans.py` and `src/city/span.ts` cut lines into short straight spans with mitred corners, for any part made of lines.
