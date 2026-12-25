# Data

## Sources

| Source | Used for | Licence | Access |
| --- | --- | --- | --- |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) through [Overture Maps](https://docs.overturemaps.org/) `2026-12-16.0` | Buildings, 3D building parts, roads, rail, stations, land, water, land use, planning areas | ODbL 1.0 | Public S3, no key |
| Microsoft ML Buildings, Google Open Buildings, Esri Community Maps, all inside Overture | Outlines where OSM has none | ODbL or CC BY 4.0, see [Overture attribution](https://docs.overturemaps.org/attribution/) | Same |
| [HDB Existing Building](https://data.gov.sg/datasets/d_16b157c52ed637edd6ba1232e026258d/view), November 2026 | Official block outlines, block numbers, postal codes | [Singapore Open Data Licence](https://data.gov.sg/open-data-licence) | Public API, no key |
| [HDB Property Information](https://data.gov.sg/datasets/d_17f5382f26140b1fdae0ba2ef6239d2f/view), October 2026 | Street, storeys, completion year, homes, type | Same | Same |
| [NUS Urban Analytics Lab HDB 3D model](https://github.com/ualsg/hdb3d-data) (Biljecki, 2020) | Linking HDB street codes to street names | Free to use with credit to NUS UAL, HDB, OSM and OneMap | GitHub |

Deliberately not used: Overture's Singapore **address** layer, which is marked proprietary. OneMap geocoding needs an account token and is not needed for this approach.

## How HDB records meet footprints

The official outlines carry a block number and a street **code**. The property table has a street **name**. Nothing published links the two, so `street_codes` does:

1. Blocks that also appear in the 2019 NUS model vote on the name for each code.
2. Newer streets match by comparing the set of block numbers on each side. A name is used only if it clearly beats every other candidate.

This names 653 of 660 codes and attaches a record to 13,386 of 13,509 outlines. As an independent check, 99.6% of blocks on roads that OSM maps lie within 300 m of the OSM road with that name.

An official outline replaces any mapped building that it covers by more than half.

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
python pipeline/download.py --force   # about 430 MB into data/raw
python pipeline/build.py              # about 90 s, rewrites public/data
python -m pytest pipeline
```

To move to a newer Overture release, change `OVERTURE_RELEASE` in `pipeline/config.py`. When HDB data changes, update `HDB_DATE` there too.

`public/data/report.json` records every count from the last build: matches, rejects, height sources, failed rail links.

## Known gaps

- 123 HDB outlines, mostly small service buildings, have no property record.
- Most low-rise and industrial heights are estimates.
- The terrain is flat.
- Six rail links do not route, because part of the track is still mapped as under construction.
- OSM does not say when a station is built but closed to passengers. `NOT_OPEN` in `pipeline/build.py` lists those by hand.
