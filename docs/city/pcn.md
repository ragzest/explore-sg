# Park connectors and cycling paths

`pipeline/city/pcn.py` finds them, `src/city/pcn` paints their surface.

- **Lines:** paths for bicycles in `public/data/nav` (OpenStreetMap through Overture Maps, ODbL), because riders follow those.
- **Which ones are park connectors:** [Park Connector Loop](https://data.gov.sg/datasets/d_a69ef89737379f231d2ae93fd1c5707f/view), National Parks Board, Singapore Open Data Licence. Its lines are only indicative, so a path counts when more than 60% of it runs within 12 m of one and in the same direction: 331 km. Paths that are mapped as cycleways but are no park connector get concrete slabs with a joint every 3 m.
- **Red cycling paths** stay as the street files draw them, from LTA's record.
- **Estimated:** the width (3 m, or 2.4 m where it is no park connector, less where a kerb, wall or water is close), patches, cracks, covers, grass, moss and leaves. No open record gives the width or the paving of a park connector.
- **Asphalt:** photos on Wikimedia Commons of park connectors in Choa Chu Kang, Tampines and Kallang show plain grey asphalt, bleached by the sun, without a centre line or edge lines. So all are drawn like that. A few are really concrete or brick, such as part of the Kallang one and one in Tampines.
- **Trees and shrubs keep off.** `pipeline/city/keepclear.py` lists the ground of footpaths, red cycling paths, park connectors and low decks. `python pipeline/city/trees.py clear` moves trunks that stand there by at most 2.5 m, with their tree pits, and takes out those without a free spot. Trees on record stay. `test_pcn.py` checks it.
- **Run** `pcn.py` after `nav.py`, `footing.py` and `streets.py`, then `trees.py clear`.
- **Gaps:** benches, shelters, signposts and distance markers along park connectors are not in open data. On bridges the deck of the part `walkways` is the surface.
