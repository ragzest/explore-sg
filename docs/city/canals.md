# Concrete canals

`pipeline/city/canals.py` lists the canals, `src/city/canals` draws their water below the street with concrete sides. The wall top and railing along the bank belong to [shore](shore.md).

| What | Source | Measured or estimated |
| --- | --- | --- |
| Where a canal or drain runs, and how wide the large ones are | OpenStreetMap canals and drains, through Overture Maps, ODbL 1.0 | Mapped |
| Width of canals (9 m) and drains (3.5 m) that are mapped only as a line | Nothing | **Estimate**, the same everywhere |
| Water 2.6 m below the street, 1.3 m in small drains | Nothing: no open record gives the depth of each canal | **Estimate**, the same everywhere |
| Canal water rising to meet a river, lake or the sea over 70 m | Nothing | **Estimate** |
| Concrete, joints, rain stains and algae | Drawn by the shader | Decoration |

The three checked places are canals on the National Map of the Singapore Land Authority.

## How it works

The ground has no hole, so `Terrain.at()` and everything that stands on the ground is unchanged. The outline of a canal is drawn into bit 1 of the stencil at street level, where hills hide it as usual. The low water and the sides are then drawn only inside that outline, before roads, bridges and everything that stands up. A last triangle sets the bit back.

## Left out

- Stretches that OpenStreetMap marks as a pipe or covered (`tunnel` or `covered`): 123 km. `pipeline/buried.py` takes them off the map itself, where they used to be open water.
- Canals where boats sail, such as Rochor Canal and the Geylang River: the boats float at the mapped level.
- Punggol Waterway and Changi Creek Reservoir, which are mapped as canals but have planted or natural banks.
- Creeks within 20 m of mangrove on the coastal habitat map of NParks. They are not lined with concrete.
- Canals that are mapped as rivers, such as Sungei Ulu Pandan at Clementi.
- The underside of low bridges. A road that crosses at street level is a thin sheet over the water.
- **Taken away:** outlines under 350 m² that programs traced from the air (Google, Microsoft) and that lie for more than 40% in a canal. They are pipe bridges, slabs and gates at most, and stood in the water as houses. What a person mapped, or what has a use or a name, stays. The 40% and 350 m² are judgement.
