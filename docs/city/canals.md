# Concrete canals

`pipeline/city/canals.py` lists the canals, `src/city/canals` draws their water below the street with concrete sides. The wall top and railing along the bank belong to [shore](shore.md).

| What | Source | Measured or estimated |
| --- | --- | --- |
| Where a canal runs and how wide it is | OpenStreetMap canals and drains that are mapped with their width, through Overture Maps, ODbL 1.0 | Mapped |
| Water 2.6 m below the street | Nothing: no open record gives the depth of each canal | **Estimate**, the same everywhere |
| Canal water rising to meet a river, lake or the sea over 70 m | Nothing | **Estimate** |
| Concrete, joints, rain stains and algae | Drawn by the shader | Decoration |

The three checked places are canals on the National Map of the Singapore Land Authority.

## How it works

The ground has no hole, so `Terrain.at()` and everything that stands on the ground is unchanged. The outline of a canal is drawn into bit 1 of the stencil at street level, where hills hide it as usual. The low water and the sides are then drawn only inside that outline, before roads, bridges and everything that stands up. A last triangle sets the bit back.

## Left out

- Canals where boats sail, such as Rochor Canal and the Geylang River: the boats float at the mapped level.
- Punggol Waterway and Changi Creek Reservoir, which are mapped as canals but have planted or natural banks.
- Creeks within 20 m of mangrove on the coastal habitat map of NParks. They are not lined with concrete.
- Canals that are mapped as rivers, such as Sungei Ulu Pandan at Clementi, and drains mapped only as a line.
- The underside of low bridges. A road that crosses at street level is a thin sheet over the water.
