# Data

## Sources

| Source | Used for | Licence | Access |
| --- | --- | --- | --- |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) through [Overture Maps](https://docs.overturemaps.org/) `2026-12-16.0` | Buildings, 3D building parts, roads, rail, stations, land, water, land use, planning areas | ODbL 1.0 | Public S3, no key |
| Microsoft ML Buildings, Google Open Buildings, Esri Community Maps, all inside Overture | Outlines where OSM has none | ODbL or CC BY 4.0, see [Overture attribution](https://docs.overturemaps.org/attribution/) | Same |
| [NUS Urban Analytics Lab HDB 3D model](https://github.com/ualsg/hdb3d-data) (Biljecki, 2020) | Block number, street, storeys, completion year, homes | Free to use with credit to NUS UAL, HDB, OSM and OneMap | GitHub |
| [HDB Property Information](https://data.gov.sg/) (optional) | Newer values for the same fields | Singapore Open Data Licence | Manual CSV download |

Deliberately not used: Overture's Singapore **address** layer, which is marked proprietary. OneMap geocoding needs an account token and is not needed for this approach.

## How HDB records meet footprints

The NUS dataset joined HDB records to OSM building ids in 2019. The ids still work, so there is no geocoding here:

1. Match by OSM id against today's map.
2. Blocks that were redrawn since then match by footprint overlap (intersection over union above 0.45).
3. If OSM and HDB storeys differ by more than 4, the 2019 geocoding probably hit the wrong block. The HDB record is dropped rather than shown on the wrong building.

## Heights

Best source first. The app shows which one applies to each building.

1. HDB storeys: 3.6 m ground floor, 2.8 m per floor above, 2 m of roof.
2. OSM height.
3. OSM storeys at 3.3 m each.
4. Estimate: median storeys of up to 8 buildings of the same type within 250 m.
5. Estimate: a default for the building type.

All of these numbers are in `pipeline/config.py` and `pipeline/heights.py`.

## Coordinates

Downloads are WGS84 degrees. Everything is projected to SVY21 (EPSG:3414, metres) before any distance or area is measured. The scene origin is E 28000, N 38000.

## Refresh

```sh
python3 -m venv .venv && . .venv/bin/activate
pip install -r pipeline/requirements.txt
python pipeline/download.py --force   # about 370 MB into data/raw
python pipeline/build.py              # about 90 s, rewrites public/data
python -m pytest pipeline
```

To move to a newer Overture release, change `OVERTURE_RELEASE` in `pipeline/config.py`. To refresh HDB values, save the HDB Property Information CSV as `data/raw/hdb_property.csv` before building.

`public/data/report.json` records every count from the last build: matches, rejects, height sources, failed rail links.

## Known gaps

- HDB records date from July 2019 unless the CSV is supplied. Blocks finished since then appear as apartments, without a block number.
- Most low-rise and industrial heights are estimates.
- The terrain is flat.
- Six rail links do not route, because part of the track is still mapped as under construction.
- OSM does not say when a station is built but closed to passengers. `NOT_OPEN` in `pipeline/build.py` lists those by hand.
