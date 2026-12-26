# Factory yards

`pipeline/city/yards.py`, drawn by `src/city/yards` with the material of the covered linkways. The traffic part draws the lorries.

Everything here is an **estimate**. Nobody publishes what stands in a factory yard. What is recorded is where the buildings, roads, pavements, trees and fences are, and things are put only where all of these leave room.

| What you see | How it is placed |
| --- | --- |
| Loading bays, 37,800 in 10,600 rows, with roller doors, a roof and yellow posts | Two to six side by side at a wall of a factory or warehouse, with 13.5 m free in front and a road that vehicles use within 45 m. The side nearest to such a road is used, and a second one for buildings over 4,000 square metres |
| Lorries in about half of the bays | A guess, always the same for the same bay |
| Containers, 8,200, in the two usual sizes, some two high | Along other walls, or 9 m off them |
| Pallets and skips, 12,800 | The same |

- Factories and warehouses are the buildings that OpenStreetMap or URA's land use marks as industrial, over 250 square metres and 5 m high.
- Parks, grass, water, footpaths, parking lots, posts and building sites stay free.
- Containers, skips and posts are solid for riders. Colours are made up, and there are no company names.
- **Order:** after the building tiles, the streets, the trees, the footpaths, the lots, `fences.py`, `gardens.py` and `pools.py`. It takes about a minute.
- The positions are checked against the industrial estates in JTC's own record.
