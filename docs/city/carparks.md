# HDB car parks

The open-air car parks between the blocks. Multi-storey ones are buildings and belong to `solids.ts`.

- **Sources:** [HDB Car Park Lines](https://data.gov.sg/datasets/d_7e8ecc485c30c0f22eb323f02b9075f1/view) for the kerbs, [HDB Existing Building](https://data.gov.sg/datasets/d_16b157c52ed637edd6ba1232e026258d/view), [HDB Carpark Information](https://data.gov.sg/datasets/d_23f946fa557947f93a8043bbef41dd09/view), all under the Singapore Open Data Licence. Service roads and `parking` areas from OpenStreetMap through Overture, ODbL.
- **Outlines:** HDB publishes kerbs as loose lines that stop at entrances. The pipeline joins each loose end to its nearest free one within 16 m, then keeps the shapes that hold a service road or a mapped car park and no building. That gives 2,226 surfaces. Another 151 come from OpenStreetMap, within 45 m of an HDB building, where HDB has no kerbs yet. Cutting out buildings splits some of them, so the files hold 2,568 pieces.
- **Buildings:** every building the app draws is cut out of the asphalt, with 30 cm to spare. A surface that is more than half building is a multi-storey car park and is left out here.
- **Check:** HDB's own list has one point for each of its 1,071 surface car parks. 92% have a surface within 30 m, 97% within 100 m.
- **Estimated:** the lots. They are 2.4 x 4.8 m, set square to straight kerbs, only where a car has 5.6 m to turn in, never under a mapped building, and never within 30 cm of a mapped tree trunk. Run `carparks.py` again after `trees.py`. Double rows in the middle of wide car parks are missing unless they have a kerb between them. Which lots are taken (62%), red season-parking lines (one row in seven) and the cars themselves are made up.
- **Cars:** within 90 m of the viewer they are handed to the traffic part, which draws them in full detail. Farther off they are simple shapes.
- **Files:** `a<x>_<y>.bin` holds outlines (`s_`), rows of lots (`w_`: start, heading into the aisle, count) and entrances (`o_`), 5 cm steps from the tile centre. `p_id` links an item to its outline.
